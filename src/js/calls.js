// One-to-one voice and video calls over WebRTC, with Firestore for set-up.
import { poke } from './push.js';
import { Capacitor } from '@capacitor/core';
import { doc, collection, query, where, onSnapshot, setDoc, addDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db } from './fb.js';
import * as X from './data.js';
import { S } from './data.js';
import { h, $, icon, iconBtn, fill, toast, avatar, dur, ms, buzz } from './util.js';
import { drawControls, turnOver } from './ctl.js';
import { pushNav, back } from './nav.js';
import { ring, stopRing, notify, chime } from './notify.js';
import { joinRoom, inRoom } from './gcall.js';

export const ICE = { iceServers: [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }] };
// Android only: keeps the call alive in the background and captures the screen.
import { Native } from './native.js';
import { startAlert, endAlert, onHang, face } from './ringing.js';
export { Native };
// On Android a video call floats over other apps when you leave MaxChat.
let floats = false;
export function float(on) { if (on === floats || !Capacitor.isNativePlatform()) return; floats = on; Native.pip({ on }).catch(() => {}); }
addEventListener('maxpip', (e) => {
  document.documentElement.classList.toggle('pip', e.on);
  if (e.on && call && !call.nav) open(call);
  if (e.on) document.activeElement?.blur();
  X.emit('pip', e.on);
});
let call = null;
// What the Calls tab needs to show and control the call that is running.
export const inCall = () => !!call;
export const liveCall = () => call && { uid: call.uid, video: call.video, out: call.out, ringing: !call.out && !call.answering, on: !!call.t0, text: call.status?.textContent || '', muted: call.stream?.getAudioTracks()[0]?.enabled === false, show: showCall, end: endCall, mute: muteCall };
export const showCall = () => { if (call && !call.nav) open(call); };
export const endCall = () => finish(call && !call.out && !call.answering ? 'declined' : 'ended');
export const muteCall = () => { const c = call, a = c?.stream?.getAudioTracks()[0]; if (!a) return; a.enabled = !a.enabled; buzz(8); controls(); tell(c); };
// Video calls start on the speaker, voice calls at the ear. Headphones are left alone.
const native = Capacitor.isNativePlatform();
export async function speak(c, on, first) { if (!native) return; try { c.loud = (await Native.route({ speaker: !!on, first: !!first })).speaker; } catch { /* keep the phone's choice */ } c.drawn?.(); }
export function speakerBtn(c) {
  if (!native) return null;
  const b = iconBtn('volume-2', 'Speaker', () => { buzz(8); speak(c, !c.loud); }, 'spk'); c.drawn = () => { b.classList.toggle('on', !!c.loud); b.setAttribute('aria-pressed', String(!!c.loud)); }; return b;
}
const begun = (c) => { if (!Capacitor.isNativePlatform()) return; onHang(() => finish('ended')); Native.begin({ ...face(X.nameOf(c.uid), S.users[c.uid]?.avatar, c.uid), video: !!c.video, since: c.t0 || 0 }).catch(() => {}); };
const changed = () => X.emit('callstate');

function screen(uid, video, incoming) {
  const c = call, name = X.nameOf(uid), pic = S.users[uid]?.avatar;
  c.status = h('div.cstate', { role: 'status' }, incoming ? `Incoming ${video ? 'video' : 'voice'} call` : 'Calling…');
  c.remote = h('video.remote.hidden', { autoplay: true, playsInline: true }); c.local = h('video.local.hidden', { autoplay: true, playsInline: true, muted: true }); c.audio = h('audio', { autoplay: true });
  c.ctl = h('div.ctl'); c.signal = h('span.csig.hidden', icon('signal', 16), h('span')); c.note = h('div.cnote'); c.halo = h('div.chalo', h('i'), h('i'), h('i'), avatar(name, pic, 148, uid)); c.hearts = h('div.chearts');
  c.el = h('div.screen.call', { role: 'dialog', 'aria-label': `Call with ${name}`, class: incoming ? 'incoming' : 'calling' }, pic && h('div.cback-pic', { style: `background-image:url("${pic}")` }), c.remote, c.local, c.audio,
    h('div.ctop', iconBtn('chevron-down', 'Keep talking and go back to chats', () => back()), h('span.grow'), c.signal, video && speakerBtn(c)),
    h('div.info', c.halo, h('h1', name), c.status, c.note), h('div.cfoot', c.hearts, c.ctl));
  $('#layers').append(c.el);
  dragLocal(c); wake(c);
  c.remote.onclick = () => (c.el.classList.contains('quiet') ? wake(c) : c.el.classList.add('quiet'));
  c.el.addEventListener('pointermove', () => wake(c));
  open(c);
}
// Going back keeps the call running and leaves a strip to return with.
function open(c) {
  X.emit('dark', true); c.nav = true; c.el.classList.remove('away'); c.strip?.remove(); c.strip = null; document.body.classList.remove('oncall');
  pushNav(() => {
    c.nav = false;
    X.emit('dark', false); if (call !== c) { c.shut?.(); return; }
    c.el.classList.add('away'); document.body.classList.add('oncall');
    c.strip = h('button.cstrip', { onclick: () => open(c), 'aria-label': 'Return to call' }, icon(c.video ? 'video' : 'phone', 17), h('b.ellip', X.nameOf(c.uid)), h('span.grow'), h('span', c.status.textContent));
    document.body.append(c.strip); changed();
  });
  changed();
}
const say = (c, t) => { c.status.textContent = t; if (c.strip) c.strip.lastChild.textContent = t; X.emit('calltick', t); };
// In a video call the controls slip away until the screen is touched.
function wake(c) { c.el.classList.remove('quiet'); clearTimeout(c.idle); c.idle = setTimeout(() => { if (c.el.classList.contains('live-video')) c.el.classList.add('quiet'); }, 4500); }
// Drag your own picture; it springs to the nearest corner.
function dragLocal(c) {
  const el = c.local; let from = null, x = 0, y = 0;
  el.addEventListener('pointerdown', (e) => { from = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); el.style.transition = 'none'; });
  el.addEventListener('pointermove', (e) => { if (!from) return; x = e.clientX - from[0]; y = e.clientY - from[1]; el.style.transform = `translate(${x}px, ${y}px) scale(1.05)`; });
  const end = () => {
    if (!from) return; from = null;
    const was = el.getBoundingClientRect(); el.classList.toggle('left', was.left + was.width / 2 < innerWidth / 2); el.classList.toggle('low', was.top + was.height / 2 > innerHeight / 2); el.style.transform = '';
    const now = el.getBoundingClientRect(); el.style.transition = '';
    el.animate([{ transform: `translate(${was.left - now.left}px, ${was.top - now.top}px)` }, { transform: 'none' }], { duration: 460, easing: 'cubic-bezier(.2, 1.3, .4, 1)' }); x = y = 0;
  };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
// A small side channel carries reactions and "muted" between the two phones.
function wire(c, ch) {
  c.fx = ch;
  ch.onopen = () => tell(c);
  ch.onmessage = (e) => {
    let d; try { d = JSON.parse(e.data); } catch { return; }
    if (REACT.includes(d.e)) fly(c, d.e);
    if (typeof d.mic === 'boolean') { c.note.textContent = [!d.mic && `${X.nameOf(c.uid).split(' ')[0]} is muted`, c.video && d.cam === false && 'Camera is off'].filter(Boolean).join(' · '); if (c.video) { c.el.classList.toggle('cam-off', d.cam === false); c.el.classList.toggle('watching', d.scr === true); if (d.scr) c.note.textContent = `${X.nameOf(c.uid).split(' ')[0]} is sharing their screen`; } }
  };
}
export const REACT = ['❤️', '😂', '👍', '🎉', '😮'];
const tell = (c, x) => { if (c.fx?.readyState === 'open') c.fx.send(JSON.stringify(x || { mic: c.stream?.getAudioTracks()[0]?.enabled !== false, cam: c.stream?.getVideoTracks()[0]?.enabled !== false, scr: !!c.sharing })); };
function fly(c, e) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { c.note.textContent = e; return; }
  for (let i = 0; i < 6; i++) {
    const el = h('span.fly', { style: `left:${18 + Math.random() * 64}%;top:78%` }, e); c.el.append(el);
    const dx = (Math.random() - 0.5) * 120;
    el.animate([{ transform: 'scale(.4)', opacity: 0 }, { transform: `translate(${dx * 0.4}px, -90px) scale(1.5)`, opacity: 1, offset: 0.25 }, { transform: `translate(${dx}px, -${innerHeight * 0.55}px) scale(1.1) rotate(${dx / 4}deg)`, opacity: 0 }], { duration: 1800 + Math.random() * 700, delay: i * 80, easing: 'cubic-bezier(.2, .6, .4, 1)', fill: 'both' }).onfinish = () => el.remove();
  }
}
// The rings around the picture follow the other person's voice.
function follow(c, stream) {
  try {
    c.ac = new AudioContext(); const an = c.ac.createAnalyser(), buf = new Uint8Array(an.fftSize = 512); c.ac.createMediaStreamSource(stream).connect(an); let lv = 0;
    const step = () => { if (call !== c) return; an.getByteTimeDomainData(buf); let p = 0; for (const v of buf) p = Math.max(p, Math.abs(v - 128) / 128); lv += (Math.min(1, p * 1.8) - lv) * (p > lv ? 0.4 : 0.12); c.halo.style.setProperty('--lv', lv.toFixed(3)); requestAnimationFrame(step); };
    step();
  } catch { /* the rings simply stay still */ }
}
async function quality(c) {
  const st = await c.pc.getStats().catch(() => null); if (!st || call !== c) return;
  let rtt = 0, lost = 0, got = 0; st.forEach((r) => { if (r.type === 'candidate-pair' && r.nominated) rtt = r.currentRoundTripTime || 0; if (r.type === 'inbound-rtp') { lost += r.packetsLost || 0; got += r.packetsReceived || 0; } });
  const dl = lost - (c.lost || 0), dg = got - (c.got || 0); c.lost = lost; c.got = got;
  const drop = dl > 0 ? dl / (dl + dg) : 0, bad = dg === 0 || drop > 0.08 || rtt > 0.6, ok = drop > 0.03 || rtt > 0.3;
  c.signal.className = `csig ${bad ? 'bad' : ok ? 'mid' : 'fine'}`; c.signal.lastChild.textContent = bad ? 'Weak connection' : ok ? 'Fair' : 'Good';
}
const btn = (ic, label, fn, cls = '', text = label) => h('button', { class: cls, title: label, 'aria-label': label, onclick: fn }, h('i', icon(ic, 25)), h('span', text));
function controls() {
  changed();
  const c = call, a = c.stream?.getAudioTracks()[0], vt = c.stream?.getVideoTracks()[0], mute = a?.enabled === false, dark = vt?.enabled === false;
  drawControls(c.ctl, [{ k: 'mic', label: mute ? 'Unmute' : 'Mute', text: mute ? 'Unmute' : 'Mute', on: mute, fn: muteCall },
    c.video && [!c.sharing && { k: 'cam', label: dark ? 'Turn camera on' : 'Turn camera off', text: 'Camera', on: dark, fn: () => { const v = c.stream?.getVideoTracks()[0]; if (!v) return; v.enabled = !v.enabled; c.local.classList.toggle('dim', !v.enabled); controls(); tell(c); } },
      !c.sharing && matchMedia('(pointer: coarse)').matches && { k: 'flip', label: 'Switch camera', text: 'Flip', fn: flip },
      canShare() && { k: 'share', label: c.sharing ? 'Stop sharing' : 'Share screen', text: c.sharing ? 'Stop' : 'Share', on: c.sharing, fn: share }],
    native && !c.video && { k: 'speaker', label: c.loud ? 'Turn speaker off' : 'Turn speaker on', text: 'Speaker', on: c.loud, fn: () => speak(c, !c.loud) },
    { k: 'react', label: 'Send a reaction', text: 'React', fn: () => c.el.classList.toggle('reacting') },
    { k: 'end', label: 'End call', text: 'End', fn: () => finish('ended') }]);
  if (!c.hearts.firstChild) fill(c.hearts, REACT.map((e) => h('button', { 'aria-label': `React ${e}`, onclick: () => { fly(c, e); tell(c, { e }); buzz(10); wake(c); } }, e)));
}
async function swapVideo(track) {
  const c = call, old = c.stream.getVideoTracks()[0];
  await c.pc.getSenders().find((s) => s.track?.kind === 'video')?.replaceTrack(track);
  c.stream.removeTrack(old); old.stop(); c.stream.addTrack(track); c.local.srcObject = c.stream; controls();
}
async function flip() {
  const c = call; if (!c?.stream || c.swapping) return; c.swapping = true;
  try {
    await turnOver(c.local, async () => { const next = c.facing === 'environment' ? 'user' : 'environment'; c.stream.getVideoTracks()[0].stop(); const t = (await navigator.mediaDevices.getUserMedia({ video: { facingMode: next } })).getVideoTracks()[0]; if (call !== c) { t.stop(); return; } c.facing = next; await swapVideo(t); });
  } catch { toast('Couldn’t switch camera.'); } finally { c.swapping = false; }
}
// Screen sharing. Browsers offer their own picker; Android's web view has none, so our native part hands over frames.
export const canShare = () => Capacitor.isNativePlatform() || !!navigator.mediaDevices.getDisplayMedia;
export async function screenTrack(onstop) {
  if (!Capacitor.isNativePlatform()) return (await navigator.mediaDevices.getDisplayMedia({ video: true })).getVideoTracks()[0];
  await Native.share();
  const first = await nextFrame(), gen = window.MediaStreamTrackGenerator && new MediaStreamTrackGenerator({ kind: 'video' }), out = gen?.writable.getWriter(), cv = gen ? null : h('canvas', { width: first?.width || 720, height: first?.height || 1280 });
  const track = gen || cv.captureStream(10).getVideoTracks()[0];
  let last = first;
  const put = async (bmp) => { if (!bmp) return; if (cv) { cv.width = bmp.width; cv.height = bmp.height; cv.getContext('2d').drawImage(bmp, 0, 0); } else await out.write(new VideoFrame(bmp, { timestamp: Math.round(performance.now() * 1000) })); };
  (async () => {
    await put(first);
    while (track.readyState === 'live') { const f = await nextFrame(); if (f === null) { onstop(); break; } if (f) { last?.close(); last = f; } await put(last); }
    last?.close();
  })().catch(onstop);
  return track;
}
// The native side answers when the picture changes, or after a second if it hasn't. Null means sharing stopped.
async function nextFrame() {
  const r = await Native.frame(); if (r.stopped) return null; if (!r.d) return undefined;
  return createImageBitmap(new Blob([Uint8Array.from(atob(r.d), (c) => c.charCodeAt(0))], { type: 'image/jpeg' }));
}
async function share() {
  const c = call; if (!c?.stream || c.swapping) return;
  c.swapping = true;
  try {
    if (c.sharing) {
      c.sharing = false; if (Capacitor.isNativePlatform()) Native.unshare().catch(() => {});
      const cam = (await navigator.mediaDevices.getUserMedia({ video: { facingMode: c.facing || 'user' } })).getVideoTracks()[0]; cam.enabled = c.camWas !== false; await swapVideo(cam);
    } else {
      const t = await screenTrack(() => { if (call === c && c.sharing) share(); }); if (call !== c) { t.stop(); return; }
      c.camWas = c.stream.getVideoTracks()[0]?.enabled; c.sharing = true; t.onended = () => { if (call === c && c.sharing) share(); }; await swapVideo(t);
    }
  } catch (e) { if (!/cancel|denied|NotAllowed/i.test(`${e.name} ${e.message}`)) toast('Couldn’t change screen sharing.'); }
  finally { c.swapping = false; if (call === c) { c.el.classList.toggle('sharing', !!c.sharing); c.note.textContent = c.sharing ? 'You’re sharing your screen' : ''; controls(); tell(c); } }
}

async function connect(mineCol, theirCol) {
  const c = call;
  c.el.classList.remove('incoming');
  c.pc = new RTCPeerConnection(ICE); c.made = []; c.queue = [];
  c.stream.getTracks().forEach((t) => c.pc.addTrack(t, c.stream));
  if (Capacitor.isNativePlatform()) begun(c);
  if (c.video) { c.local.srcObject = c.stream; c.local.classList.remove('hidden'); }
  if (c.out) wire(c, c.pc.createDataChannel('fx')); else c.pc.ondatachannel = (e) => wire(c, e.channel);
  c.pc.ontrack = ({ streams: [s], track }) => { if (track.kind === 'video') { c.remote.srcObject = s; c.remote.classList.remove('hidden'); c.el.classList.add('live-video'); } else if (!c.video) { c.audio.srcObject = s; follow(c, s); } };
  c.pc.onicecandidate = (e) => { if (e.candidate) addDoc(collection(c.ref, mineCol), e.candidate.toJSON()).then((r) => c.made.push(r)).catch(() => {}); };
  c.pc.onconnectionstatechange = () => {
    if (call !== c) return;
    const st = c.pc.connectionState;
    if (st === 'connected' && !c.t0) { c.t0 = Date.now(); begun(c); chime('picked'); setTimeout(() => { if (call === c) speak(c, c.loud); }, 700); c.el.classList.remove('calling'); c.el.classList.add('live'); float(!!c.video); buzz(20); wake(c); changed(); let n = 0; c.tick = setInterval(() => { say(c, dur((Date.now() - c.t0) / 1000)); if (n++ % 6 === 2) quality(c); }, 500); }
    if (st === 'disconnected') { c.signal.className = 'csig bad'; c.signal.lastChild.textContent = 'Reconnecting…'; }
    if (st === 'failed') { toast('The connection dropped.'); finish('ended'); }
  };
  // Candidates can arrive before the other side's description; hold them until then.
  c.off.push(onSnapshot(collection(c.ref, theirCol), (s) => s.docChanges().forEach((ch) => { if (ch.type === 'added') { const x = ch.doc.data(); if (c.pc.remoteDescription) c.pc.addIceCandidate(x).catch(() => {}); else c.queue.push(x); } }), () => {}));
}
async function setRemote(c, d) { await c.pc.setRemoteDescription(d); c.queue.splice(0).forEach((x) => c.pc.addIceCandidate(x).catch(() => {})); }
const media = (video) => navigator.mediaDevices.getUserMedia({ audio: true, video: video ? { facingMode: 'user', width: { ideal: 1280 } } : false });
const denied = (video) => toast(`MaxChat needs the microphone${video ? ' and camera' : ''}. Allow it in your settings, then try again.`);

export async function startCall(cid, video) {
  try { X.may('call'); } catch (e) { toast(e.message); return; }
  const chat = S.chats[cid];
  if (chat && X.isGroup(chat)) { joinRoom(cid, video); return; }
  if (call) return;
  if (inRoom()) { toast('You’re already on a call.'); return; }
  if (!chat || chat.blockedBy?.length || X.isRequest(chat)) { toast('You can’t call this person right now.'); return; }
  const uid = X.peerOf(chat), c = call = { out: true, uid, cid, video, off: [], ref: doc(collection(db, 'calls')) };
  screen(uid, video, false); if (!video) c.drawn = () => { if (call === c) controls(); }; controls();
  try { c.stream = await media(video); } catch { denied(video); finish('ended', true); return; }
  if (call !== c) { c.stream.getTracks().forEach((t) => t.stop()); return; }
  await speak(c, video, true); if (call !== c) return;
  controls(); ring('out');
  try {
    await connect('offerCandidates', 'answerCandidates');
    const offer = await c.pc.createOffer();
    await setDoc(c.ref, { cid, caller: S.me, callee: uid, callerName: S.profile.name, isVideo: video, status: 'ringing', createdAt: serverTimestamp(), offer: { type: offer.type, sdp: offer.sdp } });
    c.placed = true; poke('call', cid, c.ref.id);
    await c.pc.setLocalDescription(offer);
  } catch (e) { console.error(e); toast('Couldn’t start the call. Check your connection.'); finish('ended', true); return; }
  c.off.push(onSnapshot(c.ref, (s) => {
    const d = s.data();
    if (call !== c || !d) return;
    if (d.answer && !c.pc.remoteDescription && !c.setting) { c.setting = true; stopRing(); clearTimeout(c.wait); say(c, 'Connecting…'); setRemote(c, d.answer); }
    if (['ended', 'declined', 'busy'].includes(d.status)) finish(d.status, true);
  }));
  c.wait = setTimeout(() => { if (call === c && !c.t0) finish('missed'); }, 45000);
}

export function listenCalls() {
  onSnapshot(query(collection(db, 'calls'), where('callee', '==', S.me), where('status', '==', 'ringing')), (snap) => snap.docChanges().forEach(async (ch) => {
    if (ch.type !== 'added') return;
    const d = ch.doc.data({ serverTimestamps: 'estimate' }), ref = ch.doc.ref;
    await X.waitFor(() => S.ready).catch(() => {});
    const chat = S.chats[d.cid];
    if (!chat || X.peerOf(chat) !== d.caller || X.isRequest(chat) || chat.blockedBy?.length) return;
    if (Date.now() - ms(d.createdAt) > 60000) { updateDoc(ref, { status: 'missed' }).catch(() => {}); return; }
    // Just started: the caller's name and picture can be a moment behind the call.
    await X.waitFor(() => S.users[d.caller], 4000).catch(() => {});
    if (call || inRoom()) { updateDoc(ref, { status: 'busy' }).catch(() => {}); return; }
    const c = call = { out: false, uid: d.caller, cid: d.cid, video: !!d.isVideo, off: [], ref, placed: true };
    screen(d.caller, c.video, true);
    const take = () => { fill(c.hearts); answer(c, d); };
    startAlert({ name: X.nameOf(d.caller), photo: S.users[d.caller]?.avatar, seed: d.caller, video: c.video, text: `Incoming ${c.video ? 'video' : 'voice'} call`, take, drop: () => finish('declined') });
    fill(c.hearts, ['Can’t talk now', 'I’ll call you back', 'On my way'].map((t) => h('button.quickno', { onclick: () => { finish('declined'); X.send(d.cid, { t }).catch((e) => toast(e.message)); } }, t)));
    fill(c.ctl, btn('phone-off', 'Decline', () => finish('declined'), 'end'), btn(c.video ? 'video' : 'phone', 'Answer', take, 'yes'));
    c.off.push(onSnapshot(ref, (s) => { if (call === c && (!s.exists() || ['ended', 'missed'].includes(s.data().status))) finish('ended', true); }));
  }), (e) => console.error(e));
}
async function answer(c, d) {
  if (c.answering) return;
  c.answering = true; endAlert(true); say(c, 'Connecting…');
  try { c.stream = await media(c.video); } catch { denied(c.video); finish('declined'); return; }
  if (call !== c) { c.stream.getTracks().forEach((t) => t.stop()); return; }
  if (!c.video) c.drawn = () => { if (call === c) controls(); }; speak(c, c.video, true);
  controls();
  try {
    await connect('answerCandidates', 'offerCandidates');
    await setRemote(c, d.offer);
    const a = await c.pc.createAnswer();
    await c.pc.setLocalDescription(a);
    await updateDoc(c.ref, { answer: { type: a.type, sdp: a.sdp }, status: 'answered' });
    c.answered = true;
  } catch (e) { console.error(e); toast('Couldn’t connect the call.'); finish('ended'); }
}
// `heard` means the other side already knows, so there is no status to send.
function finish(status, heard) {
  const c = call; if (!c) return;
  call = null; float(false); changed(); endAlert();
  // My call wasn't taken: say why, with its own tone, and offer to try again.
  const told = c.out && c.placed && !c.t0 && { declined: 'Call declined', busy: 'On another call', missed: 'No answer' }[status];
  if (told) chime(status === 'missed' ? 'ended' : status); else if (c.t0) chime('ended');
  if (native) Native.end().catch(() => {}); clearTimeout(c.wait); clearInterval(c.tick); c.off.forEach((f) => f());
  c.pc?.close(); c.stream?.getTracks().forEach((t) => t.stop());
  clearTimeout(c.idle); c.ac?.close(); c.strip?.remove(); document.body.classList.remove('oncall');
  say(c, told || (c.t0 ? `Call ended · ${dur((Date.now() - c.t0) / 1000)}` : 'Call ended')); c.el.classList.remove('calling');
  let shut = false;
  const gone = async () => { if (shut) return; shut = true; clearTimeout(c.hold); c.el.inert = true; c.el.classList.add('bye'); setTimeout(() => c.el.remove(), 260); if (c.nav) await back(); };
  if (told && c.nav) {
    c.shut = gone; c.hold = setTimeout(gone, 5000); c.el.classList.remove('quiet', 'reacting'); c.el.classList.add('told'); c.local.classList.add('hidden');
    fill(c.ctl, btn('x', 'Close', gone, 'shut'), btn(c.video ? 'video' : 'phone', 'Call again', async () => { await gone(); startCall(c.cid, c.video); }, 'yes'));
  } else {
    if (told) toast(told);
    c.el.classList.add('over'); c.el.inert = true; setTimeout(gone, c.t0 ? 900 : 150);
    if (c.nav) { c.nav = false; back(); }
  }
  if (!c.out && !c.answering && status !== 'declined' && (document.hidden || S.quiet)) notify(X.nameOf(c.uid), `Missed ${c.video ? 'video' : 'voice'} call`, c.cid);
  if (!c.placed) return;
  if (!heard) updateDoc(c.ref, { status }).catch(() => {});
  const secs = c.t0 ? Math.round((Date.now() - c.t0) / 1000) : 0, kind = c.video ? 'video' : 'voice';
  X.addCallLog({ uid: c.uid, name: X.nameOf(c.uid), type: c.out ? 'outgoing' : c.answered || status === 'declined' ? 'incoming' : 'missed', video: c.video, secs });
  if (c.out) X.send(c.cid, { t: secs ? `${c.video ? 'Video' : 'Voice'} call, ${dur(secs)}` : `Missed ${kind} call`, video: c.video }, { type: 'call', silent: secs > 0 }).catch(() => {});
  // Connection details include network addresses, so clear them away afterwards.
  setTimeout(async () => { await Promise.all((c.made || []).map((r) => deleteDoc(r).catch(() => {}))); if (c.out) setTimeout(() => deleteDoc(c.ref).catch(() => {}), 4000); }, 2500);
}
