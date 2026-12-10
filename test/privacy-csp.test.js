// The search-engine block and the Content-Security-Policy (v1.41.2).
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
delete process.env.SEATS_AERO_API_KEY;
const { server } = require('../server');

const pub = path.join(__dirname, '..', 'public');
const htmlFiles = fs.readdirSync(pub).filter((f) => f.endsWith('.html'));
const vercel = require('../vercel.json');
const siteHeaders = Object.fromEntries(vercel.headers.find((h) => h.source === '/(.*)').headers.map((h) => [h.key, h.value]));
const csp = siteHeaders['Content-Security-Policy'];
const directive = (name) => (csp.split(';').map((s) => s.trim().split(/\s+/)).find((d) => d[0] === name) || []).slice(1);

let base;
before(() => new Promise((r) => server.listen(0, () => { base = `http://localhost:${server.address().port}`; r(); })));
after(() => server.close());

test('the CSP lets only this site run scripts and keeps the old frame rule', () => {
  assert.deepEqual(directive('script-src'), ["'self'"]);
  assert.deepEqual(directive('object-src'), ["'none'"]);
  assert.deepEqual(directive('frame-ancestors'), ["'self'"]);
  assert.deepEqual(directive('base-uri'), ["'self'"]);
  // Map tiles, airline logos and hotel photos come from other https sites; booking forms post to sellers' https pages.
  assert.ok(directive('img-src').includes('https:'));
  assert.ok(directive('form-action').includes('https:'));
});

test('no page has inline scripts or inline event handlers (the CSP would block them)', () => {
  for (const f of htmlFiles) {
    const html = fs.readFileSync(path.join(pub, f), 'utf8');
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, `${f}: inline <script>`);
    assert.doesNotMatch(html, /<[a-z][^>]*\son[a-z]+\s*=/i, `${f}: inline on…= handler`);
  }
  for (const f of fs.readdirSync(pub).filter((x) => x.endsWith('.js'))) {
    const js = fs.readFileSync(path.join(pub, f), 'utf8');
    assert.doesNotMatch(js, /<[a-z][\w-]*\s[^<>]*\son(?:click|change|input|load|error|submit|mouse\w+|key\w+)\s*=/i, `${f}: on…= in markup`);
    assert.doesNotMatch(js, /\bnew Function\(|\beval\(/, `${f}: eval`);
  }
});

test('every page asks search engines not to list it, and robots.txt keeps crawlers off the API', async () => {
  assert.equal(siteHeaders['X-Robots-Tag'], 'noindex, nofollow');
  for (const f of htmlFiles) assert.match(fs.readFileSync(path.join(pub, f), 'utf8'), /<meta name="robots" content="noindex/, f);
  const robots = await fetch(`${base}/robots.txt`);
  assert.equal(robots.status, 200);
  assert.match(await robots.text(), /Disallow: \/api\//);
});

test('the local server sends the same site headers as Vercel', async () => {
  for (const p of ['/', '/gf.html', '/privacy.html', '/app.js']) {
    const res = await fetch(`${base}${p}`);
    assert.equal(res.status, 200, p);
    assert.equal(res.headers.get('content-security-policy'), csp, p);
    assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow', p);
  }
});

test('隱私說明 is linked from the footer and the signup form, and covers the 個資法 points', () => {
  assert.match(fs.readFileSync(path.join(pub, 'index.html'), 'utf8'), /<footer[\s\S]*href="\/privacy\.html"[\s\S]*<\/footer>/);
  assert.match(fs.readFileSync(path.join(pub, 'account.js'), 'utf8'), /signup: \(\) =>[\s\S]{0,1200}href="\/privacy\.html"/);
  const page = fs.readFileSync(path.join(pub, 'privacy.html'), 'utf8');
  for (const words of ['為了什麼', '收集哪些資料', '保存多久', '經過哪些服務', '刪除帳號', '取消訂閱', '個人資料保護法']) assert.ok(page.includes(words), words);
});
