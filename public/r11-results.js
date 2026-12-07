// ---------- 航線查詢 results, round 11 ----------
// A1: a title bar under the 「找到…」 line saying which route, dates, cabin and filters were searched, with 修改搜尋.
// A2: each 最划算 card starts with its program's own airline mark (r11ProgLogo, called by app.js resultParts).
// B1: the 各計畫比較 header row stays under the site's sticky bar: a copy of the table's header, as wide as the real
//     one and scrolled with it sideways, shown once the real header has scrolled away (the table sits in a sideways
//     scroll box, so its own header cannot stick to the page).
// B2: phones choose 表格｜依日期 above the table; 依日期 is one card per date, cheapest program first. Each line opens
//     the same 航班明細 as the table cell. The choice is kept on the device.
// B3: 回到頂端, a round button bottom right once the page has scrolled one and a half screens.
// Loaded with the page after logos.js. It wraps app.js's runSearch, renderSearch and renderMatrix (globals) to know
// when to draw; it spends nothing.

// ---------- pure logic (test/r11-results.test.js) ----------
const R11_CABIN = { Y: '經濟艙', W: '豪華經濟艙', J: '商務艙', F: '頭等艙' };
const R11_ALLIANCE = { oneworld: '寰宇一家', star: '星空聯盟', skyteam: '天合聯盟' };

// 「2027/1/10 – 2/10・32 天」: the year once (again on the end only when it differs), the day count inclusive.
function r11DateRange(s, e) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e || '') || e < s) e = s;
  const md = (iso) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
  const days = Math.round((Date.parse(e) - Date.parse(s)) / 864e5) + 1;
  const from = `${s.slice(0, 4)}/${md(s)}`;
  if (e === s) return `${from}・1 天`;
  return `${from} – ${e.slice(0, 4) !== s.slice(0, 4) ? `${e.slice(0, 4)}/` : ''}${md(e)}・${days} 天`;
}

// One end of the route: 「TPE、TSA」 and 「台北」. codes: 'TPE,TSA'; name(code) → its Chinese name or ''; groups:
// [{ zh, codes }] (multi-airport cities). Four codes or more show the first two and how many in all.
function r11Place(codes, { name = () => '', groups = [] } = {}) {
  const list = [...new Set(String(codes || '').split(/[,\s、]+/).map((c) => c.trim().toUpperCase()).filter(Boolean))];
  if (!list.length) return { codes: '', city: '', all: '' };
  const all = list.join('、');
  const shown = list.length > 3 ? `${list.slice(0, 2).join('、')} 等 ${list.length} 個` : all;
  const group = list.length > 1 && groups.find((g) => list.every((c) => (g.codes || []).includes(c)));
  const names = list.map((c) => name(c) || '').filter(Boolean);
  let city = '';
  if (group) city = group.zh;
  else if (list.length === 1) city = names[0] || '';
  else if (names.length === list.length && list.length === 2) city = names.join('、');
  else if (names.length) city = `${names[0]} 等 ${list.length} 個機場`;
  return { codes: shown, city, all };
}

// The chips after the route: cabin, dates, then only the filters that are set. p: the search's share-link params as
// a plain object { s, e, c, al, a, direct, n }; cabin: the cabin shown now (the results' switch can change it).
function r11Chips(p, { cabin, airlineName = (c) => c } = {}) {
  const out = [];
  const c = cabin || p.c || 'J';
  if (R11_CABIN[c]) out.push({ k: 'cabin', t: R11_CABIN[c] });
  const dates = r11DateRange(p.s, p.e || p.s);
  if (dates) out.push({ k: 'dates', t: dates });
  if (p.a) out.push({ k: 'carrier', t: airlineName(p.a) || p.a });
  else if (R11_ALLIANCE[p.al]) out.push({ k: 'alliance', t: R11_ALLIANCE[p.al] });
  if (p.direct === '1' || p.direct === true) out.push({ k: 'direct', t: '只看直飛' });
  if (Number(p.n) > 1) out.push({ k: 'pax', t: `至少 ${Number(p.n)} 位` });
  return out;
}

// The airline that runs a seats.aero program (Aeroplan → AC), from data/programs.json; '' when none is listed.
function r11ProgAirline(source, programs) {
  const list = programs?.programs || programs || [];
  const p = Array.isArray(list) ? list.find((x) => x.seatsAeroSource === source || x.id === source) : null;
  return p && /^[A-Z0-9]{2}$/.test(p.airline || '') ? p.airline : '';
}

// 依日期: one entry per date (oldest first), each listing the programs with seats that day, fewest miles first.
// rows: the visible result rows; sources: the programs shown in the table (its columns); day: the one picked date
// or null. An estimate (亞洲萬里通估算) opens the seats it was priced from, as its table cell does.
function r11ByDate(rows, cabin, sources, day = null) {
  const keep = new Set(sources || []);
  const by = new Map();
  for (const r of rows || []) {
    const x = r.cabins?.[cabin];
    if (!x?.available || !x.miles || (sources && !keep.has(r.source)) || (day && r.date !== day)) continue;
    if (!by.has(r.date)) by.set(r.date, []);
    by.get(r.date).push({
      id: r.estimate ? x.refId : r.id, row: r, source: r.source, origin: r.origin, destination: r.destination,
      miles: x.miles, taxes: x.taxes || null, seats: x.seats || 0, direct: Boolean(x.direct), airlines: x.airlines || '',
      estimate: Boolean(r.estimate), refSource: x.refSource || '',
    });
  }
  return [...by.keys()].sort().map((date) => {
    const items = by.get(date).sort((a, b) => a.miles - b.miles || (a.estimate - b.estimate) || a.source.localeCompare(b.source));
    return { date, routes: [...new Set(items.map((i) => `${i.origin}|${i.destination}`))].length, low: items[0].miles, items };
  });
}

// ---------- page ----------
if (typeof document !== 'undefined' && document.getElementById('search-results')) {
  const R11_VIEW_KEY = 'mxView'; // 'table' | 'date' (phones only)
  const phone = window.matchMedia('(max-width: 640px)');
  const viewGet = () => { try { return localStorage.getItem(R11_VIEW_KEY) === 'date' ? 'date' : 'table'; } catch { return 'table'; } };
  const viewSet = (v) => { try { localStorage.setItem(R11_VIEW_KEY, v); } catch { /* private mode */ } };
  const airportName = (code) => {
    const a = typeof AP === 'object' && AP.byCode?.get(code);
    return a ? a.zh || a.city : data.airportNames?.names?.[code] || '';
  };

  // ----- A2: the program's airline mark on its 最划算 card -----
  window.r11ProgLogo = (source) => {
    const code = r11ProgAirline(source, data.programs);
    return code && typeof airlineLogo === 'function' ? airlineLogo(code, 'r11-pl') : '';
  };

  // ----- A1: the route title bar -----
  let barParams = null; // the finished search's share-link params
  const plane = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="currentColor" d="M21.5 15.5v-2l-8-5V3.2a1.5 1.5 0 0 0-3 0v5.3l-8 5v2l8-2.5v5.2l-2 1.5V21l3.5-1 3.5 1v-1.3l-2-1.5V13z" transform="rotate(90 12 12)"/></svg>';
  function barEl() {
    let el = document.getElementById('rt-bar');
    if (!el) {
      el = document.createElement('section');
      el.id = 'rt-bar';
      el.className = 'rt-bar';
      el.setAttribute('aria-label', '這次搜尋的條件');
      el.hidden = true;
      document.getElementById('search-status').after(el);
      el.addEventListener('click', (e) => { if (e.target.closest('.rt-edit')) editSearch(); });
    }
    return el;
  }
  function barDraw() {
    const el = barEl();
    if (!barParams) { el.hidden = true; return; }
    const opts = { name: airportName, groups: data.airportNames?.groups || (typeof AP === 'object' ? AP.groups : []) || [] };
    const from = r11Place(barParams.o, opts);
    const to = r11Place(barParams.d, opts);
    const chips = r11Chips(barParams, { cabin: state.cabin, airlineName: typeof airlineZh === 'function' ? airlineZh : undefined });
    const end = (pl, cls) => `<div class="rt-end ${cls}"${pl.all !== pl.codes ? ` title="${esc(pl.all)}"` : ''}><b class="rt-code${pl.codes.length > 4 ? ' rt-multi' : ''}">${esc(pl.codes)}</b>${pl.city ? `<small class="rt-city">${esc(pl.city)}</small>` : ''}</div>`;
    el.innerHTML = `<div class="rt-route"><span class="sr-only">${esc(from.all)} 到 ${esc(to.all)}</span>${end(from, 'rt-from')}<span class="rt-line" aria-hidden="true"><i>${plane}</i></span>${end(to, 'rt-to')}</div>
      <ul class="rt-chips" aria-label="條件">${chips.map((c) => `<li class="rt-chip" data-k="${c.k}">${esc(c.t)}</li>`).join('')}</ul>
      <button type="button" class="outline rt-edit">修改搜尋</button>`;
    el.hidden = false;
  }
  // Only the cabin chip follows the results' cabin switch (renderSearch runs on every switch).
  function barCabin() {
    const chip = document.querySelector('#rt-bar .rt-chip[data-k="cabin"]');
    if (chip && R11_CABIN[state.cabin] && chip.textContent !== R11_CABIN[state.cabin]) chip.textContent = R11_CABIN[state.cabin];
  }
  function editSearch() {
    const form = document.getElementById('search-form');
    if (!form) return;
    form.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    document.getElementById('f-origin')?.focus({ preventScroll: true });
  }
  onSearchDone((e) => {
    barParams = Object.fromEntries(new URLSearchParams(e.detail.share));
    barDraw();
  });

  // ----- B1: the comparison table's header stays in view -----
  let pin = null; // { host, wrap, table, head, box, ro }
  const hdrH = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--hdr-h')) || 0;
  function pinWidths() {
    if (!pin || !pin.table.isConnected) return;
    const real = pin.table.tHead?.rows[0]?.cells;
    const copy = pin.box.querySelector('thead tr')?.cells;
    if (!real || !copy || real.length !== copy.length) return;
    pin.box.querySelector('table').style.width = `${pin.table.getBoundingClientRect().width}px`;
    for (let i = 0; i < real.length; i++) {
      const w = `${real[i].getBoundingClientRect().width}px`;
      copy[i].style.width = w; copy[i].style.minWidth = w; copy[i].style.maxWidth = w;
    }
    pin.box.style.height = `${pin.table.tHead.getBoundingClientRect().height}px`;
    pin.box.scrollLeft = pin.wrap.scrollLeft;
  }
  function pinShow() {
    if (!pin || !pin.table.isConnected) return;
    const top = hdrH();
    const head = pin.table.tHead.getBoundingClientRect();
    const t = pin.table.getBoundingClientRect();
    const on = !pin.host.classList.contains('bd-on') && head.height > 0 && head.top < top && t.bottom > top + head.height * 2;
    if (pin.box.classList.contains('on') !== on) {
      pin.box.classList.toggle('on', on);
      if (on) pinWidths();
    }
  }
  function pinSetup(host) {
    pin?.ro?.disconnect();
    pin = null;
    const wrap = host.querySelector('.table-wrap');
    const table = wrap?.querySelector('table.mx');
    if (!table?.tHead) return;
    const holder = document.createElement('div');
    holder.className = 'mx-pin';
    holder.innerHTML = `<div class="mx-float" aria-hidden="true" inert><table class="mx">${table.tHead.outerHTML}</table></div>`;
    wrap.before(holder);
    pin = { host, wrap, table, box: holder.firstElementChild };
    wrap.addEventListener('scroll', () => { if (pin?.wrap === wrap) pin.box.scrollLeft = wrap.scrollLeft; }, { passive: true });
    if (window.ResizeObserver) { pin.ro = new ResizeObserver(() => pinWidths()); pin.ro.observe(table); }
    pinShow();
  }
  let pinTick = false;
  const onScroll = () => {
    if (pinTick) return;
    pinTick = true;
    requestAnimationFrame(() => { pinTick = false; pinShow(); topShow(); });
  };
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', () => { pinWidths(); onScroll(); });

  // ----- B2: 表格｜依日期 on phones -----
  const BD_FIRST = 30; // dates drawn before 顯示全部
  let bdAll = false;
  function bdSources() {
    const shown = $$('#search-results .chip[data-src]').map((b) => b.dataset.src);
    return (shown.length ? shown : [...new Set(state.results.map((r) => r.source))]).filter((s) => !state.hidden.has(s));
  }
  function bdItemHtml(it, many, low) {
    const title = it.estimate ? `${titleOf(it.row)}（座位來源：${srcName(it.refSource)}）` : titleOf(it.row);
    const meta = [
      typeof carrierLogosHtml === 'function' ? carrierLogosHtml(it.airlines) : esc(it.airlines),
      it.estimate ? '<span>估算</span>' : '',
      it.direct ? '<span>直飛</span>' : '',
      it.seats ? `<span class="${it.seats <= 1 ? 'bd-few' : ''}">剩 ${it.seats} 位</span>` : '',
    ].filter(Boolean).join('');
    return `<button type="button" class="bd-row${!it.estimate && it.miles === low ? ' bd-best' : ''}${it.estimate ? ' bd-est' : ''}" data-id="${esc(it.id)}" data-title="${esc(title)}">
      <span class="bd-prog">${esc(srcName(it.source))}${many ? `<small>${esc(it.origin)} → ${esc(it.destination)}</small>` : ''}</span>
      <span class="bd-miles"><b>${it.estimate ? '≈' : ''}${fmt(it.miles)}</b> 哩${it.taxes ? `<small>＋${esc(taxText(it.taxes))}</small>` : ''}</span>
      <span class="bd-meta">${meta}</span>
    </button>`;
  }
  function bdDraw(host) {
    const list = host.querySelector('.bd-list');
    if (!list) return;
    if (!host.classList.contains('bd-on') || !phone.matches) { list.innerHTML = ''; return; }
    const groups = r11ByDate(visibleRows(), state.cabin, bdSources(), state.day);
    const real = groups.flatMap((g) => g.items.filter((i) => !i.estimate).map((i) => i.miles));
    const low = real.length ? Math.min(...real) : null;
    const shown = bdAll ? groups : groups.slice(0, BD_FIRST);
    list.innerHTML = groups.length ? `${shown.map((g) => {
      const one = g.routes === 1 ? `${g.items[0].origin} → ${g.items[0].destination}` : '';
      return `<section class="bd-day" aria-label="${esc(dayLabel(g.date))}"><h3>${esc(dayLabel(g.date))}${one ? `<small>${esc(one)}</small>` : ''}<small class="bd-n">${g.items.length} 個計畫</small></h3>
        <div class="bd-rows">${g.items.map((it) => bdItemHtml(it, g.routes > 1, low)).join('')}</div></section>`;
    }).join('')}${shown.length < groups.length ? `<button type="button" class="outline more-rows bd-more">顯示全部 ${groups.length} 天（目前 ${shown.length} 天）</button>` : ''}`
      : '<p class="hint">沒有可以顯示的日期。</p>';
  }
  function viewApply(host) {
    const v = viewGet();
    host.classList.toggle('bd-on', v === 'date');
    for (const b of host.querySelectorAll('.mx-view button')) b.setAttribute('aria-pressed', String(b.dataset.view === v));
    bdDraw(host);
    pinShow();
  }
  function viewSetup(host) {
    if (!host.querySelector('.table-wrap')) return;
    host.insertAdjacentHTML('afterbegin', '<div class="mx-view seg-btns" role="group" aria-label="比較方式"><button type="button" data-view="table">表格</button><button type="button" data-view="date">依日期</button></div>');
    host.insertAdjacentHTML('beforeend', '<div class="bd-list"></div>');
    viewApply(host);
  }
  phone.addEventListener?.('change', () => { const host = document.getElementById('matrix-host'); if (host?.querySelector('.bd-list')) viewApply(host); });
  document.getElementById('search-results').addEventListener('click', (e) => {
    const v = e.target.closest('.mx-view button');
    const host = document.getElementById('matrix-host');
    if (v && host) {
      if (viewGet() !== v.dataset.view) { viewSet(v.dataset.view); viewApply(host); }
      return;
    }
    if (e.target.closest('.bd-more') && host) { bdAll = true; bdDraw(host); return; }
    const row = e.target.closest('.bd-row[data-id]');
    if (row) openTrips(row.dataset.id, row.dataset.title, state.cabin, row);
  });

  // ----- hooks into app.js -----
  if (typeof runSearch === 'function') {
    const run0 = runSearch;
    // Its first part runs at once (the share is checked, the dates moved off past days), so the bar can say what is
    // being searched while the answer is on its way; a range that has passed is not searched and hides it.
    window.runSearch = function (...a) {
      const out = run0.apply(this, a);
      const sh = a[0];
      barParams = sh && typeof sh.get === 'function' && !sh.past ? Object.fromEntries(sh) : null;
      bdAll = false;
      barDraw();
      return out;
    };
  }
  if (typeof renderSearch === 'function') {
    const rs0 = renderSearch;
    window.renderSearch = function (...a) { const out = rs0.apply(this, a); barCabin(); return out; };
  }
  if (typeof renderMatrix === 'function') {
    const rm0 = renderMatrix;
    window.renderMatrix = function (...a) {
      const out = rm0.apply(this, a);
      const host = document.getElementById('matrix-host');
      if (host) { pinSetup(host); viewSetup(host); }
      return out;
    };
  }
  // Results drawn before this script ran (a share link answered fast): set them up now.
  if (document.querySelector('#matrix-host .table-wrap') && !document.querySelector('#matrix-host .mx-pin')) {
    const host = document.getElementById('matrix-host');
    pinSetup(host); viewSetup(host);
  }

  // ----- B3: 回到頂端 -----
  const toTop = document.createElement('button');
  toTop.type = 'button';
  toTop.className = 'to-top';
  toTop.hidden = true;
  toTop.setAttribute('aria-label', '回到頂端');
  toTop.title = '回到頂端';
  toTop.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>';
  toTop.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    toTop.blur();
  });
  document.body.append(toTop);
  function topShow() {
    const on = window.scrollY > window.innerHeight * 1.5;
    if (toTop.hidden === on) toTop.hidden = !on;
  }
  topShow();
}

if (typeof module === 'object' && module.exports) module.exports = { r11DateRange, r11Place, r11Chips, r11ProgAirline, r11ByDate };
