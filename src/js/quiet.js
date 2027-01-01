// MaxChat while it is closed. Android runs this same page without a screen (see QuietPage.java): it stays connected,
// marks messages as delivered, shows alerts and rings. It opens nothing and never shows you as online.
import { onAuthStateChanged } from 'firebase/auth';
import { disableNetwork, enableNetwork } from 'firebase/firestore';
import { auth, db, EMU } from './fb.js';
import * as X from './data.js';
import { S } from './data.js';
import { kvGet } from './kv.js';

export const Quiet = window.MaxQuiet || null;
const doers = [];
// What Android passes on: a reply, mark as read, decline, or the internet coming back.
export const onWord = (f) => doers.push(f);
let nudge = () => {};
// A dropped connection is otherwise only retried now and then, so start again as soon as there is internet.
let turning = null;
export const reconnect = () => { nudge(); turning ||= (async () => { try { await disableNetwork(db); } finally { await enableNetwork(db); turning = null; } })().catch(() => { turning = null; }); };

export function runQuietly(begin) {
  window.quietly = (o) => { if (o.act === 'net') reconnect(); doers.forEach((f) => f(o)); };
  let begun = false;
  onAuthStateChanged(auth, async (user) => {
    if (!user || (user.isAnonymous && !EMU)) { Quiet.off(); return; }
    if (begun) return; begun = true; S.quiet = true;
    // Signed in, but the keys were never opened on this phone: leave that to the app itself.
    if (!await kvGet(`identity:${user.uid}`)) { Quiet.off(); return; }
    for (let wait = 3000; ; wait = Math.min(wait * 1.6, 60000)) {
      try { if (await X.loadAccount(user) !== 'ok') { Quiet.off(); return; } break; }
      catch { await new Promise((r) => { const t = setTimeout(r, wait); nudge = () => { clearTimeout(t); r(); }; }); }
    }
    begin(); Quiet.ready(); X.presence(false); X.saveAddress(Quiet.address()).catch(() => {});
    // Added to a group while closed: listen for its messages from now on.
    let heard = ''; const listen = () => { if (!S.synced) return; const g = JSON.stringify({ groups: Object.values(S.chats).filter(X.isGroup).map((c) => c.id).sort() }); if (g !== heard) Quiet.groups(heard = g); };
    X.on('chats', listen); X.on('synced', listen); listen();
  });
}
