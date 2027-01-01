// App lock: the PIN screen, setting it up, and its settings page.
import { Capacitor } from '@capacitor/core';
import { S } from './data.js';
import { h, icon, fill, toast, avatar, buzz } from './util.js';
import { back, pushNav, confirmBox } from './nav.js';
import { kvGet, kvSet, kvDel } from './kv.js';
import { b64, unb64 } from './crypto.js';
import { pref, setPref } from './prefs.js';
import { Native } from './calls.js';
import { row, flip, choice, group, page } from './ui.js';

const native = Capacitor.isNativePlatform();
async function pinHash(pin, salt) { const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']); return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64(salt), iterations: 200000 }, k, 256))); }
const right = async (pin) => { const s = await kvGet('pin'); return !!s && await pinHash(pin, s.salt) === s.hash; };

// The number pad. `onfull` gets the PIN and returns true to finish, or a message to show.
function pad({ title, sub, len, onfull, face, side, extra }) {
  let pin = '', busy = false;
  const dots = h('div.pdots', { role: 'status', 'aria-label': 'PIN' }), head = h('h1', title), note = h('p', { role: 'alert' }, sub), box = h('div.lockbox');
  const draw = () => { if (dots.children.length !== len) fill(dots, Array.from({ length: len }, () => h('i'))); [...dots.children].forEach((d, i) => d.classList.toggle('on', i < pin.length)); dots.setAttribute('aria-label', `${pin.length} of ${len} digits entered`); };
  const key = async (d) => {
    if (busy) return;
    if (d === 'del') pin = pin.slice(0, -1); else if (pin.length < len) pin += d;
    buzz(6); draw(); if (pin.length < len) return;
    busy = true; const r = await onfull(pin); pin = ''; busy = false;
    if (r === true) { box.classList.add('open'); return; }
    if (r?.next) { head.textContent = r.next; note.textContent = r.sub || ''; dots.classList.add('hop'); setTimeout(() => dots.classList.remove('hop'), 420); } else { note.textContent = r || ''; note.className = 'bad'; dots.classList.add('no'); buzz([40, 50, 40]); setTimeout(() => { dots.classList.remove('no'); }, 480); }
    if (r?.next) note.className = ''; draw();
  };
  const k = (d, label = d, cls = '') => h('button.key', { type: 'button', class: cls, 'aria-label': label, onclick: () => key(d) }, d === 'del' ? icon('delete', 24) : d);
  fill(box, face || h('span.mark', icon('lock-keyhole', 32)), head, note, extra, dots, h('div.keys', [1, 2, 3, 4, 5, 6, 7, 8, 9].map((d) => k(String(d))), side || h('span'), k('0'), k('del', 'Delete', 'plain')));
  const typed = (e) => { if (!box.isConnected) { removeEventListener('keydown', typed); return; } if (/^\d$/.test(e.key)) key(e.key); else if (e.key === 'Backspace') key('del'); };
  addEventListener('keydown', typed); draw();
  return { box, setLen: (n) => { len = n; pin = ''; draw(); } };
}

let locked = false;
export async function askPin() {
  const saved = await kvGet('pin');
  if (!saved || locked) return;
  locked = true; document.body.classList.add('gated'); if (Capacitor.isNativePlatform()) setTimeout(() => Native.shown({ home: true }).catch(() => {}), 80);
  await new Promise((done) => {
    let gate; const open = () => { localStorage.removeItem('pinTries'); localStorage.removeItem('pinWait'); document.body.classList.remove('gated'); gate.classList.add('bye'); setTimeout(() => gate.remove(), 300); done(); };
    const bio = async () => { try { await Native.verify({ title: 'Unlock MaxChat' }); open(); } catch { /* fall back to the PIN */ } };
    const useBio = native && pref('bio', false);
    const p = pad({ title: `Hi, ${(S.profile?.name || 'there').split(' ')[0]}`, sub: 'Enter your PIN', len: saved.len || 4, face: avatar(S.profile?.name || '?', S.profile?.avatar, 88, S.me),
      side: useBio && h('button.key.plain', { type: 'button', 'aria-label': 'Use fingerprint', onclick: bio }, icon('fingerprint', 30)),
      onfull: async (pin) => {
        const wait = +localStorage.getItem('pinWait') || 0; if (wait > Date.now()) return `Too many tries. Wait ${Math.ceil((wait - Date.now()) / 1000)} seconds.`;
        if (await right(pin)) { setTimeout(open, 200); return true; }
        const n = (+localStorage.getItem('pinTries') || 0) + 1; localStorage.setItem('pinTries', n);
        if (n >= 5) { const s = Math.min(300, 30 * 2 ** (n - 5)); localStorage.setItem('pinWait', Date.now() + s * 1000); return `Too many tries. Wait ${s} seconds.`; }
        return `Wrong PIN. ${5 - n} ${n === 4 ? 'try' : 'tries'} left before a wait.`;
      } });
    gate = h('div.gate.lock', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'MaxChat is locked' }, p.box); document.body.append(gate); document.activeElement?.blur();
    if (useBio) bio();
  });
  locked = false;
}
// Full-screen steps that can be backed out of.
function step(opts) {
  return new Promise((done) => {
    let result = null;
    const p = pad({ ...opts, onfull: async (pin) => { const r = await opts.onfull(pin); if (r === true) { result = pin; setTimeout(() => back(), 180); } return r; } });
    const gate = h('div.gate.lock', { role: 'dialog', 'aria-modal': 'true', 'aria-label': opts.title }, h('button.icon-btn.lockback', { 'aria-label': 'Cancel', onclick: () => back() }, icon('arrow-left')), p.box);
    opts.ready?.(p); document.body.append(gate); document.activeElement?.blur();
    pushNav(() => { gate.classList.add('bye'); setTimeout(() => gate.remove(), 300); done(result); });
  });
}
const confirmPin = async () => { const s = await kvGet('pin'); return step({ title: 'Enter your current PIN', sub: 'To change app lock', len: s.len || 4, onfull: async (p) => (await right(p)) || 'That’s not your PIN.' }); };
async function choosePin() {
  let len = 4, first = null, ctl;
  const tabs = h('div.tabs.lentabs'), draw = () => fill(tabs, [4, 6].map((n) => h('button', { type: 'button', class: n === len ? 'on' : '', 'aria-pressed': String(n === len), onclick: () => { len = n; first = null; ctl.setLen(n); draw(); } }, `${n} digits`)));
  draw();
  const pin = await step({ title: 'Choose a PIN', sub: 'You’ll use it to open MaxChat', len, extra: tabs, ready: (p) => { ctl = p; }, onfull: async (p) => {
    if (!first) { if (/^(\d)\1+$/.test(p) || '0123456789 9876543210'.includes(p)) return 'That’s too easy to guess. Try another.'; first = p; tabs.classList.add('gone'); return { next: 'Enter it again', sub: 'To make sure it’s right' }; }
    if (p === first) return true; first = null; tabs.classList.remove('gone'); return 'Those didn’t match. Start again.';
  } });
  if (!pin) return false;
  const salt = b64(crypto.getRandomValues(new Uint8Array(16))); await kvSet('pin', { salt, hash: await pinHash(pin, salt), len });
  return true;
}
export async function lockPage() {
  const box = h('div'), canBio = native && (await Native.canVerify().catch(() => ({}))).ok;
  const draw = async () => {
    const on = !!await kvGet('pin');
    fill(box, h('div.lockstate', { class: on ? 'on' : '' }, h('span.mark', icon(on ? 'lock-keyhole' : 'unlock', 34)), h('h2', on ? 'App lock is on' : 'App lock is off'), h('p.muted', on ? 'Your PIN is needed to open the app.' : 'Add a PIN so nobody else can open your chats on this device.')),
      !on ? h('button.btn.full', { onclick: async () => { if (await choosePin()) { toast('App lock is on'); draw(); } } }, 'Set a PIN') : [
        group('Unlocking', choice('timer', 'Lock after', 'lockAfter', 60000, [[0, 'Right away'], [60000, '1 minute'], [900000, '15 minutes'], [3600000, '1 hour']]),
          canBio && flip('fingerprint', 'Fingerprint', 'Open with your fingerprint instead of the PIN', 'bio', false, async (v, el) => { if (!v) return; try { await Native.verify({ title: 'Turn on fingerprint' }); } catch { setPref('bio', false); el.checked = false; } }),
          row('key-round', 'Change PIN', null, async () => { if (await confirmPin()) setTimeout(async () => { if (await choosePin()) toast('PIN changed'); }, 320); })),
        group('', row('lock', 'Lock now', null, async () => { await back(); askPin(); }), row('unlock', 'Turn off app lock', null, async () => { if (!await confirmPin()) return; if (await confirmBox('Turn off app lock?', 'Anyone using this device could open MaxChat.', 'Turn off', true)) { await kvDel('pin'); setPref('bio', false); toast('App lock is off'); draw(); } }, true))],
      native && group('Privacy', flip('eye-off', 'Hide screen contents', 'Blocks screenshots and hides MaxChat in recent apps', 'secure', false, (v) => Native.secure({ on: v }).catch(() => {}))),
      h('p.muted.small.center', { style: 'padding:14px 10px' }, 'The PIN stays on this device and can’t be recovered. If you forget it, you’ll need to reinstall MaxChat and sign in from your account backup.'));
  };
  await draw(); page('App lock', null, null, box);
}
export const applySecure = () => { if (native) Native.secure({ on: pref('secure', false) }).catch(() => {}); };
