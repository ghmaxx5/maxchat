// Extras: messages that go out later, animated stickers, celebration effects and drawing on photos.
import * as X from './data.js';
import { S } from './data.js';
import { h, icon, iconBtn, fill, toast, buzz, futureLabel, localInput } from './util.js';
import { back, sheet } from './nav.js';
import { kvGet, kvSet } from './kv.js';

// ---- send later: kept on this device, sent once the time comes ----
let queue = [];
const KEY = () => `later:${S.me}`;
export const laterFor = (cid) => queue.filter((x) => x.cid === cid);
const save = async () => { await kvSet(KEY(), queue); X.emit('later'); };
async function flush() {
  const work = async () => {
    queue = await kvGet(KEY()) || [];
    const due = queue.filter((x) => x.at <= Date.now() && S.chats[x.cid]);
    if (!due.length) return;
    queue = queue.filter((x) => !due.includes(x));
    await save(); // off the list first, so nothing can go out twice
    for (const x of due) {
      try { await X.send(x.cid, { t: x.t }); toast(`Sent your message to ${X.titleOf(S.chats[x.cid])}`); }
      catch (e) { toast(e.message); localStorage.setItem(`draft:${x.cid}`, x.t); }
    }
  };
  // Only one open window does the sending.
  if (navigator.locks) await navigator.locks.request('maxchat-later', { ifAvailable: true }, (l) => (l ? work() : null)); else await work();
}
export async function startLater() { queue = await kvGet(KEY()) || []; X.emit('later'); const go = () => flush().catch(() => {}); setInterval(go, 8000); addEventListener('online', go); go(); }
export function laterSheet(cid, text = '', done) {
  const t = h('textarea.field', { rows: 3, maxLength: 4000, placeholder: 'Your message', 'data-focus': true, 'aria-label': 'Message', value: text });
  const at = h('input.field', { type: 'datetime-local', value: localInput(Date.now() + 36e5), min: localInput(Date.now()), 'aria-label': 'Send at' });
  const set = async (when) => {
    if (!t.value.trim()) { toast('Write the message first.'); return; }
    if (!(when > Date.now())) { toast('Pick a time in the future.'); return; }
    queue.push({ id: crypto.randomUUID(), cid, t: t.value.trim(), at: when }); await save(); done?.(); await back(); toast(`Will send ${futureLabel(when)}`);
  };
  const tonight = new Date().setHours(20, 0, 0, 0), morning = new Date(Date.now() + 864e5).setHours(8, 0, 0, 0);
  sheet('Send later', [h('label.f', h('span', 'Message'), t), h('div.quicktimes', [['In 1 hour', () => Date.now() + 36e5], tonight > Date.now() && ['Tonight at 8', () => tonight], ['Tomorrow at 8', () => morning]].filter(Boolean).map(([l, f]) => h('button.btn.ghost.sm', { onclick: () => set(f()) }, l))),
    h('label.f', h('span', 'Or pick a time'), at), h('p.muted.small', 'It goes out at that time if MaxChat is open, or as soon as you next open it.'), h('div.row-end', h('button.btn', { onclick: () => set(+new Date(at.value)) }, icon('calendar-clock', 18), 'Schedule'))]);
}
export function laterList(cid) {
  const box = h('div'), draw = () => { const l = laterFor(cid).sort((a, b) => a.at - b.at); if (!l.length) { back(); return; }
    fill(box, l.map((x) => h('div.task', icon('calendar-clock'), h('div.grow', h('b', x.t), h('small', futureLabel(x.at))),
      iconBtn('send-horizontal', 'Send now', async () => { queue = queue.filter((y) => y.id !== x.id); await save(); X.send(cid, { t: x.t }).catch((e) => toast(e.message)); draw(); }),
      iconBtn('trash-2', 'Cancel message', async () => { queue = queue.filter((y) => y.id !== x.id); await save(); draw(); })))); };
  sheet('Scheduled messages', box); draw();
}

// ---- stickers: big emoji that move ----------------------------------------------------
export const STICKERS = { '🎉': 'pop', '❤️': 'beat', '😂': 'shake', '🔥': 'sway', '👋': 'wave', '🥳': 'hop', '😍': 'beat', '🚀': 'fly', '💯': 'pop', '👏': 'shake', '😭': 'shake', '🙏': 'pop', '🤯': 'pop', '😎': 'sway', '🤗': 'beat', '😴': 'sway', '🐶': 'hop', '🐱': 'sway', '🦄': 'hop', '🍕': 'spin', '☕': 'sway', '🎂': 'hop', '⚽': 'spin', '🌈': 'pop', '👻': 'fly', '🤖': 'shake', '🦋': 'fly', '⭐': 'spin' };
export const stickerPanel = (cid) => h('div.stickers', Object.entries(STICKERS).map(([e, k]) => h('button', { type: 'button', 'aria-label': `Send ${e} sticker`, onclick: () => { buzz(10); X.send(cid, { t: e, stk: k }).catch((x) => toast(x.message)); } }, h('span', { class: `stk-${k}` }, e))));

// ---- celebrations: some words and emoji set off a shower across the chat ----------------
const PARTY = [[/🎉|🥳|🎊|\bcongrat|\bhappy (birthday|new year)/i, ['🎉', '🎊', '✨', '🥳']], [/❤️|😍|🥰|💕|\blove you\b/i, ['❤️', '💕', '💖']], [/🔥/, ['🔥', '✨']], [/❄️|⛄|\bmerry christmas\b/i, ['❄️', '⛄', '🎄']]];
export function celebrate(text, box) {
  const set = PARTY.find(([re]) => re.test(text || ''))?.[1];
  if (!set || !box || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const layer = h('div.party', { 'aria-hidden': 'true' }), H = box.clientHeight, W = box.clientWidth; box.append(layer);
  for (let i = 0; i < 26; i++) {
    const x = Math.random() * W, drift = (Math.random() - 0.5) * 160, spin = (Math.random() - 0.5) * 540, el = h('span', { style: `left:${x}px;font-size:${18 + Math.random() * 22}px` }, set[i % set.length]); layer.append(el);
    el.animate([{ transform: 'translate(0, -50px)', opacity: 1 }, { opacity: 1, offset: 0.7 }, { transform: `translate(${drift}px, ${H + 50}px) rotate(${spin}deg)`, opacity: 0 }], { duration: 1900 + Math.random() * 1500, delay: Math.random() * 650, easing: 'cubic-bezier(.3, .2, .6, 1)', fill: 'both' });
  }
  setTimeout(() => layer.remove(), 4200);
}

// ---- drawing on a photo before it goes ---------------------------------------------------
export function drawable(cv) {
  const cx = cv.getContext('2d'), base = document.createElement('canvas'); base.width = cv.width; base.height = cv.height; base.getContext('2d').drawImage(cv, 0, 0);
  const strokes = []; let color = '#ff4b1f', line = null;
  const paint = (s) => { cx.strokeStyle = s.c; cx.lineWidth = cv.width / 90; cx.lineCap = cx.lineJoin = 'round'; cx.beginPath(); s.p.forEach(([x, y], i) => { if (i) cx.lineTo(x, y); else { cx.moveTo(x, y); cx.lineTo(x + 0.1, y); } }); cx.stroke(); };
  const at = (e) => { const r = cv.getBoundingClientRect(), k = Math.min(r.width / cv.width, r.height / cv.height), ox = (r.width - cv.width * k) / 2, oy = (r.height - cv.height * k) / 2; return [(e.clientX - r.left - ox) / k, (e.clientY - r.top - oy) / k]; };
  cv.onpointerdown = (e) => { line = { c: color, p: [at(e)] }; strokes.push(line); cv.setPointerCapture(e.pointerId); paint(line); undo.disabled = false; };
  cv.onpointermove = (e) => { if (!line) return; line.p.push(at(e)); paint({ c: line.c, p: line.p.slice(-2) }); };
  cv.onpointerup = cv.onpointercancel = () => { line = null; };
  const undo = iconBtn('undo-2', 'Undo', () => { strokes.pop(); cx.drawImage(base, 0, 0); strokes.forEach(paint); undo.disabled = !strokes.length; }); undo.disabled = true;
  const pens = h('div.pens', icon('brush', 19), ['#ff4b1f', '#ffd23f', '#2fd17a', '#3f8cff', '#ffffff', '#141216'].map((c, i) => h('button', { type: 'button', class: i ? '' : 'on', style: `--c:${c}`, 'aria-label': `Pen colour ${i + 1}`, onclick: (e) => { color = c; pens.querySelector('.on').classList.remove('on'); e.currentTarget.classList.add('on'); } })), h('span.grow'), undo);
  return pens;
}
