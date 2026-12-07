// Soldiers, workers and items: creation, derived stats, xp, morale.
import { CLASSES, TRAITS, PERKS, ITEMS, FISTS, RARITY, SKILLS, FIRST_NAMES, LAST_NAMES, xpForLevel, MAX_LEVEL, ABILITIES } from './data.js';
import { rand, randi, pick, shuffle } from './rng.js';
import { alert } from './log.js';

export const nid = (st) => ++st.nextId;

export function personName(st) {
  const used = new Set([...st.workers, ...st.soldiers].map((p) => p.name));
  for (let k = 0; k < 40; k++) { const n = pick(st, FIRST_NAMES) + ' ' + pick(st, LAST_NAMES); if (!used.has(n)) return n; }
  return pick(st, FIRST_NAMES) + ' ' + pick(st, LAST_NAMES);
}

export function makeItem(st, k, rar = 0, cond = 100) {
  const d = ITEMS[k];
  if (d && d.minRar && rar < d.minRar) rar = d.minRar;
  const it = { id: nid(st), k, rar: Math.min(3, rar), cond: Math.round(cond) };
  st.items.push(it);
  return it;
}

export function makeWorker(st, o = {}) {
  const skills = {};
  for (const s of SKILLS) skills[s] = randi(st, 1, 3);
  const best = pick(st, SKILLS); skills[best] = Math.min(5, skills[best] + randi(st, 1, 2));
  const w = { id: nid(st), name: o.name || personName(st), skills, job: null, hp: 60, maxHp: 60, morale: 65, sick: 0, seed: randi(st, 1, 1e9), training: null, bite: null, missed: 0 };
  st.workers.push(w);
  return w;
}

function rollTraits(st) {
  const keys = Object.keys(TRAITS), out = [];
  const n = rand(st) < 0.25 ? 2 : 1;
  shuffle(st, keys);
  for (const k of keys) { if (out.length >= n) break; if (k === 'coward' && out.includes('leader')) continue; out.push(k); }
  return out;
}

export function makeSoldier(st, cls, o = {}) {
  const s = {
    id: o.id || nid(st), name: o.name || personName(st), cls, lvl: 1, xp: 0, perks: [], pendingPerk: null,
    traits: o.traits || rollTraits(st), gear: { weapon: null, armor: null, utility: null },
    hp: 1, stamina: 100, morale: o.morale ?? 70, bite: null, where: 'base', arena: 'base', x: 0, y: 0, ang: 0,
    path: null, station: null, focus: null, cd: 0, abCd: {}, buff: {}, squad: null, kills: 0, seed: o.seed || randi(st, 1, 1e9),
    selfheal: false, lastHit: -99, missed: 0, skills: o.skills || null,
  };
  const w = CLASSES[cls].start;
  if (w && o.weapon !== false) s.gear.weapon = makeItem(st, w, 0, randi(st, 70, 100)).id;
  st.soldiers.push(s);
  s.hp = stats(st, s).maxHp;
  for (let i = 1; i < (o.lvl || 1); i++) { s.xp = 0; levelUp(st, s, true); }
  return s;
}

export const itemById = (st, id) => (id == null ? null : st.items.find((i) => i.id === id) || null);
export const soldierById = (st, id) => st.soldiers.find((s) => s.id === id) || null;
export const workerById = (st, id) => st.workers.find((w) => w.id === id) || null;

export function itemDef(it) { return it ? ITEMS[it.k] : null; }
export function itemLabel(it) { const d = ITEMS[it.k]; return (it.rar ? RARITY[it.rar].n + ' ' : '') + d.n; }
export function equippedBy(st, itemId) { return st.soldiers.find((s) => s.gear.weapon === itemId || s.gear.armor === itemId || s.gear.utility === itemId) || null; }
export function stash(st) {
  const used = new Set();
  for (const s of st.soldiers) for (const k of ['weapon', 'armor', 'utility']) if (s.gear[k] != null) used.add(s.gear[k]);
  return st.items.filter((i) => !used.has(i.id));
}
export function canEquip(s, it) {
  const d = ITEMS[it.k];
  if (d.slot !== 'weapon') return true;
  return CLASSES[s.cls].cats.includes(d.cat);
}

const has = (s, t) => s.traits.includes(t);
const perk = (s, p) => s.perks.includes(p);

// Derived combat stats. Weapon stats include rarity and condition.
export function stats(st, s) {
  const C = CLASSES[s.cls];
  const wi = itemById(st, s.gear.weapon), ai = itemById(st, s.gear.armor), ui = itemById(st, s.gear.utility);
  const wd = wi ? ITEMS[wi.k] : FISTS, ad = ai ? ITEMS[ai.k] : null, ud = ui ? ITEMS[ui.k] : null;
  const wq = wi ? RARITY[wi.rar].m * (0.75 + 0.25 * wi.cond / 100) : 1;
  const aq = ai ? RARITY[ai.rar].m * (0.75 + 0.25 * ai.cond / 100) : 1;
  const lv = s.lvl - 1;
  let maxHp = C.hp * (1 + 0.05 * lv) * (has(s, 'tough') ? 1.2 : 1) + (perk(s, 'hardened') ? 15 : 0);
  let acc = C.acc * (1 + 0.02 * lv) * (has(s, 'steady') ? 1.15 : 1) * (has(s, 'clumsy') ? 0.88 : 1) * (has(s, 'hothead') ? 0.9 : 1) * (perk(s, 'marksman') ? 1.08 : 1);
  let dmgX = (1 + 0.04 * lv) * (has(s, 'hothead') ? 1.15 : 1) * (perk(s, 'deadeye') ? 1.1 : 1) * (s.cls === 'brawler' && wd.melee ? 1.25 : 1);
  if (!wd.melee && !wd.fire && st.research.done.ballistics) dmgX *= 1.1;
  let rateX = (has(s, 'quick') ? 1.15 : 1) * (perk(s, 'quickdraw') ? 1.1 : 1) * (s.cls === 'sniper' ? 0.9 : 1);
  let rangeX = (s.cls === 'sniper' ? 1.1 : 1) * (1 + (ud && ud.rangeX ? ud.rangeX : 0));
  let spd = C.spd * (has(s, 'fastlegs') ? 1.12 : 1) * (perk(s, 'sprinter') ? 1.08 : 1) * (1 + (ad ? ad.spd : 0));
  let armor = ad ? Math.min(0.75, ad.armor * aq) : 0;
  if (st.research.done.armor_smith) armor = Math.min(0.8, armor + 0.1);
  let bite = (ad ? Math.min(0.85, ad.bite * aq) : 0) + (perk(s, 'thickskin') ? 0.15 : 0);
  let noiseX = (has(s, 'silent') ? 0.7 : 1) * (has(s, 'loud') ? 1.3 : 1) * (1 + (ud && ud.noiseX ? ud.noiseX : 0)) * (st.research.done.silencers ? 0.75 : 1);
  const carry = C.carry + (ud && ud.carry ? ud.carry : 0);
  const loot = C.loot * (has(s, 'lucky') ? 1.25 : 1) * (perk(s, 'scavenger') ? 1.15 : 1);
  const nv = has(s, 'nightowl') || (ud && ud.nv);
  const stamX = (perk(s, 'tireless') ? 0.75 : 1) * (ud && ud.stamX ? 1 + ud.stamX : 1) * (st.research.done.rations ? 0.7 : 1);
  // morale effects
  if (s.morale < 30) { acc *= 0.85; spd *= 0.9; }
  if (s.stamina < 20) { acc *= 0.9; spd *= 0.85; }
  if (s.buff.rage > 0) { spd *= 1.5; dmgX *= 1.5; }
  if (s.buff.suppress > 0) rateX *= 2;
  const abilities = [C.ab];
  if (ud && ud.ability && !abilities.includes(ud.ability)) abilities.push(ud.ability);
  return {
    maxHp: Math.round(maxHp), acc, dmgX, rateX, rangeX, spd, armor, bite, noiseX, carry, loot, nv, stamX, abilities,
    w: { ...wd, dmg: wd.dmg * wq * dmgX, rate: wd.rate * rateX, range: wd.range * rangeX, acc: Math.min(0.98, wd.acc * acc), noise: (wd.noise || 0) * noiseX },
    item: wi, selfheal: ud && ud.selfheal ? ud.selfheal : 0, gas: !!(ad && ad.gas),
  };
}

// rough fighting power, used by auto expeditions
export function power(st, s) {
  const S = stats(st, s);
  const pellets = S.w.pellets || 1;
  const dps = S.w.dmg * pellets * S.w.rate * S.w.acc * (S.w.melee ? 0.8 : 1);
  return dps * (0.5 + 0.5 * s.hp / S.maxHp);
}

export function gainXp(st, s, xp) {
  if (s.lvl >= MAX_LEVEL) return;
  s.xp += xp;
  while (s.lvl < MAX_LEVEL && s.xp >= xpForLevel(s.lvl)) { s.xp -= xpForLevel(s.lvl); levelUp(st, s); }
}

function levelUp(st, s, silent) {
  const before = stats(st, s).maxHp;
  s.lvl++;
  const after = stats(st, s).maxHp;
  s.hp = Math.min(after, s.hp + (after - before));
  if (s.lvl % 2 === 1 || s.lvl === 2) { // perk every other level
    const opts = Object.keys(PERKS).filter((p) => !s.perks.includes(p));
    shuffle(st, opts);
    if (opts.length >= 2) {
      if (silent) s.perks.push(opts[0]);
      else s.pendingPerk = [opts[0], opts[1]];
    }
  }
  if (!silent) alert(st, 'g', `${s.name} reached level ${s.lvl}`, s.pendingPerk ? 'Choose a perk in People' : CLASSES[s.cls].n);
}

export function choosePerk(st, s, p) {
  if (!s.pendingPerk || !s.pendingPerk.includes(p)) return false;
  s.perks.push(p); s.pendingPerk = null;
  if (p === 'hardened') s.hp += 15;
  return true;
}

export function changeMorale(st, p, d) {
  let m = p.morale + d * (d < 0 && p.traits && p.traits.includes('coward') ? 1.4 : 1);
  if (p.perks && p.perks.includes('ironwill')) m = Math.max(30, m);
  p.morale = Math.max(0, Math.min(100, m));
}
export function everyone(st) { return [...st.workers, ...st.soldiers]; }
export function moraleAll(st, d, filter) { for (const p of everyone(st)) if (!filter || filter(p)) changeMorale(st, p, d); }

export function abilityList(st, s) { return stats(st, s).abilities.map((k) => ({ k, ...ABILITIES[k], cd: s.abCd[k] || 0 })); }

// Bite infection: total minutes before turning
export function biteDuration(st) { return st.research.done.field_med ? 720 : 480; }
export function giveBite(st, p, hidden = false) {
  if (p.bite) return;
  const tot = biteDuration(st);
  p.bite = { left: tot, total: tot, hidden };
}
export function biteEarly(st, p) { return p.bite && (st.research.done.cure || p.bite.left > p.bite.total * 0.5); }
