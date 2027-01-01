// Small helpers. All user text goes through text nodes, never through HTML.
import TILE from '../tile.webp';
import { Capacitor } from '@capacitor/core';
import { pref } from './prefs.js';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { icons } from './icons.js';

export const $ = (sel, root = document) => root.querySelector(sel);

export function h(tag, props, ...kids) {
  const [name, ...cls] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  if (props && (props.nodeType || typeof props !== 'object' || Array.isArray(props))) { kids.unshift(props); props = null; }
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className += (el.className ? ' ' : '') + v;
    else if (k === 'style') el.style.cssText = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in el && !k.startsWith('aria')) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
export function add(el, kids) {
  for (const k of [kids].flat(Infinity)) {
    if (k == null || k === false || k === '') continue;
    el.append(k.nodeType ? k : document.createTextNode(String(k)));
  }
  return el;
}
export const fill = (el, ...kids) => { el.textContent = ''; return add(el, kids); };

// Each drawing is read once and then copied, which is far quicker than reading it again for every row.
const drawn = new Map();
export function icon(name, size = 20) {
  const key = `${name} ${size}`; let s = drawn.get(key);
  if (!s) {
    s = document.createElement('span'); s.className = 'ic';
    s.innerHTML = icons[name] || '';   // bundled, trusted SVG only
    const svg = s.querySelector('svg');
    if (svg) { svg.setAttribute('width', size); svg.setAttribute('height', size); svg.setAttribute('aria-hidden', 'true'); }
    drawn.set(key, s);
  }
  return s.cloneNode(true);
}
// Updates a list in place: what is already there and unchanged is not touched.
export function patch(el, kids) {
  const want = kids.flat(9).filter((k) => k && k.nodeType), keep = new Set(want);
  for (const c of [...el.childNodes]) if (!keep.has(c)) c.remove();
  let at = el.firstChild;
  for (const k of want) { if (k === at) at = at.nextSibling; else el.insertBefore(k, at); }
}
// Springs move by real time, so they take just as long on a slow phone as on a fast 120 Hz one.
// Returns how many 60ths of a second have passed since the last frame.
export function beat() {
  let last = 0, over = 0;
  return { rest() { last = 0; over = 0; }, steps(now = performance.now()) { if (!last) { last = now; return 1; } over += Math.min(120, now - last) / 16.667; last = now; const n = Math.floor(over + 0.2); over -= n; return Math.max(0, n); } };
}
// The MaxChat mark: a bold M that lives inside the speech-bubble shape.
export const brand = () => h('img.brand', { src: TILE, alt: '', draggable: false });
export const dots = () => h('span.dots', { role: 'img', 'aria-label': 'Typing' }, h('i'), h('i'), h('i'));
export const iconBtn = (name, label, onclick, cls = '') =>
  h('button.icon-btn', { class: cls, title: label, 'aria-label': label, type: 'button', onclick }, icon(name));

let toastTimer;
export function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3200);
}

// ---- time ------------------------------------------------------------------
export const ms = (t) => !t ? 0 : typeof t === 'number' ? t : t.toMillis ? t.toMillis() : +new Date(t) || 0;
export const clock = (t) => new Date(ms(t)).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const dayKey = (t) => new Date(t).toDateString();
export function dayLabel(t) {
  const d = new Date(ms(t)), now = Date.now();
  if (dayKey(d) === dayKey(now)) return 'Today';
  if (dayKey(d) === dayKey(now - 864e5)) return 'Yesterday';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' });
}
export const listTime = (t) => !ms(t) ? '' : dayLabel(t) === 'Today' ? clock(t) : dayLabel(t);
export const when = (t) => `${dayLabel(t)}, ${clock(t)}`;
export function futureLabel(t) {
  const d = new Date(ms(t));
  return d.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
    year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}
export function countdown(t) {
  let s = Math.max(0, Math.round((ms(t) - Date.now()) / 1000));
  const d = Math.floor(s / 86400); s %= 86400;
  const hh = Math.floor(s / 3600); s %= 3600;
  const m = Math.floor(s / 60); s %= 60;
  return d ? `${d}d ${hh}h` : hh ? `${hh}h ${m}m` : m ? `${m}m ${s}s` : `${s}s`;
}
export const dur = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.floor((s || 0) % 60)).padStart(2, '0')}`;
export const localInput = (t) => { const d = new Date(t); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); };
export const bytes = (n) => n >= 1073741824 ? `${(n / 1073741824).toFixed(1)} GB` : n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`;

// ---- people ----------------------------------------------------------------
const AV = ['#B4431C', '#2B5FA8', '#2F7A52', '#7B4397', '#A3356B', '#8A6410', '#22767D', '#5A5FB0'];
export const tint = (seed) => { let n = 0; for (const c of String(seed || '?')) n = (n * 31 + c.charCodeAt(0)) >>> 0; return AV[n % AV.length]; };
export function avatar(name, photo, size = 48, seed = name) {
  const el = h('span.avatar', { style: `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px` });
  if (photo && /^data:image\//.test(photo)) { el.append(h('img', { src: photo, alt: '' })); return el; }
  el.style.background = tint(seed);
  el.textContent = [...(name || '?').trim()][0]?.toUpperCase() || '?';
  return el;
}

// ---- rich text: *bold* _italic_ ~strike~ `code`, links, mentions ----------
const RX = /`([^`\n]+)`|((?:https?:\/\/|www\.)[^\s<]+[^\s<.,;:!?'")\]])|(?<!\w)\*(\S(?:[^*\n]*\S)?)\*(?!\w)|(?<!\w)_(\S(?:[^_\n]*\S)?)_(?!\w)|(?<!\w)~(\S(?:[^~\n]*\S)?)~(?!\w)/g;
export function rich(text, mentions = [], myUid = '') {
  const out = []; let at = 0;
  for (const m of text.matchAll(RX)) {
    if (m.index > at) out.push(...withMentions(text.slice(at, m.index), mentions, myUid));
    if (m[1]) out.push(h('code', m[1]));
    else if (m[2]) out.push(h('a', { href: m[2].startsWith('www.') ? 'https://' + m[2] : m[2], target: '_blank', rel: 'noopener noreferrer' }, m[2]));
    else out.push(h(m[3] ? 'b' : m[4] ? 'i' : 's', rich(m[3] || m[4] || m[5], mentions, myUid)));
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(...withMentions(text.slice(at), mentions, myUid));
  return out;
}
function withMentions(text, mentions, myUid) {
  if (!mentions?.length) return [text];
  const esc = mentions.map((m) => m.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  return text.split(new RegExp(`(@(?:${esc.join('|')}))`)).filter(Boolean).map((p) => {
    const hit = p[0] === '@' && mentions.find((m) => '@' + m.name === p);
    return hit ? h('span.mention', { class: hit.uid === myUid ? 'me' : '' }, p) : p;
  });
}
export const isBigEmoji = (t) => t.length <= 16 && /^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u200d|\ufe0f|\s){1,12}$/u.test(t);
export const buzz = (p) => { try { if (!pref('vibrate', true)) return; navigator.vibrate?.(p); } catch { /* unsupported */ } };

export async function downloadBlob(blob, name) {
  if (Capacitor.isNativePlatform()) {
    const data = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.onerror = no; r.readAsDataURL(blob); });
    const { uri } = await Filesystem.writeFile({ path: name.replace(/[\\/:*?"<>|]+/g, '_').slice(-120) || 'file', data, directory: Directory.Cache });
    await Share.share({ title: name, files: [uri] }).catch(() => {}); // closed without choosing
    return;
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}
export async function copyText(t, note = 'Copied') {
  try { await navigator.clipboard.writeText(t); toast(note); } catch { toast('Could not copy. Select the text and copy it instead.'); }
}

// One line of text that glides sideways and back when it is too long to fit.
export function glideText(text, cls = '') {
  const inner = h('span', text), el = h('small.slide', { class: cls }, inner);
  const fit = () => { const by = inner.offsetWidth - el.clientWidth; el.classList.toggle('run', by > 2); if (by > 2) { el.style.setProperty('--by', `${-by - 4}px`); el.style.setProperty('--t', `${Math.max(5, 3.5 + by / 16)}s`); } };
  new ResizeObserver(fit).observe(el);
  return el;
}
