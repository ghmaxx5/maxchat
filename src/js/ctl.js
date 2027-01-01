// Call buttons. They stay in place between updates, so each one can animate from its old state to its new one.
import { h, buzz } from './util.js';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let n = 0;
// Icons drawn in parts. The slash wipes across, cutting a gap through the shape beneath it.
const svg = (inner, slash) => {
  const id = `cut${++n}`, line = 'x1="2.5" y1="2.5" x2="21.5" y2="21.5"';
  const t = h('template'); t.innerHTML = `<svg viewBox="0 0 24 24" width="25" height="25" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${slash ? `<mask id="${id}" maskUnits="userSpaceOnUse" x="-3" y="-3" width="30" height="30"><rect x="-3" y="-3" width="30" height="30" fill="#fff" stroke="none"/><line class="sl" ${line} stroke="#000" stroke-width="6"/></mask><g mask="url(#${id})">${inner}</g><line class="sl" ${line}/>` : inner}</svg>`;
  return t.content.firstChild;
};
const ART = {
  mic: () => svg('<g class="p-mic"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><path d="M12 19v3"/></g>', true),
  cam: () => svg('<g class="p-cam"><rect x="2" y="6" width="14" height="12" rx="2"/><path class="p-lens" d="m16 13 5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5"/></g>', true),
  flip: () => svg('<g class="p-spin"><path d="M20 11a8 8 0 0 0-14.3-4L4 9"/><path d="M4 4v5h5"/><path d="M4 13a8 8 0 0 0 14.3 4L20 15"/><path d="M20 20v-5h-5"/></g><circle class="p-dot" cx="12" cy="12" r="2.4"/>'),
  share: () => svg('<path d="M13 3H4a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2h-3"/><path d="M12 17v4M8 21h8"/><g class="p-up"><path d="m9 9 3-3 3 3"/><path d="M12 13V6"/></g><g class="p-x"><path d="m9.5 7.5 5 5M14.5 7.5l-5 5"/></g>'),
  speaker: () => svg('<path d="M11 5 6.500 8.500H3v7h3.500L11 19z"/><path class="p-w1" d="M15 9.200a4 4 0 0 1 0 5.600"/><path class="p-w2" d="M18 6.500a8 8 0 0 1 0 11"/>'),
  react: () => svg('<g class="p-face"><circle cx="12" cy="12" r="10"/><path class="p-smile" d="M8 14s1.5 2 4 2 4-2 4-2"/><path class="p-eye" d="M9 9v.6"/><path class="p-eye" d="M15 9v.6"/></g>'),
  end: () => svg('<g class="p-phone"><path d="M2.6 14.9c-.9-1-.8-2.6.3-3.6C5.4 9.2 8.6 8 12 8s6.6 1.2 9.1 3.300c1.1 1 1.2 2.6.3 3.600l-1 1.100a1.8 1.8 0 0 1-2.2.3l-2.4-1.300a1.8 1.8 0 0 1-.9-1.900l.2-1a11 11 0 0 0-6.2 0l.2 1a1.8 1.8 0 0 1-.9 1.900l-2.4 1.300a1.8 1.8 0 0 1-2.2-.3z"/></g>'),
};
// Each spec: { k: art, label, text, on: pressed or switched off, cls, fn }
export function drawControls(box, specs) {
  specs = specs.flat().filter(Boolean);
  const old = new Map([...box.children].filter((b) => b.dataset.k && !b.classList.contains('gone')).map((b) => [b.dataset.k, b])), first = !old.size;
  [...box.children].forEach((b) => { if (!b.dataset.k) b.remove(); });
  let i = 0, at = null;
  for (const s of specs) {
    let b = old.get(s.k); old.delete(s.k);
    if (!b) {
      b = h('button', { type: 'button', 'data-k': s.k }, h('i', ART[s.k]()), h('span'));
      b.onclick = () => { b.classList.remove('hit'); void b.offsetWidth; b.classList.add('hit'); ripple(b.firstChild); buzz(8); b.run(); };
      b.style.setProperty('--n', i); b.classList.add(first ? 'enter' : 'grow-in'); setTimeout(() => b.classList.remove('enter', 'grow-in'), 900);
      if (at) at.after(b); else box.prepend(b);
    }
    b.run = s.fn; const was = b.classList.contains('off');
    b.classList.toggle('off', !!s.on); b.classList.toggle('end', s.k === 'end');
    if (was !== !!s.on && !first) { b.classList.remove('turn'); void b.offsetWidth; b.classList.add('turn'); }
    b.title = s.label; b.setAttribute('aria-label', s.label); if (b.lastChild.textContent !== s.text) b.lastChild.textContent = s.text;
    at = b; i++;
  }
  old.forEach((b) => { b.classList.add('gone'); b.disabled = true; setTimeout(() => b.remove(), 260); });
  box.dataset.n = i;
}
function ripple(el) { if (still()) return; const r = h('em'); el.append(r); r.animate([{ transform: 'scale(.3)', opacity: 0.55 }, { transform: 'scale(1.75)', opacity: 0 }], { duration: 520, easing: 'cubic-bezier(.2,.7,.3,1)' }).onfinish = () => r.remove(); }

// Turns a picture over like a card while the camera behind it changes.
export async function turnOver(el, change) {
  if (!el || still()) return change();
  const base = 'perspective(700px)', out = el.animate([{ transform: `${base} rotateY(0) scale(1)` }, { transform: `${base} rotateY(90deg) scale(.92)` }], { duration: 210, easing: 'ease-in', fill: 'forwards' });
  try { return await Promise.all([change(), out.finished]); }
  finally { el.animate([{ transform: `${base} rotateY(-90deg) scale(.92)` }, { transform: `${base} rotateY(9deg) scale(1.02)`, offset: 0.65 }, { transform: `${base} rotateY(0) scale(1)` }], { duration: 430, easing: 'cubic-bezier(.2,.8,.3,1)' }); out.cancel(); }
}
// Runs a layout change and lets everything glide from where it was to where it is now.
export function glideFrom(box, sel, change) {
  const a = new Map([...box.querySelectorAll(sel)].map((e) => [e, e.getBoundingClientRect()])); change();
  if (still()) return;
  a.forEach((o, e) => {
    if (!e.isConnected) return; const n = e.getBoundingClientRect(); if (!n.width || !o.width) return;
    const x = o.left + o.width / 2 - n.left - n.width / 2, y = o.top + o.height / 2 - n.top - n.height / 2, sx = o.width / n.width, sy = o.height / n.height;
    if (Math.abs(x) + Math.abs(y) < 1 && Math.abs(sx - 1) + Math.abs(sy - 1) < 0.01) return;
    e.animate([{ transform: `translate(${x}px, ${y}px) scale(${sx}, ${sy})` }, { transform: 'none' }], { duration: 480, easing: 'cubic-bezier(.22, 1.15, .36, 1)' });
  });
}
