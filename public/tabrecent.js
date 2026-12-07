// 區域探索 and 查飯店: a 「最近搜尋」 row under the form while nothing has been searched yet: this device's last three
// searches on that tab (newest first, one per route or city), or three examples when there are none. A pill fills the
// form and runs that search, like pressing the tab's own search button (a click, never on page load). The row hides
// while results are on screen. 查現金票 has none: its searches spend paid quota.
// Classic script after app.js and features.js; uses their globals ($, esc, store, ymd, mmdd, isoDate, dataReady,
// applyExploreShare) and, on 查飯店, hotels.js's (hotelDate, searchHotels). Storage may be missing: store.* catch.

const TR_MAX = 3;
const TR_KEYS = { explore: 'recentExplore', hotels: 'recentHotels' };

// The list with `entry` first: an older entry with the same id goes, then at most `max`. Anything malformed (an old
// or hand-edited copy) is dropped.
function tabRecentPush(list, entry, max = TR_MAX) {
  const ok = (Array.isArray(list) ? list : []).filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && x.id !== entry.id);
  return [entry, ...ok].slice(0, max);
}
// This device's list for the tab; entries that could not be drawn or run are left out.
const TR_VALID = { explore: (x) => typeof x.q === 'string' && typeof x.label === 'string', hotels: (x) => typeof x.where === 'string' && x.where.trim() !== '' };
function tabRecentList(tab) {
  const v = store.get(TR_KEYS[tab], []);
  return (Array.isArray(v) ? v : []).filter((x) => x && typeof x.id === 'string' && TR_VALID[tab](x)).slice(0, TR_MAX);
}

// One entry per tab. Explore: the program, regions and cabin are the route (its id); the dates go along. Hotels: the city.
const TR_CABIN = { Y: '經濟', W: '豪經', J: '商務', F: '頭等' };
function exploreRecentEntry(form) {
  const f = new FormData(form);
  const text = (name) => form[name]?.selectedOptions?.[0]?.textContent?.trim() || '';
  const q = new URLSearchParams();
  for (const [k, v] of f) if (v) q.set(k, v);
  const label = `${text('program')}・${text('origin_region') || '全部區域'} → ${text('destination_region') || '全部區域'}・${TR_CABIN[f.get('cabin')] || '商務'}`;
  return { id: ['program', 'origin_region', 'destination_region', 'cabin'].map((k) => f.get(k) || '').join('|'), q: q.toString(), label };
}
const hotelRecentEntry = ({ where, date, flex, nights }) => ({ id: String(where).trim().toLowerCase(), where: String(where).trim(), date, flex, nights });

function tabRecentAdd(tab, entry) {
  if (!TR_KEYS[tab] || !entry?.id) return;
  store.set(TR_KEYS[tab], tabRecentPush(tabRecentList(tab), entry));
}

// Examples when this device has searched nothing here yet: programs and regions the form offers; near-future dates.
function tabRecentExamples(tab) {
  if (tab === 'explore') {
    return [['aeroplan', 'Asia', 'North America', '加航 Aeroplan・亞洲 → 北美・商務'], ['flyingblue', 'Asia', 'Europe', '法荷航 Flying Blue・亞洲 → 歐洲・商務'], ['alaska', 'Asia', 'Asia', '阿拉斯加 Atmos・亞洲 → 亞洲・商務']]
      .map(([program, o, d, label]) => ({ id: label, q: new URLSearchParams({ program, origin_region: o, destination_region: d, cabin: 'J' }).toString(), label }));
  }
  return [['東京', 21, 2], ['曼谷', 30, 3], ['峇里島', 45, 3]].map(([where, days, nights]) => ({ id: where, where, date: isoDate(days), nights }));
}

function tabRecentLabel(tab, e) {
  if (tab === 'explore') {
    const q = new URLSearchParams(e.q);
    const s = q.get('start');
    const end = q.get('end') || s;
    // 2027/1/16–1/30: the year once.
    return `${e.label}${s ? `　${ymd(s)}${end !== s ? `–${end.slice(0, 4) === s.slice(0, 4) ? mmdd(end) : ymd(end)}` : ''}` : ''}`;
  }
  const date = e.date && e.date >= isoDate(0) ? e.date : '';
  return `${e.where}${date ? `　${ymd(date)} 入住` : ''}${e.nights > 1 ? `・${e.nights} 晚` : ''}`;
}

const TR_HOSTS = {
  explore: { form: '#explore-form', results: '#explore-results' },
  hotels: { form: '#hotel-form', results: '#hotels-results' },
};
function tabRecentRender(tab) {
  const row = $(`#tr-${tab}`);
  if (!row) return;
  const mine = tabRecentList(tab);
  const list = mine.length ? mine : tabRecentExamples(tab);
  row.setAttribute('aria-label', mine.length ? '最近搜尋' : '搜尋範例');
  row.innerHTML = `<span class="presets-label">${mine.length ? '最近搜尋' : '試試看'}</span>${list.map((e, i) => `<button type="button" class="tr-pill" data-i="${i}">${tabRecentLabel(tab, e).split('　').map((x, k) => (k ? `　<span class="tr-when">${esc(x)}</span>` : esc(x))).join('')}</button>`).join('')}${mine.length ? '<button type="button" class="rm-all" data-tr-clear>清除</button>' : ''}`;
  row.querySelectorAll('.tr-pill').forEach((b) => b.addEventListener('click', () => tabRecentRun(tab, list[b.dataset.i])));
  row.querySelector('[data-tr-clear]')?.addEventListener('click', () => { store.del(TR_KEYS[tab]); tabRecentRender(tab); });
}
function tabRecentRun(tab, e) {
  if (!e) return;
  if (tab === 'explore') return applyExploreShare(new URLSearchParams(e.q)); // fills the form, keeps its dates if none, submits
  const f = $('#hotel-form');
  if (!f || typeof searchHotels !== 'function' || typeof hotelDate === 'undefined') return;
  f.where.value = e.where;
  if (e.date && e.date >= isoDate(0)) hotelDate.set(e.date);
  if ([0, 3, 7, 14].includes(Number(e.flex))) f.flex.value = String(e.flex);
  if (Number(e.nights) >= 1 && Number(e.nights) <= 5) f.nights.value = String(e.nights);
  searchHotels();
}

// Puts the row under the tab's form (once) and keeps it hidden while the results box has something in it.
function tabRecentMount(tab) {
  const host = TR_HOSTS[tab];
  const form = host && $(host.form);
  const results = host && $(host.results);
  if (!form || !results || $(`#tr-${tab}`)) return;
  form.insertAdjacentHTML('afterend', `<div class="presets tab-recent" id="tr-${tab}" role="group"></div>`);
  const row = $(`#tr-${tab}`);
  const sync = () => {
    const showing = results.childElementCount > 0;
    if (!showing && row.hidden !== showing) tabRecentRender(tab); // back to empty: the list may have changed
    row.hidden = showing;
  };
  tabRecentRender(tab);
  sync();
  new MutationObserver(sync).observe(results, { childList: true });
  // 區域探索 records on its own submit (hotels.js calls tabRecentAdd once the form checks out).
  if (tab === 'explore') form.addEventListener('submit', () => tabRecentAdd('explore', exploreRecentEntry(form)));
}
// 區域探索's program list arrives with the data (app.js init calls this then; this covers a script that came late).
if (typeof dataReady !== 'undefined' && dataReady) tabRecentMount('explore');
