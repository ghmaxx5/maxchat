// Wakes the other person's phone when MaxChat is closed there. This only says "there's something new in this chat":
// the sender (push/Code.gs) checks with the database that it's true, and no text, name or key is ever included.
import { auth, EMU } from './fb.js';

const SENDER = EMU ? 'http://127.0.0.1:8099/' : 'https://script.google.com/macros/s/YOUR_DEPLOYMENT_ID/exec';
const nap = (t) => new Promise((r) => setTimeout(r, t));

// kind: msg (a message), call (one to one) room (a group call) or join (people just added to a group: who). Resolves to whether it was handed over.
export async function poke(kind, cid, id, who) {
  for (const wait of [0, 2000, 8000]) {
    await nap(wait);
    try {
      const t = await auth.currentUser?.getIdToken(); if (!t) return false;
      // Plain text, so the browser sends it straight away without asking the server first.
      const r = await fetch(SENDER, { method: 'POST', body: JSON.stringify({ t, k: kind, c: cid, i: id, w: who }), credentials: 'omit' });
      const a = await r.json(); if (a.ok) return true; if (!a.again) return false;
    } catch { /* offline, or the sender is busy */ }
  }
  return false;
}
