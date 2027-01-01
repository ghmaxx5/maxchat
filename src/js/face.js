// A person or group as Android draws them in alerts: their picture, or a letter on their colour.
import { tint } from './util.js';
export const face = (name, photo, seed) => ({ name, photo: /^data:image\//.test(photo || '') ? photo : undefined, letter: [...(name || '?').trim()][0]?.toUpperCase() || '?', color: tint(seed) });
