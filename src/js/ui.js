// Building blocks shared by the settings and details pages.
import * as X from './data.js';
import { h, icon } from './util.js';
import { sheet, menu } from './nav.js';
import { pref, setPref } from './prefs.js';

export const row = (ic, title, sub, onclick, danger) => h('button.set', { class: danger ? 'danger' : '', onclick }, icon(ic), h('span.grow', h('b', title), sub && h('small', sub)), icon('chevron-right', 18));
export const group = (title, ...rows) => rows.flat().some(Boolean) && [title && h('div.sec', title), h('div.set-group', rows)];
export const toggle = (ic, title, sub, key, after) => h('label.set', icon(ic), h('span.grow', h('b', title), h('small', sub)), h('input.switch', { type: 'checkbox', checked: X.setting(key, true), onchange: async (e) => { await X.setSetting(key, e.target.checked); after?.(); } }));
// These two stay on this device.
export const flip = (ic, title, sub, key, d, after) => h('label.set', icon(ic), h('span.grow', h('b', title), h('small', sub)), h('input.switch', { type: 'checkbox', checked: pref(key, d), onchange: (e) => { setPref(key, e.target.checked); after?.(e.target.checked, e.target); } }));
export const choice = (ic, title, key, d, options, after) => { const now = h('span.setval', options.find((o) => o[0] === pref(key, d))?.[1]); return h('button.set', { 'aria-haspopup': 'menu', onclick: () => menu(now, options.map(([v, l]) => [v === pref(key, d) ? 'check' : '', l, () => { setPref(key, v); now.textContent = l; after?.(); }]), null, 'picks') }, icon(ic), h('b.grow', title), now, icon('chevron-down', 17)); };
// A settings page: a tall sheet that opens with a picture of what it is about.
export const page = (title, ic, text, content, opts) => sheet(title, [ic && h('div.phero', h('span.mark', icon(ic, 32)), text && h('p', text)), content], { cls: 'page', ...opts });
