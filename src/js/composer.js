// Writing and sending: text, files, voice notes, polls, capsules, location.
import * as X from './data.js';
import { report } from './report.js';
import { kvGet, kvSet } from './kv.js';
import { S } from './data.js';
import { waitForPendingWrites } from 'firebase/firestore';
import { db } from './fb.js';
import { cur, previewLine } from './view.js';
import { pref } from './prefs.js';
import { glide } from './liquid.js';
import { Capacitor } from '@capacitor/core';
import { Native } from './native.js';
import { h, icon, iconBtn, fill, toast, avatar, dur, bytes, localInput } from './util.js';
import { back, sheet, menu } from './nav.js';
import { pickFile, pickFiles, prepImage, startRecorder } from './media.js';
import { askPermission } from './notify.js';
import { openTogether } from './together.js';
import { emojiPanel } from './emoji.js';
import { laterSheet, stickerPanel } from './extras.js';
import { pollSheet } from './poll.js';
import { sendingBubble, progress, lift, land, shots } from './sending.js';

const draftKey = (cid) => `draft:${cid}`;
export const draftOf = (cid) => (S.open === cid ? '' : localStorage.getItem(draftKey(cid)) || '');
export function saveDraft() {
  const v = cur.v, t = v.input?.value.trim();
  if (v.editing) return;
  if (t) localStorage.setItem(draftKey(v.cid), t); else localStorage.removeItem(draftKey(v.cid));
}

export function setReply(m) { const v = cur.v; if (!v.input) return; v.editing = null; v.reply = { id: m.id, by: m.sender, k: m.type, t: X.previewText(m.type, m.b).slice(0, 120) }; drawCtx(); v.input.focus(); }
export function setEdit(m) { const v = cur.v; if (!v.input) return; v.reply = null; v.editing = m; v.input.value = m.b.t; grow(); drawCtx(); v.input.focus(); }
function drawCtx() {
  const v = cur.v, r = v.reply, e = v.editing;
  fill(v.ctx, (r || e) && h('div.ctx', h('div.grow', h('b', e ? 'Editing message' : `Replying to ${X.nameOf(r.by)}`), h('div.ellip.muted', e ? e.b.t : previewLine(r.k, r.t))),
    iconBtn('x', 'Cancel', () => { if (v.editing) v.input.value = ''; v.reply = v.editing = null; grow(); drawCtx(); })));
}
function grow() { const v = cur.v, i = v.input; i.style.height = '44px'; i.style.height = `${Math.min(140, i.scrollHeight)}px`; v.sendIcon(); }

export function drawFoot() {
  const v = cur.v, c = S.chats[v.cid];
  if (!c) return;
  const kind = X.blockedByMe(c) ? 'blocked' : c.blockedBy?.length ? 'gone' : X.isRequest(c) ? 'request' : 'ok';
  if (v.footKind === kind) return;
  v.footKind = kind;
  if (kind === 'ok') { composer(); return; }
  v.input = null;
  fill(v.foot, h('div.notice',
    kind === 'blocked' ? [h('p.muted', 'You blocked this person.'), h('button.linkb', { onclick: () => X.block(v.cid, false) }, 'Unblock')]
      : kind === 'gone' ? h('p.muted', 'You can’t message this person right now.')
        : [h('p', h('b', X.titleOf(c)), ' wants to chat with you.'), h('p.muted.small', { style: 'margin:4px 0 14px' }, 'They can’t call you or see that you’ve read this until you accept.'),
          h('div.row', { style: 'justify-content:center' }, h('button.btn.ghost', { onclick: async () => { await X.block(v.cid, true); back(); } }, 'Block'), h('button.btn', { onclick: () => X.accept(v.cid) }, 'Accept')),
          h('button.linkb.center.wide', { style: 'margin-top:10px', onclick: () => report({ kind: 'account', uid: X.peerOf(c), cid: v.cid }) }, 'Report')]));
}
function composer() {
  const v = cur.v, cid = v.cid, touch = matchMedia('(pointer: coarse)').matches;
  v.ctx = h('div'); v.men = h('div'); v.emo = h('div');
  const input = v.input = h('textarea.field', { rows: 1, placeholder: 'Message', 'aria-label': 'Message', value: localStorage.getItem(draftKey(cid)) || '' });
  const action = iconBtn('mic', 'Record voice note', () => (input.value.trim() || v.editing ? submit() : record()), 'sendb');
  v.sendIcon = () => {
    const has = !!input.value.trim() || !!v.editing;
    if (action.dataset.has === String(has)) return;
    action.dataset.has = has;
    fill(action, icon(has ? 'send-horizontal' : 'mic'));
    action.title = has ? 'Send (right-click or hold for more)' : 'Record voice note';
    action.setAttribute('aria-label', has ? 'Send' : 'Record voice note');
  };
  action.oncontextmenu = (e) => { e.preventDefault(); if (input.value.trim() && !v.editing) menu(action, [['bell-off', 'Send without sound', () => submit(true)], ['calendar-clock', 'Send later', later]]); };
  const later = () => laterSheet(cid, input.value, () => { input.value = ''; localStorage.removeItem(draftKey(cid)); if (cur.v === v) grow(); });
  v.later = later;
  input.oninput = () => { grow(); X.typing(cid, !!input.value); mentionBox(); };
  input.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && pref('enter', !touch) && !e.isComposing) { e.preventDefault(); submit(); } };
  input.onpaste = (e) => { const f = [...e.clipboardData.files]; if (f.length) { e.preventDefault(); sendFiles(cid, f); } };
  v.line = h('div.line',
    iconBtn('smile', 'Emoji', () => fill(v.emo, !v.emo.firstChild && pads(cid, (e) => { input.setRangeText(e, input.selectionStart, input.selectionEnd, 'end'); grow(); }))),
    iconBtn('paperclip', 'Attach', (e) => attach(e.currentTarget)), input, action);
  fill(v.foot, h('div.composer', v.men, v.ctx, v.line, v.emo));
  grow();
  v.el.ondragover = (e) => e.preventDefault();
  v.el.ondrop = (e) => { e.preventDefault(); const f = [...e.dataTransfer.files]; if (f.length) sendFiles(cid, f); };
  if (!touch) input.focus({ preventScroll: true });
}
function pads(cid, pick) {
  const tabs = h('div.tabs'), box = h('div');
  const show = (k) => { fill(tabs, [['emoji', 'Emoji'], ['stk', 'Stickers']].map(([x, l]) => h('button', { type: 'button', class: x === k ? 'on' : '', 'aria-pressed': String(x === k), onclick: () => show(x) }, l))); glide(tabs); fill(box, k === 'emoji' ? emojiPanel(pick) : stickerPanel(cid)); };
  show('emoji');
  return h('div.pads', tabs, box);
}
const picked = new Map();
function mentionBox() {
  const v = cur.v, c = S.chats[v.cid];
  if (!X.isGroup(c)) return;
  const i = v.input, m = i.value.slice(0, i.selectionStart).match(/(?:^|\s)@([^\s@]*)$/);
  const list = m ? X.others(c).filter((u) => X.nameOf(u).toLowerCase().startsWith(m[1].toLowerCase())).slice(0, 5) : [];
  fill(v.men, list.length > 0 && h('div.mentions', list.map((u) => h('button.item', { onclick: () => {
    const at = i.selectionStart;
    i.setRangeText(`@${X.nameOf(u)} `, at - m[1].length - 1, at, 'end');
    picked.set(u, X.nameOf(u)); fill(v.men); i.focus(); grow();
  } }, avatar(X.nameOf(u), S.users[u]?.avatar, 32, u), X.nameOf(u)))));
}
async function submit(silent = false) {
  const v = cur.v, t = v.input.value.trim(), { cid, editing, reply } = v;
  if (!t) return;
  v.input.value = ''; v.editing = v.reply = null; v.firstUnread = null; v.atEnd = true;
  drawCtx(); fill(v.men); fill(v.emo); grow(); localStorage.removeItem(draftKey(cid));
  try {
    if (editing) { if (t !== editing.b.t) await X.editMessage(cid, editing, t); return; }
    const mentions = [...picked].filter(([, n]) => t.includes('@' + n)).map(([uid, name]) => ({ uid, name }));
    picked.clear();
    await X.send(cid, { t, reply, mentions: mentions.length ? mentions : null }, { silent });
    askPermission();
  } catch (e) { toast(e.message); if (cur.v === v) { v.input.value = t; grow(); } }
}

async function record() {
  const v = cur.v, cid = v.cid, time = h('span', '0:00'), bars = h('div.wave');
  let rec;
  try {
    rec = v.rec = await startRecorder((s, lv) => { time.textContent = dur(s); fill(bars, lv.slice(-40).map((x) => h('i.on', { style: `height:${Math.max(8, x * 100)}%` }))); });
  } catch { toast('MaxChat needs the microphone. Allow it in your settings, then try again.'); return; }
  const end = () => { v.rec = null; if (cur.v === v) composer(); };
  fill(v.line, iconBtn('trash-2', 'Discard recording', async () => { await rec.cancel(); end(); }), h('div.rec', h('span.live'), time, bars),
    iconBtn('send-horizontal', 'Send voice note', async () => {
      const r = await rec.finish(); end();
      if (r.dur < 0.7) toast('That was too short to send.');
      else upload(cid, { type: 'voice', get: async () => r.u8, size: r.u8.length, meta: { mime: r.mime, dur: Math.round(r.dur * 10) / 10, peaks: r.peaks } });
    }, 'sendb'));
}
let tail = Promise.resolve(), upN = 0;
// Things go out one at a time, in the order they were sent. If one fails it stays in the chat, ready to try again.
function upload(cid, u) {
  const v = cur.v?.cid === cid ? cur.v : null;
  Object.assign(u, { k: ++upN, p: 0, reply: u.reply || v?.reply }); u.el = sendingBubble(cid, u);
  (S.uploads[cid] ||= []).push(u);
  if (v) { v.atEnd = true; v.reply = null; drawCtx(); }
  X.emit('uploads');
  if (u.rect) lift(u, u.rect);
  const run = async () => {
    try {
      u.u8 ||= await u.get();
      // Kept on the phone until it's sent, so it still goes out if MaxChat is closed or the internet drops.
      if (!u.saved) { u.saved = X.newId(); await kvSet(OUT(), { ...await kvGet(OUT()), [u.saved]: { cid, type: u.type, u8: u.u8, size: u.u8.length, meta: u.meta, once: u.once, t: u.t, reply: u.reply } }).catch(() => {}); }
      if (!u.mid) {
        const m = await X.uploadMedia(cid, u.u8, { once: u.once, onProgress: (p) => progress(u, p) });
        u.media = { ...u.meta, ...m }; if (!u.once) { X.keepMedia(m.id, new Blob([u.u8], { type: u.meta.mime })); land(m.id, u); } u.mid = m.id;
      }
      await dropSaved(u.saved); await X.send(cid, { media: u.media, reply: u.reply, t: u.t }, { type: u.type, once: u.once });
      setTimeout(() => { S.uploads[cid] = S.uploads[cid].filter((x) => x !== u); X.emit('uploads'); }, 2500);
    } catch (e) { if (e.code === 'permission-denied') dropSaved(u.saved); u.mid = null; u.el.classList.add('failed'); u.again.hidden = false; toast(e.message || 'Couldn’t send. Try again.'); }
  };
  u.retry = () => { u.el.classList.remove('failed'); u.again.hidden = true; progress(u, 0); tail = tail.then(run); };
  u.retry();
}
// Everything written or picked so far has reached the server.
export const allSent = async () => { await tail; await waitForPendingWrites(db); };
const OUT = () => `out:${S.me}`;
async function dropSaved(k) { const all = { ...await kvGet(OUT()) }; delete all[k]; await kvSet(OUT(), all).catch(() => {}); }
// Photos, files and voice notes that were still on their way when MaxChat closed.
export async function resumeUploads() {
  const all = await kvGet(OUT()) || {};
  for (const [k, u] of Object.entries(all)) { if (S.chats[u.cid]) upload(u.cid, { ...u, saved: k, cover: /^(image|video)$/.test(u.type) ? h('img', { src: u.type === 'image' ? URL.createObjectURL(new Blob([u.u8], { type: u.meta.mime })) : u.meta.thumb, alt: '' }) : null }); else await dropSaved(k); }
}
function sendFiles(cid, files, plain) {
  const look = plain ? [] : files.filter((f) => /^(image\/(?!svg|gif)|video\/)/.test(f.type));
  if (look.length) shots(look, X.titleOf(S.chats[cid]), (it) => upload(cid, { type: it.type, cover: it.cover, rect: it.once ? null : it.rect, once: it.once, t: it.once ? '' : it.t.trim(), get: it.p.bytes, meta: { mime: it.p.mime, w: it.p.w, h: it.p.h, dur: it.p.dur, thumb: it.once ? undefined : it.p.thumb, name: it.f.name } }));
  files.filter((f) => !look.includes(f)).slice(0, 10).forEach((f) => {
    if (f.size > X.MAX_FILE) { toast(`${f.name} is ${bytes(f.size)}. The limit is 10 MB.`); return; }
    upload(cid, { type: 'file', size: f.size, get: async () => new Uint8Array(await f.arrayBuffer()), meta: { mime: f.type || 'application/octet-stream', name: f.name } });
  });
}
function whereSheet(cid) {
  const title = h('b'), sub = h('small.muted'), pin = h('div.radar', h('i'), h('i'), h('i'), h('span.pin', icon('map-pin', 30))), native = Capacitor.isNativePlatform(), foot = h('div.lfoot');
  let at = null, closed = false;
  const send = h('button.btn.wide', { disabled: true, onclick: async () => { await back(); X.send(cid, { loc: at }, { type: 'location' }).catch((e) => toast(e.message)); } }, icon('send-horizontal', 18), 'Send this location');
  const say = (t, s, seek = false) => { title.textContent = t; sub.textContent = s; pin.classList.toggle('seek', seek); };
  // Something is in the way: say what, and offer the one button that fixes it.
  const stuck = (t, s, label, how) => { if (closed) return; say(t, s); fill(foot, h('button.btn.wide', { onclick: () => find(how) }, label)); };
  const find = async (how = {}) => {
    say('Finding you…', 'This can take a few seconds', true); fill(foot, send); send.disabled = true;
    if (native) {
      const r = await Native.place(how).catch(() => ({ allowed: true, on: true })); if (closed) return;
      if (!r.allowed) return r.blocked ? stuck('Location is turned off for MaxChat', 'Your phone won’t show the question again. Tap below, then Permissions, Location and “Allow only while using the app”.', 'Open permissions', { page: true })
        : stuck('Allow your location', 'MaxChat uses it only to send where you are in this chat.', 'Allow location');
      if (!r.on) return stuck('Your phone’s Location is off', 'Turn it on to send where you are.', 'Turn on Location');
    }
    navigator.geolocation.getCurrentPosition((p) => {
      if (closed) return; at = { lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5) }; pin.classList.add('found');
      say('Found you', `Accurate to about ${p.coords.accuracy < 1000 ? `${Math.max(5, Math.round(p.coords.accuracy / 5) * 5)} m` : `${Math.round(p.coords.accuracy / 1000)} km`}`); send.disabled = false;
    }, (e) => { if (e.code === 1 && !native) stuck('Allow your location', 'Allow location for MaxChat next to the address bar, then try again.', 'Try again'); else stuck('Couldn’t find you', 'Go near a window or outside, then try again.', 'Try again'); }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
  };
  sheet('Send location', [pin, h('div.lfound', { 'aria-live': 'polite' }, title, sub), foot, h('p.small.muted.center', 'Only people in this chat can see it.')], { onclose: () => { closed = true; } });
  find();
}
function attach(btn) {
  const cid = cur.v.cid, camera = async () => { const f = await pickFile('image/*', 'environment'); if (f) sendFiles(cid, [f]); }, file = (accept, plain) => async () => { const f = await pickFiles(accept); if (f.length) sendFiles(cid, f, plain); };
  menu(btn, [
    ['image', 'Photos and videos', file('image/*,video/*')],
    ['camera', 'Camera', camera],
    ['file-text', 'Document', file('', true)],
    ['hourglass', 'Time capsule', () => capsuleSheet(cid)],
    ['list-todo', 'Shared task', () => openTogether(cid)],
    ['chart-bar', 'Poll', () => pollSheet(cid)],
    ['calendar-clock', 'Send later', () => cur.v?.later?.()],
    ['map-pin', 'Location', () => whereSheet(cid)],
  ], null, 'tray');
}
function capsuleSheet(cid) {
  let img = null;
  const t = h('textarea.field', { rows: 4, placeholder: 'Write something for the future…', 'data-focus': true, maxLength: 4000 }), teaser = h('input.field', { placeholder: 'e.g. Open on your birthday', maxLength: 60 });
  const at = h('input.field', { type: 'datetime-local', value: localInput(Date.now() + 864e5), min: localInput(Date.now()) }), label = h('span', 'Add photo');
  const pic = h('button.btn.ghost.sm', { onclick: async () => { const f = await pickFile('image/*'); if (!f) return; try { img = (await prepImage(f, 900)).dataUrl(); label.textContent = 'Photo added'; } catch { toast('That photo couldn’t be opened.'); } } }, icon('image', 17), label);
  sheet('Time capsule', [h('p.muted', { style: 'margin-bottom:14px' }, 'Nobody can read this before the moment you choose. The server holds it back until then.'),
    h('label.f', h('span', 'Message'), t), h('label.f', h('span', 'Label they see now (optional)'), teaser), h('label.f', h('span', 'Opens on'), at), pic,
    h('div.row-end', h('button.btn', { onclick: async () => {
      const unlockAt = +new Date(at.value), text = t.value.trim();
      const wrong = !text && !img ? 'Write a message or add a photo.' : !(unlockAt > Date.now() + 5000) ? 'Pick a time in the future.' : img?.length > 600000 ? 'That photo is too large for a capsule.' : '';
      if (wrong) { toast(wrong); return; }
      await back();
      X.send(cid, { teaser: teaser.value.trim() }, { type: 'capsule', unlockAt, sealed: { t: text, img } }).catch((e) => toast(e.message));
    } }, icon('lock', 17), 'Seal and send'))]);
}
