// MaxChat push sender, for Google Apps Script. It wakes the other person's phone when a message or call is waiting.
// It never gets any text: MaxChat asks it to "wake this chat", it checks with the database that this is true, and sends
// an empty wake-up through Google. See push/README.md.
var PROJECT = 'your-project-id', WEB_KEY = 'YOUR_API_KEY';
var AUTH = 'https://identitytoolkit.googleapis.com/v1', DATA = 'https://firestore.googleapis.com/v1', FCM = 'https://fcm.googleapis.com/v1';
var DOCS = '/projects/' + PROJECT + '/databases/(default)/documents';

function doPost(e) { return answer(handle(e)); }
function doGet() { return answer({ ok: true, name: 'MaxChat push 2' }); }
function answer(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

function handle(e) {
  try {
    var q = JSON.parse(e.postData.contents);
    if (!/^(msg|call|room|join)$/.test(q.k) || !/^[\w-]{5,140}$/.test(q.c) || !/^[\w-]{5,60}$/.test(q.i) || typeof q.t !== 'string' || q.t.length > 4000) return { ok: false };
    var me = who(q.t); if (!me) return { ok: false };
    var cache = CacheService.getScriptCache(), once = ['did', q.k, q.i, me].join(':');
    if (cache.get(once)) return { ok: true };
    // Nobody needs more than this; it stops one account from using up everyone's daily allowance.
    var many = 'n:' + me, n = +(cache.get(many) || 0); if (n >= 60) return { ok: false };
    cache.put(many, String(n + 1), 60);
    var sent = q.k === 'call' ? call(me, q) : chat(me, q);
    if (sent.ok) cache.put(once, '1', 21600);
    return sent;
  } catch (x) { console.error(x && x.stack || x); return { ok: false, again: true }; }
}

// Whose sign-in is this? Remembered for 10 minutes, so a busy chat doesn't ask Google every time.
function who(token) {
  var cache = CacheService.getScriptCache(), key = 'who:' + hash(token), known = cache.get(key); if (known) return known;
  var r = UrlFetchApp.fetch(AUTH + '/accounts:lookup?key=' + WEB_KEY, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: token }), muteHttpExceptions: true });
  if (r.getResponseCode() >= 500) throw new Error('sign-in check ' + r.getResponseCode());
  var u = (JSON.parse(r.getContentText()).users || [])[0]; if (!u || u.disabled) return '';
  cache.put(key, u.localId, 600); return u.localId;
}
function hash(t) { return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, t)); }

// Me, as the project's owner.
function mine() { return { Authorization: 'Bearer ' + ScriptApp.getOAuthToken(), 'x-goog-user-project': PROJECT }; }
function read(path, fields) {
  var r = UrlFetchApp.fetch(DATA + DOCS + path + '?' + fields.map(function (f) { return 'mask.fieldPaths=' + encodeURIComponent(f); }).join('&'), { headers: mine(), muteHttpExceptions: true });
  if (r.getResponseCode() === 404) return null; if (r.getResponseCode() !== 200) throw new Error('database ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
  return JSON.parse(r.getContentText()).fields || {};
}
function text(v) { return (v && v.stringValue) || ''; }
function texts(v) { return ((v && v.arrayValue && v.arrayValue.values) || []).map(text); }

// A message, or a group call that just started.
function chat(me, q) {
  var c = read('/chats/' + q.c, ['members', 'type', 'blockedBy', { msg: 'last', room: 'live', join: 'gkv' }[q.k]]); if (!c) return { ok: false };
  var members = texts(c.members); if (members.indexOf(me) < 0 || texts(c.blockedBy).length) return { ok: false };
  if (q.k === 'join') {
    // New in this group: their phones don't listen to it yet, so wake each of them.
    if (text(c.type) !== 'group' || 'key_' + (c.gkv && c.gkv.integerValue) !== q.i || !Array.isArray(q.w)) return { ok: false };
    return wake(members.filter(function (u) { return u !== me && q.w.indexOf(u) >= 0; }).slice(0, 100), 'join');
  }
  if (q.k === 'msg') {
    var l = c.last && c.last.mapValue.fields; if (!l || text(l.by) !== me) return { ok: true };
    // A newer one of mine is already there; its own wake-up covers this one too.
    if (text(l.id) !== q.i) return { ok: true };
  } else { var v = c.live && c.live.mapValue.fields && c.live.mapValue.fields[me]; if (!v || text(v.mapValue.fields.id) !== q.i) return { ok: false }; }
  // A group is one push, whoever many people are in it.
  if (text(c.type) === 'group') return push([{ topic: 'c_' + q.c }], q.k, null);
  return wake(members.filter(function (u) { return u !== me; }), q.k);
}
function call(me, q) {
  var d = read('/calls/' + q.i, ['caller', 'callee', 'status', 'cid']); if (!d || text(d.caller) !== me || text(d.cid) !== q.c || text(d.status) !== 'ringing') return { ok: false };
  var c = read('/chats/' + q.c, ['members', 'blockedBy']), to = text(d.callee); if (!c || texts(c.blockedBy).length || texts(c.members).indexOf(to) < 0 || texts(c.members).indexOf(me) < 0) return { ok: false };
  return wake([to], 'call');
}
function wake(people, kind) {
  if (!people.length) return { ok: true, none: true };
  var name = function (u) { return 'projects/' + PROJECT + '/databases/(default)/documents/users/' + u + '/private/push'; };
  var r = UrlFetchApp.fetch(DATA + DOCS + ':batchGet', { method: 'post', contentType: 'application/json', headers: mine(), payload: JSON.stringify({ documents: people.map(name), mask: { fieldPaths: ['t'] } }), muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('database ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 300));
  var to = []; JSON.parse(r.getContentText()).forEach(function (x) { var d = x.found; if (!d) return; var u = d.name.split('/users/')[1].split('/')[0], t = d.fields && d.fields.t && d.fields.t.mapValue.fields || {}; Object.keys(t).slice(0, 10).forEach(function (k) { if (text(t[k])) to.push({ token: text(t[k]), uid: u, dev: k }); }); });
  return to.length ? push(to, kind) : { ok: true, none: true };
}
function push(to, kind) {
  var ring = kind === 'call' || kind === 'room', rs = UrlFetchApp.fetchAll(to.map(function (x) {
    var m = { data: { k: kind }, android: { priority: 'HIGH', ttl: ring ? '40s' : '604800s', collapse_key: ring ? 'call' : kind } }; if (x.topic) m.topic = x.topic; else m.token = x.token;
    return { url: FCM + '/projects/' + PROJECT + '/messages:send', method: 'post', contentType: 'application/json', headers: mine(), payload: JSON.stringify({ message: m }), muteHttpExceptions: true };
  })), bad = 0;
  rs.forEach(function (r, i) {
    var code = r.getResponseCode(); if (code === 200) return;
    if (code === 404 && to[i].dev) forget(to[i]); else { bad++; console.error('push ' + code + ' ' + r.getContentText().slice(0, 400)); }
  });
  return bad === rs.length ? { ok: false, again: true } : { ok: true };
}
// MaxChat was removed from that phone.
function forget(x) {
  UrlFetchApp.fetch(DATA + DOCS + '/users/' + x.uid + '/private/push?currentDocument.exists=true&updateMask.fieldPaths=' + encodeURIComponent('t.`' + x.dev + '`'), { method: 'patch', contentType: 'application/json', headers: mine(), payload: JSON.stringify({ fields: {} }), muteHttpExceptions: true });
}
// Run this in the editor to see that Google lets the sender read the database and send.
function check() { console.log(JSON.stringify([read('/chats/none_none', ['members']), wake(['nobody_at_all'], 'msg'), push([{ topic: 'c_nobody_at_all' }], 'msg')])); }
