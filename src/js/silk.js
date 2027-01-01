// The flowing silk light behind the whole app. Drawn once per look on a small canvas, then reused.
import { $, h } from './util.js';

// Everything needed to paint a look. It runs in a worker of its own, so nothing on screen ever waits for it.
function painter() {
const apart = typeof document === 'undefined', sheet = () => (apart ? new OffscreenCanvas(1, 1) : document.createElement('canvas'));
const out = (c) => (apart ? c.convertToBlob({ type: 'image/jpeg', quality: 0.92 }) : new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.92)));
const TINT = { persimmon: [255, 146, 84], cobalt: [92, 142, 255], forest: [78, 206, 148], plum: [236, 112, 190], graphite: [186, 202, 220] };
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// Each sheet of silk is one edge: where it sits, how it bends, and how brightly it catches the light.
const SHEETS = [
  { y: 0.06, a: 0.12, f: 3.6, p: 0.2, sl: 0.30, g: 0.45 }, { y: 0.27, a: 0.16, f: 3.3, p: 2.3, sl: -0.34, g: 0.95 },
  { y: 0.52, a: 0.09, f: 4.3, p: 4.9, sl: 0.24, g: 0.5 }, { y: 0.70, a: 0.17, f: 3.0, p: 1.2, sl: -0.40, g: 1 }, { y: 0.98, a: 0.10, f: 3.9, p: 3.4, sl: 0.22, g: 0.55 },
];
// The eclipse look: a black sky, a ring of light and long, faint rays.
async function paintEclipse(accent) {
  const W = 450, H = 800, c = sheet(), t = TINT[accent] || TINT.persimmon, warm = mix([255, 238, 214], t, 0.35); c.width = W; c.height = H;
  const g = c.getContext('2d'), img = g.createImageData(W, H), px = img.data, cx = W * 0.5, cy = H * 0.4, R = 118;
  for (let y = 0, i = 0; y < H; y++) { const w = breathe(); if (w) await w; for (let x = 0; x < W; x++, i += 4) {
    const dx = x - cx, dy = y - cy, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx), gap = d - R;
    const ray = 0.62 + 0.2 * Math.sin(a * 3 + 1.1) + 0.12 * Math.sin(a * 7 + 2.4) + 0.06 * Math.sin(a * 17 + 0.6);
    let l = gap > 0 ? 0.78 * Math.exp(-gap / 7) + 0.36 * ray * Math.exp(-gap / 48) + 0.1 * Math.exp(-gap / 150) : 0.85 * Math.exp(gap / 2.2);
    const s = Math.hypot(x - (cx + R * 0.72), y - (cy - R * 0.7)); l += 0.75 * Math.exp(-s / 9) + 0.16 * Math.exp(-s / 34); // the last bead of sunlight
    if (gap > 60 && Math.random() < 0.0007) l += 0.25 + Math.random() * 0.4;
    l = Math.min(1, l) * 0.8; const n = (Math.random() - 0.5) * 2.5, hot = Math.min(1, l * 1.25);
    for (let j = 0; j < 3; j++) px[i + j] = [3, 3, 5][j] + (warm[j] + (255 - warm[j]) * hot * hot) * l + n;
    px[i + 3] = 255;
  } }
  g.putImageData(img, 0, 0); return out(c);
}
// Painting is done in slices of a few milliseconds so nothing on screen ever waits for it.
let sliceT = 0;
const breathe = () => (apart || performance.now() - sliceT < 6 ? null : new Promise((ok) => setTimeout(() => { sliceT = performance.now(); ok(); })));
async function paint(theme, accent) {
  if (theme === 'eclipse') return paintEclipse(accent);
  const W = 450, H = 800, AA = 0.005, dark = theme === 'dark', t = TINT[accent] || TINT.persimmon;
  const low = dark ? mix([7, 8, 10], t, 0.015) : mix([176, 172, 173], t, 0.16), high = dark ? mix([33, 34, 39], t, 0.13) : mix([250, 247, 245], t, 0.03);
  const glow = dark ? mix([255, 236, 220], t, 0.55) : mix([255, 252, 248], t, 0.17);
  const c = sheet(); c.width = W; c.height = H;
  const g = c.getContext('2d'), img = g.createImageData(W, H), px = img.data;
  const edges = SHEETS.map((s) => { const e = new Float32Array(W * 2); for (let x = 0; x < W; x++) { const u = x / W, k = s.a * Math.cos(u * s.f + s.p) * s.f + s.sl; e[x * 2] = s.y + s.a * Math.sin(u * s.f + s.p) + s.sl * (u - 0.5); e[x * 2 + 1] = 1 / Math.hypot(1, k * 0.56); } return e; });
  for (let y = 0, i = 0; y < H; y++) {
    const vy = y / H, w = breathe(); if (w) await w;
    for (let x = 0; x < W; x++, i += 4) {
      let s = 0.5 + 0.35 * Math.sin(vy * 3 + x / W * 2), l = 0;
      for (let k = 0; k < SHEETS.length; k++) {
        const e = edges[k], d = (vy - e[x * 2]) * e[x * 2 + 1], sh = SHEETS[k], on = Math.max(0, Math.min(1, d / AA + 0.5));
        // Behind the edge: a soft shadow. On the sheet: bright at the fold, rolling off into shade.
        const back = s * (1 - 0.34 * Math.exp(Math.min(0, d) * 15)), q = Math.max(0, d), fall = Math.exp(-q * 4.6);
        const face = s * (1 - 0.8 * fall) + 0.8 * fall * (0.95 - 0.5 * (1 - Math.exp(-q * 7))) + 0.035 * Math.sin(q * 46 + x * 0.014) * Math.exp(-q * 5);
        s = back + (face - back) * on;
        l = l * (1 - on * Math.exp(-q * 14)) + sh.g * (0.62 * Math.exp(-(d * d) / 0.00007) + on * 0.34 * Math.exp(-q * 13) + (1 - on) * 0.1 * Math.exp(Math.min(0, d) * 40));
      }
      s = Math.max(0, Math.min(1, s)); l = Math.min(1, l * (dark ? 0.74 : 0.9));
      const n = (Math.random() - 0.5) * 3; // hides banding
      for (let j = 0; j < 3; j++) { const b = low[j] + (high[j] - low[j]) * s; px[i + j] = b + (glow[j] - b) * l + n; }
      px[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return out(c);
}
if (apart) self.onmessage = async (e) => { try { self.postMessage({ k: e.data.join(), b: await paint(...e.data) }); } catch { self.postMessage({ k: e.data.join() }); } };
return paint;
}
let helper, here; const asked = new Map();
const local = (t, a) => (here ||= painter())(t, a);
function paintLook(theme, accent) {
  if (helper === undefined) {
    try {
      if (typeof OffscreenCanvas === 'undefined') throw 0;
      helper = new Worker(URL.createObjectURL(new Blob([`(${painter})()`], { type: 'text/javascript' })));
      helper.onmessage = ({ data }) => { asked.get(data.k)?.(data.b); asked.delete(data.k); };
      helper.onerror = () => { helper = null; for (const f of asked.values()) f(); asked.clear(); };
    } catch { helper = null; }
  }
  if (!helper) return local(theme, accent);
  return new Promise((ok) => { asked.set(`${theme},${accent}`, ok); helper.postMessage([theme, accent]); }).then((b) => b || local(theme, accent));
}
// Ready to show: painted, and already opened by the phone so the change itself is instant.
const ready = new Map(), look = async (theme, accent) => {
  const url = URL.createObjectURL(await paintLook(theme, accent)), im = new Image(); im.src = url; await im.decode?.().catch(() => {}); ready.set(`${theme}-${accent}`, { css: `url(${url})`, im });
};
const made = new Map();
let wanted = '';
export function setSilk(theme, accent) {
  const key = `${theme}-${accent}`;
  if (wanted === key) return;
  wanted = key;
  const show = () => {
    // The picture changes inside the same layer. A second layer fading in would make the phone repaint everything above it.
    const url = ready.get(key).css, box = $('#silk'); if (!box.firstChild) box.append(h('div')); box.firstChild.style.backgroundImage = url;
    document.documentElement.style.setProperty('--silk', url);
  };
  if (ready.has(key)) { show(); return; }
  if (!made.has(key)) made.set(key, look(theme, accent));
  made.get(key).then(() => { if (wanted === key) show(); });
}
// The light shifts a little as you move between tabs.
export const shiftSilk = (n) => { const b = $('#silk'); if (b) b.style.transform = `translate3d(${-n * 2.2}%, 0, 0)`; };
// Paint the other looks ahead of time, one per idle moment, so switching never stutters.
export async function warmSilk(accent) { for (const t of ['light', 'eclipse', 'dark']) { const k = `${t}-${accent}`; if (!made.has(k)) made.set(k, look(t, accent)); await made.get(k); } }
