// What you see while something is on its way: the preview screen, the bubble with its progress ring, and the lift into the chat.
import { h, $, icon, iconBtn, fill, toast, rich, clock, bytes, dur } from './util.js';
import { pushNav, back } from './nav.js';
import { pickFiles, prepImage, prepVideo } from './media.js';
import { drawable } from './extras.js';
import { sizeOf, voicePlayer, extOf } from './message.js';
import { MAX_FILE } from './data.js';

const calm = matchMedia('(prefers-reduced-motion: reduce)');
// Media that has just finished sending, so the real message can take over from the sending bubble without a flicker.
export const landed = new Map();
export function land(id, u) { landed.set(id, u.cover || true); setTimeout(() => landed.delete(id), 8000); }

export function ring() {
  const s = h('span.pring.idle'); s.innerHTML = '<svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="19"/><circle class="go" cx="22" cy="22" r="19" pathLength="100"/><path pathLength="100" d="M14.5 22.8l5 5 10-11"/></svg>'; return s;
}
export function progress(u, p) { u.p = p; u.ring.classList.toggle('idle', !p); u.ring.classList.toggle('full', p >= 1); u.ring.style.setProperty('--p', Math.round(p * 100)); u.ring.setAttribute('aria-label', `Sending, ${Math.round(p * 100)}%`); }

export function sendingBubble(cid, u) {
  const r = u.ring = ring(), md = u.meta, b = h('div.bub'); r.setAttribute('role', 'img');
  if (u.once) b.append(h('div.card', h('span.disc.round', icon('eye-off'), r), h('span.grow', h('b', 'View-once photo'), h('small', 'Sending…'))));
  else if (u.type === 'image' || u.type === 'video') { const [w, ht] = sizeOf(md); b.append(h('div.pic.going', { style: `width:${w}px;height:${ht}px` }, u.cover, h('span.veil'), r)); }
  else if (u.type === 'voice') { const p = voicePlayer(cid, { b: { media: md } }); fill(p.querySelector('.vplay'), r); p.classList.add('going'); b.append(p); }
  else b.append(h('div.card', h('span.disc.round.ext', extOf(md.name), r), h('span.grow', h('b.ellip', md.name), h('small', bytes(u.size)))));
  if (u.t) b.append(h('div.txt', rich(u.t)));
  b.append(h('div.meta', clock(Date.now()), h('span.ic', { role: 'img', 'aria-label': 'Sending' }, icon('clock', 15))));
  u.again = h('button.again', { type: 'button', hidden: true, onclick: () => u.retry() }, icon('rotate-cw', 16), 'Not sent. Tap to try again');
  return h('div.m.out.sending', b, u.again);
}
// The photo lifts off the preview and lands in its bubble.
export function lift(u, a) {
  const pic = u.el.querySelector('.pic'), bub = u.el.querySelector('.bub'), z = pic?.getBoundingClientRect();
  if (!a?.width || !z?.width || calm.matches || !u.el.isConnected) return;
  u.el.classList.remove('pop');
  const copy = h('canvas', { width: u.cover.width, height: u.cover.height }); copy.getContext('2d').drawImage(u.cover, 0, 0);
  const fly = h('div.flyer', { style: `left:${z.left}px;top:${z.top}px;width:${z.width}px;height:${z.height}px` }, copy); document.body.append(fly);
  const k = Math.max(a.width / z.width, a.height / z.height), dx = a.left + a.width / 2 - z.left - z.width / 2, dy = a.top + a.height / 2 - z.top - z.height / 2;
  bub.animate([{ opacity: 0 }, { opacity: 0, offset: 0.55 }, { opacity: 1 }], { duration: 480, easing: 'ease-out' });
  fly.animate([{ transform: `translate(${dx}px, ${dy}px) scale(${k})` }, { transform: `translate(${dx * 0.3 + 14}px, ${dy * 0.42 - 16}px) scale(${1 + (k - 1) * 0.36})`, offset: 0.42 }, { transform: 'translate(0, 3px) scale(.985)', offset: 0.84 }, { transform: 'none' }], { duration: 540, easing: 'cubic-bezier(.3, .6, .3, 1)' }).onfinish = () => fly.remove();
}

const small = (cv) => { const k = Math.min(1, 640 / Math.max(cv.width, cv.height)), c = h('canvas', { width: Math.max(1, Math.round(cv.width * k)), height: Math.max(1, Math.round(cv.height * k)) }); c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height); return c; };
// Full-screen preview before sending: draw, caption each one, view once, add more.
export async function shots(files, to, send) {
  const items = []; let at = -1, drawing = false, busy = Promise.resolve(), open = true;
  const stage = h('div.stage'), strip = h('div.strip'), pens = h('div.penbox'), glow = h('div.sglow'), cap = h('input', { placeholder: 'Add a caption', 'aria-label': 'Caption', maxLength: 1000, enterKeyHint: 'send', onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); go(); } } });
  const pen = iconBtn('brush', 'Draw', () => { drawing = !drawing; sync(); }), once = h('button.once', { type: 'button', 'aria-pressed': 'false', 'aria-label': 'View once', title: 'View once', onclick: () => { const on = once.classList.toggle('on'); once.setAttribute('aria-pressed', String(on)); cap.disabled = on; cap.placeholder = on ? 'Disappears after they open it' : 'Add a caption'; if (on) items.forEach((x) => { x.t = ''; }); cap.value = ''; } }, '1');
  const wrap = h('div.screen.shot', glow, h('div.top', iconBtn('x', 'Close', () => back()), h('span.grow.ellip', `To ${to}`), pen), stage, pens,
    h('div.sfoot', strip, h('div.sbar', iconBtn('plus', 'Add more', async () => { const f = await pickFiles('image/*,video/*'); if (f.length) load(f); }, 'plus'), cap, once, h('button.sendb.icon-btn', { type: 'button', 'aria-label': 'Send', title: 'Send', onclick: () => go() }, icon('send-horizontal')))));
  const sync = () => {
    const it = items[at], image = it?.type === 'image'; pen.hidden = !image; once.hidden = items.some((x) => x.type !== 'image');
    pen.classList.toggle('on', drawing && image); it?.el.classList.toggle('ink', drawing && image); fill(pens, drawing && image && it.pens);
    fill(strip, items.length > 1 && items.map((x, i) => h('button', { type: 'button', class: i === at ? 'on' : '', 'aria-label': `Photo ${i + 1} of ${items.length}`, onclick: () => show(i) }, x.mini)));
  };
  const show = (i) => {
    const dir = i > at ? 1 : -1, first = at < 0; if (items[at]) { items[at].t = cap.value; if (items[at].type === 'video') items[at].el.pause(); }
    at = i; const it = items[i]; cap.value = it.t; fill(stage, it.el); glow.style.backgroundImage = `url(${it.p.thumb})`; sync();
    if (!calm.matches) it.el.animate(first ? [{ transform: 'translateY(40px) scale(.86)', opacity: 0 }, { transform: 'none', opacity: 1 }] : [{ transform: `translateX(${dir * 70}px) scale(.94)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.22, 1.2, .36, 1)' });
  };
  const load = (list) => {
    busy = busy.then(async () => {
      for (const f of list.slice(0, Math.max(0, 10 - items.length))) {
        const type = /^video\//.test(f.type) ? 'video' : 'image';
        if (type === 'video' && f.size > MAX_FILE) { toast(`That video is ${bytes(f.size)}. The limit is 10 MB.`); continue; }
        try {
          const p = await (type === 'video' ? prepVideo : prepImage)(f), it = { type, p, f, t: '', el: type === 'video' ? h('video', { src: URL.createObjectURL(f), controls: true, playsInline: true }) : p.canvas, mini: small(p.canvas) };
          if (type === 'image') it.pens = drawable(p.canvas);
          items.push(it); if (!open) return; if (at < 0) { $('#layers').append(wrap); pushNav(() => { open = false; wrap.classList.add('bye'); setTimeout(() => wrap.remove(), 220); }); show(0); } else sync();
        } catch { toast(type === 'video' ? 'That video couldn’t be opened.' : 'That photo couldn’t be opened.'); }
      }
    });
    return busy;
  };
  let sent = false;
  const go = async () => {
    if (sent) return; sent = true; items[at].t = cap.value; await busy;
    const o = once.classList.contains('on'), minis = [...strip.children];
    const list = items.map((it, i) => ({ ...it, once: o, cover: small(it.p.canvas), rect: (i === at ? it.el : minis[i]).getBoundingClientRect() }));
    await back();
    list.forEach((it, i) => setTimeout(() => send(it), i * 80));
  };
  await load(files);
}
