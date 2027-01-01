// End-to-end encryption with the browser's built-in WebCrypto.
// Each account has a P-256 key pair. Two people derive the same secret with ECDH,
// HKDF turns it into an AES-256-GCM key, and groups share a random key that is
// wrapped separately for each member and replaced whenever membership changes.
const sub = crypto.subtle;
const EC = { name: 'ECDH', namedCurve: 'P-256' };
const te = new TextEncoder(), td = new TextDecoder();

export const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
export const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export async function newIdentity() {
  const kp = await sub.generateKey(EC, true, ['deriveBits']);
  return { priv: await sub.exportKey('jwk', kp.privateKey), pub: b64(new Uint8Array(await sub.exportKey('raw', kp.publicKey))) };
}

let identity = null, myPriv = null;
const pairCache = new Map();
export async function useIdentity(id) {
  identity = id; pairCache.clear();
  myPriv = await sub.importKey('jwk', id.priv, EC, false, ['deriveBits']);
}
export const myPub = () => identity?.pub;

export const importAes = (raw) => sub.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
export const randomKey = () => crypto.getRandomValues(new Uint8Array(32));

export function pairKey(theirPub, purpose) {
  const id = theirPub + '|' + purpose;
  if (!pairCache.has(id)) pairCache.set(id, (async () => {
    const pub = await sub.importKey('raw', unb64(theirPub), EC, false, []);
    const secret = await sub.deriveBits({ name: 'ECDH', public: pub }, myPriv, 256);
    const base = await sub.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
    return sub.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: te.encode('maxchat-v2'), info: te.encode(purpose) },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  })());
  return pairCache.get(id);
}

export async function seal(key, u8, aad) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await sub.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(aad) }, key, u8));
  const out = new Uint8Array(12 + ct.length);
  out.set(iv); out.set(ct, 12);
  return out;
}
export const unseal = async (key, u8, aad) => new Uint8Array(await sub.decrypt(
  { name: 'AES-GCM', iv: u8.subarray(0, 12), additionalData: te.encode(aad) }, key, u8.subarray(12)));
export const sealJSON = async (key, obj, aad) => b64(await seal(key, te.encode(JSON.stringify(obj)), aad));
export const unsealJSON = async (key, s, aad) => JSON.parse(td.decode(await unseal(key, unb64(s), aad)));

async function passKey(password, salt) {
  const base = await sub.importKey('raw', te.encode(password), 'PBKDF2', false, ['deriveKey']);
  return sub.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 600000 }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
export async function lockWithPassword(obj, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: b64(salt), data: await sealJSON(await passKey(password, salt), obj, 'backup') };
}
export const unlockWithPassword = async (box, password) => unsealJSON(await passKey(password, unb64(box.salt)), box.data, 'backup');
export const exportIdentity = () => identity;

export async function safetyNumber(pubA, pubB) {
  const d = new Uint8Array(await sub.digest('SHA-512', te.encode([pubA, pubB].sort().join('|'))));
  return Array.from({ length: 12 }, (_, i) => String(((d[i * 4] << 16) | (d[i * 4 + 1] << 8) | d[i * 4 + 2]) % 100000).padStart(5, '0'));
}
