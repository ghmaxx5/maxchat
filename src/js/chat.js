// The open conversation: header, bars, search, catch-up and the message list.
import { landed } from './sending.js';
import * as X from './data.js';
import { S } from './data.js';
import { cur, peerPhoto, previewLine } from './view.js';
import { h, $, icon, iconBtn, fill, toast, dayLabel, when, countdown, dots, glideText, avatar } from './util.js';
import { pushNav, back, confirmBox, menu } from './nav.js';
import { scheduleCapsule } from './notify.js';
import { openTogether } from './together.js';
import { openInfo } from './info.js';
import { startCall } from './calls.js';
import { liveIn, liveRoom, joinRoom } from './gcall.js';
import { bubble } from './message.js';
import { drawFoot, saveDraft } from './composer.js';
import { pref } from './prefs.js';
import { applyWall, wallPage } from './walls.js';
import { laterFor, laterList, celebrate } from './extras.js';

export async function openChat(cid, jump) {
  if (!S.chats[cid]) return;
  if (cur.v?.cid === cid) { if (jump) jumpTo(jump); return; }
  const had = !!cur.v;
  if (had) dispose();
  build(cid, jump);
  if (!had) pushNav(() => {
    const el = cur.v?.el;
    dispose(true);
    $('.main').classList.remove('open'); $('#app').classList.remove('in-chat');
    setTimeout(() => el?.remove(), 360); // let the slide finish
    X.emit('opened');
  });
  X.emit('opened');
}
function dispose(keepEl) {
  const v = cur.v;
  if (!v) return;
  X.typing(v.cid, false);
  saveDraft();
  v.rec?.cancel();
  v.unsub?.();
  v.off.forEach((f) => f());
  clearInterval(v.timer);
  if (!keepEl) v.el.remove();
  cur.v = null; S.open = null;
}

function build(cid, jump) {
  const v = cur.v = { cid, n: 60, list: [], rows: new Map(), off: [], reply: null, editing: null, unreadAtOpen: X.unreadOf(S.chats[cid]), firstUnread: null, seenAt: +localStorage.getItem(`seen:${cid}`) || 0,
    atEnd: true, newBelow: 0, jump, search: '', fresh: true, jumpTo, redraw: drawList, scrollEnd };
  S.open = cid;
  v.head = h('header.chat-head'); v.bars = h('div.bars'); v.msgs = h('div.msgs', { onscroll: onScroll });
  v.down = iconBtn('arrow-down', 'Go to latest message', () => scrollEnd(true), 'down hidden');
  v.foot = h('div.chat-foot'); v.top = h('div.chat-top', v.head, v.bars);
  v.el = h('section.chat.wall-silk', h('div.msg-wrap', v.msgs, v.down), v.top, v.foot);
  $('.main').append(v.el); $('.main').classList.add('open'); $('#app').classList.add('in-chat');
  v.msgs.append(...['l', '', 'r', 'l', 'r'].map((k) => h('div.skb', { class: k })));
  // Messages run under the glass header and composer, so keep their padding in step.
  const fit = new ResizeObserver(() => { v.el.style.setProperty('--ht', `${v.top.offsetHeight}px`); v.el.style.setProperty('--hb', `${v.foot.offsetHeight}px`); if (cur.v === v && v.loaded && v.atEnd) scrollEnd(); });
  fit.observe(v.top); fit.observe(v.foot); v.off.push(() => fit.disconnect());
  drawHead(); drawBars(); drawFoot();
  v.off.push(X.on('prefs', () => applyWall(v.el, v.cid)));
  watch();
  v.off.push(
    X.on('chats', () => { drawHead(); drawBars(); drawFoot(); drawList(); seen(); }),
    X.on('later', () => drawBars()), X.on('callstate', () => drawBars()), X.on('starred', () => drawList()), X.on('uploads', () => drawList()),
    X.on('chatgone', (id) => { if (cur.v?.cid === id) back(); }));
  document.addEventListener('visibilitychange', seen);
  v.off.push(() => document.removeEventListener('visibilitychange', seen));
  v.timer = setInterval(() => {
    let due = false;
    v.el.querySelectorAll('[data-unlock]').forEach((e) => { const t = +e.dataset.unlock; if (t > Date.now()) e.textContent = countdown(t); else due = true; });
    const typing = X.others(S.chats[cid] || { members: [] }).filter((u) => Date.now() - (S.chats[cid].typing?.[u] || 0) < 6000).length;
    if (due || typing !== v.typing || v.list.some((m) => m.expiresAt && m.expiresAt < Date.now())) drawList();
    drawHead();
  }, 1000);
}
export function watch() {
  const v = cur.v;
  v.unsub?.();
  v.unsub = X.watchMessages(v.cid, v.n, (list, more, live) => {
    if (cur.v !== v) return;
    const cleared = X.mine(v.cid).cleared || 0, hid = new Set(JSON.parse(localStorage.getItem(`hidden:${v.cid}`) || '[]')), prev = v.list.at(-1)?.id;
    // In a group, messages from before you joined use a key you were never given.
    v.list = list.filter((m) => m.ts > cleared && !hid.has(m.id) && (m.b || m.deleted || !X.isGroup(S.chats[v.cid])));
    v.more = more && list[0]?.ts > cleared;
    const first = !v.loaded; v.loaded = true;
    // The saved copy can be behind, so place the divider only once the server has answered.
    if (!v.synced && (live || !navigator.onLine)) {
      v.synced = true;
      const inc = v.list.filter((m) => m.sender !== S.me && m.type !== 'sys');
      const from = v.seenAt ? inc.find((m) => m.ts > v.seenAt) : v.unreadAtOpen > 0 && inc[Math.max(0, inc.length - v.unreadAtOpen)];
      if (from) { v.firstUnread = from.id; if (v.atEnd) v.fresh = true; }
    } else if (first) { /* nothing to compare with yet */ } else if (v.list.at(-1)?.id !== prev && v.list.at(-1)?.sender !== S.me && !v.atEnd) v.newBelow++;
    drawList(); seen();
    v.list.filter((m) => m.type === 'capsule').forEach((m) => scheduleCapsule(v.cid, m));
    if (v.jump) { const j = v.jump; v.jump = null; jumpTo(j); }
  });
}
const seen = () => {
  const v = cur.v; if (!v || document.visibilityState !== 'visible') return;
  X.markRead(v.cid);
  const last = v.synced && v.list.filter((m) => m.sender !== S.me).at(-1);
  if (last) localStorage.setItem(`seen:${v.cid}`, last.ts);
};

// ---- header --------------------------------------------------------------------
function subtitle(c) {
  const now = Date.now(), typers = X.others(c).filter((u) => now - (c.typing?.[u] || 0) < 6000);
  if (typers.length) return [X.isGroup(c) ? `${X.nameOf(typers[0])} is typing…` : 'typing…', true];
  if (X.isSelf(c)) return ['Only you can see this', false];
  if (X.isGroup(c)) return [c.members.map(X.nameOf).join(', '), false];
  const u = S.users[X.peerOf(c)];
  if (!navigator.onLine) return ['waiting for internet', false];
  if (X.isOnline(X.peerOf(c))) return ['online', true];
  return [u?.lastSeen ? `last seen ${when(u.lastSeen).replace('Today, ', 'today at ').replace('Yesterday, ', 'yesterday at ')}` : 'Tap for details', false];
}
function drawHead() {
  const v = cur.v, c = v && S.chats[v.cid];
  if (!c) return;
  const [sub, live] = subtitle(c), sig = [X.titleOf(c), sub, live, X.photoOf(c)?.length].join('|');
  if (v.headSig === sig) return;
  v.headSig = sig;
  const callable = !X.isSelf(c) && !X.isRequest(c), info = () => openInfo(v.cid, v.list, jumpTo);
  fill(v.head, iconBtn('arrow-left', 'Back to chats', () => back(), 'backb'),
    h('button.who', { onclick: info, 'aria-label': `${X.titleOf(c)}, chat details` }, peerPhoto(c, 40),
      h('span.grow', h('b.ellip', X.titleOf(c)), glideText(sub, live ? 'live' : ''))),
    callable && iconBtn('phone', 'Voice call', () => startCall(v.cid, false)),
    callable && iconBtn('video', 'Video call', () => startCall(v.cid, true)),
    iconBtn('ellipsis-vertical', 'More options', (e) => menu(e.currentTarget, [
      ['list-todo', 'Shared tasks', () => openTogether(v.cid)],
      ['sparkles', 'Catch me up', () => { v.catchAll = true; drawList(); v.msgs.querySelector('.catch')?.scrollIntoView({ block: 'center', behavior: 'smooth' }); }],
      ['search', 'Search in chat', openSearch],
      ['info', 'Chat details', info],
      ['palette', 'Wallpaper', () => wallPage(v.cid)],
      ['trash-2', 'Clear chat for me', async () => {
        if (!await confirmBox('Clear this chat?', 'Messages disappear from your side only. Other people keep their copy.', 'Clear chat', true)) return;
        await X.setMine(v.cid, { cleared: Date.now() });
        if (cur.v === v) watch();
      }, true],
    ])));
}
function drawBars() {
  const v = cur.v, c = S.chats[v.cid];
  if (!c) return;
  const now = Date.now(), pin = Object.entries(c.pins || {}).filter(([, u]) => u > now).sort((a, b) => b[1] - a[1])[0]?.[0];
  const plain = !X.canEncrypt(c), later = laterFor(v.cid).length, people = liveIn(c), mineLive = liveRoom()?.cid === v.cid, sig = `${pin}|${plain}|${v.searching}|${later}|${people.map((p) => p.uid)}|${mineLive}`;
  applyWall(v.el, v.cid);
  if (v.barSig === sig) return;
  v.barSig = sig;
  const bars = [];
  if (v.searching) {
    const count = h('span.muted.small', { role: 'status' });
    const input = h('input.field', { placeholder: 'Search this chat', 'aria-label': 'Search this chat', value: v.search, oninput: () => { v.search = input.value.trim().toLowerCase(); v.hit = -1; stepSearch(count); } });
    bars.push(h('div.bar', input, count, iconBtn('chevron-down', 'Next result', () => stepSearch(count)), iconBtn('x', 'Close search', () => { v.searching = false; v.search = ''; drawBars(); })));
    setTimeout(() => input.focus());
  }
  if (plain) bars.push(h('div.bar', icon('circle-alert', 18), h('span.grow', `${X.titleOf(c)} has an older MaxChat. Messages here aren’t encrypted until they update.`)));
  if (people.length || mineLive) bars.push(h('div.bar.livebar', h('span.faces', people.slice(0, 3).map((p) => avatar(X.nameOf(p.uid), S.users[p.uid]?.avatar, 30, p.uid))), h('span.grow', h('b', `${people.some((p) => p.v) ? 'Video' : 'Voice'} call`), h('small', mineLive ? 'You’re in this call' : `${people.length} ${people.length === 1 ? 'person' : 'people'} in it now`)), h('button.btn.sm.join', { onclick: () => joinRoom(v.cid, people.some((p) => p.v)) }, mineLive ? 'Return' : 'Join')));
  if (pin) {
    const txt = h('span', 'Pinned message');
    X.getMessage(v.cid, pin).then((m) => { if (m?.b) fill(txt, previewLine(m.type, X.previewText(m.type, m.b))); }).catch(() => {});
    bars.push(h('div.bar', icon('pin', 17), h('button.grow.ellip', { onclick: () => jumpTo(pin) }, txt), iconBtn('x', 'Unpin', () => X.pinMessage(v.cid, pin, null))));
  }
  if (later) bars.push(h('button.bar', { onclick: () => laterList(v.cid) }, icon('calendar-clock', 17), h('span.grow', `${later} message${later > 1 ? 's' : ''} scheduled`), icon('chevron-down', 18)));
  fill(v.bars, bars);
}

// ---- search and jumping ----------------------------------------------------------
function openSearch() { const v = cur.v; v.searching = true; if (v.n < 500) { v.n = 500; watch(); } drawBars(); }
function stepSearch(count) {
  const v = cur.v, r = v.search ? v.list.filter((m) => m.b && X.previewText(m.type, m.b).toLowerCase().includes(v.search)).reverse() : [];
  if (!r.length) { count.textContent = v.search ? 'None' : ''; return; }
  v.hit = (v.hit + 1) % r.length;
  count.textContent = `${v.hit + 1} of ${r.length}`;
  jumpTo(r[v.hit].id);
}
export function jumpTo(id) {
  const v = cur.v;
  if (!v) return;
  if (!v.rows.has(id) && v.n < 1000 && v.more) { v.n = 1000; v.jump = id; watch(); return; }
  const el = v.rows.get(id)?.el;
  if (!el) { toast('That message is no longer here.'); return; }
  el.scrollIntoView({ block: 'center' });
  el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
}
function onScroll() {
  const v = cur.v; if (!v) return;
  const e = v.msgs; v.atEnd = e.scrollHeight - e.scrollTop - e.clientHeight < 90;
  if (v.atEnd) v.newBelow = 0;
  drawDown();
}
function drawDown() {
  const v = cur.v;
  v.down.classList.toggle('hidden', v.atEnd);
  v.down.querySelector('.badge')?.remove();
  if (v.newBelow) v.down.append(h('span.badge', v.newBelow));
}
function scrollEnd(smooth) {
  const v = cur.v;
  v.msgs.scrollTo({ top: v.msgs.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  v.atEnd = true; v.newBelow = 0; drawDown();
}

// ---- catch-up: worked out on this device from decrypted messages --------------------
const TIMEY = /\b(today|tonight|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|deadline|due|\d{1,2}(:\d{2})?\s?(am|pm)|\d{1,2}:\d{2})\b/i;
export function catchUp(list, me) {
  const inc = list.filter((m) => m.sender !== me && m.b && m.type !== 'sys' && m.type !== 'call');
  const answered = new Set(list.filter((m) => m.sender === me && m.b?.reply).map((m) => m.b.reply.id));
  const rate = (m) => {
    const t = m.b.t || '';
    if (m.b.mentions?.some((x) => x.uid === me)) return [4, 'bell', 'Mentions you'];
    if (m.type === 'poll' && !m.votes[me] && !m.closed) return [3.5, 'chart-bar', 'Poll waiting for your vote'];
    if (/\?(\s|$)/.test(t) && !answered.has(m.id)) return [3, 'message-circle', 'Question'];
    if (TIMEY.test(t)) return [2, 'clock', 'Has a date or time'];
    if (/https?:\/\//.test(t)) return [1.5, 'share-2', 'Link'];
    if (['image', 'video', 'file'].includes(m.type)) return [1, m.type === 'file' ? 'file-text' : 'image', m.type === 'file' ? 'File' : 'Photo or video'];
    return null;
  };
  const hits = inc.map((m) => ({ m, r: rate(m) })).filter((x) => x.r).sort((a, b) => b.r[0] - a.r[0] || b.m.ts - a.m.ts).slice(0, 6);
  return { total: inc.length, people: new Set(inc.map((m) => m.sender)).size, hits };
}
function catchCard(from) {
  const v = cur.v, r = catchUp(v.list.slice(from), S.me);
  if (!v.catchAll && r.total < 6) return null;
  const group = X.isGroup(S.chats[v.cid]) && r.people > 1;
  return h('div.catch',
    h('h3', icon('sparkles', 18), 'Catch up', h('span.grow'), iconBtn('x', 'Hide catch-up', () => { v.catchAll = false; v.catchOff = true; drawList(); })),
    h('p.muted.small', { style: 'margin-bottom:8px' }, `${r.total} message${r.total === 1 ? '' : 's'}${group ? ` from ${r.people} people` : ''}. ${r.hits.length ? 'These look like they need you:' : 'Nothing seems to need a reply.'}`),
    r.hits.map(({ m, r: [, ic, why] }) => h('button.hit', { onclick: () => jumpTo(m.id) }, icon(ic, 18),
      h('span.grow', h('span.ellip', { style: 'display:block' }, previewLine(m.type, X.previewText(m.type, m.b))), h('small.muted', `${why} · ${X.nameOf(m.sender)}`)))));
}

// ---- message list: keyed, so only what changed is touched ------------------------------
function drawList() {
  const v = cur.v, c = v && S.chats[v.cid];
  if (!v?.loaded || !c) return;
  const now = Date.now(), keep = v.atEnd, box = v.msgs, oldH = box.scrollHeight, oldTop = box.scrollTop, rows = new Map(), order = [];
  const row = (key, sig, make, calm) => {
    const old = v.rows.get(key), r = old?.sig === sig ? old : { sig, el: make() };
    if (!r.el) return;
    if (!old && !v.fresh && typeof key === 'string' && r.el.classList.contains('m') && !calm) r.el.classList.add('pop');
    rows.set(key, r); order.push(r.el);
  };
  v.list = v.list.filter((m) => !m.expiresAt || m.expiresAt > now);
  if (v.more) row('#more', '', () => h('button.chip.more-chip', { onclick: () => { v.n += 100; v.atEnd = false; watch(); } }, 'Load earlier messages'));
  if (!v.list.length && !S.uploads[v.cid]?.length) row('#empty', '', () => h('div.sys', X.isSelf(c) ? 'A private place for notes, links and files.' : X.canEncrypt(c) ? 'Messages and files here are end-to-end encrypted.' : 'Say hello.'));
  let prev = null;
  const newest = v.list.at(-1);
  if (newest && !v.fresh && !v.rows.has(newest.id) && newest.type === 'text' && now - newest.ts < 20000 && pref('party', true)) celebrate(newest.b?.t, v.el);
  v.list.forEach((m, i) => {
    const day = dayLabel(m.ts);
    if (!prev || dayLabel(prev.ts) !== day) { row(`#day${day}`, day, () => h('div.day', day)); prev = null; }
    if (m.id === v.firstUnread) {
      row('#new', '', () => h('div.newline', 'New messages')); prev = null;
      if (!v.catchOff && !v.catchAll) row('#catch', String(v.list.length - i), () => catchCard(i));
    }
    const join = !!prev && prev.sender === m.sender && prev.type !== 'sys' && m.type !== 'sys' && m.ts - prev.ts < 3e5;
    const sig = JSON.stringify([m.pending ? 0 : m.ts, m.b, m.type, m.deleted, m.edited, m.reactions, m.votes, m.opened, m.closed, join, m.sender === S.me ? X.tickOf(c, m) : 0,
      !!S.starred[m.id], m.unlockAt && m.unlockAt < now, X.nameOf(m.sender), m.type === 'poll' ? c.members.length : 0]);
    row(m.id, sig, () => bubble(c, m, join), landed.has(m.b?.media?.id)); prev = m;
  });
  if (v.catchAll) row('#catch', `all${v.list.length}`, () => catchCard(0));
  const mine = newest && newest.sender === S.me && newest.type !== 'sys' && now - newest.ts < 3e5;
  (S.uploads[v.cid] || []).filter((u) => !u.mid || !v.list.some((m) => m.b?.media?.id === u.mid)).forEach((u, i) => { u.el.classList.toggle('join', !!mine || i > 0); row(`#up${u.k}`, '', () => u.el); });
  const typers = X.others(c).filter((u) => now - (c.typing?.[u] || 0) < 6000);
  v.typing = typers.length;
  if (typers.length) row('#typing', typers.join(), () => h('div.m.typing', h('div.bub', X.isGroup(c) && h('div.by', X.nameOf(typers[0])), dots())));
  v.rows = rows;
  const wanted = new Set(order);
  for (const el of [...box.children]) if (!wanted.has(el)) el.remove();
  let at = box.firstChild;
  for (const el of order) { if (el === at) at = at.nextSibling; else box.insertBefore(el, at); }
  if (v.fresh) {
    v.fresh = false;
    const nl = box.querySelector('.newline');
    if (nl) { nl.scrollIntoView({ block: 'center' }); onScroll(); } else scrollEnd();
  } else if (v.catchAll) onScroll();
  else if (keep) scrollEnd();
  else if (v.topId && v.list[0]?.id !== v.topId) box.scrollTop = oldTop + box.scrollHeight - oldH;
  v.topId = v.list[0]?.id;
  drawDown();
}
