// B4 slimmer JS/CSS at deploy (scripts/slim-assets.js, run by vercel.json's buildCommand only): tricky cases for the
// scanner, the separate token check catching real damage, and the whole of public/ slimmed into a temp folder, where
// every file must compile, keep its tokens (and line breaks between them) and CSS rules, and the tests that load
// public scripts with require() must pass on the slimmed copies too.
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { slimJs, slimCss, slimChecked, listAssets, run, SlimError } = require('../scripts/slim-assets');
const { jsTokens, cssTokens, cssRules, sameTokens } = require('../scripts/slim-verify');

const ROOT = path.join(__dirname, '..');
// Slim, then prove it: compiles, same tokens (separate tokenizer), and the expected text.
function js(src, want) {
  const out = slimJs(src);
  assert.doesNotThrow(() => new vm.Script(out), `compiles: ${out}`);
  assert.equal(sameTokens(jsTokens(src), jsTokens(out)), '', `same tokens: ${out}`);
  if (want !== undefined) assert.equal(out, want);
  return out;
}
const run1 = (code) => vm.runInNewContext(code);

test('slimmer JS: // inside strings and template literals is text, not a comment', () => {
  js("const u = 'https://example.com/a//b'; // the address\n", "const u = 'https://example.com/a//b';\n");
  js('const u = "a /* b */ c"; /* gone */ const v = 1;\n', 'const u = "a /* b */ c"; const v = 1;\n');
  js('const t = `see http://x.y/z // and /* this */`; // c\n', 'const t = `see http://x.y/z // and /* this */`;\n');
  // Comments inside ${…} are code and go; the template text around them stays, nested templates included.
  js('const t = `a // ${x /* c */ + `n // ${y} /* z */`} /* w */`;\n', 'const t = `a // ${x + `n // ${y} /* z */`} /* w */`;\n');
  js('const t = `${a // c\n}b`;\n', 'const t = `${a\n}b`;\n');
  js("const s = `${'}'}${\"`\"}${{ a: '}' }.a}`;\n");
  assert.equal(run1(slimJs("const x = 2;\n`${'}'}|${{ a: '}' }.a}|${`${x /* c */}` // ok\n}`")), '}|}|2');
});

test('slimmer JS: regex literals and division told apart', () => {
  js('const re = /\\/\\//g; // two slashes\n', 'const re = /\\/\\//g;\n');
  js('const re = /[/*]/; const n = 4;\n', 'const re = /[/*]/; const n = 4;\n');
  js('const re = /a\\/*b/; // c\n', 'const re = /a\\/*b/;\n');
  js("const q = /'/g, d = /\"/, b = /`/; // quotes in regexes\n", "const q = /'/g, d = /\"/, b = /`/;\n");
  js('const r = a / b / c; // division\n', 'const r = a / b / c;\n');
  js('const r = (a) / 2 / (b) /* c */;\n', 'const r = (a) / 2 / (b) ;\n');
  js('const r = arr[0] / 2 / 1; const s = i++ / 2 / 3;\n');
  js('const r = o.return / 2 / o.typeof; // keywords as property names divide\n', 'const r = o.return / 2 / o.typeof;\n');
  js('function f(s) { return /x\\/\\//.test(s); } // regex after return\n', 'function f(s) { return /x\\/\\//.test(s); }\n');
  js('if (a) /\\/*/.test(s) && go(); // regex after if (…)\n', 'if (a) /\\/*/.test(s) && go();\n');
  js('if (a) { b(); }\n/[*/]/.test(s) && go();\n', 'if (a) { b(); }\n/[*/]/.test(s) && go();\n');
  js('const r = { a: 1 }.a / 2 / 3; const t = x ? { a: 1 } : 2 / 4; // object literals\n');
  js('const r = typeof /x/ === "object" ? 1 : 2; const z = a?.5:1;\n');
  assert.equal(run1(slimJs('const a = 8, b = 2, c = 2; // c\n[a / b / c, /[/*]/.test("*"), "//".replace(/\\/\\//g, "-")]')).join(), '2,true,-');
});

test('slimmer JS: indentation, blank lines and comments go; line breaks between tokens stay', () => {
  js('function f() {\n    // note\n\n    const a = 1; /* x */\n\n    return a;\n  }\n', 'function f() {\nconst a = 1;\nreturn a;\n}\n');
  // A multi-line comment still separates lines (automatic semicolons); a one-line one becomes a space.
  js('let a = 1\nlet b = a /* one\ntwo */ b\n', 'let a = 1\nlet b = a\nb\n');
  js('let a = 1, b = a/*x*/+1;\n', 'let a = 1, b = a +1;\n');
  assert.equal(run1(slimJs('function f() {\n  return /* note\n  */ 1\n}\nf()')), undefined, 'return + line break still returns undefined');
  // Text that spans lines keeps its indentation: a template, and a string continued with a backslash.
  js('const t = `\n    a\n      b\n`;\n', 'const t = `\n    a\n      b\n`;\n');
  js("const s = 'a\\\n    b';\n", "const s = 'a\\\n    b';\n");
  // Licences and source-map lines stay.
  js('/*! keep me */\n// drop me\nconst a = 1;\n//# sourceMappingURL=a.js.map\n', '/*! keep me */\nconst a = 1;\n//# sourceMappingURL=a.js.map\n');
  js("class A { #x = 1; get x() { return this.#x; } } // private\n", 'class A { #x = 1; get x() { return this.#x; } }\n');
  js("const s = '台北 → 東京'; // 中文\n", "const s = '台北 → 東京';\n");
});

test('slimmer JS: what it cannot read stops it (the build fails, nothing is written)', () => {
  for (const bad of ["const s = 'open;\n", 'const t = `open;\n', 'a(); /* open\n', 'const r = /open\n', 'f(}', 'a\r\nb']) {
    assert.throws(() => slimJs(bad), SlimError, JSON.stringify(bad));
  }
});

test('the token check is separate and catches real damage', () => {
  const src = "const a = 'x // y'; // c\nconst b = 2\n";
  assert.equal(sameTokens(jsTokens(src), jsTokens(slimJs(src))), '');
  assert.match(sameTokens(jsTokens(src), jsTokens("const a = 'x '; \nconst b = 2\n")), /token 3/, 'string cut at //');
  assert.match(sameTokens(jsTokens(src), jsTokens("const a = 'x // y'; const b = 2\n")), /token 5/, 'two lines joined');
  assert.match(sameTokens(jsTokens('a b'), jsTokens('ab')), /token 0/);
  assert.match(sameTokens(cssTokens('.a .b{}'), cssTokens('.a.b{}')), /token/, 'a lost space between selectors');
  // A build that would write a broken file stops instead.
  assert.throws(() => slimChecked('x.js', 'const s = `open;\n'), SlimError);
});

test('slimmer CSS: comments go outside strings; url(…) and strings stay whole', () => {
  const css = '/* head */\n.a {\n  /* note */\n  background: url(data:image/svg+xml;utf8,<svg>//*</svg>) no-repeat; /* c */\n\n  content: "/* not a comment */";\n}\n@media (max-width: 600px) {\n  .b { font: 12px/1.4 x; }\n}\n/*! keep */\n';
  const out = slimCss(css);
  assert.equal(out, '.a {\nbackground: url(data:image/svg+xml;utf8,<svg>//*</svg>) no-repeat;\ncontent: "/* not a comment */";\n}\n@media (max-width: 600px) {\n.b { font: 12px/1.4 x; }\n}\n/*! keep */\n');
  assert.equal(sameTokens(cssTokens(css), cssTokens(out)), '');
  assert.equal(cssRules(cssTokens(out)), 3);
  assert.equal(slimCss('a { b: url( "x/*y*/" ) }'), 'a { b: url( "x/*y*/" ) }\n');
  assert.throws(() => slimCss('div/**/p { }'), SlimError, 'removing it would make one word');
  assert.throws(() => slimCss('a { content: "open }'), SlimError);
});

const hashDir = (dir) => {
  const h = crypto.createHash('sha256');
  for (const rel of listAssets(dir)) h.update(rel).update(fs.readFileSync(path.join(dir, rel)));
  return h.digest('hex');
};

test('whole site: every public JS and CSS file slims, compiles, keeps its tokens and rules; the repo is untouched', () => {
  const before = hashDir(path.join(ROOT, 'public'));
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'slim-'));
  try {
    const { rows, total, firstTotal } = run({ outDir: out });
    assert.equal(hashDir(path.join(ROOT, 'public')), before, 'public/ itself is not changed without --write');
    const files = listAssets();
    assert.ok(files.includes('app.js') && files.includes('styles.css') && !files.some((f) => f.startsWith('leaflet/')), 'vendor files skipped');
    assert.equal(rows.length, files.length);
    for (const rel of files) {
      const orig = fs.readFileSync(path.join(ROOT, 'public', rel), 'utf8');
      const slim = fs.readFileSync(path.join(out, rel), 'utf8');
      if (rel.endsWith('.js')) {
        assert.doesNotThrow(() => new vm.Script(slim, { filename: rel }), rel);
        assert.equal(sameTokens(jsTokens(orig), jsTokens(slim)), '', rel);
      } else {
        assert.equal(sameTokens(cssTokens(orig), cssTokens(slim)), '', rel);
        assert.equal(cssRules(cssTokens(slim)), cssRules(cssTokens(orig)), `${rel}: same number of rules`);
      }
    }
    // It is worth it: the first visit's files are clearly smaller gzipped.
    assert.ok(firstTotal.gzSlim < firstTotal.gz * 0.85, `first load ${firstTotal.gz} → ${firstTotal.gzSlim}`);
    assert.ok(total.slim < total.raw);
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});

test('whole site: the tests that load public scripts with require() pass on the slimmed copies', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'slim-run-'));
  try {
    const slimPub = path.join(tmp, 'public');
    run({ outDir: slimPub });
    // Every require() that resolves into public/*.js (the tests', server.js's and lib/'s) gets the slimmed copy.
    const hook = path.join(tmp, 'hook.js');
    fs.writeFileSync(hook, `const Module = require('module'); const path = require('path'); const fs = require('fs');
const pub = ${JSON.stringify(path.join(ROOT, 'public'))}; const slim = ${JSON.stringify(slimPub)};
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, ...rest) {
  const f = resolve.call(this, request, parent, ...rest);
  const rel = path.relative(pub, f);
  if (f.endsWith('.js') && !rel.startsWith('..') && fs.existsSync(path.join(slim, rel))) { (global.__slimLoaded ||= new Set()).add(rel); return path.join(slim, rel); }
  return f;
};
process.on('exit', () => { if (process.env.SLIM_REPORT) fs.appendFileSync(process.env.SLIM_REPORT, [...(global.__slimLoaded || [])].join('\\n') + '\\n'); });
`);
    const files = fs.readdirSync(__dirname).filter((f) => f.endsWith('.test.js') && f !== path.basename(__filename))
      .filter((f) => /require\('\.\.\/public\/[\w-]+(?:\.js)?'\)/.test(fs.readFileSync(path.join(__dirname, f), 'utf8')));
    assert.ok(files.length >= 10, files.join());
    const report = path.join(tmp, 'loaded.txt');
    // NODE_OPTIONS, so the hook is in each test file's own process too (node --test runs every file in a child).
    const env = { ...process.env, SLIM_REPORT: report, NODE_OPTIONS: `${process.env.NODE_OPTIONS || ''} --require ${JSON.stringify(hook)}` };
    delete env.NODE_TEST_CONTEXT; // set in this test's own process; the inner run must be a normal one
    const r = spawnSync(process.execPath, ['--test', ...files.map((f) => path.join(__dirname, f))], { cwd: ROOT, env, encoding: 'utf8', timeout: 300e3 });
    assert.match(r.stdout, /^# pass [1-9]\d+$/m, 'the inner tests ran');
    assert.equal(r.status, 0, `${r.stdout.split('\n').filter((l) => /^not ok|^# (pass|fail)/.test(l)).join('\n')}\n${r.stderr.slice(-2000)}`);
    const loaded = new Set(fs.readFileSync(report, 'utf8').split('\n').filter(Boolean));
    for (const f of ['points6.js', 'award-tools.js', 'cxcal.js', 'trips.js']) assert.ok(loaded.has(f), `${f} ran from the slimmed copy`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('deploy wiring: only the Vercel build rewrites public/, and a failure stops the deploy', () => {
  const v = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
  assert.equal(v.buildCommand, 'node scripts/slim-assets.js --write');
  assert.equal(v.outputDirectory, 'public');
  assert.equal(JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).scripts.build, undefined, 'npm start / npm test never slim');
  const src = fs.readFileSync(path.join(ROOT, 'scripts/slim-assets.js'), 'utf8');
  assert.match(src, /process\.exit\(1\)/);
  // Dry run from the command line: reports, writes nothing.
  const before = hashDir(path.join(ROOT, 'public'));
  const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts/slim-assets.js')], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /dry run, nothing written/);
  assert.equal(hashDir(path.join(ROOT, 'public')), before);
});
