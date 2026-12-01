// 查國泰官網 (外掛): with the 「機票搜索雷達：國泰查詢」 browser extension installed (extension/, downloaded from
// /cx-extension.zip), the 國泰／亞洲萬里通 card gets a 「查國泰官網」 action. Its panel picks a route and a run of days
// and asks the extension, which opens a Cathay award search in a background tab of the person's own browser, reads one
// day at a time from Cathay's own site and sends each day back here; the calendar fills in as the days arrive. This
// site never talks to Cathay and spends no quota: the extension does it all in the person's browser, with no password.
// The owner can keep the result with cxlive.js's 「儲存到網站」 (passcode). Loaded before cxcard.js (cxExtPart).
/* global esc, state, isoDate, AP, airportCity, CXCAL, cxLiveSave, cxCardRedraw */

// ---------- pure logic (test/cxext.test.js) ----------
const CXE_CAB = { Y: 'Y', N: 'W', J: 'J', F: 'F' }; // Cathay's N is premium economy (our W)
const CXE_DAY_CHOICES = [7, 14, 30];

// "TPE,TSA → NRT,HND" (state.route) → every airport pair, in order: [['TPE','NRT'], …].
function cxeRoutePairs(route) {
  const side = (s) => [...new Set(String(s || '').toUpperCase().split(/[^A-Z]+/).filter((c) => /^[A-Z]{3}$/.test(c)))];
  const [o, d] = String(route || '').split('→');
  const out = [];
  for (const a of side(o)) for (const b of side(d)) if (a !== b) out.push([a, b]);
  return out;
}

// Local clock time at an airport: "08:05", and the day number for 「+1」. `t` is what Cathay gives (an ISO string with
// its own offset keeps its own clock; a bare number is milliseconds, shown in the airport's time zone when known).
function cxeClock(t, tz) {
  if (t == null || t === '') return null;
  if (typeof t === 'string') {
    const m = t.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/);
    if (m) return { hm: `${m[2]}:${m[3]}`, day: m[1] };
  }
  const ms = typeof t === 'number' ? t : Date.parse(t);
  if (!Number.isFinite(ms)) return null;
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
    return { hm: `${p.hour}:${p.minute}`, day: `${p.year}-${p.month}-${p.day}` };
  } catch { return null; }
}
const cxeDur = (min) => (min > 0 ? [Math.floor(min / 60) ? `${Math.floor(min / 60)} 小時` : '', min % 60 ? `${min % 60} 分` : ''].filter(Boolean).join(' ') : '');

// One day of the extension's rows → a day of the 國泰哩程日曆 (cxcal.js cxView): { c: { J: { m, f: [flights], t } } },
// cabins with seats but no miles as { seats, f, n }, { na: 1 } for a day with nothing, null for a day Cathay didn't
// answer. tzOf(code) gives an airport's time zone.
function cxeDay(rows, tzOf = () => '', now = Date.now()) {
  if (rows == null) return null;
  if (!rows.length) return { na: 1 };
  const c = {};
  for (const r of rows) {
    const segs = r.segs || [];
    if (!segs.length) continue;
    const path = [segs[0].origin, ...segs.map((s) => s.destination)].join('-');
    const dep = cxeClock(segs[0].dep, tzOf(segs[0].origin));
    const arr = cxeClock(segs.at(-1).arr, tzOf(segs.at(-1).destination));
    const plus = dep && arr ? Math.round((Date.parse(arr.day) - Date.parse(dep.day)) / 864e5) : 0;
    const base = { n: segs.map((s) => s.flight).join(' / '), p: path, s: segs.length - 1, ...(dep ? { d: dep.hm } : {}), ...(arr ? { a: arr.hm } : {}), ...(plus > 0 ? { x: `+${plus}` } : {}), ...(r.duration ? { du: cxeDur(r.duration) } : {}) };
    for (const [k, seats] of Object.entries(r.cabins || {})) {
      if (!seats || !CXE_CAB[k]) continue;
      const cab = CXE_CAB[k];
      const miles = r.miles?.[k] || 0;
      const cell = (c[cab] = c[cab] || { f: [], t: now });
      cell.f.push({ ...base, ...(miles ? { m: miles } : {}), q: seats });
      if (miles && (!cell.m || miles < cell.m)) cell.m = miles;
      if (!cell.seats || seats > cell.seats) cell.seats = seats;
    }
  }
  const cabins = Object.keys(c);
  if (!cabins.length) return { na: 1 };
  for (const cab of cabins) {
    const cell = c[cab];
    if (cell.m) { // priced: cheapest first, at most 15 flights; seat counts stay on each flight
      cell.f.sort((a, b) => (a.m || 9e9) - (b.m || 9e9) || a.s - b.s);
      cell.f = cell.f.slice(0, 15);
      delete cell.seats;
    } else { // seats only (milesInfo didn't answer): cxView's seat layout, flights with { q: { J: 3 } }
      cell.n = cell.f.length;
      cell.nonstop = cell.f.some((f) => !f.s);
      cell.f = cell.f.slice(0, 15).map((f) => ({ n: f.n, p: f.p, s: f.s, q: { [cab]: f.q } }));
    }
  }
  const lo = Math.min(...cabins.map((cab) => c[cab].m || Infinity));
  return Number.isFinite(lo) ? { c, lo } : { c };
}

// ---------- page ----------
if (typeof document !== 'undefined' && document.getElementById('search-results')) {
  const st = { pair: '', date: '', days: 0, run: null, msg: '', err: false };
  const installed = () => Boolean(document.documentElement.dataset.asrExt);
  const tzOf = (code) => AP.byCode.get(code)?.tz || '';
  const nameOf = (c) => (typeof airportCity === 'function' ? airportCity(c) : '') || c;
  const md = (d) => `${+d.slice(5, 7)}/${+d.slice(8)}`;
  const addDays = (iso, n) => { const t = new Date(`${iso}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const send = (msg) => window.postMessage({ tag: 'asr-site', ...msg }, location.origin);
  const box = () => document.getElementById('cxc-ext');

  // The route on show: the searched pairs; the run's own route once a search has started.
  const pairs = () => cxeRoutePairs(state.route);
  const defaults = () => {
    const ps = pairs();
    if (!ps.some(([a, b]) => `${a}>${b}` === st.pair)) st.pair = ps[0] ? `${ps[0][0]}>${ps[0][1]}` : '';
    const today = isoDate(0);
    if (!st.date || st.date < today) st.date = state.start && state.start >= today ? state.start : today;
    if (!st.days) {
      const span = state.start && state.end ? Math.round((Date.parse(state.end) - Date.parse(state.start)) / 864e5) + 1 : 30;
      st.days = CXE_DAY_CHOICES.find((n) => n >= span) || 30;
    }
  };

  function route() { // the run as a 國泰哩程日曆 route (cxcal.js / cxlive.js)
    const r = st.run;
    const days = {};
    for (const [d, v] of Object.entries(r.days)) if (v) days[d] = v;
    return { v: 1, source: 'extension', from: nameOf(r.from), to: nameOf(r.to), fc: r.from, tc: r.to, at: r.at, days, range: { from: r.date, to: addDays(r.date, r.n - 1) } };
  }
  function statusText() {
    const r = st.run;
    if (!r) return st.msg;
    const got = Object.keys(r.days).length;
    const open = Object.values(r.days).filter((v) => v && v.c).length;
    const miss = Object.values(r.days).filter((v) => v === null).length;
    const tail = miss ? `；${miss} 天國泰沒有回應` : '';
    if (r.phase === 'queued') return '已在背景打開國泰官網，等它準備好…';
    if (r.phase === 'login') return '國泰要你先登入或通過驗證：已切到國泰的分頁，完成後會自動繼續查。';
    if (r.phase === 'run') return `查詢中 ${got}/${r.n} 天，有位 ${open} 天${tail}。可以繼續用本站，查完國泰分頁會自己關掉。`;
    if (r.phase === 'done') return `查完 ${r.n} 天（${md(r.date)}–${md(addDays(r.date, r.n - 1))}），有位 ${open} 天${tail}。`;
    if (r.phase === 'blocked') return `國泰連續 3 天沒有回應，先停下來（可能是被擋或查詢過期）。已查到的 ${got} 天留在下面；過一陣子再試，或到國泰分頁看看。`;
    if (r.phase === 'closed') return `國泰的分頁被關掉了，查詢停在 ${got}/${r.n} 天。`;
    if (r.phase === 'error') return '外掛沒有回應：請重新整理這一頁再試。';
    return '';
  }
  const busy = () => st.run && ['queued', 'login', 'run'].includes(st.run.phase);

  function html() {
    if (!installed()) return '';
    defaults();
    const ps = pairs();
    if (!ps.length) return '';
    const opt = (v, label, on) => `<option value="${esc(v)}"${on ? ' selected' : ''}>${esc(label)}</option>`;
    const b = busy();
    return `<div id="cxc-ext" class="cxe">
      <p class="hint">用你電腦上的「機票搜索雷達：國泰查詢」外掛，在背景開一個國泰官網分頁，一天一天查亞洲萬里通獎勵位（每天間隔 1–2 秒）。查詢都從你自己的瀏覽器發出，不經過本站，也不碰你的密碼。</p>
      <div class="cxe-form">
        <label>航線 <select id="cxe-pair"${b ? ' disabled' : ''}>${ps.map(([a, z]) => opt(`${a}>${z}`, `${a} → ${z}`, `${a}>${z}` === st.pair)).join('')}</select></label>
        <label>從 <input type="date" id="cxe-date" value="${esc(st.date)}" min="${isoDate(0)}"${b ? ' disabled' : ''}></label>
        <label>查 <select id="cxe-days"${b ? ' disabled' : ''}>${CXE_DAY_CHOICES.map((n) => opt(n, `${n} 天`, n === st.days)).join('')}</select></label>
        ${b ? '<button type="button" class="outline" id="cxe-stop">停止</button>' : '<button type="button" class="primary" id="cxe-go">開始查</button>'}
      </div>
      <p class="cxe-st" role="status" aria-live="polite">${esc(statusText())}</p>
      <div class="cxp cx-live-cal cxe-cal"${st.run ? '' : ' hidden'}></div>
      <p class="hint cxe-src"${st.run && !busy() ? '' : ' hidden'}>這些資料是你的瀏覽器剛從國泰官網查到的，本站只負責顯示。哩數是國泰官網顯示的每人單程哩數，未含稅金與附加費；座位數 9 表示 9 位以上。機位隨時會變，開票前請到國泰官網確認。</p>
    </div>`;
  }

  const cal = { ym: '', sel: '' };
  function paint() {
    const el = box();
    if (!el) return;
    el.querySelector('.cxe-st').textContent = statusText();
    const calBox = el.querySelector('.cxe-cal');
    const src = el.querySelector('.cxe-src');
    if (st.run) {
      calBox.hidden = false;
      const r = route();
      if (!cal.sel) cal.sel = Object.keys(r.days).sort().find((d) => r.days[d].c) || '';
      // Seats without miles (Cathay's milesInfo didn't answer) are priced 「約」 on the Asia Miles chart (cxlive.js).
      if (!cal.est && typeof window.cxEst === 'function') {
        cal.est = window.cxEst;
        if (typeof window.cxEstReady === 'function') window.cxEstReady().then(() => { if (st.run) paint(); }, () => {});
      }
      if (typeof CXCAL === 'object') {
        if (!document.getElementById('cx-css')) { const s = document.createElement('style'); s.id = 'cx-css'; s.textContent = CXCAL.cxCss(); document.head.append(s); }
        CXCAL.cxView(calBox, r, cal);
      }
      src.hidden = busy();
      // The owner keeps it on the site (cxlive.js; passcode), so the route search shows it as 國泰官網實查.
      if (!busy() && typeof cxLiveSave === 'function' && Object.keys(r.days).length && !src.querySelector('#cx-save')) cxLiveSave(src, r);
    } else { calBox.hidden = true; src.hidden = true; }
  }
  const repaintForm = () => { if (box()) box().outerHTML = html(); wire(); paint(); };

  function wire() {
    const el = box();
    if (!el) return;
    el.querySelector('#cxe-pair')?.addEventListener('change', (e) => { st.pair = e.target.value; });
    el.querySelector('#cxe-date')?.addEventListener('change', (e) => { st.date = e.target.value; });
    el.querySelector('#cxe-days')?.addEventListener('change', (e) => { st.days = Number(e.target.value); });
    el.querySelector('#cxe-go')?.addEventListener('click', () => {
      const [from, to] = st.pair.split('>');
      if (!from || !to || !st.date) return;
      st.run = { from, to, date: st.date < isoDate(0) ? isoDate(0) : st.date, n: st.days, days: {}, at: Date.now(), phase: 'queued' };
      cal.ym = ''; cal.sel = '';
      send({ type: 'cx-search', job: { from, to, date: st.run.date, days: st.run.n } });
      repaintForm();
    });
    el.querySelector('#cxe-stop')?.addEventListener('click', () => {
      send({ type: 'cx-cancel' });
      if (st.run) st.run.phase = 'closed';
      repaintForm();
    });
  }

  // The extension's answers (site-bridge.js).
  window.addEventListener('message', (e) => {
    if (e.source !== window || e.data?.tag !== 'asr-ext' || !st.run) return;
    const m = e.data;
    const r = st.run;
    const was = busy();
    if (m.type === 'cx-queued') r.phase = 'queued';
    else if (m.type === 'cx-need-session') r.phase = 'login';
    else if (m.type === 'cx-started') r.phase = 'run';
    else if (m.type === 'cx-day' && /^\d{4}-\d{2}-\d{2}$/.test(m.date || '')) {
      r.phase = 'run';
      r.days[m.date] = m.failed ? null : cxeDay(Array.isArray(m.rows) ? m.rows : [], tzOf);
      r.at = Date.now();
    } else if (m.type === 'cx-done') r.phase = 'done';
    else if (m.type === 'cx-stopped') r.phase = m.reason === 'blocked' ? 'blocked' : 'closed';
    else if (m.type === 'cx-error') r.phase = 'error';
    else return;
    if (was !== busy()) repaintForm(); else paint();
  });

  window.cxExtPart = {
    available: () => installed() && pairs().length > 0,
    html,
    after: () => { wire(); paint(); },
  };
  // The extension's mark can land after the first results: draw the card again so the action shows.
  if (!installed()) {
    const mo = new MutationObserver(() => { if (installed()) { mo.disconnect(); if (typeof cxCardRedraw === 'function') cxCardRedraw(); } });
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-asr-ext'] });
  }
}

if (typeof module === 'object' && module.exports) module.exports = { cxeRoutePairs, cxeClock, cxeDay, cxeDur, CXE_DAY_CHOICES };
