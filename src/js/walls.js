// Chat wallpapers. Each chat has its own: a built-in style, any colour, or a photo that stays on this device.
import * as X from './data.js';
import { h, icon, fill, toast } from './util.js';
import { back, confirmBox } from './nav.js';
import { page } from './ui.js';
import { pickFile, prepImage } from './media.js';
import { kvGet, kvSet, kvDel } from './kv.js';

const STYLES = [['silk', 'Silk'], ['dusk', 'Dusk'], ['mint', 'Mint'], ['tint', 'Accent'], ['dots', 'Dots'], ['plain', 'Plain']];
const COLORS = ['#e8d5c4', '#cfe0f5', '#d5ecd9', '#f3d3de', '#ddd4f2', '#f5e6a8', '#2b2f3a', '#14342b', '#3a1f33', '#101418'];
const ALL = 'all'; // the wallpaper for chats without their own
const get = (cid) => { const w = X.mine(cid).wall || X.setting('wall', null) || 'silk'; return typeof w === 'string' ? { k: w } : w; };
const photoOf = async (cid, w) => (w.k === 'photo' ? await kvGet(`wall:${w.all ? ALL : cid}`) : null);
function paint(el, w, photo) {
  const own = w.k === 'photo' ? !!photo : w.k === 'color', k = w.k === 'photo' && !photo ? 'silk' : w.k;
  [...el.classList].filter((c) => c.startsWith('wall-')).forEach((c) => el.classList.remove(c)); el.classList.add(own ? 'wall-own' : `wall-${k}`);
  let bg = el.querySelector(':scope > .cwall');
  if (!own) { bg?.remove(); return; }
  if (!bg) { bg = h('div.cwall', { 'aria-hidden': 'true' }); el.prepend(bg); }
  bg.style.setProperty('--dim', (w.dim || 0) / 100); bg.style.setProperty('--blur', `${w.blur || 0}px`);
  bg.style.backgroundImage = photo && w.k === 'photo' ? `url(${photo})` : 'none'; bg.style.backgroundColor = /^#[0-9a-f]{6}$/i.test(w.color || '') ? w.color : 'transparent';
}
export async function applyWall(el, cid) {
  const w = get(cid), sig = JSON.stringify(w); if (el.dataset.wall === sig) return; el.dataset.wall = sig;
  if (w.k !== 'photo') paint(el, w); const p = await photoOf(cid, w).catch(() => null); if (el.dataset.wall === sig) paint(el, w, p);
}
export async function wallPage(cid) {
  const w = { dim: 20, blur: 0, ...get(cid) }; let photo = await photoOf(cid, w).catch(() => null);
  const pv = h('div.sample.wallpv', h('div.sb', h('span.txt', 'Look at this view')), h('div.sb.me', h('span.txt', 'Wow, is that from the hotel?'))), grid = h('div.wgrid'), cols = h('div.wcols'), tune = h('div.wtune');
  const range = (label, key, max, unit) => { const out = h('b', `${w[key]}${unit}`); return h('label.wr', h('span.frow', label, out), h('input', { type: 'range', min: 0, max, value: w[key], 'aria-label': label, oninput: (e) => { w[key] = +e.target.value; out.textContent = `${w[key]}${unit}`; paint(pv, w, photo); } })); };
  const custom = h('input', { type: 'color', value: w.color || '#cfe0f5', 'aria-label': 'Pick any colour', oninput: (e) => { if (w.k !== 'color') w.dim = 0; w.k = 'color'; w.color = e.target.value; draw(); } });
  const draw = () => {
    paint(pv, w, photo);
    fill(grid, h('button', { class: w.k === 'photo' ? 'on' : '', onclick: async () => { const f = await pickFile('image/*'); if (!f) return; try { photo = (await prepImage(f, 1440)).dataUrl(); w.k = 'photo'; w.all = false; draw(); } catch { toast('That photo couldn’t be opened.'); } } }, h('span.wphoto', { style: photo ? `background-image:url(${photo})` : '' }, icon('images', 24)), photo ? 'Change photo' : 'Your photo'),
      STYLES.map(([k, l]) => h('button', { class: w.k === k ? 'on' : '', 'aria-pressed': String(w.k === k), onclick: () => { w.k = k; draw(); } }, h('span', { class: `wall-${k}` }, h('div.msg-wrap')), l)));
    fill(cols, COLORS.map((c) => h('button', { style: `--c:${c}`, class: w.k === 'color' && w.color === c ? 'on' : '', 'aria-label': `Colour ${c}`, onclick: () => { if (w.k !== 'color') w.dim = 0; w.k = 'color'; w.color = c; draw(); } })), h('label.wany', icon('palette', 19), custom));
    const own = w.k === 'photo' || w.k === 'color'; tune.classList.toggle('hidden', !own); if (own && tune.dataset.k !== w.k) { tune.dataset.k = w.k; fill(tune, range('Dim', 'dim', 80, '%'), w.k === 'photo' && range('Blur', 'blur', 24, '')); }
  };
  const save = async (all) => {
    if (all && !await confirmBox('Use for every chat?', 'Chats with their own wallpaper keep it.', 'Use for all')) return;
    const v = ['photo', 'color'].includes(w.k) ? { k: w.k, color: w.k === 'color' ? w.color : '', dim: w.dim, blur: w.k === 'photo' ? w.blur : 0, all: !!all, v: Date.now() } : w.k;
    if (w.k === 'photo' && photo) await kvSet(`wall:${all ? ALL : cid}`, photo); else if (!all) await kvDel(`wall:${cid}`);
    if (all) { X.setSetting('wall', v); X.setMine(cid, { wall: '' }); } else X.setMine(cid, { wall: v });
    await back(); toast(all ? 'Wallpaper set for your chats' : 'Wallpaper set for this chat');
  };
  draw();
  page('Wallpaper', null, null, [pv, tune, h('div.sec', 'Styles'), grid, h('div.sec', 'Colours'), cols, h('p.muted.small.center', { style: 'padding:14px 8px 0' }, 'Only you see your wallpaper. Photos stay on this device.'), h('div.stick', h('div.row', h('button.btn.ghost.grow', { onclick: () => save(true) }, 'All chats'), h('button.btn.grow', { onclick: () => save(false) }, 'This chat')))]);
}
