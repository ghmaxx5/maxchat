// New versions, for as long as MaxChat isn't in the Play Store. MaxTech announces one from the You tab; every older
// phone then offers it once a day, downloads it inside MaxChat and hands it to Android to install.
import { deleteDoc, doc, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import { Capacitor } from '@capacitor/core';
import { EMU, db } from './fb.js';
import * as X from './data.js';
import { S } from './data.js';
import { Native } from './native.js';
import { buzz, fill, h, icon, iconBtn, toast } from './util.js';
import { back, confirmBox, pushNav, sheet } from './nav.js';
import { page } from './ui.js';
import { applyLook } from './settings.js';
import RING from '../logo.webp';

const native = Capacitor.isNativePlatform(), DAY = 864e5, D = () => doc(db, 'app', 'android'), safe = (u) => (EMU ? /^https?:\/\/[^\s]+$/ : /^https:\/\/[^\s]+$/).test(u || ''), LINK = 'https://github.com/ghmaxx5/maxchat/releases/latest/download/MaxChat.apk';
let looked = 0;
// MaxTech's message. The first line leads; lines starting with a dash or an emoji become a list.
const EMOJI = /^(\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier}|\u200D\p{Extended_Pictographic}\uFE0F?)*)\s*/u;
function news(text, head = 'What’s new') {
  const lines = (text || '').split('\n').map((l) => l.trim()).filter(Boolean); if (!lines.length) return null;
  return h('div.wn', { tabindex: 0, role: 'group', 'aria-label': head }, h('small', head), lines.map((l, i) => {
    const e = l.match(EMOJI), d = !e && l.match(/^[-•*–]\s*/), m = e || d;
    return m && l.length > m[0].length ? h('div.wi', { style: `--i:${i}` }, e ? h('span', { 'aria-hidden': 'true' }, e[1]) : h('i'), h('p', l.slice(m[0].length))) : h(i || lines.length === 1 ? 'p' : 'p.wl', { style: `--i:${i}` }, l);
  }));
}
async function look() {
  if (!native || Date.now() - looked < DAY / 4) return; looked = Date.now();
  let mine, u;
  try { mine = await Native.about(); here = mine.name; u = (await getDocFromServer(D())).data(); } catch { looked = 0; if (mine) arrived(mine); return; }
  const fresh = u && u.code > mine.code && safe(u.url) ? u : null, had = S.update; S.update = fresh; if (!!fresh !== !!had) X.emit('prefs');
  if (arrived(mine, u)) return;
  const [code, at] = (localStorage.getItem('update') || '').split(':');
  if (fresh && !(+code === fresh.code && Date.now() - at < DAY)) calmly(openUpdate);
}
// Waits for a quiet moment, so it never covers a call, a sheet or the first steps.
function calmly(show, n = 0) { if (document.hidden || document.querySelector('.overlay, .call, .keep, .tour, .gate, .screen, .dawn')) { if (n < 300) setTimeout(() => calmly(show, n + 1), 1000); return; } show(); }
export function openUpdate() {
  const u = S.update; if (!u) return; localStorage.setItem('update', `${u.code}:${Date.now()}`); if (job) { rise(u); return; }
  sheet('Update MaxChat', [hero(`MaxChat ${u.name}`, here ? [h('span', here), icon('arrow-right', 15), h('span.nx', u.name)] : 'A new version is ready'), news(u.notes),
    h('button.btn.full', { 'data-focus': true, onclick: async () => { await back(); rise(u); } }, icon('download', 20), 'Update now'), h('p.small.muted.center', 'Downloads right here. Your chats stay.')], { cls: 'upsheet' });
}
export function watchUpdates() { if (!native) return; Native.about().then((m) => m.code !== +localStorage.getItem('ver'), () => false).then((isNew) => setTimeout(look, isNew ? 700 : 4000)); document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); }); }

// ---- the update itself. The moon crosses the sun as the download goes; when it is done, the ring becomes the logo.
const mark = () => h('div.dmark', h('i.drays'), h('i.dglow'), h('i.dsun'), h('i.dmoon'), h('i.dwave'), h('img', { src: RING, alt: '' }), h('i.dflare'));
const mb = (n) => (n / 1048576).toFixed(1);
// The scene at the top of both cards. The eclipse plays once as the card opens.
const hero = (title, line) => h('div.uphero', mark(), h('h3', title), h('p', line));
let here = '', job = null, scene = null, heard = false;
const WRONG = { offline: 'The download stopped. Check your connection and try again.', space: 'There isn’t enough free space on your phone for this.', file: 'This update couldn’t be used. Nothing on your phone has changed.', blocked: 'Your phone didn’t let MaxChat install it.', failed: 'Android couldn’t install it. Nothing on your phone has changed.' };
function set(x) { Object.assign(job, x); scene?.paint(); }
async function get(u) {
  job = { at: 'get', got: 0, total: 0 }; scene?.paint();
  try { await Native.fetchUpdate({ url: u.url, code: u.code }); set({ got: 1, total: 1, full: true }); } catch (e) { set({ at: 'wrong', why: e.code || e.message }); }
}
// Android's box can be closed without an answer, and Android doesn't say so. Back here for a while and still waiting: offer it again.
let wait = 0;
function waiting() { clearInterval(wait); let n = 0; wait = setInterval(() => { if (job?.at !== 'put') { clearInterval(wait); return; } n = document.hasFocus() ? n + 1 : 0; if (n >= 6) { clearInterval(wait); set({ again: true }); } }, 1000); }
async function put() {
  set({ at: 'put', again: false }); waiting();
  try { const r = await Native.installUpdate(); if (!r.allowed) set({ at: 'ready', need: true }); } catch (e) { set({ at: 'wrong', why: e.code || e.message }); }
}
function rise(u) {
  if (scene) return; if (!heard) { heard = true; Native.addListener('update', (e) => { if (!job) return; if (e.failed) set(e.stopped ? { at: 'ready', need: false } : { at: 'wrong', why: 'failed' }); else if (job.at === 'get' && !job.full) set({ got: e.got, total: e.total }); }); }
  const m = mark(), title = h('h1'), num = h('b.dnum', { 'aria-hidden': 'true' }), line = h('p'), bar = h('div.dbar', { role: 'progressbar', 'aria-label': 'Download', 'aria-valuemin': 0, 'aria-valuemax': 100 }, h('i')), foot = h('div.dfoot');
  const el = h('div.dawn', { role: 'dialog', tabindex: -1, 'aria-modal': 'true', 'aria-label': `Update to MaxChat ${u.name}` }, iconBtn('x', 'Close', () => back(), 'dx'), m, h('div.dsay', { role: 'status' }, title, line), num, bar, foot);
  let p = 0, last = 0, raf = 0, was = '';
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const want = () => (job.at === 'wrong' ? p : job.at !== 'get' || job.full ? 1 : job.total > 0 ? Math.min(0.985, job.got / job.total) : Math.min(0.9, 1 - Math.exp(-job.got / 3e6)));
  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016); last = now; const to = want();
    // Never faster than about a second from start to end, so a quick download is still worth watching.
    p = calm ? to : Math.min(to, p + Math.max((to - p) * (1 - Math.exp(-dt * 5)), Math.min(dt * 0.25, to - p))); const n = Math.round(p * 100);
    el.style.setProperty('--p', p.toFixed(4)); num.textContent = `${n}%`; bar.setAttribute('aria-valuenow', n);
    if (p >= 0.9995 && job.full && job.at === 'get' && !el.classList.contains('total')) { el.classList.add('total'); title.textContent = 'All downloaded'; line.textContent = 'Checking that everything is right.'; buzz([10, 60, 24]); setTimeout(() => { if (job?.at === 'get') Native.about().then((a) => (a.trusted ? put() : set({ at: 'ready', need: true }))); }, 1500); }
    raf = Math.abs(to - p) > 0.0004 || job.at === 'get' ? requestAnimationFrame(tick) : 0;
  }
  function paint() {
    const { at, why, need, again } = job; if (at === 'get' && !job.full) line.textContent = job.total > 0 ? `${mb(job.got)} of ${mb(job.total)} MB` : 'Starting the download'; if (!raf && at !== 'wrong') raf = requestAnimationFrame(tick);
    const k = `${at}${why}${need}${again}`; if (k === was) return; was = k; el.dataset.at = at; if (at !== 'get' && at !== 'wrong') el.classList.add('total'); if (at === 'wrong' || at === 'get') el.classList.remove('total'); if (at === 'get') p = 0;
    title.textContent = { get: `Getting MaxChat ${u.name}`, ready: need ? 'One switch, just once' : `MaxChat ${u.name} is ready`, put: `Installing MaxChat ${u.name}`, wrong: 'That didn’t work' }[at];
    if (at === 'ready') line.textContent = need ? 'Android asks if you trust MaxChat to update itself. Turn on “Allow from this source”, then come back here.' : 'Tap Install when you’re ready. Your chats stay.';
    if (at === 'put') line.textContent = 'If Android asks, tap Update. If Google Play Protect wants to scan it, let it. MaxChat closes for a moment, then you can open it again.';
    if (at === 'wrong') line.textContent = WRONG[why] || WRONG.failed;
    fill(foot, at === 'get' ? news(u.notes) : at === 'ready' ? h('button.btn.full', { onclick: put }, need ? 'Continue' : 'Install')
      : at === 'wrong' ? [h('button.btn.full', { onclick: () => get(u) }, 'Try again'), h('a.linkb', { href: u.url, target: '_blank', rel: 'noopener noreferrer' }, 'Download in your browser instead')] : again ? [h('p.small', 'Nothing happening?'), h('button.btn.full', { onclick: put }, 'Ask again')] : null);
  }
  scene = { paint }; document.querySelector('#layers').append(el); Native.bars({ color: '#0f0806', light: false }).catch(() => {});
  pushNav(() => { cancelAnimationFrame(raf); scene = null; applyLook(); el.classList.add('bye'); setTimeout(() => el.remove(), 260); if (job && job.at !== 'get' && job.at !== 'put') job = null; });
  if (job) paint(); else get(u); el.focus({ preventScroll: true });
}

// The first time a new version opens: what it brought.
function arrived(mine, u) {
  const had = +localStorage.getItem('ver'); localStorage.setItem('ver', mine.code); if (had ? had >= mine.code : !mine.updated) return false;
  calmly(() => sheet('What’s new', [hero(`You’re on MaxChat ${mine.name}`, 'Your chats are right where you left them.'), u?.code === mine.code && news(u.notes), h('button.btn.full', { 'data-focus': true, onclick: () => back() }, 'Continue')], { cls: 'upsheet' }));
  return true;
}

// ---- MaxTech's own page for announcing one
export async function announce() {
  const mine = native ? await Native.about().catch(() => null) : null; if (!mine) { toast('Open this on an Android phone with the new version.'); return; }
  let old = null; try { old = (await getDocFromServer(D())).data(); } catch { toast('Couldn’t load this. Check your connection.'); return; }
  const link = h('input.field', { type: 'url', inputMode: 'url', value: old?.url || LINK, placeholder: 'https://', maxLength: 500 }), left = h('small.muted'), seen = h('div.wpre'), notes = h('textarea.field', { rows: 7, maxLength: 600, placeholder: 'Updates now happen inside MaxChat\n🌘 Watch the eclipse while it downloads\n- Smaller fixes', value: old?.code === mine.code ? old.notes || '' : '', oninput: () => show() }), err = h('div.err', { role: 'alert' });
  const show = () => { left.textContent = `${notes.value.length} of 600`; fill(seen, news(notes.value)); };
  const go = h('button.btn.full', { onclick: async () => {
    const url = link.value.trim(); if (!safe(url)) { err.textContent = 'Paste the full download link. It starts with https://'; return; }
    go.disabled = true; err.textContent = '';
    try { await setDoc(D(), { code: mine.code, name: mine.name, url, notes: notes.value.trim(), at: serverTimestamp() }); await back(); toast(`Everyone will be offered version ${mine.name}.`); } catch { err.textContent = 'Couldn’t send that. Check your connection and try again.'; go.disabled = false; }
  } }, `Offer version ${mine.name} to everyone`);
  page('Send an update', 'megaphone', null, [h('p', { style: 'margin-bottom:14px' }, `This phone has version ${mine.name}. People on an older version will see it the next time they open MaxChat.`), old && h('p.muted.small', { style: 'margin-bottom:14px' }, `On offer now: version ${old.name}.`),
    h('label.f', h('span', 'Download link'), link), h('label.f', h('span', 'What’s new (optional)'), notes), h('div.whelp', h('small.muted', 'The first line stands out. Start a line with - or an emoji to make a list.'), left), seen, err, go,
    old && h('button.linkb', { onclick: async () => { if (!await confirmBox('Stop offering it?', `Nobody else will be asked to install version ${old.name}.`, 'Stop')) return; try { await deleteDoc(D()); await back(); toast('The update is no longer offered.'); } catch { toast('Couldn’t change that. Try again.'); } } }, 'Stop offering this update')]);
  show();
}
