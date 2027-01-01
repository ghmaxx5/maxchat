// New versions, for as long as MaxChat isn't in the Play Store. MaxTech announces one from the You tab; every older
// phone then offers it once a day, with a link to the new app file.
import { deleteDoc, doc, getDocFromServer, serverTimestamp, setDoc } from 'firebase/firestore';
import { Capacitor } from '@capacitor/core';
import { db } from './fb.js';
import * as X from './data.js';
import { S } from './data.js';
import { Native } from './native.js';
import { h, icon, toast } from './util.js';
import { back, confirmBox, sheet } from './nav.js';
import { page } from './ui.js';

const native = Capacitor.isNativePlatform(), DAY = 864e5, D = () => doc(db, 'app', 'android'), safe = (u) => /^https:\/\/[^\s]+$/.test(u || '');
let looked = 0;
async function look() {
  if (!native || Date.now() - looked < DAY / 4) return; looked = Date.now();
  try {
    const mine = await Native.about(), u = (await getDocFromServer(D())).data(), fresh = u && u.code > mine.code && safe(u.url) ? u : null;
    if (!!fresh !== !!S.update) { S.update = fresh; X.emit('prefs'); } S.update = fresh;
  } catch { looked = 0; return; }
  const [code, at] = (localStorage.getItem('update') || '').split(':');
  if (S.update && !(+code === S.update.code && Date.now() - at < DAY)) offer();
}
// Waits for a quiet moment, so it never covers a call, a sheet or the first steps.
function offer(n = 0) { if (document.hidden || document.querySelector('.overlay, .call, .keep, .tour, .gate, .screen')) { if (n < 60) setTimeout(() => offer(n + 1), 5000); return; } openUpdate(); }
export function openUpdate() {
  const u = S.update; if (!u) return; localStorage.setItem('update', `${u.code}:${Date.now()}`);
  sheet(`MaxChat ${u.name} is ready`, [h('div.upd', h('span.kdisc', icon('download', 40))), u.notes && h('p.updn', u.notes), h('a.btn.wide', { href: u.url, target: '_blank', rel: 'noopener noreferrer' }, icon('download', 18), 'Update now'),
    h('p.small.muted.center', 'Open the file once it has downloaded and tap Update. Your chats stay.')]);
}
export function watchUpdates() { if (!native) return; setTimeout(look, 4000); document.addEventListener('visibilitychange', () => { if (!document.hidden) look(); }); }

// ---- MaxTech's own page for announcing one
export async function announce() {
  const mine = native ? await Native.about().catch(() => null) : null; if (!mine) { toast('Open this on an Android phone with the new version.'); return; }
  let old = null; try { old = (await getDocFromServer(D())).data(); } catch { toast('Couldn’t load this. Check your connection.'); return; }
  const link = h('input.field', { type: 'url', inputMode: 'url', value: old?.url || '', placeholder: 'https://', maxLength: 500 }), notes = h('textarea.field', { rows: 4, maxLength: 600, placeholder: 'What’s new, in a line or two' }), err = h('div.err', { role: 'alert' });
  const go = h('button.btn.full', { onclick: async () => {
    const url = link.value.trim(); if (!safe(url)) { err.textContent = 'Paste the full download link. It starts with https://'; return; }
    go.disabled = true; err.textContent = '';
    try { await setDoc(D(), { code: mine.code, name: mine.name, url, notes: notes.value.trim(), at: serverTimestamp() }); await back(); toast(`Everyone will be offered version ${mine.name}.`); } catch { err.textContent = 'Couldn’t send that. Check your connection and try again.'; go.disabled = false; }
  } }, `Offer version ${mine.name} to everyone`);
  page('Send an update', 'megaphone', null, [h('p', { style: 'margin-bottom:14px' }, `This phone has version ${mine.name}. People on an older version will see it the next time they open MaxChat.`), old && h('p.muted.small', { style: 'margin-bottom:14px' }, `On offer now: version ${old.name}.`),
    h('label.f', h('span', 'Download link'), link), h('label.f', h('span', 'What’s new (optional)'), notes), err, go,
    old && h('button.linkb', { onclick: async () => { if (!await confirmBox('Stop offering it?', `Nobody else will be asked to install version ${old.name}.`, 'Stop')) return; try { await deleteDoc(D()); await back(); toast('The update is no longer offered.'); } catch { toast('Couldn’t change that. Try again.'); } } }, 'Stop offering this update')]);
}
