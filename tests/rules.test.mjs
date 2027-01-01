// Checks the security rules with four real signed-in users against the local emulator.
// Start the emulators first, then: node tests/rules.test.mjs
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword, signInAnonymously, signInWithEmailAndPassword } from 'firebase/auth';
import { writeBatch, runTransaction, getFirestore, connectFirestoreEmulator, doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, collection, query, where, limit, serverTimestamp, Timestamp, arrayUnion, arrayRemove, deleteField, setLogLevel, increment } from 'firebase/firestore';
setLogLevel('silent');
const user = async (n) => {
  const app = initializeApp({ apiKey: 'x', projectId: 'your-project-id' }, n + Date.now()), auth = getAuth(app), db = getFirestore(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const uid = (await signInAnonymously(auth)).user.uid, d = (...p) => doc(db, ...p);
  await setDoc(d('users', uid), { uid, name: n, autoUserId: n });
  return { uid, db, d };
};
const [A, B, C, E] = await Promise.all(['ann', 'bob', 'cat', 'eve'].map(user));
// Makes a message look 16 minutes old, using the emulator's owner access.
const aged = async (...p) => {
  const r = await fetch(`http://127.0.0.1:8080/v1/projects/your-project-id/databases/(default)/documents/${p.join('/')}?updateMask.fieldPaths=timestamp`, { method: 'PATCH', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ fields: { timestamp: { timestampValue: new Date(Date.now() - 16 * 6e4).toISOString() } } }) });
  if (!r.ok) throw new Error(`Could not age the message: ${r.status}`);
};
let bad = 0, n = 0;
const check = async (want, name, p) => { let got = true; try { await p(); } catch (e) { got = e.code !== 'permission-denied' && e.message; } n++; if ((got === true) !== want || typeof got === 'string') { bad++; console.log('FAIL', name, got); } else console.log('ok  ', name); };
const yes = (name, p) => check(true, name, p), no = (name, p) => check(false, name, p);
const dm = [A.uid, B.uid].sort().join('_'), msg = (u, x = {}) => ({ sender: u.uid, timestamp: serverTimestamp(), type: 'text', enc: { kv: 0, d: 'x' }, ...x });

await yes('find one person by ID', () => getDocs(query(collection(A.db, 'users'), where('autoUserId', '==', 'bob'), limit(1))));
await no('list everyone', () => getDocs(collection(E.db, 'users')));
await no('edit someone else’s profile', () => updateDoc(E.d('users', A.uid), { name: 'x' }));
await no('read someone’s private settings', () => getDoc(E.d('users', A.uid, 'private', 'state')));
await no('start a chat already accepted by them', () => setDoc(A.d('chats', dm), { type: 'dm', members: [A.uid, B.uid], accepted: [A.uid, B.uid] }));
await yes('start a chat', () => setDoc(A.d('chats', dm), { type: 'dm', members: [A.uid, B.uid], accepted: [A.uid], createdBy: A.uid }));
await no('accept on their behalf', () => updateDoc(A.d('chats', dm), { accepted: arrayUnion(B.uid) }));
await yes('accept for yourself', () => updateDoc(B.d('chats', dm), { accepted: arrayUnion(B.uid) }));
await yes('send a message', () => setDoc(A.d('chats', dm, 'messages', 'm1'), msg(A)));
await no('send as someone else', () => setDoc(A.d('chats', dm, 'messages', 'm2'), msg(B)));
await no('outsider reads messages', () => getDocs(collection(E.db, 'chats', dm, 'messages')));
await no('outsider sends', () => setDoc(E.d('chats', dm, 'messages', 'm3'), msg(E)));
await no('outsider reads the chat', () => getDoc(E.d('chats', dm)));
await yes('react to their message', () => updateDoc(B.d('chats', dm, 'messages', 'm1'), { [`reactions.${B.uid}`]: '👍' }));
await no('fake their reaction', () => updateDoc(B.d('chats', dm, 'messages', 'm1'), { [`reactions.${A.uid}`]: '👎' }));
await no('edit their message', () => updateDoc(B.d('chats', dm, 'messages', 'm1'), { enc: { kv: 0, d: 'y' } }));
await no('delete their message', () => deleteDoc(B.d('chats', dm, 'messages', 'm1')));
await yes('edit your own soon after', () => updateDoc(A.d('chats', dm, 'messages', 'm1'), { enc: { kv: 0, d: 'z' }, isEdited: true }));
await aged('chats', dm, 'messages', 'm1');
await no('edit your own after 15 minutes', () => updateDoc(A.d('chats', dm, 'messages', 'm1'), { enc: { kv: 0, d: 'late' }, isEdited: true }));
await no('move the clock on a message', () => updateDoc(A.d('chats', dm, 'messages', 'm1'), { timestamp: serverTimestamp() }));
await yes('delete your own for everyone', () => updateDoc(A.d('chats', dm, 'messages', 'm1'), { isDeleted: true, enc: deleteField(), text: '', reactions: {}, votes: {} }));
await no('fake their read receipt', () => updateDoc(A.d('chats', dm), { [`readAt.${B.uid}`]: serverTimestamp() }));

const open = (u) => runTransaction(u.db, (t) => t.get(u.d('chats', dm, 'capsules', 'c1')));
const soon = Timestamp.fromMillis(Date.now() + 4000);
await yes('seal a capsule', () => setDoc(A.d('chats', dm, 'capsules', 'c1'), { sender: A.uid, unlockAt: soon, enc: { kv: 0, d: 'z' } }));
await no('open capsule early (them)', () => open(B));
await no('open capsule early (sender)', () => open(A));
await no('bring the date forward', () => updateDoc(A.d('chats', dm, 'capsules', 'c1'), { unlockAt: Timestamp.fromMillis(1) }));
await no('list capsules', () => getDocs(collection(B.db, 'chats', dm, 'capsules')));
await new Promise((r) => setTimeout(r, 4500));
await yes('open capsule on time', () => open(B));
await no('outsider opens capsule', () => open(E));

await yes('add a shared task', () => setDoc(A.d('chats', dm, 'together', 't1'), { kind: 'task', by: A.uid, done: false, enc: { d: 'x' } }));
await yes('tick their task', () => updateDoc(B.d('chats', dm, 'together', 't1'), { done: true, doneBy: B.uid }));
await no('rewrite their task', () => updateDoc(B.d('chats', dm, 'together', 't1'), { enc: { d: 'y' } }));
await no('outsider sees tasks', () => getDocs(collection(E.db, 'chats', dm, 'together')));

await yes('call a contact', () => setDoc(A.d('calls', 'k1' + A.uid), { cid: dm, caller: A.uid, callee: B.uid, status: 'ringing' }));
await no('stranger calls', () => setDoc(E.d('calls', 'k2' + A.uid), { cid: dm, caller: E.uid, callee: B.uid, status: 'ringing' }));
await no('outsider reads a call', () => getDoc(E.d('calls', 'k1' + A.uid)));
await yes('answer', () => updateDoc(B.d('calls', 'k1' + A.uid), { status: 'answered' }));
await yes('see incoming calls', () => getDocs(query(collection(B.db, 'calls'), where('callee', '==', B.uid), where('status', '==', 'ringing'))));

await yes('block someone', () => updateDoc(B.d('chats', dm), { blockedBy: arrayUnion(B.uid) }));
await no('message after being blocked', () => setDoc(A.d('chats', dm, 'messages', 'm9'), msg(A)));
await no('call after being blocked', () => setDoc(A.d('calls', 'k3' + A.uid), { cid: dm, caller: A.uid, callee: B.uid, status: 'ringing' }));
await no('unblock yourself', () => updateDoc(A.d('chats', dm), { blockedBy: arrayRemove(B.uid) }));

const g = 'g_' + A.uid;
await yes('make a group', () => setDoc(A.d('chats', g), { type: 'group', members: [A.uid, B.uid], admins: [A.uid], gkv: 1 }));
await yes('member sees it in their list', () => getDocs(query(collection(B.db, 'chats'), where('members', 'array-contains', B.uid))));
await yes('enter the group call', () => updateDoc(B.d('chats', g), { [`live.${B.uid}`]: { id: 's', at: serverTimestamp() } }));
await no('put someone else in the call', () => updateDoc(B.d('chats', g), { [`live.${A.uid}`]: { id: 's', at: serverTimestamp() } }));
await no('outsider enters the call', () => updateDoc(E.d('chats', g), { [`live.${E.uid}`]: { id: 's', at: serverTimestamp() } }));
await yes('send call set-up to a member', () => setDoc(B.d('chats', g, 'signals', 'x1'), { from: B.uid, to: A.uid, enc: { d: 'x' } }));
await no('call set-up as someone else', () => setDoc(B.d('chats', g, 'signals', 'x2'), { from: A.uid, to: B.uid, enc: { d: 'x' } }));
await no('call set-up from an outsider', () => setDoc(E.d('chats', g, 'signals', 'x3'), { from: E.uid, to: A.uid, enc: { d: 'x' } }));
await yes('read call set-up sent to me', () => getDocs(query(collection(A.db, 'chats', g, 'signals'), where('to', '==', A.uid))));
await no('read call set-up for others', () => getDocs(query(collection(B.db, 'chats', g, 'signals'), where('to', '==', A.uid))));
await yes('member sends', () => setDoc(B.d('chats', g, 'messages', 'm1'), msg(B)));
await no('member adds people', () => updateDoc(B.d('chats', g), { members: arrayUnion(C.uid) }));
await no('member becomes admin', () => updateDoc(B.d('chats', g), { admins: arrayUnion(B.uid) }));
await no('outsider joins', () => updateDoc(C.d('chats', g), { members: arrayUnion(C.uid) }));
await yes('admin adds people', () => updateDoc(A.d('chats', g), { members: arrayUnion(C.uid), gkv: 2 }));
await yes('leave', () => updateDoc(B.d('chats', g), { members: arrayRemove(B.uid), admins: arrayRemove(B.uid) }));
await no('read after leaving', () => getDocs(collection(B.db, 'chats', g, 'messages')));

await yes('post status', () => setDoc(A.d('statuses', 's' + A.uid), { uid: A.uid, audience: [A.uid, B.uid] }));
await yes('contact sees status', () => getDocs(query(collection(B.db, 'statuses'), where('audience', 'array-contains', B.uid))));
await no('outsider sees status', () => getDoc(E.d('statuses', 's' + A.uid)));
await yes('mark viewed', () => setDoc(B.d('statuses', 's' + A.uid, 'views', B.uid), { at: serverTimestamp() }));
await no('viewer lists other viewers', () => getDocs(collection(B.db, 'statuses', 's' + A.uid, 'views')));
await yes('owner lists viewers', () => getDocs(collection(A.db, 'statuses', 's' + A.uid, 'views')));

// ---- Chats that began in version 1 ----------------------------------------------
// Version 1 left fields blank (typing: null) or in another shape. The server must still accept messages there.
const owner = { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, root = 'http://127.0.0.1:8080/v1/projects/your-project-id/databases/(default)/documents';
const plant = async (path, fields) => { const r = await fetch(`${root}/${path}`, { method: 'PATCH', headers: owner, body: JSON.stringify({ fields }) }); if (!r.ok) throw new Error(`Could not plant ${path}: ${r.status}`); };
const str = (v) => ({ stringValue: v }), list = (...v) => ({ arrayValue: { values: v.map(str) } }), empty = { nullValue: null };
const sendAs = (u, to, cid, id) => () => { const b = writeBatch(u.db); b.set(u.d('chats', cid, 'messages', id), msg(u)); b.update(u.d('chats', cid), { last: { id, by: u.uid, type: 'text', ts: serverTimestamp() }, updatedAt: serverTimestamp(), [`typing.${u.uid}`]: 0, [`unread.${to.uid}`]: increment(1), accepted: arrayUnion(u.uid) }); return b.commit(); };
const old = [A.uid, C.uid].sort().join('_');
await plant(`chats/${old}`, { type: str('dm'), members: list(A.uid, C.uid), accepted: list(A.uid), createdBy: str(A.uid), typing: empty, [`typing_${A.uid}`]: { booleanValue: false } });
await yes('version 1 chat: send with blank typing', sendAs(A, C, old, 'v1'));
await plant(`chats/${old}`, { type: str('dm'), members: list(A.uid, C.uid), accepted: list(A.uid), createdBy: str(A.uid), typing: empty, readAt: empty, deliveredAt: empty, live: empty, unread: empty, blockedBy: empty });
await yes('version 1 chat: they answer', sendAs(C, A, old, 'v2'));
await no('version 1 chat: outsider sends', sendAs(E, A, old, 'v3'));
await yes('version 1 chat: mark delivered', () => updateDoc(C.d('chats', old), { [`deliveredAt.${C.uid}`]: serverTimestamp() }));
await no('version 1 chat: fake their receipt', () => updateDoc(C.d('chats', old), { [`readAt.${A.uid}`]: serverTimestamp() }));
await plant(`chats/${old}/messages/o1`, { sender: str(A.uid), text: str('hi'), reactions: empty, timestamp: { timestampValue: new Date().toISOString() } });
await yes('version 1 message: react', () => updateDoc(C.d('chats', old, 'messages', 'o1'), { [`reactions.${C.uid}`]: '👍' }));
await no('version 1 message: fake a reaction', () => updateDoc(C.d('chats', old, 'messages', 'o1'), { [`reactions.${A.uid}`]: '👍' }));
await yes('version 1 chat: block', () => updateDoc(C.d('chats', old), { blockedBy: arrayUnion(C.uid) }));
await no('version 1 chat: send while blocked', sendAs(A, C, old, 'v4'));
const bare = [B.uid, C.uid].sort().join('_');
await plant(`chats/${bare}`, { typing: empty, members: empty });
await yes('version 1 chat with no people list: upgrade', () => setDoc(B.d('chats', bare), { type: 'dm', members: [B.uid, C.uid], accepted: [B.uid], createdBy: B.uid }, { merge: true }));
await yes('version 1 chat with no people list: send', sendAs(B, C, bare, 'v1'));

const rep = (u, about, x = {}) => ({ by: u.uid, about, kind: 'account', name: 'x', reason: 'spam', note: '', texts: [{ at: 1, t: 'buy now' }], chat: '', ref: '', status: 'new', at: serverTimestamp(), ...x }), rid = (u, about, k = 'account') => `${u.uid}_${about}_${k}`;
await yes('report someone', () => setDoc(A.d('reports', rid(A, E.uid)), rep(A, E.uid)));
await no('report the same thing twice', () => setDoc(A.d('reports', rid(A, E.uid)), rep(A, E.uid)));
await yes('report a message', () => setDoc(A.d('reports', rid(A, E.uid, 'm1')), rep(A, E.uid, { kind: 'message', ref: 'm1' })));
await no('report in someone else’s name', () => setDoc(B.d('reports', rid(A, C.uid)), rep(A, C.uid)));
await no('report with a made-up ID', () => setDoc(B.d('reports', 'anything'), rep(B, C.uid)));
await no('report with far too much in it', () => setDoc(B.d('reports', rid(B, C.uid)), rep(B, C.uid, { note: 'x'.repeat(501) })));
await no('read my own report back', () => getDoc(A.d('reports', rid(A, E.uid))));
// Moderation: only a confirmed MaxTech email may do it, and the server holds people to it.
const mail = async (email, ok) => {
  const auth = getAuth(initializeApp({ apiKey: 'x', projectId: 'your-project-id' }, email + ok + Date.now())), db = getFirestore(auth.app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const u = await createUserWithEmailAndPassword(auth, email, 'Test-only-123').catch(() => signInWithEmailAndPassword(auth, email, 'Test-only-123'));
  const r = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/your-project-id/accounts:update', { method: 'POST', headers: owner, body: JSON.stringify({ localId: u.user.uid, emailVerified: ok }) }); if (!r.ok) throw new Error('Could not set up the admin');
  await auth.currentUser.getIdToken(true); return { uid: u.user.uid, db, d: (...p) => doc(db, ...p) };
};
const boss = 'admin@example.com', hold = (x = {}) => ({ level: 'ban', limits: [], until: null, msg: 'Stop.', reason: 'spam', at: serverTimestamp(), ...x });
const fakeBoss = await mail(boss, false);
await no('moderate with an unconfirmed email', () => getDocs(query(collection(fakeBoss.db, 'reports'), limit(1))));
await no('ban with an unconfirmed email', () => setDoc(fakeBoss.d('bans', E.uid), hold()));
const M = await mail(boss, true);
const ver = (x = {}) => ({ code: 13, name: '3.1', url: 'https://example.com/MaxChat.apk', notes: 'New', at: serverTimestamp(), ...x });
await yes('admin announces an update', () => setDoc(M.d('app', 'android'), ver()));
await yes('anyone signed in sees the update', () => getDoc(A.d('app', 'android')));
await no('someone else announces an update', () => setDoc(A.d('app', 'android'), ver({ url: 'https://bad.example/x.apk' })));
await no('someone else changes the link', () => updateDoc(A.d('app', 'android'), { url: 'https://bad.example/x.apk', at: serverTimestamp() }));
await no('someone else withdraws it', () => deleteDoc(A.d('app', 'android')));
await no('an update link that isn’t https', () => setDoc(M.d('app', 'android'), ver({ url: 'http://example.com/a.apk' })));
await no('an extra field in the update', () => setDoc(M.d('app', 'android'), ver({ x: 1 })));
await yes('admin withdraws it', () => deleteDoc(M.d('app', 'android')));
await yes('admin reads reports', () => getDocs(query(collection(M.db, 'reports'), limit(5))));
await yes('admin marks a report handled', () => updateDoc(M.d('reports', rid(A, E.uid)), { status: 'done', action: 'Banned' }));
await no('admin rewrites a report', () => updateDoc(M.d('reports', rid(A, E.uid)), { note: 'changed' }));
await no('ban someone without being an admin', () => setDoc(A.d('bans', E.uid), hold()));
const pair = [B.uid, C.uid].sort().join('_'), say = (id) => sendAs(B, C, pair, id);
const stat = (id) => () => setDoc(B.d('statuses', `${B.uid}${id}`), { uid: B.uid, audience: [B.uid], w: {} });
await yes('before a ban: send', say('b0'));
await yes('admin bans for good', () => setDoc(M.d('bans', B.uid), hold()));
await no('banned: send', say('b1')); await no('banned: post a status', stat('s1'));
await yes('banned: see why', () => getDoc(B.d('bans', B.uid))); await no('see someone else’s ban', () => getDoc(C.d('bans', B.uid)));
await no('banned: lift my own ban', () => deleteDoc(B.d('bans', B.uid))); await no('banned: change my own ban', () => updateDoc(B.d('bans', B.uid), { level: 'warn' }));
await no('banned: start a group', () => setDoc(B.d('chats', `g_b${Date.now()}`), { type: 'group', members: [B.uid], admins: [B.uid] }));
await yes('admin limits messages only', () => setDoc(M.d('bans', B.uid), hold({ level: 'limit', limits: ['msg'], until: Timestamp.fromMillis(Date.now() + 36e5) })));
await no('limited: send', say('b2')); await yes('limited: post a status', stat('s2'));
await yes('admin sets a ban that has run out', () => setDoc(M.d('bans', B.uid), hold({ until: Timestamp.fromMillis(Date.now() - 1000) })));
await yes('ban over: send', say('b3'));
await yes('admin warns', () => setDoc(M.d('bans', B.uid), hold({ level: 'warn' }))); await yes('warned: send', say('b4'));
const ask = (x = {}) => () => updateDoc(B.d('bans', B.uid), { appeal: 'It was not me.', appealAt: serverTimestamp(), ...x });
await no('warned: appeal', ask());
await yes('admin bans before the appeal', () => setDoc(M.d('bans', B.uid), hold()));
await no('appeal and lift the ban', ask({ level: 'warn' })); await no('appeal and shorten the ban', ask({ until: Timestamp.fromMillis(1) })); await no('appeal with my own answer', ask({ answer: 'ok' }));
await no('appeal that is too long', ask({ appeal: 'x'.repeat(1001) })); await no('appeal with a false time', ask({ appealAt: Timestamp.fromMillis(1) }));
await no('appeal for someone else', () => updateDoc(C.d('bans', B.uid), { appeal: 'Please', appealAt: serverTimestamp() }));
await yes('appeal once', ask()); await no('appeal twice', ask({ appeal: 'Again' })); await no('take the appeal back', () => updateDoc(B.d('bans', B.uid), { appeal: deleteField(), appealAt: deleteField() }));
await no('still banned after appealing', say('b6'));
await yes('admin answers the appeal', () => updateDoc(M.d('bans', B.uid), { answer: 'No.', answeredAt: serverTimestamp() })); await no('appeal after the answer', ask());
const note = (who, x = {}) => () => setDoc(who.d('bans', B.uid, 'log', `l${Math.random()}`), { level: 'ban', limits: [], until: null, msg: 'Stop.', at: serverTimestamp(), ...x });
await yes('admin adds to the history', note(M)); await no('add to my own history', note(B, { level: 'lift' })); await no('add to someone’s history', note(C)); await no('history with a false time', note(M, { at: Timestamp.fromMillis(1) }));
const mine = await getDocs(collection(B.db, 'bans', B.uid, 'log')); await yes('read my own history', () => getDocs(collection(B.db, 'bans', B.uid, 'log')));
await no('read someone’s history', () => getDocs(collection(C.db, 'bans', B.uid, 'log'))); await no('erase my history', () => deleteDoc(mine.docs[0].ref)); await no('rewrite my history', () => updateDoc(mine.docs[0].ref, { level: 'lift' }));
await yes('admin bans again', () => setDoc(M.d('bans', B.uid), hold())); await yes('admin unbans', () => deleteDoc(M.d('bans', B.uid))); await yes('unbanned: send', say('b5'));
const plain = await mail('lena-rules@example.com', true);
await no('ordinary confirmed user reads reports', () => getDocs(query(collection(plain.db, 'reports'), limit(1))));
await no('ordinary confirmed user lists bans', () => getDocs(query(collection(plain.db, 'bans'), limit(1))));
await no('ordinary confirmed user bans', () => setDoc(plain.d('bans', E.uid), hold()));
await no('admin reads a private chat', () => getDoc(M.d('chats', pair)));
await no('see reports about me', () => getDocs(query(collection(E.db, 'reports'), where('about', '==', E.uid))));

// Taking a warning back.
await yes('admin writes a warning in the history', () => setDoc(M.d('bans', B.uid, 'log', 'w1'), { level: 'warn', limits: [], until: null, msg: 'Careful.', at: serverTimestamp() }));
await no('warned: remove my own warning', () => deleteDoc(B.d('bans', B.uid, 'log', 'w1'))); await no('someone else removes it', () => deleteDoc(C.d('bans', B.uid, 'log', 'w1')));
await yes('admin removes the warning', () => { const w = writeBatch(M.db); w.delete(M.d('bans', B.uid, 'log', 'w1')); w.delete(M.d('bans', B.uid)); return w.commit(); });
await yes('warning gone: send', say('b9'));

console.log(bad ? `\n${bad} of ${n} failed` : `\nAll ${n} passed`);
process.exit(bad ? 1 : 0);
