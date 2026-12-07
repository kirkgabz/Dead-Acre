// Serialize and restore game state (pure, no browser APIs).
import { VERSION } from './data.js';

const TRANSIENT = new Set(['fx', 'sfx', 'acc']);
export function serialize(st) {
  return JSON.stringify(st, (k, v) => (TRANSIENT.has(k) ? undefined : v));
}
export function deserialize(json) {
  const st = typeof json === 'string' ? JSON.parse(json) : json;
  if (!st || typeof st !== 'object' || !st.base || !st.arenas) throw new Error('Not a Dead Acre save');
  if ((st.v || 0) > VERSION) throw new Error('This save is from a newer version of the game');
  st.fx = []; st.sfx = []; st.acc = 0;
  st.v = VERSION;
  // soldiers walking on paths keep them; force a flow-field rebuild
  st.base.ver = (st.base.ver || 0) + 1;
  st.base.flowDirty = true;
  st.paused = false;
  return st;
}
// short tamper-evident checksum for leaderboard entries (not cheat-proof)
export function checksum(o) {
  const s = `${o.name}|${o.days}|${o.kills}|${o.score}|${o.seed}|${o.mode}|${o.date}`;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return (h >>> 0).toString(36);
}
