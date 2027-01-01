// Sounds, notifications and reminders. In the Android app reminders are handed to the
// system, so they arrive even when MaxChat is closed.
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { S, on, titleOf, setReminder, setting, getMessage, previewText, isGroup, nameOf } from './data.js';
import { toast, buzz, ms } from './util.js';
import { pref, setPref, quietNow } from './prefs.js';
import { Native } from './native.js';
import { Quiet, onWord } from './quiet.js';
import * as X from './data.js';
import { face } from './face.js';
import { kvGet } from './kv.js';
import { banned } from './sanction.js';

const native = Capacitor.isNativePlatform();
let ctx, ringer;
const audio = () => { ctx ||= new (window.AudioContext || window.webkitAudioContext)(); if (ctx.state === 'suspended') ctx.resume(); return ctx; };
addEventListener('pointerdown', () => { try { audio(); } catch { /* no audio */ } }, { passive: true });
function tone(notes, vol = 0.14, type = 'sine') {
  try {
    const c = audio();
    for (const [f, at, len] of notes) {
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
      o.type = type; o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(c.destination); o.start(t); o.stop(t + len);
    }
  } catch { /* no audio */ }
}
// In the Android app, messages use the phone's own notification sound unless another is picked.
const phone = native || !!Quiet;
export const TONE = phone ? 'phone' : 'chime';
export const TONES = { ...(phone && { phone: ['Phone notification sound', []] }), chime: ['Chime', [[880, 0, .12], [1175, .09, .2]]], drop: ['Drop', [[1320, 0, .08], [660, .07, .22]]], bell: ['Bell', [[1568, 0, .5], [2093, .02, .4]]], knock: ['Knock', [[220, 0, .07], [220, .13, .09]]], none: ['Silent', []] };
// On Android the ringtone set for normal calls is the default.
export const RING = native ? 'phone' : 'rise';
export const RINGS = { ...(native && { phone: ['Phone ringtone', []] }), rise: ['Rise', [[523, 0, .3], [659, .18, .3], [784, .36, .45]]], classic: ['Classic', [[480, 0, .4], [620, 0, .4], [480, .55, .4], [620, .55, .4]]], ripple: ['Ripple', [[988, 0, .16], [784, .13, .16], [659, .26, .16], [988, .5, .3]]] };
export const playTone = (k) => tone((TONES[k] || TONES.chime)[1]);
// Trying a sound in settings: played by the phone at its notification volume, exactly as an alert would sound.
export function tryTone(k) {
  if (!native) { playTone(k); return; } if (k === 'none') { Native.sample({ tone: '' }).catch(() => {}); return; }
  Native.sample({ tone: k }).then((r) => { if (r.why) toast({ quiet: 'Your phone is on silent or vibrate.', volume: 'Your phone’s notification volume is at zero.', unset: 'Your phone has no notification sound set.' }[r.why]); }).catch(() => {});
}
export const playRing = (k) => tone((RINGS[k] || RINGS.rise)[1], .22, 'triangle');
export function ring(kind) {
  stopRing();
  if (native && kind === 'out') { chime('back'); backing = true; return; }
  const play = kind === 'in' ? () => { playRing(pref('ring', RING)); buzz([400, 200, 400]); } : () => chime('back');
  play(); ringer = setInterval(play, kind === 'in' ? 1800 : 3000);
}
// The sounds inside a call: ringing at the other end, picked up, declined, busy and ended.
const CALL = { back: [[400, 0, .4], [450, 0, .4], [400, .6, .4], [450, .6, .4]], declined: [[620, 0, .2], [520, .24, .2], [400, .48, .42]], busy: [0, 1, 2, 3].flatMap((i) => [[480, i * .5, .25], [620, i * .5, .25]]), picked: [[660, 0, .1], [990, .1, .2]], ended: [[520, 0, .12], [390, .13, .24]] };
let backing = false;
export const chime = (k) => { if (native) Native.tone({ kind: k }).catch(() => {}); else tone(CALL[k], .07); };
export function stopRing() { if (backing) { backing = false; Native.tone({ kind: '' }).catch(() => {}); } clearInterval(ringer); buzz(0); }

// Chime used to be the default, so move on from it once. Picking it again afterwards sticks.
if (phone && !pref('tonePhone', 0)) { if (pref('tone') === 'chime') localStorage.removeItem('pref:tone'); setPref('tonePhone', 1); }
const toneNow = () => (TONES[pref('tone', TONE)] ? pref('tone', TONE) : TONE);
const phoneNote = (o) => { if (Quiet) Quiet.note(JSON.stringify(o)); else Native.note(o).catch(() => {}); };
// The last message each chat alerted about, kept on the phone so the app and its closed-app page never repeat each other.
const told = () => { try { return JSON.parse(localStorage.getItem('told')) || {}; } catch { return {}; } };
// What each alert shows right now, so an edited or deleted message changes there too.
const shownSig = {}, sigOf = (l) => `${l.id}|${l.enc?.d || l.text}`;
async function messageNote(c, update = false) {
  if (banned()) return;
  const last = c.last; if (!update && told()[c.id] === last.id) return;
  shownSig[c.id] = sigOf(last);
  localStorage.setItem('told', JSON.stringify({ ...told(), [c.id]: last.id }));
  // On a cold start names, keys and choices can arrive a moment after the message.
  await X.waitFor(() => S.prefsReady && S.previews[c.id]?.ok && (isGroup(c) ? S.info[c.id] : S.users[X.peerOf(c)]), 5000).catch(() => {});
  const now = S.chats[c.id]; if (!now || X.isMuted(c.id) || now.last?.id !== last.id || !X.unreadOf(now)) return;
  const ask = X.isRequest(now), n = X.unreadOf(now), title = titleOf(now), who = (u) => face(nameOf(u), S.users[u]?.avatar, u);
  let lines = [{ ...who(last.by), text: ask ? 'Wants to chat with you' : S.previews[c.id]?.t || 'New message', at: ms(last.ts) }];
  if (!ask && n > 1) try {
    const more = (await X.recent(c.id, Math.min(n + 4, 12))).filter((m) => m.sender !== S.me && m.type !== 'sys').sort((a, b) => a.ts - b.ts).slice(-Math.min(n, 6));
    if (more.length) lines = more.map((m) => ({ ...who(m.sender), text: previewText(m.type, m.b), at: m.ts }));
  } catch { /* the newest one will do */ }
  phoneNote({ update, cid: c.id, ...face(title, X.photoOf(now), isGroup(now) ? c.id : X.peerOf(now)), title, group: isGroup(now), tone: toneNow(), reply: !ask, conv: !ask && !(await kvGet('pin')), lines });
}
const hash = (s) => { let n = 7; for (const c of s) n = (n * 31 + c.charCodeAt(0)) | 0; return Math.abs(n) || 1; };
export async function askPermission() {
  try { if (native) await LocalNotifications.requestPermissions(); else if (window.Notification?.permission === 'default') await Notification.requestPermission(); } catch { /* declined */ }
}
export async function notify(title, body, tag, onclick) {
  try {
    if (Quiet) Quiet.note(JSON.stringify({ cid: tag, title, ...face(title, null, tag), tone: toneNow(), lines: [{ text: body, at: Date.now(), ...face(title, null, tag) }] }));
    else if (native) await LocalNotifications.schedule({ notifications: [{ id: hash(tag), title, body, channelId: `msg_${toneNow()}`, extra: { cid: tag } }] });
    else if (window.Notification?.permission === 'granted') { const n = new Notification(title, { body, tag }); n.onclick = () => { focus(); n.close(); onclick?.(); }; }
  } catch { /* unsupported */ }
}

export function initNotify(openChat) {
  // One Android channel per message sound, so sounds follow the phone's notification volume and silent mode.
  if (native) Object.entries(TONES).forEach(([k, [label]]) => LocalNotifications.createChannel({ id: `msg_${k}`, name: k === 'phone' ? 'Messages' : k === 'none' ? 'Messages, silent' : `Messages, ${label}`, importance: k === 'none' ? 2 : 4, vibration: k !== 'none', ...(!['none', 'phone'].includes(k) && { sound: `msg_${k}.wav` }) }).catch(() => {}));
  if (native) LocalNotifications.addListener('localNotificationActionPerformed', (a) => { const cid = a.notification.extra?.cid; if (S.chats[cid]) openChat(cid); }).catch(() => {});
  on('incoming', (c) => {
    if (S.open === c.id && document.visibilityState === 'visible') return;
    if (quietNow()) return;
    if (native || Quiet) { if (!Quiet && !S.synced && !document.hidden) return; messageNote(c).catch(() => {}); return; }
    if (!native) { playTone(toneNow()); buzz([90, 50, 90]); }
    const text = S.previews[c.id]?.t || 'New message';
    notify(titleOf(c), isGroup(c) ? `${nameOf(c.last.by)}: ${text}` : text, c.id, () => openChat(c.id));
  });
  on('chats', () => { const n = Object.values(S.chats).filter((c) => X.unreadOf(c)).length; document.title = n ? `(${n}) MaxChat` : 'MaxChat'; });
  // Reply and Mark as read, pressed on an alert. Android keeps a reply until it's told that it went out.
  const sentReplies = new Set();
  const word = async ({ act, cid, text, key }) => {
    if (!cid || !['reply', 'read', 'chat'].includes(act)) return;
    await X.waitFor(() => S.chats[cid], 20000).catch(() => {}); if (!S.chats[cid]) return;
    if (act === 'chat') { openChat(cid); return; } if (act === 'read') { X.markRead(cid); return; }
    if (sentReplies.has(key)) return; sentReplies.add(key);
    const out = X.sendReply(cid, text, key); X.markRead(cid);
    try { await out; } catch (e) {
      // Blocked or not allowed: trying again won't help, so keep the words in the chat's message box. Anything else is tried again.
      if (e.code !== 'permission-denied' && !S.chats[cid]?.blockedBy?.length && !banned()) { sentReplies.delete(key); throw e; }
      localStorage.removeItem(`reply:${key}`); if (!localStorage.getItem(`draft:${cid}`)) localStorage.setItem(`draft:${cid}`, text); X.emit('chats');
      notify(titleOf(S.chats[cid]), 'Your reply wasn’t sent. It’s waiting in the chat.', cid, () => openChat(cid));
    }
    if (Quiet) Quiet.replied(key); else Native.replied({ key }).catch(() => {});
  };
  const safely = (o) => word(o).catch((e) => console.error(e));
  if (Quiet) onWord(safely); else if (native) Native.addListener('callaction', safely);
  // Read here or on another device: take the alert away.
  let kept = null, soon;
  if (native || Quiet) on('chats', () => { for (const c of Object.values(S.chats)) if (c.last && shownSig[c.id]?.startsWith(`${c.last.id}|`) && shownSig[c.id] !== sigOf(c.last) && X.unreadOf(c)) messageNote(c, true).catch(() => {}); clearTimeout(soon); soon = setTimeout(() => {
    if (!S.synced) return; const keep = Object.values(S.chats).filter((c) => X.unreadOf(c)).map((c) => c.id), sig = keep.join(); if (sig === kept) return; kept = sig;
    if (Quiet) Quiet.tidy(JSON.stringify({ keep })); else Native.tidy({ keep }).catch(() => {});
  }, 700); });
  if (Quiet) return;
  on('prefs', syncReminders);
  setInterval(syncReminders, 15000);
}

const handed = new Set();
async function syncReminders() {
  for (const [id, r] of Object.entries(S.priv.reminders)) {
    const c = S.chats[r.cid];
    if (r.at <= Date.now()) {
      await setReminder(id, null);
      if (native && handed.has(id)) continue;
      const m = c && await getMessage(r.cid, id).catch(() => null);
      const text = m?.b ? previewText(m.type, m.b) : 'Open the chat to see the message.';
      if (!native) tone([[660, 0, .2], [880, .2, .3]]); // on a phone the alert itself makes the sound
      toast(`⏰ Reminder: ${text}`.slice(0, 120));
      notify(`Reminder · ${c ? titleOf(c) : 'MaxChat'}`, text, `r${id}`);
    } else if (native && !handed.has(id) && c) {
      handed.add(id);
      LocalNotifications.schedule({ notifications: [{ id: hash(`r${id}`), title: 'MaxChat reminder', body: `A message in ${titleOf(c)} needs you`, schedule: { at: new Date(r.at), allowWhileIdle: true }, extra: { cid: r.cid } }] }).catch(() => handed.delete(id));
    }
  }
}
export async function remind(cid, m, at) { await askPermission(); setReminder(m.id, { cid, at }); }
export function cancelReminder(id) { setReminder(id, null); if (native) LocalNotifications.cancel({ notifications: [{ id: hash(`r${id}`) }] }).catch(() => {}); }
const capsuled = new Set();
export function scheduleCapsule(cid, m) {
  if (!native || capsuled.has(m.id) || ms(m.unlockAt) < Date.now()) return;
  capsuled.add(m.id);
  LocalNotifications.schedule({ notifications: [{ id: hash(`c${m.id}`), title: '⏳ A time capsule just opened', body: `In your chat with ${titleOf(S.chats[cid])}`, schedule: { at: new Date(m.unlockAt), allowWhileIdle: true }, extra: { cid } }] }).catch(() => {});
}
