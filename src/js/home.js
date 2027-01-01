// The sidebar: chat list, status, calls and the You tab.
import * as X from './data.js';
import { limitBar } from './sanction.js';
import { openStanding } from './standing.js';
import { S } from './data.js';
import { peerPhoto, previewLine } from './view.js';
import { h, $, icon, iconBtn, fill, patch, toast, avatar, brand, dots, listTime, when, ms, dur, buzz } from './util.js';
import { liquidBar, glide, flowList } from './liquid.js';
import { folding } from './fold.js';
import { shiftSilk } from './silk.js';
import { back, sheet, menu, confirmBox } from './nav.js';
import { openChat } from './chat.js';
import { draftOf } from './composer.js';
import { callsTab, clearCalls, newCall } from './calllog.js';
import { statusTab, stories, ringed, view, compose } from './status.js';
import { youTab, dayNight } from './settings.js';
import { pickFile, prepAvatar } from './media.js';

let root, body, bar, top, fold, was = '', query = '', archive = false;
const TABS = { chats: ['message-circle', 'Chats'], status: ['circle-dashed', 'Status'], calls: ['phone', 'Calls'], you: ['user', 'You'] };
export function mountHome() {
  top = h('div.hometop'); body = h('div.scroll'); bar = liquidBar(Object.entries(TABS), go);
  const net = h('div.offline.hidden', icon('cloud-off', 16), 'You’re offline. Messages send when you reconnect.');
  root = h('aside.side', h('div.deck', h('div.dpanel'), body), top, net, bar.el); fold = folding(root, top, body);
  const lim = h('div.limits'); net.after(lim); const limited = () => fill(lim, limitBar(openStanding)); X.on('ban', limited); limited();
  const online = () => net.classList.toggle('hidden', navigator.onLine);
  addEventListener('online', online); addEventListener('offline', online); online();
  for (const e of ['online', 'offline']) addEventListener(e, () => X.emit('chats'));
  fill($('#app'), root, h('main.main', h('div.empty.blank', brand(), h('h2', 'Pick a chat to start'), h('p', 'Your messages are end-to-end encrypted.'), h('div.row', h('button.btn', { onclick: addPerson }, icon('user-plus', 18), 'Add someone')))));
  let queued = false;
  // On a phone an open chat covers this screen, so it waits and catches up once when the chat closes.
  const small = matchMedia('(max-width: 820px)'), redraw = () => { if (queued || (S.open && small.matches)) return; queued = true; requestAnimationFrame(() => { queued = false; draw(); }); };
  for (const ev of ['opened', 'statuses', 'prefs', 'profile', 'starred', 'ban']) X.on(ev, redraw);
  // New messages change nothing on the You tab except the unread count.
  for (const ev of ['chats', 'users', 'calls']) X.on(ev, () => { if (S.tab === 'you') badge(); else redraw(); });
  X.on('look', () => drawTop());
  setInterval(redraw, 30000);
  go('chats');
}
export function go(tab) { S.tab = tab; archive = false; query = ''; drawTop(); body.scrollTop = 0; draw(true); }
function drawTop() {
  const t = S.tab, title = archive ? 'Archived' : t === 'chats' ? 'MaxChat' : TABS[t][1], old = was; was = title;
  fill(top, h('div.topbar', archive && iconBtn('arrow-left', 'Back', () => { archive = false; drawTop(); draw(); }),
    h('div.ttl', old && old !== title && h('h1.was', { 'aria-hidden': 'true' }, old), h('h1.is', title)),
    t === 'you' && dayNight(),
    t === 'calls' && iconBtn('phone', 'New call', (e) => menu(e.currentTarget, [['user-plus', 'New call', newCall], S.callLogs.length && ['trash-2', 'Clear call log', clearCalls]].filter(Boolean))),
    t === 'chats' && !archive && iconBtn('search', 'Search chats', () => fold.open('.search input'), 'hsearch'),
    t === 'chats' && !archive && iconBtn('plus', 'New chat', (e) => menu(e.currentTarget, [['user-plus', 'Add someone', addPerson], ['users', 'New group', newGroup], ['type', 'Write a status', compose], ['notebook-pen', 'Note to self', () => openChat(Object.values(S.chats).find(X.isSelf)?.id)]]))),
  t === 'chats' && !archive && [h('div.search', icon('search', 18), h('input.field', { type: 'search', placeholder: 'Search chats', 'aria-label': 'Search chats', oninput: (e) => { query = e.target.value.trim().toLowerCase(); draw(); } })), h('div.railbox', h('div', h('div.rail'))), h('div.chips')]);
  fold.measure();
}
// Statuses first, then the people you talk to most recently.
let railSig = '';
function drawRail(chats) {
  const box = $('.rail', top); if (!box) return;
  const { mine, others, done } = stories(), has = new Set(others.map(([u]) => u));
  const people = chats.filter((c) => !X.isGroup(c) && !X.isSelf(c) && !X.isRequest(c) && !X.blockedByMe(c) && !has.has(X.peerOf(c))).sort((a, b) => ms(b.updatedAt) - ms(a.updatedAt)).slice(0, 10);
  const first = (n) => h('span.ellip', String(n).split(' ')[0]), sig = JSON.stringify([mine?.length, S.profile?.name, S.profile?.avatar?.length, others.map(([u, l]) => [u, l.map((s) => done.has(s.id))]), people.map((c) => [c.id, X.titleOf(c), X.isOnline(X.peerOf(c)), X.photoOf(c)?.length])]);
  if (sig === railSig && box.firstChild) return;
  railSig = sig;
  fill(box, h('button', { onclick: () => (mine ? view(mine) : compose()), 'aria-label': mine ? 'My status' : 'Add a status' }, mine ? ringed(S.me, mine, done, 50) : [avatar(S.profile?.name, S.profile?.avatar, 60, S.me), h('span.plus', icon('plus', 14))], h('span', 'You')),
    others.map(([u, l]) => h('button', { onclick: () => view(l, others.map((o) => o[1])), 'aria-label': `Status from ${X.nameOf(u)}` }, ringed(u, l, done, 50), first(X.nameOf(u)))),
    people.map((c) => h('button', { onclick: () => openChat(c.id), 'aria-label': `Chat with ${X.titleOf(c)}` }, h('span.av', peerPhoto(c, 60), X.isOnline(X.peerOf(c)) && h('span.dot')), first(X.titleOf(c)))));
}
const needsReply = (c) => !X.isGroup(c) && c.last && c.last.by !== S.me && /\?(\s|$)/.test(S.previews[c.id]?.t || '');
const FILTERS = { all: ['All', () => true], unread: ['Unread', (c) => X.unreadOf(c) > 0], reply: ['Needs a reply', needsReply], groups: ['Groups', X.isGroup] };

// Your own folders join the built-in filters.
const folders = (all) => [...new Set(all.map((c) => X.mine(c.id).folder).filter(Boolean))].sort();
const filters = (all) => ({ ...FILTERS, ...Object.fromEntries(folders(all).map((n) => [`f:${n}`, [n, (c) => X.mine(c.id).folder === n]])) });
function folderSheet(c) {
  const now = X.mine(c.id).folder || '', name = h('input.field', { placeholder: 'New folder, like Work or Family', maxLength: 20, 'aria-label': 'New folder' });
  const put = async (n) => { await back(); X.setMine(c.id, { folder: n }); toast(n ? `Moved to ${n}` : 'Removed from folder'); };
  sheet('Move to folder', [folders(Object.values(S.chats)).map((n) => h('button.set', { onclick: () => put(n) }, icon('folder'), h('b.grow', n), n === now && icon('check'))), now && h('button.set', { onclick: () => put('') }, icon('x'), h('b', 'Remove from folder')),
    h('div.row', { style: 'margin-top:12px' }, name, h('button.btn', { onclick: () => { const n = name.value.trim(); if (n) put(n); else toast('Give the folder a name.'); } }, 'Create'))]);
}
// On touch screens: swipe a chat right to pin it, left to archive it.
function swipe(row, c) {
  const mine = X.mine(c.id); let x0, y0, dx = 0, on = false;
  row.append(h('span.sw.l', icon('pin', 21)), h('span.sw.r', icon('archive', 21)));
  row.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; dx = 0; on = false; }, { passive: true });
  row.addEventListener('touchmove', (e) => { const x = e.touches[0].clientX - x0, y = Math.abs(e.touches[0].clientY - y0); if (!on && !(Math.abs(x) > 14 && Math.abs(x) > y * 1.8)) return; on = true; const was = Math.abs(dx); dx = Math.sign(x) * Math.min(96, Math.abs(x) * 0.75); row.classList.add('dragging'); row.style.transform = `translateX(${dx}px)`; row.classList.toggle('armed', Math.abs(dx) > 62); if (was <= 62 && Math.abs(dx) > 62) buzz(12); }, { passive: true });
  const end = () => { if (!on) return; const d = dx; dx = 0; row.classList.remove('dragging', 'armed'); row.style.transform = ''; row.dataset.swiped = 1; setTimeout(() => delete row.dataset.swiped, 80); if (d > 62) X.setMine(c.id, { pin: mine.pin ? 0 : Date.now() }); else if (d < -62) { X.setMine(c.id, { arch: mine.arch ? 0 : 1 }); toast(mine.arch ? 'Moved back to chats' : 'Archived'); } };
  row.addEventListener('touchend', end); row.addEventListener('touchcancel', () => { dx = 0; end(); });
}

let count = -1;
function badge() { const n = Object.values(S.chats).filter((c) => X.unreadOf(c) && !X.isMuted(c.id) && !X.mine(c.id).arch).length; if (n !== count) { count = n; bar.badge(0, n); } }
function draw(tabChanged) {
  const chats = Object.values(S.chats);
  shiftSilk(bar.set(S.tab)); badge();
  if (tabChanged) { body.classList.add('tabin'); clearTimeout(body.settle); body.settle = setTimeout(() => body.classList.remove('tabin'), 760); }
  requestAnimationFrame(() => fold.room());
  if (S.tab === 'chats') drawChats(chats);
  else if (S.tab === 'status') fill(body, statusTab());
  else if (S.tab === 'calls') fill(body, callsTab());
  else if (tabChanged || !body.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') fill(body, youTab());
}
function drawChats(all) {
  drawRail(all);
  const fs = filters(all);
  if (!fs[S.filter]) S.filter = 'all';
  const chips = $('.chips', top), f = fs[S.filter][1];
  if (chips) {
    const keys = Object.keys(fs);
    if (chips.dataset.keys !== keys.join()) { chips.dataset.keys = keys.join(); fill(chips, keys.map((k) => h('button.chip', { 'data-f': k, onclick: () => { if (S.filter === k) return; const dir = Math.sign(keys.indexOf(k) - keys.indexOf(S.filter)); buzz(6); fold.rest(); flowList(body, () => { S.filter = k; draw(); }, dir); const on = chips.querySelector('.on'); chips.scrollTo({ left: on.offsetLeft - (chips.clientWidth - on.offsetWidth) / 2, behavior: 'smooth' }); } }, h('span', fs[k][0]), h('b')))); }
    chips.querySelectorAll('.chip').forEach((el) => { const k = el.dataset.f, n = k === 'unread' || k === 'reply' ? all.filter(fs[k][1]).length : 0; el.classList.toggle('on', S.filter === k); el.setAttribute('aria-pressed', String(S.filter === k)); el.lastChild.textContent = n || ''; });
    glide(chips);
  }
  if (!S.ready) { fill(body, Array.from({ length: 7 }, () => h('div.skel', h('i'), h('span', h('i'), h('i'))))); return; }
  const visible = all.filter((c) => !(X.blockedByMe(c) && !query));
  const reqs = visible.filter(X.isRequest), rest = visible.filter((c) => !X.isRequest(c));
  const list = rest.filter((c) => query ? `${X.titleOf(c)} ${S.previews[c.id]?.t || ''}`.toLowerCase().includes(query) : !!X.mine(c.id).arch === archive && (archive || f(c)))
    .sort((a, b) => (X.mine(b.id).pin || 0) - (X.mine(a.id).pin || 0) || ms(b.updatedAt) - ms(a.updatedAt));
  const nArch = rest.filter((c) => X.mine(c.id).arch).length, onlySelf = !rest.some((c) => !X.isSelf(c)) && !reqs.length;
  patch(body, [!archive && !query && reqs.length > 0 && [h('div.sec', 'Wants to chat'), reqs.map(chatRow), h('div.sec', 'Chats')],
    !archive && !query && S.filter === 'all' && nArch > 0 && h('button.item', { onclick: () => { archive = true; drawTop(); draw(); } }, h('span.ic', { style: 'width:54px;justify-content:center;color:var(--ink2)' }, icon('archive')), h('b.grow', { style: 'font-weight:600' }, 'Archived'), h('span.muted.small', nArch)),
    list.map(chatRow),
    !list.length && !onlySelf && h('div.empty', h('p', query ? `Nothing matches “${query}”.` : S.filter === 'reply' ? 'Nobody is waiting on you.' : 'Nothing here yet.')),
    onlySelf && !query && S.filter === 'all' && h('div.empty', h('h2', 'Bring someone in'), h('p', 'Swap MIDs to start. No phone numbers needed.'), h('button.btn', { onclick: addPerson }, icon('user-plus', 18), 'Add someone'), h('p.small', 'Your MID is ', h('b', S.profile?.autoUserId)))]);
}
const TICKS = { pending: 'clock', sent: 'check', delivered: 'check-check', read: 'check-check' };
// A row is only built again when something it shows has changed.
const rowsMade = new Map();
function chatRow(c) {
  const photo = X.photoOf(c) || '', pv = S.previews[c.id] || {}, l = c.last;
  const sig = JSON.stringify([X.titleOf(c), photo.length, photo.slice(-40), X.peerOf(c), X.isGroup(c), X.isRequest(c), X.unreadOf(c), S.open === c.id, draftOf(c.id), X.others(c).some((u) => Date.now() - (c.typing?.[u] || 0) < 6000), pv.t, !!pv.ok,
    l && [l.by, l.type, l.by === S.me && !X.isSelf(c) && l.type !== 'sys' && X.tickOf(c, { ts: ms(l.ts) }), X.nameOf(l.by)], listTime(l?.ts || c.updatedAt), X.mine(c.id), X.isMuted(c.id), !X.isGroup(c) && !X.isSelf(c) && X.isOnline(X.peerOf(c)), needsReply(c)]);
  const old = rowsMade.get(c.id); if (old?.sig === sig) return old.el;
  const el = makeRow(c); rowsMade.set(c.id, { sig, el }); return el;
}
function makeRow(c) {
  const un = X.unreadOf(c), l = c.last, mine = X.mine(c.id), p = X.peerOf(c), draft = draftOf(c.id);
  const typing = X.others(c).some((u) => Date.now() - (c.typing?.[u] || 0) < 6000), tick = l && l.by === S.me && !X.isSelf(c) && l.type !== 'sys' && X.tickOf(c, { ts: ms(l.ts) });
  const text = X.isRequest(c) ? 'Tap to answer their request' : (S.previews[c.id]?.t || (X.isSelf(c) ? 'Keep notes, links and files here' : 'Say hello'));
  // Say who wrote it: You, or the person's first name.
  const own = S.previews[c.id]?.t && !X.isRequest(c), who = own && !X.isSelf(c) && l && !['sys', 'call'].includes(l.type) && `${l.by === S.me ? 'You' : X.nameOf(l.by).split(' ')[0]}:`, line = own ? previewLine(l?.type, text) : text;
  const row = h('button.item', { 'data-key': c.id, class: `${un ? 'unread' : ''} ${S.open === c.id ? 'on' : ''}`, onclick: () => { if (!row.dataset.swiped) openChat(c.id); } },
    h('span.av', peerPhoto(c, 54), !X.isGroup(c) && !X.isSelf(c) && X.isOnline(p) && h('span.dot', { title: 'Online' })),
    h('span.grow', h('span.t', h('b.ellip', X.titleOf(c)), h('time', listTime(l?.ts || c.updatedAt))),
      h('span.s', typing ? h('span.ellip', { style: 'color:var(--good)' }, dots(), ' typing') : draft ? h('span.ellip', h('b', { style: 'color:var(--accent)' }, 'Draft '), draft)
        : [tick && h('span.ic', { style: tick === 'read' ? 'color:var(--accent)' : '' }, icon(TICKS[tick], 15)), who && h('b.who-said', who), typeof line === 'string' ? h('span.ellip', line) : line],
      X.isMuted(c.id) && icon('bell-off', 14), mine.pin && icon('pin', 14), needsReply(c) && h('span.tag', 'Asked you'), un > 0 && h('span.badge', un))));
  const opts = (at) => menu(at, [
    ['pin', mine.pin ? 'Unpin chat' : 'Pin chat', () => X.setMine(c.id, { pin: mine.pin ? 0 : Date.now() })],
    [X.isMuted(c.id) ? 'bell' : 'bell-off', X.isMuted(c.id) ? 'Unmute' : 'Mute', () => X.setMine(c.id, { mute: X.isMuted(c.id) ? 0 : 9e15 })],
    ['folder', 'Move to folder', () => folderSheet(c)],
    ['archive', mine.arch ? 'Move out of archive' : 'Archive', () => X.setMine(c.id, { arch: mine.arch ? 0 : 1 })],
    un > 0 && ['check-check', 'Mark as read', () => X.markRead(c.id)],
  ]);
  row.oncontextmenu = (e) => { e.preventDefault(); buzz(12); opts({ x: e.clientX, y: e.clientY }); };
  if (!X.isRequest(c)) swipe(row, c);
  return row;
}

// ---- add people and groups ------------------------------------------------------------
export function addPerson() {
  const code = h('input.field.center', { maxLength: 6, placeholder: 'ABC123', 'aria-label': 'Their MID', 'data-focus': true, autocapitalize: 'characters', autocomplete: 'off', style: 'font-size:24px;letter-spacing:.2em;font-weight:700;text-transform:uppercase' });
  const err = h('div.err', { role: 'alert' }), btn = h('button.btn.full', 'Start chat');
  btn.onclick = async () => {
    const id = code.value.trim().toUpperCase();
    if (!/^[A-Z0-9]{4,6}$/.test(id)) { err.textContent = 'A MID is 6 letters and numbers.'; return; }
    btn.disabled = true; err.textContent = '';
    try {
      const u = await X.findByCode(id);
      if (!u) err.textContent = 'Nobody has that MID. Check it with them.';
      else if (u.uid === S.me) err.textContent = 'That’s your own MID.';
      else { const cid = await X.ensureDm(u.uid); await back(); openChat(cid); }
    } catch (e) { err.textContent = e.code === 'unavailable' ? 'You seem to be offline.' : e.message; }
    btn.disabled = false;
  };
  code.onkeydown = (e) => { if (e.key === 'Enter') btn.click(); };
  sheet('Add someone', [h('p.muted', { style: 'margin-bottom:14px' }, 'Type their MID (Max ID): 6 letters and numbers.'), code, err, btn,
    h('div.hero', { style: 'margin-top:22px;padding-bottom:0' }, h('span.muted.small', 'Or share yours'), h('span.code', S.profile.autoUserId), h('button.btn.ghost.sm', { onclick: shareId }, icon('share-2', 17), 'Share my MID'))]);
}
export async function shareId() {
  const text = `Chat with me on MaxChat. My MID (Max ID) is ${S.profile.autoUserId}`;
  if (navigator.share) { try { await navigator.share({ text }); } catch { /* closed */ } } else { try { await navigator.clipboard.writeText(text); toast('Invite copied'); } catch { toast(`Your MID is ${S.profile.autoUserId}`); } }
}
export function peoplePicker(uids, onchange) {
  const picked = new Set();
  return h('div', uids.map((u) => h('label.item', h('input', { type: 'checkbox', onchange: (e) => { if (e.target.checked) picked.add(u); else picked.delete(u); onchange([...picked]); } }), avatar(X.nameOf(u), S.users[u]?.avatar, 40, u), h('b.ellip', X.nameOf(u)))));
}
function newGroup() {
  const people = X.contacts();
  if (!people.length) { toast('Add someone first, then make a group.'); return; }
  let uids = [], photo = null;
  const name = h('input.field', { placeholder: 'Group name', 'aria-label': 'Group name', maxLength: 60, 'data-focus': true }), pic = h('button', { 'aria-label': 'Add group photo', onclick: async () => { const f = await pickFile('image/*'); if (f) { photo = await prepAvatar(f); fill(pic, avatar('G', photo, 54)); } } }, h('span.avatar', { style: 'width:54px;height:54px;background:var(--field);color:var(--ink2)' }, icon('camera')));
  const desc = h('textarea.field', { placeholder: 'Description (optional)', 'aria-label': 'Group description', maxLength: X.DESC_MAX, rows: 2, style: 'margin-bottom:12px' });
  const btn = h('button.btn.full', { disabled: true }, 'Create group'), check = () => { btn.disabled = !name.value.trim() || !uids.length; };
  name.oninput = check;
  btn.onclick = async () => { btn.disabled = true; try { const cid = await X.createGroup(name.value.trim(), uids, photo, desc.value.trim()); await back(); openChat(cid); } catch (e) { toast(e.message); check(); } };
  sheet('New group', [h('div.row', { style: 'margin-bottom:12px' }, pic, name), desc, h('h3', 'People'), peoplePicker(people, (x) => { uids = x; check(); }), h('div.stick', btn)]);
}
