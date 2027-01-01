// Full-screen photos and videos. They grow out of the bubble that was tapped and shrink back into it.
import { h, $, iconBtn, downloadBlob } from './util.js';
import { pushNav, back } from './nav.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
export function viewer(url, kind, caption, name, once, from) {
  const image = kind === 'image', dim = h('div.vdim');
  const el = image ? h('img', { src: url, alt: caption || 'Photo', draggable: false }) : h('video', { src: url, controls: true, autoplay: true, playsInline: true });
  const mid = h('div.mid', el), wrap = h('div.screen.viewer', dim,
    h('div.top', h('span.grow'), !once && iconBtn('download', 'Save', async () => downloadBlob(await (await fetch(url)).blob(), name || (image ? 'photo.jpg' : 'video.mp4'))), iconBtn('x', 'Close', () => back())),
    mid, h('div.cap', once ? 'This photo can be viewed once' : caption || ''));
  const source = () => { const e = from?.(), r = e?.getBoundingClientRect(); return r?.width && r.bottom > 40 && r.top < innerHeight - 40 ? [e, r] : null; };
  // The transform and crop that make the full-size picture sit exactly over the bubble's picture.
  const over = (r) => {
    const b = el.getBoundingClientRect(), s = Math.max(r.width / b.width, r.height / b.height), cx = Math.max(0, (b.width - r.width / s) / 2), cy = Math.max(0, (b.height - r.height / s) / 2);
    return { transform: `translate(${r.left + r.width / 2 - b.left - b.width / 2}px, ${r.top + r.height / 2 - b.top - b.height / 2}px) scale(${s})`, clipPath: `inset(${cy}px ${cx}px round ${16 / s}px)` };
  };
  const full = { transform: 'none', clipPath: 'inset(0px 0px round 0px)' };
  $('#layers').append(wrap);
  let gone = false, hid = null;
  (async () => {
    await Promise.race([image ? el.decode().catch(() => {}) : new Promise((ok) => { el.onloadedmetadata = ok; }), new Promise((ok) => setTimeout(ok, 500))]);
    const s = !gone && !calm.matches && source();
    wrap.classList.add('in');
    if (!s || !el.getBoundingClientRect().width) return;
    hid = s[0]; hid.style.opacity = 0;
    el.animate([over(s[1]), full], { duration: 420, easing: 'cubic-bezier(.22, 1.08, .36, 1)' });
  })();
  if (image) zoomable(mid, el, dim);
  pushNav(() => {
    gone = true; if (!image) el.pause();
    const at = getComputedStyle(el).transform; el.style.transition = 'none'; el.style.transform = '';
    const s = !calm.matches && source(), done = () => { if (hid) hid.style.opacity = ''; wrap.remove(); once?.(); };
    wrap.classList.remove('in'); wrap.classList.add('out');
    const a = s ? el.animate([{ ...full, transform: at }, over(s[1])], { duration: 300, easing: 'cubic-bezier(.3, .7, .2, 1)', fill: 'forwards' }) : el.animate([{ transform: at, opacity: 1 }, { transform: `${at === 'none' ? '' : at} scale(.9)`, opacity: 0 }], { duration: calm.matches ? 1 : 200, fill: 'forwards' });
    a.onfinish = done;
  });
}

// Pinch, double-tap or scroll to zoom, drag to look around, pull down to close.
function zoomable(mid, el, dim) {
  const pts = new Map(); let k = 1, x = 0, y = 0, was = null, moved = 0, tapAt = 0;
  const put = (smooth) => { el.style.transition = smooth ? 'transform .36s cubic-bezier(.22, 1.12, .36, 1)' : 'none'; el.style.transform = k === 1 && !x && !y ? '' : `translate(${x}px, ${y}px) scale(${k})`; };
  const hold = () => { const mx = Math.max(0, (el.offsetWidth * k - mid.clientWidth) / 2), my = Math.max(0, (el.offsetHeight * k - mid.clientHeight) / 2); x = Math.max(-mx, Math.min(mx, x)); y = Math.max(-my, Math.min(my, y)); };
  const zoom = (to, px, py) => { const r = mid.getBoundingClientRect(), ox = px - r.left - r.width / 2, oy = py - r.top - r.height / 2, n = Math.max(1, Math.min(5, to)); x = ox - (ox - x) * n / k; y = oy - (oy - y) * n / k; k = n; if (k === 1) x = y = 0; };
  const mean = () => { const p = [...pts.values()], a = p[0], b = p[1] || a; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.hypot(a.x - b.x, a.y - b.y) }; };
  mid.addEventListener('pointerdown', (e) => { mid.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); was = mean(); if (pts.size === 1) moved = 0; });
  mid.addEventListener('pointermove', (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); const n = mean(); moved += Math.abs(n.x - was.x) + Math.abs(n.y - was.y);
    if (pts.size > 1 && was.d) zoom(k * n.d / was.d, n.x, n.y);
    x += k > 1 ? n.x - was.x : 0; y += n.y - was.y; was = n;
    if (k > 1) { hold(); put(); } else { const d = Math.min(1, Math.abs(y) / 420); el.style.transition = 'none'; el.style.transform = `translateY(${y}px) scale(${1 - d * 0.22})`; dim.style.opacity = 1 - d * 0.8; }
  });
  const end = (e) => {
    if (!pts.delete(e.pointerId)) return;
    if (pts.size) { was = mean(); return; }
    if (k === 1 && Math.abs(y) > 110) { back(); return; }
    dim.style.opacity = '';
    if (k === 1) y = 0;
    if (moved < 8 && e.type === 'pointerup') { const now = Date.now(); if (now - tapAt < 300) { zoom(k > 1 ? 1 : 2.6, e.clientX, e.clientY); hold(); tapAt = 0; } else tapAt = now; }
    put(true);
  };
  mid.addEventListener('pointerup', end); mid.addEventListener('pointercancel', end);
  mid.addEventListener('wheel', (e) => { e.preventDefault(); zoom(k * (e.deltaY < 0 ? 1.18 : 0.85), e.clientX, e.clientY); hold(); put(true); }, { passive: false });
}
