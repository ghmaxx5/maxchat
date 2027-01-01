// The opening: the logo lands, then new people agree to the terms and set up their name and photo.
import { h, icon, fill, avatar } from './util.js';
import { googleG, googleReady } from './account.js';
import { sheet } from './nav.js';
import { pickFile, prepAvatar } from './media.js';
import { Capacitor } from '@capacitor/core';
import { Native } from './calls.js';
import { applyLook } from './settings.js';
import RING from '../logo.webp';

const calm = matchMedia('(prefers-reduced-motion: reduce)'), t0 = performance.now();
export const landedAfter = (ms) => new Promise((ok) => setTimeout(ok, calm.matches ? 0 : Math.max(0, ms - (performance.now() - t0))));
const byline = () => h('div.byline', h('span', 'by'), h('b', 'MaxTech'));
// The moon slides over the sun; when it covers it, the ring lights up and becomes a speech bubble.
const mark = () => h('span.zmark', h('i.zglow'), h('i.zsun'), h('i.zmoon'), h('img.zring', { src: RING, alt: '' }), h('i.zflare'));
const native = Capacitor.isNativePlatform();
export function light(gate) { if (gate.classList.contains('lit')) return; gate.classList.add('lit'); if (native) applyLook(); }

let stage, name;
export function splash(gate) {
  name = h('div.zname', { 'aria-label': 'MaxChat' }, [...'MaxChat'].map((c, i) => h('span', { style: `--i:${i}`, 'aria-hidden': 'true' }, c)));
  stage = h('div.zstage', mark(), name);
  gate.classList.add('zopen'); fill(gate, stage, byline());
  if (native && !gate.classList.contains('lit')) Native.bars({ color: '#0a0607', light: false }).catch(() => {});
}
// Moves whatever stays on screen from its old place to its new one.
function flow(els, change) {
  const was = els.map((e) => e.getBoundingClientRect()); change();
  if (calm.matches) return;
  els.forEach((e, i) => { const n = e.getBoundingClientRect(), a = was[i]; if (a.width && n.width) e.animate([{ transform: `translate(${a.left + a.width / 2 - n.left - n.width / 2}px, ${a.top + a.height / 2 - n.top - n.height / 2}px) scale(${a.width / n.width})` }, { transform: 'none' }], { duration: 760, easing: 'cubic-bezier(.3, 1.18, .36, 1)' }); });
}

export function intro(gate, agree, signIn) {
  if (!stage?.isConnected) splash(gate);
  const m = stage.querySelector('.zmark');
  const bits = [['hourglass', 'Opens on Friday'], ['phone', 'Omar is calling'], ['lock', 'Only you two can read this'], ['circle-check', 'Hotel booked for Friday']].map(([ic, t], i) => h('span.zbit', { class: `b${i + 1}`, 'aria-hidden': 'true' }, icon(ic, 17), t));
  const panel = h('div.zpanel', h('h1', 'Private chats, plans and calls in one place'), h('p', googleReady ? 'No phone number needed. Sign up with Google or email.' : 'No phone number needed. Sign up with your email.'),
    h('button.btn.full', { type: 'button', onclick: () => { localStorage.setItem('agreed', LEGAL_DATE); agree(); } }, 'Agree and continue'),
    h('p.zlegal', 'By continuing you accept the ', h('button.linkb', { type: 'button', onclick: () => legal('terms') }, 'Terms'), ' and ', h('span', { style: 'white-space:nowrap' }, h('button.linkb', { type: 'button', onclick: () => legal('privacy') }, 'Privacy Policy'), '.')),
    h('button.linkb.center', { type: 'button', onclick: signIn }, 'I already have an account'));
  light(gate);
  flow([m, name], () => { gate.classList.add('zwelcome'); stage.append(...bits); gate.querySelector('.byline').before(panel); });
}

// The same card turns into the two ways to sign up, or to sign in.
export function join(gate, mode, { google, email, swap }) {
  if (!gate.querySelector('.zpanel')) intro(gate, () => {}, () => {});
  const fresh = mode === 'new', err = h('div.err', { role: 'alert' });
  const g = h('button.btn.full.gbtn', { type: 'button', onclick: async () => { g.disabled = true; g.classList.add('busy'); err.textContent = ''; err.textContent = await google() || ''; g.disabled = false; g.classList.remove('busy'); } }, googleG(), 'Continue with Google');
  const old = gate.querySelector('.zpanel'), was = old.getBoundingClientRect().height;
  const p = h('div.zpanel.still', h('h1', fresh ? 'Create your account' : 'Welcome back'), h('p', fresh ? 'It keeps your chats yours, even if you change phones.' : 'Sign in the way you signed up.'),
    googleReady && g, h('button.btn.full', { class: googleReady ? 'ebtn' : '', type: 'button', onclick: email }, icon('mail', 19), 'Continue with email'), err, h('button.linkb.center', { type: 'button', onclick: swap }, fresh ? 'I already have an account' : 'Create a new account'));
  const m = gate.querySelector('.zmark'), n = gate.querySelector('.zname');
  flow([m, n], () => old.replaceWith(p));
  if (calm.matches) return;
  const now = p.getBoundingClientRect().height;
  p.animate([{ height: `${was}px` }, { height: `${now}px` }], { duration: 420, easing: 'cubic-bezier(.3, 1.1, .36, 1)' });
  [...p.children].forEach((e, i) => e.animate([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: 40 + i * 45, easing: 'cubic-bezier(.2, .9, .3, 1)', fill: 'backwards' }));
}

export function profile(gate, start, given) {
  let photo = null;
  const field = h('input.field', { maxLength: 40, autocomplete: 'name', placeholder: 'Your name', 'aria-label': 'Your name', value: (given || localStorage.getItem('dtiito_user_name') || '').slice(0, 40), enterKeyHint: 'go' });
  const face = h('span.zface'), pic = h('button.zphoto', { type: 'button', 'aria-label': 'Add a photo', onclick: async () => { const f = await pickFile('image/*'); if (!f) return; try { photo = await prepAvatar(f); draw(true); } catch { err.textContent = 'That photo couldn’t be opened.'; } } }, face, h('span.zcam', icon('camera', 19)));
  const hello = h('span'), err = h('div.err', { role: 'alert' }), btn = h('button.btn.full', { type: 'submit' }, 'Start chatting');
  let shown;
  const draw = (pop) => {
    const n = field.value.trim(), key = photo ? 'photo' : n[0]?.toUpperCase() || ''; hello.textContent = n ? `Hi, I’m ${n}!` : 'Hi, I’m new here!';
    if (key === shown && !pop) return; shown = key;
    fill(face, photo || n ? avatar(n, photo, 124, 'me') : icon('user', 46));
    if (!calm.matches) face.animate([{ transform: 'scale(.72)', opacity: 0.4 }, { transform: 'none', opacity: 1 }], { duration: 420, easing: 'cubic-bezier(.3, 1.7, .4, 1)' });
  };
  field.oninput = () => { err.textContent = ''; draw(); };
  const form = h('form.zform', { onsubmit: async (e) => {
    e.preventDefault(); const n = field.value.trim();
    if (!n) { err.textContent = 'Enter your name so people know it’s you.'; field.focus(); if (!calm.matches) field.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-9px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(-4px)' }, { transform: 'none' }], { duration: 340 }); return; }
    btn.disabled = true; btn.classList.add('busy'); btn.textContent = 'Creating your keys…';
    try { await start(n, photo); } catch (x) { err.textContent = x.say; btn.disabled = false; btn.classList.remove('busy'); btn.textContent = 'Start chatting'; }
  } }, h('h1', 'How should people see you?'), h('p.muted', 'You can change this any time.'), pic, h('div.m.out.zhello', { 'aria-hidden': 'true' }, h('div.bub', h('div.txt', hello))), field, err, btn);
  light(gate); draw(); gate.classList.remove('zwelcome'); fill(gate, form, byline());
  if (!matchMedia('(pointer: coarse)').matches) field.focus({ preventScroll: true });
}

// ---- terms and privacy
export const LEGAL_DATE = '2026-12-31';
const TERMS = [
  ['Using MaxChat', 'MaxChat is a messaging app by MaxTech. You need to be at least 13, or older if your country requires it. By using it you agree to these terms.'],
  ['Your account', 'You sign up with Google or an email address, not a phone number. Your chats are locked with a password only you know. We can help you back into your account, but if you forget that password we can’t open your older chats.'],
  ['Be decent', 'Don’t use MaxChat to break the law, threaten or harass people, send spam, spread malware, share sexual content involving children, or pretend to be someone else. You can report a person, message, group or status, and we can restrict or close accounts that do. If that happens to you, you can appeal once in the app.'],
  ['Your content', 'What you send stays yours. You’re responsible for it and for having the right to share it. People you send things to can keep or copy them, even after they disappear from the chat.'],
  ['Calls and emergencies', 'MaxChat can’t call emergency services. Calls need a good connection and may not work on every network.'],
  ['The service', 'We work to keep MaxChat running well, but it is provided as it is, without a guarantee that it will always be available or free of faults. Features may change.'],
  ['Changes', 'If we change these terms in a way that matters, we’ll tell you in the app before the change applies.'],
];
const PRIVACY = [
  ['What we can’t see', 'Messages, photos, voice notes, files, polls and group names are encrypted on your device. Only the people in the chat can open them. If you chat with someone still on the first version of MaxChat, those messages aren’t encrypted until they update.'],
  ['What we store', 'Your email address, name, photo, about text and MID (Max ID). Other people in MaxChat can’t see your email. We also store your public encryption key, when you were last online, who is in your chats, and when messages were sent, delivered and read. Votes, reactions and typing status are stored so they can be shown to others. Encrypted messages are kept until they are deleted or expire.'],
  ['Reports', 'If you report someone, MaxTech gets your report, your account name, and the messages shown in the report, which are sent unencrypted so we can read them. Nothing else from the chat is sent, and the other person isn’t told.'],
  ['What you control', 'You can hide your last seen and read receipts, choose who sees your status, block people, and lock the app with a PIN.'],
  ['Permissions', 'The camera, microphone, photos and location are used only when you choose to send something or make a call. Your location is never tracked. Opening a shared location shows it on Google Maps.'],
  ['Calls', 'Calls are encrypted and usually connect directly between devices, so the other person’s device can see your internet address.'],
  ['Who helps us run it', 'MaxChat stores its data with Google Firebase, which may process it in other countries. We don’t show ads, sell your data or use tracking tools.'],
  ['Deleting your data', 'Delete your account in the You tab to remove your profile. Messages you already sent stay with the people who received them.'],
  ['Questions', 'Contact MaxTech through the page where you got MaxChat.'],
];
export function legal(which) {
  const list = which === 'terms' ? TERMS : PRIVACY;
  sheet(which === 'terms' ? 'Terms' : 'Privacy Policy', [h('p.muted.small', 'Last updated 1 January 2027'), list.map(([t, x]) => h('section.zdoc', h('h3', t), h('p', x)))], { cls: 'page' });
}
