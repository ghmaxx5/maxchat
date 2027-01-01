// Moderation, for MaxTech's own account only. The server decides who that is; for everyone else these reads are refused
// and the page never appears.
import { collection, doc, getDoc, getDocs, writeBatch, limit, onSnapshot, orderBy, query, serverTimestamp, Timestamp, updateDoc } from 'firebase/firestore';
import { db } from './fb.js';
import * as X from './data.js';
import { S } from './data.js';
import { avatar, fill, h, icon, localInput, toast, when } from './util.js';
import { back, confirmBox, sheet } from './nav.js';
import { FRESH, LIMITS, active, untilText } from './sanction.js';

const WHY = { spam: 'Spam', abuse: 'Bullying or threats', scam: 'Scam', fake: 'Fake account', harm: 'Harmful or illegal', other: 'Something else' };
const KIND = { account: 'Account', group: 'Group', message: 'Message', status: 'Status' };
const TIMES = [['1 hour', 1], ['1 day', 24], ['3 days', 72], ['1 week', 168], ['30 days', 720], ['Forever', 0], ['Pick a date', -1]];
const mod = S.mod = { ok: false, reports: [], bans: {} }, people = {}, ms = (t) => t?.toMillis?.() ?? 0;
const person = async (uid) => { if (!people[uid]) { const s = await getDoc(doc(db, 'users', uid)).catch(() => null); people[uid] = s?.exists() ? s.data() : { uid, name: 'Deleted account', gone: true }; } return people[uid]; };
export const newReports = () => mod.reports.filter((r) => r.status === 'new').length;
const waiting = (b) => active(b) && !!b.appeal && b.answer === undefined;
export const newAppeals = () => Object.values(mod.bans).filter(waiting).length;
export const modSummary = () => { const r = newReports(), a = newAppeals(); return [r && `${r} new ${r === 1 ? 'report' : 'reports'}`, a && `${a} ${a === 1 ? 'appeal' : 'appeals'}`].filter(Boolean).join(', ') || 'Reports, appeals and bans'; };
let draw = () => {};

export function watchReports() {
  onSnapshot(query(collection(db, 'reports'), orderBy('at', 'desc'), limit(200)), { includeMetadataChanges: true }, (s) => {
    // Only the server's own answer counts. A phone's saved copy answers "nothing here" to anyone.
    if (!mod.ok && s.metadata.fromCache) return; if (mod.ok && !s.docChanges().length) return;
    const before = newReports(), first = !mod.ok; mod.ok = true; mod.reports = s.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }));
    if (!first && newReports() > before) toast('New report'); X.emit('prefs'); draw();
    if (first) onSnapshot(query(collection(db, 'bans'), orderBy('at', 'desc'), limit(300)), (b) => { const had = mod.seen ? newAppeals() : Infinity; mod.seen = true; mod.bans = Object.fromEntries(b.docs.map((d) => [d.id, d.data({ serverTimestamps: 'estimate' })])); if (newAppeals() > had) toast('New appeal'); X.emit('prefs'); draw(); }, () => {});
  }, () => { mod.ok = false; mod.reports = []; X.emit('prefs'); });
}

// Saves a decision together with a line in that person's history, which they see under Account status.
const record = (uid, ban, entry) => { const w = writeBatch(db), d = doc(db, 'bans', uid); if (!ban) w.delete(d); else if (ban.level) w.set(d, ban); else w.update(d, ban); w.set(doc(collection(d, 'log')), { limits: [], until: null, msg: '', ...entry, at: serverTimestamp() }); return w.commit(); };
const DONE = { warn: 'Warned', limit: 'Restricted', ban: 'Banned', lift: 'Made active again', kept: 'Appeal turned down' };
const isWarn = (b) => b?.level === 'warn' && !b.lift, fresh = (x) => Date.now() - ms(x.at) < FRESH, warned = (b) => isWarn(b) && fresh(b);
// Takes warnings back. They leave the person's history, so their Account status is as if they never had them.
async function pardon(uid, list, all) {
  const n = list.length, many = all && n > 1;
  if (!await confirmBox(many ? `Remove ${n} warnings?` : 'Remove this warning?', `${people[uid]?.name || 'This person'} won’t see ${many ? 'them' : 'it'} in Account status anymore, and ${many ? 'they stop' : 'it stops'} counting against the account.`, 'Remove')) return false;
  const w = writeBatch(db), d = doc(db, 'bans', uid), b = mod.bans[uid]; for (const x of list) if (x.id) w.delete(doc(d, 'log', x.id));
  if (isWarn(b) && (all || list.some((x) => ms(x.at) === ms(b.at)))) w.delete(d);
  try { await w.commit(); toast(many ? 'Warnings removed.' : 'Warning removed.'); return true; } catch { toast('Couldn’t remove that. Check your connection and try again.'); return false; }
}
const readLog = async (uid) => (await getDocs(query(collection(db, 'bans', uid, 'log'), orderBy('at', 'desc'), limit(30)))).docs.map((x) => ({ id: x.id, ...x.data() }));
const pardonAll = async (uid) => { let log; try { log = await readLog(uid); } catch { toast('Couldn’t load the warnings. Check your connection.'); return; } await pardon(uid, log.filter((x) => x.level === 'warn'), true); };
// What happened before, for the page where MaxTech decides: a way to clear the warnings on top, and the list below.
function past(uid) {
  const who = h('div', head(uid)), top = h('div'), list = h('div');
  const load = () => readLog(uid).then((log) => {
    const b = mod.bans[uid], count = log.filter((x) => x.level === 'warn' && fresh(x)).length || (warned(b) ? 1 : 0), again = (ok) => { if (ok) { fill(who, head(uid)); load(); } };
    fill(top, count > 0 && h('div.mnow.soft', h('p', `${count} ${count === 1 ? 'warning' : 'warnings'}`), h('button.btn.sm', { onclick: async () => again(await pardon(uid, log.filter((x) => x.level === 'warn'), true)) }, count === 1 ? 'Remove warning' : 'Remove all')));
    fill(list, log.length > 0 && [h('div.sec', 'Earlier decisions'), h('div.mtexts', log.map((x) => h('p', h('small', `${DONE[x.level] || ''}, ${when(ms(x.at))}`), x.msg || 'No message', x.level === 'warn' && h('button.linkb.mundo', { onclick: async () => again(await pardon(uid, [x])) }, 'Remove'))))]);
  }).catch(() => {});
  load(); return { who, top, list };
}
const state = (b) => (active(b) ? h('span.mstate', { class: b.level }, b.level === 'ban' ? (b.until ? 'Banned for now' : 'Banned') : 'Restricted') : warned(b) ? h('span.mstate.warn', 'Warned') : null);
function head(uid, extra) {
  const el = h('div.mhead'); const paint = (u) => fill(el, avatar(u.name, u.avatar, 46, uid), h('span.grow', h('b.ellip', u.name), h('small', u.gone ? 'No longer on MaxChat' : `MID ${u.autoUserId || '–'}`, extra ? ` · ${extra}` : '')), state(mod.bans[uid]));
  paint(people[uid] || { name: '…' }); if (!people[uid]) person(uid).then(paint); return el;
}
function card(r) {
  const group = r.kind === 'group', from = h('b', '…'), about = mod.reports.filter((x) => x.about === r.about).length, senders = [...new Set(r.texts.map((t) => t.by).filter(Boolean))], open = r.status === 'new';
  person(r.by).then((u) => { from.textContent = u.name; });
  return h('article.mcard',
    group ? h('div.mhead', h('span.mark.sm', icon('users', 22)), h('span.grow', h('b.ellip', r.name || 'A group'), h('small', 'Group'))) : head(r.about, about > 1 ? `${about} reports` : ''),
    h('div.mtags', h('span.mwhy', WHY[r.reason] || r.reason), h('span', KIND[r.kind]), h('span', when(ms(r.at)))),
    r.texts.length > 0 && h('div.mtexts', r.texts.map((t) => h('p', h('small', group && t.n ? `${t.n}, ` : '', when(t.at)), t.t || '(nothing)'))),
    r.note && h('p.mnote', h('small', 'What they told you'), r.note), h('small.muted', 'Reported by ', from),
    r.action && h('small.mdone', icon('circle-check', 15), r.action),
    h('div.mbtns', group ? senders.slice(0, 5).map((u) => { const b = h('button.btn.sm', { onclick: () => decide(u, r) }, '…'); person(u).then((p) => { b.textContent = `Act on ${p.name.split(' ')[0]}`; }); return b; }) : h('button.btn.sm', { onclick: () => decide(r.about, r) }, active(mod.bans[r.about]) ? 'Change' : 'Take action'),
      open ? h('button.btn.ghost.sm', { onclick: () => done(r, 'No action needed') }, 'Dismiss') : h('button.btn.ghost.sm', { onclick: () => updateDoc(doc(db, 'reports', r.id), { status: 'new', action: '' }) }, 'Reopen')));
}
const done = (r, action) => updateDoc(doc(db, 'reports', r.id), { status: 'done', action, handledAt: serverTimestamp() }).catch(() => toast('Couldn’t save that. Try again.'));

const WORDS = {
  warn: (w) => `We got a report about ${w}. Please keep to the MaxChat terms, or your account may be restricted or banned.`,
  limit: (w) => `Some features are turned off for your account because of ${w}.`,
  ban: (w) => `Your account broke the MaxChat terms because of ${w}.`,
};
const REASON = { spam: 'spam', abuse: 'bullying or threats', scam: 'scam messages', fake: 'pretending to be someone else', harm: 'harmful or illegal content' };
function decide(uid, r) {
  if (uid === S.me) { toast('That’s your own account.'); return; }
  const was = mod.bans[uid], on = active(was); let level = on ? was.level : 'warn', hours = 24, typed = on && !!was.msg;
  const set = new Set(on && was.level === 'limit' ? was.limits : ['msg', 'new']), why = REASON[r?.reason] || 'something that isn’t allowed on MaxChat';
  const msg = h('textarea.field', { rows: 4, maxLength: 500, 'aria-label': 'Message to this person', oninput: () => { typed = true; } }, ''), date = h('input.field', { type: 'datetime-local', value: localInput(Date.now() + 7 * 864e5), min: localInput(Date.now()), 'aria-label': 'Ends on' }), err = h('div.err', { role: 'alert' });
  msg.value = on ? was.msg || '' : '';
  const what = h('div.set-group', Object.entries(LIMITS).map(([k, [t, s]]) => h('label.set', h('span.grow', h('b', t), h('small', s)), h('input.switch', { type: 'checkbox', checked: set.has(k), onchange: (e) => { if (e.target.checked) set.add(k); else set.delete(k); } }))));
  const times = h('div.mtimes'), long = h('div', h('div.sec', 'For how long?'), times, date), btn = h('button.btn.full', { onclick: apply });
  const levels = h('div.set-group', [['warn', 'Warn', 'Shows your message. Nothing is turned off.'], ['limit', 'Restrict', 'Turns off what you choose'], ['ban', 'Ban', 'They can’t use MaxChat at all']].map(([k, t, s]) => h('label.set.why', h('span.grow', h('b', t), h('small', s)), h('input', { type: 'radio', name: 'lvl', checked: level === k, onchange: () => { level = k; paint(); } }))));
  function paint() {
    fill(times, TIMES.map(([t, n]) => h('button.mtime', { type: 'button', 'aria-pressed': String(hours === n), onclick: () => { hours = n; paint(); } }, t)));
    what.hidden = level !== 'limit'; long.hidden = level === 'warn'; date.hidden = hours !== -1; err.textContent = '';
    if (!typed) msg.value = WORDS[level](why);
    btn.textContent = level === 'warn' ? 'Send warning' : level === 'limit' ? 'Restrict account' : hours === 0 ? 'Ban forever' : 'Ban account'; btn.classList.toggle('danger', level === 'ban');
  }
  async function apply() {
    const until = level === 'warn' || hours === 0 ? null : hours === -1 ? new Date(date.value).getTime() : Date.now() + hours * 36e5;
    if (level === 'limit' && !set.size) { err.textContent = 'Choose at least one thing to turn off.'; return; }
    if (until !== null && !(until > Date.now())) { err.textContent = 'Choose a date that’s still to come.'; return; }
    if (level === 'warn' && !msg.value.trim()) { err.textContent = 'Write the warning they should see.'; return; }
    btn.disabled = true;
    const b = { level, limits: level === 'limit' ? [...set] : [], until: until === null ? null : Timestamp.fromMillis(until), msg: msg.value.trim(), reason: r?.reason || (on && was.reason) || '', by: S.me, at: serverTimestamp() };
    // Changing a decision after an appeal answers it. It doesn't hand out a second one.
    if (on && was.appeal && level !== 'warn') Object.assign(b, { appeal: was.appeal, appealAt: was.appealAt, answer: 'MaxTech looked at your appeal and changed the decision to what you see here.' });
    try { await record(uid, b, { level, limits: b.limits, until: b.until, msg: b.msg }); } catch { err.textContent = 'Couldn’t save that. Check your connection and try again.'; btn.disabled = false; return; }
    const text = level === 'warn' ? 'Warned' : `${level === 'ban' ? 'Banned' : 'Restricted'}, ${untilText(b).replace('Until', 'until').replace('Permanently', 'forever')}`;
    if (r) for (const x of mod.reports.filter((x) => x.status === 'new' && (x.about === uid || x.id === r.id))) done(x, text);
    await back(); toast(`${people[uid]?.name || 'Account'}: ${text[0].toLowerCase()}${text.slice(1)}`);
  }
  paint(); const before = past(uid);
  sheet('Take action', [before.who, before.top, on && h('div.mnow', h('p', `${was.level === 'ban' ? 'Banned' : 'Restricted'}. ${untilText(was)}.`), h('button.btn.sm', { onclick: async () => { await back(); lift(uid); } }, was.level === 'ban' ? 'Unban' : 'Remove limits')), levels, what, long, h('div.sec', 'Message they’ll see'), msg, err, btn, before.list], { cls: 'page moder' });
}
function lift(uid) {
  const msg = h('textarea.field', { rows: 3, maxLength: 500, 'aria-label': 'Message to this person', placeholder: 'Message they’ll see (optional)' });
  if (waiting(mod.bans[uid])) msg.value = 'We looked at your appeal. Your account is active again.';
  const btn = h('button.btn.full', { style: 'margin-top:14px', onclick: async () => { btn.disabled = true; const t = msg.value.trim(); try { await record(uid, t ? { level: 'warn', lift: true, limits: [], until: null, msg: t, reason: '', by: S.me, at: serverTimestamp() } : null, { level: 'lift', msg: t }); await back(); toast('The account is active again.'); } catch { btn.disabled = false; toast('Couldn’t save that. Try again.'); } } }, 'Make active again');
  sheet('Lift the ban or limits', [head(uid), msg, btn], { cls: 'moder' });
}

function refuse(uid) {
  const msg = h('textarea.field', { rows: 3, maxLength: 500, 'aria-label': 'Answer to this person' }, ''), b = mod.bans[uid]; msg.value = 'MaxTech looked at your appeal and the decision stays.';
  const btn = h('button.btn.danger.full', { style: 'margin-top:14px', onclick: async () => { btn.disabled = true; try { const t = msg.value.trim(); await record(uid, { answer: t, answeredAt: serverTimestamp() }, { level: 'kept', msg: t }); await back(); toast('Appeal turned down.'); } catch { btn.disabled = false; toast('Couldn’t save that. Try again.'); } } }, 'Turn down appeal');
  sheet(b.level === 'ban' ? 'Keep the ban' : 'Keep the limits', [head(uid), h('div.sec', 'Answer they’ll see'), msg, h('p.muted.small', { style: 'margin:12px 4px 0' }, 'They can’t appeal this decision again.'), btn], { cls: 'moder' });
}
const warnCard = ([u, b]) => h('article.mcard', head(u), h('div.mtags', b.reason && h('span.mwhy', WHY[b.reason] || b.reason), h('span', `Counts until ${new Date(ms(b.at) + FRESH).toLocaleDateString([], { day: 'numeric', month: 'short' })}`)), b.msg && h('p.mnote', h('small', 'Your message'), b.msg),
  h('div.mbtns', h('button.btn.sm', { onclick: () => pardonAll(u) }, 'Remove warning'), h('button.btn.ghost.sm', { onclick: () => decide(u) }, 'Change')));
const heldCard = ([u, b]) => { if (!active(b)) return warnCard([u, b]); const w = waiting(b), ban = b.level === 'ban'; return h('article.mcard', head(u), h('div.mtags', b.reason && h('span.mwhy', WHY[b.reason] || b.reason), h('span', untilText(b)), !ban && h('span', b.limits.map((k) => LIMITS[k]?.[0]).join(', '))),
  b.msg && h('p.mnote', h('small', 'Your message'), b.msg), b.appeal && h('p.mnote.mapp', h('small', `Their appeal, ${when(ms(b.appealAt))}`), b.appeal), b.appeal && !w && h('p.mnote', h('small', 'Your answer'), b.answer || 'The decision stays.'),
  h('div.mbtns', h('button.btn.sm', { onclick: () => lift(u) }, w ? 'Accept' : ban ? 'Unban' : 'Remove limits'), w && h('button.btn.ghost.sm', { onclick: () => refuse(u) }, 'Turn down'), h('button.btn.ghost.sm', { onclick: () => decide(u) }, 'Change'))); };

export function openModeration() {
  let tab = 'new'; const body = h('div.mlist'), tabs = h('div.mtabs', { role: 'tablist' }), find = h('input.field', { placeholder: 'Find an account by MID', 'aria-label': 'Find an account by MID', autocapitalize: 'characters', maxLength: 12 });
  const look = async () => { const c = find.value.trim().toUpperCase(); if (!c) return; try { const u = await X.findByCode(c); if (!u) { toast('No account has that MID.'); return; } people[u.uid] = u; decide(u.uid); } catch { toast('Couldn’t search. Check your connection.'); } };
  find.onkeydown = (e) => { if (e.key === 'Enter') look(); };
  draw = () => {
    const list = mod.reports.filter((r) => (r.status === 'new') === (tab === 'new')), held = Object.entries(mod.bans).filter(([, b]) => active(b) || warned(b));
    const asks = held.filter(([, b]) => waiting(b)).sort((a, b) => ms(a[1].appealAt) - ms(b[1].appealAt));
    fill(tabs, [['new', `New ${newReports() || ''}`], ['ask', `Appeals ${asks.length || ''}`], ['held', `Actions ${held.length || ''}`], ['done', 'Handled']].map(([k, t]) => h('button', { role: 'tab', 'aria-selected': String(tab === k), onclick: () => { tab = k; draw(); } }, t.trim())));
    fill(body, tab === 'ask' ? (asks.length ? asks.map(heldCard) : h('p.muted.center.mnone', 'No appeals waiting.'))
      : tab === 'held' ? (held.length ? held.map(heldCard) : h('p.muted.center.mnone', 'Nobody is warned, restricted or banned.'))
      : list.length ? list.map(card) : h('p.muted.center.mnone', tab === 'new' ? 'No new reports.' : 'Nothing handled yet.'));
  };
  draw();
  sheet('Moderation', [h('div.row.mfind', find, h('button.btn.sm', { onclick: look, 'aria-label': 'Find' }, icon('search', 18))), tabs, body], { cls: 'page moder', onclose: () => { draw = () => {}; } });
}
