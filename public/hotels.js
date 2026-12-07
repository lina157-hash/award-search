// 查飯店: hotel award nights (points) from rooms.aero, valued against the cash rate and the user's own points.
// Classic script loaded after app.js and features.js; shares their globals ($, esc, fmt, api, store, wallet, reachHotel…).

const HOTEL_NAMES = { marriott: '萬豪 Bonvoy', hilton: '希爾頓 Honors', ihg: '洲際 IHG', hyatt: '凱悅 World of Hyatt', choice: 'Choice', wyndham: '溫德姆 Wyndham', iprefer: 'I Prefer' };
const HOTEL_SHORT = { marriott: '萬豪', hilton: '希爾頓', ihg: '洲際', hyatt: '凱悅', choice: 'Choice', wyndham: '溫德姆', iprefer: 'I Prefer', accor: '雅高', shangrila: '香格里拉' };
// rooms.aero chains; 雅高 is priced from Booking.com cash rates (quota, passcode), 香格里拉 only links to its own site.
const ROOMS_PROGRAMS = ['marriott', 'hilton', 'ihg', 'hyatt'];
// Shangri-La publishes no search URL that takes a city and dates (checked 2026-10), so these are the stable pages.
const SL_REDEEM_URL = 'https://www.shangri-la.com/en/corporate/shangrilacircle/redeem-points/';
const SL_HOTELS_URL = 'https://www.shangri-la.com/en/find-a-hotel/';
// Typical value of one point in US cents (The Points Guy, 2026/10). A stay worth 30% more than this is marked as a good use.
const POINT_VALUE_CENTS = { marriott: 0.75, hilton: 0.4, ihg: 0.6, hyatt: 1.7 };
const HOTEL_GOOD = 1.3;
// Brands of the four chains, for the brand filter and the 等級 sort. rooms.aero has no star rating, so 等級 is each chain's
// own brand tier (4 奢華 luxury, 3 高級 premium/full service, 2 精選 select/lifestyle, 1 經濟 midscale/essentials).
// rooms.aero's brand codes are matched first (they differ per chain and are not always the obvious ones, e.g. IHG HICP is
// Crowne Plaza), then the hotel name. Order matters: longer names before the ones they contain.
const HOTEL_TIERS = { 4: '奢華', 3: '高級', 2: '精選', 1: '經濟' };
const HOTEL_BRANDS = [
  // [chain, English, 中文, tier, rooms.aero codes, name pattern]
  ['marriott', 'Ritz-Carlton', '麗思卡爾頓', 4, ['RZ'], /ritz-carlton/i],
  ['marriott', 'St. Regis', '瑞吉', 4, ['XR'], /st\.? regis/i],
  ['marriott', 'Luxury Collection', '豪華精選', 4, ['LC'], /luxury collection/i],
  ['marriott', 'EDITION', 'EDITION', 4, ['EB'], /\bedition\b/i],
  ['marriott', 'Bulgari', '寶格麗', 4, ['BG'], /bulgari/i],
  ['marriott', 'JW Marriott', 'JW 萬豪', 4, ['JW'], /\bjw marriott/i],
  ['marriott', 'W Hotels', 'W 酒店', 4, ['WH'], /^w /i],
  ['marriott', 'Autograph Collection', '傲途格精選', 3, ['AK'], /autograph collection/i],
  ['marriott', 'Tribute Portfolio', '臻品之選', 3, ['TX'], /tribute portfolio/i],
  ['marriott', 'Design Hotels', 'Design Hotels', 3, ['DS'], /design hotels/i],
  ['marriott', 'Four Points Flex', '福朋 Flex', 1, ['XF'], /four points flex/i],
  ['marriott', 'Four Points', '福朋喜來登', 2, ['FP'], /four points/i],
  ['marriott', 'Sheraton', '喜來登', 3, ['SI'], /sheraton/i],
  ['marriott', 'Westin', '威斯汀', 3, ['WI'], /westin/i],
  ['marriott', 'Le Méridien', '艾美', 3, ['MD'], /m[ée]ridien/i],
  ['marriott', 'Renaissance', '萬麗', 3, ['BR'], /renaissance/i],
  ['marriott', 'Delta', '德爾塔', 3, ['DE'], /^delta hotels/i],
  ['marriott', 'Marriott Executive Apartments', '萬豪行政公寓', 3, ['ER'], /executive apartments/i],
  ['marriott', 'Courtyard', '萬怡', 2, ['CY'], /courtyard/i],
  ['marriott', 'AC Hotels', 'AC 酒店', 2, ['AR'], /^ac hotel/i],
  ['marriott', 'Aloft', '雅樂軒', 2, ['AL'], /aloft/i],
  ['marriott', 'Moxy', 'Moxy', 2, ['OX'], /moxy/i],
  ['marriott', 'Element', '源宿', 2, ['EL'], /^element /i],
  ['marriott', 'Residence Inn', '萬豪居家', 2, ['RI'], /residence inn/i],
  ['marriott', 'SpringHill Suites', 'SpringHill Suites', 2, ['SH'], /springhill/i],
  ['marriott', 'Fairfield', '萬楓', 2, ['FI'], /fairfield/i],
  ['marriott', 'TownePlace Suites', 'TownePlace Suites', 2, ['TS'], /towneplace/i],
  ['marriott', 'City Express', 'City Express', 1, ['CE'], /city express/i],
  ['marriott', 'Marriott', '萬豪酒店', 3, ['MC'], /marriott/i],
  ['ihg', 'Six Senses', '六善', 4, ['SIXS'], /six senses/i],
  ['ihg', 'Regent', '麗晶', 4, ['RGNT'], /^regent /i],
  ['ihg', 'InterContinental', '洲際酒店', 4, ['ICON', 'ICAN'], /intercontinental/i],
  ['ihg', 'Vignette Collection', 'Vignette Collection', 3, ['LXLX'], /vignette/i],
  ['ihg', 'Kimpton', '金普頓', 3, ['KIKI'], /kimpton/i],
  ['ihg', 'Hotel Indigo', '英迪格', 3, ['INDG'], /hotel indigo/i],
  ['ihg', 'HUALUXE', '華邑', 3, ['HULX'], /hualuxe/i],
  ['ihg', 'voco', 'voco', 3, ['VXVX'], /^voco /i],
  ['ihg', 'Crowne Plaza', '皇冠假日', 3, ['CRWN', 'CPAN', 'HICP'], /crowne plaza/i],
  ['ihg', 'EVEN Hotels', 'EVEN', 2, ['EVEN'], /^even hotel/i],
  ['ihg', 'Holiday Inn Express', '智選假日', 1, ['HIEX', 'HEXS'], /holiday inn express/i],
  ['ihg', 'Staybridge Suites', 'Staybridge Suites', 2, ['STAY'], /staybridge/i],
  ['ihg', 'Candlewood Suites', 'Candlewood Suites', 1, ['CWSU'], /candlewood/i],
  ['ihg', 'Holiday Inn', '假日', 2, ['HOLI', 'HIAN', 'RESO'], /holiday inn/i],
  ['ihg', 'avid', 'avid', 1, ['AVID'], /^avid /i],
  ['ihg', 'Garner', 'Garner', 1, ['GRNR'], /^garner /i],
  ['hilton', 'Waldorf Astoria', '華爾道夫', 4, ['WA'], /waldorf/i],
  ['hilton', 'LXR', 'LXR', 4, ['OL'], /\blxr\b/i],
  ['hilton', 'Conrad', '康萊德', 4, ['CH'], /conrad/i],
  ['hilton', 'SLH', 'SLH 小型奢華酒店', 4, ['LX'], /\bslh\b|small luxury/i],
  ['hilton', 'Curio Collection', 'Curio Collection', 3, ['QQ'], /curio collection/i],
  ['hilton', 'Tapestry Collection', 'Tapestry Collection', 3, ['UP'], /tapestry collection/i],
  ['hilton', 'Canopy', 'Canopy', 3, ['PY'], /^canopy /i],
  ['hilton', 'Signia', 'Signia', 3, ['SA'], /signia/i],
  ['hilton', 'DoubleTree', '希爾頓逸林', 3, ['DT'], /doubletree/i],
  ['hilton', 'Embassy Suites', 'Embassy Suites', 3, ['ES'], /embassy suites/i],
  ['hilton', 'Hilton Garden Inn', '希爾頓花園', 2, ['GI'], /hilton garden inn/i],
  ['hilton', 'Homewood Suites', 'Homewood Suites', 2, ['HW'], /homewood/i],
  ['hilton', 'Home2 Suites', 'Home2 Suites', 2, ['HT'], /home2/i],
  ['hilton', 'Motto', 'Motto', 2, ['UA'], /^motto /i],
  ['hilton', 'Tempo', 'Tempo', 2, ['TE'], /^tempo /i],
  ['hilton', 'Hampton', '歡朋', 1, ['HP'], /hampton/i],
  ['hilton', 'Tru', 'Tru', 1, ['RU'], /^tru by hilton/i],
  ['hilton', 'Spark', 'Spark', 1, ['SP'], /^spark by hilton/i],
  ['hilton', 'Hilton', '希爾頓酒店', 3, ['HI'], /hilton/i],
  ['hyatt', 'Park Hyatt', '柏悅', 4, ['park'], /park hyatt/i],
  ['hyatt', 'Alila', '阿麗拉', 4, ['alila'], /^alila /i],
  ['hyatt', 'Andaz', '安達仕', 4, ['andaz'], /^andaz /i],
  ['hyatt', 'Thompson', 'Thompson', 4, ['thompson'], /^thompson /i],
  ['hyatt', 'Miraval', 'Miraval', 4, ['miraval'], /miraval/i],
  ['hyatt', 'Grand Hyatt', '君悅', 3, ['grand'], /grand hyatt/i],
  ['hyatt', 'Hyatt Regency', '凱悅酒店', 3, ['regency'], /hyatt regency/i],
  ['hyatt', 'Hyatt Centric', '凱悅尚萃', 3, ['centric'], /hyatt centric/i],
  ['hyatt', 'Unbound Collection', 'Unbound Collection', 3, ['unbound'], /unbound collection/i],
  ['hyatt', 'JdV by Hyatt', 'JdV', 3, ['jdv'], /jdv by hyatt/i],
  ['hyatt', 'Dream', 'Dream', 3, ['dream'], /^dream /i],
  ['hyatt', 'Hyatt Vivid', 'Hyatt Vivid', 3, ['vivid'], /hyatt vivid/i],
  ['hyatt', 'Destination by Hyatt', 'Destination by Hyatt', 3, ['destination'], /destination by hyatt/i],
  ['hyatt', 'Hyatt Place', '凱悅嘉軒', 2, ['place'], /hyatt place/i],
  ['hyatt', 'Hyatt House', '凱悅嘉寓', 2, ['house'], /hyatt house/i],
  ['hyatt', 'Caption', 'Caption', 2, ['caption'], /caption by hyatt/i],
  ['hyatt', 'Unscripted', 'Unscripted', 2, ['unscripted'], /unscripted/i],
  ['hyatt', 'Hyatt Studios', 'Hyatt Studios', 1, ['studios'], /hyatt studios/i],
  ['hyatt', 'Hyatt Select', 'Hyatt Select', 1, ['select'], /hyatt select/i],
  ['hyatt', 'UrCove', '逸扉', 1, ['urcove'], /urcove/i],
  ['hyatt', 'Hyatt', '凱悅', 3, ['hyatt'], /hyatt/i],
].map(([source, en, zh, tier, codes, re]) => ({ source, en, zh, tier, codes, re }));
// The brand of one rooms.aero hotel: its code, else its name, else the chain itself (other brand, tier unknown).
function hotelBrand(h) {
  const mine = HOTEL_BRANDS.filter((b) => b.source === h.source);
  return mine.find((b) => b.codes.includes(h.brand)) || mine.find((b) => b.re.test(h.name || ''))
    || { source: h.source, en: `${HOTEL_SHORT[h.source] || h.program} 其他品牌`, zh: '', tier: 0 };
}
const HOTEL_KEY = 'hotelSearch:v1';
seq.hotels = 0;
const hotelState = { where: '', date: '', flex: 7, nights: 1, programs: ['marriott', 'hilton', 'ihg', 'hyatt'], sort: 'points', affordOnly: false, results: null, params: null };
let hotelDate = null; // the form's date picker

// Chinese city names → the English place name rooms.aero geocodes (multi-airport cities and airports with a Chinese name).
const HOTEL_PLACE_FIX = { 峇里島: 'Bali', 普吉島: 'Phuket', 沖繩那霸: 'Okinawa', 夏威夷: 'Honolulu', 舊金山灣區: 'San Francisco', 長灘島: 'Boracay' };
function hotelPlaces() {
  const out = new Map(Object.entries(HOTEL_PLACE_FIX));
  for (const g of AP.groups) out.set(g.zh, g.en);
  for (const a of AP.list) {
    if (!a.zh || !a.large) continue;
    // 東京成田 → 東京: drop the airport part when the city group already covers it.
    const city = AP.groups.find((g) => g.codes.includes(a.code));
    if (!city && !out.has(a.zh)) out.set(a.zh.replace(/（.*）$/, ''), a.alt && !/-/.test(a.alt) ? a.alt : a.city);
  }
  return out;
}
const placeQuery = (text) => hotelPlaces().get(normQ(text)) || text.trim();
// The other way round for the cards: rooms.aero's English city ("Tokyo") → 東京, when the airport list knows it.
function cityZh(name) {
  if (!name || !AP.loaded) return name || '';
  const fix = Object.entries(HOTEL_PLACE_FIX).find(([, en]) => en === name);
  if (fix) return fix[0];
  const g = AP.groups.find((x) => x.en === name);
  if (g) return g.zh;
  const a = AP.list.find((x) => x.zh && x.large && (x.city === name || x.alt === name));
  return a ? a.zh.replace(/（.*）$/, '') : name;
}
const countryName = (c) => (/^[A-Z]{2}$/.test(c || '') ? regionName(c).zh : c || '');

function hotelsHtml() {
  const s = hotelState;
  // Multi-select, so each chain is a toggle chip with a tick rather than a one-of-many segment.
  const chk = (k, title = '') => `<label class="h-chip"${title ? ` title="${esc(title)}"` : ''}><input type="checkbox" name="h-prog" value="${k}" ${s.programs.includes(k) ? 'checked' : ''}><span>${HOTEL_SHORT[k]}${k === 'accor' ? '<small>用 2–10 次查價</small>' : ''}</span></label>`;
  const extra = [cashCfg.accor ? chk('accor', '用 Booking.com 的房價換算 ALL 點數，每次搜尋約用 2 到 10 次 Booking.com 查價額度（雅高飯店多的城市要翻好幾頁，每頁再多 1 次查中文名稱）（6 小時內同城市同日期不再花）') : '', chk('shangrila', '香格里拉的點數價不公開，會給你官網的連結')].join('');
  return `<form id="hotel-form" class="search-card" autocomplete="off" novalidate>
    <div class="opts-row h-row">
      <label class="field h-where">城市或地區<input name="where" list="h-where-list" placeholder="例如 東京、曼谷、Bali" value="${esc(s.where)}"></label>
      <datalist id="h-where-list"></datalist>
      <div class="field dp-field single h-date"><span>入住日期</span><button type="button" class="dp-btn" aria-haspopup="dialog"></button><input type="hidden" name="date" value="${esc(s.date)}"></div>
      <label class="field h-small">日期彈性<select name="flex">${[[0, '只看這天'], [3, '前後 3 天'], [7, '前後 7 天'], [14, '前後 14 天']].map(([v, l]) => `<option value="${v}" ${s.flex === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="field h-small">住幾晚<select name="nights">${[1, 2, 3, 4, 5].map((n) => `<option value="${n}" ${s.nights === n ? 'selected' : ''}>${n} 晚</option>`).join('')}</select></label>
    </div>
    <div class="opts-row">
      <fieldset class="h-progs" aria-label="飯店集團（可複選）"><legend class="sr-only">飯店集團（可複選）</legend>${ROOMS_PROGRAMS.map((k) => chk(k)).join('')}${extra}</fieldset>
      <button type="submit" class="primary big">搜尋點數房</button>
    </div>
    <p class="hint">萬豪、希爾頓、洲際、凱悅的點數房價來自 rooms.aero。雅高沒有點數房：ALL 點數固定 2,000 點折 €40，${cashCfg.accor ? '勾「雅高」會用 Booking.com 的房價換算成點數（要通關密碼、會用查價額度）' : '可以直接用現金價換算'}。香格里拉的點數價不公開，勾選後會給你官網的連結。</p>
  </form>`;
}

function initHotels() {
  const host = $('#hotels-page');
  if (!host) return;
  Object.assign(hotelState, store.get(HOTEL_KEY, {}), { results: null, params: null });
  if (hotelState.date && hotelState.date < isoDate(0)) hotelState.date = '';
  host.innerHTML = hotelsHtml() + (typeof hwPanelHtml === 'function' ? hwPanelHtml() : ''); // 飯店點數房提醒 (hotelwatch.js)
  const form = $('#hotel-form');
  hotelDate = createDatePicker(form, '入住日期', { single: true, name: 'date', field: $('.h-date', form) });
  if (hotelState.date) hotelDate.set(hotelState.date);
  onAirports(() => { $('#h-where-list').innerHTML = [...hotelPlaces().keys()].map((k) => `<option value="${esc(k)}"></option>`).join(''); });
  form.where.addEventListener('focus', loadAirports, { once: true });
  form.addEventListener('submit', (e) => { e.preventDefault(); searchHotels(); });
  if (typeof tabRecentMount === 'function') tabRecentMount('hotels'); // 最近搜尋 under the form (tabrecent.js)
}

async function searchHotels() {
  const f = $('#hotel-form');
  const status = $('#hotels-status');
  const programs = $$('input[name=h-prog]:checked', f).map((i) => i.value);
  // Same messages in the status line as the other tabs (the browser's own bubbles were in its own language).
  if (!f.where.value.trim()) { f.where.focus(); return formError(status, '請輸入城市或地區。'); }
  if (!programs.length) return formError(status, '請至少選一個飯店集團。');
  // No date: a month from now, like 航線查詢; with 雅高 (paid quota) the visitor confirms the date first.
  if (!f.date.value) {
    hotelDate.set(isoDate(30));
    if (programs.includes('accor') && cashCfg.accor) { $('.h-date .dp-btn', f).focus(); return formError(status, `沒有選入住日期，先幫你填了 ${dayLabel(isoDate(30))}；確認後再按一次搜尋。`); }
  }
  Object.assign(hotelState, { where: f.where.value.trim(), date: f.date.value, flex: Number(f.flex.value), nights: Number(f.nights.value), programs });
  store.set(HOTEL_KEY, { where: hotelState.where, flex: hotelState.flex, nights: hotelState.nights, programs, sort: hotelState.sort });
  if (typeof tabRecentAdd === 'function') tabRecentAdd('hotels', hotelRecentEntry(hotelState));
  const { date, flex } = hotelState;
  const rooms = programs.filter((k) => ROOMS_PROGRAMS.includes(k));
  const out = $('#hotels-results');
  const fresh = latest('hotels');
  hotelState.results = null;
  // With 雅高 too, a line on top says how many of each came back and jumps down to 雅高 (below all the points cards).
  hotelState.counts = rooms.length && programs.includes('accor') && cashCfg.accor ? { rooms: null, accor: null } : null;
  status.className = 'status';
  status.textContent = rooms.length ? '搜尋中…' : '';
  out.innerHTML = `<div id="h-summary" class="h-summary" hidden></div><div id="h-rooms-out">${rooms.length ? skeleton(4) : ''}</div><div id="h-accor-out"></div><div id="h-sl-out"></div>`;
  hotelSummary();
  if (programs.includes('shangrila')) $('#h-sl-out').innerHTML = shangrilaHtml();
  const done = busy($('button[type=submit]', f), '搜尋中…');
  reveal(status);
  try {
    await loadAirports(); // Chinese city names → English place names
    const accor = programs.includes('accor') && cashCfg.accor ? searchAccor(fresh) : null;
    if (!rooms.length) {
      await accor;
      if (fresh()) done();
      return;
    }
    const start = flex && isoDateFrom(date, -flex) > isoDate(0) ? isoDateFrom(date, -flex) : flex ? isoDate(0) : date;
    const params = { where: placeQuery(hotelState.where), start, end: isoDateFrom(date, flex), nights: hotelState.nights, programs: rooms.join(',') };
    const [body] = await Promise.all([api(`/api/hotels/search?${new URLSearchParams(params)}`), loadFx()]);
    if (!fresh()) return;
    done();
    hotelState.results = body;
    Object.assign(hotelState, { brands: new Set(), minTier: 0 });
    hotelState.params = { ...params, date, flex };
    status.textContent = '';
    if (hotelState.counts) hotelState.counts.rooms = body.hotels.filter((h) => h.standard || h.suite).length;
    hotelSummary();
    renderHotels();
    reveal($('#hotels-results'));
  } catch (e) {
    if (!fresh()) return;
    done();
    $('#h-rooms-out').innerHTML = '';
    if (hotelState.counts) hotelState.counts.rooms = 'error';
    hotelSummary();
    showError(status, e, searchHotels);
  }
}

// ---------- 雅高 ALL: Booking.com cash rates turned into points (GET /api/hotels/accor, passcode, ≤2 Booking requests) ----------
async function searchAccor(fresh, brands = []) {
  const box = $('#h-accor-out');
  const { where, date, nights } = hotelState;
  const head = `<h2 class="section">雅高 ALL <small>${esc(where)}・${dayLabel(date)} 入住 ${nights} 晚・2 人</small></h2>`;
  box.innerHTML = `${head}<p class="hint">正在查 Booking.com 上的雅高飯店${brands.length ? `（${esc(brands.join('、'))}）` : ''}…</p>${skeleton(2)}`;
  try {
    const q = new URLSearchParams({ city: placeQuery(where), checkin: date, checkout: isoDateFrom(date, nights), adults: '2' });
    if (brands.length) q.set('brands', brands.join(','));
    const [body] = await Promise.all([cashApi(`/api/hotels/accor?${q}`), loadFx()]);
    if (!fresh()) return;
    accorFilter = { ...accorFilter, brands: new Set(body.brandsOnly || []), minStars: 0 };
    if (hotelState.counts) hotelState.counts.accor = body.found ? (body.hotels || []).length : 0;
    hotelSummary();
    box.innerHTML = head + accorHtml(body, nights);
    bindAccorFilters(box, body, nights, fresh);
    loadCashQuota();
  } catch (e) {
    if (!fresh()) return;
    if (hotelState.counts) hotelState.counts.accor = 'error';
    hotelSummary();
    const msg = e.code === 'passcode' || /通關密碼/.test(e.message) ? '需要通關密碼才能查雅高飯店（會用 Booking.com 查價額度）。' : e.message;
    box.innerHTML = `${head}<p class="status error"><span>${esc(msg)}</span><button type="button" class="outline" data-accor-retry>重試</button></p>`;
    $('[data-accor-retry]', box).addEventListener('click', () => searchAccor(fresh, brands));
  }
}
// 「點數房 14 家・雅高 6 家（跳到雅高 ↓）」 above the results while both are part of the search; each side says so
// while it is still loading or when it failed.
function hotelSummary() {
  const el = $('#h-summary');
  const c = hotelState.counts;
  if (!el) return;
  el.hidden = !c;
  if (!c) return;
  const part = (n, name) => (n == null ? `${name}查詢中…` : n === 'error' ? `${name}沒查成` : `${name} ${fmt(n)} 家`);
  el.innerHTML = `<span>${part(c.rooms, '點數房')}・${part(c.accor, '雅高')}</span><button type="button" class="linklike" data-h-jump>（跳到雅高 ↓）</button>`;
}

// The filters on the 雅高 list: brands (several) and lowest star rating. They only narrow what is on screen; when the
// list was cut at 100 hotels, 「只查這些品牌」 asks Booking.com again for the chosen brands alone.
let accorFilter = { brands: new Set(), minStars: 0, sort: 'price' };
// Sold-out hotels stay last whatever the order; ties fall back to the cheaper one.
const ACCOR_SORTS = [['price', '價格低到高'], ['price-desc', '價格高到低'], ['stars', '星級高到低'], ['stars-asc', '星級低到高']];
const accorOrder = {
  price: (a, b) => (a.total ?? Infinity) - (b.total ?? Infinity),
  'price-desc': (a, b) => (b.total ?? -Infinity) - (a.total ?? -Infinity),
  stars: (a, b) => (b.stars || 0) - (a.stars || 0) || accorOrder.price(a, b),
  'stars-asc': (a, b) => (a.stars || 0) - (b.stars || 0) || accorOrder.price(a, b),
};
const accorShown = (list) => list
  .filter((h) => (!accorFilter.brands.size || accorFilter.brands.has(h.brand)) && (!accorFilter.minStars || (h.stars || 0) >= accorFilter.minStars))
  .sort((a, b) => Number(a.soldOut) - Number(b.soldOut) || (accorOrder[accorFilter.sort] || accorOrder.price)(a, b));
function accorCard(h, rule, nights) {
  const ptsLine = () => {
    if (!h.points) return '';
    const left = h.usablePoints < h.points && h.cashLeftTwd > 0
      ? `<small>${h.usablePoints ? `一次最多折 ${fmt(h.usablePoints)} 點，剩 NT$${fmt(h.cashLeftTwd)} 刷卡` : `不到最低 ${fmt(rule.minPoints || 1000)} 點，不能用點數折`}</small>` : '';
    return `<small class="h-pts">約 <b>${fmt(h.points)} 點</b>（ALL 每 2,000 點折 €40）</small>${left}${hotelAffordHtml('accor', h.usablePoints || h.points)}`;
  };
  return `<article class="hotel h-accor${h.soldOut ? ' sold-out' : ''}">
      <div class="hotel-main">
        <div><span class="pill h-accor">雅高</span> <small class="inline">${esc(h.brand)}${h.brandZh ? ` ${esc(h.brandZh)}` : ''}</small>${h.stars ? ` <small class="inline stars" title="${h.stars} 星">${'★'.repeat(Math.round(h.stars))}</small>` : ''}</div>
        <h3>${esc(h.name)}</h3>${h.nameZh ? `<small class="h-zh">${esc(h.nameZh)}</small>` : ''}
      </div>
      <div class="hotel-price">
        ${h.soldOut ? '<b class="muted">這幾晚已售完</b><small>或 Booking.com 沒有報價</small>' : `<b>NT$${fmt(h.total)}</b><small>${nights} 晚含稅總價</small>${ptsLine()}`}
      </div>
      <div class="hotel-actions">${h.url ? `<a class="outline btn" href="${esc(h.url)}" target="_blank" rel="noopener">Booking.com ↗</a>` : ''}</div>
    </article>`;
}
function accorFilterBar(body) {
  const list = body.hotels || [];
  const count = new Map();
  for (const h of list) count.set(h.brand, (count.get(h.brand) || 0) + 1);
  // Brands on the list, most hotels first; when the list was cut, also the brands that can be asked for alone.
  const names = [...count.keys()].sort((a, b) => count.get(b) - count.get(a));
  if (body.more) for (const b of body.brandsSearchable || []) if (!count.has(b)) names.push(b);
  const chip = (b) => `<label class="h-chip"><input type="checkbox" name="accor-brand" value="${esc(b)}" ${accorFilter.brands.has(b) ? 'checked' : ''}><span>${esc(b)}${count.has(b) ? `<small>${count.get(b)}</small>` : '<small>沒列出</small>'}</span></label>`;
  const stars = [[0, '全部星級'], [3, '3 星以上'], [4, '4 星以上'], [5, '5 星']];
  return `<div class="accor-filters">
      <fieldset class="h-progs" aria-label="篩選品牌（可複選）"><legend class="sr-only">篩選品牌</legend>${names.map(chip).join('')}</fieldset>
      <label class="field compact">星級<select name="accor-stars">${stars.map(([v, t]) => `<option value="${v}" ${accorFilter.minStars === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="field compact">排序<select name="accor-sort">${ACCOR_SORTS.map(([v, t]) => `<option value="${v}" ${accorFilter.sort === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <span class="accor-refetch"></span>
    </div>`;
}
function accorListHtml(body, nights) {
  const shown = accorShown(body.hotels || []);
  const rule = body.rule || {};
  return shown.length
    ? `<div class="hotel-list">${shown.map((h) => accorCard(h, rule, nights)).join('')}</div>`
    : '<p class="hint">沒有符合篩選條件的飯店。</p>';
}
function bindAccorFilters(box, body, nights, fresh) {
  $('[data-accor-all-empty]', box)?.addEventListener('click', () => searchAccor(fresh, []));
  const out = $('#h-accor-list', box);
  if (!out) return;
  const refetch = $('.accor-refetch', box);
  const update = () => {
    out.innerHTML = accorListHtml(body, nights);
    const picked = [...accorFilter.brands];
    const searchable = picked.length && picked.every((b) => (body.brandsSearchable || []).includes(b));
    // A cut list may be missing hotels of the chosen brands: offer to ask Booking.com for those brands alone.
    refetch.innerHTML = body.more && searchable
      ? `<button type="button" class="outline small" data-accor-only>只查這些品牌（用 2–10 次查價）</button>`
      : body.brandsOnly?.length ? '<button type="button" class="linklike" data-accor-all>改查全部品牌（用 2–10 次查價）</button>' : '';
    $('[data-accor-only]', refetch)?.addEventListener('click', () => searchAccor(fresh, picked));
    $('[data-accor-all]', refetch)?.addEventListener('click', () => searchAccor(fresh, []));
  };
  $$('input[name="accor-brand"]', box).forEach((c) => c.addEventListener('change', () => {
    if (c.checked) accorFilter.brands.add(c.value); else accorFilter.brands.delete(c.value);
    update();
  }));
  $('select[name="accor-stars"]', box)?.addEventListener('change', (e) => { accorFilter.minStars = Number(e.target.value); update(); });
  $('select[name="accor-sort"]', box)?.addEventListener('change', (e) => { accorFilter.sort = e.target.value; update(); });
  update();
}
function accorHtml(body, nights) {
  const rule = body.rule || {};
  const list = body.hotels || [];
  const quota = `${body.mock ? '示範資料。' : ''}${body.cached ? '剛有人查過同一個城市和日期，這次沒有用到額度。' : body.requests ? `用了 ${body.requests} 次 Booking.com 查價。` : ''}${body.bookingLeft != null ? `本月 Booking.com 剩 ${fmt(body.bookingLeft)} 次。` : ''}`;
  const src = [rule.source && `<a href="${esc(rule.source)}" target="_blank" rel="noopener">ALL 會員條款 ↗</a>`, rule.sourceOnline && `<a href="${esc(rule.sourceOnline)}" target="_blank" rel="noopener">線上折抵說明 ↗</a>`].filter(Boolean).join('　');
  const only = body.brandsOnly?.length ? `只查了 ${esc(body.brandsOnly.join('、'))}：` : '';
  return (!body.found || !list.length
    ? `<p class="hint">${!body.found
      ? `Booking.com 認不出「${esc(hotelState.where)}」這個城市，換個寫法（例如英文）試試。`
      : only
        ? `${only}Booking.com 在「${esc(body.city || hotelState.where)}」這幾晚沒有這些品牌的飯店。`
        : body.scanned
          ? `Booking.com 的「${esc(body.city || hotelState.where)}」最熱門的 ${body.scanned} 家飯店裡，沒有雅高旗下的飯店。`
          : `Booking.com 這次沒有回傳「${esc(body.city || hotelState.where)}」的飯店，可能這幾晚沒有空房或資料來源暫時有問題。`}${body.cityUrl ? ` <a href="${esc(body.cityUrl)}" target="_blank" rel="noopener">在 Booking.com 看這個城市 ↗</a>` : ''}</p>${only ? '<p><button type="button" class="linklike" data-accor-all-empty>改查全部品牌（用 2–10 次查價）</button></p>' : ''}`
    : `<p class="hint">${only}Booking.com 上的雅高飯店${body.more ? `太多了，只列最便宜的 ${list.length} 家` : `共 ${list.length} 家`}，可以用下面的品牌、星級篩選和排序。雅高沒有點數房，點數是用房價換算的${body.pointValueTwd ? `，每點約 NT$${body.pointValueTwd}` : ''}。</p>
      ${accorFilterBar(body)}
      <div id="h-accor-list"></div>`)
    + `${rule.text ? `<p class="hint h-rule">📘 ${esc(rule.text)} ${src}</p>` : ''}<p class="hint">${quota}</p>`;
}

// ---------- 香格里拉 Circle: points prices are not public, so only a way to the official site ----------
function shangrilaHtml() {
  const { where, date, nights } = hotelState;
  const r = !walletEmpty() && hotelPrograms().shangrila ? reachHotel('shangrila') : null;
  return `<h2 class="section">香格里拉 Circle</h2>
    <article class="hotel h-sl">
      <div class="hotel-main">
        <div><span class="pill h-shangrila">香格里拉</span></div>
        <h3>點數房價沒有公開</h3>
        <small class="muted">香格里拉 Circle 的點數價要登入會員、在官網選好飯店和日期才看得到，也沒有可以直接帶入城市和日期的公開網址，所以這裡沒辦法替你查。到官網登入後，搜尋 <b>${esc(where)}</b>、${dayLabel(date)} 入住 ${nights} 晚就能看到。</small>
        ${r?.total ? `<small class="ok-text">你的點數最多可湊到 ${fmt(r.total)} 點香格里拉 Circle 點數</small>` : ''}
      </div>
      <div class="hotel-actions">
        <a class="outline btn primary-link" href="${SL_REDEEM_URL}" target="_blank" rel="noopener">到香格里拉官網查點數價 ↗</a>
        <a href="${SL_HOTELS_URL}" target="_blank" rel="noopener">香格里拉所有飯店 ↗</a>
      </div>
    </article>`;
}

// TWD for a cash amount, and the TWD value of one point for a stay.
const toTwd = (m) => (m && fxCache?.rates?.[m.currency] ? Math.round(m.amount * fxCache.rates[m.currency]) : null);
const twdPerPoint = (cash, points) => { const t = toTwd(cash); return t && points ? t / points : null; };
const typicalTwd = (source) => (POINT_VALUE_CENTS[source] && fxCache?.rates?.USD ? (POINT_VALUE_CENTS[source] / 100) * fxCache.rates.USD : null);
function hotelValueHtml(source, cash, points) {
  const v = twdPerPoint(cash, points);
  if (!v) return '';
  const typ = typicalTwd(source);
  const good = typ && v >= typ * HOTEL_GOOD;
  return `<span class="value-tag${good ? ' good' : ''}" title="${typ ? `一般估值每點約 NT$${typ.toFixed(2)}` : ''}">${good ? '☀ 好價 ' : ''}每點約 NT$${v.toFixed(2)}</span>`;
}
// The card's cash and 每點約: rooms.aero's cash rate for that stay, or, once 現金價比一比 has looked it up, the newer
// price (`h.cashNow`), labelled with where it came from, so the card and the comparison below show the same 每點約.
function cardCashHtml(h) {
  const s = h.standard || h.suite;
  const old = toTwd(s.cash);
  const now = h.cashNow;
  if (!now) return `${old ? `<small>同一晚現金約 NT$${fmt(old)}</small>` : ''}${hotelValueHtml(h.source, s.cash, s.points)}`;
  return `<small${old ? ` title="rooms.aero 記錄的同一晚現金約 NT$${fmt(old)}"` : ''}>${now.lowest ? '現金最低' : '現金'} NT$${fmt(now.total)}（剛查・${esc(now.label)}）</small>${hotelValueHtml(h.source, { amount: now.total, currency: 'TWD' }, s.points)}`;
}
// The price 現金價比一比 found for this very hotel, or null (nothing found, sold out, or perhaps another property).
function cashNowOf(h, body) {
  if (!body.found || otherHotelNote(h, body)) return null;
  if (body.provider === 'booking') return body.total && !body.soldOut ? { total: body.total, label: 'Booking.com', lowest: false } : null;
  const low = body.prices?.[0];
  return low?.total ? { total: low.total, label: `${low.source}${low.official ? '（官網）' : ''}`, lowest: true } : null;
}

// Banks plus own hotel points, through the same totals as 我的點數 (only the programs Taiwanese banks transfer into).
function hotelAffordHtml(source, points) {
  if (walletEmpty() || !points || !hotelPrograms()[source]) return '';
  const r = reachHotel(source);
  if (!r.total) return '<small class="muted">你填的點數不能轉進這個集團</small>';
  return r.total >= points ? `<small class="ok-text">你的點數最多可湊到 ${fmt(r.total)} 點，夠換</small>` : `<small>你的點數最多 ${fmt(r.total)} 點，還差 ${fmt(points - r.total)} 點</small>`;
}
const hotelAfford = (h) => !walletEmpty() && hotelPrograms()[h.source] && h.standard && reachHotel(h.source).total >= h.standard.points;

// Filters and order for the points list: brands (several), lowest brand tier, and the sort. All on screen, no new search.
const brandKey = (b) => `${b.source}:${b.en}`;
const brandLabel = (b) => (b.zh && b.zh !== b.en ? `${b.zh} ${b.en}` : b.en);
const stayOf = (h) => h.standard || h.suite;
const HOTEL_SORTS = {
  points: ['點數最少', (a, b) => stayOf(a).points - stayOf(b).points],
  'points-desc': ['點數最多', (a, b) => stayOf(b).points - stayOf(a).points],
  value: ['每點最值錢', (a, b) => (b.cpp || 0) - (a.cpp || 0)],
  tier: ['等級高到低', (a, b) => b.b.tier - a.b.tier || stayOf(a).points - stayOf(b).points],
  'tier-asc': ['等級低到高', (a, b) => a.b.tier - b.b.tier || stayOf(a).points - stayOf(b).points],
  brand: ['依品牌', (a, b) => a.source.localeCompare(b.source) || b.b.tier - a.b.tier || a.b.en.localeCompare(b.b.en) || stayOf(a).points - stayOf(b).points],
};
function hotelFilterBar(all) {
  const count = new Map();
  for (const h of all) { const k = brandKey(h.b); count.set(k, { b: h.b, n: (count.get(k)?.n || 0) + 1 }); }
  const picked = hotelState.brands || new Set();
  const chains = ROOMS_PROGRAMS.map((src) => [src, [...count.values()].filter((x) => x.b.source === src).sort((x, y) => y.b.tier - x.b.tier || y.n - x.n)]).filter(([, v]) => v.length);
  const chip = ({ b, n }) => `<label class="h-chip"><input type="checkbox" name="h-brand" value="${esc(brandKey(b))}" ${picked.has(brandKey(b)) ? 'checked' : ''}><span>${esc(b.zh || b.en)}<small>${n}</small></span></label>`;
  const tiers = [[0, '全部等級'], [4, '只看奢華'], [3, '高級以上'], [2, '精選以上']];
  return `<div class="h-filters">
      <label class="field compact">排序<select id="h-sort">${Object.entries(HOTEL_SORTS).map(([v, [t]]) => `<option value="${v}" ${hotelState.sort === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label class="field compact" title="依各集團自己的品牌分級：奢華、高級、精選、經濟（rooms.aero 沒有星級資料）">等級<select id="h-tier">${tiers.map(([v, t]) => `<option value="${v}" ${(hotelState.minTier || 0) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <details class="h-brandbox"${hotelState.brandsOpen ? ' open' : ''}><summary>品牌${picked.size ? `（已選 ${picked.size} 個）` : `（${count.size} 個）`}</summary>
        ${chains.map(([src, v]) => `<div class="h-brandrow"><b>${esc(HOTEL_SHORT[src])}</b><div class="h-progs">${v.map(chip).join('')}</div></div>`).join('')}
        ${picked.size ? '<button type="button" class="linklike" data-h-brands-clear>清除品牌篩選</button>' : ''}
      </details>
    </div>`;
}
function renderHotels() {
  const out = $('#h-rooms-out');
  const body = hotelState.results;
  if (!body) return;
  const all = body.hotels.filter((h) => h.standard || h.suite).map((h) => ({ ...h, b: hotelBrand(h) }));
  const brands = hotelState.brands || new Set();
  let list = all.filter((h) => (!brands.size || brands.has(brandKey(h.b))) && (!hotelState.minTier || h.b.tier >= hotelState.minTier));
  if (hotelState.affordOnly) list = list.filter(hotelAfford);
  list.sort(HOTEL_SORTS[hotelState.sort]?.[1] || HOTEL_SORTS.points[1]);
  const p = hotelState.params;
  const n = p.nights;
  const head = `<div class="h-bar">
    <span>${body.mock ? '<b>示範資料</b>・' : ''}${list.length < all.length ? `${fmt(all.length)} 家裡符合篩選的有 ${fmt(list.length)} 家` : `找到 ${fmt(list.length)} 家有點數房的飯店`}${body.hasMore ? '（只列前 100 家）' : ''}${p.flex ? `，每家列出 ${dayLabel(p.date)}前後 ${p.flex} 天最便宜的一晚` : ''}</span>
    ${walletEmpty() ? '' : `<label class="switch"><input type="checkbox" id="h-afford" ${hotelState.affordOnly ? 'checked' : ''}><span class="knob"></span>只看我換得起的</label>`}
    ${typeof hwBarButton === 'function' ? hwBarButton() : ''}
  </div>
  <div id="hw-slot"></div>
  ${hotelFilterBar(all)}`;
  const card = (h) => {
    const s = h.standard || h.suite;
    const where = [cityZh(h.city), countryName(h.country)].filter(Boolean).join('，');
    return `<article class="hotel" data-hotel="${esc(h.id)}">
      <div class="hotel-main">
        <div><span class="pill h-${esc(h.source)}">${esc(HOTEL_SHORT[h.source] || h.program)}</span> <small class="inline">${esc(brandLabel(h.b))}</small>${h.b.tier ? ` <small class="inline h-tier t${h.b.tier}">${HOTEL_TIERS[h.b.tier]}</small>` : ''}${h.category ? ` <small>第 ${esc(h.category)} 類</small>` : ''}</div>
        <h3>${esc(h.name)}</h3>
        <small class="muted">${esc(where)}${h.availabilityPct != null ? `・近 90 天約 ${h.availabilityPct}% 的日子有點數房` : ''}</small>
      </div>
      <div class="hotel-price">
        <b>${fmt(s.points)} 點</b><small>${h.standard ? '標準房' : '套房'}・${n} 晚・${p.flex && s.date !== p.date ? '最便宜 ' : ''}${dayLabel(s.date)} 入住</small>
        <div class="h-cashval">${cardCashHtml(h)}</div>
        ${h.suite && h.standard ? `<small>套房 ${fmt(h.suite.points)} 點（${dayLabel(h.suite.date)}）</small>` : ''}
        ${hotelAffordHtml(h.source, s.points)}
      </div>
      <div class="hotel-actions">
        <button type="button" class="outline" data-h-cal="${esc(h.id)}" aria-expanded="false">看每天點數</button>
        ${cashCfg.enabled ? `<button type="button" class="outline" data-h-cash="${esc(h.id)}" title="${dayLabel(s.date)} 入住 ${n} 晚，查各訂房網站和飯店官網的現金價">${icon('cash')}現金價比一比（用 1–2 次查價）</button>` : ''}
        ${typeof hwCardButton === 'function' ? hwCardButton(h) : ''}
        ${h.lastChecked ? `<small class="${isStale(h.lastChecked) ? 'stale' : 'muted'}">${ago(h.lastChecked)}更新</small>` : ''}
      </div>
      <div class="hotel-watch" hidden></div>
      <div class="hotel-cash" hidden></div>
      <div class="hotel-cal" hidden></div>
    </article>`;
  };
  if (!out) return;
  out.innerHTML = head + (list.length ? `<div class="hotel-list">${list.map(card).join('')}</div>` : `<p class="hint">${hotelState.affordOnly ? '用你的點數換得起的飯店都沒有空房，關掉「只看我換得起的」看看全部。' : all.length ? '沒有符合篩選條件的飯店，換個品牌或等級看看。' : '這段日期沒有找到點數房。可以放寬日期彈性、換晚數，或換個城市。'}</p>`)
    + `<p class="hint">點數價是整段住宿合計；「每點約」是同一晚現金價除以點數，好價代表高於 The Points Guy 估值的 1.3 倍。點數房會變動，訂房前以飯店官網為準。資料約每 1 到 3 週更新一次，太久沒更新的會以灰字標示。</p>`;
  $('#h-sort', out)?.addEventListener('change', (e) => { hotelState.sort = e.target.value; renderHotels(); });
  $('#h-tier', out)?.addEventListener('change', (e) => { hotelState.minTier = Number(e.target.value); renderHotels(); });
  $('.h-brandbox', out)?.addEventListener('toggle', (e) => { hotelState.brandsOpen = e.target.open; });
  $('[data-h-brands-clear]', out)?.addEventListener('click', () => { hotelState.brands = new Set(); renderHotels(); });
  $$('input[name="h-brand"]', out).forEach((c) => c.addEventListener('change', () => {
    const set = new Set(hotelState.brands);
    if (c.checked) set.add(c.value); else set.delete(c.value);
    hotelState.brands = set;
    renderHotels();
  }));
  $('#h-afford', out)?.addEventListener('change', (e) => { hotelState.affordOnly = e.target.checked; renderHotels(); });
}

// One hotel's nights as a 7-column calendar (like the award one); tapping a night shows its details below.
async function openHotelCalendar(id, card) {
  const box = $('.hotel-cal', card);
  const btn = $('[data-h-cal]', card);
  if (!box.hidden && box.innerHTML) { box.hidden = true; btn.setAttribute('aria-expanded', 'false'); return; }
  box.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  box.innerHTML = skeleton(3);
  const p = hotelState.params;
  try {
    const body = await api(`/api/hotels/calendar?${new URLSearchParams({ hotel: id, start: p.start, end: p.end, nights: p.nights })}`);
    const rows = body.dates;
    if (!rows.length) { box.innerHTML = '<p class="hint">這段日期沒有資料。</p>'; return; }
    const source = body.hotel?.source || rows[0].source;
    const byDate = new Map(rows.map((r) => [r.arrival, r]));
    const pts = (r) => r?.standard?.points || r?.suite?.points || 0;
    const uniq = [...new Set(rows.map(pts).filter(Boolean))].sort((a, b) => a - b);
    const level = (v) => (uniq.length === 1 ? 4 : 4 - Math.min(3, Math.floor((uniq.indexOf(v) / (uniq.length - 1)) * 4)));
    const first = rows[0].arrival;
    const last = rows.at(-1).arrival;
    const cells = DOW.map((d) => `<div class="dow">${d}</div>`);
    for (let i = 0; i < new Date(first + 'T00:00:00Z').getUTCDay(); i++) cells.push('<div class="day pad"></div>');
    for (let d = first; d <= last; d = isoDateFrom(d, 1)) {
      const r = byDate.get(d);
      const v = pts(r);
      const good = r && (r.standard?.points ? twdPerPoint(r.standard.cash, r.standard.points) : null) >= (typicalTwd(source) || Infinity) * HOTEL_GOOD;
      cells.push(v
        ? `<button type="button" class="day has h${level(v)}${good ? ' good' : ''}" data-h-day="${d}" aria-pressed="false" title="${dayLabel(d)} ${fmt(v)} 點">${mmdd(d)}<b>${kfmt(v)}</b></button>`
        : `<div class="day">${mmdd(d)}<b>—</b></div>`);
    }
    box.innerHTML = `<div class="cal mini h-cal">${cells.join('')}</div>
      <div class="legend">便宜 <i style="background:var(--heat-4)"></i><i style="background:var(--heat-3)"></i><i style="background:var(--heat-2)"></i><i style="background:var(--heat-1)"></i> 較貴（${p.nights} 晚點數）　<span class="h-good-key">☀ 框＝好價</span></div>
      <div class="h-day-detail"><p class="hint">點一天看標準房、套房、現金價和房型。</p></div>`;
    box.onclick = (e) => {
      const b = e.target.closest('[data-h-day]');
      if (!b) return;
      $$('[data-h-day]', box).forEach((x) => { x.classList.toggle('sel', x === b); x.setAttribute('aria-pressed', String(x === b)); });
      $('.h-day-detail', box).innerHTML = hotelDayHtml(byDate.get(b.dataset.hDay), source, p.nights);
    };
  } catch (e) {
    box.innerHTML = `<p class="error">${esc(e.message)}</p>`;
  }
}
function hotelDayHtml(r, source, nights) {
  const line = (label, c) => `<div><span>${label}</span>${c?.points ? `<b>${fmt(c.points)} 點</b>${hotelValueHtml(source, c.cash, c.points)}` : '<span class="muted">沒有點數房</span>'}</div>`;
  const cash = toTwd(r.standard?.cash);
  return `<div class="h-day">
    <b class="h-day-title">${dayLabel(r.arrival)} 入住 ${nights} 晚</b>
    <div class="h-cash-sum">${line('標準房', r.standard)}${line('套房', r.suite)}<div><span>現金價</span><b>${cash ? `NT$${fmt(cash)}` : '—'}</b></div></div>
    <div class="h-day-actions"><button type="button" class="outline" data-h-rooms="${esc(r.id)}">看房型</button>${r.booking ? `<a class="outline btn" href="${esc(r.booking.url)}" target="_blank" rel="noopener">訂房 ↗</a>` : ''}</div>
    <div class="h-rooms-box" hidden></div>
  </div>`;
}

async function openHotelRooms(id, btn) {
  const box = btn.closest('.h-day').querySelector('.h-rooms-box');
  if (!box.hidden) { box.hidden = true; return; }
  box.hidden = false;
  box.textContent = '載入中…';
  try {
    const body = await api(`/api/hotels/rooms?${new URLSearchParams({ id })}`);
    box.innerHTML = body.rooms.length ? `<ul class="h-rooms">${body.rooms.map((r) => `<li>${esc(r.name)}${r.suite ? ' <span class="pill">套房</span>' : ''}　${r.points ? `<b>${fmt(r.points)} 點</b>` : '沒有點數房'}${toTwd(r.cash) ? `・現金約 NT$${fmt(toTwd(r.cash))}` : ''}</li>`).join('')}</ul>` : '沒有房型資料。';
  } catch (e) {
    box.innerHTML = `<span class="error">${esc(e.message)}</span>`;
  }
}

// Booking may answer with a different property (sold out → alternatives); say so instead of showing it as this hotel.
function otherHotelNote(h, body) {
  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9一-鿿]+/g, ' ').trim();
  if (!body.name || norm(body.name) === norm(h.name)) return '';
  return `<p class="hint warn-hint">⚠ 找到的是「${esc(body.name)}」，名稱和這張卡片不同，可能不是同一家飯店，請點進去確認。</p>`;
}

// Cash prices for the stay on the card: every booking site and the hotel's own site (SerpApi), or Booking.com (RapidAPI).
function hotelCashHtml(h, body) {
  const s = h.standard || h.suite;
  const value = (twd) => hotelValueHtml(h.source, { amount: twd, currency: 'TWD' }, s.points);
  const other = body.provider === 'serpapi'
    ? !cashCfg.calendar ? '' : '<button type="button" class="linklike" data-h-cash-src="booking">改查 Booking.com 價（用 2 次查價）</button>'
    : cashCfg.serp !== false ? '<button type="button" class="linklike" data-h-cash-src="serpapi">查各網站與官網價（用 1–2 次查價）</button>' : '';
  const fell = body.fallback ? `<p class="hint">${esc(body.fallback)}，這次改查 Booking.com。</p>` : '';
  if (!body.found) return `${fell}<p class="hint">${body.provider === 'booking' ? 'Booking.com' : 'Google 飯店'}找不到這家飯店，可能名稱不同。${other}</p>`;
  const nights = s.nights || hotelState.params.nights;
  if (body.provider === 'booking') {
    return `${fell}${otherHotelNote(h, body)}<div class="h-cash-line"><b>Booking.com</b>${body.soldOut || !body.total ? '<span>這幾晚已售完或沒有報價</span>' : `<span><b>NT$${fmt(body.total)}</b>（${nights} 晚含稅總價）${value(body.total)}</span>`}
      ${body.url ? `<a href="${esc(body.url)}" target="_blank" rel="noopener">前往 Booking.com ↗</a>` : ''}</div>
      <p class="hint">${body.mock ? '示範資料。' : ''}${body.cached ? '剛查過，這次沒有用到額度。' : ''}${body.bookingLeft != null ? `Booking.com 查價本月還剩 ${fmt(body.bookingLeft)}${body.bookingLimit ? `／${fmt(body.bookingLimit)}` : ''} 次。` : ''}${other}</p>`;
  }
  const official = body.prices.find((p) => p.official);
  const low = body.prices[0];
  return `${fell}${otherHotelNote(h, body)}<div class="h-cash-sum">
      ${low ? `<div><span>最低</span><b>NT$${fmt(low.total)}</b><small>${esc(low.source)}${low.official ? '（官網）' : ''}</small>${value(low.total)}</div>` : ''}
      ${official ? `<div><span>飯店官網</span><b>NT$${fmt(official.total)}</b><small>${official === low ? '官網就是最低價' : `比最低貴 NT$${fmt(official.total - low.total)}`}</small></div>` : '<div><span>飯店官網</span><small>Google 這次沒有列出官網價</small></div>'}
      ${body.typical?.[0] ? `<div><span>平常每晚</span><b>NT$${fmt(body.typical[0])}–${fmt(body.typical[1])}</b></div>` : ''}
    </div>
    ${body.prices.length ? `<div class="table-wrap"><table class="h-cash-table"><thead><tr><th>網站</th><th>每晚</th><th>總價</th><th></th></tr></thead><tbody>
      ${body.prices.map((p) => `<tr${p.official ? ' class="official"' : ''}><td>${esc(p.source)}${p.official ? ' <span class="pill">官網</span>' : ''}${p.freeCancel ? ' <small class="ok-text">可免費取消</small>' : ''}</td>
        <td data-l="每晚">${p.perNight ? `NT$${fmt(p.perNight)}` : '—'}</td><td data-l="總價"><b>${p.total ? `NT$${fmt(p.total)}` : '—'}</b></td>
        <td>${p.link ? `<a href="${esc(p.link)}" target="_blank" rel="noopener">前往 ↗</a>` : ''}</td></tr>`).join('')}
    </tbody></table></div>` : '<p class="hint">這幾晚 Google 沒有報價，可能已售完。</p>'}
    <p class="hint">${body.mock ? '示範資料。' : ''}價格含稅、${nights} 晚總價，來自 Google 飯店；${body.cached ? '剛查過，這次沒有用到額度' : `用了 ${body.credits || 1} 次查價`}${body.serpLeft != null ? `，這個來源本月還剩 ${fmt(body.serpLeft)} 次` : ''}。${other}</p>`;
}
async function openHotelCash(id, card, src = 'serpapi', force = false) {
  const box = $('.hotel-cash', card);
  if (!force && !box.hidden && box.innerHTML) { box.hidden = true; return; }
  const h = hotelState.results.hotels.find((x) => x.id === id);
  if (!h) return;
  const s = h.standard || h.suite;
  const nights = s.nights || hotelState.params.nights;
  box.hidden = false;
  box.innerHTML = `<p class="hint">正在查 ${dayLabel(s.date)} 入住 ${nights} 晚的現金價…</p>`;
  const p = new URLSearchParams({ name: h.name, city: h.city || '', checkin: s.date, checkout: isoDateFrom(s.date, nights), adults: '2', src });
  if (h.lat != null && h.lon != null) { p.set('lat', h.lat); p.set('lon', h.lon); }
  try {
    const body = await cashApi(`/api/hotels/cash?${p}`);
    box.innerHTML = hotelCashHtml(h, body);
    // The card's 現金/每點約 line follows the newer price (kept on the hotel, so a re-sort keeps it too).
    const now = cashNowOf(h, body);
    if (now) {
      h.cashNow = now;
      const line = $('.h-cashval', card);
      if (line) line.innerHTML = cardCashHtml(h);
    }
    $$('[data-h-cash-src]', box).forEach((b) => b.addEventListener('click', () => openHotelCash(id, card, b.dataset.hCashSrc, true)));
    loadCashQuota();
  } catch (e) {
    box.innerHTML = `<p class="error">${esc(e.message)}</p>`;
  }
}

document.addEventListener('click', (e) => {
  if (e.target.closest?.('[data-h-jump]')) {
    const to = $('#h-accor-out');
    to?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    return;
  }
  const hc = e.target.closest?.('[data-h-cash]');
  if (hc) { openHotelCash(hc.dataset.hCash, hc.closest('.hotel')); return; }
  const cal = e.target.closest?.('[data-h-cal]');
  if (cal) { openHotelCalendar(cal.dataset.hCal, cal.closest('.hotel')); return; }
  const rooms = e.target.closest?.('[data-h-rooms]');
  if (rooms) openHotelRooms(rooms.dataset.hRooms, rooms);
});
