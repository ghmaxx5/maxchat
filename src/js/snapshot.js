// A picture of the ringing screen for Android to show the instant the call notification opens,
// while the page behind it wakes up. Same places, same font, so the change-over can't be seen.
const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
const cover = (g, im, w, h, grow = 0) => { const W = w + grow * 2, H = h + grow * 2, k = Math.max(W / im.width, H / im.height); g.drawImage(im, (w - im.width * k) / 2, (h - im.height * k) / 2, im.width * k, im.height * k); };
function shape(g, r, cs, z = 1) { const v = ['TopLeft', 'TopRight', 'BottomRight', 'BottomLeft'].map((c) => Math.min(parseFloat(cs[`border${c}Radius`]) * (cs[`border${c}Radius`].includes('%') ? r.width / 100 : z), r.width / 2, r.height / 2)); const [a, b, c, d] = v, x = r.left, y = r.top, X = r.right, Y = r.bottom; g.beginPath(); g.moveTo(x + a, y); g.arcTo(X, y, X, Y, b); g.arcTo(X, Y, x, Y, c); g.arcTo(x, Y, x, y, d); g.arcTo(x, y, X, y, a); g.closePath(); }
function words(g, el, text = el.textContent) { const cs = getComputedStyle(el), r = el.getBoundingClientRect(); g.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; if ('letterSpacing' in g) g.letterSpacing = cs.letterSpacing === 'normal' ? '0px' : cs.letterSpacing; g.fillStyle = cs.color; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, r.left + r.width / 2, r.top + r.height / 2 + 1); }

export async function snapshot(el) {
  const w = el.clientWidth, h = el.clientHeight, k = Math.min(2, devicePixelRatio), cv = document.createElement('canvas'); cv.width = w * k; cv.height = h * k;
  const g = cv.getContext('2d'); g.scale(k, k); g.fillStyle = '#150d10'; g.fillRect(0, 0, w, h);
  // The colours come from the page itself, so every theme and accent matches.
  const look = getComputedStyle(el), bg = look.backgroundImage, silk = /url\(["']?(.*?)["']?\)/.exec(bg)?.[1], pic = el.querySelector('.info .avatar img')?.src;
  const tints = bg.replace(/url\([^)]*\)/, '').match(/rgba?\([^)]*\)/g) || [], o = tints[2] || 'rgb(207, 69, 14)', reach = (parseFloat(/([\d.]+)%\)\s*,?\s*$/.exec(bg.replace(/,?\s*url\(.*$/, ''))?.[1]) || 66) / 100;
  const [s, p] = await Promise.all([silk && load(silk), pic && load(pic)]);
  if (s) cover(g, s, w, h);
  const glow = g.createRadialGradient(w / 2, h * .36, 0, w / 2, h * .36, Math.hypot(w / 2, h * .64) * reach);
  glow.addColorStop(0, o); glow.addColorStop(1, o.replace(/rgba?\(([^,]+,[^,]+,[^,)]+).*/, 'rgba($1, 0)')); if (look.backgroundBlendMode.includes('multiply')) g.globalCompositeOperation = 'multiply'; g.fillStyle = glow; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
  const dim = g.createLinearGradient(0, 0, 0, h); dim.addColorStop(0, tints[0] || 'rgba(16,10,12,.1)'); dim.addColorStop(1, tints[1] || 'rgba(16,10,12,.6)'); g.fillStyle = dim; g.fillRect(0, 0, w, h);
  if (p) { g.save(); g.filter = 'blur(40px) brightness(.55) saturate(1.3)'; cover(g, p, w, h, 60); g.restore(); }
  const av = el.querySelector('.info .avatar'), r = av.getBoundingClientRect(), cs = getComputedStyle(av);
  g.fillStyle = 'rgba(255,255,255,.1)'; for (const z of [1.22, 1.5]) { const d = r.width * (z - 1) / 2; shape(g, { left: r.left - d, top: r.top - d, right: r.right + d, bottom: r.bottom + d, width: r.width * z, height: r.height * z }, cs, z); g.fill(); }
  g.save(); shape(g, r, cs); g.fillStyle = cs.backgroundColor; g.fill(); if (p) { g.clip(); g.drawImage(p, r.left, r.top, r.width, r.height); } g.restore();
  if (!p) words(g, av);
  words(g, el.querySelector('h1')); words(g, el.querySelector('.cstate'));
  for (const b of el.querySelectorAll('.quickno')) { shape(g, b.getBoundingClientRect(), getComputedStyle(b)); g.fillStyle = 'rgba(255,255,255,.17)'; g.fill(); words(g, b); }
  for (const b of el.querySelectorAll('.ctl button')) {
    const i = b.querySelector('i'), q = i.getBoundingClientRect(), f = g.createLinearGradient(0, q.top, 0, q.bottom), end = b.classList.contains('end');
    f.addColorStop(0, end ? '#ff6b60' : '#3ccb84'); f.addColorStop(1, end ? '#c92a22' : '#178a50'); shape(g, q, getComputedStyle(i)); g.fillStyle = f; g.fill();
    const sv = i.querySelector('svg'), z = sv?.getBoundingClientRect();
    if (sv) { const c = sv.cloneNode(true); c.setAttribute('xmlns', 'http://www.w3.org/2000/svg'); c.setAttribute('width', z.width * 2); c.setAttribute('height', z.height * 2); c.setAttribute('stroke', '#fff'); c.setAttribute('fill', 'none'); const im = await load(`data:image/svg+xml,${encodeURIComponent(c.outerHTML)}`); if (im) g.drawImage(im, z.left, z.top, z.width, z.height); }
    words(g, b.lastElementChild);
  }
  return cv.toDataURL('image/jpeg', .85);
}
