import { h } from './util.js';

const SETS = {
  Smileys: '😀 😃 😄 😁 😆 😅 😂 🤣 🥲 😊 😇 🙂 🙃 😉 😌 😍 🥰 😘 😋 😛 😜 🤪 🤨 🧐 🤓 😎 🤩 🥳 😏 😒 😞 😔 😟 😕 😣 😫 😩 🥺 😢 😭 😤 😠 😡 🤯 😳 🥵 🥶 😱 😨 😰 🤗 🤔 🤭 🤫 😶 😐 😬 🙄 😯 😴 🤤 😵 🤐 🤢 🤮 🤧 😷 🤒 🤠 😈 👻 💀 🤖 💩',
  People: '👍 👎 👌 ✌️ 🤞 🤟 🤘 🤙 👈 👉 👆 👇 👋 🤚 ✋ 👏 🙌 🤝 🙏 💪 ✍️ 💅 👀 🧠 👶 🧑 👩 👨 🧓 👮 👷 💃 🕺 🚶 🏃 👯 👪',
  Hearts: '❤️ 🧡 💛 💚 💙 💜 🖤 🤍 🤎 💔 ❣️ 💕 💞 💓 💗 💖 💘 💝 💯 ✨ 🔥 ⭐ 🌟 💫 💥 💢 💤 🎉 🎊 🎈 🎁 🏆 🥇',
  Nature: '🐶 🐱 🐭 🐹 🐰 🦊 🐻 🐼 🐨 🐯 🦁 🐮 🐷 🐸 🐵 🐔 🐧 🐦 🦄 🐝 🦋 🐢 🐍 🐙 🐬 🐳 🌵 🌲 🌴 🌱 🍀 🌸 🌹 🌻 🌙 ☀️ ⛅ 🌧️ ⛈️ ❄️ 🌈 🌊',
  Food: '🍎 🍌 🍉 🍇 🍓 🍒 🍑 🥭 🍍 🥥 🥑 🍅 🥕 🌽 🌶️ 🥐 🍞 🧀 🍳 🥞 🍔 🍟 🍕 🌮 🌯 🥙 🍝 🍜 🍣 🍱 🍛 🍦 🍩 🍪 🎂 🍫 🍿 ☕ 🍵 🥤 🧃',
  Things: '⚽ 🏀 🏈 ⚾ 🎾 🏐 🏓 🏸 🥊 🎮 🎲 🎯 🎸 🎹 🎧 🎤 🎬 📷 📱 💻 ⌚ 💡 📚 ✏️ 📌 📎 🔑 🔒 💰 💳 🛒 🚗 🚕 🚌 🚲 ✈️ 🚀 🏠 🏖️ 🏔️ ⏰ ⏳ ✅ ❌ ❓ ❗ 🎵 🚫',
};
export const emojiPanel = (pick) => h('div.emoji', Object.entries(SETS).map(([name, s]) => [
  h('div.sec', { style: 'padding:8px 4px 2px' }, name),
  h('div.g', s.split(' ').map((e) => h('button', { type: 'button', 'aria-label': e, onclick: () => pick(e) }, e)))]));
