// Shared tasks: one to-do list inside each chat.
import * as X from './data.js';
import { S } from './data.js';
import { h, icon, iconBtn, fill, toast, dayLabel } from './util.js';
import { back, sheet, confirmBox, picker } from './nav.js';

export function openTogether(cid) {
  if (!X.canEncrypt(S.chats[cid])) { toast(`${X.titleOf(S.chats[cid])} needs the new MaxChat for this.`); return; }
  const box = h('div', h('div.spin'));
  const off = X.watchTogether(cid, (x) => fill(box, tasks(cid, x.filter((t) => t.kind === 'task'))));
  sheet('Shared tasks', box, { wide: true, onclose: off });
}
const people = (cid) => S.chats[cid].members;
const opt = (cid) => people(cid).map((u) => [u, X.nameOf(u)]);
const remove = async (cid, x) => { if (await confirmBox('Delete this?', 'It disappears for everyone in the chat.', 'Delete', true)) X.removeTogether(cid, x.id); };

function tasks(cid, list) {
  const sorted = [...list].sort((a, b) => a.done - b.done || (a.b.due || 9e15) - (b.b.due || 9e15)), today = new Date().setHours(0, 0, 0, 0);
  return [h('button.btn.full', { onclick: () => quickTask(cid, '') }, icon('plus', 18), 'Add task'),
    !list.length && h('div.empty', { style: 'padding:28px 10px' }, h('h2', 'Plan it together'), h('p', 'Add a task and everyone in this chat sees it. You can also turn any message into a task.')),
    sorted.map((x) => h('div.task', { class: x.done ? 'done' : '' }, h('input', { type: 'checkbox', checked: x.done, 'aria-label': `Done: ${x.b.t}`, onchange: (e) => X.toggleTask(cid, x.id, e.target.checked) }),
      h('div.grow', h('b', x.b.t), h('small', { class: !x.done && x.b.due && x.b.due < today ? 'late' : '' }, [x.done ? `Done by ${X.nameOf(x.doneBy)}` : x.b.who && `For ${X.nameOf(x.b.who)}`, !x.done && x.b.due && `Due ${dayLabel(x.b.due)}`].filter(Boolean).join(' · ') || `Added by ${X.nameOf(x.by)}`)),
      x.by === S.me && iconBtn('trash-2', 'Delete task', () => remove(cid, x))))];
}
export function quickTask(cid, text) {
  const t = h('input.field', { value: text.slice(0, 200), maxLength: 200, placeholder: 'What needs doing?', 'data-focus': true }), who = picker([['', 'Anyone'], ...opt(cid)], ''), due = h('input.field', { type: 'date' });
  sheet('New task', [h('label.f', h('span', 'Task'), t), h('label.f', h('span', 'For'), who), h('label.f', h('span', 'Due (optional)'), due), h('div.row-end', h('button.btn', { onclick: async () => {
    const v = t.value.trim();
    if (!v) { toast('Write what needs doing.'); return; }
    const d = due.value ? +new Date(`${due.value}T12:00`) : null;
    try { await X.addTogether(cid, 'task', { t: v, who: who.value || null, due: d }); await back(); X.note(cid, `${S.profile.name} added a task: ${v}`); toast('Task added'); } catch (e) { toast(e.message); }
  } }, 'Add task'))]);
}
