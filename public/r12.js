// ---------- round 12 ----------
// 1: 各計畫比較 shows that it scrolls sideways: a fade on the right edge and 「還有 N 個計畫 →」 while programs are
//    hidden to the right (a click scrolls one screen on); both go once the last column is in view.
// 5: 今日好康 on phones: dots under each swipeable region row, the current card's dot filled.
// Loaded after r11-results.js; it wraps renderMatrix and renderDeals (globals) to know when to draw. It spends nothing.

// ---------- pure logic (test/r12.test.js) ----------
// How many columns end past the visible part: cols [{ left, width }] in the scroll box's coordinates.
function r12HiddenRight(cols, scrollLeft, viewWidth) {
  const edge = scrollLeft + viewWidth;
  return cols.filter((c) => c.left + c.width > edge + 4).length;
}
// Which card a row scrolled to `scrollLeft` is on: the one whose start is nearest, the last one once at the end.
function r12DotIndex(starts, scrollLeft, maxScroll) {
  if (!starts.length) return 0;
  if (maxScroll > 0 && scrollLeft >= maxScroll - 2) return starts.length - 1;
  let best = 0;
  starts.forEach((s, i) => { if (Math.abs(s - scrollLeft) < Math.abs(starts[best] - scrollLeft)) best = i; });
  return best;
}

if (typeof document !== 'undefined') {
  // ----- 1: 比較表 sideways hint -----
  function edgeSetup(host) {
    const wrap = host.querySelector('.table-wrap');
    const table = wrap?.querySelector('table.mx');
    if (!table?.tHead || wrap.parentElement?.classList.contains('mx-box')) return;
    const box = document.createElement('div');
    box.className = 'mx-box';
    wrap.before(box);
    box.append(wrap);
    const fade = document.createElement('div');
    fade.className = 'mx-fade';
    fade.setAttribute('aria-hidden', 'true');
    const more = document.createElement('button');
    more.type = 'button';
    more.className = 'mx-more-r';
    box.append(fade, more);
    // Program columns only: the first column is 日期／航線.
    const heads = () => [...table.tHead.rows[0].cells].slice(1).map((th) => ({ left: th.offsetLeft, width: th.offsetWidth }));
    const update = () => {
      const n = wrap.scrollWidth > wrap.clientWidth + 2 ? r12HiddenRight(heads(), wrap.scrollLeft, wrap.clientWidth) : 0;
      fade.hidden = more.hidden = n === 0;
      if (n) more.textContent = `還有 ${n} 個計畫 →`;
    };
    more.addEventListener('click', () => {
      wrap.scrollBy({ left: Math.max(160, wrap.clientWidth * 0.7), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
    let tick = false;
    wrap.addEventListener('scroll', () => {
      if (tick) return;
      tick = true;
      requestAnimationFrame(() => { tick = false; update(); });
    }, { passive: true });
    if (window.ResizeObserver) new ResizeObserver(update).observe(wrap);
    update();
  }
  if (typeof renderMatrix === 'function') {
    const rm1 = renderMatrix;
    window.renderMatrix = function (...a) {
      const out = rm1.apply(this, a);
      const host = document.getElementById('matrix-host');
      if (host) edgeSetup(host);
      return out;
    };
  }
  if (document.querySelector('#matrix-host .table-wrap')) edgeSetup(document.getElementById('matrix-host'));

  // ----- 5: 今日好康 dots on phones -----
  function dotsSetup(root = document) {
    for (const row of root.querySelectorAll('.deal-row')) {
      const cards = [...row.children].filter((c) => c.classList.contains('deal-mini'));
      row.nextElementSibling?.classList.contains('deal-dots') && row.nextElementSibling.remove();
      if (cards.length < 2) continue;
      const dots = document.createElement('div');
      dots.className = 'deal-dots';
      dots.setAttribute('aria-hidden', 'true');
      dots.innerHTML = cards.map(() => '<i></i>').join('');
      row.after(dots);
      const mark = () => {
        const starts = cards.map((c) => c.offsetLeft - cards[0].offsetLeft);
        const i = r12DotIndex(starts, row.scrollLeft, row.scrollWidth - row.clientWidth);
        [...dots.children].forEach((d, k) => d.classList.toggle('on', k === i));
      };
      let tick = false;
      row.addEventListener('scroll', () => {
        if (tick) return;
        tick = true;
        requestAnimationFrame(() => { tick = false; mark(); });
      }, { passive: true });
      mark();
    }
  }
  if (typeof renderDeals === 'function') {
    const rd0 = renderDeals;
    window.renderDeals = function (...a) {
      const out = rd0.apply(this, a);
      Promise.resolve(out).then(() => dotsSetup());
      return out;
    };
  }
  dotsSetup();
}

if (typeof module === 'object' && module.exports) module.exports = { r12HiddenRight, r12DotIndex };
