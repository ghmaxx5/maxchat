// Choices that belong to this device, not the account.
export const pref = (k, d) => { try { return JSON.parse(localStorage.getItem(`pref:${k}`)) ?? d; } catch { return d; } };
export const setPref = (k, v) => localStorage.setItem(`pref:${k}`, JSON.stringify(v));
export const applySize = () => document.documentElement.style.setProperty('--ts', pref('size', 1));
export const quietNow = (d = new Date()) => {
  const q = pref('quiet', { on: false, from: '22:00', to: '07:00' }), t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return !!q.on && (q.from <= q.to ? t >= q.from && t < q.to : t >= q.from || t < q.to);
};
