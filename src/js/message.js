// One message: how each kind looks, its gestures and its options.
import { pref } from './prefs.js';
import * as X from './data.js';
import { report } from './report.js';
import { S } from './data.js';
import { cur, peerPhoto, previewLine } from './view.js';
import { h, $, icon, iconBtn, fill, toast, avatar, rich, isBigEmoji, clock, when, ms, dur, bytes, countdown, futureLabel, localInput, downloadBlob, copyText, buzz } from './util.js';
import { pushNav, back, sheet, menu } from './nav.js';
import { remind } from './notify.js';
import { quickTask } from './together.js';
import { startCall } from './calls.js';
import { setReply, setEdit } from './composer.js';
import { pollCard } from './poll.js';
import { viewer } from './viewer.js';
import { landed, ring } from './sending.js';
export { viewer };

const QUICK = ['👍', '❤️', '😂', '😮', '😢', '🙏'], HOUR = 36e5;
const TICK = { pending: ['clock', 'Waiting to send'], sent: ['check', 'Sent'], delivered: ['check-check', 'Delivered'], read: ['check-check', 'Read'] };

export function bubble(c, m, join) {
  if (m.type === 'sys') return h('div.sys', m.b?.t || '');
  const out = m.sender === S.me, rx = Object.entries(m.reactions);
  const el = h('div.m', { class: `${out ? 'out' : ''} ${join ? 'join' : ''} ${rx.length ? 'rx' : ''}` }), b = h('div.bub');
  el.addEventListener('animationend', (e) => { if (e.animationName === 'pop') el.classList.remove('pop'); });
  if (X.isGroup(c) && !out && !join) b.append(h('div.by', X.nameOf(m.sender)));
  if (m.deleted) b.append(h('div.muted', { style: 'font-style:italic' }, out ? 'You deleted this message' : 'This message was deleted'));
  else if (!m.b) b.append(h('div.muted', { style: 'font-style:italic' }, 'This message can’t be opened on this device'));
  else {
    if (m.b.fwd) b.append(h('div.fwd', icon('forward', 14), 'Forwarded'));
    if (m.b.reply) b.append(h('button.q', { onclick: () => m.b.reply.id && cur.v.jumpTo(m.b.reply.id) }, m.b.reply.by && h('b', X.nameOf(m.b.reply.by)), h('span.ellip', m.b.reply.k ? previewLine(m.b.reply.k, m.b.reply.t) : m.b.reply.t || 'Message')));
    const inner = content(c, m, out);
    if (inner) b.append(inner);
    if (m.b.t && m.type !== 'call' && !m.once) {
      if (m.type === 'text' && !m.b.reply && isBigEmoji(m.b.t)) el.classList.add('big');
      if (/^(pop|beat|shake|sway|wave|hop|fly|spin)$/.test(m.b.stk || '')) el.classList.add('stk', `stk-${m.b.stk}`);
      b.append(h('div.txt', rich(m.b.t, m.b.mentions, S.me)));
    }
    b.append(h('button.more', { 'aria-label': 'Message options', title: 'Message options', onclick: (e) => { e.stopPropagation(); options(m, e.currentTarget); } }, icon('chevron-down', 18)));
  }
  const state = out && !m.deleted && X.tickOf(c, m), tk = TICK[state];
  b.append(h('div.meta', S.starred[m.id] && icon('star', 12), m.expiresAt > 0 && icon('timer', 12),
    m.plain && !m.deleted && X.canEncrypt(c) && 'not encrypted · ', m.edited && !m.deleted && 'edited · ', clock(m.ts),
    tk && h('span.ic', { class: state === 'read' ? 'read' : '', title: tk[1], role: 'img', 'aria-label': tk[1] }, icon(tk[0], 15))));
  if (rx.length && !m.deleted) {
    const by = {};
    rx.forEach(([u, e]) => (by[e] ||= []).push(u));
    b.append(h('div.rxs', Object.entries(by).map(([e, us]) => h('button', { class: us.includes(S.me) ? 'mine' : '', title: us.map(X.nameOf).join(', '), 'aria-label': `${e} from ${us.map(X.nameOf).join(', ')}`, onclick: () => X.react(cur.v.cid, m, e) }, e, us.length > 1 ? ` ${us.length}` : ''))));
  }
  el.append(b);
  if (m.deleted) el.classList.add('gone');
  if (m.type === 'capsule' && !m.deleted) el.classList.add('cap');
  if (!m.deleted && m.b) gestures(el, m);
  return el;
}

// Hold (or right-click) for options, double-tap to react, swipe right to reply.
function gestures(el, m) {
  el.addEventListener('contextmenu', (e) => { if (e.target.closest('a')) return; e.preventDefault(); if (!el.dataset.held) options(m, { x: e.clientX, y: e.clientY }); });
  el.addEventListener('dblclick', (e) => { if (!e.target.closest('button,a')) X.react(cur.v.cid, m, '❤️'); });
  let x0, y0, dx = 0, hold;
  el.addEventListener('touchstart', (e) => {
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; delete el.dataset.held;
    hold = setTimeout(() => { el.dataset.held = 1; buzz(15); options(m, { x: x0, y: y0 }); }, 430);
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    const x = e.touches[0].clientX - x0, y = Math.abs(e.touches[0].clientY - y0);
    if (Math.abs(x) > 8 || y > 8) clearTimeout(hold);
    if (dx || (x > 12 && x > y * 1.6)) { const was = dx; dx = Math.max(1, Math.min(76, x * 0.8)); el.classList.add('drag'); el.style.transform = `translateX(${dx}px)`; if (was <= 48 && dx > 48) buzz(12); }
  }, { passive: true });
  const end = () => { clearTimeout(hold); el.classList.remove('drag'); el.style.transform = ''; if (dx > 48) setReply(m); dx = 0; };
  el.addEventListener('touchend', end); el.addEventListener('touchcancel', () => { dx = 0; end(); });
}

// ---- message kinds -----------------------------------------------------------------
const card = (ic, title, sub, onclick, extra = {}) => h('button.card', { onclick, ...extra }, h('span.disc', icon(ic)), h('span.grow', h('b.ellip', title), h('small', sub)));
function content(c, m, out) {
  const b = m.b, md = b.media, cid = cur.v.cid;
  if (b.url) return m.type === 'voice' ? h('audio', { controls: true, src: b.url }) : h('button.pic', { 'aria-label': 'Open photo', onclick: () => viewer(b.url, 'image') }, h('img', { src: b.url, alt: 'Photo', style: 'max-height:320px' }));
  if (m.once) {
    const done = m.opened[S.me], any = Object.keys(m.opened).length > 0;
    return out ? card('eye-off', 'View-once photo', any ? 'Opened' : 'Not opened yet', null, { disabled: true })
      : done ? card('eye-off', 'Opened', 'This photo is gone', null, { disabled: true }) : card('eye', 'Tap to view once', 'It disappears after you close it', () => viewOnce(m));
  }
  switch (m.type) {
    case 'image': case 'video': return picture(cid, m);
    case 'file': {
      const el = card('file-text', md.name, bytes(md.size), async () => {
        if (el.classList.contains('busy')) return;
        const r = ring(); el.classList.add('busy'); el.firstChild.append(r);
        try { await downloadBlob((await X.mediaUrl(cid, md)).blob, md.name); r.classList.remove('idle'); r.classList.add('full'); r.style.setProperty('--p', 100); } catch (e) { toast(e.message); }
        setTimeout(() => { r.remove(); el.classList.remove('busy'); }, 900);
      });
      el.firstChild.classList.add('round', 'ext'); fill(el.firstChild, extOf(md.name)); return el;
    }
    case 'voice': return voicePlayer(cid, m);
    case 'location': { const la = +b.loc.lat, ln = +b.loc.lng; return h('a.loc', { href: `https://www.google.com/maps/search/?api=1&query=${la},${ln}`, target: '_blank', rel: 'noopener noreferrer' }, h('span.radar', h('i'), h('i'), h('i'), h('span.pin', icon('map-pin', 24))), h('span.lcap', h('b', 'Location'), h('small', 'Open in Maps'))); }
    case 'call': return card(b.video ? 'video' : 'phone', b.t, 'Tap to call back', () => startCall(cid, !!b.video));
    case 'poll': return pollCard(cid, c, m, out);
    case 'capsule': return capsule(m, out);
    default: return null;
  }
}
export const extOf = (name) => (/\.([a-z0-9]{1,4})$/i.exec(name || '')?.[1] || 'file').toUpperCase();
export const sizeOf = (md) => { const w = Math.min(320, md.w || 280); return [w, md.w ? Math.min(380, w * md.h / md.w) : 190]; };
function picture(cid, m) {
  const md = m.b.media, [w, ht] = sizeOf(md), image = m.type === 'image', cover = landed.get(md.id);
  const thumb = /^data:image\/jpeg;base64,[\w+/=]+$/.test(md.thumb || '') ? `background-image:url(${md.thumb})` : '';
  const el = h('button.pic', { style: `width:${w}px;height:${ht}px;${thumb}`, 'aria-label': image ? 'Open photo' : 'Play video', 'data-pic': m.id });
  const open = async () => { try { viewer((await X.mediaUrl(cid, md)).url, m.type, m.b.t, md.name, null, () => document.querySelector(`[data-pic="${m.id}"]`)); } catch (e) { toast(e.message); } };
  el.onclick = open;
  if (cover instanceof HTMLCanvasElement) { el.append(cover); const r = ring(); r.classList.remove('idle'); r.classList.add('full', 'leave'); r.style.setProperty('--p', 100); if (image) el.append(r); setTimeout(() => r.remove(), 900); }
  const put = (url, cls) => { const im = h('img', { class: cls, src: url, alt: m.b.t || 'Photo' }); el.prepend(im); if (cover instanceof HTMLCanvasElement) im.decode().catch(() => {}).then(() => cover.remove()); };
  const show = () => { const now = X.readyUrl(md.id); if (now) { put(now, ''); return; }
    const r = ring(); el.append(r); X.mediaUrl(cid, md).then(({ url }) => { r.remove(); put(url, 'sharpen'); }).catch((e) => { r.remove(); el.append(h('span.sys', e.message)); }); };
  if (!image) el.append(h('span.playb', icon('play', 24)), md.dur > 0 && h('span.plen', dur(md.dur)) || '');
  else if (pref('autoload', true) || m.sender === S.me || X.readyUrl(md.id)) show();
  else { const tip = h('span.playb', icon('download', 24)); el.append(tip, h('span.plen', bytes(md.size))); el.onclick = () => { tip.remove(); el.querySelector('.plen')?.remove(); el.onclick = open; show(); }; }
  return el;
}
let playing = null;
const BARS = 38;
// Recorded levels vary a lot between microphones, so stretch them to use the full height.
function shapeWave(peaks) {
  const src = (peaks?.length ? peaks : [40]).map((p) => +p || 0), lo = Math.min(...src), hi = Math.max(...src), flat = hi - lo < 6;
  return Array.from({ length: BARS }, (_, i) => {
    const at = i / (BARS - 1) * (src.length - 1), k = Math.floor(at), v = src[k] + ((src[k + 1] ?? src[k]) - src[k]) * (at - k);
    const edge = Math.min(1, 0.45 + Math.min(i, BARS - 1 - i) * 0.12);
    return Math.round((flat ? 46 : 14 + 86 * (v - lo) / (hi - lo)) * edge);
  });
}
export function voicePlayer(cid, m) {
  const md = m.b.media, total = md.dur || 1, levels = shapeWave(md.peaks);
  let audio = null, rate = 1, raf = 0, held = false;
  const strip = (cls) => h('span.vbars', { class: cls }, levels.map((p) => h('i', { style: `height:${p}%` })));
  const lit = strip('lit'), knob = h('span.vknob'), time = h('span.vtime', dur(total));
  const btn = h('button.vplay', { 'aria-label': 'Play voice note' }, icon('play', 20)), speed = h('button.rate', { 'aria-label': 'Playback speed' }, '1×');
  const put = (p) => { box.style.setProperty('--at', p.toFixed(4)); wave.setAttribute('aria-valuenow', Math.round(p * 100)); time.textContent = dur(p > 0 ? p * total : total); };
  const frame = () => { if (!held) put(Math.min(1, audio.currentTime / total)); const n = audio.currentTime / total * BARS; [...lit.children].forEach((b, i) => { const d = Math.abs(i - n); b.style.transform = d < 3 ? `scaleY(${1.28 - d * 0.09})` : ''; }); raf = audio.paused ? 0 : requestAnimationFrame(frame); };
  const show = () => { const on = audio && !audio.paused; box.classList.toggle('playing', !!on); fill(btn, icon(on ? 'pause' : 'play', 20)); btn.setAttribute('aria-label', on ? 'Pause voice note' : 'Play voice note'); if (on && !raf) raf = requestAnimationFrame(frame); };
  const load = async () => {
    if (audio) return audio;
    box.classList.add('loading');
    try { audio = new Audio((await X.mediaUrl(cid, md)).url); } finally { box.classList.remove('loading'); }
    audio.onplay = audio.onpause = show;
    audio.onended = () => { audio.currentTime = 0; [...lit.children].forEach((b) => { b.style.transform = ''; }); show(); put(0); };
    return audio;
  };
  btn.onclick = async () => { try { const a = await load(); if (!a.paused) { a.pause(); return; } if (playing !== a) playing?.pause(); playing = a; a.playbackRate = rate; await a.play(); } catch (e) { toast(e.message); } };
  speed.onclick = () => { rate = { 1: 1.5, 1.5: 2, 2: 1 }[rate]; speed.textContent = `${rate}×`; if (audio) audio.playbackRate = rate; };
  const jump = async (p) => { put(p); try { (await load()).currentTime = p * total; } catch (e) { toast(e.message); } };
  const at = (e) => { const r = wave.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
  const wave = h('div.vwave', { role: 'slider', tabIndex: 0, 'aria-label': 'Voice note position', 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': 0,
    onpointerdown: (e) => { held = true; wave.setPointerCapture(e.pointerId); put(at(e)); }, onpointermove: (e) => { if (held) put(at(e)); },
    onpointerup: (e) => { if (held) { held = false; jump(at(e)); } }, onpointercancel: () => { held = false; },
    onkeydown: (e) => { const d = { ArrowRight: 0.1, ArrowLeft: -0.1 }[e.key]; if (d) { e.preventDefault(); jump(Math.max(0, Math.min(1, (audio?.currentTime || 0) / total + d))); } } }, strip(''), lit, knob);
  wave.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true }); // dragging here seeks, it doesn't reply
  const box = h('div.voice', btn, h('div.grow', wave, h('div.vrow', icon('mic', 13), time, h('span.grow'), speed)));
  return box;
}
const opened = new Map();
function capsule(m, out) {
  const box = h('div.capsule'), cid = cur.v.cid, seal = () => h('span.seal', icon('hourglass', 26)), name = m.b.teaser || 'Time capsule';
  if (m.unlockAt > Date.now()) {
    return fill(box, seal(), h('b', name), h('span.cd', { 'data-unlock': m.unlockAt }, countdown(m.unlockAt)), h('small.muted', `Opens ${futureLabel(m.unlockAt)}`), h('small.muted', out ? 'Sealed. Even you can’t peek.' : 'Sealed until then, for everyone.'));
  }
  const reveal = (x) => fill(box, h('b', name), /^data:image\//.test(x.img || '') && h('img', { src: x.img, alt: 'Capsule photo' }), h('div.txt', rich(x.t || '')), h('small.muted', `Sealed ${when(m.ts)}`));
  if (opened.has(m.id)) return reveal(opened.get(m.id));
  return fill(box, seal(), h('b', name), h('button.btn.sm', { onclick: async () => {
    const x = await X.openCapsule(cid, m).catch(() => null);
    if (!x) { toast('This capsule isn’t ready yet. Try again in a moment.'); return; }
    opened.set(m.id, x); buzz([30, 40, 80]); box.classList.add('reveal'); reveal(x);
  } }, 'Open capsule'));
}

async function viewOnce(m) {
  const cid = cur.v.cid;
  try { const { url } = await X.mediaUrl(cid, m.b.media); await X.openOnce(cid, m); viewer(url, 'image', '', '', () => X.forgetMedia(m.b.media)); } catch (e) { toast(e.message); }
}

// ---- options --------------------------------------------------------------------------
function options(m, at) {
  const out = m.sender === S.me, cid = cur.v.cid, c = S.chats[cid], text = m.b.t && m.type !== 'call' && !m.once ? m.b.t : '';
  const pinned = (c.pins?.[m.id] || 0) > Date.now(), canForward = !m.once && !['capsule', 'poll', 'call'].includes(m.type) && !m.b.url;
  menu(at, [
    ['reply', 'Reply', () => setReply(m)],
    text && ['copy', 'Copy text', () => copyText(text)],
    canForward && ['forward', 'Forward', () => forwardSheet(cid, m)],
    ['star', S.starred[m.id] ? 'Remove star' : 'Star', () => X.star(cid, m.id, !S.starred[m.id])],
    ['alarm-clock', 'Remind me', () => reminderSheet(cid, m)],
    text && ['list-todo', 'Make it a shared task', () => quickTask(cid, text)],
    [pinned ? 'pin-off' : 'pin', pinned ? 'Unpin' : 'Pin for everyone', () => (pinned ? X.pinMessage(cid, m.id, null) : pinSheet(cid, m))],
    out && text && X.canEdit(m) && ['pencil', `Edit (${Math.max(1, Math.ceil((X.EDIT_FOR - Date.now() + m.ts) / 6e4))} min left)`, () => setEdit(m)],
    out && ['info', 'Message info', () => infoSheet(c, m)],
    !out && m.type !== 'sys' && m.type !== 'call' && ['flag', 'Report', () => report({ kind: 'message', uid: m.sender, cid, m }), true],
    ['trash-2', 'Delete', () => deleteSheet(cid, m), true],
  ], h('div.quick', QUICK.map((e) => h('button', { class: m.reactions[S.me] === e ? 'on' : '', 'aria-label': `React ${e}`, onclick: () => { back(); X.react(cid, m, e); } }, e))));
}
export const choices = (title, rows) => sheet(title, rows.filter(Boolean).map(([label, fn, danger]) => h('button.set', { class: danger ? 'danger' : '', onclick: async () => { await back(); fn(); } }, h('b', label))));
const pinSheet = (cid, m) => choices('Pin for how long?', [['24 hours', 24], ['7 days', 168], ['30 days', 720]].map(([l, n]) => [l, () => { X.pinMessage(cid, m.id, Date.now() + n * HOUR); X.note(cid, `${S.profile.name} pinned a message`); }]));
function reminderSheet(cid, m) {
  const tonight = new Date().setHours(20, 0, 0, 0), tomorrow = new Date(Date.now() + 24 * HOUR).setHours(9, 0, 0, 0);
  const set = async (at) => { await back(); remind(cid, m, at); toast(`Reminder set for ${futureLabel(at)}`); };
  const pick = h('input.field', { type: 'datetime-local', value: localInput(Date.now() + 2 * HOUR), min: localInput(Date.now()), 'aria-label': 'Date and time' });
  sheet('Remind me about this', [
    [['In 1 hour', Date.now() + HOUR], tonight > Date.now() && ['Tonight at 8', tonight], ['Tomorrow at 9', tomorrow]].filter(Boolean).map(([l, at]) => h('button.set', { onclick: () => set(at) }, icon('alarm-clock'), h('b', l))),
    h('div.row', { style: 'margin-top:10px' }, pick, h('button.btn', { onclick: () => { const at = +new Date(pick.value); if (at > Date.now()) set(at); else toast('Pick a time in the future.'); } }, 'Set'))]);
}
function deleteSheet(cid, m) {
  choices('Delete message?', [m.sender === S.me && ['Delete for everyone', () => X.deleteForAll(cid, m).catch(() => toast('Couldn’t delete. Check your connection.')), true],
    ['Delete for me', () => {
      const key = `hidden:${cid}`, v = cur.v;
      localStorage.setItem(key, JSON.stringify([...JSON.parse(localStorage.getItem(key) || '[]'), m.id]));
      if (v?.cid === cid) { v.list = v.list.filter((x) => x.id !== m.id); v.redraw(); }
    }, true]]);
}
const infoSheet = (c, m) => sheet('Message info', [h('p.muted.small', `Sent ${when(m.ts)}`), X.big(c) ? h('p', 'Groups with more than 20 people don’t show who read each message.') : X.others(c).map((u) => {
  const read = m.read || ms(c.readAt?.[u]) >= m.ts, got = ms(c.deliveredAt?.[u]) >= m.ts;
  return h('div.item', avatar(X.nameOf(u), S.users[u]?.avatar, 40, u), h('span.grow', h('b', X.nameOf(u)), h('div.muted.small', read ? 'Read' : got ? 'Delivered' : 'Not delivered yet')));
})]);
export function pickChats(title, action, done) {
  const picked = new Set(), btn = h('button.btn.full', { disabled: true, onclick: async () => { await back(); done([...picked]); } }, action);
  const rows = Object.values(S.chats).filter((c) => !X.isRequest(c) && !c.blockedBy?.length && X.canEncrypt(c)).sort((a, b) => ms(b.updatedAt) - ms(a.updatedAt))
    .map((c) => h('label.item', h('input', { type: 'checkbox', onchange: (e) => { if (e.target.checked) picked.add(c.id); else picked.delete(c.id); btn.disabled = !picked.size; } }), peerPhoto(c, 40), h('b.ellip', X.titleOf(c))));
  sheet(title, [rows, h('div.stick', btn)]);
}
const forwardSheet = (cid, m) => pickChats('Forward to', 'Forward', async (to) => { toast('Forwarding…'); try { await X.forward(cid, m, to); toast('Forwarded'); } catch (e) { toast(e.message); } });
