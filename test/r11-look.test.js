// Round 11 外觀與圖示: one set of line icons (public/icons.js) in place of the buttons' emoji, the phones' bottom tab bar
// (the one tablist, moved there by CSS) and each tab's own hero picture.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { icon, ICON_PATHS, ICON_NAMES } = require('../public/icons.js');

const pub = (f) => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const html = pub('index.html');
const css = pub('styles.css');
const scripts = fs.readdirSync(path.join(__dirname, '..', 'public')).filter((f) => f.endsWith('.js'));

// Well-formed XML for the small subset the icons use: <tag a="…"> … </tag> and <tag … />.
function wellFormed(svg) {
  const stack = [];
  const re = /<(\/?)([a-z]+)((?:\s+[a-zA-Z-]+="[^"<>]*")*)\s*(\/?)>/g;
  let at = 0;
  for (const m of svg.matchAll(re)) {
    if (svg.slice(at, m.index).trim()) return false; // no stray text between tags
    at = m.index + m[0].length;
    if (m[1]) { if (stack.pop() !== m[2]) return false; } else if (!m[4]) stack.push(m[2]);
  }
  return at === svg.length && stack.length === 0;
}

test('icon(): a well-formed, hidden 18px line icon in currentColor for every name; nothing for an unknown one', () => {
  assert.ok(ICON_NAMES.length >= 20);
  for (const n of ICON_NAMES) {
    const s = icon(n);
    assert.ok(wellFormed(s), n);
    assert.match(s, new RegExp(`^<svg class="ic ic-${n}" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">`), n);
    assert.match(ICON_PATHS[n], /^(<(path|circle|rect) [^<>]*\/>)+$/, `${n}: only paths, circles and rects`);
    assert.doesNotMatch(ICON_PATHS[n], /fill=|stroke=|#[0-9a-f]{3}/i, `${n}: colour comes from the text`);
  }
  assert.equal(icon('nope'), '');
});

test('every icon a script or the page asks for exists, and the page\'s inline copies match icons.js', () => {
  const used = new Set();
  for (const f of scripts) for (const m of pub(f).matchAll(/\bicon\('([a-z-]+)'\)/g)) used.add(`${f}: ${m[1]}`);
  assert.ok(used.size >= 25);
  for (const u of used) assert.ok(ICON_PATHS[u.split(': ')[1]], u);
  const inline = [...html.matchAll(/<svg class="ic ic-([a-z-]+)"[\s\S]*?<\/svg>/g)];
  assert.ok(inline.length >= 13);
  for (const m of inline) assert.equal(m[0], icon(m[1]), `index.html ${m[1]}`);
  // icons.js comes before every other script, so they can all call icon().
  const srcs = [...html.matchAll(/<script src="\/([a-z0-9]+)\.js\?v=/g)].map((m) => m[1]);
  assert.equal(srcs[0], 'icons');
});

test('the buttons that had emoji carry the line icon instead', () => {
  for (const [text, name] of [['機位提醒', 'bell'], ['我的行程', 'luggage'], ['環球票規劃', 'globe'], ['中停／開口組合', 'route'], ['降價追蹤', 'trend-down']]) {
    assert.ok(html.includes(`${icon(name)}${text}`), text);
  }
  assert.ok(html.includes(`<span class="logo" aria-hidden="true">${icon('plane')}</span>`));
  assert.ok(html.includes(`${icon('user')}<span class="acct-txt">登入</span>`));
  for (const old of ['🔔 機位提醒', '🧳 我的行程', '🌏 環球票規劃', '🧭 中停', '📉 降價追蹤', '>✈<', '👤']) assert.ok(!html.includes(old), old);
  const js = scripts.map(pub).join('\n');
  for (const old of ['✨ 一句話找機票', '🔔 新機位通知', '💵 比現金票價', '📉 追蹤降價', '🔔 飯店點數房提醒', '🔔 有點數房時通知我', '🌏 哪裡都好',
    '📬 每天寄給我', '🎯 我的條件通知', '🗂️ 帳號管理', '👤 登入', '🤖 交給 AI 助理', '📷 貼上截圖', '🔗 複製行程連結', '📅 匯出行事曆', '📋 貼上確認信', '☆ 加入常用']) {
    assert.ok(!js.includes(old), old);
  }
  assert.match(pub('nlsearch.js'), /<b id="nl-title">\$\{icon\('sparkle'\)\}一句話找機票<\/b>/);
  assert.match(pub('app.js'), /\$\{icon\('bell'\)\}新機位通知<\/button>.*\$\{icon\('cash'\)\}比現金票價<\/button>/);
});

test('phones: the one tablist becomes a bottom bar; every tab has an icon and a short label', () => {
  assert.equal((html.match(/role="tablist"/g) || []).length, 1);
  const tabs = [...html.matchAll(/<button role="tab" data-tab="([a-z]+)"[^>]*>(<svg class="ic ic-[a-z-]+"[\s\S]*?<\/svg>)<span class="tl">([^<]+)<\/span><span class="ts" aria-hidden="true">([^<]+)<\/span><\/button>/g)];
  assert.deepEqual(tabs.map((m) => m[1]), ['search', 'explore', 'map', 'cash', 'hotels', 'points', 'rules']);
  for (const m of tabs) assert.ok(m[4].length <= 2 && m[3].length > 0, m[1]);
  // Every tab panel but 環球票規劃 (opened from 航線查詢) has its entry.
  const panels = [...html.matchAll(/<section id="tab-([a-z]+)" class="panel"/g)].map((m) => m[1]).filter((t) => t !== 'rtw');
  assert.deepEqual(panels.sort(), tabs.map((m) => m[1]).sort());
  const block = css.slice(css.indexOf('/* ---------- r11 外觀與圖示 ---------- */'));
  assert.match(block, /:root \{ --btabs-h: 0px; \}/, 'no bar, no room on wide screens');
  const phone = block.match(/@media \(max-width: 640px\) \{([\s\S]*?)\n\}/)[1];
  assert.match(phone, /:root \{ --btabs-h: calc\(62px \+ env\(safe-area-inset-bottom, 0px\)\); \}/);
  assert.match(phone, /body \{ padding-bottom: var\(--btabs-h\); \}/);
  assert.match(phone, /\.top-inner > \.tabs \{ position: fixed; left: 0; right: 0; bottom: 0; [^}]*height: var\(--btabs-h\);[^}]*env\(safe-area-inset-bottom, 0px\)/);
  assert.match(phone, /#toast \{ bottom: calc\(16px \+ var\(--btabs-h\)\); \}/);
  assert.match(phone, /\[aria-selected="true"\] \.ic \{ background: var\(--accent-soft\); \}/);
});

test('each tab\'s hero has its own picture where 航線查詢 keeps the sun and the plane', () => {
  const heroes = [...html.matchAll(/<section id="tab-([a-z]+)"[^>]*>\s*<div class="(hero[^"]*)">\s*(<svg class="hero-art"[\s\S]*?<\/svg>)?/g)];
  assert.equal(heroes.length, 8);
  for (const [, tab, cls, art] of heroes) {
    if (tab === 'search') { assert.equal(cls, 'hero'); assert.equal(art, undefined); continue; }
    assert.equal(cls, 'hero slim has-art', tab);
    assert.ok(art && wellFormed(art), tab);
    assert.match(art, /aria-hidden="true"/);
    assert.doesNotMatch(art, /fill="#|stroke="#|<image|href=/, `${tab}: hero tokens only, nothing downloaded`);
  }
  assert.equal(new Set(heroes.map((h) => h[3]).filter(Boolean)).size, 7, 'seven different pictures');
  assert.match(css, /\.hero\.has-art \{ --sun-r: 0px; \}/);
  assert.match(css, /\.hero\.has-art::after \{ content: none; \}/);
});
