// What MaxTech decided about this account: a warning, limits for a while, or a ban, each with its own message.
// The server refuses the same things (see firestore.rules), so this only has to explain it.
import { collection, doc, limit, onSnapshot, orderBy, query, serverTimestamp, updateDoc } from 'firebase/firestore';
import { db } from './fb.js';
import * as X from './data.js';
import { S } from './data.js';
import { h, icon, fill, toast, when } from './util.js';
import { sheet, back, confirmBox } from './nav.js';

export const LIMITS = { msg: ['Messages', 'Can’t send messages, photos or files'], new: ['New chats', 'Can’t start new chats or groups'], call: ['Calls', 'Can’t start or join calls'], status: ['Status', 'Can’t post statuses'] };
const ms = (t) => t?.toMillis?.() ?? 0;
export const active = (b) => !!b && b.level !== 'warn' && (!b.until || ms(b.until) > Date.now());
export const untilText = (b) => (b.until ? `Until ${when(ms(b.until)).replace('Today, ', 'today at ').replace('Tomorrow, ', 'tomorrow at ')}` : 'Permanently');
// How long a warning counts against an account.
export const FRESH = 90 * 864e5;
let wall = null, timer = 0;
export const banned = () => active(S.ban) && S.ban.level === 'ban';
// Throws with a clear reason before the server would refuse.
X.guards.push((what) => { const b = S.ban; if (active(b) && (b.level === 'ban' || b.limits?.includes(what))) throw new Error(b.level === 'ban' ? 'Your account is banned.' : `${LIMITS[what][0]} ${what === 'status' ? 'is' : 'are'} off for your account. ${untilText(b)}.`); });

export const words = (b) => b.msg && h('blockquote.from', h('small', 'Message from MaxTech'), h('p', b.msg));
// One appeal for each ban or limit. The server takes only the first, and keeps it even if MaxTech changes the decision.
export function appealBox(b) {
  const el = h('div.appeal');
  const sent = (text) => fill(el, h('blockquote.from', h('small', 'Your appeal'), h('p', text)), h('p.astate', icon('hourglass', 17), 'Waiting for MaxTech. You’ll see the answer here.'));
  const ask = () => fill(el, h('button.btn.full', { onclick: write }, 'Appeal this decision'), h('p.muted.small', 'You can appeal once.'));
  function write() {
    const text = h('textarea.field', { rows: 4, maxLength: 1000, placeholder: 'Why should this decision change?', 'aria-label': 'Your appeal', oninput: () => { err.textContent = ''; } }), err = h('div.err', { role: 'alert' });
    const go = h('button.btn.full', { onclick: async () => {
      const t = text.value.trim(); if (t.length < 10) { err.textContent = 'Write a little more, so MaxTech can understand.'; return; }
      if (!navigator.onLine) { err.textContent = 'You’re offline. Try again when you’re connected.'; return; }
      go.disabled = true; err.textContent = '';
      try { await updateDoc(doc(db, 'bans', S.me), { appeal: t, appealAt: serverTimestamp() }); sent(t); } catch { err.textContent = 'Couldn’t send your appeal. Check your connection and try again.'; go.disabled = false; }
    } }, 'Send appeal');
    fill(el, text, h('p.muted.small', 'You can send this once, so include everything that matters.'), err, go, h('button.btn.ghost.full', { onclick: ask }, 'Cancel')); text.focus();
  }
  if (b.answer !== undefined && b.appeal) fill(el, h('blockquote.from', h('small', 'Answer to your appeal'), h('p', b.answer || 'MaxTech looked at your appeal and the decision stays.')));
  else if (b.appeal) sent(b.appeal); else ask();
  return el;
}
function show() {
  clearTimeout(timer); const b = S.ban, on = active(b);
  if (on && b.until) timer = setTimeout(() => { show(); X.emit('ban'); }, Math.min(ms(b.until) - Date.now() + 1000, 864e5));
  if (on && b.level === 'ban') {
    if (!wall) { wall = h('div.gate.banned', { role: 'alertdialog', 'aria-label': 'Your account is banned' }); document.body.append(wall); document.body.classList.add('gated'); }
    fill(wall, h('div.in', h('span.mark', icon('ban', 38)), h('h1', b.until ? 'Your account is banned for now' : 'Your account is banned'), h('p.muted', b.until ? `${untilText(b)}. After that you can use MaxChat again.` : 'You can’t use MaxChat with this account anymore.'), words(b),
      appealBox(b),
      h('button.btn.ghost', { onclick: async () => { if (confirm('Log out of this account? Your chats are removed from this device.')) await X.logOut().catch((e) => toast(e.message)); } }, 'Log out')));
  } else if (wall) { wall.remove(); wall = null; document.body.classList.remove('gated'); if (!on && b?.level !== 'warn') toast('Your account is active again.'); }
  const key = `${b?.level}${ms(b?.at)}`;
  if (b?.msg && b.level === 'warn' && localStorage.getItem('seenword') !== key) { localStorage.setItem('seenword', key); sheet('A message from MaxTech', [words(b), h('button.btn.full', { style: 'margin-top:18px', onclick: () => back() }, 'I understand')]); }
}
export const limitBar = (open) => { const b = S.ban; return active(b) && b.level === 'limit' && h('button.limited', { onclick: open }, icon('shield-alert', 18), h('span.grow', h('b', 'Your account is limited'), h('small', b.appeal ? (b.answer !== undefined ? 'Your appeal was answered. Tap to read it.' : 'Your appeal is waiting for an answer.') : `${untilText(b)}. Tap to see why.`)), icon('chevron-right', 18)); };
export function watchBan() {
  onSnapshot(doc(db, 'bans', S.me), (s) => { S.ban = s.exists() ? s.data() : null; if (!S.quiet) show(); X.emit('ban'); }, () => {});
  if (!S.quiet) onSnapshot(query(collection(db, 'bans', S.me, 'log'), orderBy('at', 'desc'), limit(30)), (s) => { S.banLog = s.docs.map((d) => d.data({ serverTimestamps: 'estimate' })); X.emit('ban'); }, () => {});
}
