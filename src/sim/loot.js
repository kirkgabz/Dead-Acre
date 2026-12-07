// Loot tables: resources and gear found at world locations.
import { LOC_TYPES, ITEMS } from './data.js';
import { rand, randi, weighted, chance } from './rng.js';

export function rollRarity(st, danger, luck = 1) {
  const d = Math.max(0, danger - 1);
  return weighted(st, [[0, 60 - d * 8], [1, 28 + d * 3 * luck], [2, (8 + d * 3) * luck], [3, (1.5 + d * 1.5) * luck]]);
}

// one gear find: { k, rar, cond }
export function rollGear(st, type, danger, luck = 1) {
  const L = LOC_TYPES[type];
  const k = weighted(st, L.gear);
  let rar = rollRarity(st, danger, luck);
  const d = ITEMS[k];
  if (d.minRar && rar < d.minRar) rar = d.minRar;
  return { k, rar, cond: randi(st, 45, 100) };
}

// resources for one "loot unit" at a location, scaled by mult
export function rollRes(st, type, mult = 1) {
  const L = LOC_TYPES[type], out = {};
  for (const k in L.res) {
    const [a, b] = L.res[k];
    const v = (a + rand(st) * (b - a)) * mult;
    const n = Math.floor(v) + (chance(st, v - Math.floor(v)) ? 1 : 0);
    if (n > 0) out[k] = n;
  }
  return out;
}

export function addBag(bag, res) { for (const k in res) bag.res[k] = (bag.res[k] || 0) + res[k]; }
export function bagWeight(bag) {
  let w = 0;
  for (const k in bag.res) w += bag.res[k] * (k === 'ammo' ? 0.2 : k === 'parts' || k === 'blueprints' ? 2 : 1);
  return w + bag.items.length * 6;
}
