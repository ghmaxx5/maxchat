// Start-up: look, sign-in, keys, then the app.
import { onAuthStateChanged } from 'firebase/auth';
import { disableNetwork, enableNetwork } from 'firebase/firestore';
import { auth, db, EMU } from './fb.js';
import * as X from './data.js';
import { S } from './data.js';
import { h, fill, toast, brand } from './util.js';
import { mountHome, addPerson } from './home.js';
import { openChat } from './chat.js';
import { initNotify } from './notify.js';
import { listenCalls, Native } from './calls.js';
import { ready, openedByCall } from './ringing.js';
import { Quiet, runQuietly, reconnect } from './quiet.js';
import { watchBan } from './sanction.js';
import { watchReports } from './moderate.js';
import { resumeUploads, allSent } from './composer.js';
import { watchUpdates } from './update.js';
import { Capacitor } from '@capacitor/core';
import { applyLook } from './settings.js';
import { askPin, applySecure } from './lock.js';
import { splash, intro, join, profile, landedAfter, light } from './welcome.js';
import * as A from './account.js';
import { explain } from './account.js';
import { iconBtn } from './util.js';
import { confirmBox } from './nav.js';
import { openTour } from './tour.js';
import { startLater } from './extras.js';
import { watchRooms, inRoom } from './gcall.js';
import { inCall } from './calls.js';
import { pref, applySize } from './prefs.js';

performance.mark('start'); applyLook(); applySize(); applySecure();
if (Capacitor.isNativePlatform()) X.on('dark', (on) => (on ? Native.bars({ color: '#150d10', light: false }).catch(() => {}) : applyLook()));
let started = false, setup = null;
const gate = h('div.gate');
// On Android the start picture stays until there is something to see.
const reveal = (home) => { if (Capacitor.isNativePlatform()) requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { performance.mark('reveal'); Native.shown({ home }).catch(() => {}); }, 60))); };
// The opening plays until someone is in. After that, MaxChat goes straight to the chats.
const been = !!(localStorage.getItem('in') || localStorage.getItem('tour'));
document.body.append(gate); if (been) { gate.classList.add('lit'); fill(gate, h('div.in.waiting', brand())); } else { splash(gate); reveal(false); }
const remember = () => { const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(); if (bg) localStorage.setItem('in', bg); };
document.documentElement.classList.toggle('lite', /Android/i.test(navigator.userAgent));
requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('boot')?.remove()));

const form = (title, text, fields, label, submit, { extra, goBack } = {}) => {
  const err = h('div.err', { role: 'alert' }), btn = h('button.btn.full', { type: 'submit' }, label);
  light(gate); gate.classList.remove('zwelcome');
  const el = h('form.aform', { class: goBack ? 'hasback' : '', onsubmit: async (e) => { e.preventDefault(); btn.disabled = true; btn.classList.add('busy'); err.textContent = ''; try { await submit(); } catch (x) { if (!A.closed(x)) err.textContent = explain(x); } btn.disabled = false; btn.classList.remove('busy'); } }, goBack && iconBtn('arrow-left', 'Back', goBack, 'zback'), brand(), h('h1', title), h('p.muted', text), fields, err, btn, extra);
  fill(gate, el); el.err = err; el.addEventListener('input', () => { err.textContent = ''; });
  if (!matchMedia('(pointer: coarse)').matches) el.querySelector('input')?.focus({ preventScroll: true });
  return el;
};
let entering = null, password = null, oldUser = false;
const settled = async () => { if (!started) await (entering || enter(auth.currentUser)); };
async function welcome() { if (Capacitor.isNativePlatform()) Native.stay({ on: false }).catch(() => {}); if (been) { localStorage.removeItem('in'); gate.classList.remove('lit'); splash(gate); reveal(false); await new Promise((r) => setTimeout(r, 2000)); } else await landedAfter(2000); document.body.classList.add('first'); start(); }
// Everyone signs up with Google or an email, so nobody can lose an account by losing a phone.
const start = () => { splash(gate); intro(gate, () => methods('new'), () => methods('in')); };
const methods = (mode) => join(gate, mode, {
  google: async () => { try { await A.google(); if (oldUser) await enter(auth.currentUser); else await settled(); } catch (e) { if (A.closed(e)) return ''; return explain(e); } return ''; },
  email: () => (mode === 'new' ? emailUp() : emailIn()), swap: () => methods(mode === 'new' ? 'in' : 'new'),
});
const mailField = (v) => h('input.field', { type: 'email', autocomplete: 'email', inputMode: 'email', placeholder: 'you@example.com', required: true, value: v || '' });
function emailUp(v) {
  const mail = mailField(v), p = A.passField('Password', true);
  form('Sign up with email', 'Your password also locks your chats, so pick one you’ll remember.', [h('label.f', h('span', 'Email'), mail), p.el], 'Create account', async () => {
    A.checkNew(p.pw.value); password = p.pw.value;
    try { await A.signUp(mail.value.trim(), password); } catch (e) { password = null; throw e; }
    if (oldUser) await enter(auth.currentUser); else await settled();
  }, { goBack: () => { splash(gate); methods('new'); }, extra: h('button.linkb.center.wide', { type: 'button', onclick: () => emailIn(mail.value) }, 'I already have an account') });
}
function emailIn(v) {
  const mail = mailField(v), p = A.passField('Password');
  const el = form('Welcome back', 'Sign in with your email and password.', [h('label.f', h('span', 'Email'), mail), p.el, h('button.linkb.forgot', { type: 'button', onclick: async () => {
    el.err.textContent = '';
    try { await A.forgot(mail.value.trim()); toast('If that email has an account, a reset link is on its way.'); } catch (e) { el.err.textContent = explain(e); }
  } }, 'Forgot password?')], 'Sign in', async () => { password = p.pw.value; try { await A.signIn(mail.value.trim(), password); } catch (e) { password = null; throw e; } await settled(); }, { goBack: () => { splash(gate); methods('in'); }, extra: h('button.linkb.center.wide', { type: 'button', onclick: () => emailUp(mail.value) }, 'Create a new account') });
}
// New phone: the keys are locked with the password they chose before.
function unlockKeys(user) {
  const p = A.passField(A.usesGoogle(user) ? 'Backup password' : 'Previous password');
  form('Unlock your chats', A.usesGoogle(user) ? 'Enter the backup password you chose when you signed up.' : 'Your chats are still locked with your previous password. Enter it to open them.', p.el, 'Unlock', async () => {
    try { await X.restoreKeys(p.pw.value); } catch (e) { if (e.code === 'unavailable') throw e; throw { say: 'That password didn’t work.' }; }
    if (password && password !== p.pw.value) relock = password;
    password = p.pw.value; await enter(user);
  }, { extra: h('button.linkb.center.wide', { type: 'button', onclick: async () => {
    if (!await confirmBox('Start fresh?', 'You keep your account, MID and chats list, but messages from before now can’t be opened on this device. This can’t be undone.', 'Start fresh', true)) return;
    try { await X.freshKeys(); await enter(user); } catch (e) { toast(explain(e)); }
  } }, 'I forgot it') });
}
let relock = null, returning = false;
// Google has no password to lock the keys with, so they choose one.
const protect = () => new Promise((done) => {
  const p = A.passField('Backup password', true);
  form('Protect your chats', 'Only you can open your chats. Pick a password to bring them back on a new phone. We can’t reset it for you.', p.el, 'Continue', async () => { A.checkNew(p.pw.value); await X.backupKeys(p.pw.value); done(); });
});
async function enter(user) {
  if (started) return;
  if (user.isAnonymous && !EMU) { oldUser = true; await landedAfter(2000); document.body.classList.add('first'); splash(gate); methods('new'); return; }
  performance.mark('user'); const r = await X.loadAccount(user, setup?.name, setup?.photo);
  if (r === 'new') {
    await landedAfter(2000);
    profile(gate, async (name, photo) => { setup = { name, photo }; try { await enter(user); } catch (x) { throw { say: explain(x) }; } }, user.displayName);
    return;
  }
  if (r === 'need-password') {
    returning = true;
    if (password) { try { await X.restoreKeys(password); return enter(user); } catch { /* the reset password doesn't open the old lock */ } }
    unlockKeys(user); return;
  }
  if (!user.isAnonymous) {
    const lock = relock || password;
    if (relock || !await X.keysSafe().catch(() => true)) { if (lock) await X.backupKeys(lock); else if (A.usesGoogle(user)) await protect(); }
  }
  if (started) return; performance.mark('entered');
  started = true; password = relock = null;
  // Opened by a call: show it at once. If MaxChat is locked, the chats stay behind the lock while you talk.
  // Woken behind another app: the old connection may have died while the phone slept.
  if (Capacitor.isNativePlatform()) Native.addListener('callaction', ({ act }) => { if (act === 'net' && document.hidden && !inCall() && !inRoom()) reconnect(); });
  const how = Capacitor.isNativePlatform() ? await Native.launch().catch(() => ({})) : {};
  if (how.call) { openedByCall(how); askPin(); } else await askPin();
  mountHome(); initNotify(openChat); X.startListeners(); watchBan(); listenCalls(); watchRooms(); startLater(); X.waitFor(() => S.synced, 600000).then(() => { watchReports(); watchUpdates(); return resumeUploads(); }).then(allSent).then(X.wakeLate).catch(() => {});
  X.on('error', (e) => toast(explain(e)));
  X.on('unsent', ({ cid, t }) => {
    const box = S.open === cid && document.querySelector('textarea[aria-label="Message"]');
    if (box && !box.value) { box.value = t; box.dispatchEvent(new Event('input')); } else if (!localStorage.getItem(`draft:${cid}`)) { localStorage.setItem(`draft:${cid}`, t); X.emit('chats'); }
  });
  X.on('keychange', (uid) => { const cid = X.dmId(uid); if (S.chats[cid]) toast(`${X.nameOf(uid)}’s security code changed. Check it in chat details.`); });
  if (!been && !how.call && !how.cid) await landedAfter(1300);
  remember(); performance.mark('home');
  if (how.cid) X.waitFor(() => S.chats[how.cid], 15000).then(() => openChat(how.cid), () => {});
  document.body.classList.remove('first'); light(gate); if (been) gate.remove(); else { gate.classList.add('bye'); setTimeout(() => gate.remove(), 460); }
  const draw = () => reveal(true); X.waitFor(() => S.ready && !document.querySelector(".skel"), 2500).then(draw, draw);
  X.waitFor(() => S.synced, 20000).then(() => { X.migrateFriends(); if (new URLSearchParams(location.search).get('add')) addPerson(); }).catch(() => {});
  if (!localStorage.getItem('tour') && !returning) openTour(S.profile.autoUserId);
  ready(); X.presence(true);
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => { const on = document.visibilityState === 'visible'; X.presence(on); if (!on) { hiddenAt = Date.now(); remember(); } else if (Date.now() - hiddenAt > pref('lockAfter', 60000)) askPin(); });
  addEventListener('pagehide', () => X.presence(false));
  setInterval(() => { if (document.visibilityState === 'visible') X.presence(true); }, 100000);
}
if (Quiet) runQuietly(() => { initNotify(() => {}); X.startListeners(); watchBan(); listenCalls(); watchRooms(); startLater(); X.waitFor(() => S.synced, 600000).then(resumeUploads).then(allSent).then(() => { X.wakeLate(); Quiet.settled(); }).catch(() => {}); });
else onAuthStateChanged(auth, async (user) => {
  if (!user) { if (!started) welcome(); return; }
  try { await (entering = enter(user)); } catch (e) {
    form('Couldn’t open MaxChat', explain(e), null, 'Try again', () => enter(user));
  }
});
if (EMU) window.MC = { X, S, auth, openChat, net: (on) => (on ? enableNetwork(db) : disableNetwork(db)) };
