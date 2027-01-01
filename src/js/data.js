// State and every read/write to Firestore. No UI in here.
import {
  doc, collection, query, where, orderBy, limit, onSnapshot, getDoc, getDocs, getDocFromCache, getDocFromServer, setDoc, updateDoc, deleteDoc,
  writeBatch, runTransaction, serverTimestamp, increment, arrayUnion, arrayRemove, deleteField, Timestamp, Bytes, terminate, clearIndexedDbPersistence, waitForPendingWrites,
} from 'firebase/firestore';
import { deleteUser, signOut } from 'firebase/auth';
import { auth, db } from './fb.js';
import * as C from './crypto.js';
import { Native } from './native.js';
import { poke } from './push.js';
import { kvGet, kvSet } from './kv.js';
import { ms, dur } from './util.js';

export const S = {
  me: null, profile: null, ready: false, synced: false,
  users: {}, chats: {}, info: {}, previews: {}, pins: {},
  priv: { chats: {}, set: {}, reminders: {} },
  starred: {}, statuses: {}, callLogs: [], uploads: {},
  open: null, tab: 'chats', filter: 'all',
};

// ---- tiny event bus ---------------------------------------------------------
const subs = {};
export const on = (ev, fn) => { (subs[ev] ||= new Set()).add(fn); return () => subs[ev].delete(fn); };
export const emit = (ev, arg) => subs[ev]?.forEach((f) => f(arg));

const D = (...p) => doc(db, ...p);
const COL = (...p) => collection(db, ...p);
export const newId = () => doc(collection(db, 'x')).id;
const problem = (e) => { console.error(e); emit('error', e); };

// ---- people -----------------------------------------------------------------
const watching = {};
// People whose profile, and with it their key, has loaded (or who are known to be gone).
const heard = new Set();
export function watchUser(uid) {
  if (!uid || watching[uid]) return;
  watching[uid] = onSnapshot(D('users', uid), { includeMetadataChanges: !S.users[uid] }, async (s) => {
    if (!s.exists()) { if (!s.metadata.fromCache) heard.add(uid); return; }
    if (heard.has(uid) && S.users[uid] && JSON.stringify(s.data()) === JSON.stringify(S.users[uid])) return;
    await meet(uid, s.data());
  }, () => { delete watching[uid]; });
}
async function meet(uid, u) {
  S.users[uid] = u;
  if (u.pubKey) await pinKey(uid, u.pubKey);
  heard.add(uid);
  emit('users', uid);
  emit('chats');
}
// People I only share a big group with, and everyone while the app is closed: the saved copy, looked up again once a day
// (or now, with `fresh`). Following each of them live would use up the database's daily allowance.
const glanced = new Map(), DAY = 864e5;
function glance(uid, fresh) {
  if (!uid || watching[uid] || (glanced.has(uid) && !fresh)) return;
  glanced.set(uid, 1);
  (async () => {
    const at = `met:${uid}`, saved = await getDocFromCache(D('users', uid)).catch(() => null);
    if (saved?.exists() && !S.users[uid]) await meet(uid, saved.data());
    if (saved?.exists() && !fresh && Date.now() - (+localStorage.getItem(at) || 0) < DAY) return;
    const s = await getDoc(D('users', uid));
    if (s.exists()) await meet(uid, s.data()); else heard.add(uid);
    localStorage.setItem(at, Date.now());
  })().catch(() => glanced.delete(uid));
}
// In a big group nobody is told who got or read each message: with 100 people that would be thousands of updates a message.
export const big = (c) => isGroup(c) && c.members.length > 20;
async function pinKey(uid, pub) {
  const known = S.pins[uid] ||= (await kvGet(`pin:${uid}`)) || [];
  if (known[0] === pub) return;
  const changed = known.length > 0;
  S.pins[uid] = [pub, ...known.filter((k) => k !== pub)];
  await kvSet(`pin:${uid}`, S.pins[uid]);
  decoded.clear();
  if (changed) emit('keychange', uid);
}
const pubsOf = (uid) => uid === S.me ? [C.myPub()] : S.pins[uid] || [];
export const nameOf = (uid) => uid === S.me ? 'You' : S.users[uid]?.name || 'Someone';
export const isOnline = (uid) => { const u = S.users[uid]; return !!u?.isOnline && Date.now() - ms(u.lastSeen) < 240000; };

// Checks that run before an action: msg, new, call or status. See sanction.js.
export const guards = [];
export const may = (what) => guards.forEach((g) => g(what));
export async function findByCode(code) {
  const r = await getDocs(query(COL('users'), where('autoUserId', '==', code), limit(1)));
  return r.empty ? null : r.docs[0].data();
}
export const saveProfile = (p) => updateDoc(D('users', S.me), p);

// ---- chat basics ------------------------------------------------------------
export const dmId = (uid) => [S.me, uid].sort().join('_');
export const isGroup = (c) => c?.type === 'group';
export const isSelf = (c) => !isGroup(c) && c.members.every((m) => m === S.me);
export const peerOf = (c) => isGroup(c) ? null : c.members.find((m) => m !== S.me) || S.me;
export const others = (c) => c.members.filter((m) => m !== S.me);
export const titleOf = (c) => isGroup(c) ? S.info[c.id]?.name || 'Group' : isSelf(c) ? 'Notes to self' : S.users[peerOf(c)]?.name || 'New chat';
export const photoOf = (c) => isGroup(c) ? S.info[c.id]?.avatar : isSelf(c) ? S.profile?.avatar : S.users[peerOf(c)]?.avatar;
export const mine = (cid) => S.priv.chats?.[cid] || {};
export const isMuted = (cid) => (mine(cid).mute || 0) > Date.now();
export const blockedByMe = (c) => !!c.blockedBy?.includes(S.me);
export const isRequest = (c) => !isGroup(c) && !isSelf(c) && Array.isArray(c.accepted) && !c.accepted.includes(S.me)
  && c.createdBy !== S.me && !S.profile?.friends?.includes(peerOf(c));
export const canEncrypt = (c) => isGroup(c) || pubsOf(peerOf(c)).length > 0;
// A big group's count only ever grows, and my private notes say how much of it I've seen.
export const unreadOf = (c) => { const n = c.unread?.[S.me] || 0, seen = mine(c.id).seen || 0; return n >= seen ? n - seen : n; };
export const setting = (k, d) => S.priv.set?.[k] ?? d;

// ---- keys per chat ----------------------------------------------------------
const groupKeys = new Map();
async function groupKey(c, v) {
  const id = `${c.id}#${v}`;
  if (groupKeys.has(id)) return groupKeys.get(id);
  const box = c.gk?.[v], w = box?.w?.[S.me];
  if (!w) return null;
  if (box.by !== S.me && !pubsOf(box.by).length) { const u = (await getDoc(D('users', box.by))).data(); if (u?.pubKey) await pinKey(box.by, u.pubKey); }
  for (const pub of pubsOf(box.by)) {
    try {
      const { k } = await C.unsealJSON(await C.pairKey(pub, `wrap|${c.id}`), w, `${c.id}|${v}`);
      const key = await C.importAes(C.unb64(k));
      groupKeys.set(id, key);
      return key;
    } catch { /* try the next known key */ }
  }
  return null;
}
async function sendKey(c) {
  // Right after starting, keys can still be on their way. Wait for them: never treat "not loaded yet" as "can't encrypt".
  const others = c.members.filter((u) => u !== S.me); others.forEach(big(c) || S.quiet ? (u) => glance(u) : watchUser);
  if (!others.every((u) => heard.has(u))) await waitFor(() => others.every((u) => heard.has(u)), 20000).catch(() => { throw new Error('Still getting this chat ready. Try again in a moment.'); });
  if (isGroup(c)) { const key = await groupKey(c, c.gkv); if (!key) throw new Error('This device does not have the group key yet.'); return { key, kv: c.gkv }; }
  const pub = pubsOf(peerOf(c))[0];
  return pub ? { key: await C.pairKey(pub, `dm|${c.id}`), kv: 0 } : null;
}
async function readKeys(c, kv) {
  if (isGroup(c)) return [await groupKey(c, kv)].filter(Boolean);
  return Promise.all(pubsOf(peerOf(c)).map((p) => C.pairKey(p, `dm|${c.id}`)));
}
async function encFor(c, obj, by = S.me) {
  const k = await sendKey(c);
  return k && { kv: k.kv, d: await C.sealJSON(k.key, obj, `${c.id}|${by}`) };
}
async function decFor(c, enc, by) {
  for (const key of await readKeys(c, enc.kv)) { try { return await C.unsealJSON(key, enc.d, `${c.id}|${by}`); } catch { /* next */ } }
  return null;
}

// ---- messages: decode -------------------------------------------------------
const decoded = new Map();
export async function decode(c, id, d, pending = false) {
  const m = {
    id, sender: d.sender, ts: ms(d.timestamp), type: d.type || 'text', pending, reactions: d.reactions || {}, votes: d.votes || {},
    opened: d.opened || {}, edited: !!d.isEdited, deleted: !!d.isDeleted, read: !!d.read, once: !!d.once, closed: !!d.closed,
    expiresAt: ms(d.expiresAt), unlockAt: ms(d.unlockAt), plain: !d.enc, b: null,
  };
  if (m.deleted) return m;
  if (d.enc) {
    const key = `${id}|${d.enc.d}`;
    if (!decoded.has(key)) { const b = await decFor(c, d.enc, d.sender); if (b) decoded.set(key, b); }
    m.b = decoded.get(key) || null;
  } else {
    m.b = { t: d.text || '', reply: d.replyTo ? { id: d.replyTo.id, t: d.replyTo.text } : null };
    if (/^data:(image|audio)\//.test(d.mediaUrl || '')) m.b.url = d.mediaUrl;
  }
  return m;
}
export function previewText(type, b) {
  const label = { image: '📷 Photo', video: '🎬 Video', voice: `🎙️ Voice note${b?.media?.dur ? ` · ${dur(b.media.dur)}` : ''}`, file: `📄 ${b?.media?.name || 'Document'}`, poll: `📊 ${b?.poll?.q || 'Poll'}`,
    location: '📍 Location', capsule: '⏳ Time capsule', call: `📞 ${b?.t || 'Call'}` }[type];
  return label ? (b?.t && type !== 'call' ? `${label.split(' ')[0]} ${b.t}` : label) : b?.t || '';
}

// Live messages, newest `n`. Calls back with decoded messages, oldest first.
export function watchMessages(cid, n, cb) {
  let run = 0;
  return onSnapshot(query(COL('chats', cid, 'messages'), orderBy('timestamp', 'desc'), limit(n)), { includeMetadataChanges: true }, async (snap) => {
    const my = ++run, c = S.chats[cid];
    if (!c) return;
    const list = await Promise.all(snap.docs.map((d) => decode(c, d.id, d.data({ serverTimestamps: 'estimate' }), d.metadata.hasPendingWrites)));
    if (my !== run) return;
    const now = Date.now();
    list.filter((m) => m.expiresAt && m.expiresAt < now).forEach((m) => { purge(cid, m); });
    cb(list.filter((m) => !m.expiresAt || m.expiresAt > now).reverse(), snap.size >= n, !snap.metadata.fromCache);
  }, problem);
}
const purged = new Set();
function purge(cid, m) {
  if (purged.has(m.id)) return;
  purged.add(m.id);
  deleteDoc(D('chats', cid, 'messages', m.id)).catch(() => {});
  dropMedia(cid, m.b?.media);
}
function dropMedia(cid, media) { for (let i = 0; i < (media?.n || 0); i++) deleteDoc(D('chats', cid, 'media', `${media.id}_${i}`)).catch(() => {}); }
export async function getMessage(cid, mid) {
  const s = await getDoc(D('chats', cid, 'messages', mid));
  return s.exists() && S.chats[cid] ? decode(S.chats[cid], mid, s.data()) : null;
}

// ---- messages: send ---------------------------------------------------------
export async function send(cid, body, { type = 'text', once = false, silent = false, unlockAt, sealed, id = newId(), sure = false } = {}) {
  const c = S.chats[cid];
  if (!c) throw new Error('Chat not found');
  try { may('msg'); } catch (e) { if (type === 'sys') return null; throw e; }
  if (c.blockedBy?.length) throw new Error(blockedByMe(c) ? 'Unblock this person to send messages.' : 'You can’t message this person right now.');
  const b = Object.fromEntries(Object.entries(body).filter(([, v]) => v != null && v !== ''));
  const enc = await encFor(c, b);
  if (!enc && type !== 'text' && type !== 'sys') throw new Error(`${titleOf(c)} needs the new MaxChat to receive this.`);
  const batch = writeBatch(db), preview = previewText(type, b).slice(0, 90);
  const expiresAt = c.ttl && type !== 'sys' ? Timestamp.fromMillis(Date.now() + c.ttl * 1000) : undefined;
  batch.set(D('chats', cid, 'messages', id), {
    sender: S.me, timestamp: serverTimestamp(), type, read: false, reactions: {}, expiresAt, once: once || undefined,
    unlockAt: unlockAt && Timestamp.fromMillis(unlockAt), enc: enc || undefined,
    // Shown by version 1 of the app, which cannot decrypt.
    text: enc ? (isGroup(c) ? undefined : '🔒 Update MaxChat to read this message') : b.t,
  });
  if (sealed) batch.set(D('chats', cid, 'capsules', id), { sender: S.me, unlockAt: Timestamp.fromMillis(unlockAt), enc: await encFor(c, sealed) });
  const patch = {
    last: { id, by: S.me, type, ts: serverTimestamp(), silent: silent || undefined, enc: enc ? await encFor(c, { t: preview }) : undefined, text: enc ? undefined : preview },
    updatedAt: serverTimestamp(), [`typing.${S.me}`]: 0,
  };
  if (type !== 'sys') for (const u of others(c)) patch[`unread.${u}`] = increment(1);
  if (Array.isArray(c.accepted) && !c.accepted.includes(S.me)) patch.accepted = arrayUnion(S.me);
  batch.update(D('chats', cid), patch);
  // Refused by the server: give the words back instead of letting them vanish.
  const sent = batch.commit().catch(async (e) => { if (!await arrived(cid, id, e)) throw e; }), told = sent.then(() => (type !== 'sys' && !silent && !isSelf(c) ? wake(c.id, id) : null)); told.catch(() => {});
  if (sure) { await told; return id; }
  sent.catch((e) => { problem(e); if (type === 'text') emit('unsent', { cid, t: b.t }); });
  return id;
}
// When the connection drops at the wrong moment, a message that already arrived is sent a second time and the server refuses
// the copy. So before calling a message unsent, ask the server whether it has it.
async function arrived(cid, id, e) {
  if (e.code !== 'permission-denied') return false;
  for (let n = 0; n < 40; n++) {
    try { return (await getDocFromServer(D('chats', cid, 'messages', id))).exists(); } catch (x) { if (x.code === 'permission-denied') return false; await new Promise((r) => setTimeout(r, 1500)); }
  }
  return false;
}
// A reply typed in an alert. Done only once the server has it and the other phone has been told. MaxChat can be stopped
// at any moment while it's closed, so the same reply may be tried again: its own id keeps it from ever arriving twice.
export async function sendReply(cid, t, key) {
  const id = `r${key.replace(/-/g, '')}`, mark = `reply:${key}`;
  if (localStorage.getItem(mark)) for (;;) {
    try { if ((await getDoc(D('chats', cid, 'messages', id))).exists()) { await waitForPendingWrites(db); if (localStorage.getItem(`woke:${cid}`) !== id) await wake(cid, id); localStorage.removeItem(mark); return; } break; }
    catch (e) { if (e.code === 'permission-denied') throw e; await new Promise((r) => setTimeout(r, 3000)); /* offline: whether it arrived can't be known yet */ }
  }
  localStorage.setItem(mark, '1'); await send(cid, { t }, { id, sure: true }); localStorage.removeItem(mark);
}
// Tell the other phones there's something new, once per message.
async function wake(cid, id) { if (await poke('msg', cid, id)) localStorage.setItem(`woke:${cid}`, id); }
// Messages written offline can go out after MaxChat was closed in between, so nobody has been told about them yet.
export function wakeLate() {
  for (const c of Object.values(S.chats)) {
    const l = c.last, at = ms(l?.ts);
    if (!l || l.by !== S.me || l.type === 'sys' || l.silent || isSelf(c) || Date.now() - at > DAY || localStorage.getItem(`woke:${c.id}`) === l.id) continue;
    if (big(c) || others(c).some((u) => ms(c.deliveredAt?.[u]) < at)) wake(c.id, l.id);
  }
}
// This phone's address for wake-ups, kept where only I and the sender can read it.
export async function saveAddress(token) {
  if (!token || !S.me) return;
  const key = `push:${S.me}`, [dev, old] = (localStorage.getItem(key) || '').split(' ');
  if (old === token) return;
  const id = dev || newId();
  await setDoc(D('users', S.me, 'private', 'push'), { t: { [id]: token } }, { merge: true });
  localStorage.setItem(key, `${id} ${token}`);
}
const dropAddress = async () => { const dev = (localStorage.getItem(`push:${S.me}`) || '').split(' ')[0]; if (dev) await updateDoc(D('users', S.me, 'private', 'push'), { [`t.${dev}`]: deleteField() }); };
export const note = (cid, t) => send(cid, { t }, { type: 'sys', silent: true }).catch(problem);

// Words can be changed for 15 minutes. The database rules enforce the same limit.
export const EDIT_FOR = 15 * 6e4;
export const canEdit = (m) => m.sender === S.me && !m.deleted && Date.now() - m.ts < EDIT_FOR;
// Newest messages of a chat, for the shared photos, files and links.
export async function recent(cid, n = 300) {
  const c = S.chats[cid], from = mine(cid).cleared || 0, now = Date.now(), snap = await getDocs(query(COL('chats', cid, 'messages'), orderBy('timestamp', 'desc'), limit(n)));
  return (await Promise.all(snap.docs.map((d) => decode(c, d.id, d.data({ serverTimestamps: 'estimate' }))))).filter((m) => m.b && !m.deleted && !m.once && m.ts > from && (!m.expiresAt || m.expiresAt > now));
}
export async function editMessage(cid, m, text) {
  if (!canEdit(m)) throw new Error('Messages can only be edited for 15 minutes after sending.');
  const c = S.chats[cid], body = { ...m.b, t: text }, enc = await encFor(c, body);
  await updateDoc(D('chats', cid, 'messages', m.id), enc ? { enc, isEdited: true } : { text, isEdited: true });
  if (c.last?.id === m.id) await updateDoc(D('chats', cid), enc
    ? { 'last.enc': await encFor(c, { t: previewText(m.type, body).slice(0, 90) }) } : { 'last.text': text.slice(0, 90) });
}
export async function deleteForAll(cid, m) {
  await updateDoc(D('chats', cid, 'messages', m.id), { isDeleted: true, enc: deleteField(), text: '', type: 'text', mediaUrl: null, reactions: {}, votes: {} });
  dropMedia(cid, m.b?.media);
  if (m.type === 'capsule') deleteDoc(D('chats', cid, 'capsules', m.id)).catch(() => {});
  if (S.chats[cid].last?.id === m.id) await updateDoc(D('chats', cid), { 'last.enc': deleteField(), 'last.text': 'Message deleted', 'last.type': 'text' });
}
export const react = (cid, m, emoji) => updateDoc(D('chats', cid, 'messages', m.id), { [`reactions.${S.me}`]: m.reactions[S.me] === emoji ? deleteField() : emoji }).catch(problem);
export const updateMessage = (cid, mid, p) => updateDoc(D('chats', cid, 'messages', mid), p).catch(problem);
export const vote = (cid, mid, picks) => updateDoc(D('chats', cid, 'messages', mid), { [`votes.${S.me}`]: picks.length ? picks : deleteField() }).catch(problem);
export async function openOnce(cid, m) {
  await updateDoc(D('chats', cid, 'messages', m.id), { [`opened.${S.me}`]: Date.now() });
  if (!isGroup(S.chats[cid])) dropMedia(cid, m.b?.media);
}
export async function openCapsule(cid, m) {
  // A transaction asks the server directly, so its clock decides whether the capsule is open.
  const s = await runTransaction(db, (t) => t.get(D('chats', cid, 'capsules', m.id)));
  if (!s.exists()) return null;
  return decFor(S.chats[cid], s.data().enc, m.sender);
}

// ---- encrypted files, stored in pieces --------------------------------------
const CHUNK = 700000;
export const MAX_FILE = 10 * 1048576;
export async function uploadMedia(cid, u8, { once, onProgress } = {}) {
  const c = S.chats[cid], k = await sendKey(c);
  if (!k) throw new Error(`${titleOf(c)} needs the new MaxChat to receive files.`);
  const id = newId(), data = await C.seal(k.key, u8, `${cid}|media|${id}`), n = Math.ceil(data.length / CHUNK);
  const expiresAt = c.ttl ? Timestamp.fromMillis(Date.now() + c.ttl * 1000) : undefined;
  let done = 0;
  const put = async (i) => {
    await setDoc(D('chats', cid, 'media', `${id}_${i}`), { by: S.me, i, n, once: once || undefined, expiresAt, data: Bytes.fromUint8Array(data.slice(i * CHUNK, (i + 1) * CHUNK)) });
    onProgress?.(++done / n);
  };
  for (let i = 0; i < n; i += 3) await Promise.all([i, i + 1, i + 2].filter((x) => x < n).map(put));
  return { id, n, kv: k.kv, size: u8.length };
}
const blobs = new Map();
const ready = new Map();
export const readyUrl = (id) => ready.get(id);
export function keepMedia(id, blob) { const url = URL.createObjectURL(blob); ready.set(id, url); blobs.set(id, Promise.resolve({ blob, url })); }
export function mediaUrl(cid, media) {
  if (!blobs.has(media.id)) {
    const p = (async () => {
      const parts = await Promise.all(Array.from({ length: media.n }, async (_, i) => {
        const ref = D('chats', cid, 'media', `${media.id}_${i}`);
        const s = await getDocFromCache(ref).catch(() => getDoc(ref));
        if (!s.exists()) throw new Error('This file is no longer available.');
        return s.data().data.toUint8Array();
      }));
      const all = new Uint8Array(parts.reduce((a, p2) => a + p2.length, 0));
      parts.reduce((at, p2) => (all.set(p2, at), at + p2.length), 0);
      for (const key of await readKeys(S.chats[cid], media.kv)) {
        try {
          const blob = new Blob([await C.unseal(key, all, `${cid}|media|${media.id}`)], { type: media.mime });
          const url = URL.createObjectURL(blob); ready.set(media.id, url);
          return { blob, url };
        } catch { /* next key */ }
      }
      throw new Error('This file can’t be opened on this device.');
    })();
    p.catch(() => blobs.delete(media.id));
    blobs.set(media.id, p);
  }
  return blobs.get(media.id);
}
export async function forgetMedia(media) { const p = blobs.get(media.id); blobs.delete(media.id); ready.delete(media.id); try { URL.revokeObjectURL((await p).url); } catch { /* gone */ } }

export async function forward(cid, m, targets) {
  let u8 = null;
  if (m.b.media) u8 = new Uint8Array(await (await mediaUrl(cid, m.b.media)).blob.arrayBuffer());
  for (const t of targets) {
    const body = { ...m.b, reply: null, mentions: null, fwd: 1 };
    if (u8) body.media = { ...m.b.media, ...(await uploadMedia(t, u8)) };
    await send(t, body, { type: m.type });
  }
}

// ---- receipts, typing, per-chat preferences ---------------------------------
const readUpTo = {};
export function markRead(cid) {
  const c = S.chats[cid];
  if (!c || isRequest(c)) return;
  const patch = {};
  if (big(c)) { if (unreadOf(c)) setMine(cid, { seen: c.unread[S.me] }); return; }
  if (unreadOf(c)) { patch[`unread.${S.me}`] = 0; if (mine(cid).seen) setMine(cid, { seen: 0 }); }
  // Once per message: until the server answers, the time is a guess from this phone's clock, and a clock that runs
  // behind would make the message look unread again and again.
  const l = c.last, tell = setting('receipts', true) && l && l.by !== S.me && readUpTo[cid] !== l.id && ms(c.readAt?.[S.me]) < ms(l.ts);
  if (tell) { readUpTo[cid] = l.id; patch[`readAt.${S.me}`] = serverTimestamp(); }
  if (Object.keys(patch).length) updateDoc(D('chats', cid), patch).catch(() => { if (tell && readUpTo[cid] === l.id) setTimeout(() => { delete readUpTo[cid]; }, 5000); });
}
let typedAt = 0;
export function typing(cid, active) {
  const now = Date.now();
  if (big(S.chats[cid]) || (active && (now - typedAt < 3000 || !setting('typing', true)))) return;
  if (!active && !typedAt) return;
  typedAt = active ? now : 0;
  updateDoc(D('chats', cid), { [`typing.${S.me}`]: active ? now : 0 }).catch(() => {});
}
export const tickOf = (c, m) => {
  if (m.pending) return 'pending';
  const o = others(c);
  if (!o.length) return 'read';
  if (big(c)) return 'sent';
  if (m.read || o.every((u) => ms(c.readAt?.[u]) >= m.ts)) return 'read';
  return o.every((u) => Math.max(ms(c.deliveredAt?.[u]), ms(c.readAt?.[u])) >= m.ts) ? 'delivered' : 'sent';
};
const PRIV = () => D('users', S.me, 'private', 'state');
export const setMine = (cid, p) => setDoc(PRIV(), { chats: { [cid]: p } }, { merge: true }).catch(problem);
export const setSetting = (k, v) => setDoc(PRIV(), { set: { [k]: v } }, { merge: true }).catch(problem);
export const setReminder = (id, r) => setDoc(PRIV(), { reminders: { [id]: r || deleteField() } }, { merge: true }).catch(problem);
export const updateChat = (cid, p) => updateDoc(D('chats', cid), p);
export const pinMessage = (cid, mid, until) => updateDoc(D('chats', cid), { [`pins.${mid}`]: until || deleteField() }).catch(problem);
export const star = (cid, mid, yes) => (yes ? setDoc(D('users', S.me, 'starred', mid), { cid, at: serverTimestamp() }) : deleteDoc(D('users', S.me, 'starred', mid))).catch(problem);
export const accept = (cid) => updateDoc(D('chats', cid), { accepted: arrayUnion(S.me) });
export const block = (cid, yes) => updateDoc(D('chats', cid), { blockedBy: yes ? arrayUnion(S.me) : arrayRemove(S.me) });

// ---- create chats and groups ------------------------------------------------
export async function ensureDm(uid) {
  const cid = dmId(uid);
  if (S.chats[cid]) return cid;
  may('new');
  watchUser(uid);
  const ref = D('chats', cid), snap = await getDoc(ref);
  if (!snap.data()?.members) {
    await setDoc(ref, { type: 'dm', members: [...new Set([S.me, uid])], accepted: [S.me], createdBy: S.me, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
  }
  await waitFor(() => S.chats[cid]);
  return cid;
}
export const waitFor = (test, t = 8000) => new Promise((ok, no) => {
  const end = Date.now() + t;
  (function poll() { if (test()) ok(); else if (Date.now() > end) no(new Error('That took too long. Check your connection.')); else setTimeout(poll, 60); })();
});
async function wrapFor(cid, v, raw, members) {
  const w = {};
  for (const u of members) {
    if (u !== S.me && !pubsOf(u).length) { const d = (await getDoc(D('users', u))).data(); if (d?.pubKey) await pinKey(u, d.pubKey); }
    const pub = pubsOf(u)[0];
    if (!pub) throw new Error(`${nameOf(u)} needs to open the new MaxChat first.`);
    w[u] = await C.sealJSON(await C.pairKey(pub, `wrap|${cid}`), { k: C.b64(raw) }, `${cid}|${v}`);
  }
  return { by: S.me, w };
}
const sealInfo = async (cid, raw, kv, info) => ({ kv, d: await C.sealJSON(await C.importAes(raw), info, `${cid}|info`) });
export const DESC_MAX = 500;
export async function createGroup(name, uids, avatar, desc = '') {
  may('new');
  const cid = 'g_' + newId(), raw = C.randomKey(), members = [S.me, ...uids];
  await setDoc(D('chats', cid), {
    type: 'group', members, admins: [S.me], createdBy: S.me, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    gkv: 1, gk: { 1: await wrapFor(cid, 1, raw, members) }, info: await sealInfo(cid, raw, 1, { name, avatar: avatar || null, desc }),
  });
  await waitFor(() => S.chats[cid] && S.info[cid]);
  note(cid, `${S.profile.name} created the group`); poke('join', cid, 'key_1', uids);
  return cid;
}
// Any change of people gets a fresh key: newcomers can't read the past, leavers can't read the future.
export async function setMembers(cid, members) {
  const c = S.chats[cid], v = c.gkv + 1, raw = C.randomKey();
  await updateDoc(D('chats', cid), {
    members, admins: c.admins.filter((a) => members.includes(a)), gkv: v, updatedAt: serverTimestamp(),
    [`gk.${v}`]: await wrapFor(cid, v, raw, members), info: await sealInfo(cid, raw, v, S.info[cid]),
  });
  const fresh = members.filter((u) => !c.members.includes(u)); if (fresh.length) poke('join', cid, `key_${v}`, fresh);
}
export async function setGroupInfo(cid, info) {
  const c = S.chats[cid], { key, kv } = await sendKey(c);
  await updateDoc(D('chats', cid), { info: { kv, d: await C.sealJSON(key, { ...S.info[cid], ...info }, `${cid}|info`) } });
}
export const setAdmin = (cid, uid, yes) => updateDoc(D('chats', cid), { admins: yes ? arrayUnion(uid) : arrayRemove(uid) });
export async function leaveGroup(cid) {
  const c = S.chats[cid];
  if (c.admins.length === 1 && c.admins[0] === S.me && c.members.length > 1) await setAdmin(cid, others(c)[0], true);
  await send(cid, { t: `${S.profile.name} left` }, { type: 'sys', silent: true });
  await updateDoc(D('chats', cid), { members: arrayRemove(S.me), admins: arrayRemove(S.me) });
}
const rotating = new Set();
function rekeyIfNeeded(c) {
  if (!isGroup(c) || rotating.has(c.id) || [...c.admins].sort()[0] !== S.me || !S.info[c.id]) return;
  if (Object.keys(c.gk?.[c.gkv]?.w || {}).every((u) => c.members.includes(u))) return;
  rotating.add(c.id);
  setMembers(c.id, c.members).catch(problem).finally(() => rotating.delete(c.id));
}

// ---- Together: shared tasks ----------------------------------------
export const watchTogether = (cid, cb) => onSnapshot(COL('chats', cid, 'together'), async (snap) => {
  const c = S.chats[cid];
  const all = await Promise.all(snap.docs.map(async (d) => { const x = d.data({ serverTimestamps: 'estimate' }); return { id: d.id, ...x, ts: ms(x.ts), b: await decFor(c, x.enc, x.by) }; }));
  cb(all.filter((x) => x.b).sort((a, b) => b.ts - a.ts));
}, problem);
export async function addTogether(cid, kind, body) {
  const c = S.chats[cid], enc = await encFor(c, body);
  if (!enc) throw new Error(`${titleOf(c)} needs the new MaxChat for this.`);
  setDoc(D('chats', cid, 'together', newId()), { kind, by: S.me, ts: serverTimestamp(), done: false, enc }).catch(problem);
}
export const toggleTask = (cid, id, done) => updateDoc(D('chats', cid, 'together', id), { done, doneBy: S.me, doneAt: serverTimestamp() }).catch(problem);
export const removeTogether = (cid, id) => deleteDoc(D('chats', cid, 'together', id)).catch(problem);

// ---- status -------------------------------------------------------------------
export const contacts = () => [...new Set(Object.values(S.chats).filter((c) => !isGroup(c) && !isSelf(c) && !isRequest(c) && !c.blockedBy?.length).map(peerOf))];
// Who gets a new status. Only these people are given the key, and the server refuses everyone else.
export const statusWho = () => ({ mode: 'all', except: [], only: [], ...setting('statusWho', {}) });
export function statusAudience() { const w = statusWho(); return contacts().filter((u) => (w.mode === 'except' ? !w.except.includes(u) : w.mode === 'only' ? w.only.includes(u) : true)); }
export const statusMuted = (uid) => !!mine(dmId(uid)).smute;
export const muteStatus = (uid, on) => setMine(dmId(uid), { smute: on ? 1 : 0 });
export async function postStatus(body) {
  may('status');
  const audience = [S.me, ...statusAudience().filter((u) => pubsOf(u).length)], raw = C.randomKey(), id = newId(), w = {};
  for (const u of audience) w[u] = await C.sealJSON(await C.pairKey(pubsOf(u)[0], 'status'), { k: C.b64(raw) }, id);
  await setDoc(D('statuses', id), { uid: S.me, audience, w, ts: serverTimestamp(), expiresAt: Timestamp.fromMillis(Date.now() + 864e5), enc: await C.sealJSON(await C.importAes(raw), body, id) });
  return audience.length - 1;
}
// Removes this account for good. Messages already sent stay in the other person's chats.
export async function deleteAccount() {
  const user = auth.currentUser;
  for (const c of Object.values(S.chats)) if (isGroup(c)) await leaveGroup(c.id).catch(() => {});
  for (const s of (await getDocs(query(COL('statuses'), where('audience', 'array-contains', S.me)))).docs) if (s.data().uid === S.me) await deleteDoc(s.ref);
  for (const k of ['callLogs', 'starred', 'private']) for (const d of (await getDocs(COL('users', S.me, k))).docs) await deleteDoc(d.ref);
  await deleteDoc(D('users', S.me));
  await deleteUser(user);
  await wipeDevice();
}
export async function logOut() {
  if (!navigator.onLine) throw new Error('Go online first, so nothing waiting to send is lost.');
  await Promise.race([Promise.all([updateDoc(D('users', S.me), { isOnline: false, lastSeen: serverTimestamp() }), dropAddress()]).catch(() => {}), new Promise((r) => setTimeout(r, 4000))]);
  if (!await Promise.race([waitForPendingWrites(db).then(() => true), new Promise((r) => setTimeout(r, 8000))])) throw new Error('Some messages are still sending. Try again in a moment.');
  await signOut(auth); await wipeDevice();
}
async function wipeDevice() { await Promise.race([Native.push({ forget: true }).catch(() => {}), new Promise((r) => setTimeout(r, 3000))]); localStorage.clear(); await terminate(db); await clearIndexedDbPersistence(db).catch(() => {}); indexedDB.deleteDatabase('maxchat-local'); location.replace(location.pathname + location.search); }
export async function freeSpace() {
  if (!navigator.onLine) throw new Error('Go online first, so nothing waiting to send is lost.');
  const sent = await Promise.race([waitForPendingWrites(db).then(() => true), new Promise((r) => setTimeout(r, 8000))]);
  if (!sent) throw new Error('Some messages are still sending. Try again in a moment.');
  await terminate(db); await clearIndexedDbPersistence(db); location.reload();
}
export const deleteStatus = (id) => deleteDoc(D('statuses', id));
export const viewStatus = (id) => setting('statusViews', true) && setDoc(D('statuses', id, 'views', S.me), { at: serverTimestamp() }).catch(() => {});
export const statusViews = async (id) => (await getDocs(COL('statuses', id, 'views'))).docs.map((d) => ({ uid: d.id, at: ms(d.data().at) })).filter((v) => v.uid !== S.me);
async function onStatuses(snap) {
  const out = {}, now = Date.now();
  await Promise.all(snap.docs.map(async (d) => {
    const s = d.data({ serverTimestamps: 'estimate' });
    if (ms(s.expiresAt) < now) { if (s.uid === S.me) deleteDoc(d.ref).catch(() => {}); return; }
    if (s.uid !== S.me && !contacts().includes(s.uid)) return;
    if (s.uid !== S.me && !pubsOf(s.uid).length) return;
    for (const pub of pubsOf(s.uid)) {
      try {
        const { k } = await C.unsealJSON(await C.pairKey(pub, 'status'), s.w[S.me], d.id);
        out[d.id] = { id: d.id, uid: s.uid, ts: ms(s.ts), expiresAt: ms(s.expiresAt), b: await C.unsealJSON(await C.importAes(C.unb64(k)), s.enc, d.id) };
        return;
      } catch { /* next key */ }
    }
  }));
  S.statuses = out; emit('statuses');
}

// ---- live listeners ------------------------------------------------------------
let first = true, lastStatusSnap = null;
const lastSeenMsg = {};
const marked = {};
export function startListeners() {
  onSnapshot(D('users', S.me), (s) => { if (s.exists()) { S.profile = s.data(); emit('profile'); } });
  onSnapshot(PRIV(), (s) => { const p = s.data() || {}; S.priv = { chats: p.chats || {}, set: p.set || {}, reminders: p.reminders || {} }; S.prefsReady = true; emit('prefs'); emit('chats'); });
  if (!S.quiet) onSnapshot(COL('users', S.me, 'starred'), (s) => { S.starred = Object.fromEntries(s.docs.map((d) => [d.id, d.data()])); emit('starred'); });
  if (!S.quiet) onSnapshot(query(COL('users', S.me, 'callLogs'), orderBy('time', 'desc'), limit(100)), (s) => {
    S.callLogs = s.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) })); emit('calls');
  });
  // Metadata too: on a phone with saved chats, "now in step with the server" is the only news when nothing else changed.
  let turn = Promise.resolve();
  onSnapshot(query(COL('chats'), where('members', 'array-contains', S.me)), { includeMetadataChanges: true }, (snap) => {
    if (S.synced && !snap.docChanges().length) return;
    turn = turn.then(() => onChats(snap)).catch((e) => console.error(e));
  }, problem);
  const onChats = async (snap) => {
    const seen = new Set();
    await Promise.all(snap.docs.map(async (d) => {
      const c = { id: d.id, ...d.data({ serverTimestamps: 'estimate' }) };
      if (!Array.isArray(c.members)) return;
      seen.add(c.id);
      // While the app is closed, only whoever just wrote needs to be up to date.
      if (S.quiet) c.members.forEach((u) => glance(u, u === c.last?.by && u !== S.me && ms(c.deliveredAt?.[S.me]) < ms(c.last.ts) && !snap.metadata.fromCache && !big(c)));
      else if (big(c)) c.members.forEach((u) => glance(u)); else c.members.forEach(watchUser);
      S.chats[c.id] = c;
      await refresh(c);
    }));
    for (const id of Object.keys(S.chats)) if (!seen.has(id)) { delete S.chats[id]; emit('chatgone', id); }
    for (const c of Object.values(S.chats)) {
      const l = c.last;
      if (l && l.by !== S.me && lastSeenMsg[c.id] !== l.id) {
        // While the app is closed, what arrived before this page connected is news too.
        const missed = S.quiet && !snap.metadata.fromCache && unreadOf(c) > 0 && (big(c) ? localStorage.getItem(`told:${c.id}`) !== l.id : ms(c.deliveredAt?.[S.me]) < ms(l.ts));
        if ((!first || missed) && !l.silent && l.type !== 'sys' && !isMuted(c.id)) emit('incoming', c);
      }
      if (big(c)) { if (l && !snap.metadata.fromCache && localStorage.getItem(`told:${c.id}`) !== l.id) localStorage.setItem(`told:${c.id}`, l.id); }
      else if (l && l.by !== S.me && !snap.metadata.fromCache && marked[c.id] !== l.id && ms(c.deliveredAt?.[S.me]) < ms(l.ts) && !isRequest(c)) {
        marked[c.id] = l.id; updateDoc(D('chats', c.id), { [`deliveredAt.${S.me}`]: serverTimestamp() }).catch(() => { delete marked[c.id]; });
      }
      if (l) lastSeenMsg[c.id] = l.id;
      if (!snap.metadata.fromCache) rekeyIfNeeded(c);
    }
    first = false; S.ready = true;
    emit('chats');
    if (lastStatusSnap) onStatuses(lastStatusSnap);
    if (!snap.metadata.fromCache && !S.synced) { S.synced = true; emit('synced'); }
  };
  if (!S.quiet) onSnapshot(query(COL('statuses'), where('audience', 'array-contains', S.me)), (s) => { lastStatusSnap = s; onStatuses(s); }, problem);
  on('users', () => { for (const c of Object.values(S.chats)) if (!S.previews[c.id]?.ok) refresh(c).then(() => emit('chats')); if (lastStatusSnap) onStatuses(lastStatusSnap); });
}
async function refresh(c) {
  if (isGroup(c) && c.info) {
    const key = await groupKey(c, c.info.kv);
    try { if (key) S.info[c.id] = await C.unsealJSON(key, c.info.d, `${c.id}|info`); } catch { /* keep the old name */ }
  }
  const l = c.last;
  if (!l) return;
  const sig = `${l.id}|${l.enc?.d || l.text}`;
  if (S.previews[c.id]?.sig === sig && S.previews[c.id].ok) return;
  const b = l.enc ? await decFor(c, l.enc, l.by) : { t: l.text || '' };
  S.previews[c.id] = { sig, ok: !!b, t: b ? b.t : '🔒 Encrypted message' };
}
export const dropCallLogs = (ids) => Promise.all(ids.map((id) => deleteDoc(D('users', S.me, 'callLogs', id)))).catch(problem);
// Group calls: presence on the chat, and set-up notes sealed with the group key.
export const setLive = (cid, v) => updateDoc(D('chats', cid), { [`live.${S.me}`]: v || deleteField() });
export const sealFor = (cid, obj) => encFor(S.chats[cid], obj);
export const openFrom = (cid, enc, by) => decFor(S.chats[cid], enc, by);
export const addCallLog = (x) => setDoc(D('users', S.me, 'callLogs', newId()), { ...x, time: serverTimestamp() }).catch(problem);

// ---- presence ------------------------------------------------------------------
export function presence(online) {
  if (!S.me || !auth.currentUser) return;
  const show = setting('lastSeen', true);
  updateDoc(D('users', S.me), show ? { isOnline: online, lastSeen: serverTimestamp() } : { isOnline: false, lastSeen: null }).catch(() => {});
}

// ---- account --------------------------------------------------------------------
const CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export async function newCode() {
  for (;;) {
    const code = [...crypto.getRandomValues(new Uint8Array(6))].map((n) => CODE[n % 32]).join('');
    if (!(await findByCode(code))) return code;
  }
}
// Loads or creates this account's profile and keys. Returns 'ok' or 'need-password'.
export async function loadAccount(user, name, avatar) {
  S.me = user.uid;
  let id = await kvGet(`identity:${S.me}`);
  const ref = D('users', S.me);
  const snap = await getDoc(ref);
  if (!snap.exists() && !name) return 'new';
  if (!id) {
    const backup = await getDoc(D('users', S.me, 'private', 'keybackup'));
    if (backup.exists()) return 'need-password';
    id = await C.newIdentity();
    await kvSet(`identity:${S.me}`, id);
  }
  await C.useIdentity(id);
  S.pins[S.me] = [id.pub];
  if (!snap.exists()) {
    await setDoc(ref, { uid: S.me, name, avatar: avatar || null, autoUserId: await newCode(), bio: 'Hey there! I am using MaxChat.', friends: [], pubKey: id.pub, isOnline: true, lastSeen: serverTimestamp() });
  } else if (snap.data().pubKey !== id.pub) await updateDoc(ref, { pubKey: id.pub });
  S.profile = (await getDoc(ref)).data();
  return 'ok';
}
export async function restoreKeys(password) {
  const s = await getDoc(D('users', S.me, 'private', 'keybackup'));
  await kvSet(`identity:${S.me}`, await C.unlockWithPassword(s.data(), password));
}
export const backupKeys = async (password) => { await setDoc(D('users', S.me, 'private', 'keybackup'), await C.lockWithPassword(C.exportIdentity(), password)); await kvSet(`backed:${S.me}`, 1); };
// True once the keys are safely locked away; asks the server only until then.
export async function keysSafe() {
  if (await kvGet(`backed:${S.me}`)) return true;
  const ok = (await getDoc(D('users', S.me, 'private', 'keybackup'))).exists();
  if (ok) await kvSet(`backed:${S.me}`, 1);
  return ok;
}
// For someone who forgot the password that locks their keys: new keys, and older messages stay locked.
export async function freshKeys() { await deleteDoc(D('users', S.me, 'private', 'keybackup')); await kvSet(`identity:${S.me}`, await C.newIdentity()); }
// Version 1 kept friends in a list on the profile; turn each into a real chat once.
export async function migrateFriends() {
  await ensureDm(S.me).catch(problem);
  for (const uid of S.profile.friends || []) if (uid !== 'bot_max_ai' && uid !== S.me && !S.chats[dmId(uid)]) await ensureDm(uid).catch(problem);
}
