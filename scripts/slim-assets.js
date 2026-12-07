#!/usr/bin/env node
// Slimmer JS and CSS at deploy: drops comments, indentation, trailing spaces and blank lines from public/**/*.js and
// public/**/*.css. Nothing else changes: no renaming, no joining of lines, the spaces between tokens stay, so every
// file keeps its tokens and its line breaks between them (automatic semicolons work out the same). Saves about a fifth
// of the gzipped first load.
//
//   node scripts/slim-assets.js            dry run: what it would save (nothing is written)
//   node scripts/slim-assets.js --out DIR  writes slimmed copies to DIR/public/... (the repo stays as it is)
//   node scripts/slim-assets.js --write    rewrites the files in place: ONLY the Vercel build does this
//                                          (vercel.json buildCommand), on its own fresh clone
//
// Kept: /*! … */ licence comments and //# or //@ lines (sourceMappingURL and the like). Skipped: public/leaflet (vendor),
// *.min.* and anything that already looks minified. Before anything is written, every slimmed file is checked: JS must
// still compile (vm.Script) and have exactly the same tokens, each with the same "line break before it", as the
// original, read by a second tokenizer written separately (scripts/slim-verify.js); CSS must have the same tokens and
// rules. Any problem stops with exit code 1, which fails the Vercel build: that deploy fails and the live one stays.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const { jsTokens, cssTokens, sameTokens } = require('./slim-verify');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');

class SlimError extends Error {}
const fail = (msg, src, i) => {
  const line = src.slice(0, i).split('\n').length;
  throw new SlimError(`${msg} (line ${line})`);
};

const isSpace = (c) => c === ' ' || c === '\t' || c === '\v' || c === '\f' || c === '\ufeff' || c === '\u00a0';
const isIdStart = (c) => /[A-Za-z_$#\u0080-\uffff]/.test(c);
const isIdPart = (c) => /[\w$\u0080-\uffff]/.test(c);
// After these words an expression starts, so a / there begins a regex literal (`return /x/.test(s)`).
const EXPR_KEYWORDS = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);
const CONTROL_KEYWORDS = new Set(['if', 'while', 'for', 'with']);
// After these punctuators a { opens an object literal (an expression), not a block.
const EXPR_PUNCT = new Set(['(', ',', '=', ':', '[', '?', '!', '&', '|', '+', '-', '*', '%', '<', '>', '~', '^', '...', '${']);

// ---------- JavaScript ----------
// One pass over the source with a small state machine: code, 'strings', "strings", `templates` with nested ${…}
// (any depth), regex literals (told apart from division by the token before them, as a parser would see it), and
// comments. Only whitespace and comments outside strings, templates and regexes are touched.
function slimJs(src) {
  if (src.includes('\r') || /[\u2028\u2029]/.test(src)) throw new SlimError('CR or U+2028/2029 line breaks are not handled');
  let out = '';
  let i = 0;
  const n = src.length;
  let lineStart = true; // in code, nothing but indentation on this output line so far
  // The token before, for regex-or-division: { t: 'none'|'name'|'num'|'str'|'tpl'|'regex'|'punct', v, dot (a name after . or ?.), ctrl, block }
  let prev = { t: 'none' };
  const parens = []; // for each open (: did if/while/for/with open it (then a / after its ) starts a regex)
  const braces = []; // for each open {: 'block' | 'expr' | 'tpl' (a template's ${)

  const setPrev = (p) => { prev = p; };
  const regexAllowed = () => {
    switch (prev.t) {
      case 'none': return true;
      case 'name': return !prev.dot && EXPR_KEYWORDS.has(prev.v);
      case 'num': case 'str': case 'tpl': case 'regex': return false;
      default:
        if (prev.v === ')') return prev.ctrl;
        if (prev.v === ']' || prev.v === '++' || prev.v === '--') return false;
        if (prev.v === '}') return prev.block;
        return true;
    }
  };
  const braceKind = () => {
    if (prev.t === 'name') return !prev.dot && EXPR_KEYWORDS.has(prev.v) && prev.v !== 'else' && prev.v !== 'do' ? 'expr' : 'block';
    if (prev.t === 'punct') return EXPR_PUNCT.has(prev.v) || (prev.v.length > 1 && prev.v !== '=>' && prev.v !== '++' && prev.v !== '--' && prev.v !== '?.' && /[=&|?<>!+\-*%^]/.test(prev.v)) ? 'expr' : 'block';
    return 'block';
  };
  const newline = () => {
    out = out.replace(/[ \t\v\f\ufeff\u00a0]+$/, '');
    if (out && !out.endsWith('\n')) out += '\n';
    lineStart = true;
  };
  const emit = (s) => { out += s; lineStart = false; };

  // A template's text from i (just after its ` or after the } that closes a ${…}) up to its end or its next ${.
  const template = () => {
    const from = i;
    while (i < n) {
      const c = src[i];
      if (c === '\\') { i += 2; continue; }
      if (c === '`') { i++; emit(src.slice(from, i)); setPrev({ t: 'tpl' }); return; }
      if (c === '$' && src[i + 1] === '{') { i += 2; emit(src.slice(from, i)); braces.push('tpl'); setPrev({ t: 'punct', v: '${' }); return; }
      i++;
    }
    fail('unterminated template literal', src, from);
  };

  while (i < n) {
    const c = src[i];
    const d = src[i + 1];
    if (c === '\n') { newline(); i++; continue; }
    if (isSpace(c)) { if (!lineStart) out += c; i++; continue; }
    if (c === '/' && d === '/') {
      const end = src.indexOf('\n', i) < 0 ? n : src.indexOf('\n', i);
      if (src[i + 2] === '#' || src[i + 2] === '@') emit(src.slice(i, end)); // //# sourceMappingURL=…
      i = end;
      continue;
    }
    if (c === '/' && d === '*') {
      const end = src.indexOf('*/', i + 2);
      if (end < 0) fail('unterminated comment', src, i);
      const body = src.slice(i, end + 2);
      i = end + 2;
      if (body[2] === '!') { emit(body); continue; } // licence
      if (body.includes('\n')) newline(); // still a line break for automatic semicolons
      else if (/[ \t]$/.test(out)) { while (isSpace(src[i] || '')) i++; } // `a; /* x */ b` → `a; b`
      else if (!lineStart && !isSpace(src[i] || ' ') && src[i] !== '\n') out += ' ';
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') j += 2;
        else if (src[j] === '\n') fail('line break in a string', src, j);
        else j++;
      }
      if (j >= n) fail('unterminated string', src, i);
      emit(src.slice(i, j + 1));
      i = j + 1;
      setPrev({ t: 'str' });
      continue;
    }
    if (c === '`') { emit('`'); i++; template(); continue; }
    if (c === '/' && regexAllowed()) {
      let j = i + 1;
      let cls = false;
      while (j < n) {
        const e = src[j];
        if (e === '\n') fail('line break in a regex', src, j);
        if (e === '\\') { j += 2; continue; }
        if (cls) { if (e === ']') cls = false; } else if (e === '[') cls = true; else if (e === '/') break;
        j++;
      }
      if (j >= n) fail('unterminated regex', src, i);
      j++;
      while (j < n && isIdPart(src[j])) j++; // flags
      emit(src.slice(i, j));
      i = j;
      setPrev({ t: 'regex' });
      continue;
    }
    if (isIdStart(c)) {
      let j = i + 1;
      while (j < n && isIdPart(src[j])) j++;
      const v = src.slice(i, j);
      emit(v);
      i = j;
      const dot = prev.t === 'punct' && (prev.v === '.' || prev.v === '?.');
      setPrev({ t: 'name', v, dot });
      continue;
    }
    if (/[0-9]/.test(c) || (c === '.' && /[0-9]/.test(d || ''))) {
      let j = i + 1;
      while (j < n && /[\w.]/.test(src[j])) j++;
      emit(src.slice(i, j));
      i = j;
      setPrev({ t: 'num' });
      continue;
    }
    if (c === '\\') fail('backslash outside a string', src, i);
    // Punctuators. Only the ones that matter for what comes next are told apart; the text is copied as it is.
    if (c === '(') { parens.push(prev.t === 'name' && !prev.dot && CONTROL_KEYWORDS.has(prev.v)); emit(c); i++; setPrev({ t: 'punct', v: c }); continue; }
    if (c === ')') { const ctrl = parens.pop(); if (ctrl === undefined) fail('unbalanced )', src, i); emit(c); i++; setPrev({ t: 'punct', v: ')', ctrl }); continue; }
    if (c === '{') { braces.push(braceKind()); emit(c); i++; setPrev({ t: 'punct', v: '{' }); continue; }
    if (c === '}') {
      const kind = braces.pop();
      if (kind === undefined) fail('unbalanced }', src, i);
      emit(c);
      i++;
      if (kind === 'tpl') { template(); continue; } // back in the template's text
      setPrev({ t: 'punct', v: '}', block: kind === 'block' });
      continue;
    }
    const three = src.slice(i, i + 3);
    const two = src.slice(i, i + 2);
    const op = ['...', '===', '!==', '**=', '<<=', '>>=', '>>>', '&&=', '||=', '??='].includes(three) ? three
      : ['++', '--', '=>', '?.', '&&', '||', '??', '==', '!=', '<=', '>=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '**', '<<', '>>'].includes(two) && !(two === '?.' && /[0-9]/.test(src[i + 2] || '')) ? two : c;
    emit(op);
    i += op.length;
    setPrev({ t: 'punct', v: op });
  }
  if (parens.length || braces.length) fail('unbalanced brackets at the end', src, n);
  newline();
  return out;
}

// ---------- CSS ----------
// Strings, url(…) without quotes (copied whole, // and /* inside included) and comments; outside them, indentation,
// trailing spaces, blank lines and comments go. A comment glued between two word characters is refused (removing it
// would join them into one word).
function slimCss(src) {
  if (src.includes('\r')) throw new SlimError('CR line breaks are not handled');
  let out = '';
  let i = 0;
  const n = src.length;
  let lineStart = true;
  const newline = () => {
    out = out.replace(/[ \t\f]+$/, '');
    if (out && !out.endsWith('\n')) out += '\n';
    lineStart = true;
  };
  const emit = (s) => { out += s; lineStart = false; };
  while (i < n) {
    const c = src[i];
    if (c === '\n') { newline(); i++; continue; }
    if (c === ' ' || c === '\t' || c === '\f') { if (!lineStart) out += c; i++; continue; }
    if (c === '/' && src[i + 1] === '*') {
      const end = src.indexOf('*/', i + 2);
      if (end < 0) fail('unterminated comment', src, i);
      const body = src.slice(i, end + 2);
      i = end + 2;
      if (body[2] === '!') { emit(body); continue; }
      const before = out[out.length - 1] || '';
      const after = src[i] || '';
      if (/[\w-]/.test(before) && /[\w-]/.test(after)) fail('a comment between two word characters', src, i);
      if (before === '/' && after === '*') fail('a comment between / and *', src, i);
      continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1;
      while (j < n && src[j] !== c) {
        if (src[j] === '\\') j += 2;
        else if (src[j] === '\n') fail('line break in a string', src, j);
        else j++;
      }
      if (j >= n) fail('unterminated string', src, i);
      emit(src.slice(i, j + 1));
      i = j + 1;
      continue;
    }
    if (/^url\(\s*[^\s'")]/i.test(src.slice(i, i + 64)) && !/[\w-]/.test(out[out.length - 1] || '')) {
      const end = src.indexOf(')', i);
      if (end < 0) fail('unterminated url(', src, i);
      emit(src.slice(i, end + 1));
      i = end + 1;
      continue;
    }
    if (c === '\\') { emit(src.slice(i, i + 2)); i += 2; continue; }
    emit(c);
    i++;
  }
  newline();
  return out;
}

// ---------- files ----------
function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
}
// Already minified: very long lines on average (a hand-written file here averages well under 100 characters a line).
const looksMinified = (text) => { const lines = text.split('\n').length; return text.length / lines > 300; };
// public/**/*.js and *.css that get slimmed, as paths relative to public/.
function listAssets(pub = PUBLIC) {
  return walk(pub)
    .map((f) => path.relative(pub, f).split(path.sep).join('/'))
    .filter((rel) => /\.(js|css)$/.test(rel) && !rel.startsWith('leaflet/') && !/\.min\.(js|css)$/.test(rel))
    .filter((rel) => !looksMinified(fs.readFileSync(path.join(pub, rel), 'utf8')))
    .sort();
}

// Slim one file's text and check the result; throws SlimError when anything is off.
function slimChecked(rel, text) {
  if (rel.endsWith('.css')) {
    const out = slimCss(text);
    const diff = sameTokens(cssTokens(text), cssTokens(out));
    if (diff) throw new SlimError(`${rel}: tokens differ after slimming: ${diff}`);
    return out;
  }
  const out = slimJs(text);
  try { new vm.Script(text, { filename: rel }); } catch { return text; } // not a classic script (nothing here): left alone
  try { new vm.Script(out, { filename: rel }); } catch (e) { throw new SlimError(`${rel}: does not compile after slimming: ${e.message}`); }
  const diff = sameTokens(jsTokens(text), jsTokens(out));
  if (diff) throw new SlimError(`${rel}: tokens differ after slimming: ${diff}`);
  return out;
}

const gz = (s) => zlib.gzipSync(Buffer.from(s), { level: 9 }).length;
// The files a first visit loads: index.html's stylesheet and eager scripts.
function firstLoad(pub = PUBLIC) {
  const html = fs.readFileSync(path.join(pub, 'index.html'), 'utf8');
  return [...html.matchAll(/<(?:script src|link rel="stylesheet" href)="\/([\w./-]+\.(?:js|css))(?:\?[^"]*)?"/g)].map((m) => m[1]);
}

// Slim everything in memory first; write only when every file passed. Returns the per-file sizes.
function run({ pub = PUBLIC, write = false, outDir = null, log = () => {} } = {}) {
  const files = listAssets(pub);
  const done = files.map((rel) => {
    const text = fs.readFileSync(path.join(pub, rel), 'utf8');
    const out = slimChecked(rel, text);
    return { rel, text, out };
  });
  for (const f of done) {
    if (write && f.out !== f.text) fs.writeFileSync(path.join(pub, f.rel), f.out);
    if (outDir) {
      const to = path.join(outDir, f.rel);
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.writeFileSync(to, f.out);
    }
  }
  const first = new Set(firstLoad(pub));
  const sum = (list, k) => list.reduce((a, f) => a + f[k], 0);
  const rows = done.map((f) => ({ rel: f.rel, raw: Buffer.byteLength(f.text), slim: Buffer.byteLength(f.out), gz: gz(f.text), gzSlim: gz(f.out), first: first.has(f.rel) }));
  const total = { raw: sum(rows, 'raw'), slim: sum(rows, 'slim'), gz: sum(rows, 'gz'), gzSlim: sum(rows, 'gzSlim') };
  const fl = rows.filter((r) => r.first);
  const firstTotal = { files: fl.length, gz: sum(fl, 'gz'), gzSlim: sum(fl, 'gzSlim') };
  const pct = (a, b) => `${(100 * (1 - b / a)).toFixed(1)}%`;
  const kb = (b) => `${(b / 1024).toFixed(1)} KB`;
  log(`slim-assets: ${rows.length} files${write ? ' rewritten in place' : outDir ? ` written to ${outDir}` : ' (dry run, nothing written)'}`);
  log(`  all:        ${kb(total.raw)} → ${kb(total.slim)} raw (−${pct(total.raw, total.slim)}), ${kb(total.gz)} → ${kb(total.gzSlim)} gzipped (−${pct(total.gz, total.gzSlim)})`);
  log(`  first load: ${firstTotal.files} files, ${kb(firstTotal.gz)} → ${kb(firstTotal.gzSlim)} gzipped (−${pct(firstTotal.gz, firstTotal.gzSlim)})`);
  return { rows, total, firstTotal };
}

module.exports = { slimJs, slimCss, slimChecked, listAssets, firstLoad, run, SlimError };

if (require.main === module) {
  const args = process.argv.slice(2);
  const write = args.includes('--write');
  const o = args.indexOf('--out');
  const outDir = o >= 0 ? path.resolve(args[o + 1] || '') : null;
  if (o >= 0 && !args[o + 1]) { console.error('slim-assets: --out needs a directory'); process.exit(1); }
  try {
    run({ write, outDir: outDir && path.join(outDir, 'public'), log: (s) => console.log(s) });
  } catch (e) {
    console.error(`slim-assets: ${e.message}\nNothing was written; the deploy stops here and the live site stays as it is.`);
    process.exit(1);
  }
}
