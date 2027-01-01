// Signing up and in with email or Google, and keeping the encryption keys locked behind a password.
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signInWithCredential, signInWithPopup, linkWithCredential, sendPasswordResetEmail, sendEmailVerification, updatePassword, reauthenticateWithCredential, reauthenticateWithPopup, GoogleAuthProvider, EmailAuthProvider } from 'firebase/auth';
import { Capacitor } from '@capacitor/core';
import { auth, EMU } from './fb.js';
import { Native } from './calls.js';
import { h, icon, fill } from './util.js';
import * as X from './data.js';

export const MIN = 8;
const WEB_CLIENT = 'YOUR_CLIENT_ID.apps.googleusercontent.com';
const native = Capacitor.isNativePlatform();
// The Google button stays hidden until Google sign-in is set up in Firebase and its web client ID is filled in above.
export const googleReady = EMU || WEB_CLIENT.endsWith('.apps.googleusercontent.com');

export const usesGoogle = (u = auth.currentUser) => !!u && !u.providerData.some((p) => p.providerId === 'password') && u.providerData.some((p) => p.providerId === 'google.com');
const guest = () => (auth.currentUser?.isAnonymous ? auth.currentUser : null);
// Someone who started without an account keeps it: the new sign-in is added to it.
const use = (cred) => (guest() ? linkWithCredential(guest(), cred) : signInWithCredential(auth, cred));

async function googleCredential() {
  if (EMU) return GoogleAuthProvider.credential(JSON.stringify({ sub: window.testGoogle || 'google-1', email: `${window.testGoogle || 'google-1'}@example.com`, email_verified: true, name: 'Hana Test' }));
  return GoogleAuthProvider.credential((await Native.google({ client: WEB_CLIENT })).token);
}
export async function google() {
  if (native || EMU) return use(await googleCredential());
  const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, p);
}
export async function signUp(mail, password) {
  const r = guest() ? await linkWithCredential(guest(), EmailAuthProvider.credential(mail, password)) : await createUserWithEmailAndPassword(auth, mail, password);
  sendEmailVerification(r.user).catch(() => {});
  return r;
}
export const signIn = (mail, password) => signInWithEmailAndPassword(auth, mail, password);
export const forgot = (mail) => sendPasswordResetEmail(auth, mail);
export const verifyAgain = () => sendEmailVerification(auth.currentUser);

// Proves it's really them before something that can't be undone.
export async function prove(password) {
  const u = auth.currentUser;
  if (!u || u.isAnonymous) return;
  if (!usesGoogle(u)) await reauthenticateWithCredential(u, EmailAuthProvider.credential(u.email, password));
  else if (native || EMU) await reauthenticateWithCredential(u, await googleCredential());
  else await reauthenticateWithPopup(u, new GoogleAuthProvider());
}
export async function changePassword(old, fresh) {
  await prove(old);
  if (!usesGoogle()) await updatePassword(auth.currentUser, fresh);
  await X.backupKeys(fresh);
}

const SAY = {
  'auth/network-request-failed': 'You seem to be offline.', unavailable: 'You seem to be offline.',
  'auth/invalid-credential': 'That email and password don’t match.', 'auth/wrong-password': 'That password didn’t work.', 'auth/user-not-found': 'That email and password don’t match.',
  'auth/user-mismatch': 'That’s a different Google account. Choose the one you signed up with.',
  'auth/email-already-in-use': 'That email already has an account. Sign in instead.', 'auth/credential-already-in-use': 'That Google account already uses MaxChat. Sign in instead.', 'auth/account-exists-with-different-credential': 'That email signs in with a password. Use email instead.',
  'auth/invalid-email': 'That email doesn’t look right.', 'auth/missing-email': 'Enter your email first.', 'auth/weak-password': `Use at least ${MIN} characters.`,
  'auth/user-disabled': 'This account has been closed.', 'auth/too-many-requests': 'Too many tries. Wait a few minutes.', 'auth/operation-not-allowed': 'This way of signing in isn’t turned on yet.',
  'auth/popup-blocked': 'Your browser blocked the Google window. Allow pop-ups and try again.', 'auth/operation-not-supported-in-this-environment': 'Google sign-in can’t open here. Use email instead.', 'auth/unauthorized-domain': 'Google sign-in can’t open here. Use email instead.',
  'no-google': 'This phone has no Google account set up. Add one in the phone’s settings, or use email.', 'google-failed': 'Google sign-in didn’t finish. Try again, or use email.',
  'permission-denied': 'The MaxChat server refused this. Try again in a minute.',
};
export const closed = (e) => /cancel|popup-closed/.test(e.code || '');
export const explain = (e) => { if (e.say) return e.say; console.error(e); return SAY[e.code] || 'Something went wrong. Try again.'; };

export function passField(label, fresh) {
  const pw = h('input.field', { type: 'password', autocomplete: fresh ? 'new-password' : 'current-password', placeholder: fresh ? `At least ${MIN} characters` : '', required: true });
  const eye = h('button.icon-btn', { type: 'button', 'aria-label': 'Show password', onclick: () => { const on = pw.type === 'password'; pw.type = on ? 'text' : 'password'; fill(eye, icon(on ? 'eye-off' : 'eye', 20)); eye.setAttribute('aria-label', on ? 'Hide password' : 'Show password'); } }, icon('eye', 20));
  const bar = h('div.strength', h('i'), h('i'), h('i'), h('i')), word = h('small.muted');
  if (fresh) pw.oninput = () => {
    const v = pw.value, kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^\w]|_/].filter((r) => r.test(v)).length, n = !v ? 0 : v.length < MIN ? 1 : v.length >= 16 || (v.length >= 12 && kinds >= 3) ? 4 : v.length >= 10 && kinds >= 3 ? 3 : 2;
    bar.dataset.n = n; word.textContent = ['', 'Too short', 'Fair. A longer one is safer.', 'Good', 'Strong'][n];
  };
  return { pw, el: [h('label.f', h('span', label), h('div.withbtn', pw, eye)), fresh && h('div.pwmeter', bar, word)] };
}
export const checkNew = (v) => { if (v.length < MIN) throw { say: `Use at least ${MIN} characters.` }; };
export const googleG = () => { const s = h('span.gg', { 'aria-hidden': 'true' }); s.innerHTML = '<svg viewBox="0 0 48 48" width="20" height="20"><path fill="#EA4335" d="M24 9.5c3.5 0 6.700 1.200 9.200 3.600l6.900-6.900C35.900 2.400 30.500 0 24 0 14.600 0 6.500 5.400 2.600 13.200l8 6.200C12.400 13.700 17.700 9.500 24 9.500z"/><path fill="#4285F4" d="M47 24.500c0-1.600-.2-3.100-.4-4.500H24v9h12.900c-.6 3-2.200 5.500-4.800 7.200l7.700 6C44.400 38 47 31.800 47 24.500z"/><path fill="#FBBC05" d="M10.500 28.600a14.500 14.500 0 0 1 0-9.200l-8-6.200a24 24 0 0 0 0 21.600l8-6.200z"/><path fill="#34A853" d="M24 48c6.500 0 11.900-2.100 15.900-5.800l-7.700-6c-2.200 1.500-4.900 2.300-8.200 2.300-6.300 0-11.600-4.200-13.500-9.900l-8 6.200C6.500 42.600 14.600 48 24 48z"/></svg>'; return s; };
