// The Calls tab: a week at a glance, people you call most, and a log grouped by day.
import * as X from './data.js';
import { S } from './data.js';
import { h, icon, iconBtn, fill, toast, avatar, clock, dayLabel, ms, dur, buzz } from './util.js';
import { glide, flowList } from './liquid.js';
import { back, sheet, confirmBox } from './nav.js';
import { startCall, liveCall } from './calls.js';
import { liveRoom, openRooms, joinRoom } from './gcall.js';
import { openChat } from './chat.js';

const KINDS = { all: ['All', () => true], missed: ['Missed', (l) => l.type === 'missed'], out: ['Outgoing', (l) => l.type === 'outgoing'], video: ['Video', (l) => l.video] };
const LOOK = { missed: ['phone-missed', 'Missed'], incoming: ['phone-incoming', 'Incoming'], outgoing: ['phone-outgoing', 'Outgoing'] };
const look = (l) => LOOK[l.type] || LOOK.outgoing;
const cidOf = (l) => l.cid || (l.uid && X.dmId(l.uid));
const long = (s) => (s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min` : s >= 60 ? `${Math.round(s / 60)} min` : `${s || 0} sec`);
const result = (l) => (l.secs ? long(l.secs) : l.type === 'missed' ? 'Not answered' : l.type === 'incoming' ? 'Declined' : 'No answer');
const face = (l, size) => (l.cid ? avatar(l.name, S.chats[l.cid] && X.photoOf(S.chats[l.cid]), size, l.cid) : avatar(l.name, S.users[l.uid]?.avatar, size, l.uid || l.name));
const call = (l, video) => { if (S.chats[cidOf(l)]) startCall(cidOf(l), video); else toast('This chat is no longer available.'); };

// Calls in a row with the same person, on the same day, share one line. Missed ones stay apart.
function stack(logs) {
  const out = [];
  for (const l of logs) {
    const g = out.at(-1), day = dayLabel(l.time);
    if (g && g.day === day && cidOf(g.top) === cidOf(l) && g.top.name === l.name && (g.top.type === 'missed') === (l.type === 'missed')) g.all.push(l);
    else out.push({ day, top: l, all: [l] });
  }
  return out;
}
// The call that is running right now, with its own controls.
let live, rooms;
function drawLive() {
  if (!live) return;
  fill(rooms, openRooms().map(({ c: g, people }) => h('div.clive.joinable', h('div.clmain', h('span.clface', h('i'), h('i'), avatar(X.titleOf(g), X.photoOf(g), 58, g.id)), h('span.grow', h('small', icon('users', 14), 'Group call happening now'), h('b.ellip', X.titleOf(g)), h('span.cltime', people.map((p) => (p.uid === S.me ? 'You' : X.nameOf(p.uid).split(' ')[0])).join(', ')))), h('div.clctl', h('button.back', { onclick: () => joinRoom(g.id, false) }, 'Join with voice'), h('button', { 'aria-label': 'Join with video', title: 'Join with video', style: 'min-width:62px', onclick: () => joinRoom(g.id, true) }, icon('video', 21))))));
  const c = liveCall() || liveRoom(); live.classList.toggle('open', !!c); live.inert = !c;
  if (!c) return; // the old card folds away as it is
  const g = c.cid && S.chats[c.cid], name = g ? X.titleOf(g) : X.nameOf(c.uid), ctl = (ic, label, fn, cls = '') => h('button', { class: cls, 'aria-label': label, title: label, onclick: fn }, icon(ic, 21));
  fill(live.firstChild, h('div.clive', { class: c.on ? 'on' : '' },
    h('button.clmain', { onclick: c.show, 'aria-label': `Return to call with ${name}` }, h('span.clface', h('i'), h('i'), avatar(name, g ? X.photoOf(g) : S.users[c.uid]?.avatar, 58, c.cid || c.uid)),
      h('span.grow', h('small', icon(c.video ? 'video' : 'phone', 14), g ? `Group call, ${c.count} in it` : c.on ? `${c.video ? 'Video' : 'Voice'} call in progress` : `${c.out ? 'Outgoing' : 'Incoming'} ${c.video ? 'video' : 'voice'} call`), h('b.ellip', name), h('span.cltime', c.text))),
    h('div.clctl', c.on && ctl(c.muted ? 'mic-off' : 'mic', c.muted ? 'Unmute' : 'Mute', c.mute, c.muted ? 'off' : ''), h('button.back', { onclick: c.show }, c.ringing ? 'Answer' : 'Return to call'), ctl('phone-off', c.ringing ? 'Decline' : g ? 'Leave call' : 'End call', () => c.end(), 'end'))));
}
X.on('callstate', drawLive);
X.on('calltick', (t) => { const el = live?.querySelector('.cltime'); if (el) el.textContent = t; });
let kind = 'all', root, tabs, list, head;
export function callsTab() {
  if (!root) {
    head = h('div'); live = h('div.clwrap', h('div')); list = h('div.clist');
    tabs = h('div.tabs', Object.entries(KINDS).map(([k, [label]]) => h('button', { type: 'button', 'data-k': k, onclick: () => { if (k === kind) return; const ks = Object.keys(KINDS), dir = Math.sign(ks.indexOf(k) - ks.indexOf(kind)); buzz(6); flowList(list, () => { kind = k; draw(); }, dir); } }, label)));
    rooms = h('div.clrooms'); root = h('div.clog', live, rooms, head, tabs, list);
  }
  draw(); drawLive();
  return root;
}
function draw() {
  const logs = S.callLogs;
  drawHead(logs);
  tabs.classList.toggle('hidden', !logs.length);
  tabs.querySelectorAll('button').forEach((b) => { const on = b.dataset.k === kind; b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); });
  glide(tabs);
  if (!logs.length) { fill(list, h('div.empty', h('span.mark', icon('phone-call', 28)), h('h2', 'No calls yet'), h('p', 'Voice and video calls you make or miss are listed here.'), h('button.btn', { onclick: newCall }, icon('phone', 18), 'Start a call'))); return; }
  const rows = [], groups = stack(logs.filter(KINDS[kind][1])); let day;
  for (const g of groups) {
    if (g.day !== day) { day = g.day; rows.push(h('h3.cday', { 'data-key': `d${day}` }, day)); }
    rows.push(line(g));
  }
  fill(list, rows.length ? rows : h('div.empty', h('p', kind === 'missed' ? 'No missed calls.' : 'Nothing here yet.')));
}
function line(g) {
  const l = g.top, missed = l.type === 'missed', [ic, label] = look(l);
  return h('div.crow', { 'data-key': l.id, class: missed ? 'missed' : l.type },
    h('button.cmain', { onclick: () => details(l), 'aria-label': `${l.name}, ${label.toLowerCase()} ${l.video ? 'video' : 'voice'} call, ${clock(l.time)}` },
      h('span.cface', face(l, 50), h('span.cdir', icon(ic, 13))),
      h('span.grow', h('span.cname', h('b.ellip', l.name), g.all.length > 1 && h('span.times', `${g.all.length}×`)), h('span.csub', `${label} · ${result(l)}`)),
      h('time', clock(l.time))),
    iconBtn(l.video ? 'video' : 'phone', `${l.video ? 'Video' : 'Voice'} call ${l.name}`, () => call(l, !!l.video), 'cback'));
}
function drawHead(logs) {
  if (!logs.length) { fill(head); return; }
  const start = new Date().setHours(0, 0, 0, 0) - 6 * 864e5, week = logs.filter((l) => ms(l.time) >= start);
  const days = Array.from({ length: 7 }, (_, i) => { const at = new Date(start); at.setDate(at.getDate() + i); const mine = week.filter((l) => new Date(ms(l.time)).toDateString() === at.toDateString()); return { at, n: mine.length, miss: mine.filter((l) => l.type === 'missed').length }; });
  const most = Math.max(1, ...days.map((d) => d.n)), talk = week.reduce((a, l) => a + (l.secs || 0), 0), missed = week.filter((l) => l.type === 'missed').length;
  const count = new Map(); for (const l of logs) if (S.chats[cidOf(l)]) { const c = count.get(cidOf(l)) || { l, n: 0 }; c.n++; count.set(cidOf(l), c); }
  const often = [...count.values()].sort((a, b) => b.n - a.n).slice(0, 8);
  fill(head,
    h('div.cweek', h('div.grow', h('small', 'Talk time, last 7 days'), h('strong', long(talk)), h('p', `${week.length} call${week.length === 1 ? '' : 's'}${missed ? `, ${missed} missed` : ''}`)),
      h('div.cbars', { role: 'img', 'aria-label': `Calls per day: ${days.map((d) => `${dayLabel(d.at)} ${d.n}`).join(', ')}` }, days.map((d) => h('span', h('i', { class: d.n ? '' : 'none', style: `height:${d.n ? 16 + 84 * d.n / most : 7}%` }, d.miss > 0 && h('u', { style: `height:${100 * d.miss / d.n}%` })), h('em', d.at.toLocaleDateString([], { weekday: 'narrow' })))))),
    h('div.often', h('button', { onclick: newCall }, h('span.newcall', icon('user-plus', 22)), h('span.ellip', 'New call')),
      often.map(({ l }) => h('button', { onclick: () => details(l), 'aria-label': `Calls with ${l.name}` }, face(l, 54), h('span.ellip', l.name.split(' ')[0])))));
}
function details(l) {
  const mine = S.callLogs.filter((x) => cidOf(x) === cidOf(l) && x.name === l.name), talk = mine.reduce((a, x) => a + (x.secs || 0), 0), act = (ic, label, fn) => h('button', { onclick: async () => { await back(); fn(); } }, h('span', icon(ic, 21)), label);
  sheet('Call details', [
    h('div.cwho', face(l, 78), h('h2', l.name), h('p.muted', `${mine.length} call${mine.length === 1 ? '' : 's'} · ${long(talk)} of talking`)),
    h('div.cacts', act('phone', 'Voice', () => call(l, false)), act('video', 'Video', () => call(l, true)), act('message-circle', 'Message', () => (S.chats[cidOf(l)] ? openChat(cidOf(l)) : toast('This chat is no longer available.')))),
    h('div.chist', mine.slice(0, 40).map((x) => h('div', { class: x.type }, h('span.cdir', icon(look(x)[0], 15)), h('span.grow', h('b', `${look(x)[1]} ${x.video ? 'video' : 'voice'} call`), h('small', `${dayLabel(x.time)}, ${clock(x.time)}`)), h('span.csecs', x.secs ? dur(x.secs) : result(x))))),
    h('button.btn.ghost.full', { style: 'margin-top:16px', onclick: async () => { if (await confirmBox(`Remove calls with ${l.name}?`, 'They are removed from your log only.', 'Remove', true)) { X.dropCallLogs(mine.map((x) => x.id)); back(); } } }, icon('trash-2', 18), 'Remove from log')]);
}
export function clearCalls() {
  confirmBox('Clear your call log?', 'This removes the calls listed here from your account. It can’t be undone.', 'Clear', true).then((yes) => { if (yes) X.dropCallLogs(S.callLogs.map((l) => l.id)); });
}
export function newCall() {
  const people = X.contacts(), groups = Object.values(S.chats).filter((c) => X.isGroup(c) && c.members.length > 1);
  if (!people.length && !groups.length) { toast('Add someone first, then you can call them.'); return; }
  const go = (u, video) => async () => { await back(); startCall(X.dmId(u), video); };
  const gone = (c, video) => async () => { await back(); joinRoom(c.id, video); };
  sheet('New call', [groups.map((c) => h('div.item', avatar(X.titleOf(c), X.photoOf(c), 46, c.id), h('span.grow', h('b.ellip', X.titleOf(c)), h('small.muted', { style: 'display:block' }, `${c.members.length} people`)), iconBtn('phone', `Voice call ${X.titleOf(c)}`, gone(c, false), 'cback'), iconBtn('video', `Video call ${X.titleOf(c)}`, gone(c, true), 'cback'))), people.map((u) => h('div.item', avatar(X.nameOf(u), S.users[u]?.avatar, 46, u), h('b.grow.ellip', X.nameOf(u)), iconBtn('phone', `Voice call ${X.nameOf(u)}`, go(u, false), 'cback'), iconBtn('video', `Video call ${X.nameOf(u)}`, go(u, true), 'cback')))]);
}
