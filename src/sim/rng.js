// Seeded random numbers. All simulation randomness goes through the state's
// generator so a save, a daily challenge or a test replays exactly.

export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}

// mulberry32 step on st.rs (kept in the state so it is saved with it)
export function rand(st) {
  let t = (st.rs = (st.rs + 0x6D2B79F5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export const randi = (st, a, b) => a + Math.floor(rand(st) * (b - a + 1));
export const randf = (st, a, b) => a + rand(st) * (b - a);
export const chance = (st, p) => rand(st) < p;
export const pick = (st, arr) => arr[Math.floor(rand(st) * arr.length)];
export function weighted(st, entries) { // [[value, weight], ...]
  let tot = 0; for (const e of entries) tot += Math.max(0, e[1]);
  if (tot <= 0) return entries[0][0];
  let r = rand(st) * tot;
  for (const e of entries) { r -= Math.max(0, e[1]); if (r < 0) return e[0]; }
  return entries[entries.length - 1][0];
}
export function shuffle(st, arr) {
  for (let i = arr.length - 1; i > 0; i--) { const j = Math.floor(rand(st) * (i + 1)); [arr[i], arr[j]] = [arr[j], arr[i]]; }
  return arr;
}

// Independent generator for cosmetic use (rendering), never touches state.
export function rngLocal(seed) {
  let s = seed >>> 0;
  return () => {
    let t = (s = (s + 0x6D2B79F5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
