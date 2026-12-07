// Night cycle: plan the horde, warn by radio, siren at dusk, waves at night, dawn report.
import { ZOMBIE_WEIGHTS, ZOMBIES, BLOOD_MOON_EVERY, T, MAP_W, MAP_H } from './data.js';
import { rand, randi, weighted, pick, chance } from './rng.js';
import { alert, sfx } from './log.js';
import { edgeSpawn, spawnZombie, zHpMult } from './combat.js';
import { maxLvlOf, built, wallMaxHp, gateMaxHp } from './base.js';
import { safeRadiusBonus, duskRecall, DIR_N } from './world.js';
import { moraleAll, stats } from './people.js';

export const dayOf = (st) => Math.floor(st.time / 1440) + 1;
export const isBloodMoon = (day) => day % BLOOD_MOON_EVERY === 0;
export function sizeWord(n) { return n < 15 ? 'Small' : n < 40 ? 'Medium' : n < 90 ? 'Large' : n < 180 ? 'Huge' : 'Massive'; }
export function warnTime(st) { const r = maxLvlOf(st, 'radio'); const on = built(st, 'radio').some((b) => b.powered); if (!r || !on) return 1140; return r >= 3 ? 780 : r >= 2 ? 900 : 960; }

export function hordeSize(st, day) {
  const base = 6 + 2.6 * day + 0.06 * day * day;
  let noise = 1 + Math.min(1.5, st.noise / 400);
  if (st.weather && st.weather.k === 'rain') noise = 1 + (noise - 1) * 0.6;
  return Math.round(base * noise * (isBloodMoon(day) ? 2.2 : 1) * (1 - safeRadiusBonus(st)) * (st.mods?.horde || 1));
}

export function planNight(st) {
  const day = dayOf(st), bm = isBloodMoon(day);
  let total = hordeSize(st, day);
  let hpBoost = 1;
  if (total > 420) { hpBoost = total / 420; total = 420; }
  const comp = {};
  const W = ZOMBIE_WEIGHTS(day);
  for (let i = 0; i < total; i++) { const t = weighted(st, W); comp[t] = (comp[t] || 0) + 1; }
  const dir = pick(st, ['N', 'E', 'S', 'W', 'E']);
  const nWaves = bm ? 6 : Math.max(2, Math.min(5, 2 + Math.floor(day / 5)));
  const waves = [];
  const pool = [];
  for (const t in comp) for (let i = 0; i < comp[t]; i++) pool.push(t);
  // shuffle so each wave is mixed, but keep brutes/armored for later waves
  pool.sort((a, b) => (ZOMBIES[a].hp > 100) - (ZOMBIES[b].hp > 100) || rand(st) - 0.5);
  for (let w = 0; w < nWaves; w++) {
    const at = Math.round(w * (390 / Math.max(1, nWaves - 1)) * (bm ? 0.8 : 1));
    waves.push({ at, list: pool.splice(0, Math.ceil(pool.length / (nWaves - w))), done: false });
  }
  const extra = st.infestHordes.splice(0);
  st.night = { day, total, comp, dir, waves, extra, bm, hpBoost, revealed: false, warned: false, active: false, spawned: 0, kills: 0, lost: [], injured: {}, breaches: 0, called: 0, hive: bm, queue: [], startRes: null, wallStart: 0, finished: false };
  return st.night;
}

export function radioWarning(st) {
  const N = st.night;
  if (!N || N.warned) return;
  N.warned = true; N.revealed = true;
  const extraN = N.extra.reduce((a, x) => a + x.n, 0);
  const tri = st.research.done.radio_tri;
  let sub = `${sizeWord(N.total + extraN)} horde from the ${DIR_N[N.dir]}`;
  if (tri) sub += ' — ' + Object.entries(N.comp).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `${v} ${ZOMBIES[k].n.toLowerCase()}${v > 1 ? 's' : ''}`).join(', ');
  else if (st.time % 1440 < 1140) sub += ` (~${Math.round((N.total + extraN) / 5) * 5})`;
  if (N.bm) sub += '. BLOOD MOON — the Hive Mother is coming';
  alert(st, 'r', N.bm ? 'Radio: Blood Moon tonight' : 'Radio: horde incoming', sub, { warn: true });
  sfx(st, 'radio', 0, 0, 'ui');
}

export function duskSiren(st) {
  const n = duskRecall(st);
  if (st.settings.autoGate && !anyOutside(st)) st.base.gate.open = false;
  alert(st, '', 'Dusk siren', n ? `${n} squad${n > 1 ? 's' : ''} heading home — prepare the walls` : 'Station soldiers, place traps, close the gate');
  sfx(st, 'siren', 0, 0, 'ui');
  if (!st.night || st.night.day !== dayOf(st)) planNight(st);
  radioWarning(st);
}
function anyOutside(st) { return st.soldiers.some((s) => s.arena === 'base' && !s.leaving && !inFence(st, s)); }
function inFence(st, s) { const f = st.base.fence, x = Math.floor(s.x / T), y = Math.floor(s.y / T); return x > f.x0 && x < f.x1 && y > f.y0 && y < f.y1; }

export function nightStart(st) {
  const N = st.night && st.night.day === dayOf(st) ? st.night : planNight(st);
  if (!N.warned) radioWarning(st);
  N.active = true;
  N.startRes = { ammo: st.res.ammo, fuel: st.res.fuel, medicine: st.res.medicine };
  N.wallStart = wallHealth(st);
  if (st.settings.autoGate) st.base.gate.open = false;
  // light fire barrels
  for (const b of built(st, 'barrel')) { if (st.res.fuel >= 2) { st.res.fuel -= 2; b.lit = true; } else b.lit = false; }
  for (const b of built(st, 'decoy')) if (!b.uses) b.uses = 0;
  alert(st, 'r', N.bm ? 'BLOOD MOON' : `Night ${N.day}`, N.bm ? 'The mega horde is here. Hold the walls.' : 'Hold the walls until dawn');
}
export function wallHealth(st) {
  const mx = wallMaxHp(st), ws = Object.values(st.base.walls);
  const tot = ws.reduce((a, b) => a + Math.max(0, b), 0) + st.base.gate.hp;
  return tot / (ws.length * mx + gateMaxHp(st));
}

// called every sim step while night is active
export function nightTick(st, dt) {
  const N = st.night;
  if (!N || !N.active) return;
  const A = st.arenas.base, m = st.time % 1440;
  const since = m >= 1200 ? m - 1200 : m + 240;
  for (const w of N.waves) {
    if (!w.done && since >= w.at) {
      w.done = true;
      for (const t of w.list) N.queue.push({ t, dir: rand(st) < 0.8 ? N.dir : pick(st, ['N', 'E', 'S', 'W']) });
      if (w === N.waves[1] || (N.waves.length === 1 && w === N.waves[0])) for (const x of N.extra) for (let i = 0; i < x.n; i++) N.queue.push({ t: weighted(st, ZOMBIE_WEIGHTS(N.day)), dir: x.dir });
      if (N.hive && w === N.waves[N.waves.length - 1]) { N.queue.push({ t: 'hive', dir: N.dir }); N.hive = false; }
      if (N.waves.indexOf(w) > 0) alert(st, 'r', `Wave ${N.waves.indexOf(w) + 1} of ${N.waves.length}`, `${w.list.length} more from the ${DIR_N[N.dir]}`);
    }
  }
  // release queued zombies a few per second so they arrive as a stream
  N.rel = (N.rel || 0) + dt * (N.bm ? 9 : 6);
  while (N.rel >= 1 && N.queue.length) {
    N.rel -= 1;
    const q = N.queue.shift();
    const z = edgeSpawn(st, A, q.t, q.dir, { hpMult: zHpMult(st) * N.hpBoost });
    N.spawned++;
    if (q.t === 'hive') { alert(st, 'r', 'THE HIVE MOTHER', `She comes from the ${DIR_N[q.dir]}. Focus fire!`); sfx(st, 'boss', z.x, z.y, 'base'); }
  }
  if (!N.queue.length) N.rel = 0;
}

export function nightEnd(st) {
  const N = st.night;
  if (N) N.active = false;
  for (const z of st.arenas.base.zombies) z.flee = true;
  for (const b of built(st, 'barrel')) b.lit = false;
}

export function dawnReport(st) {
  const N = st.night;
  const day = dayOf(st);
  st.stats.days = Math.max(st.stats.days, day);
  moraleAll(st, N && N.lost.length === 0 ? 8 : 3);
  if (!N) return;
  const used = {};
  if (N.startRes) for (const k in N.startRes) used[k] = Math.max(0, Math.round(N.startRes[k] - st.res[k]));
  st.report = {
    day: N.day, bm: N.bm, horde: N.spawned, kills: N.kills, lost: N.lost.slice(), injured: Object.keys(N.injured).length, breaches: N.breaches,
    walls: Math.round(wallHealth(st) * 100), wallsBefore: Math.round(N.wallStart * 100), used,
    bitten: st.soldiers.filter((s) => s.bite && !s.bite.hidden).map((s) => s.name).concat(st.workers.filter((w) => w.bite && !w.bite.hidden).map((w) => w.name)),
    morale: Math.round(avgMorale(st)), hive: N.bm,
  };
  N.finished = true;
  if (N.bm) st.stats.bloodMoons++;
}
export function avgMorale(st) { const p = [...st.workers, ...st.soldiers]; return p.length ? p.reduce((a, x) => a + x.morale, 0) / p.length : 0; }

// light daytime pressure: a few stragglers wander in
export function stragglers(st) {
  const day = dayOf(st);
  if (day < 2) return;
  const A = st.arenas.base;
  if (A.zombies.filter((z) => !z.flee).length > 6) return;
  if (!chance(st, 0.5)) return;
  const n = randi(st, 1, Math.min(4, 1 + Math.floor(day / 6)));
  const dir = pick(st, ['N', 'E', 'S', 'W']);
  for (let i = 0; i < n; i++) { const z = edgeSpawn(st, A, day >= 3 && chance(st, 0.3) ? 'runner' : 'shambler', dir); z.wander = 1; }
}
void MAP_W; void MAP_H; void stats; void spawnZombie;
