// 24-hour status: posting, the ring list and the full-screen viewer.
import * as X from './data.js';
import { report } from './report.js';
import { S } from './data.js';
import { h, $, icon, iconBtn, fill, toast, avatar, when, buzz } from './util.js';
import { pushNav, back, sheet, confirmBox, menu } from './nav.js';
import { pickFiles, prepImage } from './media.js';

const COLORS = ['#b4431c', '#1f4aa8', '#1f6b45', '#7a2a5f', '#26323d', '#8a5a00', '#0f6670', '#5046a5'];
const seenKey = 'statusSeen';
const seen = () => new Set(JSON.parse(localStorage.getItem(seenKey) || '[]'));
const markSeen = (id) => { const s = seen(); s.add(id); localStorage.setItem(seenKey, JSON.stringify([...s].slice(-300))); };

export function stories() {
  const by = {}, done = seen();
  Object.values(S.statuses).filter((s) => s.expiresAt > Date.now()).sort((a, b) => a.ts - b.ts).forEach((s) => (by[s.uid] ||= []).push(s));
  const mine = by[S.me]; delete by[S.me];
  const fresh = (list) => list.some((s) => !done.has(s.id));
  const muted = Object.entries(by).filter(([u]) => X.statusMuted(u)); muted.forEach(([u]) => delete by[u]);
  return { mine, done, muted, others: Object.entries(by).sort((a, b) => fresh(b[1]) - fresh(a[1]) || b[1].at(-1).ts - a[1].at(-1).ts) };
}
export const ringed = (uid, list, done, size) => h('span.ring', { class: list.every((s) => done.has(s.id)) ? 'seen' : '' }, avatar(uid === S.me ? S.profile.name : X.nameOf(uid), uid === S.me ? S.profile.avatar : S.users[uid]?.avatar, size, uid));
export function toggleMute(uid) { const on = !X.statusMuted(uid); X.muteStatus(uid, on); toast(on ? `${X.nameOf(uid)}’s status is muted` : `${X.nameOf(uid)}’s status is back`); }
const whoText = () => { const w = X.statusWho(), n = X.statusAudience().length; return w.mode === 'all' ? 'All contacts' : `${n} ${n === 1 ? 'person' : 'people'}`; };
export function whoSheet(done) {
  const w = X.statusWho(), pick = { except: new Set(w.except), only: new Set(w.only) }, people = X.contacts(), opts = h('div.set-group'), box = h('div');
  const draw = () => {
    fill(opts, [['all', 'All contacts', 'Everyone you chat with'], ['except', 'All contacts except…', 'Hide it from some people'], ['only', 'Only share with…', 'Just the people you pick']].map(([k, l, s]) => h('button.set', { role: 'radio', 'aria-checked': String(w.mode === k), onclick: () => { w.mode = k; draw(); } }, h('span.radio', { class: w.mode === k ? 'on' : '' }), h('span.grow', h('b', l), h('small', s)))));
    const set = pick[w.mode];
    fill(box, set && [h('div.sec', w.mode === 'except' ? 'Hide from' : 'Share with'), people.length ? people.map((u) => h('label.item', avatar(X.nameOf(u), S.users[u]?.avatar, 42, u), h('b.grow.ellip', X.nameOf(u)), h('input', { type: 'checkbox', checked: set.has(u), onchange: (e) => (e.target.checked ? set.add(u) : set.delete(u)) }))) : h('p.muted', 'You have no contacts yet.')]);
  };
  draw();
  sheet('Who can see my status', [opts, box, h('p.muted.small', { style: 'margin:14px 0' }, 'This applies to what you post from now on. People you hide it from aren’t told.'), h('button.btn.full', { onclick: async () => {
    if (w.mode === 'only' && !pick.only.size) { toast('Pick at least one person.'); return; }
    X.setSetting('statusWho', { mode: w.mode, except: [...pick.except], only: [...pick.only] }); await back(); setTimeout(() => { X.emit('profile'); done?.(); }, 60);
  } }, 'Save')]);
}
const whoRow = () => { const t = h('b', whoText()); return h('button.whorow', { type: 'button', onclick: () => whoSheet(() => { t.textContent = whoText(); }) }, icon('eye', 18), h('span.grow', 'Who can see this: ', t), icon('chevron-down', 17)); };
export function mutedSheet() {
  const list = X.contacts().filter(X.statusMuted);
  sheet('Muted statuses', list.length ? list.map((u) => { const el = h('div.item', avatar(X.nameOf(u), S.users[u]?.avatar, 44, u), h('b.grow.ellip', X.nameOf(u)), h('button.btn.ghost.sm', { onclick: () => { toggleMute(u); el.remove(); } }, 'Unmute')); return el; }) : h('p.muted', 'Nobody is muted. Open someone’s status and choose Mute from its menu to hide their updates.'));
}
let showMuted = false;
export function statusTab() {
  const { mine, others, done, muted } = stories();
  const safe = (c) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#26323d'), pic = (x) => /^data:image\//.test(x.b.img || '');
  const ago = (t) => { const m = Math.max(1, Math.round((Date.now() - t) / 6e4)); return m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`; };
  const last = mine?.at(-1);
  const me = h('div.mystat',
    h('button.mythumb', { class: last ? '' : 'none', 'aria-label': last ? 'View my status' : 'Add a status', style: last ? (pic(last) ? `background-image:url(${last.b.img})` : `background-color:${safe(last.b.bg)}`) : '', onclick: () => (last ? view(mine) : compose()) }, last ? !pic(last) && h('span', last.b.t) : icon('plus', 24)),
    h('button.grow', { onclick: () => (last ? view(mine) : compose()) }, h('b', 'My status'), h('small', last ? `${mine.length} update${mine.length > 1 ? 's' : ''} · ${ago(last.ts)}` : 'Share a moment for 24 hours')),
    iconBtn('type', last ? 'Add another status' : 'Write a status', compose, 'glassy'), iconBtn('camera', 'Add photos', photo, 'sendb'));
  const privacy = h('button.whochip', { onclick: () => whoSheet() }, icon('eye', 15), `Shared with: ${whoText().toLowerCase()}`, icon('chevron-down', 15));
  const quiet = muted.length > 0 && h('div.mutedbox', h('button.sec', { 'aria-expanded': String(showMuted), onclick: () => { showMuted = !showMuted; X.emit('statuses'); } }, icon('bell-off', 15), `Muted (${muted.length})`, icon('chevron-down', 16)),
    showMuted && muted.map(([u, l]) => h('div.item', h('button.row.grow', { onclick: () => view(l) }, ringed(u, l, done, 42), h('span', h('b', X.nameOf(u)), h('small.muted', { style: 'display:block' }, ago(l.at(-1).ts)))), h('button.btn.ghost.sm', { onclick: () => toggleMute(u) }, 'Unmute'))));
  const card = ([uid, list]) => {
    const s = list.find((x) => !done.has(x.id)) || list.at(-1), p = pic(s);
    return h('button.scard', { class: p ? 'photo' : '', 'aria-label': `Status from ${X.nameOf(uid)}`, style: p ? `background-image:url(${s.b.img})` : `--c:${safe(s.b.bg)}`, onclick: () => view(list, others.map((o) => o[1])), oncontextmenu: (e) => { e.preventDefault(); buzz(10); menu({ x: e.clientX, y: e.clientY }, [['bell-off', 'Mute status', () => toggleMute(uid)]]); } },
      h('span.segs', list.map((x) => h('i', { class: done.has(x.id) ? 'done' : '' }))),
      s.b.t && h('span.say', { class: s.b.t.length > 70 ? 'long' : '' }, s.b.t),
      h('span.whoami', avatar(X.nameOf(uid), S.users[uid]?.avatar, 42, uid), h('span', h('b.ellip', X.nameOf(uid)), h('small', ago(s.ts)))));
  };
  const deck = h('div.sdeck', { class: others.length === 1 ? 'one' : '' }, others.map(card));
  // Cards ease back and tilt as they leave the centre.
  const tilt = () => { const mid = deck.scrollLeft + deck.clientWidth / 2; for (const c of deck.children) c.style.setProperty('--d', Math.max(-1, Math.min(1, (c.offsetLeft + c.offsetWidth / 2 - mid) / (c.offsetWidth || 1))).toFixed(3)); };
  deck.onscroll = () => requestAnimationFrame(tilt); requestAnimationFrame(tilt);
  return [me, privacy, others.length ? [h('div.sec', others.some(([, l]) => l.some((x) => !done.has(x.id))) ? 'New from your people' : 'You’re all caught up'), deck]
    : h('div.empty', h('div.fan', { 'aria-hidden': 'true' }, h('i'), h('i'), h('i', icon('circle-dashed', 34))), h('h2', 'Quiet so far'), h('p', 'When your contacts share a moment, it appears here for 24 hours.'), h('button.btn', { onclick: compose }, 'Share the first one')), quiet];
}
const shared = (n) => toast(n ? `Shared with ${n} contact${n > 1 ? 's' : ''}` : X.contacts().length ? 'Posted, but nobody can see it with your current privacy choice.' : 'Posted. Add contacts so someone can see it.');
async function post(body) { try { shared(await X.postStatus(body)); } catch (e) { toast(e.message); } }
export function compose() {
  let bg = COLORS[0];
  const t = h('textarea.field.stxt', { rows: 5, maxLength: 400, placeholder: 'What’s going on?', 'data-focus': true, 'aria-label': 'Status text', style: `background:${bg};color:#fff` });
  const sw = h('div.swatches', { style: 'margin:14px 0' }, COLORS.map((c, i) => h('button.swatch', { class: i ? '' : 'on', style: `background:${c}`, 'aria-label': `Colour ${i + 1}`, onclick: (e) => { bg = c; t.style.background = c; sw.querySelectorAll('.on').forEach((x) => x.classList.remove('on')); e.currentTarget.classList.add('on'); } })));
  sheet('New status', [t, sw, whoRow(), h('button.btn.full', { onclick: async () => { const v = t.value.trim(); if (!v) { toast('Write something first.'); return; } await back(); post({ t: v, bg }); } }, 'Share for 24 hours')]);
}
// Pick one photo or several; each becomes its own status, in order, with its own caption.
const MAX_PICS = 10;
async function photo() { share(await pickFiles('image/*')); }
export async function share(files) {
  if (!files.length) return;
  if (files.length > MAX_PICS) toast(`Only the first ${MAX_PICS} photos were added.`);
  const load = async (f) => { let img = (await prepImage(f, 1200)).dataUrl(); if (img.length > 620000) img = (await prepImage(f, 800)).dataUrl(); return { img, t: '' }; };
  const read = async (fs) => (await Promise.all(fs.map((f) => load(f).catch(() => null)))).filter(Boolean);
  const pics = await read(files.slice(0, MAX_PICS)); let at = 0;
  if (!pics.length) { toast('That photo couldn’t be opened.'); return; }
  const big = h('img.preview.stprev', { alt: 'Preview' }), strip = h('div.pstrip'), btn = h('button.btn.full'), cap = h('input.field', { placeholder: 'Add a caption', maxLength: 200, 'aria-label': 'Caption', oninput: () => { pics[at].t = cap.value; } });
  const draw = () => {
    big.src = pics[at].img; cap.value = pics[at].t; btn.textContent = pics.length > 1 ? `Share ${pics.length} photos for 24 hours` : 'Share for 24 hours';
    fill(strip, pics.map((p, i) => h('div', { class: i === at ? 'on' : '' }, h('button', { 'aria-label': `Photo ${i + 1}`, 'aria-pressed': String(i === at), style: `background-image:url(${p.img})`, onclick: () => { at = i; draw(); } }), pics.length > 1 && i === at && h('button.px', { 'aria-label': 'Remove photo', onclick: () => { pics.splice(i, 1); at = Math.max(0, i - 1); draw(); } }, icon('x', 13)))),
      pics.length < MAX_PICS && h('button.padd', { 'aria-label': 'Add more photos', onclick: async () => { pics.push(...(await read((await pickFiles('image/*')).slice(0, MAX_PICS - pics.length)))); draw(); } }, icon('plus', 22)));
  };
  btn.onclick = async () => {
    await back(); let n = 0;
    try { for (const [i, p] of pics.entries()) { if (pics.length > 1) toast(`Sharing ${i + 1} of ${pics.length}…`); n = await X.postStatus({ t: p.t.trim(), img: p.img }); } shared(n); } catch (e) { toast(e.message); }
  };
  draw(); sheet('Share photos', [big, strip, cap, whoRow(), btn]);
}
const HEARTS = ['❤️', '😂', '😮', '😍', '👏', '🔥'];
export function view(list, all = [list]) {
  let g = Math.max(0, all.indexOf(list)), i = Math.max(0, list.findIndex((s) => !seen().has(s.id))), timer, left, t0, frame = null;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const stage = h('div.stage'), foot = h('div.sfoot'), glow = h('div.sglow');
  const wrap = h('div.screen.story', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Status' }, glow, h('div.scol', stage, foot)); $('#layers').append(wrap);
  const keys = (e) => { if (/INPUT/.test(e.target.tagName) || wrap.nextElementSibling) return; const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); step(d); } };
  addEventListener('keydown', keys);
  pushNav(() => { clearTimeout(timer); removeEventListener('keydown', keys); wrap.classList.add('bye'); setTimeout(() => wrap.remove(), 240); X.emit('statuses'); });
  const run = (msLeft) => { clearTimeout(timer); left = msLeft; t0 = Date.now(); timer = setTimeout(() => step(1), msLeft); };
  const pause = () => { if (wrap.classList.contains('hold')) return; clearTimeout(timer); left -= Date.now() - t0; wrap.classList.add('hold'); };
  const resume = () => { if (!wrap.classList.contains('hold') || !wrap.isConnected) return; wrap.classList.remove('hold'); run(Math.max(300, left)); };
  function step(d) {
    const n = i + d;
    if (n >= 0 && n < all[g].length) { i = n; show(0); } else person(d);
  }
  function person(d) {
    if (g + d < 0) { i = 0; show(0); return; }
    if (g + d >= all.length) { clearTimeout(timer); back(); return; }
    g += d; i = d > 0 ? Math.max(0, all[g].findIndex((s) => !seen().has(s.id))) : all[g].length - 1; show(d);
  }
  function show(turn) {
    clearTimeout(timer); wrap.classList.remove('hold');
    const s = all[g][i], me = s.uid === S.me, ok = /^data:image\//.test(s.b.img || ''), color = /^#[0-9a-f]{6}$/i.test(s.b.bg) ? s.b.bg : '#26323d', name = me ? 'My status' : X.nameOf(s.uid);
    markSeen(s.id); if (!me) X.viewStatus(s.id);
    const time = ok ? 6000 : Math.min(10000, 4500 + (s.b.t || '').length * 45), old = frame;
    wrap.style.setProperty('--dur', `${time}ms`);
    glow.style.background = ok ? `center/cover url(${s.b.img})` : color;
    frame = h('div.sframe', { class: ok ? 'photo' : 'tex', style: ok ? `background-image:url(${s.b.img})` : `background-color:${color}` },
      ok && h('img', { src: s.b.img, alt: s.b.t || 'Status photo' }),
      s.b.t && h('div.words', { class: ok ? 'cap' : s.b.t.length > 110 ? 'long' : '' }, s.b.t),
      h('div.shead', h('div.bars', all[g].map((_, n) => h('i', { class: n < i ? 'done' : n === i ? 'now' : '' }))),
        h('div.sbar', avatar(me ? S.profile.name : X.nameOf(s.uid), me ? S.profile.avatar : S.users[s.uid]?.avatar, 42, s.uid), h('span.grow', h('b.ellip', name), h('small', when(s.ts))),
          me && iconBtn('trash-2', 'Delete status', async () => { pause(); if (await confirmBox('Delete this status?', 'It disappears for everyone.', 'Delete', true)) { X.deleteStatus(s.id).then(() => toast('Status deleted'), () => toast('Couldn’t delete it. Check your connection.')); const l = all[g] = all[g].filter((x) => x.id !== s.id); if (!l.length) { clearTimeout(timer); back(); } else { i = Math.min(i, l.length - 1); show(0); } } else resume(); }), !me && iconBtn('ellipsis-vertical', 'Status options', (e) => { pause(); menu(e.currentTarget, [['bell-off', X.statusMuted(s.uid) ? 'Unmute status' : 'Mute status', () => { toggleMute(s.uid); back(); }], ['flag', 'Report status', async () => { await back(); report({ kind: 'status', uid: s.uid, cid: X.dmId(s.uid), text: s.b.t, ref: s.id }); }, true]], null, '', () => setTimeout(resume, 120)); }), iconBtn('x', 'Close', () => back()))));
    gestures(frame);
    stage.append(frame);
    if (old && !calm) {
      const opt = { duration: turn ? 460 : 260, easing: 'cubic-bezier(.2, .85, .25, 1)', fill: 'forwards' };
      if (turn) {
        frame.animate([{ transform: `translateX(${turn * 104}%) rotateY(${turn * 26}deg) scale(.9)` }, { transform: 'none' }], opt);
        old.animate([{ transform: 'none', opacity: 1 }, { transform: `translateX(${-turn * 104}%) rotateY(${-turn * 26}deg) scale(.9)`, opacity: 0.5 }], opt).onfinish = () => old.remove();
      } else { frame.animate([{ opacity: 0, transform: 'scale(1.03)' }, { opacity: 1, transform: 'none' }], opt); setTimeout(() => old.remove(), 270); }
    } else old?.remove();
    drawFoot(s, me);
    run(time);
  }
  function drawFoot(s, me) {
    if (me) {
      const text = h('span', 'Viewers'), faces = h('span.faces');
      fill(foot, h('button.seenby', { onclick: () => { pause(); viewers(s, resume); } }, icon('eye', 18), faces, text));
      X.statusViews(s.id).then((v) => { text.textContent = v.length ? `Seen by ${v.length}` : 'No views yet'; fill(faces, v.slice(0, 4).map((x) => avatar(X.nameOf(x.uid), S.users[x.uid]?.avatar, 26, x.uid))); }).catch(() => {});
      return;
    }
    const answer = async (t) => { try { await X.send(X.dmId(s.uid), { t, reply: { by: s.uid, t: `Status: ${s.b.t || 'Photo'}` } }); return true; } catch (x) { toast(x.message); return false; } };
    const reply = h('input.field', { placeholder: `Reply to ${X.nameOf(s.uid)}`, 'aria-label': 'Reply', maxLength: 1000, onfocus: pause, onblur: resume, oninput: () => bar.classList.toggle('has', !!reply.value.trim()), onkeydown: (e) => { if (e.key === 'Enter') go(); } });
    const go = async () => { const t = reply.value.trim(); if (!t) return; if (await answer(t)) { toast('Reply sent'); reply.value = ''; bar.classList.remove('has'); reply.blur(); } };
    const bar = h('div.sreply', reply, iconBtn('send-horizontal', 'Send reply', go, 'sendb'));
    fill(foot, h('div.hearts', HEARTS.map((e) => h('button', { 'aria-label': `React ${e}`, onclick: async (ev) => { burst(e, ev.currentTarget); buzz(12); if (await answer(e)) toast(`Sent ${e}`); } }, e))), bar);
  }
  function burst(e, from) {
    if (calm) return;
    const r = from.getBoundingClientRect();
    for (let n = 0; n < 7; n++) {
      const el = h('span.fly', { style: `left:${r.left + r.width / 2}px;top:${r.top}px` }, e); wrap.append(el);
      const x = (Math.random() - 0.5) * 150, y = -190 - Math.random() * 240;
      el.animate([{ transform: 'translate(-50%, 0) scale(.5)', opacity: 1 }, { transform: `translate(calc(-50% + ${x * 0.6}px), ${y * 0.6}px) scale(1.7) rotate(${x / 6}deg)`, opacity: 1, offset: 0.55 }, { transform: `translate(calc(-50% + ${x}px), ${y}px) scale(1.1) rotate(${x / 3}deg)`, opacity: 0 }], { duration: 1050 + n * 90, easing: 'cubic-bezier(.2, .7, .3, 1)', delay: n * 45, fill: 'both' }).onfinish = () => el.remove();
    }
  }
  // Tap the sides to move, hold to pause, swipe sideways to change person, pull down to close.
  function gestures(el) {
    let x0 = null, y0, at, dx, dy;
    el.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; x0 = e.clientX; y0 = e.clientY; at = Date.now(); dx = dy = 0; el.setPointerCapture(e.pointerId); pause(); });
    el.addEventListener('pointermove', (e) => { if (x0 == null) return; dx = e.clientX - x0; dy = Math.max(0, e.clientY - y0); if (Math.abs(dx) + dy < 10) return; const down = dy > Math.abs(dx); el.style.transform = down ? `translateY(${dy}px) scale(${1 - dy / 1600})` : `translateX(${dx * 0.7}px) rotateY(${dx / 22}deg)`; });
    const end = (e) => {
      if (x0 == null) return; const quick = Date.now() - at < 260, still = Math.abs(dx) + dy < 10; x0 = null; el.style.transition = 'transform .3s cubic-bezier(.2, 1.2, .4, 1)'; el.style.transform = ''; setTimeout(() => { el.style.transition = ''; }, 300);
      if (e.type === 'pointercancel') resume(); else if (dy > 110 && dy > Math.abs(dx)) back(); else if (Math.abs(dx) > 60) { resume(); person(dx < 0 ? 1 : -1); } else { resume(); if (still && quick) { const r = el.getBoundingClientRect(); step(e.clientX - r.left < r.width * 0.32 ? -1 : 1); } }
    };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
  show(0);
}
async function viewers(s, onclose) {
  const v = await X.statusViews(s.id).catch(() => []);
  sheet('Viewers', v.length ? v.map((x) => h('div.item', avatar(X.nameOf(x.uid), S.users[x.uid]?.avatar, 40, x.uid), h('b.grow', X.nameOf(x.uid)), h('span.muted.small', when(x.at)))) : h('p.muted', 'Nobody has seen this yet.'), { onclose });
}
