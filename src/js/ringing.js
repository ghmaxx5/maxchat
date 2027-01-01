// Incoming calls. On Android the phone itself rings; if MaxChat isn't on screen a call notification
// with Answer and Decline drops down, or fills the screen when the phone is locked.
import { Capacitor } from '@capacitor/core';
import { Native } from './native.js';
import { ring, stopRing, notify, askPermission, playRing, RING } from './notify.js';
import { pref, setPref } from './prefs.js';
import { snapshot } from './snapshot.js';
import { toast } from './util.js';
import { face } from './face.js';
import { Quiet, onWord } from './quiet.js';
import * as X from './data.js';
import { S } from './data.js';
import { pushNav, back } from './nav.js';
import { h, icon } from './util.js';

const native = Capacitor.isNativePlatform(), root = document.documentElement;
let wanted = 0, trying, now = null, hang = () => {};
export { face };
export const onHang = (f) => { hang = f; };

// a: { name, photo, seed, video, text, take, drop }
export function startAlert(a) {
  now = a; clearTimeout(trying);
  if (Quiet) { Quiet.ring(JSON.stringify({ ...face(a.name, a.photo, a.seed), text: a.text, video: !!a.video, tone: pref('ring', 'phone'), vibrate: pref('vibrate', true) })); return; }
  // Answer was already pressed, on the alert that opened MaxChat.
  if (wanted > Date.now()) { wanted = 0; shown().then(() => { if (now === a) a.take(); }); return; }
  if (!native) { ring('in'); notify(a.name, a.text, 'call'); return; }
  Native.ring({ tone: pref('ring', RING), vibrate: pref('vibrate', true) }).catch(() => {});
  if (document.hidden) show();
}
// Android grows the notification into the app, so the call is already in place, not animating in a second time.
function show() { root.classList.add('guard'); document.querySelectorAll('.call').forEach((e) => e.classList.add('still')); Native.incoming({ ...face(now.name, now.photo, now.seed), text: now.text, video: !!now.video, again: !!now.seen }).catch(() => {}); const el = document.querySelector('.call.incoming'); if (el) snapshot(el).then((d) => { if (now && document.hidden) Native.cover({ d }).catch(() => {}); }, () => {}); }
export function endAlert(answered) {
  if (!Quiet) stopRing(); if (!now) return;
  now = null; if (Quiet) Quiet.calm(); else if (native) Native.hush({ keep: !!answered }).catch(() => {});
}
const shown = () => (document.hidden ? new Promise((r) => document.addEventListener('visibilitychange', r, { once: true })) : Promise.resolve());

// Over the lock screen only the call shows, never the chats behind it.
const look = async () => { if (!now && !root.classList.contains('guard')) return; if (now) now.seen = true; const { locked } = await Native.seen(); root.classList.toggle('guard', locked); };
if (native) {
  document.addEventListener('visibilitychange', () => { if (!document.hidden) look().catch(() => {}); else if (now) show(); });
  addEventListener('focus', () => look().catch(() => {}));
  Native.addListener('callaction', async ({ act }) => {
    if (act === 'look') { look().catch(() => {}); return; }
    if (act === 'hang') { hang(); return; }
    if (act !== 'answer' && act !== 'decline') return;
    const a = now; if (!a) { if (act === 'answer') wanted = Date.now() + 25000; return; }
    if (act === 'decline') { a.drop(); return; }
    await shown(); if (now === a) a.take();
  });
}
if (Quiet) onWord(({ act }) => { if (act === 'decline' && now) now.drop(); });
// MaxChat was opened by a call's alert. Only the call may show over a locked screen; if it has ended by now, go back.
let due = 0;
export const expecting = () => due > Date.now();
export function openedByCall({ locked, answer }) {
  due = Date.now() + 20000;
  if (answer) wanted = Date.now() + 25000;
  if (locked) root.classList.add('guard');
  const t = Date.now() + 15000, wait = setInterval(() => { if (now || document.querySelector('.call')) clearInterval(wait); else if (Date.now() > t) { clearInterval(wait); wanted = 0; Native.hush({}).catch(() => {}); look().catch(() => {}); } }, 500);
}
// Trying a ringtone in settings: at the phone's ringtone volume, for a few seconds.
export function tryRing(k) {
  if (!native) { playRing(k); return; } if (now) return;
  clearTimeout(trying); Native.ring({ tone: k, vibrate: false }).then((r) => { if (!r.sound) toast('Your phone is on silent or vibrate.'); }).catch(() => {}); trying = setTimeout(() => { if (!now) Native.hush({}).catch(() => {}); }, 4000);
}
export const stay = () => { if (native) { Native.stay({ on: true }).catch(() => {}); reach(); } };
// Lets Google push wake this phone for my chats, and for the groups I'm in.
let heardGroups = null;
async function reach() {
  const go = async () => { if (!S.synced) return; const groups = Object.values(S.chats).filter(X.isGroup).map((c) => c.id).sort(), sig = groups.join(); if (sig === heardGroups) return; heardGroups = sig; try { await X.saveAddress((await Native.push({ groups })).token); } catch { heardGroups = null; } };
  X.on('chats', () => go()); X.on('synced', () => go()); await go();
}
// Once someone is in, ask to show notifications (after the tour, not on top of it) and stay reachable.
export function ready() {
  if (!native) return;
  const t = setInterval(async () => { if (document.querySelector('.tour, .gate, .call') || document.hidden) return; clearInterval(t); await askPermission(); stay(); setTimeout(() => askAwake().catch(() => {}), 1500); }, 1200);
}
// Phones pause background apps to save power, which holds messages and calls back until MaxChat is opened. So this step
// comes up each time MaxChat starts until it's allowed. The button goes straight to Android's own question.
async function askAwake() {
  if (document.querySelector('.overlay, .call, .keep') || (await Native.battery({})).free) return;
  let tried = false, closed = false;
  const more = h('div.kmore'), go = h('button.btn.full', { onclick: async () => { await Native.battery({ open: true }).catch(() => {}); tried = true; await look(); } }, 'Allow');
  const el = h('section.keep', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Allow MaxChat in the background' }, h('div.kin',
    h('span.kdisc', icon('battery-charging', 44)), h('h1', 'One last step'),
    h('p', 'To get messages and calls when MaxChat is closed, set its battery use to ', h('b', 'No restrictions'), '.'),
    h('ul.klist', h('li', icon('message-circle', 20), 'Messages arrive right away'), h('li', icon('phone', 20), 'Calls ring, even with the screen off'), h('li', icon('reply', 20), 'Replies from a notification go out')),
    go, h('p.khint', 'Your phone will ask you. Tap Allow.'), more));
  const look = async () => {
    if (document.hidden || closed) return;
    if ((await Native.battery({})).free) { if (!closed) { back(); toast('Done. Messages and calls will arrive on time.'); } return; }
    if (!tried || more.childElementCount) return;
    go.textContent = 'Try again';
    more.append(h('p.khint', 'Didn’t see the question? Open MaxChat’s phone settings, tap Battery, then choose Unrestricted or No restrictions.'),
      h('button.btn.ghost.full', { onclick: async () => { await Native.battery({ app: true }).catch(() => {}); await look(); } }, 'Open phone settings'), h('button.linkb', { onclick: () => back() }, 'Later, messages may come late'));
  };
  const seen = () => look().catch(() => {});
  document.addEventListener('visibilitychange', seen);
  document.getElementById('layers').append(el);
  pushNav(() => { closed = true; document.removeEventListener('visibilitychange', seen); el.classList.add('bye'); setTimeout(() => el.remove(), 260); });
  setTimeout(() => go.focus({ preventScroll: true }), 60);
}
