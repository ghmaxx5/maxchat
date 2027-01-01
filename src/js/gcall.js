// Group calls. Everyone in the call connects to everyone else, and anyone in the group can join or come back while it runs.
// Who is in the call sits on the chat as `live`; connection set-up is encrypted with the group key.
import { poke } from './push.js';
import { collection, query, where, onSnapshot, addDoc, deleteDoc, doc, serverTimestamp } from 'firebase/firestore';
import { Capacitor } from '@capacitor/core';
import { db } from './fb.js';
import * as X from './data.js';
import { S } from './data.js';
import { h, $, icon, iconBtn, fill, toast, avatar, dur, ms, buzz } from './util.js';
import { pushNav, back, menu } from './nav.js';
import { drawControls, turnOver, glideFrom } from './ctl.js';
import { stopRing } from './notify.js';
import { startAlert, endAlert, onHang, face, expecting } from './ringing.js';
import { inCall, ICE, REACT, Native, canShare, screenTrack, float, speak, speakerBtn } from './calls.js';
import { quietNow } from './prefs.js';

export const MOST = 6;
let room = null;
export const inRoom = () => !!room;
// People in a group's call right now. An entry that stopped refreshing means that phone dropped off.
export const liveIn = (c) => (X.isGroup(c) ? Object.entries(c.live || {}).filter(([u, p]) => c.members.includes(u) && (u !== S.me || room?.cid === c.id) && Date.now() - ms(p.at) < 100000).map(([uid, p]) => ({ uid, ...p })) : []);
export const openRooms = () => Object.values(S.chats).map((c) => ({ c, people: liveIn(c) })).filter((r) => r.people.length && room?.cid !== r.c.id);
export const liveRoom = () => room && { cid: room.cid, video: room.video, on: true, text: room.text, muted: !room.mic?.enabled, count: room.peers.size + 1, show: showRoom, end: leave, mute: toggleMic };
export const showRoom = () => { if (room && !room.nav) open(room); };
const changed = () => X.emit('callstate');
const first = (u) => X.nameOf(u).split(' ')[0];

export async function joinRoom(cid, video) {
  try { X.may('call'); } catch (e) { toast(e.message); return; }
  const c = S.chats[cid];
  if (room?.cid === cid) { showRoom(); return; }
  if (room || inCall()) { toast('You’re already on a call.'); return; }
  if (!c || !X.isGroup(c)) return;
  const there = liveIn(c).filter((p) => p.uid !== S.me);
  if (there.length >= MOST) { toast(`This call is full. Up to ${MOST} people can join.`); return; }
  hush(true);
  const r = room = { cid, video, started: !there.length, sid: X.newId(), peers: new Map(), hushed: new Set(), big: null, off: [], sent: [], t0: Date.now(), text: '0:00', cam: null, mic: null };
  draw(r);
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true, video: video ? { facingMode: 'user', width: { ideal: 640 } } : false });
    if (room !== r) { s.getTracks().forEach((t) => t.stop()); return; }
    r.mic = s.getAudioTracks()[0]; r.cam = s.getVideoTracks()[0] || null;
  } catch { toast(`MaxChat needs the microphone${video ? ' and camera' : ''}. Allow it in your settings, then try again.`); leave(true); return; }
  if (Capacitor.isNativePlatform()) { onHang(() => leave()); Native.begin({ ...face(X.titleOf(c), X.photoOf(c), c.id), video: !!video, since: r.t0 }).catch(() => {}); }
  selfTile(r); controls(r); speak(r, video, true); setTimeout(() => { if (room === r) speak(r, r.loud); }, 1500);
  r.off.push(onSnapshot(query(collection(db, 'chats', cid, 'signals'), where('to', '==', S.me)), (snap) => snap.docChanges().forEach((ch) => { if (ch.type === 'added') hear(r, ch.doc); }), () => {}));
  try { await X.setLive(cid, { id: r.sid, at: serverTimestamp(), v: !!video }); } catch { toast('Couldn’t join the call. Check your connection.'); leave(true); return; }
  r.live = true; if (r.started) poke('room', cid, r.sid);
  if (r.started) X.note(cid, `${S.profile.name} started a ${video ? 'video' : 'voice'} call`);
  r.beat = setInterval(() => X.setLive(cid, { id: r.sid, at: serverTimestamp(), v: !!r.cam }).catch(() => {}), 30000);
  r.tick = setInterval(() => { r.text = dur((Date.now() - r.t0) / 1000); r.clock.textContent = `${r.text} · ${r.peers.size + 1} in call`; if (r.strip) r.strip.lastChild.textContent = r.text; X.emit('calltick', r.text); }, 500);
  r.off.push(X.on('chats', () => sync(r)));
  const gone = () => leave(); addEventListener('pagehide', gone); r.off.push(() => removeEventListener('pagehide', gone));
  sync(r); changed();
}
// Match the connections to who is in the call. For each pair, the lower id makes the offer.
function sync(r) {
  if (room !== r) return;
  const c = S.chats[r.cid]; if (!c || !c.members.includes(S.me)) { leave(); return; }
  const now = new Map(liveIn(c).filter((p) => p.uid !== S.me).map((p) => [p.uid, p.id]));
  for (const [u, p] of r.peers) if (now.get(u) !== p.sid && !(p.early && Date.now() - p.early < 15000)) drop(r, u);
  for (const [u, sid] of now) { const p = r.peers.get(u); if (p) p.early = 0; else link(r, u, sid, S.me < u); }
}
function link(r, uid, sid, offer) {
  const p = { uid, sid, q: [], chain: Promise.resolve(), stream: new MediaStream(), ice: [], pc: new RTCPeerConnection(ICE) };
  r.peers.set(uid, p); tile(r, p);
  p.fx = p.pc.createDataChannel('fx', { negotiated: true, id: 0 });
  p.fx.onopen = () => tell(r, p); p.fx.onmessage = (e) => heard(r, p, e.data);
  p.pc.ontrack = ({ track }) => { p.stream.addTrack(track); p.video.srcObject = p.stream; if (track.kind === 'audio') voice(r, p); };
  p.pc.onicecandidate = (e) => { if (!e.candidate) return; p.ice.push(e.candidate.toJSON()); clearTimeout(p.iceT); p.iceT = setTimeout(() => say(r, p, { ice: p.ice.splice(0) }), 200); };
  p.pc.onconnectionstatechange = () => {
    if (r.peers.get(uid) !== p) return; const st = p.pc.connectionState; p.el.classList.toggle('joining', st !== 'connected');
    if (st === 'failed') { drop(r, uid); if (S.me < uid) setTimeout(() => sync(r), 1200); } // the other side rebuilds when our new offer arrives
  };
  if (offer) p.chain = p.chain.then(async () => {
    p.pc.addTransceiver(r.mic, { direction: 'sendrecv' }); p.vs = p.pc.addTransceiver(r.cam || 'video', { direction: 'sendrecv' }).sender;
    const o = await p.pc.createOffer(); await p.pc.setLocalDescription(o); await say(r, p, { sdp: { type: o.type, sdp: o.sdp } });
  }).catch((e) => console.error(e));
  layout(r); changed();
  return p;
}
function drop(r, uid) { const p = r.peers.get(uid); if (!p) return; r.peers.delete(uid); clearTimeout(p.iceT); p.pc.close(); p.el.classList.add('bye'); setTimeout(() => glideFrom(r.grid, '.gtile:not(.bye)', () => { p.el.remove(); if (r.big === uid) r.grid.classList.remove('big'); layout(r); }), 200); changed(); }
async function say(r, p, data) {
  const enc = await X.sealFor(r.cid, { ...data, from: r.sid, to: p.sid });
  if (room === r) r.sent.push(await addDoc(collection(db, 'chats', r.cid, 'signals'), { from: S.me, to: p.uid, enc, at: serverTimestamp() }));
}
async function hear(r, snap) {
  const { from, enc } = snap.data(); deleteDoc(snap.ref).catch(() => {});
  const d = await X.openFrom(r.cid, enc, from).catch(() => null);
  if (!d || room !== r || d.to !== r.sid || !S.chats[r.cid]?.members.includes(from)) return;
  let p = r.peers.get(from);
  if (p && (p.sid !== d.from || (d.sdp?.type === 'offer' && p.pc.remoteDescription))) { drop(r, from); p = null; }
  if (!p) { if (r.peers.size >= MOST) return; p = link(r, from, d.from, false); p.early = Date.now(); }
  p.chain = p.chain.then(async () => {
    if (d.sdp) {
      await p.pc.setRemoteDescription(d.sdp);
      if (d.sdp.type === 'offer') {
        for (const t of p.pc.getTransceivers()) { const vid = t.receiver.track.kind === 'video'; t.direction = 'sendrecv'; if (vid) p.vs = t.sender; await t.sender.replaceTrack(vid ? r.cam : r.mic); }
        const a = await p.pc.createAnswer(); await p.pc.setLocalDescription(a); await say(r, p, { sdp: { type: a.type, sdp: a.sdp } });
      }
      for (const x of p.q.splice(0)) await p.pc.addIceCandidate(x).catch(() => {});
    }
    for (const x of d.ice || []) if (p.pc.remoteDescription) await p.pc.addIceCandidate(x).catch(() => {}); else p.q.push(x);
  }).catch((e) => console.error(e));
}
export function leave(failed) {
  const r = room; if (!r) return;
  room = null; clearInterval(r.beat); clearInterval(r.tick); r.off.forEach((f) => f());
  if (r.live) X.setLive(r.cid, null).catch(() => {});
  for (const p of r.peers.values()) { clearTimeout(p.iceT); p.pc.close(); }
  r.mic?.stop(); r.cam?.stop(); r.ac?.close(); r.strip?.remove(); document.body.classList.remove('oncall');
  float(false); if (Capacitor.isNativePlatform()) Native.end().catch(() => {});
  r.el.inert = true; r.el.classList.add('over'); setTimeout(() => r.el.classList.add('bye'), 240); setTimeout(() => r.el.remove(), 520);
  if (r.nav) back();
  setTimeout(() => r.sent.forEach((x) => deleteDoc(x).catch(() => {})), 1500);
  if (failed !== true && S.chats[r.cid]) X.addCallLog({ uid: '', cid: r.cid, name: X.titleOf(S.chats[r.cid]), type: r.started ? 'outgoing' : 'incoming', video: r.video, secs: Math.round((Date.now() - r.t0) / 1000) });
  changed();
}

// ---- screen -------------------------------------------------------------------
function draw(r) {
  const c = S.chats[r.cid];
  r.grid = h('div.ggrid'); r.ctl = h('div.ctl'); r.hearts = h('div.chearts', REACT.map((e) => h('button', { 'aria-label': `React ${e}`, onclick: () => { fly(r, e); r.peers.forEach((p) => p.fx.readyState === 'open' && p.fx.send(JSON.stringify({ e }))); buzz(10); } }, e))); r.clock = h('small', 'Joining…');
  r.el = h('div.screen.call.gcall.live', { role: 'dialog', 'aria-label': `Group call, ${X.titleOf(c)}` },
    h('div.ctop', iconBtn('chevron-down', 'Keep talking and go back to chats', () => back()), h('div.grow.gname', h('b.ellip', X.titleOf(c)), r.clock), speakerBtn(r) || h('span', { style: 'width:42px' })), r.grid, h('div.cfoot', r.hearts, r.ctl));
  $('#layers').append(r.el); controls(r); open(r);
}
function open(r) {
  X.emit('dark', true); r.nav = true; r.el.classList.remove('away'); r.strip?.remove(); r.strip = null; document.body.classList.remove('oncall');
  pushNav(() => {
    r.nav = false; X.emit('dark', false); if (room !== r) return;
    r.el.classList.add('away'); document.body.classList.add('oncall');
    r.strip = h('button.cstrip', { onclick: () => open(r), 'aria-label': 'Return to call' }, icon('users', 17), h('b.ellip', X.titleOf(S.chats[r.cid])), h('span.grow'), h('span', r.text)); document.body.append(r.strip); changed();
  });
  changed();
}
function box(r, uid, name, photo) {
  const video = h('video', { autoplay: true, playsInline: true }), mic = h('span.gmic.hidden', icon('mic-off', 14));
  return { video, mic, el: h('div.gtile', h('div.gface', avatar(uid === S.me ? S.profile.name : name, photo, 84, uid)), video, h('span.gwho', mic, h('span.ellip', name))) };
}
function selfTile(r) { const b = box(r, S.me, 'You', S.profile.avatar); b.video.muted = true; b.el.classList.add('self'); r.self = b; r.grid.append(b.el); showSelf(r); layout(r); }
function showSelf(r) { r.self.el.classList.toggle('cam', !!r.cam); r.self.el.classList.toggle('scr', !!r.sharing); r.self.video.srcObject = r.cam ? new MediaStream([r.cam]) : null; r.self.mic.classList.toggle('hidden', r.mic.enabled); }
// Things only this person sees: silencing someone, and making one tile large.
function hushTile(r, p) { const q = r.hushed.has(p.uid); p.video.muted = q; p.el.classList.toggle('hushed', q); p.el.setAttribute('aria-label', `${X.nameOf(p.uid)}${q ? ', muted for you' : ''}. Options`); }
function enlarge(r, uid) { glideFrom(r.grid, '.gtile', () => { r.big = uid; r.grid.classList.toggle('big', !!uid && r.peers.has(uid)); r.peers.forEach((p) => p.el.classList.toggle('large', p.uid === uid)); }); }
function tileMenu(r, p, at) {
  const q = r.hushed.has(p.uid), large = r.big === p.uid;
  menu(at, [[q ? 'volume-2' : 'volume-x', q ? 'Unmute for me' : 'Mute for me', () => {
    if (room !== r) return;
    if (q) r.hushed.delete(p.uid); else r.hushed.add(p.uid);
    const now = r.peers.get(p.uid); if (now) hushTile(r, now); buzz(8);
    toast(q ? `You can hear ${first(p.uid)} again` : `${first(p.uid)} is muted for you only`);
  }], [large ? 'minimize-2' : 'maximize-2', large ? 'Normal size' : 'Make larger', () => { if (room === r) enlarge(r, large ? null : p.uid); }]]);
}
function tile(r, p) {
  Object.assign(p, box(r, p.uid, X.nameOf(p.uid), S.users[p.uid]?.avatar)); p.el.classList.add('joining');
  p.el.append(h('span.ghush', icon('volume-x', 15), 'Muted for you')); p.el.tabIndex = 0; p.el.setAttribute('role', 'button');
  p.el.onclick = (e) => tileMenu(r, p, { x: e.clientX, y: e.clientY }); p.el.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tileMenu(r, p, p.el); } };
  hushTile(r, p); if (r.big === p.uid) setTimeout(() => room === r && enlarge(r, r.big)); glideFrom(r.grid, '.gtile', () => { r.grid.insertBefore(p.el, r.self?.el || null); layout(r); });
}
function layout(r) { r.grid.dataset.n = Math.min(7, r.grid.querySelectorAll('.gtile:not(.bye)').length); }
function voice(r, p) {
  try {
    r.ac ||= new AudioContext(); const an = r.ac.createAnalyser(), buf = new Uint8Array(an.fftSize = 512); r.ac.createMediaStreamSource(new MediaStream(p.stream.getAudioTracks())).connect(an); let on = 0;
    const step = () => { if (room !== r || r.peers.get(p.uid) !== p) return; an.getByteTimeDomainData(buf); let v = 0; for (const x of buf) v = Math.max(v, Math.abs(x - 128)); if (v > 9) on = Date.now(); p.el.classList.toggle('talking', Date.now() - on < 500); setTimeout(step, 90); };
    step();
  } catch { /* no highlight */ }
}
const tell = (r, p) => { const d = JSON.stringify({ mic: !!r.mic?.enabled, cam: !!r.cam, scr: !!r.sharing }); for (const x of p ? [p] : r.peers.values()) if (x.fx.readyState === 'open') x.fx.send(d); };
function heard(r, p, raw) {
  let d; try { d = JSON.parse(raw); } catch { return; }
  if (REACT.includes(d.e)) fly(r, d.e, p.el);
  if (typeof d.mic === 'boolean') { p.mic.classList.toggle('hidden', d.mic); p.el.classList.toggle('cam', d.cam === true); p.el.classList.toggle('scr', d.scr === true); floating(r); }
}
function fly(r, e, from) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const b = (from || r.self?.el || r.el).getBoundingClientRect();
  for (let i = 0; i < 5; i++) { const el = h('span.fly', { style: `left:${b.left + b.width * (0.25 + Math.random() * 0.5)}px;top:${b.bottom - 50}px` }, e), dx = (Math.random() - 0.5) * 70; r.el.append(el); el.animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: `translate(${dx / 2}px, -50px) scale(1.4)`, opacity: 1, offset: 0.3 }, { transform: `translate(${dx}px, -${b.height * 0.8}px)`, opacity: 0 }], { duration: 1500 + Math.random() * 500, delay: i * 70, easing: 'ease-out', fill: 'both' }).onfinish = () => el.remove(); }
}
const floating = (r) => float(!!r.cam || !!r.sharing || [...r.peers.values()].some((p) => p.el?.matches('.cam, .scr')));
X.on('pip', (on) => { if (on && room && !room.nav) open(room); });
function controls(r) {
  floating(r);
  const mute = !!r.mic && !r.mic.enabled, cam = !!r.cam && !r.sharing;
  drawControls(r.ctl, [{ k: 'mic', label: mute ? 'Unmute' : 'Mute', text: mute ? 'Unmute' : 'Mute', on: mute, fn: toggleMic },
    !r.sharing && { k: 'cam', label: cam ? 'Turn camera off' : 'Turn camera on', text: 'Camera', on: !cam, fn: () => camera(r) },
    cam && matchMedia('(pointer: coarse)').matches && { k: 'flip', label: 'Switch camera', text: 'Flip', fn: () => { if (r.busy) return; r.facing = r.facing === 'environment' ? 'user' : 'environment'; turnOver(r.self.el, () => camera(r, true)); } },
    canShare() && { k: 'share', label: r.sharing ? 'Stop sharing' : 'Share screen', text: r.sharing ? 'Stop' : 'Share', on: r.sharing, fn: () => share(r) },
    { k: 'react', label: 'Send a reaction', text: 'React', fn: () => r.el.classList.toggle('reacting') }, { k: 'end', label: 'Leave call', text: 'Leave', fn: () => leave() }]);
}
function toggleMic() { const r = room; if (!r?.mic) return; r.mic.enabled = !r.mic.enabled; r.self.mic.classList.toggle('hidden', r.mic.enabled); controls(r); tell(r); changed(); }
async function put(r, track) { const old = r.cam; r.cam = track; await Promise.all([...r.peers.values()].map((p) => p.vs?.replaceTrack(track).catch(() => {}))); if (old !== track) old?.stop(); showSelf(r); controls(r); tell(r); }
async function camera(r, flip) {
  if (r.busy || !r.mic) return; r.busy = true;
  try {
    if (r.cam && !r.sharing && !flip) await put(r, null);
    else { if (flip) r.cam?.stop(); const t = (await navigator.mediaDevices.getUserMedia({ video: { facingMode: r.facing || 'user', width: { ideal: 640 } } })).getVideoTracks()[0]; if (room !== r) { t.stop(); return; } if (r.sharing && Capacitor.isNativePlatform()) Native.unshare().catch(() => {}); r.sharing = false; await put(r, t); }
  } catch { toast('Couldn’t use the camera. Check that MaxChat may use it.'); if (flip) await put(r, null); } finally { r.busy = false; }
}
async function share(r) {
  if (r.busy || !r.mic) return; r.busy = true;
  const stop = () => { if (room === r && r.sharing) share(r); };
  try {
    if (r.sharing) { r.sharing = false; if (Capacitor.isNativePlatform()) Native.unshare().catch(() => {}); await put(r, null); if (r.hadCam) { r.busy = false; await camera(r); } }
    else { const t = await screenTrack(stop); if (room !== r) { t.stop(); return; } r.hadCam = !!r.cam; r.sharing = true; t.onended = stop; await put(r, t); }
  } catch (e) { if (!/cancel|denied|NotAllowed/i.test(`${e.name} ${e.message}`)) toast('Couldn’t change screen sharing.'); } finally { r.busy = false; }
}

// ---- someone started a call in one of my groups -----------------------------------
let bar = null, known = null;
function hush(joining) { if (!bar) return; clearTimeout(bar.t); endAlert(joining); const el = bar.el; bar = null; el.classList.add('bye'); setTimeout(() => el.remove(), 260); }
function announce(c, p) {
  if (bar || room || inCall()) return;
  const quiet = quietNow(), end = (missed) => { hush(); if (missed) X.addCallLog({ uid: '', cid: c.id, name: X.titleOf(c), type: 'missed', video: !!p.v, secs: 0 }); };
  bar = { cid: c.id, t: setTimeout(() => end(true), 25000), el: h('div.ringbar', { role: 'alertdialog', 'aria-label': 'Group call' }, h('div.row', avatar(X.titleOf(c), X.photoOf(c), 50, c.id), h('div.grow', h('b.ellip', X.titleOf(c)), h('small', `${first(p.uid)} started a ${p.v ? 'video' : 'voice'} call`))), h('div.row', h('button.btn.ghost', { onclick: () => end() }, 'Not now'), h('button.btn.join', { onclick: () => joinRoom(c.id, !!p.v) }, icon(p.v ? 'video' : 'phone', 18), 'Join'))) };
  document.body.append(bar.el); if (!quiet) startAlert({ name: X.titleOf(c), photo: X.photoOf(c), seed: c.id, video: !!p.v, text: `${first(p.uid)} started a ${p.v ? 'video' : 'voice'} call`, take: () => joinRoom(c.id, !!p.v), drop: () => end() });
}
export function watchRooms() {
  const look = () => {
    if (!S.ready) return;
    // The app closed in the middle of a call last time: take my name off it.
    if (!known && !room) Object.values(S.chats).forEach((c) => { if (c.live?.[S.me]) X.setLive(c.id, null).catch(() => {}); });
    const now = new Map(Object.values(S.chats).map((c) => [c.id, liveIn(c)]).filter(([, l]) => l.length));
    // Also when a group call's alert is what opened MaxChat: that call is already running.
    if (known || expecting()) for (const [id, l] of now) if (!known?.has(id) && !l.some((p) => p.uid === S.me) && !X.isMuted(id)) X.waitFor(() => S.users[l[0].uid], 4000).catch(() => {}).then(() => { if (S.chats[id] && liveIn(S.chats[id]).length) announce(S.chats[id], l[0]); });
    if (bar && !now.has(bar.cid)) hush();
    const same = known && known.size === now.size && [...now].every(([k, l]) => known.get(k)?.length === l.length);
    known = now; if (!same) changed();
  };
  X.on('chats', look); setInterval(look, 15000); look();
}
