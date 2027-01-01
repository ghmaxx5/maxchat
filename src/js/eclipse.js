// The light and dark button: a glass lens carries one symbol that changes as it slides. The sun draws in its rays,
// the moon crosses it, a ring of light flares at the middle, and the shadow slips off to leave a crescent.
import { h, buzz, beat } from './util.js';

const STOPS = { light: 0, eclipse: 0.5, dark: 1 }, NAMES = ['light', 'eclipse', 'dark'], SAY = { light: 'Light', eclipse: 'Eclipse', dark: 'Dark' };
const clamp = (x) => Math.max(0, Math.min(1, x)), ease = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };
const RAYS = Array.from({ length: 8 }, (_, i) => { const a = i * Math.PI / 4; return `M${(12 + 7.4 * Math.cos(a)).toFixed(2)} ${(12 + 7.4 * Math.sin(a)).toFixed(2)}L${(12 + 9.8 * Math.cos(a)).toFixed(2)} ${(12 + 9.8 * Math.sin(a)).toFixed(2)}`; }).join('');
const svg = (cls, inner) => { const t = h('template'); t.innerHTML = `<svg class="${cls}" viewBox="0 0 24 24" fill="none" aria-hidden="true">${inner}</svg>`; return t.content.firstChild; };
let n = 0;

export function eclipseSwitch(current, choose) {
  const id = `ecl${++n}`;
  const sym = svg('sym', `<defs><mask id="${id}m" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24"><rect width="24" height="24" fill="#fff"/><circle class="bite" fill="#000"/></mask><clipPath id="${id}c"><circle class="clip" cx="12" cy="12"/></clipPath><radialGradient id="${id}g" cx=".36" cy=".3" r=".8"><stop offset="0" stop-color="#fff0b8"/><stop offset=".5" stop-color="#ffc24a"/><stop offset="1" stop-color="#f58a1c"/></radialGradient><radialGradient id="${id}f"><stop offset="0" stop-color="#fff3da"/><stop offset=".35" stop-color="#ffd9a0" stop-opacity=".6"/><stop offset="1" stop-color="#ffb347" stop-opacity="0"/></radialGradient></defs>
    <path class="rays" d="${RAYS}"/><circle class="ink" cx="12" cy="12"/><circle class="gold" cx="12" cy="12" fill="url(#${id}g)"/><g clip-path="url(#${id}c)"><circle class="shadow" fill="#060407"/></g><circle class="moon" cx="12" cy="12" mask="url(#${id}m)"/><g class="glow"><circle class="halo h2" cx="12" cy="12"/><circle class="halo h1" cx="12" cy="12"/><circle class="ring" cx="12" cy="12"/></g><circle class="flare" fill="url(#${id}f)"/><circle class="bead"/>`);
  const q = (c) => sym.querySelector(`.${c}`), P = Object.fromEntries(['rays', 'ink', 'gold', 'shadow', 'moon', 'ring', 'bead', 'bite', 'clip', 'glow', 'flare', 'h1', 'h2'].map((c) => [c, q(c)]));
  const halo = h('i.corona'), lens = h('span.lens', halo, sym), sun = svg('hint gsun', `<circle cx="12" cy="12" r="4.2"/><path d="${RAYS}"/>`), moon = svg('hint gmoon', '<path d="M20.5 14.200A8.6 8.6 0 1 1 9.8 3.500a6.7 6.7 0 0 0 10.7 10.700z"/>');
  const el = h('button.sky', { type: 'button', role: 'slider', 'aria-label': 'Look', 'aria-valuemin': 0, 'aria-valuemax': 2 }, sun, moon, lens);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let p = STOPS[current()], v = 0, to = p, raf = 0, drag = null, moved = false, now = current(), near = now, rest = 0, veil = null;
  const at = (e, a) => { const had = e.had ||= {}; for (const k in a) { const t = typeof a[k] === 'number' ? a[k].toFixed(2) : a[k]; if (had[k] !== t) { had[k] = t; e.setAttribute(k, t); } } };

  function paint() {
    const x = clamp(p), a = ease(x / 0.5), b = ease((x - 0.5) / 0.5), cor = Math.exp(-(((x - 0.5) / 0.15) ** 2)), past = x > 0.5;
    const r = 4.4 + 1.5 * a + 2.5 * b, s = Math.min(1, Math.abs(v) * 14);
    lens.style.transform = `translate3d(${(p * 56).toFixed(2)}px, 0, 0) scale(${(1 + s * 0.2 + (drag ? 0.05 : 0)).toFixed(3)}, ${(1 - s * 0.12 + (drag ? 0.05 : 0)).toFixed(3)})`;
    halo.style.opacity = cor.toFixed(2);
    // Sun: the rays turn and fold into the core.
    const k = 1 - ease(x / 0.4); at(P.rays, { transform: `rotate(${(x * 220).toFixed(1)} 12 12) translate(12 12) scale(${(0.5 + 0.5 * k).toFixed(3)}) translate(-12 -12)`, opacity: k });
    at(P.ink, { r, opacity: past ? 0 : 1 - ease(x / 0.2) }); at(P.gold, { r, opacity: past ? 0 : ease(x / 0.16) });
    // The shadow comes in from the upper right, covers the disc, and leaves the same way as the crescent grows.
    const come = 1 - ease((x - 0.08) / 0.42); at(P.clip, { r: r + 0.05 }); at(P.shadow, { r: r + 0.2, cx: 12 + come * 13, cy: 12 - come * 7, opacity: 1 - ease((x - 0.52) / 0.2) });
    at(P.moon, { r, opacity: past ? 1 : 0 }); at(P.bite, { r: r + 0.15 - b * 0.7, cx: 12 + b * 4.3, cy: 12 - b * 3.5 });
    at(P.glow, { opacity: cor }); if (cor > 0.01) for (const c of [P.ring, P.h1, P.h2]) at(c, { r: r + 0.25, ...(c === P.ring && { 'stroke-width': 0.5 + cor * 0.55 }) });
    const ang = -Math.PI / 4 + (x - 0.5) * 2.6; if (cor > 0.01 || P.bead.had?.opacity !== '0.00') { const spot = { cx: 12 + (r + 0.25) * Math.cos(ang), cy: 12 + (r + 0.25) * Math.sin(ang), opacity: ease(cor * 1.4) }; at(P.bead, { ...spot, r: 0.3 + cor * 0.85 }); at(P.flare, { ...spot, r: 1.2 + cor * 2.6 }); }
    moon.style.opacity = (0.55 * (1 - ease(x / 0.34))).toFixed(3); sun.style.opacity = (0.7 * ease((x - 0.66) / 0.34)).toFixed(3);
    moon.style.transform = `scale(${1 - 0.4 * ease(x / 0.34)})`; sun.style.transform = `scale(${0.6 + 0.4 * ease((x - 0.66) / 0.34)}) rotate(${-90 * (1 - x)}deg)`;
    if (veil) veil.style.opacity = (cor * 0.42).toFixed(3);
  }
  const label = () => { el.setAttribute('aria-valuenow', NAMES.indexOf(now)); el.setAttribute('aria-valuetext', SAY[now]); el.title = SAY[now]; };
  const feel = (name) => { if (name !== near) { near = name; buzz(name === 'eclipse' ? [6, 40, 12] : 8); } };
  // Changing the look redraws the whole app, so it never happens under a moving finger: only when the finger
  // rests on a stop, or when the lens lands after letting go.
  const settle = (name) => { clearTimeout(rest); feel(name); if (name === now) return; now = name; choose(name); label(); };
  const zone = () => { const gap = 0.05, c = STOPS[near]; return p < 0.25 - (c > 0 ? gap : -gap) ? 'light' : p > 0.75 + (c < 1 ? gap : -gap) ? 'dark' : Math.abs(p - 0.5) < 0.2 ? 'eclipse' : near; };
  const dim = (on) => { if (on && !veil && !calm.matches) { const r = el.getBoundingClientRect(); veil = h('div.dusk', { style: `background:radial-gradient(circle at ${r.left + r.width / 2}px ${r.top + 23}px, rgba(255,190,120,.28), #000 200px)` }); document.body.append(veil); } else if (!on && veil) { const x = veil; veil = null; x.style.transition = 'opacity .45s'; x.style.opacity = 0; setTimeout(() => x.remove(), 480); } };
  const pace = beat();
  function tick(t) {
    for (let n = pace.steps(t); n > 0; n--) { if (drag) { const d = (to - p) * 0.62; v = v * 0.6 + d * 0.28; p += d; } else { v = (v + (to - p) * 0.036) * 0.82; p += v; } }
    if (drag) feel(zone()); const still = Math.abs(v) < 0.002 && Math.abs(to - p) < 0.003;
    if (still) { p = to; v = 0; raf = 0; pace.rest(); paint(); if (!drag) { settle(NAMES.find((k) => STOPS[k] === to)); dim(false); } return; }
    paint(); if (!drag && Math.abs(to - p) < 0.045 && Math.abs(v) < 0.02) settle(NAMES.find((k) => STOPS[k] === to));
    raf = requestAnimationFrame(tick);
  }
  const run = () => { if (!raf) raf = requestAnimationFrame(tick); };
  const go = (name) => { to = STOPS[name]; if (calm.matches) { p = to; v = 0; settle(name); paint(); return; } dim(true); run(); };
  const closest = (x) => NAMES.reduce((a, b) => (Math.abs(STOPS[b] - x) < Math.abs(STOPS[a] - x) ? b : a));
  el.onpointerdown = (e) => { if (e.button) return; drag = { x: e.clientX, at: e.clientX, p: STOPS[now], from: now }; moved = false; el.setPointerCapture(e.pointerId); run(); };
  el.onpointermove = (e) => {
    if (!drag) return; const d = e.clientX - drag.x; if (!moved && Math.abs(d) < 5) return; if (!moved) { moved = true; dim(true); }
    // Each stop draws the lens in gently: it slows as it arrives and speeds up between them.
    const raw = clamp(drag.p + d / 56); to = raw - 0.7 * Math.sin(4 * Math.PI * raw) / (4 * Math.PI); run();
    if (Math.abs(e.clientX - drag.at) > 2) { drag.at = e.clientX; clearTimeout(rest); rest = setTimeout(() => { if (drag) settle(zone()); }, 220); }
  };
  el.onpointerup = el.onpointercancel = (e) => { if (!drag) return; const d = drag; drag = null; clearTimeout(rest); if (moved) go(e.type === 'pointercancel' ? d.from : closest(to)); else run(); };
  el.onclick = () => { if (moved) { moved = false; return; } go(NAMES[(NAMES.indexOf(now) + 1) % 3]); };
  el.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!d) return; e.preventDefault(); go(NAMES[Math.max(0, Math.min(2, NAMES.indexOf(now) + d))]); };
  label(); paint();
  return el;
}
