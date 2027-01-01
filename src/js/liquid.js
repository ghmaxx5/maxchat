// The tab bar: one liquid shape that swells around a glowing orb. Tap a tab or drag the orb.
import { h, icon, buzz, beat } from './util.js';

const TOP = 22, BAR = 62, PAD = 12;
export function liquidBar(tabs, onpick) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.append(path); svg.setAttribute('aria-hidden', 'true');
  const orb = h('span.orb'), n = tabs.length;
  const btns = tabs.map(([, [ic, label]], i) => h('button', { onclick: () => { if (!moved) pick(i); } }, icon(ic, 22), h('small', label)));
  const el = h('nav.nav', { 'aria-label': 'Main' }, svg, orb, btns);
  let w = 0, x = null, v = 0, to = 0, sel = 0, raf = 0, drag = null, moved = false, near = 0, lift = 0;
  const mid = (i) => PAD + (w - PAD * 2) * (i + 0.5) / n, calm = matchMedia('(prefers-reduced-motion: reduce)');
  const pick = (i) => { buzz(8); onpick(tabs[i][0]); };

  // Lifts a tab's icon and fades its name as the orb arrives. Tabs the orb isn't near are left alone.
  const near1 = [], lit = (b, i, k, force) => {
    if (near1[i] === k && !force) return; near1[i] = k; const [ic, name] = b.children, bd = b.querySelector('.badge');
    ic.style.transform = k ? `translateY(${-5 * k}px) scale(${1 + k * 0.1})` : ''; name.style.opacity = k ? Math.max(0, 1 - k * 1.6) : ''; name.style.transform = k ? `translateY(${8 * k}px)` : '';
    if (bd) bd.style.transform = k ? `translate(${6 * k}px, ${-12 * k}px)` : '';
  };
  function shape() {
    const r = BAR / 2, stretch = Math.min(1, Math.abs(v) / 24), wide = 52 + stretch * 30 + lift * 5, tall = 18 - stretch * 6 + lift * 3, pts = [];
    for (let a = 0; a <= w; a += 3) {
      const d = Math.min(a, w - a), arc = d < r ? r - Math.sqrt(r * r - (r - d) * (r - d)) : 0, k = (a - x) / wide;
      pts.push(`${a} ${(TOP + arc - (Math.abs(k) < 1 ? tall * (1 + Math.cos(Math.PI * k)) / 2 : 0)).toFixed(2)}`);
    }
    path.setAttribute('d', `M0 ${TOP + r} L${pts.join(' L')} L${w} ${TOP + r} A${r} ${r} 0 0 1 ${w - r} ${TOP + BAR} L${r} ${TOP + BAR} A${r} ${r} 0 0 1 0 ${TOP + r}Z`);
    orb.style.transform = `translate3d(${x - 27}px, ${-lift * 3}px, 0) scale(${1 + stretch * 0.26 + lift * 0.07}, ${1 - stretch * 0.13 + lift * 0.07})`;
    btns.forEach((b, i) => lit(b, i, +Math.max(0, 1 - Math.abs(mid(i) - x) / 46).toFixed(3)));
  }
  const pace = beat();
  function tick(t) {
    for (let k = pace.steps(t); k > 0; k--) {
    // Under a finger the orb keeps up closely; let go and it springs.
    if (moved) { const d = (to - x) * 0.42; v = v * 0.3 + d * 0.7; x += d; } else { v = (v + (to - x) * 0.13) * 0.74; x += v; }
    lift += ((drag != null ? 1 : 0) - lift) * 0.2;
    }
    if (Math.abs(v) < 0.05 && Math.abs(to - x) < 0.1 && Math.abs(lift - (drag != null ? 1 : 0)) < 0.01) { x = to; v = 0; raf = 0; pace.rest(); shape(); return; }
    shape(); raf = requestAnimationFrame(tick);
  }
  const run = () => { if (!w) return; if (x == null || calm.matches) { x = to; v = 0; shape(); } else if (!raf) raf = requestAnimationFrame(tick); };
  new ResizeObserver(() => { const nw = el.clientWidth; if (!nw || nw === w) return; w = nw; svg.setAttribute('viewBox', `0 0 ${w} ${TOP + BAR}`); to = mid(sel); x = to; v = 0; shape(); }).observe(el);

  el.addEventListener('pointerdown', (e) => { drag = e.clientX; moved = false; near = sel; run(); });
  el.addEventListener('pointermove', (e) => {
    if (drag == null) return;
    if (!moved) { if (Math.abs(e.clientX - drag) < 7) return; moved = true; el.setPointerCapture(e.pointerId); }
    // Past the first or last tab it pulls back like rubber.
    const at = e.clientX - el.getBoundingClientRect().left, lo = mid(0), hi = mid(n - 1); to = at < lo ? lo - Math.min(14, (lo - at) * 0.25) : at > hi ? hi + Math.min(14, (at - hi) * 0.25) : at; run();
    const i = btns.reduce((b, _, j) => (Math.abs(mid(j) - to) < Math.abs(mid(b) - to) ? j : b), 0);
    if (i !== near) { near = i; pick(i); } // the screen changes as the orb passes
  });
  const end = () => { if (drag == null) return; drag = null; run(); if (!moved) return; to = mid(near); run(); if (near !== sel) pick(near); setTimeout(() => { moved = false; }); };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  return { el,
    set(key) { sel = tabs.findIndex(([k]) => k === key); btns.forEach((b, i) => { b.classList.toggle('on', i === sel); if (i === sel) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }); if (w && drag == null) { to = mid(sel); run(); } return sel; },
    badge(i, count) { btns[i].querySelector('.badge')?.remove(); if (count > 0) { btns[i].append(h('span.badge', { 'aria-label': `${count} unread` }, count)); lit(btns[i], i, near1[i] || 0, true); } } };
}

// A highlight that flows to whichever button is on. The front edge leads and the back edge catches up,
// so it stretches like a drop. Safe to call after every redraw.
export function glide(box, tries = 0) {
  const on = box.querySelector('.on');
  if (!on) return;
  if (!on.offsetWidth) { if (tries < 20) requestAnimationFrame(() => glide(box, tries + 1)); return; }
  const g = box.glider ||= { el: h('i.glider', { 'aria-hidden': 'true' }), l: null, vl: 0, vr: 0, raf: 0 };
  if (box.firstChild !== g.el) box.prepend(g.el);
  slidable(box, g);
  if (g.held) return;
  g.tl = on.offsetLeft; g.tr = g.tl + on.offsetWidth;
  g.el.style.top = `${on.offsetTop}px`; g.el.style.height = `${on.offsetHeight}px`;
  const put = () => { const s = Math.min(1, Math.abs(g.vr - g.vl) / 22); g.el.style.width = `${Math.max(12, g.r - g.l)}px`; g.el.style.transform = `translate3d(${g.l}px, 0, 0) scaleY(${1 - s * 0.16})`; };
  if (g.l == null || matchMedia('(prefers-reduced-motion: reduce)').matches) { g.l = g.tl; g.r = g.tr; put(); return; }
  const pace = beat(), step = (t) => {
    for (let k = pace.steps(t); k > 0; k--) {
    const right = g.tr > g.r || g.tl > g.l;
    g.vl = (g.vl + (g.tl - g.l) * (right ? 0.085 : 0.2)) * 0.72; g.vr = (g.vr + (g.tr - g.r) * (right ? 0.2 : 0.085)) * 0.72;
    g.l += g.vl; g.r += g.vr;
    }
    if (Math.abs(g.vl) + Math.abs(g.vr) < 0.06 && Math.abs(g.tl - g.l) + Math.abs(g.tr - g.r) < 0.4) { g.l = g.tl; g.r = g.tr; g.vl = g.vr = g.raf = 0; pace.rest(); put(); return; }
    put(); g.raf = requestAnimationFrame(step);
  };
  g.step = step; if (!g.raf) g.raf = requestAnimationFrame(step);
}
// Lets the highlight be picked up and slid along its row. It changes width to fit whatever it is over.
function slidable(box, g) {
  if (g.ready) return; g.ready = true;
  const all = () => [...box.querySelectorAll(':scope > button:not(.more-chip)')], put = () => { const s = Math.min(1, Math.abs(g.r - g.l - (g.tr - g.tl)) / 40); g.el.style.width = `${Math.max(12, g.r - g.l)}px`; g.el.style.transform = `translate3d(${g.l}px, 0, 0) scale(1, ${1.07 - s * 0.14})`; };
  let from = null, x0 = 0, px = 0, id = 0, near = null, raf = 0;
  const follow = () => {
    raf = 0; if (!g.held) return;
    const r = box.getBoundingClientRect(), edge = px - r.left < 36 ? -7 : r.right - px < 36 ? 7 : 0; if (edge) box.scrollLeft += edge;
    const bs = all(), c = Math.max(0, Math.min(box.scrollWidth, px - r.left + box.scrollLeft)), m = (b) => b.offsetLeft + b.offsetWidth / 2;
    let i = 0; bs.forEach((b, j) => { if (Math.abs(m(b) - c) < Math.abs(m(bs[i]) - c)) i = j; });
    const o = bs[c > m(bs[i]) ? i + 1 : i - 1], k = o ? Math.min(1, Math.abs(c - m(bs[i])) / Math.abs(m(o) - m(bs[i]))) : 0, w = bs[i].offsetWidth + (o ? (o.offsetWidth - bs[i].offsetWidth) * k : 0), mid = Math.max(m(bs[0]), Math.min(m(bs[bs.length - 1]), c));
    g.tl = mid - w / 2; g.tr = mid + w / 2; const ahead = g.tl > g.l; g.l += (g.tl - g.l) * (ahead ? 0.28 : 0.5); g.r += (g.tr - g.r) * (ahead ? 0.5 : 0.28); put();
    if (bs[i] !== near) { near = bs[i]; bs.forEach((b) => b.classList.toggle('on', b === near)); buzz(6); }
    raf = requestAnimationFrame(follow);
  };
  box.addEventListener('pointerdown', (e) => { const b = e.target.closest('.on'); if (!b || b.parentElement !== box || e.button) return; from = near = b; x0 = px = e.clientX; id = e.pointerId; });
  box.addEventListener('pointermove', (e) => {
    if (!from || e.pointerId !== id) return; px = e.clientX;
    if (!g.held) { if (Math.abs(px - x0) < 6) return; g.held = true; g.skip = true; cancelAnimationFrame(g.raf); g.raf = 0; g.vl = g.vr = 0; box.setPointerCapture(id); box.classList.add('sliding'); }
    if (!raf) raf = requestAnimationFrame(follow);
  });
  const end = (e) => {
    if (!from || e.pointerId !== id) return; const was = from; from = null; if (!g.held) return;
    g.held = false; cancelAnimationFrame(raf); raf = 0; box.classList.remove('sliding'); setTimeout(() => { g.skip = false; });
    if (e.type === 'pointercancel') { all().forEach((b) => b.classList.toggle('on', b === was)); near = was; }
    if (near !== was && near.isConnected) near.click(); glide(box);
  };
  box.addEventListener('pointerup', end); box.addEventListener('pointercancel', end);
  box.addEventListener('click', (e) => { if (g.skip && e.isTrusted) { e.stopPropagation(); e.preventDefault(); } }, true);
}

// Redraws a list so rows that stay glide to their new place, rows that leave drift off, and new ones flow in.
export function flowList(box, redraw, dir) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { redraw(); return; }
  const top = box.getBoundingClientRect().top, was = new Map();
  for (const el of box.children) if (el.dataset.key) was.set(el.dataset.key, { el, y: el.getBoundingClientRect().top - top });
  redraw();
  const ease = 'cubic-bezier(.2, 1.25, .4, 1)', stay = new Set();
  [...box.children].slice(0, 16).forEach((el, i) => {
    const old = was.get(el.dataset.key);
    if (old) { stay.add(el.dataset.key); const dy = old.y - (el.getBoundingClientRect().top - top); if (Math.abs(dy) > 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 480, easing: ease }); }
    else el.animate([{ opacity: 0, transform: `translateX(${dir * 46}px) scale(.96)` }, { opacity: 1, transform: 'none' }], { duration: 440, delay: i * 30, easing: ease, fill: 'backwards' });
  });
  const ghosts = h('div.ghosts', { 'aria-hidden': 'true', inert: true });
  for (const [k, { el, y }] of was) {
    if (stay.has(k) || y > box.clientHeight || y < -80) continue;
    const g = el.cloneNode(true); g.style.position = 'absolute'; g.style.top = `${y}px`; ghosts.append(g);
    g.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-dir * 60}px) scale(.94)` }], { duration: 230, easing: 'ease-in', fill: 'forwards' });
  }
  if (ghosts.firstChild) { box.parentElement.append(ghosts); setTimeout(() => ghosts.remove(), 240); }
}
