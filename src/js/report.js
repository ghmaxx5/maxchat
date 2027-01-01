// Reporting a person, a message, a status or a group. Chats are encrypted, so MaxTech only ever sees what is sent here,
// and the sheet says exactly what that is before anything goes out.
import { collection, doc, setDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './fb.js';
import * as X from './data.js';
import { S } from './data.js';
import { h, icon, toast } from './util.js';
import { sheet, back } from './nav.js';

const WHY = [['spam', 'Spam', 'Ads or messages sent to everyone'], ['abuse', 'Bullying or threats', 'Insults, harassment or threats'], ['scam', 'Scam', 'Asking for money or codes'], ['fake', 'Fake account', 'Pretending to be someone else'], ['harm', 'Harmful or illegal', 'Violence, sexual content or anything illegal'], ['other', 'Something else', 'Tell us below']];
const TITLE = { account: (n) => `Report ${n}`, group: () => 'Report this group', message: () => 'Report this message', status: () => 'Report this status' };
const line = (m) => ({ at: m.ts, by: m.sender, n: X.nameOf(m.sender).slice(0, 60), t: (X.previewText(m.type, m.b) || '').slice(0, 500) });

// kind: account, group, message or status. uid: who it's about (the group's ID for a group).
export function report({ kind, uid, cid, m, text, ref }) {
  const name = kind === 'group' ? X.titleOf(S.chats[cid]) : X.nameOf(uid), first = name.split(' ')[0], chat = S.chats[cid], dm = kind !== 'group' && chat && !X.isGroup(chat);
  let why = null;
  const note = h('textarea.field', { rows: 2, maxLength: 500, placeholder: 'Anything else we should know?', 'aria-label': 'Anything else we should know?' }), err = h('div.err', { role: 'alert' });
  const last = (kind === 'account' || kind === 'group') && chat && h('input.switch', { type: 'checkbox', checked: true }), block = dm && !X.blockedByMe(chat) && h('input.switch', { type: 'checkbox', checked: kind === 'account' });
  const btn = h('button.btn.danger.full', { onclick: send }, 'Send report');
  const reasons = WHY.map(([k, t, s]) => h('label.set.why', h('span.grow', h('b', t), h('small', s)), h('input', { type: 'radio', name: 'why', value: k, onchange: () => { why = k; err.textContent = ''; } })));
  const sent = kind === 'message' ? 'MaxTech gets this one message and your account name. The rest of the chat stays private.' : kind === 'status' ? 'MaxTech gets the words of this status and your account name.' : 'MaxTech gets this report and your account name. The rest of the chat stays private.';
  async function send() {
    if (!why) { err.textContent = 'Choose a reason.'; return; }
    if (!navigator.onLine) { err.textContent = 'You’re offline. Try again when you’re connected.'; return; }
    btn.disabled = true; err.textContent = '';
    try {
      const texts = kind === 'message' ? [line(m)] : kind === 'status' ? [{ at: Date.now(), by: uid, n: name.slice(0, 60), t: (text || 'Photo').slice(0, 500) }]
        : last?.checked ? (await X.recent(cid, 30)).filter((x) => x.sender !== S.me && x.type !== 'sys').slice(0, 5).map(line) : [];
      await setDoc(doc(collection(db, 'reports'), `${S.me}_${uid}_${ref || m?.id || kind}`), { by: S.me, about: uid, kind, name: name.slice(0, 60), reason: why, note: note.value.trim().slice(0, 500), texts, chat: cid || '', ref: ref || m?.id || '', status: 'new', at: serverTimestamp() });
    } catch (e) {
      if (e.code !== 'permission-denied') { err.textContent = 'Couldn’t send the report. Check your connection and try again.'; btn.disabled = false; return; }
      // The server takes each report once.
      await back(); toast('You already reported this.'); return;
    }
    const b = block?.checked; if (b) await X.block(cid, true).catch(() => {});
    await back(); toast(b ? `Reported and blocked ${first}. Thank you.` : 'Report sent. Thank you.');
  }
  sheet(TITLE[kind](first), [h('p.muted.rlead', `${kind === 'group' ? 'The group' : first} won’t be told. What’s wrong?`), h('div.set-group', reasons), note,
    (last || block) && h('div.set-group.ropt', last && h('label.set', icon('message-circle'), h('span.grow', h('b', 'Include the last 5 messages'), h('small', kind === 'group' ? 'Helps us see what happened' : `Only what ${first} wrote to you`)), last), block && h('label.set', icon('ban'), h('span.grow', h('b', `Block ${first}`), h('small', 'They can’t message or call you')), block)),
    h('p.muted.small', { style: 'margin:14px 4px' }, sent), err, btn], { cls: 'page' });
}
