// Shared handle on the open conversation, plus the picture shown for any chat.
import * as X from './data.js';
import { h, icon, avatar } from './util.js';

export const cur = { v: null };
export const peerPhoto = (c, size) => {
  const plain = (bg, fg, name) => h('span.avatar', { style: `width:${size}px;height:${size}px;background:${bg};color:${fg}` }, icon(name, Math.round(size * 0.45)));
  if (X.isSelf(c)) return plain('var(--accent)', 'var(--accent-ink)', 'notebook-pen');
  if (X.isGroup(c) && !X.photoOf(c)) return plain('#5A6B7B', '#fff', 'users');
  return avatar(X.titleOf(c), X.photoOf(c), size, X.peerOf(c) || c.id);
};

// A message in one line, with our own icon in place of the emoji that notifications use.
const KIND = { image: 'image', video: 'video', voice: 'mic', file: 'file-text', poll: 'chart-bar', location: 'map-pin', capsule: 'hourglass', call: 'phone' };
export function previewLine(type, text = '') {
  if (!KIND[type]) return text;
  const words = text.replace(/^\S+\s/, ''), missed = type === 'call' && /^Missed/.test(words);
  return h('span.pv', { class: `pv-${missed ? 'missed' : type}` }, h('span.pvi', icon(missed ? 'phone-missed' : KIND[type], 13)), h('span.ellip', words));
}
