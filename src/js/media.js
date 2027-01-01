// Preparing photos, files and voice notes on the device.
import { pref } from './prefs.js';
import { h } from './util.js';

export function pickFiles(accept) {
  return new Promise((done) => {
    const i = h('input', { type: 'file', accept, multiple: true });
    i.onchange = () => done([...i.files]); i.oncancel = () => done([]); i.click();
  });
}
export function pickFile(accept, capture) {
  return new Promise((done) => {
    const i = h('input', { type: 'file', accept: accept || '' });
    if (capture) i.setAttribute('capture', capture);
    i.onchange = () => done(i.files[0] || null);
    i.oncancel = () => done(null);
    i.click();
  });
}
const toBlob = (cv, q) => new Promise((ok) => cv.toBlob(ok, 'image/jpeg', q));
async function draw(src, max, square) {
  const bmp = await createImageBitmap(src);
  const cv = document.createElement('canvas'), cx = cv.getContext('2d');
  if (square) { const s = Math.min(bmp.width, bmp.height); cv.width = cv.height = max; cx.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, max, max); }
  else { const k = Math.min(1, max / Math.max(bmp.width, bmp.height)); cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k)); cx.fillStyle = '#fff'; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(bmp, 0, 0, cv.width, cv.height); }
  return cv;
}
export const photoSize = () => ({ saver: 1080, high: 2560 }[pref('photo', 'standard')] || 1600);
export async function prepImage(file, max = photoSize()) {
  const cv = await draw(file, max), blob = await toBlob(cv, 0.82), th = await draw(cv, 40);
  return { u8: new Uint8Array(await blob.arrayBuffer()), mime: 'image/jpeg', w: cv.width, h: cv.height, thumb: th.toDataURL('image/jpeg', 0.5), canvas: cv, bytes: async () => new Uint8Array(await (await toBlob(cv, 0.82)).arrayBuffer()), dataUrl: () => cv.toDataURL('image/jpeg', 0.72) };
}
// A still from near the start stands in for the video until it plays.
export async function prepVideo(file) {
  const url = URL.createObjectURL(file), el = h('video', { muted: true, playsInline: true, preload: 'auto', src: url });
  const wait = (ev) => new Promise((ok, no) => { el.addEventListener(ev, ok, { once: true }); el.addEventListener('error', no, { once: true }); setTimeout(no, 8000); });
  try {
    await wait('loadeddata'); const seek = wait('seeked'); el.currentTime = Math.min(0.2, (el.duration || 1) / 2); await seek;
    const k = Math.min(1, 640 / Math.max(el.videoWidth, el.videoHeight)), cv = document.createElement('canvas'); cv.width = Math.round(el.videoWidth * k); cv.height = Math.round(el.videoHeight * k); cv.getContext('2d').drawImage(el, 0, 0, cv.width, cv.height);
    const th = await draw(cv, 320);
    return { mime: file.type, w: el.videoWidth, h: el.videoHeight, dur: Number.isFinite(el.duration) ? Math.round(el.duration) : undefined, thumb: th.toDataURL('image/jpeg', 0.6), canvas: cv, bytes: async () => new Uint8Array(await file.arrayBuffer()) };
  } finally { URL.revokeObjectURL(url); }
}
export const prepAvatar = async (file) => (await draw(file, 192, true)).toDataURL('image/jpeg', 0.8);

export async function startRecorder(onLevel) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((t) => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 32000 });
  const chunks = [], levels = [], t0 = Date.now();
  rec.ondataavailable = (e) => chunks.push(e.data);
  const ac = new AudioContext(), an = ac.createAnalyser(), buf = new Uint8Array(an.fftSize = 512);
  ac.createMediaStreamSource(stream).connect(an);
  const iv = setInterval(() => {
    an.getByteTimeDomainData(buf);
    let p = 0; for (const v of buf) p = Math.max(p, Math.abs(v - 128) / 128);
    levels.push(p); onLevel((Date.now() - t0) / 1000, levels);
  }, 100);
  rec.start();
  const stop = () => new Promise((ok) => { clearInterval(iv); rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); ac.close(); ok(); }; rec.stop(); });
  return {
    cancel: stop,
    async finish() {
      const secs = (Date.now() - t0) / 1000;
      await stop();
      const top = Math.max(0.05, ...levels), n = 36;
      const peaks = Array.from({ length: n }, (_, i) => { const s = levels.slice(Math.floor(i * levels.length / n), Math.max(Math.floor(i * levels.length / n) + 1, Math.floor((i + 1) * levels.length / n))); return Math.round(Math.max(0, ...s) / top * 100); });
      return { u8: new Uint8Array(await new Blob(chunks).arrayBuffer()), mime: mime.split(';')[0], dur: secs, peaks };
    },
  };
}
