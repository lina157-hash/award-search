// Round 11, 航線查詢 results (public/r11-results.js): the route title bar's places and chips, the program → airline
// mark of the 最划算 cards, and the phones' 依日期 list. Also how the page is wired: the script order, the 國泰 box
// beside the cards, the sticky header copy and the 回到頂端 button's place above the phones' bottom bar.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { r11DateRange, r11Place, r11Chips, r11ProgAirline, r11ByDate } = require('../public/r11-results.js');

const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const names = require('../data/airport-names-zh.json');
const programs = require('../data/programs.json');
const opts = { name: (c) => names.names[c] || '', groups: names.groups };

test('A1: the date range says the year once and the days counted inclusive', () => {
  assert.equal(r11DateRange('2027-01-10', '2027-02-10'), '2027/1/10 – 2/10・32 天');
  assert.equal(r11DateRange('2026-12-20', '2027-01-05'), '2026/12/20 – 2027/1/5・17 天');
  assert.equal(r11DateRange('2027-03-01', '2027-03-01'), '2027/3/1・1 天');
  assert.equal(r11DateRange('2027-03-01', ''), '2027/3/1・1 天', 'no end: one day');
  assert.equal(r11DateRange('2027-03-05', '2027-03-01'), '2027/3/5・1 天', 'an end before the start is ignored');
  assert.equal(r11DateRange('', '2027-03-01'), '');
});

test('A1: one airport shows its Chinese name; a city group its city; longer lists are shortened', () => {
  assert.deepEqual(r11Place('TPE', opts), { codes: 'TPE', city: '台北桃園', all: 'TPE' });
  assert.deepEqual(r11Place('TPE,TSA', opts), { codes: 'TPE、TSA', city: '台北', all: 'TPE、TSA' });
  assert.equal(r11Place('HND,NRT', opts).city, '東京', 'a group in any order');
  assert.equal(r11Place('NRT', opts).city, '東京成田');
  assert.equal(r11Place('TPE,KIX', opts).city, '台北桃園、大阪關西', 'two airports of different cities: both names');
  const four = r11Place('SFO,LAX,SEA,JFK', { name: (c) => ({ SFO: '舊金山' })[c] || '' });
  assert.equal(four.codes, 'SFO、LAX 等 4 個');
  assert.equal(four.all, 'SFO、LAX、SEA、JFK');
  assert.equal(four.city, '舊金山 等 4 個機場');
  assert.equal(r11Place('SFO,LAX,SEA', { name: () => '' }).codes, 'SFO、LAX、SEA', 'three codes all shown');
  assert.equal(r11Place('XXX', { name: () => '' }).city, '', 'an unknown airport has no city line');
  assert.equal(r11Place('tpe, tpe', opts).codes, 'TPE', 'upper case, no repeats');
  assert.deepEqual(r11Place('', opts), { codes: '', city: '', all: '' });
});

test('A1: chips are the cabin, the dates and only the filters that are set', () => {
  const base = { o: 'TPE', d: 'NRT', s: '2027-01-10', e: '2027-02-10', c: 'J' };
  assert.deepEqual(r11Chips(base).map((c) => c.t), ['商務艙', '2027/1/10 – 2/10・32 天']);
  // The results' cabin switch wins over the searched cabin.
  assert.equal(r11Chips(base, { cabin: 'F' })[0].t, '頭等艙');
  const all = r11Chips({ ...base, al: 'oneworld', direct: '1', n: '2' });
  assert.deepEqual(all.map((c) => [c.k, c.t]), [['cabin', '商務艙'], ['dates', '2027/1/10 – 2/10・32 天'], ['alliance', '寰宇一家'], ['direct', '只看直飛'], ['pax', '至少 2 位']]);
  // An airline is narrower than an alliance: it is the one shown.
  const al = r11Chips({ ...base, al: 'star', a: 'BR' }, { airlineName: (c) => ({ BR: '長榮航空' })[c] });
  assert.deepEqual(al.map((c) => c.t).slice(2), ['長榮航空']);
  assert.equal(r11Chips({ ...base, n: '1' }).length, 2, 'one seat is no filter');
  assert.equal(r11Chips({ ...base, al: 'nope' }).length, 2, 'an unknown alliance is left out');
});

test('A2: each program card shows its own airline; none for programs without one', () => {
  assert.equal(r11ProgAirline('aeroplan', programs), 'AC');
  assert.equal(r11ProgAirline('flyingblue', programs), 'AF');
  assert.equal(r11ProgAirline('asiamiles', programs), 'CX');
  assert.equal(r11ProgAirline('united', programs), 'UA');
  assert.equal(r11ProgAirline('lufthansa', programs.programs), 'LH', 'the list itself works too');
  assert.equal(r11ProgAirline('velocity', programs), '', 'not in programs.json');
  assert.equal(r11ProgAirline('aeroplan', null), '');
  // Every program seats.aero searches has a two-letter airline code.
  for (const p of programs.programs.filter((x) => x.seatsAeroSource)) assert.match(r11ProgAirline(p.seatsAeroSource, programs), /^[A-Z0-9]{2}$/, p.id);
  const app = read('public/app.js');
  assert.match(app, /<div class="route">\$\{typeof r11ProgLogo === 'function' \? r11ProgLogo\(r\.source\) : ''\}/);
});

const row = (date, source, miles, extra = {}, o = 'TPE', d = 'NRT') => ({
  id: `${date}-${source}-${o}`, date, source, origin: o, destination: d,
  cabins: { J: miles ? { available: true, miles, seats: extra.seats ?? 2, airlines: 'BR', direct: Boolean(extra.direct), taxes: extra.taxes, refId: extra.refId, refSource: extra.refSource } : { available: false }, Y: { available: true, miles: 20000, seats: 4, airlines: 'CI' } },
  ...(extra.estimate ? { estimate: true } : {}),
});

test('B2: 依日期 lists each date once, cheapest program first, only the shown programs', () => {
  const rows = [
    row('2027-01-11', 'united', 88000),
    row('2027-01-10', 'aeroplan', 70000, { direct: true }),
    row('2027-01-10', 'united', 60000, { taxes: { amount: 1500, currency: 'TWD', symbol: 'NT$' } }),
    row('2027-01-10', 'alaska', 55000),
    row('2027-01-12', 'aeroplan', 0),
  ];
  const g = r11ByDate(rows, 'J', ['aeroplan', 'united']);
  assert.deepEqual(g.map((x) => x.date), ['2027-01-10', '2027-01-11'], 'dates in order; a date without seats is left out');
  assert.deepEqual(g[0].items.map((i) => [i.source, i.miles]), [['united', 60000], ['aeroplan', 70000]], 'a hidden program (alaska) is not listed');
  assert.equal(g[0].low, 60000);
  assert.equal(g[0].routes, 1);
  assert.deepEqual(g[0].items[0].taxes, { amount: 1500, currency: 'TWD', symbol: 'NT$' });
  assert.equal(g[0].items[1].direct, true);
  assert.equal(g[0].items[0].id, '2027-01-10-united-TPE', 'opens the same row as the table cell');
  assert.equal(r11ByDate(rows, 'Y', null).length, 3, 'another cabin; no column list means every program');
  assert.deepEqual(r11ByDate(rows, 'J', ['aeroplan', 'united'], '2027-01-11').map((x) => x.date), ['2027-01-11'], 'the picked day only');
  assert.deepEqual(r11ByDate([], 'J', []), []);
});

test('B2: several airport pairs on one date say their route; an estimate opens the seats it was priced from', () => {
  const rows = [
    row('2027-01-10', 'aeroplan', 70000, {}, 'TPE', 'NRT'),
    row('2027-01-10', 'aeroplan', 65000, {}, 'TSA', 'HND'),
    row('2027-01-10', 'asiamiles_est', 65000, { estimate: true, refId: 'real-row-7', refSource: 'alaska' }),
  ];
  const [d] = r11ByDate(rows, 'J', ['aeroplan', 'asiamiles_est']);
  assert.equal(d.routes, 2);
  assert.deepEqual(d.items.map((i) => [i.source, i.origin, i.estimate]), [['aeroplan', 'TSA', false], ['asiamiles_est', 'TPE', true], ['aeroplan', 'TPE', false]], 'at the same price the real seat comes first');
  assert.equal(d.items[1].id, 'real-row-7');
  assert.equal(d.items[1].refSource, 'alaska');
});

test('the page: script after app.js, the 國泰 box in the 最划算 box, the header copy and 回到頂端', () => {
  const html = read('public/index.html');
  const at = (f) => html.indexOf(`<script src="/${f}.js`);
  assert.ok(at('r11-results') > at('app') && at('r11-results') > at('logos'), 'after app.js (it wraps its functions) and logos.js');
  const app = read('public/app.js');
  assert.match(app, /<div class="deals-cx" id="deals-cx">\$\{typeof cxBadgeHtml === 'function'/);
  assert.match(read('public/cxcard.js'), /box\.insertAdjacentHTML\('afterbegin', h\)/, 'a card that arrives later goes in the box');
  const css = read('public/styles.css');
  const blk = css.slice(css.indexOf('/* ---------- r11 search results'));
  assert.ok(css.indexOf('/* ---------- r11 search results') > css.indexOf('.best { display: grid;'), 'the block sits at its anchor');
  // The bottom tab bar (another round 11 change) sets --btabs-h; this button only reads it.
  assert.match(blk, /\.to-top \{[^}]*bottom: calc\(16px \+ var\(--btabs-h, 0px\) \+ env\(safe-area-inset-bottom\)\)/);
  assert.doesNotMatch(read('public/r11-results.js'), /--btabs-h/);
  assert.match(blk, /\.to-top \{[^}]*z-index: 30;/, 'under the toast (50) and menus (40)');
  assert.match(blk, /\.mx-pin \{ position: sticky; top: var\(--hdr-h, 56px\);/);
  // Every storage access is guarded (private mode).
  const js = read('public/r11-results.js');
  for (const m of js.matchAll(/localStorage\.\w+\(/g)) assert.match(js.slice(Math.max(0, m.index - 40), m.index), /try \{ (return )?$/);
});
