// 國泰查詢外掛 (extension/) and its side on our site (public/cxext.js): Cathay's answer read into rows, the search
// loop in the Cathay page (with a fake Cathay), the rows turned into 國泰哩程日曆 days, the zip the site offers, and the
// wiring into the 國泰 card and the store. Cathay itself can't be reached from here, so the answers below are shaped
// after AwardBuddy's parser (the extension's source for them).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const core = require('../extension/cx-core.js');
const { cxeRoutePairs, cxeClock, cxeDay, cxeDur } = require('../public/cxext.js');
const { buildZip } = require('../scripts/build-extension.js');
const { validatePayload } = require('../lib/cxcal-store.js');

// One day's answer: TPE→HKG CX451 (business 4 seats, booking class U; economy 9, class X) and TPE→HKG→NRT on CX/JL
// (premium economy only, an unknown class on the JL leg).
function answer(date) {
  const d = date.replace(/-/g, '');
  const bom = { modelObject: { availabilities: { upsell: {
    bounds: [{ flights: [
      { id: 'f1', duration: 110 * 60000, segments: [{ flightIdentifier: { marketingAirline: 'CX', flightNumber: '451', originDate: `${date}T08:05:00.000+08:00` }, originLocation: 'X_TPE', destinationLocation: 'X_HKG', destinationDate: `${date}T09:55:00.000+08:00` }] },
      { id: 'f2', duration: 600 * 60000, segments: [
        { flightIdentifier: { marketingAirline: 'CX', flightNumber: '465', originDate: `${date}T20:00:00.000+08:00` }, originLocation: 'X_TPE', destinationLocation: 'X_HKG', destinationDate: `${date}T21:50:00.000+08:00` },
        { flightIdentifier: { marketingAirline: 'JL', flightNumber: '26', originDate: `${date}T23:55:00.000+08:00` }, originLocation: 'X_HKG', destinationLocation: 'X_NRT', destinationDate: `${d.slice(0, 4)}-${d.slice(4, 6)}-${String(+d.slice(6) + 1).padStart(2, '0')}T05:00:00.000+09:00` },
      ] },
    ] }],
    recommendations: { r1: { id: 'r1', rbdsPerBound: [{ segmentRBDs: { s: { code: 'U' } } }] }, r2: { id: 'r2', rbdsPerBound: [{ segmentRBDs: { s: { code: 'X' } } }] }, r3: { id: 'r3', rbdsPerBound: [{ segmentRBDs: { a: { code: 'T' }, b: { code: 'Q' } } }] } },
    associations: {
      a1: { recoId: 'r1', boundAssociations: [{ flightId: 'f1', fareFamily: 'BUSSTD', lsa: 4 }] },
      a2: { recoId: 'r2', boundAssociations: [{ flightId: 'f1', fareFamily: 'ECOSTD', lsa: 9 }] },
      a3: { recoId: 'r3', boundAssociations: [{ flightId: 'f2', fareFamily: 'PEYSTD', lsa: 2 }] },
      a4: { recoId: 'r1', boundAssociations: [{ flightId: 'f2', fareFamily: 'BUSSTD', lsa: 0 }] },
    },
  } } } };
  return { pageBom: JSON.stringify(bom) };
}
const MILES = { 'TPE:HKG_CX_STD_BUS': 23000, 'TPE:HKG_CX_STD_ECO': 9000, 'TPE:HKG:NRT_CX:JL_STD_PEY:PEY': 38000, 'TPE:HKG:NRT_CX:JL_STD_PEY:ECO': -1 };

test('cx-core: the session link, the request form and the session in a page', () => {
  const u = new URL(core.cxSessionUrl('TPE', 'HKG', '2026-12-20'));
  assert.equal(u.origin + u.pathname, 'https://api.cathaypacific.com/redibe/IBEFacade');
  assert.equal(u.searchParams.get('ACTION'), 'RED_AWARD_SEARCH');
  assert.equal(u.searchParams.get('ORIGIN[1]'), 'TPE');
  assert.equal(u.searchParams.get('DESTINATION[1]'), 'HKG');
  assert.equal(u.searchParams.get('DEPARTUREDATE[1]'), '20261220');
  const form = new URLSearchParams(core.cxBuildParams({ TAB_ID: 't1', ENC: 'secret', ENCT: '2', SERVICE_ID: '1', B_LOCATION_1: 'HKG', LANGUAGE: 'TW' }, 'TPE', 'NRT', '2026-12-21'));
  assert.equal(form.get('B_LOCATION_1'), 'TPE');
  assert.equal(form.get('E_LOCATION_1'), 'NRT');
  assert.equal(form.get('B_DATE_1'), '202612210000');
  assert.equal(form.get('TAB_ID'), 't1');
  assert.equal(form.get('LANGUAGE'), 'TW');
  for (const k of ['ENC', 'ENCT', 'SERVICE_ID']) assert.equal(form.get(k), null, k);
  assert.deepEqual(core.cxExtractParams(`<script>var requestParams = JSON.parse(JSON.stringify('{"TAB_ID":"abc","ENC":"e"}'));</script>`), { TAB_ID: 'abc', ENC: 'e' });
  assert.equal(core.cxExtractParams('<html>no session</html>'), null);
});

test('cx-core: one day read into rows, and their miles from milesInfo', () => {
  const rows = core.cxParseResponse(answer('2026-12-20'), 'TPE', 'HKG', '2026-12-20');
  assert.equal(rows.length, 2);
  assert.deepEqual(rows[0].cabins, { F: null, J: 4, N: null, Y: 9 });
  assert.deepEqual(rows[0].segs.map((s) => [s.flight, s.origin, s.destination]), [['CX451', 'TPE', 'HKG']]);
  assert.equal(rows[0].duration, 110);
  assert.deepEqual(rows[1].cabins, { F: null, J: null, N: 2, Y: null }, 'a cabin with 0 seats is left out');
  // Known booking classes give one key; JL's unknown "Q" tries premium economy, then economy.
  const keys = core.cxMilesKeys(rows);
  assert.deepEqual(keys.sort(), ['TPE:HKG:NRT_CX:JL_STD_PEY:ECO', 'TPE:HKG:NRT_CX:JL_STD_PEY:PEY', 'TPE:HKG_CX_STD_BUS', 'TPE:HKG_CX_STD_ECO']);
  core.cxApplyMiles(rows, MILES);
  assert.deepEqual(rows[0].miles, { J: 23000, Y: 9000 });
  assert.deepEqual(rows[1].miles, { N: 38000 });
  assert.equal(rows[0].rbds, undefined);
  assert.deepEqual(core.cxParseResponse({ pageBom: '{bad' }, 'TPE', 'HKG', '2026-12-20'), []);
  assert.deepEqual(core.cxParseResponse({ modelObject: { availabilities: { upsell: { bounds: [{ flights: [] }] } } } }, 'TPE', 'HKG', '2026-12-20'), []);
});

// cx-core.js + cx-main.js in a fake Cathay page: requestParams on the page, fetch answering per day.
function cathayPage({ session = { TAB_ID: 'tab1', ENC: 'enc1' }, answerFor }) {
  const posted = [];
  const listeners = [];
  const calls = [];
  let clock = 0;
  class FakeDate extends Date { static now() { clock += 1000; return clock; } }
  const win = {
    requestParams: session ? JSON.stringify(session) : undefined,
    postMessage: (m) => { posted.push(m); for (const f of listeners.slice()) f({ source: win, data: m }); },
    addEventListener: (t, f) => { if (t === 'message') listeners.push(f); },
  };
  const ctx = {
    window: win, location: { origin: 'https://book.cathaypacific.com' }, Date: FakeDate, Math, JSON, Object, Promise, URLSearchParams, String, Number, Array, encodeURIComponent,
    document: { scripts: [], querySelector: () => null },
    setTimeout: (fn) => { fn(); return 0; },
    fetch: async (url, opt) => {
      calls.push(url);
      if (String(url).includes('milesInfo')) return { ok: true, json: async () => ({ milesInfo: MILES }) };
      const date = new URLSearchParams(opt.body).get('B_DATE_1')?.slice(0, 8);
      const iso = date ? `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}` : '';
      return answerFor(iso, url);
    },
  };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'extension/cx-core.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'extension/cx-main.js'), 'utf8'), ctx);
  const ups = () => posted.filter((m) => m.dir === 'up');
  const send = (m) => win.postMessage({ tag: 'asr-cx', dir: 'down', ...m });
  const until = async (pred) => { for (let i = 0; i < 200 && !pred(); i++) await new Promise((r) => setImmediate(r)); };
  return { ups, send, until, calls };
}

test('cx-main: a job reads each day in turn, with miles, and says when it is done', async () => {
  const pg = cathayPage({ answerFor: (iso) => ({ ok: true, status: 200, json: async () => answer(iso) }) });
  assert.equal(pg.ups()[0].type, 'main-ready');
  pg.send({ type: 'job', job: { from: 'TPE', to: 'HKG', date: '2026-12-20', days: 3 } });
  await pg.until(() => pg.ups().some((m) => m.type === 'done'));
  const days = pg.ups().filter((m) => m.type === 'day');
  assert.deepEqual(days.map((m) => [m.date, m.i, m.n]), [['2026-12-20', 1, 3], ['2026-12-21', 2, 3], ['2026-12-22', 3, 3]]);
  assert.deepEqual(days[0].rows[0].miles, { J: 23000, Y: 9000 });
  assert.equal(pg.ups().filter((m) => m.type === 'started').length, 1);
  // One availability request per day (never two at once) and one milesInfo call per day.
  assert.equal(pg.calls.filter((u) => String(u).includes('availability')).length, 3);
  assert.ok(pg.calls.every((u) => /^https:\/\/(book|api)\.cathaypacific\.com\//.test(u)), 'only Cathay is asked');
});

test('cx-main: three days without an answer stop the search; no session asks for one', async () => {
  const pg = cathayPage({ answerFor: () => ({ ok: true, status: 200, json: async () => { throw new Error('bot page'); } }) });
  pg.send({ type: 'job', job: { from: 'TPE', to: 'HKG', date: '2026-12-20', days: 10 } });
  await pg.until(() => pg.ups().some((m) => m.type === 'stopped'));
  assert.equal(pg.ups().filter((m) => m.type === 'day' && m.failed).length, 3);
  assert.equal(pg.ups().find((m) => m.type === 'stopped').reason, 'blocked');
  assert.ok(!pg.ups().some((m) => m.type === 'done'));

  const none = cathayPage({ session: null, answerFor: () => { throw new Error('no request without a session'); } });
  none.send({ type: 'job', job: { from: 'TPE', to: 'HKG', date: '2026-12-20', days: 2 } });
  await none.until(() => none.ups().some((m) => m.type === 'need-session'));
  assert.ok(none.ups().some((m) => m.type === 'need-session'));
  assert.equal(none.calls.length, 0);
});

test('cxext: the searched pairs, local clock times and durations', () => {
  assert.deepEqual(cxeRoutePairs('TPE,TSA → NRT,HND'), [['TPE', 'NRT'], ['TPE', 'HND'], ['TSA', 'NRT'], ['TSA', 'HND']]);
  assert.deepEqual(cxeRoutePairs('TPE → TPE'), []);
  assert.deepEqual(cxeRoutePairs(''), []);
  assert.deepEqual(cxeClock('2026-12-20T08:05:00.000+08:00', 'Asia/Taipei'), { hm: '08:05', day: '2026-12-20' });
  assert.deepEqual(cxeClock(Date.UTC(2026, 11, 20, 0, 5), 'Asia/Taipei'), { hm: '08:05', day: '2026-12-20' });
  assert.equal(cxeClock(null), null);
  assert.equal(cxeDur(110), '1 小時 50 分');
  assert.equal(cxeDur(60), '1 小時');
});

test('cxext: the rows of a day become a 國泰哩程日曆 day', () => {
  const rows = core.cxApplyMiles(core.cxParseResponse(answer('2026-12-20'), 'TPE', 'HKG', '2026-12-20'), MILES);
  const d = cxeDay(rows, () => '', 1);
  assert.equal(d.lo, 9000);
  assert.deepEqual(Object.keys(d.c).sort(), ['J', 'W', 'Y'], "Cathay's N is our W");
  assert.equal(d.c.J.m, 23000);
  assert.deepEqual(d.c.J.f, [{ n: 'CX451', p: 'TPE-HKG', s: 0, d: '08:05', a: '09:55', du: '1 小時 50 分', m: 23000, q: 4 }]);
  assert.deepEqual(d.c.W.f[0], { n: 'CX465 / JL26', p: 'TPE-HKG-NRT', s: 1, d: '20:00', a: '05:00', x: '+1', du: '10 小時', m: 38000, q: 2 });
  // Seats without miles (milesInfo didn't answer): the seat layout.
  const bare = cxeDay(core.cxApplyMiles(core.cxParseResponse(answer('2026-12-20'), 'TPE', 'HKG', '2026-12-20'), {}), () => '', 1);
  assert.equal(bare.lo, undefined);
  assert.deepEqual(bare.c.J, { f: [{ n: 'CX451', p: 'TPE-HKG', s: 0, q: { J: 4 } }], t: 1, seats: 4, n: 1, nonstop: true });
  assert.deepEqual(cxeDay([]), { na: 1 });
  assert.equal(cxeDay(null), null);
  // What the owner saves goes through the store's checks as source 'extension'.
  const saved = validatePayload({ v: 1, from: '台北', to: '香港', fc: 'TPE', tc: 'HKG', at: 1, source: 'extension', days: { '2026-12-20': d, '2026-12-21': bare, '2026-12-22': { na: 1 } }, range: { from: '2026-12-20', to: '2026-12-22' } });
  assert.equal(saved.source, 'extension');
  assert.equal(saved.days['2026-12-20'].c.W.f[0].x, '+1');
  assert.equal(saved.days['2026-12-21'].c.J.f[0].q.J, 4);
});

test('extension: the zip on the site is the extension folder, and the extension stays narrow', () => {
  assert.ok(buildZip().equals(fs.readFileSync(path.join(ROOT, 'public/cx-extension.zip'))), 'run node scripts/build-extension.js');
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, 'extension/manifest.json'), 'utf8'));
  assert.equal(m.manifest_version, 3);
  assert.deepEqual(m.permissions, ['storage']);
  assert.deepEqual(m.host_permissions, ['https://book.cathaypacific.com/*', 'https://api.cathaypacific.com/*']);
  const matches = m.content_scripts.flatMap((c) => c.matches);
  assert.ok(matches.every((u) => /^https:\/\/(book\.cathaypacific\.com|award-search-zeta\.vercel\.app)\/\*$|^http:\/\/(localhost|127\.0\.0\.1)\/\*$/.test(u)), matches.join(' '));
  for (const c of m.content_scripts) for (const f of c.js) assert.ok(fs.existsSync(path.join(ROOT, 'extension', f)), f);
  assert.ok(fs.readFileSync(path.join(ROOT, 'extension/NOTICE.md'), 'utf8').includes('Copyright (c) 2026 Kuan-Yin Chen'), 'AwardBuddy MIT notice');
  // Nothing in the extension talks to any server but Cathay's.
  for (const f of fs.readdirSync(path.join(ROOT, 'extension')).filter((x) => x.endsWith('.js'))) {
    const hosts = [...fs.readFileSync(path.join(ROOT, 'extension', f), 'utf8').matchAll(/https:\/\/([a-z0-9.-]+)/g)].map((x) => x[1]);
    assert.ok(hosts.every((h) => h.endsWith('cathaypacific.com') || h === 'github.com'), `${f}: ${hosts.join(' ')}`);
  }
});

test('site: cxext.js loads before the 國泰 card, which offers 查國泰官網 when the extension is there', () => {
  const app = fs.readFileSync(path.join(ROOT, 'public/app.js'), 'utf8');
  const list = app.match(/const SEARCH_SCRIPTS = \[([^\]]+)\]/)[1];
  assert.ok(list.indexOf("'cxext'") > 0 && list.indexOf("'cxext'") < list.indexOf("'cxcard'"));
  const card = fs.readFileSync(path.join(ROOT, 'public/cxcard.js'), 'utf8');
  assert.match(card, /ext: window\.cxExtPart/);
  assert.match(card, /p\.ext\?\.available\(\)\) out\.push\(\['ext', '🔎 查國泰官網'\]\)/);
  const cal = fs.readFileSync(path.join(ROOT, 'public/cxcal.js'), 'utf8');
  assert.match(cal, /href="\/cx-extension\.zip" download/);
});
