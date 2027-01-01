// Every screen and sheet joins one stack, so the phone's Back button closes the top one.
import { h, iconBtn, icon as iconOf, $ } from './util.js';

const stack = [];
const after = [];
export function pushNav(close) { stack.push(close); history.pushState({ n: stack.length }, ''); }
export const back = () => new Promise((done) => { if (!stack.length) return done(); after.push(done); history.back(); });
export const depth = () => stack.length;
addEventListener('popstate', () => { stack.pop()?.(); after.shift()?.(); });
addEventListener('keydown', (e) => { if (e.key === 'Escape' && stack.length) { e.preventDefault(); back(); } });

// Menus and sheets opened from a call have to sit above it.
const onCall = () => (document.querySelector('.call:not(.away):not(.bye):not(.over)') ? 'on-call' : '');
export function sheet(title, content, { wide = false, onclose, cls = '' } = {}) {
  const prev = document.activeElement;
  const box = h('div.sheet', { class: `${wide ? 'wide' : ''} ${cls}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('header.sheet-head', h('h2', title), iconBtn('x', 'Close', () => back())),
    h('div.sheet-body', content));
  if (/page/.test(cls)) { box.classList.add('fresh'); setTimeout(() => box.classList.remove('fresh'), 900); }
  const wrap = h('div.overlay', { class: onCall(), onclick: (e) => { if (e.target === wrap) back(); } }, box);
  $('#layers').append(wrap);
  dragToClose(box);
  pushNav(() => { fadeOut(wrap); prev?.focus?.({ preventScroll: true }); onclose?.(); });
  setTimeout(() => (box.querySelector('[data-focus]') || box.querySelector('.icon-btn')).focus({ preventScroll: true }), 30);
  return { el: box, body: box.querySelector('.sheet-body') };
}

function fadeOut(el) { el.classList.add('bye'); setTimeout(() => el.remove(), 200); }
// On phones a sheet can be pulled down by its header to close it.
function dragToClose(box) {
  const head = box.querySelector('.sheet-head');
  let y0 = null, dy = 0;
  head.addEventListener('pointerdown', (e) => { if (e.target.closest('button') || innerWidth > 560) return; y0 = e.clientY; dy = 0; head.setPointerCapture(e.pointerId); box.style.transition = 'none'; });
  head.addEventListener('pointermove', (e) => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); box.style.transform = `translateY(${dy}px)`; });
  const end = () => { if (y0 == null) return; y0 = null; box.style.transition = ''; if (dy > 90) back(); else box.style.transform = ''; };
  head.addEventListener('pointerup', end); head.addEventListener('pointercancel', end);
}

export function confirmBox(title, text, yes = 'OK', danger = false) {
  return new Promise((done) => {
    let answer = false;
    sheet(title, [h('p.muted', text), h('div.row-end',
      h('button.btn.ghost', { onclick: () => back() }, 'Cancel'),
      h('button.btn', { class: danger ? 'danger' : '', 'data-focus': true, onclick: () => { answer = true; back(); } }, yes))],
    { onclose: () => setTimeout(() => done(answer)) });
  });
}

// A dropdown field that opens our own springy menu instead of the system list.
export function picker(options, value, onchange) {
  const text = h('span.grow.ellip'), el = h('button.field.pick', { type: 'button', 'aria-haspopup': 'menu', onclick: (e) => { e.preventDefault(); menu(el, options.map(([v, label]) => [v === el.value ? 'check' : '', label, () => { set(v); onchange?.(v); }]), null, 'picks'); } }, text, iconOf('chevron-down', 18));
  const set = (v) => { el.value = v; text.textContent = options.find((o) => o[0] === v)?.[1] ?? ''; };
  set(value);
  return el;
}

// A floating menu: items are [icon, label, action, danger?]; falsy items are skipped.
export function menu(anchor, items, header, cls = '', onclose) {
  const box = h('div.menu', { class: cls, role: 'menu' }, header, items.filter(Boolean).map(([ic, label, fn, danger]) =>
    h('button.menu-item', { role: 'menuitem', class: danger ? 'danger' : '', onclick: async () => { await back(); fn(); } }, iconOf(ic), label)));
  const wrap = h('div.menu-wrap', { class: onCall(), onclick: (e) => { if (e.target === wrap) back(); }, oncontextmenu: (e) => { e.preventDefault(); if (e.target === wrap) back(); } }, box);
  $('#layers').append(wrap);
  const r = anchor.getBoundingClientRect ? anchor.getBoundingClientRect() : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y };
  const { offsetWidth: w, offsetHeight: ht } = box;
  box.style.left = `${Math.max(8, Math.min(r.left, innerWidth - w - 8))}px`;
  box.style.top = `${r.bottom + ht + 8 < innerHeight ? r.bottom + 4 : Math.max(8, r.top - ht - 4)}px`;
  // Spring out of the point that was tapped, with the items landing one after another.
  box.style.transformOrigin = `${(r.left + r.right) / 2 - parseFloat(box.style.left)}px ${(r.top + r.bottom) / 2 - parseFloat(box.style.top)}px`;
  const kids = [...box.querySelectorAll('.menu-item')];
  kids.forEach((k, i) => k.style.setProperty('--i', Math.min(i, 12)));
  pushNav(() => { fadeOut(wrap); onclose?.(); });
  box.querySelector('button')?.focus({ preventScroll: true });
}

