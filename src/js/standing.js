// Account status: how this account stands with MaxTech, what is on or off, and every decision so far.
import * as X from './data.js';
import { S } from './data.js';
import { avatar, copyText, fill, h, icon, when } from './util.js';
import { sheet } from './nav.js';
import { LIMITS, active, appealBox, untilText, words } from './sanction.js';
import { legal } from './welcome.js';

const ms = (t) => t?.toMillis?.() ?? 0, FRESH = 90 * 864e5;
const STEPS = [['All good', '#2f9e5b', 'check'], ['Warned', '#c48a0c', 'shield-alert'], ['Limited', '#dd7415', 'shield-alert'], ['Very limited', '#d64a26', 'shield-alert'], ['Banned', '#bb2020', 'ban']];
const DID = { warn: ['Warning', 'shield-alert', 1], limit: ['Features turned off', 'hand', 2], ban: ['Account banned', 'ban', 4], lift: ['Account active again', 'circle-check', 0], kept: ['Appeal turned down', 'gavel', 3] };

// Everything so far, newest first. Decisions made before the history existed still count.
function history() {
  const log = S.banLog || [], b = S.ban; if (!b || log.some((x) => ms(x.at) === ms(b.at))) return log;
  return [{ ...b, level: b.lift ? 'lift' : b.level }, ...log].sort((a, c) => ms(c.at) - ms(a.at));
}
const warnings = () => history().filter((x) => x.level === 'warn' && Date.now() - ms(x.at) < FRESH).length;
export function standing() {
  const b = S.ban, w = warnings(), off = active(b) ? b.limits?.length || 0 : 0, step = !active(b) ? (w ? 1 : 0) : b.level === 'ban' ? 4 : off > 2 ? 3 : 2;
  return { step, label: STEPS[step][0], color: STEPS[step][1], sub: step === 0 ? 'All good' : step === 1 ? `${w} ${w === 1 ? 'warning' : 'warnings'}` : `${STEPS[step][0]}. ${untilText(b)}` };
}

const link = (t, which) => h('button.linkb', { onclick: () => legal(which) }, t);
const MAIL = 'support@example.com';
function support() {
  const id = S.profile.autoUserId;
  sheet('Get support', [h('p', 'Write to MaxTech about your account or a problem with the app.'), h('div.mnow.smail', h('b', MAIL), h('button.btn.ghost.sm', { onclick: () => copyText(MAIL, 'Address copied') }, icon('copy', 16), 'Copy')),
    h('button.btn.full', { onclick: () => { location.href = `mailto:${MAIL}?subject=${encodeURIComponent(`MaxChat support, MID ${id}`)}`; } }, icon('mail', 18), 'Write an email'), h('p.muted.small.center', { style: 'margin-top:12px' }, `Your MID, ${id}, goes in the subject so we can find your account.`)]);
}
function scale(step) {
  return h('div.sscale', { role: 'img', 'aria-label': `Status: ${STEPS[step][0]}, step ${step + 1} of ${STEPS.length}`, style: `--at:${step}` }, h('i.sline', h('i')),
    STEPS.map(([t, , ic], i) => h('span', { class: i === step ? 'now' : i < step ? 'past' : '', style: `--n:${i}` }, h('i.sdot', i === step && icon(ic, 17)), h('small', t))));
}
function draw() {
  const b = S.ban, on = active(b), { step, color } = standing(), log = history(), p = S.profile;
  const say = ['all good', 'on a warning', 'limited', 'very limited', 'banned'][step];
  return h('div.standing', { style: `--st:${color}` },
    h('div.shero', h('span.sring', avatar(p.name, p.avatar, 104, S.me), h('i.sbadge', icon(STEPS[step][2], 18))), h('h2', 'Your account is ', h('em', say)),
      h('p.muted', step === 0 ? ['Thanks for keeping to the ', link('Terms.', 'terms'), ' If MaxTech ever warns you or turns something off, you’ll see it here.'] : step === 1 ? ['Nothing is turned off. Another problem could limit your account, so please keep to the ', link('Terms.', 'terms'), ' A warning counts for 90 days.'] : [`${untilText(b)}. ${b.limits?.length > 3 ? 'You can still read your chats.' : 'Everything else keeps working.'} `, link('Read the Terms', 'terms')])),
    scale(step),
    on && h('div.snow', words(b), appealBox(b)),
    h('div.sec', 'What you can do'),
    h('div.set-group', Object.entries(LIMITS).map(([k, [t]]) => { const off = on && (b.level === 'ban' || b.limits?.includes(k)); return h('div.set.sfeat', { class: off ? 'off' : '' }, icon({ msg: 'message-circle', new: 'user-plus', call: 'phone', status: 'circle-dashed' }[k]), h('span.grow', h('b', t), h('small', off ? untilText(b) : 'Working')), h('i.smark', icon(off ? 'x' : 'check', 15))); })),
    h('div.sec', 'History'),
    log.length ? h('ol.slog', log.map((x) => { const [t, ic, n] = DID[x.level] || DID.warn; return h('li', { style: `--st:${STEPS[n][1]}` }, h('i.smark', icon(ic, 16)), h('div.grow', h('b', t), h('small', [when(ms(x.at)), x.level === 'limit' && (x.limits || []).map((k) => LIMITS[k]?.[0]).join(', '), (x.level === 'limit' || x.level === 'ban') && untilText(x)].filter(Boolean).join(' · ')), x.msg && h('p', x.msg))); }))
      : h('p.sempty', icon('shield-check', 20), 'No warnings or limits so far.'),
    h('button.btn.ghost.sm.shelp', { onclick: support }, icon('life-buoy', 17), 'Get support'));
}
export function openStanding() {
  const box = h('div'); let was = '';
  const paint = () => { const k = JSON.stringify([S.ban?.level, ms(S.ban?.at), S.ban?.appeal, S.ban?.answer, S.banLog?.length, standing().step]); if (k === was) return; was = k; fill(box, draw()); };
  paint(); const off = X.on('ban', paint);
  sheet('Account status', box, { cls: 'page', onclose: off });
}
