// The top of the home screen folds away with the list, in step with your finger, down to a slim bar with the title.
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export function folding(side, top, body) {
  let range = 0, slim = 0, parts = [], bits = {}, touching = false, settle = 0, held = 0, sizing = false;
  const paint = () => {
    const s = Math.max(0, Math.min(range, body.scrollTop)), f = range ? s / range : 0;
    if (bits.panel) bits.panel.style.transform = `translate3d(0, ${range - s}px, 0)`;
    if (bits.bar) bits.bar.style.transform = `translate3d(0, ${-6 * f}px, 0)`;
    if (bits.ttl) bits.ttl.style.transform = `scale(${(1 - f * 0.34).toFixed(3)})`;
    for (const b of bits.btns || []) b.style.scale = f ? (1 - f * 0.1).toFixed(3) : '';
    if (bits.find) bits.find.style.opacity = Math.max(0, f * 3 - 2).toFixed(3);
    side.classList.toggle('slim', f > 0.96); side.classList.toggle('past', body.scrollTop > range + 4);
    for (const p of parts) {
      // Each piece rides up with the list, then shrinks and fades as it reaches the title bar.
      const left = p.y - slim - s, o = Math.max(0, Math.min(1, (left + p.h * 0.75) / (p.h * 0.75)));
      p.el.style.transform = s ? `translate3d(0, ${-s}px, 0) scale(${(0.86 + 0.14 * o).toFixed(3)})` : ''; p.el.style.opacity = s ? o.toFixed(3) : ''; p.el.style.visibility = o ? '' : 'hidden';
    }
  };
  const measure = () => {
    const bar = top.querySelector('.topbar'); if (!bar || !top.offsetHeight) return;
    slim = 62; range = Math.max(0, top.offsetHeight - slim);
    parts = [...top.children].filter((el) => el !== bar).map((el) => ({ el, y: el.offsetTop, h: el.offsetHeight }));
    bits = { panel: side.querySelector('.dpanel'), bar, ttl: bar.querySelector('.ttl'), btns: [...bar.querySelectorAll('.icon-btn')], find: bar.querySelector('.hsearch') };
    side.style.setProperty('--range', `${range}px`); room(); paint();
  };
  // A list that only just overflows still gets enough room to fold the header all the way.
  const room = () => {
    if (sizing) return; sizing = true;
    body.style.paddingBottom = ''; const max = body.scrollHeight - body.clientHeight;
    if (max > 24 && max < range) body.style.paddingBottom = `${parseFloat(getComputedStyle(body).paddingBottom) + range - max}px`;
    sizing = false;
  };
  const snap = () => { const s = body.scrollTop; if (touching || s <= 0 || s >= range || !range) return; body.scrollTo({ top: s > range * 0.42 ? range : 0, behavior: calm.matches ? 'auto' : 'smooth' }); };
  body.addEventListener('scroll', () => { paint(); clearTimeout(settle); settle = setTimeout(snap, 130); }, { passive: true });
  for (const el of [body, top]) { el.addEventListener('touchstart', () => { touching = true; }, { passive: true }); for (const ev of ['touchend', 'touchcancel']) el.addEventListener(ev, () => { touching = false; clearTimeout(settle); settle = setTimeout(snap, 130); }, { passive: true }); }
  // Swiping or scrolling on the header itself moves the list too.
  let y0 = null, x0 = 0, own = false, v = 0, t0 = 0;
  top.addEventListener('touchstart', (e) => { cancelAnimationFrame(held); y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; own = false; v = 0; t0 = e.timeStamp; }, { passive: true });
  top.addEventListener('touchmove', (e) => {
    if (y0 == null) return; const y = e.touches[0].clientY, dy = y0 - y;
    if (!own) { if (Math.abs(dy) < 8 && Math.abs(e.touches[0].clientX - x0) < 8) return; if (Math.abs(e.touches[0].clientX - x0) > Math.abs(dy)) { y0 = null; return; } own = true; }
    body.scrollTop += dy; v = dy / Math.max(1, e.timeStamp - t0); t0 = e.timeStamp; y0 = y;
  }, { passive: true });
  top.addEventListener('touchend', () => { if (!own) return; y0 = null; let last = performance.now(); const glide = (t) => { const d = Math.min(40, t - last); last = t; body.scrollTop += v * d; v *= 0.995 ** d; if (Math.abs(v) > 0.05) held = requestAnimationFrame(glide); }; held = requestAnimationFrame(glide); }, { passive: true });
  top.addEventListener('wheel', (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) body.scrollTop += e.deltaY; }, { passive: true });
  new ResizeObserver(measure).observe(top); new ResizeObserver(measure).observe(body);
  return { measure, room, open: (focus) => { body.scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' }); if (focus) setTimeout(() => top.querySelector(focus)?.focus({ preventScroll: true }), 260); }, rest: () => { if (body.scrollTop > range) body.scrollTop = range; } };
}
