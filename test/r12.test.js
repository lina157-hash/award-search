// Round 12: 比較表 sideways hint, phones' 最划算 first, 12 px text floor, footer at the bottom, 今日好康 dots, 分享預覽,
// tied 最划算 cards beside the 國泰 box.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { r12HiddenRight, r12DotIndex } = require('../public/r12.js');

const pub = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const css = pub('styles.css');
const html = pub('index.html');
const app = pub('app.js');

test('1: counts the program columns that end past the visible part', () => {
  const cols = [0, 1, 2, 3, 4, 5].map((i) => ({ left: 120 + i * 100, width: 100 }));
  assert.equal(r12HiddenRight(cols, 0, 500), 3); // 120–720: the columns ending at 620, 720 and 820 are cut
  assert.equal(r12HiddenRight(cols, 200, 500), 1);
  assert.equal(r12HiddenRight(cols, 320, 500), 0);
  assert.equal(r12HiddenRight(cols, 318, 500), 0, 'a few pixels short of the end still counts as shown');
  assert.equal(r12HiddenRight([], 0, 500), 0);
});

test('5: the dot follows the card nearest the scroll position, the last one at the end', () => {
  const starts = [0, 240, 480, 720];
  assert.equal(r12DotIndex(starts, 0, 600), 0);
  assert.equal(r12DotIndex(starts, 200, 600), 1);
  assert.equal(r12DotIndex(starts, 470, 600), 2);
  assert.equal(r12DotIndex(starts, 599, 600), 3);
  assert.equal(r12DotIndex([], 10, 0), 0);
});

test('r12.js loads after r11-results.js (it wraps the same renderMatrix)', () => {
  const at = (f) => html.indexOf(`<script src="/${f}?v=`);
  assert.ok(at('r11-results.js') > 0 && at('r12.js') > at('r11-results.js'));
});

test('2: phones order 最划算的選擇 before the 國泰 box', () => {
  assert.match(css, /@media \(max-width: 899px\) \{\s*\.deals-cx \{ display: flex; flex-direction: column; \}\s*\.deals-cx > #deals-host \{ order: 1; \}/);
});

test('3: no text under 12 px except calendar day cells and fixed-size round badges', () => {
  const allowed = /^(\.cal\.mini \.day|\.day \{|\.deal-mini \.dm-logo\.alogo-code|\.cash-month \.cal\.mini|\.rm-pin \.rm-k|\.alogo-code|\.cx-land \.cxp \.cx-d|\.cx-live-cal\.cxp \.cx-d|\.lv-chip|\.cal\.mini \.lv-chip|\.lf-cell)/;
  const small = css.split('\n').filter((l) => { const m = l.match(/font-size: ?(\.\d+)rem/); return m && Number(m[1]) < 0.75; });
  for (const l of small) assert.match(l.trim(), allowed, l.trim());
});

test('4: the footer sits at the bottom on short pages', () => {
  assert.match(css, /body \{ display: flex; flex-direction: column; min-height: 100vh;/);
  assert.match(css, /body > main \{ flex: 1 0 auto; \}/);
});

test('6: shared links get a title, a description and a 1200×630 image', () => {
  for (const p of ['og:title', 'og:description', 'og:image', 'og:url', 'og:site_name']) assert.match(html, new RegExp(`<meta property="${p}" content="[^"]+">`), p);
  assert.match(html, /<meta property="og:image" content="https:\/\/award-search-zeta\.vercel\.app\/og-image\.png">/);
  const png = fs.readFileSync(path.join(__dirname, '..', 'public', 'og-image.png'));
  assert.equal(png.readUInt32BE(16), 1200);
  assert.equal(png.readUInt32BE(20), 630);
});

test('7: tied 最划算 cards: three on wide screens, two on narrower desktops, one on phones; the badge once', () => {
  assert.match(app, /function dealFoldCount\(\) \{[\s\S]{0,200}'\(min-width: 1100px\)'\)\.matches \? 3 : matchMedia\('\(min-width: 900px\)'\)\.matches \? 2 : 1;/);
  assert.match(app, /folded && r === picks\[0\] \? `<span class="rank same">/);
  assert.match(app, /folded && rest\.length \? `<p class="same-more">同價的還有：\$\{rest\.map/);
});
