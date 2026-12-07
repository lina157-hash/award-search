// The check behind scripts/slim-assets.js, written separately from it on purpose: a plain table-driven tokenizer
// (sticky regexes) for JS and for CSS. Slimming may only drop comments and whitespace, so the original and the slimmed
// file must give the same tokens; for JS each token also carries whether a line break came before it (inside a
// multi-line comment counts), because automatic semicolons depend on that. For CSS each token carries whether
// whitespace came before it (a space between selectors is a combinator). The first token's flag is not compared.
'use strict';

const JS_KEYWORDS_BEFORE_EXPR = /^(?:return|typeof|instanceof|in|of|new|delete|void|throw|case|do|else|yield|await)$/;
const J = {
  space: /[ \t\v\f\ufeff\u00a0]+/y,
  line: /\/\/[^\n]*/y,
  block: /\/\*[\s\S]*?\*\//y,
  str: /'(?:[^'\\\n]|\\[\s\S])*'|"(?:[^"\\\n]|\\[\s\S])*"/y,
  name: /[A-Za-z_$#\u0080-\uffff][\w$\u0080-\uffff]*/y,
  num: /\d[\w.]*|\.\d[\w.]*/y,
  regex: /\/(?:[^/\\[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[\w$]*/y,
  punct: /\.\.\.|>>>=|===|!==|\*\*=|<<=|>>=|>>>|&&=|\|\|=|\?\?=|=>|\+\+|--|&&|\|\||\?\?|\?\.(?!\d)|[=!<>+\-*/%&|^]=|\*\*|<<|>>|[{}()[\];,<>+\-*/%&|^!~?:=.@]/y,
  tplText: /(?:[^`\\$]|\\[\s\S]|\$(?!\{))*/y,
};
const at = (re, s, i) => { re.lastIndex = i; const m = re.exec(s); return m ? m[0] : null; };

// [[text, lineBreakBefore], ...]. Template literals come out as their text pieces (`…${, }…${, }…`) between the
// tokens of their ${…} parts.
function jsTokens(src) {
  const out = [];
  const stack = []; // 'tpl' for a template's ${, '{' for any other brace
  let nl = false;
  let i = 0;
  const push = (t) => { out.push([t, nl]); nl = false; i += t.length; };
  // From the opening ` or the } that closes a ${…} (at i) to the template's end or its next ${.
  const tplRest = () => {
    const body = at(J.tplText, src, i + 1);
    const j = i + 1 + body.length;
    if (src[j] === '`') { push(src.slice(i, j + 1)); return; }
    if (src.startsWith('${', j)) { push(src.slice(i, j + 2)); stack.push('tpl'); return; }
    throw new Error(`unterminated template at ${i}`);
  };
  // A / starts a regex unless the token before ends an operand: a name that is not a keyword, a number, a string, a
  // template's end, ) ] or }.
  const operandBefore = () => {
    const last = out[out.length - 1]?.[0];
    if (last == null) return false;
    if (/^[A-Za-z_$#\u0080-\uffff]/.test(last)) return !(JS_KEYWORDS_BEFORE_EXPR.test(last) && out[out.length - 2]?.[0] !== '.');
    if (/^[\d.]/.test(last) && last !== '.' && last !== '...') return true;
    if (/^['"]/.test(last) || /`$/.test(last)) return true;
    if (/^\/.+\/[\w$]*$/.test(last) && last.length > 1 && !/^\/=?$/.test(last)) return true; // a regex literal
    if (last === ')') return !controlParen(); // `if (a) /x/.test(s)`: a regex
    if (last === '}') return !blockBrace(); // a block's } (`}\n/x/.test(s)`): a regex; an object's: division
    return last === ']';
  };
  // Walk back from the last token (a ) or }) to the bracket that opens it. Template pieces count as brackets too:
  // one ending in ${ opens, one starting with } closes.
  const opener = (open, close) => {
    let depth = 0;
    for (let k = out.length - 1; k >= 0; k--) {
      const t = out[k][0];
      const piece = t[0] === '`' || (t[0] === '}' && t.length > 1);
      if (t === close || (close === '}' && piece && t[0] === '}')) depth++;
      if (t === open || (open === '{' && piece && t.endsWith('${'))) depth--;
      if (depth === 0) return k;
    }
    return -1;
  };
  const before = (k) => (k > 0 ? out[k - 1][0] : null);
  const isWord = (t) => t != null && /^[A-Za-z_$#\u0080-\uffff]/.test(t);
  const controlParen = () => {
    const k = opener('(', ')');
    const b = before(k);
    return /^(?:if|while|for|with)$/.test(b || '') && before(k - 1) !== '.';
  };
  // A { opens a block after nothing, ; { } ) => or a word that is not an operator keyword (else, try, class X…).
  const blockBrace = () => {
    const k = opener('{', '}');
    const b = before(k);
    if (b == null || [';', '{', '}', ')', '=>'].includes(b)) return true;
    if (isWord(b)) return !/^(?:return|typeof|instanceof|in|of|new|delete|void|throw|case|yield|await)$/.test(b);
    return false;
  };
  while (i < src.length) {
    const c = src[i];
    if (c === '\n') { nl = true; i++; continue; }
    let m;
    if ((m = at(J.space, src, i))) { i += m.length; continue; }
    if ((m = at(J.line, src, i))) { if (/^\/\/[#@]/.test(m)) push(m); else i += m.length; continue; }
    if ((m = at(J.block, src, i))) { if (m.startsWith('/*!')) push(m); else { if (m.includes('\n')) nl = true; i += m.length; } continue; }
    if (c === '`') { tplRest(); continue; }
    if (c === '}' && stack[stack.length - 1] === 'tpl') { stack.pop(); tplRest(); continue; }
    if ((m = at(J.str, src, i))) { push(m); continue; }
    if ((m = at(J.name, src, i))) { push(m); continue; }
    if ((m = at(J.num, src, i))) { push(m); continue; }
    if (c === '/' && !operandBefore() && (m = at(J.regex, src, i))) { push(m); continue; }
    if ((m = at(J.punct, src, i))) {
      if (m === '{') stack.push('{');
      if (m === '}') stack.pop();
      push(m);
      continue;
    }
    throw new Error(`unexpected ${JSON.stringify(c)} at ${i}`);
  }
  return out;
}

const C = {
  space: /[ \t\f\n]+/y,
  comment: /\/\*[\s\S]*?\*\//y,
  str: /'(?:[^'\\\n]|\\[\s\S])*'|"(?:[^"\\\n]|\\[\s\S])*"/y,
  url: /url\(\s*[^\s'")][^)]*\)/iy,
  word: /(?:[\w-]|\\[\s\S]|[^\x00-\x7f])+/y,
  any: /[\s\S]/y,
};
// [[text, whitespaceBefore], ...]; comments are not whitespace in CSS (a/**/b is two words, not one).
function cssTokens(src) {
  const out = [];
  let ws = false;
  let i = 0;
  const push = (t) => { out.push([t, ws]); ws = false; i += t.length; };
  while (i < src.length) {
    let m;
    if ((m = at(C.space, src, i))) { ws = true; i += m.length; continue; }
    if ((m = at(C.comment, src, i))) { if (m.startsWith('/*!')) push(m); else i += m.length; continue; }
    if ((m = at(C.str, src, i))) { push(m); continue; }
    if ((m = at(C.url, src, i))) { push(m); continue; }
    if ((m = at(C.word, src, i))) { push(m); continue; }
    push(at(C.any, src, i));
  }
  return out;
}
const cssRules = (tokens) => tokens.filter(([t]) => t === '{').length;

// '' when the two token lists match (flags from the second token on), else where they first differ.
function sameTokens(a, b) {
  const n = Math.max(a.length, b.length);
  for (let k = 0; k < n; k++) {
    const x = a[k];
    const y = b[k];
    if (!x || !y || x[0] !== y[0] || (k > 0 && x[1] !== y[1])) return `token ${k}: ${JSON.stringify(x)} vs ${JSON.stringify(y)}`;
  }
  return '';
}

module.exports = { jsTokens, cssTokens, cssRules, sameTokens };
