// The welcome tour: five swipeable cards with small live previews built from real app parts.
import { h, $, icon } from './util.js';
import { pushNav, back } from './nav.js';

const say = (text, out, cls = '') => h('div.m', { class: `${out ? 'out' : ''} ${cls}` }, h('div.bub', h('div.txt', text)));
const STEPS = (code) => [
  ['Chat without a phone number', 'Share your MID, short for Max ID, and start talking. New people land in requests first, so you choose who gets in.',
    () => [h('div.t-id', h('span.muted.small', 'Your MID'), h('span.code', code)), say('Found you! No number needed', false, 't1'), say('That was easy 🎉', true, 't2')]],
  ['Swipe, hold, double-tap', 'Swipe a message right to reply. Hold it for more options, and double-tap to send a heart.',
    () => [say('Dinner on Friday?', false, 't-swipe'), h('span.t-hint', icon('reply', 20)), h('div.m.out.t2', h('div.bub', h('div.q', h('b', 'Sara'), h('span', 'Dinner on Friday?')), h('div.txt', 'I’m in!'), h('div.rxs', h('button', { tabIndex: -1 }, '❤️'))))]],
  ['Send it to the future', 'A time capsule stays sealed until the date you pick. Nobody can open it early, not even you.',
    () => h('div.m.cap', h('div.bub.capsule', h('span.seal.t-seal', icon('hourglass', 28)), h('b', 'Open on your birthday'), h('span.cd', '12d 4h'), h('small.muted', 'Sealed until then')))],
  ['Get things done together', 'Every chat has a shared task list. Turn any message into a task and see who finished it.',
    () => h('div.t-card', h('div.task.done.t1', h('span.ic', { style: 'color:var(--good)' }, icon('circle-check')), h('b.grow', 'Book the hotel')), h('div.task.t2', icon('circle-dashed'), h('b.grow', 'Pack the charger')), h('div.task.t3', icon('circle-dashed'), h('b.grow', 'Call the airport taxi')))],
  ['Catch up in seconds', 'Away for a while? See the questions, mentions and dates that need you. It all happens on your device, so your encrypted chats stay private.',
    () => h('div.catch', h('h3', icon('sparkles', 18), 'Catch up'), h('p.muted.small', '24 messages from 4 people'), [['bell', 'Can you bring the speaker?', 'Mentions you'], ['message-circle', 'What time do we leave?', 'Question'], ['clock', 'Bus is at 9:30 tomorrow', 'Has a date or time']].map(([i, a, b], n) => h('div.hit', { class: `t${n + 1}` }, icon(i, 18), h('span', a, h('br'), h('small.muted', b)))))],
];

export function openTour(code = 'ABC123') {
  const steps = STEPS(code);
  let at = 0;
  const cards = steps.map(([title, text, art]) => h('section.t-step', { 'aria-label': title }, h('div.t-art', { 'aria-hidden': 'true', inert: true }, h('div.t-in', art())), h('h2', title), h('p.muted', text)));
  const rail = h('div.t-rail', { tabIndex: 0, 'aria-label': 'Tour' }, cards), dots = h('div.t-dots', { 'aria-hidden': 'true' }, steps.map(() => h('i')));
  const next = h('button.btn.full'), skip = h('button.linkb', { onclick: () => back() }, 'Skip');
  const go = (n) => rail.scrollTo({ left: n * rail.clientWidth, behavior: 'smooth' });
  const show = (n) => {
    at = n;
    cards.forEach((c, i) => c.classList.toggle('live', i === n));
    [...dots.children].forEach((d, i) => d.classList.toggle('on', i === n));
    next.textContent = n === steps.length - 1 ? 'Start chatting' : 'Next';
    skip.style.visibility = n === steps.length - 1 ? 'hidden' : '';
  };
  next.onclick = () => (at === steps.length - 1 ? back() : go(at + 1));
  rail.onscroll = () => { const n = Math.round(rail.scrollLeft / rail.clientWidth); if (n !== at) show(n); };
  rail.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); go(Math.max(0, Math.min(steps.length - 1, at + d))); } };
  const wrap = h('div.tour', { role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Welcome tour' }, h('div.t-box', h('div.t-top', dots, skip), rail, h('div.t-foot', next)));
  $('#layers').append(wrap);
  pushNav(() => { localStorage.setItem('tour', '1'); wrap.classList.add('bye'); setTimeout(() => wrap.remove(), 220); });
  show(0); next.focus({ preventScroll: true });
}
