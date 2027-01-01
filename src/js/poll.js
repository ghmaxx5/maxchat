// Polls. A card stays the same element between votes, so bars, numbers and faces move from where they were.
import * as X from './data.js';
import { S } from './data.js';
import { h, icon, fill, avatar, toast, buzz } from './util.js';
import { back, sheet } from './nav.js';
import { row, group, flip } from './ui.js';

const face = (u, size) => (u === S.me ? avatar(S.profile?.name, S.profile?.avatar, size, u) : avatar(X.nameOf(u), S.users[u]?.avatar, size, u));
const cards = new Map(), calm = matchMedia('(prefers-reduced-motion: reduce)');
export function pollCard(cid, c, m, out) {
  let p = cards.get(m.id);
  if (!p) { cards.set(m.id, p = make(cid, m)); if (cards.size > 80) cards.delete(cards.keys().next().value); }
  p.next = { c, m, out };
  // The card has just moved into a fresh bubble: let the old state settle there, then glide to the new one.
  requestAnimationFrame(() => { void p.el.offsetWidth; p.paint(); });
  return p.el;
}

function make(cid, m0) {
  const q = m0.b.poll, p = { next: null };
  const kind = h('small.muted'), total = h('span.grow'), who = h('button.linkb', { type: 'button', onclick: () => voters(p.next.m, p.next.c) }, 'View votes');
  const shut = h('button.linkb', { type: 'button', onclick: () => X.updateMessage(cid, m0.id, { closed: true }) }, 'Close poll');
  const opts = q.opts.map((text, i) => {
    const mark = h('span.pmark', { class: q.multi ? 'sq' : '' }); mark.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 12.6l3.4 3.4L17.2 8.800"/></svg>';
    const faces = h('span.pfaces'), num = h('span.pnum', '0%'), bar = h('i'), cup = h('span.pcup', icon('trophy', 15));
    const el = h('button.popt', { type: 'button', onclick: (e) => {
      const r = el.getBoundingClientRect(), my = p.next.m.votes[S.me] || [], on = my.includes(i);
      el.style.setProperty('--x', `${e.clientX ? e.clientX - r.left : 24}px`); el.style.setProperty('--y', `${e.clientY ? e.clientY - r.top : r.height / 2}px`);
      buzz(10);
      X.vote(cid, m0.id, on ? my.filter((x) => x !== i) : q.multi ? [...my, i] : [i]);
    } }, h('span.psweep'), h('span.pline', mark, h('span.grow.ptext', text), cup, faces, num), h('span.pbar', bar));
    return { el, faces, num, bar, shown: 0, on: new Map() };
  });
  p.el = h('div.poll', h('div.phead', h('span.pico', icon('chart-bar', 19)), h('span.grow', h('h3', q.q), kind)), h('div.popts', opts.map((o) => o.el)), h('div.pfoot', total, who, shut));
  p.paint = () => {
    const { c, m, out } = p.next, all = Object.entries(m.votes), my = m.votes[S.me] || [], people = all.length;
    const by = q.opts.map((_, i) => all.filter(([, x]) => x.includes?.(i)).map(([u]) => u)), top = Math.max(1, ...by.map((x) => x.length));
    kind.textContent = m.closed ? 'Final result' : q.multi ? 'Choose one or more' : 'Choose one';
    total.textContent = people ? `${people} of ${c.members.length} voted` : 'No votes yet';
    who.hidden = !people; shut.hidden = !out || !!m.closed; p.el.classList.toggle('closed', !!m.closed);
    opts.forEach((o, i) => {
      const us = by[i], pc = people ? Math.round(us.length / people * 100) : 0, on = my.includes(i);
      o.el.disabled = !!m.closed; o.el.classList.toggle('on', on); o.el.classList.toggle('lead', us.length === top);
      o.el.setAttribute('aria-pressed', String(on)); o.el.setAttribute('aria-label', `${q.opts[i]}, ${us.length} ${us.length === 1 ? 'vote' : 'votes'}`);
      o.bar.style.clipPath = `inset(0 ${100 - pc}% 0 0 round 9px)`;
      roll(o, pc); seat(o, us);
    });
  };
  return p;
}
// Numbers count to their new value alongside the bar.
function roll(o, to) {
  cancelAnimationFrame(o.raf);
  const from = o.shown, t0 = performance.now(), len = calm.matches || from === to ? 1 : 520;
  const step = (t) => { const k = Math.min(1, Math.max(0, (t - t0) / len)), e = 1 - (1 - k) ** 3; o.shown = Math.round(from + (to - from) * e); o.num.textContent = `${o.shown}%`; if (k < 1) o.raf = requestAnimationFrame(step); };
  step(t0 + (len === 1 ? 1 : 0)); if (len > 1) o.raf = requestAnimationFrame(step);
}
// Up to three voters' photos; newcomers pop in and leavers shrink away.
function seat(o, us) {
  const want = us.slice(-3);
  for (const [u, el] of o.on) if (!want.includes(u)) { o.on.delete(u); const a = el.animate([{ opacity: 1 }, { transform: 'scale(.2)', opacity: 0, marginLeft: '-20px' }], { duration: calm.matches ? 1 : 200, easing: 'ease-in' }); a.onfinish = () => el.remove(); a.oncancel = () => el.remove(); }
  for (const u of want) if (!o.on.has(u)) {
    const el = face(u, 20); o.on.set(u, el); o.faces.append(el);
    if (!calm.matches) el.animate([{ transform: 'translateY(9px) scale(.1)', opacity: 0 }, { transform: 'translateY(-3px) scale(1.18)', opacity: 1, offset: 0.6 }, { transform: 'none' }], { duration: 440, easing: 'cubic-bezier(.3, .8, .4, 1)' });
  }
}
function voters(m, c) {
  sheet('Votes', m.b.poll.opts.map((text, i) => {
    const us = Object.entries(m.votes).filter(([, x]) => x.includes?.(i)).map(([u]) => u);
    return group(`${text} · ${us.length}`, us.length ? us.map((u) => h('div.set', face(u, 36), h('b.grow', u === S.me ? 'You' : X.nameOf(u)))) : h('div.set', h('span.muted', 'No votes')));
  }), { cls: 'page' });
}

export function pollSheet(cid) {
  const q = h('input.field.pq', { placeholder: 'Ask a question', 'aria-label': 'Question', 'data-focus': true, maxLength: 200 }), opts = h('div.pnew');
  let multi = false;
  const tidy = () => [...opts.children].forEach((el, i) => { el.querySelector('.pn').textContent = i + 1; const f = el.querySelector('input'); f.placeholder = `Option ${i + 1}`; f.setAttribute('aria-label', `Option ${i + 1}`); el.querySelector('.icon-btn').hidden = opts.children.length <= 2; });
  const add = () => {
    if (opts.children.length >= 10) return;
    const f = h('input', { maxLength: 100, oninput: () => { if (el === opts.lastChild && f.value) add(); }, onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); (el.nextSibling || el).querySelector('input').focus(); } } });
    const x = h('button.icon-btn', { type: 'button', 'aria-label': 'Remove option', onclick: () => {
      const a = el.animate([{ height: `${el.offsetHeight}px`, opacity: 1 }, { height: 0, opacity: 0, marginBottom: 0, transform: 'scale(.9)' }], { duration: calm.matches ? 1 : 220, easing: 'ease' });
      a.onfinish = () => { el.remove(); tidy(); };
    } }, icon('x', 18));
    const el = h('div.prow', h('span.pn'), f, x); opts.append(el); tidy();
  };
  add(); add(); add();
  sheet('New poll', [q, h('div.sec', 'Options'), opts,
    group('', flip('list-checks', 'Allow more than one answer', 'People can pick several options', null, false, (v) => { multi = v; })),
    h('button.btn.wide', { onclick: async () => {
      const o = [...new Set([...opts.querySelectorAll('input')].map((x) => x.value.trim()).filter(Boolean))], t = q.value.trim();
      if (!t || o.length < 2) { toast('Add a question and at least two options.'); return; }
      await back();
      X.send(cid, { poll: { q: t, opts: o, multi } }, { type: 'poll' }).catch((e) => toast(e.message));
    } }, icon('send-horizontal', 18), 'Send poll')]);
}
