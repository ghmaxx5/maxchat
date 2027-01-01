// Chat details: people, privacy, shared media, group management.
import * as X from './data.js';
import { report } from './report.js';
import { S } from './data.js';
import { peerPhoto } from './view.js';
import { h, icon, fill, toast, avatar, copyText, bytes, when } from './util.js';
import { row, group } from './ui.js';
import { glide } from './liquid.js';
import { wallPage } from './walls.js';
import { back, sheet, menu, confirmBox } from './nav.js';
import { choices, viewer } from './message.js';
import { startCall } from './calls.js';
import { openTogether } from './together.js';
import { openChat } from './chat.js';
import { peoplePicker } from './home.js';
import { pickFile, prepAvatar } from './media.js';
import { safetyNumber } from './crypto.js';

const TTL = { 0: 'Off', 86400: '24 hours', 604800: '7 days', 7776000: '90 days' };
const guard = (p) => p.catch((e) => toast(e.message));

export function openInfo(cid, list, jumpTo) {
  const box = h('div'), shared = gallery(cid, jumpTo), draw = () => { if (S.chats[cid]) fill(box, body(cid, shared)); };
  draw();
  const off = [X.on('chats', draw), X.on('users', draw)];
  sheet('Details', box, { cls: 'page details', onclose: () => off.forEach((f) => f()) });
}
// Photos, files and links from the chat, loaded once when the page opens.
function gallery(cid, jumpTo) {
  const tabs = h('div.tabs'), box = h('div.gal', h('div.tiles', Array.from({ length: 4 }, () => h('span.skel')))), el = h('section.shared', h('div.sec', 'Shared here'), tabs, box);
  const go = (m) => async () => { await back(); jumpTo(m.id); };
  X.recent(cid).then((all) => {
    const links = all.flatMap((m) => [...(m.type === 'text' && m.b.t || '').matchAll(/https?:\/\/[^\s<>"']+/g)].map((x) => ({ m, url: x[0].replace(/[).,!?]+$/, '') })));
    const sets = { photos: ['Photos', all.filter((m) => ['image', 'video'].includes(m.type) && m.b.media)], files: ['Files', all.filter((m) => m.type === 'file' && m.b.media)], links: ['Links', links] };
    let now = Object.keys(sets).find((k) => sets[k][1].length); if (!now) { el.classList.add('none'); fill(box, h('p.muted.small', 'Photos, files and links you share here are collected in this spot.')); return; }
    const draw = () => {
      fill(tabs, Object.entries(sets).map(([k, [l, x]]) => h('button', { type: 'button', class: k === now ? 'on' : '', 'aria-pressed': String(k === now), onclick: () => { const ks = Object.keys(sets), d = ks.indexOf(k) - ks.indexOf(now); if (!d) return; now = k; draw(); if (!matchMedia('(prefers-reduced-motion: reduce)').matches) box.animate([{ transform: `translateX(${d > 0 ? 44 : -44}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 380, easing: 'cubic-bezier(.22, 1.2, .36, 1)' }); } }, `${l} ${x.length || ''}`))); glide(tabs);
      const x = sets[now][1].slice(0, 60);
      fill(box, !x.length ? h('p.muted.small', { style: 'padding:10px 4px' }, `No ${now} yet.`) : now === 'photos' ? h('div.tiles', x.map((m) => { const b = h('button', { 'aria-label': `${m.type === 'video' ? 'Video' : 'Photo'} from ${X.nameOf(m.sender)}`, onclick: go(m), style: /^data:image\/jpeg;base64,[\w+/=]+$/.test(m.b.media.thumb || '') ? `background-image:url(${m.b.media.thumb})` : '' }, m.type === 'video' && icon('play', 22)); if (m.type === 'image') X.mediaUrl(cid, m.b.media).then(({ url }) => { b.style.backgroundImage = `url(${url})`; }).catch(() => {}); return b; }))
        : now === 'files' ? x.map((m) => h('button.item', { onclick: go(m) }, h('span.fic', icon('file-text', 20)), h('span.grow', h('b.ellip', { style: 'display:block' }, m.b.media.name || 'Document'), h('small.muted', `${bytes(m.b.media.size || 0)} · ${when(m.ts)}`))))
          : x.map(({ m, url }) => h('div.item', h('span.fic', icon('link', 19)), h('a.grow', { href: url, target: '_blank', rel: 'noopener noreferrer' }, h('b.ellip', { style: 'display:block' }, url.replace(/^https?:\/\/(www\.)?/, '')), h('small.muted', `${X.nameOf(m.sender)} · ${when(m.ts)}`)), h('button.linkb.small', { onclick: go(m) }, 'Show'))));
    };
    draw();
  }).catch(() => el.remove());
  return el;
}
function body(cid, shared) {
  const c = S.chats[cid], grp = X.isGroup(c), self = X.isSelf(c), p = X.peerOf(c), u = S.users[p], admin = grp && c.admins.includes(S.me), photo = X.photoOf(c), first = X.titleOf(c).split(' ')[0];
  const seen = grp ? `Group, ${c.members.length} people` : self ? 'Only you can see this' : X.isOnline(p) ? 'online' : u?.lastSeen ? `last seen ${when(u.lastSeen).replace('Today, ', 'today at ').replace('Yesterday, ', 'yesterday at ')}` : '';
  const change = async () => { const f = await pickFile('image/*'); if (f) guard(X.setGroupInfo(cid, { avatar: await prepAvatar(f) })); };
  const both = !grp && !self ? Object.values(S.chats).filter((x) => X.isGroup(x) && x.members.includes(p)) : [], muted = X.isMuted(cid);
  const act = (ic, label, fn, on) => h('button', { class: on ? 'on' : '', onclick: fn }, icon(ic, 22), label), leave = (fn) => async () => { await back(); fn(); };
  return [
    h('div.dhero', { class: photo ? 'pic' : '' }, h('div.dcover', { style: photo ? `background-image:url("${photo}")` : '' }),
      h('button.dface', { 'aria-label': admin ? 'Change group photo' : 'View photo', onclick: () => (admin ? change() : photo && viewer(photo, 'image', X.titleOf(c))) }, peerPhoto(c, 124), !grp && !self && X.isOnline(p) && h('span.dot'), admin && h('span.dcam', icon('camera', 17))),
      h('h2', X.titleOf(c)), seen && h('span.dseen', { class: seen === 'online' ? 'live' : '' }, seen), !grp && !self && u?.bio && h('p.dbio', u.bio), grp && about(cid, admin),
      !grp && !self && u && h('button.dchip', { onclick: () => copyText(u.autoUserId, 'MID copied') }, 'MID ', h('b', u.autoUserId), icon('copy', 14))),
    !self && h('div.acts', !X.isRequest(c) && [act('phone', 'Call', leave(() => startCall(cid, false))), act('video', 'Video', leave(() => startCall(cid, true)))], act('list-todo', 'Tasks', leave(() => openTogether(cid))), act(muted ? 'bell-off' : 'bell', muted ? 'Unmute' : 'Mute', () => (muted ? X.setMine(cid, { mute: 0 }) : muteFor(cid)), muted)),
    shared,
    group('This chat', self && row('list-todo', 'Tasks', 'Your own to-do list', leave(() => openTogether(cid))),
      !self && row('timer', 'Disappearing messages', TTL[c.ttl || 0], () => choices('New messages disappear after', Object.entries(TTL).map(([s, label]) => [label, async () => { await guard(X.updateChat(cid, { ttl: +s })); X.note(cid, +s ? `${S.profile.name} set messages to disappear after ${label}` : `${S.profile.name} turned off disappearing messages`); }]))),
      row('palette', 'Wallpaper', 'Your photo, a colour or a style', () => wallPage(cid)), admin && row('pencil', 'Rename group', null, () => rename(cid))),
    grp && [h('div.sec', `People (${c.members.length})`), h('div.set-group.people', admin && h('button.item', { onclick: () => addPeople(cid) }, h('span.fic.add', icon('user-plus', 20)), h('b.grow', 'Add people')),
      [...c.members].sort((a, b) => (b === S.me) - (a === S.me) || c.admins.includes(b) - c.admins.includes(a) || X.nameOf(a).localeCompare(X.nameOf(b))).map((m) => h('button.item', { disabled: m === S.me, onclick: (e) => memberMenu(e.currentTarget, c, m, admin) }, h('span.av', avatar(m === S.me ? S.profile.name : X.nameOf(m), m === S.me ? S.profile.avatar : S.users[m]?.avatar, 44, m), m !== S.me && X.isOnline(m) && h('span.dot')), h('span.grow', h('b.ellip', { style: 'display:block' }, m === S.me ? 'You' : X.nameOf(m)), (m === S.me ? S.profile.bio : S.users[m]?.bio) && h('small.ellip.muted', { style: 'display:block' }, m === S.me ? S.profile.bio : S.users[m].bio)), c.admins.includes(m) && h('span.badge', 'Admin'))))],
    both.length > 0 && [h('div.sec', 'Groups you share'), h('div.set-group.people', both.map((g) => h('button.item', { onclick: leave(() => openChat(g.id)) }, avatar(X.titleOf(g), X.photoOf(g), 44, g.id), h('span.grow', h('b.ellip', { style: 'display:block' }, X.titleOf(g)), h('small.muted', `${g.members.length} people`)))))],
    !self && group('Privacy', !grp && row('shield-check', 'Security code', X.canEncrypt(c) ? 'End-to-end encrypted' : 'Not encrypted until they update', () => security(p)),
      !grp && !X.isRequest(c) && row(X.statusMuted(p) ? 'bell' : 'bell-off', X.statusMuted(p) ? 'Unmute status' : 'Mute status', X.statusMuted(p) ? `${first}’s updates are hidden` : `Hide ${first}’s updates from the main list`, () => X.muteStatus(p, !X.statusMuted(p))),
      !grp && row('ban', X.blockedByMe(c) ? 'Unblock' : `Block ${first}`, X.blockedByMe(c) ? null : 'They can’t message or call you', async () => { const b = !X.blockedByMe(c); if (!b || await confirmBox(`Block ${X.titleOf(c)}?`, 'They can’t message or call you, and you can’t message them.', 'Block', true)) guard(X.block(cid, b)); }, !X.blockedByMe(c)),
      !self && row('flag', grp ? 'Report group' : `Report ${first}`, 'MaxTech looks at every report', () => report({ kind: grp ? 'group' : 'account', uid: grp ? cid : p, cid }), true),
      grp && row('log-out', 'Leave group', 'You won’t get new messages from it', async () => { if (await confirmBox('Leave this group?', 'You won’t get new messages from it.', 'Leave', true)) { await back(); guard(X.leaveGroup(cid)); } }, true)),
  ];
}
const muteFor = (cid) => choices('Mute for', [['8 hours', 288e5], ['1 week', 6048e5], ['Always', 9e15]].map(([l, t]) => [l, () => X.setMine(cid, { mute: t > 1e15 ? t : Date.now() + t })]));
async function security(uid) {
  const theirs = S.pins[uid]?.[0];
  if (!theirs) { toast('They need to open the new MaxChat first.'); return; }
  const n = await safetyNumber(S.profile.pubKey, theirs);
  sheet('Security code', [h('p.muted', `Compare this with ${X.nameOf(uid)} in person or on a call. If both match, nobody is in between.`), h('div.safety', n.map((x) => h('span', x))), h('button.btn.ghost.full', { onclick: () => copyText(n.join(' ')) }, icon('copy', 18), 'Copy')]);
}
function memberMenu(el, c, m, admin) {
  const isAd = c.admins.includes(m), known = S.chats[X.dmId(m)];
  menu(el, [
    ['message-circle', 'Message', async () => { try { const cid = await X.ensureDm(m); while (document.querySelector('.overlay')) await back(); openChat(cid); } catch (e) { toast(e.message); } }],
    admin && ['crown', isAd ? 'Remove as admin' : 'Make admin', () => guard(X.setAdmin(c.id, m, !isAd))],
    admin && ['trash-2', 'Remove from group', async () => { if (await confirmBox(`Remove ${X.nameOf(m)}?`, 'They won’t be able to read new messages.', 'Remove', true)) { await guard(X.setMembers(c.id, S.chats[c.id].members.filter((x) => x !== m))); X.note(c.id, `${S.profile.name} removed ${X.nameOf(m)}`); } }, true],
  ].filter(Boolean), !known && h('p.muted.small', { style: 'padding:4px 12px' }, 'You haven’t chatted yet'));
}
function addPeople(cid) {
  const c = S.chats[cid], can = X.contacts().filter((u) => !c.members.includes(u));
  if (!can.length) { toast('Everyone you know is already here.'); return; }
  let uids = [];
  const btn = h('button.btn.full', { disabled: true, onclick: async () => { btn.disabled = true; try { await X.setMembers(cid, [...S.chats[cid].members, ...uids]); await back(); X.note(cid, `${S.profile.name} added ${uids.map(X.nameOf).join(', ')}`); } catch (e) { toast(e.message); btn.disabled = false; } } }, 'Add');
  sheet('Add people', [h('p.muted.small', 'They see messages from now on, not the history.'), peoplePicker(can, (x) => { uids = x; btn.disabled = !x.length; }), h('div.stick', btn)]);
}
// What the group is for. Everyone sees it; admins can change it.
function about(cid, admin) {
  const t = S.info[cid]?.desc || '';
  if (!t) return admin && h('button.dchip', { onclick: () => describe(cid) }, icon('plus', 15), 'Add group description');
  const p = h('p.dbio.gdesc', t.split(/(https?:\/\/[^\s<>"']+)/g).map((x, i) => (i % 2 ? h('a', { href: x, target: '_blank', rel: 'noopener noreferrer' }, x) : x)));
  const more = h('button.linkb.small.hidden', { 'aria-expanded': 'false', onclick: () => { const on = p.classList.toggle('all'); more.textContent = on ? 'Show less' : 'Show more'; more.setAttribute('aria-expanded', String(on)); } }, 'Show more');
  setTimeout(() => more.classList.toggle('hidden', p.scrollHeight <= p.clientHeight + 2), 60);
  return [p, h('div.row', { style: 'justify-content:center;gap:14px' }, more, admin && h('button.linkb.small', { onclick: () => describe(cid) }, 'Edit description'))];
}
function describe(cid) {
  const was = S.info[cid]?.desc || '', n = h('small.count'), i = h('textarea.field', { value: was, rows: 5, maxLength: X.DESC_MAX, placeholder: 'What is this group for? Add rules, dates or links.', 'aria-label': 'Group description', 'data-focus': true, oninput: () => put() }), put = () => { n.textContent = `${i.value.length}/${X.DESC_MAX}`; }; put();
  sheet('Group description', [i, h('div.frow', { style: 'margin:6px 2px 14px' }, h('small.muted', 'Everyone in the group can see this.'), n), h('button.btn.full', { onclick: async () => { const desc = i.value.trim(); await back(); if (desc === was) return; await guard(X.setGroupInfo(cid, { desc })); X.note(cid, `${S.profile.name} ${desc ? 'changed' : 'removed'} the group description`); } }, 'Save')]);
}
function rename(cid) {
  const i = h('input.field', { value: S.info[cid]?.name || '', maxLength: 60, 'aria-label': 'Group name', 'data-focus': true });
  sheet('Rename group', [i, h('div.row-end', h('button.btn', { onclick: async () => { const name = i.value.trim(); if (!name) return; await back(); await guard(X.setGroupInfo(cid, { name })); X.note(cid, `${S.profile.name} renamed the group to ${name}`); } }, 'Save'))]);
}
