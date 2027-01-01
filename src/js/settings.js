// The You tab: profile, look, privacy, saved items, account backup, app lock.
import * as A from './account.js';
import { auth } from './fb.js';
import * as X from './data.js';
import { S } from './data.js';
import { h, icon, fill, toast, avatar, copyText, futureLabel, when, buzz, bytes } from './util.js';
import { setSilk, warmSilk } from './silk.js';
import { previewLine } from './view.js';
import { back, confirmBox } from './nav.js';
import { Capacitor } from '@capacitor/core';
import { Native } from './calls.js';
import { eclipseSwitch } from './eclipse.js';
import { row, group, toggle, flip, choice, page } from './ui.js';
import { lockPage } from './lock.js';
import { pickFile, prepAvatar } from './media.js';
import { shareId } from './home.js';
import { openChat } from './chat.js';
import { tryRing } from './ringing.js';
import { openStanding, standing } from './standing.js';
import { openModeration, modSummary } from './moderate.js';
import { announce, openUpdate } from './update.js';
import { cancelReminder, TONES, TONE, RINGS, RING, tryTone } from './notify.js';
import { pref, setPref, applySize } from './prefs.js';
import { openTour } from './tour.js';
import { whoSheet, mutedSheet } from './status.js';

const native = Capacitor.isNativePlatform();
const ACCENTS = { persimmon: '#c2410c', cobalt: '#2352c8', forest: '#1f7a4d', plum: '#8a2f6b', graphite: '#3b4754' };
// Listed only while the phone still holds MaxChat back to save power.
const needs = { battery: false };
async function checkNeeds() {
  const b = !(await Native.battery({})).free;
  if (b !== needs.battery) { needs.battery = b; X.emit('prefs'); }
}
if (native && !window.MaxQuiet) { X.on('synced', () => checkNeeds().catch(() => {})); document.addEventListener('visibilitychange', () => { if (!document.hidden && S.me) checkNeeds().catch(() => {}); }); }
export function applyLook() {
  const dark = matchMedia('(prefers-color-scheme: dark)').matches, t = localStorage.getItem('theme') || 'auto', a = localStorage.getItem('accent') || 'persimmon', el = document.documentElement;
  // Eclipse is the dark look taken all the way to black, with its own backdrop.
  el.dataset.theme = t === 'light' || (t === 'auto' && !dark) ? 'light' : 'dark'; el.classList.toggle('eclipse', t === 'eclipse'); el.dataset.accent = a;
  document.querySelector('meta[name=theme-color]').content = { eclipse: '#000000', dark: '#0a0a0c', light: '#e9e6e4' }[themeNow()];
  setSilk(themeNow(), a);
  if (Capacitor.isNativePlatform()) Native.bars({ color: document.querySelector('meta[name=theme-color]').content, light: el.dataset.theme === 'light' }).catch(() => {});
}
const themeNow = () => (document.documentElement.classList.contains('eclipse') ? 'eclipse' : document.documentElement.dataset.theme);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyLook);
const SIZES = [[0.9, 'Small'], [1, 'Medium'], [1.15, 'Large'], [1.32, 'Extra large']];
const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`, mins = (t) => { const [a, b] = String(t).split(':').map(Number); return a * 60 + b; };
const nice = (m) => new Date(2020, 0, 1, Math.floor(m / 60), m % 60).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
// A 24-hour dial: drag the moon and the sun to set when it's quiet.
function dial(from, to, onchange) {
  const NS = 'http://www.w3.org/2000/svg', R = 104, C = 140, at = (m, r = R) => { const a = m / 1440 * 2 * Math.PI - Math.PI / 2; return [C + r * Math.cos(a), C + r * Math.sin(a)]; };
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '0 0 280 280'); svg.setAttribute('aria-hidden', 'true');
  const add = (tag, cls, attrs = {}) => { const e = document.createElementNS(NS, tag); e.setAttribute('class', cls); for (const k in attrs) e.setAttribute(k, attrs[k]); svg.append(e); return e; };
  add('circle', 'track', { cx: C, cy: C, r: R });
  for (let i = 0; i < 24; i++) { const [x1, y1] = at(i * 60, 78), [x2, y2] = at(i * 60, i % 6 ? 74 : 70); add('line', 'tickm', { x1, y1, x2, y2 }); }
  [['12a', 0], ['6a', 360], ['12p', 720], ['6p', 1080]].forEach(([t, m]) => { const [x, y] = at(m, 56); add('text', 'tickt', { x, y: y + 4 }).textContent = t; });
  const arc = add('path', 'arc'), mid = h('div.dialmid', h('strong'), h('span', 'of quiet')), el = h('div.dial', svg, mid);
  const v = { from: mins(from), to: mins(to) };
  const knob = (k, ic, label) => {
    const b = h('button.dknob', { type: 'button', class: k, role: 'slider', 'aria-label': label, 'aria-valuemin': 0, 'aria-valuemax': 1435 }, icon(ic, 20)); let on = false;
    b.onpointerdown = (e) => { on = true; b.setPointerCapture(e.pointerId); e.preventDefault(); };
    b.onpointermove = (e) => { if (!on) return; const r = el.getBoundingClientRect(), a = Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) + Math.PI / 2, m = Math.round(((a / (2 * Math.PI) + 1) % 1) * 96) % 96 * 15; if (m !== v[k] && m !== v[k === 'from' ? 'to' : 'from']) { v[k] = m; buzz(4); put(); } };
    b.onpointerup = b.onpointercancel = () => { on = false; };
    b.onkeydown = (e) => { const d = { ArrowRight: 15, ArrowUp: 15, ArrowLeft: -15, ArrowDown: -15 }[e.key]; if (!d) return; e.preventDefault(); const m = (v[k] + d + 1440) % 1440; if (m !== v[k === 'from' ? 'to' : 'from']) { v[k] = m; put(); } };
    el.append(b); return b;
  };
  const kf = knob('from', 'moon', 'Quiet from'), kt = knob('to', 'sun', 'Quiet until');
  const put = () => {
    const len = (v.to - v.from + 1440) % 1440, [x1, y1] = at(v.from), [x2, y2] = at(v.to); arc.setAttribute('d', `M${x1} ${y1}A${R} ${R} 0 ${len > 720 ? 1 : 0} 1 ${x2} ${y2}`);
    for (const [b, x, y, m] of [[kf, x1, y1, v.from], [kt, x2, y2, v.to]]) { b.style.left = `${x / 2.8}%`; b.style.top = `${y / 2.8}%`; b.setAttribute('aria-valuenow', m); b.setAttribute('aria-valuetext', nice(m)); }
    mid.firstChild.textContent = `${Math.floor(len / 60)} h${len % 60 ? ` ${len % 60} m` : ''}`; onchange(v);
  };
  put(); return el;
}
function quietHours() {
  const q = pref('quiet', { on: false, from: '22:00', to: '07:00' }), a = h('b'), b = h('b'), wrap = h('div.quiet-set', { class: q.on ? 'on' : '' });
  const save = () => { setPref('quiet', q); };
  const d = dial(q.from || '22:00', q.to || '07:00', (v) => { q.from = hm(v.from); q.to = hm(v.to); a.textContent = nice(v.from); b.textContent = nice(v.to); save(); });
  fill(wrap, d, h('div.qtimes', h('div', icon('moon', 18), h('span', h('small', 'From'), a)), h('div', icon('sun', 18), h('span', h('small', 'Until'), b))));
  page('Quiet hours', null, null, [group('', h('label.set', icon('moon-star'), h('span.grow', h('b', 'Quiet hours'), h('small', 'New messages arrive silently. Calls still ring.')), h('input.switch', { type: 'checkbox', checked: q.on, onchange: (e) => { q.on = e.target.checked; wrap.classList.toggle('on', q.on); save(); } }))), wrap, h('p.muted.small.center', 'Drag the moon and the sun to set the times.')], { onclose: () => X.emit('profile') });
}
function sounds(title, ic, key, d, set, play) {
  const box = h('div.set-group'), draw = (playing) => fill(box, Object.entries(set).map(([k, [l]]) => h('button.set', { role: 'radio', 'aria-checked': String(pref(key, d) === k), onclick: () => { setPref(key, k); play(k); draw(k); X.emit('profile'); } }, h('span.radio', { class: pref(key, d) === k ? 'on' : '' }), h('b.grow', l), k !== 'none' && h('span.eq', { class: playing === k ? 'go' : '', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i')))));
  draw(); page(title, ic, 'Tap one to hear it and use it.', box);
}
function textSize() {
  const tabs = h('div.sizes'), draw = () => fill(tabs, SIZES.map(([v, l], i) => h('button', { class: pref('size', 1) === v ? 'on' : '', 'aria-pressed': String(pref('size', 1) === v), onclick: () => { setPref('size', v); applySize(); draw(); X.emit('profile'); } }, h('b', { style: `font-size:${15 + i * 6}px` }, 'A'), h('small', l)))); draw();
  page('Text size', null, null, [sample(), tabs]);
}
// A tiny chat that shows the current look.
const sample = () => h('div.sample.wall-silk', { 'aria-hidden': 'true' }, h('div.sb', h('span.txt', 'Did you book the train?')), h('div.sb.me', h('span.txt', 'Yes! Window seats, 9:40 😎')), h('div.sb', h('span.txt', 'You’re the best')));
function blockedList() {
  const list = Object.values(S.chats).filter(X.blockedByMe);
  page('Blocked people', null, null, list.length ? list.map((c) => { const el = h('div.item', avatar(X.titleOf(c), X.photoOf(c), 44, X.peerOf(c)), h('b.grow.ellip', X.titleOf(c)), h('button.btn.ghost.sm', { onclick: async () => { try { await X.block(c.id, false); el.remove(); toast('Unblocked'); } catch { toast('Couldn’t unblock. Check your connection.'); } } }, 'Unblock')); return el; }) : h('p.muted', 'You haven’t blocked anyone. You can block someone from their chat details.'));
}
async function storage() {
  const e = await navigator.storage?.estimate?.().catch(() => null), used = e?.usage || 0, all = e?.quota || 0, pc = all ? Math.min(100, used / all * 100) : 0;
  page('Storage', null, null, [h('div.gauge', { style: `--p:${Math.max(2, pc)}` }, h('div', h('strong', bytes(used)), h('span', 'used by MaxChat'))), all > 0 && h('p.muted.center', { style: 'margin-bottom:16px' }, `${bytes(all - used)} more available to it on this device`),
    group('What’s kept here', h('div.set', icon('message-circle'), h('span.grow', h('b', 'Messages'), h('small', 'So you can read chats offline'))), h('div.set', icon('images'), h('span.grow', h('b', 'Photos, voice notes and files'), h('small', 'Ones you’ve opened, still encrypted')))),
    h('button.btn.full', { style: 'margin-top:18px', onclick: async (ev) => { const b = ev.currentTarget; if (!await confirmBox('Free up space?', 'The saved copies on this device are removed. Your chats stay in your account and load again when you open them.', 'Free up')) return; b.disabled = true; try { await X.freeSpace(); } catch (x) { toast(x.message); b.disabled = false; } } }, 'Free up space')]);
}
function removeAccount() {
  const asks = !auth.currentUser.isAnonymous && !A.usesGoogle(), pw = h('input.field', { type: 'password', autocomplete: 'current-password' }), word = h('input.field', { placeholder: 'DELETE', autocapitalize: 'characters', autocomplete: 'off' }), err = h('div.err', { role: 'alert' }), btn = h('button.btn.danger.full', 'Delete my account');
  btn.onclick = async () => {
    if (word.value.trim().toUpperCase() !== 'DELETE') { err.textContent = 'Type DELETE to confirm.'; return; }
    btn.disabled = true; err.textContent = '';
    try { await A.prove(pw.value); await X.deleteAccount(); } catch (e) { if (!A.closed(e)) err.textContent = /password|invalid-credential/.test(e.code || '') ? 'That password didn’t work.' : e.code === 'auth/user-mismatch' ? A.explain(e) : 'Couldn’t delete the account. Check your connection and try again.'; btn.disabled = false; }
  };
  page('Delete account', 'user-x', null, [h('p', { style: 'margin-bottom:14px' }, 'Your profile, MID, statuses, call log, settings and keys are deleted, and you leave your groups. This can’t be undone. Messages you already sent stay with the people you sent them to.'), asks && h('label.f', h('span', 'Your password'), pw), h('label.f', h('span', 'Type DELETE to confirm'), word), err, btn]);
}

export function youTab() {
  const p = S.profile; if (!p) return h('div.spin');
  const who = X.statusWho(), hushed = X.contacts().filter(X.statusMuted).length, q = pref('quiet', { on: false }), blocked = Object.values(S.chats).filter(X.blockedByMe);
  const st = standing(), status = row('shield-check', 'Account status', st.sub, openStanding); status.classList.add('strow'); status.style.setProperty('--st', st.color);
  return [
    h('div.idcard', h('div.row', { style: 'gap:16px' }, h('button', { onclick: editProfile, 'aria-label': 'Edit profile' }, avatar(p.name, p.avatar, 76, S.me)), h('div.grow', h('h2.ellip', p.name), h('small', p.bio))),
      h('div.row', h('div.grow', h('small', 'Your MID (Max ID)'), h('span.code', p.autoUserId)), h('button.btn.sm', { onclick: () => copyText(p.autoUserId, 'MID copied'), 'aria-label': 'Copy MID' }, icon('copy', 17)), h('button.btn.sm', { onclick: shareId }, icon('share-2', 17), 'Invite'))),
    S.update && group('', row('download', `Update to ${S.update.name}`, 'A new version is ready', openUpdate)),
    group('', row('pencil', 'Edit profile', 'Name, photo and about', editProfile),
      row('key-round', 'Your account', auth.currentUser?.email || 'Email, password and log out', backup), status, row('palette', 'Theme and colour', 'Match your phone, or pick your own', look)),
    S.mod?.ok && group('MaxTech', row('shield-alert', 'Moderation', modSummary(), openModeration), row('megaphone', 'Send an update', 'Offer a new version to everyone', announce)),
    group('Saved', row('star', 'Starred messages', null, starred), row('alarm-clock', 'Reminders', `${Object.keys(S.priv.reminders).length} waiting`, reminders)),
    group('Chats', row('type', 'Text size', SIZES.find((x) => x[0] === pref('size', 1))?.[1], textSize), flip('keyboard', 'Enter key sends', 'If off, Enter starts a new line', 'enter', !matchMedia('(pointer: coarse)').matches), flip('party-popper', 'Celebration effects', 'Confetti and hearts for special messages', 'party', true)),
    group('Sounds and alerts', row('music', 'Message sound', TONES[pref('tone', TONE)]?.[0], () => sounds('Message sound', 'music', 'tone', TONE, TONES, tryTone)), row('phone-call', 'Ringtone', RINGS[pref('ring', RING)]?.[0], () => sounds('Ringtone', 'phone-call', 'ring', RING, RINGS, tryRing)), flip('vibrate', 'Vibration', 'For messages, calls and taps', 'vibrate', true),
      needs.battery && row('battery-charging', 'Get messages on time', 'Let MaxChat run while your phone saves battery', () => Native.battery({ open: true })),
      row('moon-star', 'Quiet hours', q.on ? `On, ${q.from} to ${q.to}` : 'Off', quietHours)),
    group('Privacy', toggle('eye', 'Last seen and online', 'If off, others can’t see when you’re here', 'lastSeen', () => setTimeout(() => X.presence(true), 400)), toggle('check-check', 'Read receipts', 'If off, others can’t see you’ve read their messages', 'receipts'), toggle('pencil', 'Typing indicator', 'If off, others can’t see you typing', 'typing'),
      row('ban', 'Blocked people', blocked.length ? `${blocked.length} blocked` : 'Nobody', blockedList), row('lock', 'App lock', 'PIN, fingerprint and when it locks', lockPage)),
    group('Status', row('eye', 'Who can see my status', { all: 'All contacts', except: `All except ${who.except.length}`, only: `Only ${who.only.length} ${who.only.length === 1 ? 'person' : 'people'}` }[who.mode], () => whoSheet()), toggle('check-check', 'Status views', 'If off, others can’t see you viewed theirs', 'statusViews'), row('bell-off', 'Muted statuses', hushed ? `${hushed} muted` : 'Nobody', mutedSheet)),
    group('Photos and storage', choice('image', 'Photo quality', 'photo', 'standard', [['saver', 'Data saver'], ['standard', 'Standard'], ['high', 'High']]), flip('image-down', 'Load photos by themselves', 'If off, tap a photo to load it', 'autoload', true), row('hard-drive', 'Storage', 'See and free up space', storage)),
    group('Help', row('sparkles', 'Take the tour', 'See what MaxChat can do', () => openTour(p.autoUserId)), row('user-x', 'Delete account', 'Remove your account for good', removeAccount)),
    group('', row('log-out', 'Log out', 'Removes your chats from this device only', leaveDevice, true)), h('p.muted.small.center', { style: 'padding:18px' }, 'MaxChat 2.6'),
  ];
}
// The glass day and night switch.
let blendT = 0;
// Like totality: the screen dips to the new look's own colour, leaving the slider in view, the app is redrawn
// while it is covered, and then it comes back. Nothing is moving during the heavy part, so nothing can stutter.
const SKY = { eclipse: '#000', dark: '#0a0a0c', light: '#e9e6e4' };
let cover = null;
const blend = async (change, slider) => {
  if (document.hidden || matchMedia('(prefers-reduced-motion: reduce)').matches) { change(); return; }
  const mine = ++blendT, t = localStorage.getItem('theme') || 'auto', to = SKY[t] || SKY[matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'], r = slider?.getBoundingClientRect();
  const c = h('div.cover', { style: r ? `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;color:${to}` : `left:50%;top:50%;color:${to}` }), old = cover; cover = c; document.body.append(c);
  await c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out', fill: 'forwards' }).finished.catch(() => {});
  old?.remove(); if (mine === blendT) change();
  requestAnimationFrame(() => requestAnimationFrame(async () => { await c.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 340, easing: 'ease-in-out', fill: 'forwards' }).finished.catch(() => {}); c.remove(); if (cover === c) cover = null; }));
};
// The other looks are painted quietly a little after opening, so the first slide is as smooth as the rest.
if (!window.MaxQuiet) { let once = 0; X.on('synced', () => { if (once++) return; setTimeout(() => warmSilk(localStorage.getItem('accent') || 'persimmon').catch(() => {}), 3500); }); }
export const dayNight = () => { warmSilk(localStorage.getItem('accent') || 'persimmon'); const sky = eclipseSwitch(themeNow, (t) => { localStorage.setItem('theme', t); blend(applyLook, sky); }); return sky; };
function editProfile() {
  let photo = S.profile.avatar;
  const count = (el, max) => { const n = h('small.count'); const put = () => { n.textContent = `${el.value.length}/${max}`; }; el.addEventListener('input', put); put(); return n; };
  const name = h('input.field', { value: S.profile.name, maxLength: 40, autocomplete: 'name' }), bio = h('input.field', { value: S.profile.bio || '', maxLength: 120 });
  const face = h('span'), drop = h('button.linkb.small', { type: 'button', onclick: () => { photo = null; draw(); } }, 'Remove photo'), draw = () => { fill(face, avatar(name.value || '?', photo, 124, S.me)); drop.classList.toggle('hidden', !photo); cover.style.backgroundImage = photo ? `url("${photo}")` : ''; hero.classList.toggle('pic', !!photo); };
  const cover = h('div.dcover'), hero = h('div.dhero', cover, h('button.dface', { type: 'button', 'aria-label': 'Change photo', onclick: async () => { const f = await pickFile('image/*'); if (!f) return; try { photo = await prepAvatar(f); draw(); } catch { toast('That photo couldn’t be opened.'); } } }, face, h('span.dcam', icon('camera', 17))), drop); draw();
  page('Edit profile', null, null, [hero, h('label.f', h('span.frow', 'Name', count(name, 40)), name), h('label.f', h('span.frow', 'About', count(bio, 120)), bio),
    h('div.quicktimes', ['Available', 'Busy right now', 'At work', 'Calls only, please', 'On holiday 🌴'].map((t) => h('button.btn.ghost.sm', { type: 'button', onclick: () => { bio.value = t; bio.dispatchEvent(new Event('input')); } }, t))),
    h('div.stick', h('button.btn.full', { onclick: async () => { const n = name.value.trim(); if (!n) { toast('Your name can’t be empty.'); name.focus(); return; } await back(); X.saveProfile({ name: n, bio: bio.value.trim(), avatar: photo || null }).then(() => toast('Profile saved')).catch(() => toast('Couldn’t save. Check your connection.')); } }, 'Save'))]);
}
function look() {
  const modes = h('div.modes'), sw = h('div.accents'), set = (k, v) => { localStorage.setItem(k, v); blend(() => { applyLook(); draw(); X.emit('look'); }); };
  const draw = () => {
    const t = localStorage.getItem('theme') || 'auto', a = localStorage.getItem('accent') || 'persimmon';
    fill(modes, [['auto', 'Automatic'], ['light', 'Light'], ['eclipse', 'Eclipse'], ['dark', 'Dark']].map(([k, l]) => h('button', { class: `${k} ${t === k ? 'on' : ''}`, 'aria-pressed': String(t === k), onclick: () => set('theme', k) }, h('span.mini', h('i'), h('i'), h('i')), h('b', l))));
    fill(sw, Object.entries(ACCENTS).map(([k, c]) => h('button', { class: a === k ? 'on' : '', style: `--c:${c}`, 'aria-pressed': String(a === k), onclick: () => set('accent', k) }, h('i', a === k && icon('check', 20)), k[0].toUpperCase() + k.slice(1))));
  };
  draw(); page('Theme and colour', null, null, [sample(), h('div.sec', 'Appearance'), modes, h('div.sec', 'Colour'), sw]);
}
async function openFrom(cid, id) { await back(); if (S.chats[cid]) openChat(cid, id); else toast('That chat is no longer here.'); }
function starred() {
  const box = h('div', h('div.spin'));
  page('Starred messages', null, null, box);
  Promise.all(Object.entries(S.starred).map(async ([id, s]) => ({ id, cid: s.cid, m: await X.getMessage(s.cid, id).catch(() => null) }))).then((all) => {
    const ok = all.filter((x) => x.m?.b).sort((a, b) => b.m.ts - a.m.ts);
    fill(box, ok.length ? ok.map((x) => h('button.item', { onclick: () => openFrom(x.cid, x.id) }, h('span.grow', h('b.ellip', { style: 'display:block' }, previewLine(x.m.type, X.previewText(x.m.type, x.m.b))), h('span.muted.small', `${X.nameOf(x.m.sender)} · ${X.titleOf(S.chats[x.cid])} · ${when(x.m.ts)}`)))) : h('p.muted', 'Star a message to find it here later.'));
  });
}
function reminders() {
  const all = Object.entries(S.priv.reminders).sort((a, b) => a[1].at - b[1].at);
  page('Reminders', null, null, all.length ? all.map(([id, r]) => { const el = h('div.row', h('button.item.grow', { onclick: () => openFrom(r.cid, id) }, h('span.grow', h('b', futureLabel(r.at)), h('div.muted.small', S.chats[r.cid] ? X.titleOf(S.chats[r.cid]) : ''))), h('button.linkb', { onclick: () => { cancelReminder(id); el.remove(); } }, 'Remove')); return el; }) : h('p.muted', 'Hold any message and choose “Remind me”.'));
}
function backup() {
  const u = auth.currentUser, g = A.usesGoogle(u);
  page('Your account', 'shield-check', g ? 'Sign in with Google and your backup password on another phone to bring back your chats.' : 'Sign in with your email and password on another phone to bring back your chats.',
    [group('', h('div.set', icon('mail'), h('span.grow', h('b.ellip', { style: 'display:block' }, u.email || 'Test account'), h('small', g ? 'Google account' : u.emailVerified ? 'Email confirmed' : 'Email not confirmed yet')),
      !g && u.email && !u.emailVerified && h('button.btn.sm', { onclick: async (e) => { const b = e.currentTarget; b.disabled = true; try { await A.verifyAgain(); toast('Check your email for the link'); } catch (x) { toast(A.explain(x)); b.disabled = false; } } }, 'Send link')),
      row('key-round', g ? 'Change backup password' : 'Change password', null, newPassword)), group('', row('log-out', 'Log out', 'Removes your chats from this device only', leaveDevice))]);
}
function newPassword() {
  const g = A.usesGoogle(), old = A.passField('Current password'), p = A.passField('New password', true), err = h('div.err', { role: 'alert' }), btn = h('button.btn.full', 'Change password');
  btn.onclick = async () => { btn.disabled = true; err.textContent = ''; try { A.checkNew(p.pw.value); await A.changePassword(old.pw.value, p.pw.value); await back(); toast('Password changed'); } catch (e) { if (!A.closed(e)) err.textContent = A.explain(e).replace('That email and password don’t match.', 'Your current password isn’t right.'); btn.disabled = false; } };
  page(g ? 'Change backup password' : 'Change password', null, g ? 'We’ll ask you to confirm with Google first.' : null, [!g && old.el, p.el, err, btn]);
}
async function leaveDevice() {
  if (!await confirmBox('Log out?', 'Your chats are removed from this device. Sign in again with your password to bring them back.', 'Log out')) return;
  try { if (!auth.currentUser.isAnonymous && !await X.keysSafe()) { toast('Set a password first, so you can get your chats back.'); newPassword(); return; } toast('Logging out…'); await X.logOut(); } catch (e) { toast(e.code ? A.explain(e) : e.message); }
}
