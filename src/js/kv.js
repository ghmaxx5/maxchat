// On-device key/value storage (IndexedDB). Private keys live here.
const open = new Promise((ok, no) => {
  const r = indexedDB.open('maxchat-local', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});
const run = async (mode, fn) => {
  const db = await open;
  return new Promise((ok, no) => {
    const tx = db.transaction('kv', mode), r = fn(tx.objectStore('kv'));
    tx.oncomplete = () => ok(r.result);
    tx.onerror = tx.onabort = () => no(tx.error);
  });
};
export const kvGet = (k) => run('readonly', (s) => s.get(k));
export const kvSet = (k, v) => run('readwrite', (s) => s.put(v, k));
export const kvDel = (k) => run('readwrite', (s) => s.delete(k));
