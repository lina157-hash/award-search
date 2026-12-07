// Round 11: 今日好康 cards with the airline's mark and a region colour strip (features.js dealRegion / dealLogo, also
// dealrules.js's 「符合我的條件」 cards), and 「最近搜尋」 on 區域探索 and 查飯店 (tabrecent.js).
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const grab = (file, re) => { const m = read(file).match(re); assert.ok(m, `${re} in ${file}`); return m[0]; };
const css = read('styles.css');
const html = read('index.html');

function dealCtx(withLogos = true) {
  const ctx = {};
  vm.createContext(ctx);
  if (withLogos) vm.runInContext(read('logos.js'), ctx);
  vm.runInContext(`${grab('features.js', /const DEAL_REGIONS = [\s\S]*?\nfunction dealLogo\(airlines\) \{[\s\S]*?\n\}/)}\nthis.dealRegion = dealRegion; this.dealLogo = dealLogo;`, ctx);
  return ctx;
}

test('A3 今日好康: each region its colour, by group id or name; anything else the neutral strip', () => {
  const { dealRegion } = dealCtx();
  for (const [id, name] of [['na', '北美'], ['eu', '歐洲'], ['jk', '日韓'], ['sea', '東南亞'], ['oc', '澳紐']]) {
    assert.equal(dealRegion(id, name), id);
    assert.equal(dealRegion(undefined, name), id, `${name} by name`);
  }
  assert.equal(dealRegion('me', '中東'), 'other');
  assert.equal(dealRegion(undefined), 'other');
  assert.equal(dealRegion('toString'), 'other', 'only the five regions, not object properties');
  // Every region has a colour token, light and dark, and the strip uses it.
  const dark = css.match(/@media \(prefers-color-scheme: dark\) \{\s*:root:not\(\[data-theme="light"\]\) \{ --region-na[^}]*\}/);
  const forced = css.match(/:root\[data-theme="dark"\] \{ --region-na[^}]*\}/);
  assert.ok(dark && forced, 'dark-mode values for the system setting and for the site switch');
  for (const r of ['na', 'eu', 'jk', 'sea', 'oc', 'other']) {
    assert.match(css, new RegExp(`:root \\{\\s*[^}]*--region-${r}: #`), `light --region-${r}`);
    assert.match(dark[0], new RegExp(`--region-${r}: #`));
    assert.match(forced[0], new RegExp(`--region-${r}: #`));
  }
  for (const r of ['na', 'eu', 'jk', 'sea', 'oc']) assert.match(css, new RegExp(`\\.deal-mini\\[data-region="${r}"\\] \\{ border-left-color: var\\(--region-${r}\\); \\}`));
});

test('A3 今日好康: the operating airline\'s round mark top right, never over the route; none without logos.js', () => {
  const { dealLogo } = dealCtx();
  assert.match(dealLogo('BR'), /class="alogo dm-logo"[^>]*><img src="\/logos\/BR\.webp"/);
  assert.match(dealLogo('UA, NH'), /\/logos\/UA\.webp/, 'the first code of a mixed itinerary');
  assert.match(dealLogo('ZZ'), /alogo-code dm-logo[^>]*>ZZ</, 'an airline without a file: its code on a badge');
  assert.equal(dealLogo(''), '');
  assert.equal(dealLogo(undefined), '');
  assert.equal(dealCtx(false).dealLogo('BR'), '', 'logos.js missing: no mark, no error');
  // logos.js is in the page before anything draws the cards (they come after /api/deals answers).
  assert.ok(html.indexOf('/logos.js') > 0 && html.indexOf('/features.js') > 0);
  // Both kinds of card carry the region and the mark; the mark comes right before the route, which leaves it room.
  assert.match(read('features.js'), /class="deal-mini" data-region="\$\{dealRegion\(g\.id, g\.name\)\}" data-deal="[^"]*">\$\{dealLogo\(d\.airlines\)\}\n\s*<span class="dm-route">/);
  assert.match(read('dealrules.js'), /class="deal-mini dm-hit" data-region="\$\{dealRegion\(d\.region\)\}" data-dr="[^"]*">\$\{dealLogo\(d\.airlines\)\}\n\s*<span class="dm-route">/);
  assert.match(css, /\.deal-mini \.dm-logo \{ position: absolute; top: \d+px; right: \d+px; width: 28px; height: 28px; border-radius: 50%; \}/);
  assert.match(css, /\.dm-logo \+ \.dm-route \{ padding-right: 34px; \}/);
  // The lift only where hover exists and motion is welcome.
  assert.match(css, /@media \(hover: hover\) and \(prefers-reduced-motion: no-preference\) \{\n  \.deal-mini \{ transition:[^}]*\}\n  \.deal-mini:hover \{ transform: translateY\(-2px\);/);
  assert.doesNotMatch(css.replace(/@media \(hover: hover\) and \(prefers-reduced-motion: no-preference\) \{[^@]*?\n\}/, ''), /\.deal-mini:hover \{[^}]*transform/);
});

// tabrecent.js with the real store (app.js) over a localStorage that works, or throws on every access.
function recentCtx(storage) {
  const ctx = { localStorage: storage, dataReady: false, Array, Object, String, Number, JSON, URLSearchParams };
  vm.createContext(ctx);
  vm.runInContext(`${grab('app.js', /const store = \{[\s\S]*?\n\};/)}
    ${grab('app.js', /function isoDate\(offsetDays\) \{[\s\S]*?\n\}/)}
    const mmdd = (iso) => \`\${Number(iso.slice(5, 7))}/\${Number(iso.slice(8, 10))}\`;
    const ymd = (iso) => \`\${iso.slice(0, 4) !== isoDate(0).slice(0, 4) ? \`\${iso.slice(0, 4)}/\` : ''}\${mmdd(iso)}\`;
    const $ = () => null; const esc = (s) => String(s);
    ${read('tabrecent.js')}
    this.api = { tabRecentPush, tabRecentList, tabRecentAdd, tabRecentExamples, tabRecentLabel, hotelRecentEntry, store, isoDate };`, ctx);
  return ctx.api;
}
const memory = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); }, removeItem() { throw new Error('denied'); } };

test('A7 最近搜尋: newest first, one per route or city, at most three; junk in storage is dropped', () => {
  const r = recentCtx(memory());
  const e = (id) => ({ id, where: id });
  assert.deepEqual(r.tabRecentPush([], e('a')).map((x) => x.id), ['a']);
  assert.deepEqual(r.tabRecentPush([e('a'), e('b')], e('b')).map((x) => x.id), ['b', 'a'], 'a repeat moves to the front, no duplicate');
  assert.deepEqual(r.tabRecentPush([e('c'), e('b'), e('a')], e('d')).map((x) => x.id), ['d', 'c', 'b'], 'the oldest falls off');
  assert.deepEqual(r.tabRecentPush('nonsense', e('a')).map((x) => x.id), ['a']);
  assert.deepEqual(r.tabRecentPush([null, 3, { id: 5 }, e('b')], e('a')).map((x) => x.id), ['a', 'b']);
  // Through storage: 東京 twice (other dates, other spelling of spaces) is one entry, the newer one.
  r.tabRecentAdd('hotels', r.hotelRecentEntry({ where: '東京', date: '2099-01-02', flex: 7, nights: 2 }));
  r.tabRecentAdd('hotels', r.hotelRecentEntry({ where: '曼谷', date: '2099-01-05', flex: 3, nights: 1 }));
  r.tabRecentAdd('hotels', r.hotelRecentEntry({ where: ' 東京 ', date: '2099-02-01', flex: 0, nights: 3 }));
  assert.deepEqual(r.tabRecentList('hotels').map((x) => [x.where, x.date]), [['東京', '2099-02-01'], ['曼谷', '2099-01-05']]);
  r.tabRecentAdd('hotels', r.hotelRecentEntry({ where: 'Bali', date: '2099-03-01', flex: 7, nights: 2 }));
  r.tabRecentAdd('hotels', r.hotelRecentEntry({ where: 'bali', date: '2099-03-02', flex: 7, nights: 2 }));
  r.tabRecentAdd('hotels', r.hotelRecentEntry({ where: '首爾', date: '2099-04-01', flex: 7, nights: 2 }));
  assert.deepEqual(r.tabRecentList('hotels').map((x) => x.where), ['首爾', 'bali', '東京']);
  // Each tab its own key; a hand-edited or old value cannot break the row.
  assert.deepEqual(r.tabRecentList('explore'), []);
  r.store.set('recentExplore', [{ id: 'x' }, { id: 'y', q: 'program=aeroplan', label: '加航 Aeroplan・亞洲 → 北美・商務' }]);
  assert.deepEqual(r.tabRecentList('explore').map((x) => x.id), ['y']);
  r.store.set('recentHotels', { not: 'a list' });
  assert.deepEqual(r.tabRecentList('hotels'), []);
});

test('A7 最近搜尋: without storage (private mode) nothing throws and the examples show', () => {
  const r = recentCtx(broken);
  assert.doesNotThrow(() => r.tabRecentAdd('explore', { id: 'a', q: '', label: 'x' }));
  assert.deepEqual(r.tabRecentList('explore'), []);
  assert.equal(r.tabRecentExamples('explore').length, 3);
  assert.equal(r.tabRecentExamples('hotels').length, 3);
});

test('A7 最近搜尋: labels, and examples that the forms can run', () => {
  const r = recentCtx(memory());
  const y = r.isoDate(0).slice(0, 4);
  assert.equal(r.tabRecentLabel('explore', { label: '加航 Aeroplan・亞洲 → 北美・商務', q: `program=aeroplan&start=${y}-12-20&end=${y}-12-27` }), '加航 Aeroplan・亞洲 → 北美・商務　12/20–12/27');
  assert.equal(r.tabRecentLabel('explore', { label: 'A', q: 'program=aeroplan' }), 'A', 'examples carry no dates (the form keeps its own)');
  assert.equal(r.tabRecentLabel('explore', { label: 'A', q: 'start=2099-12-30&end=2100-01-05' }), 'A　2099/12/30–2100/1/5', 'across a new year, both years');
  assert.equal(r.tabRecentLabel('explore', { label: 'A', q: 'start=2099-01-16&end=2099-01-30' }), 'A　2099/1/16–1/30', 'the year once');
  assert.equal(r.tabRecentLabel('hotels', { where: '東京', date: '2099-01-02', nights: 2 }), '東京　2099/1/2 入住・2 晚');
  assert.equal(r.tabRecentLabel('hotels', { where: '東京', date: '2000-01-02', nights: 1 }), '東京', 'a date already past is not shown (or used)');
  // Explore examples: programs and regions the form offers, business class, no dates.
  const programs = Object.keys(JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'source-names.json'), 'utf8')).names);
  const regions = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'airports.json'), 'utf8')).regions;
  const ex = r.tabRecentExamples('explore');
  assert.match(ex[0].label, /^加航 Aeroplan・亞洲 → 北美・商務$/);
  for (const x of ex) {
    const q = new URLSearchParams(x.q);
    assert.ok(programs.includes(q.get('program')), q.get('program'));
    assert.ok(regions.includes(q.get('origin_region')) && regions.includes(q.get('destination_region')));
    assert.equal(q.get('cabin'), 'J');
    assert.equal(q.get('start'), null);
  }
  const hx = r.tabRecentExamples('hotels');
  assert.deepEqual(hx.map((x) => x.where), ['東京', '曼谷', '峇里島']);
  for (const x of hx) assert.ok(x.date > r.isoDate(7) && x.date < r.isoDate(60), `${x.date} is in the next weeks`);
});

test('A7 最近搜尋: wired to 區域探索 and 查飯店 only; a click runs it, a page load never does', () => {
  const src = read('tabrecent.js');
  assert.ok(html.indexOf('<script src="/tabrecent.js?v=') > html.indexOf('<script src="/app.js?v='), 'after app.js');
  assert.match(read('app.js'), /initFeatures\(\);\n  if \(typeof tabRecentMount === 'function'\) tabRecentMount\('explore'\);/);
  assert.match(read('hotels.js'), /if \(typeof tabRecentMount === 'function'\) tabRecentMount\('hotels'\);/);
  assert.match(read('hotels.js'), /store\.set\(HOTEL_KEY, [^\n]*\n  if \(typeof tabRecentAdd === 'function'\) tabRecentAdd\('hotels', hotelRecentEntry\(hotelState\)\);/, 'recorded once the form checked out');
  assert.match(src, /const TR_KEYS = \{ explore: 'recentExplore', hotels: 'recentHotels' \};/, 'no 查現金票 (paid quota)');
  // Searches run only from the pill's click handler.
  const runs = [...src.matchAll(/tabRecentRun\(/g)].length;
  assert.equal(runs, 2, 'defined once, called once (from the click listener)');
  assert.match(src, /addEventListener\('click', \(\) => tabRecentRun\(tab, list\[b\.dataset\.i\]\)\)/);
  // Hidden while the results box has something in it.
  assert.match(src, /new MutationObserver\(sync\)\.observe\(results, \{ childList: true \}\)/);
  assert.match(css, /\.tab-recent\[hidden\] \{ display: none; \}/);
});
