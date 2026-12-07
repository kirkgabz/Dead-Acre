// The safe zone: buildings, fence, walls, gate, occupancy grid, economy.
import { BUILDINGS, buildCost, buildTime, buildingMaxHp, MAP_W, MAP_H, T, WALL_TIERS, GATE_HP_MULT, FENCE_GROW, FENCE_MAX, fenceCost, RES, UNCAPPED, skillMult, RESEARCH } from './data.js';
import { nid, workerById, soldierById } from './people.js';
import { alert } from './log.js';
import { astar, flowField } from './grid.js';

export const idx = (x, y) => y * MAP_W + x;
export const tx = (i) => i % MAP_W, ty = (i) => (i / MAP_W) | 0;

// ---------------------------------------------------------------- resources
export function canAfford(st, cost) { for (const k in cost) if ((st.res[k] || 0) < cost[k] - 1e-9) return false; return true; }
export function pay(st, cost) { if (!canAfford(st, cost)) return false; for (const k in cost) st.res[k] -= cost[k]; return true; }
export function refund(st, cost, f = 1) { for (const k in cost) st.res[k] = (st.res[k] || 0) + Math.floor(cost[k] * f); clampRes(st); }
// a wrecked storehouse still holds its contents: ruined storage keeps counting
export function cap(st) { let c = 200; for (const b of st.base.buildings) if (b.type === 'storage' && b.lvl > 0) c += 250 * b.lvl; return c; }
export function clampRes(st) { const c = cap(st); for (const k of RES) { if (!UNCAPPED.has(k) && st.res[k] > c) st.res[k] = c; if (st.res[k] < 0) st.res[k] = 0; } }
export function addRes(st, k, n) { st.res[k] = (st.res[k] || 0) + n; clampRes(st); }

// ---------------------------------------------------------------- queries
export const built = (st, type) => st.base.buildings.filter((b) => b.type === type && b.lvl > 0 && !b.ruined);
export const hqLvl = (st) => { const h = st.base.buildings.find((b) => b.type === 'hq'); return h ? h.lvl : 0; };
export const maxLvlOf = (st, type) => built(st, type).reduce((m, b) => Math.max(m, b.lvl), 0);
export const bById = (st, id) => st.base.buildings.find((b) => b.id === id) || null;
export function beds(st) {
  let n = 0;
  for (const b of st.base.buildings) {
    if (b.lvl <= 0 || b.ruined) continue;
    const d = BUILDINGS[b.type];
    if (d.beds) n += d.beds[b.lvl - 1];
    if (d.bunks) n += d.bunks[b.lvl - 1];
  }
  return n;
}
export const soldierCap = (st) => 3 + 3 * maxLvlOf(st, 'barracks') + (maxLvlOf(st, 'barracks') ? 0 : 1);
export const stashCap = (st) => 8 + 10 * built(st, 'armory').reduce((a, b) => a + b.lvl, 0);
export const vehicleCap = (st) => maxLvlOf(st, 'garage');
export function slotsOf(b) { const d = BUILDINGS[b.type]; return b.lvl > 0 ? d.slots[b.lvl - 1] || 0 : 0; }
export function soldierSlotsOf(b) { const d = BUILDINGS[b.type]; return d.soldierSlots && b.lvl > 0 ? d.soldierSlots[b.lvl - 1] : 0; }

// ---------------------------------------------------------------- fence and walls
export function inside(st, x, y) { const f = st.base.fence; return x > f.x0 && x < f.x1 && y > f.y0 && y < f.y1; }
export function onPerimeter(st, x, y) { const f = st.base.fence; return (x === f.x0 || x === f.x1) && y >= f.y0 && y <= f.y1 || (y === f.y0 || y === f.y1) && x >= f.x0 && x <= f.x1; }
export function gateTiles(st) { const f = st.base.fence, gy = ((f.y0 + f.y1) >> 1); return [idx(f.x1, gy - 1), idx(f.x1, gy)]; }
export function gateCenter(st) { const f = st.base.fence, gy = ((f.y0 + f.y1) >> 1); return { x: f.x1 * T + T / 2, y: gy * T }; }
export function wallMaxHp(st) { return WALL_TIERS[st.base.wallTier].hp; }
export function gateMaxHp(st) { return Math.round(wallMaxHp(st) * 2 * GATE_HP_MULT * (st.research.done.fortified_gate ? 2 : 1)); }

export function rebuildWalls(st, keep = true) {
  const f = st.base.fence, old = st.base.walls, walls = {}, gates = new Set(gateTiles(st)), mx = wallMaxHp(st);
  for (let x = f.x0; x <= f.x1; x++) for (const y of [f.y0, f.y1]) { const i = idx(x, y); if (!gates.has(i)) walls[i] = keep && old[i] != null ? old[i] : mx; }
  for (let y = f.y0 + 1; y < f.y1; y++) for (const x of [f.x0, f.x1]) { const i = idx(x, y); if (!gates.has(i)) walls[i] = keep && old[i] != null ? old[i] : mx; }
  st.base.walls = walls;
  touch(st);
}

export function expandFence(st) {
  const n = st.base.expand + 1;
  if (n > FENCE_MAX) return 'The fence is at its largest.';
  if (hqLvl(st) < n + 1) return `Needs Command level ${n + 1}.`;
  if (isNightish(st)) return 'Too dangerous to move the fence after dusk.';
  const c = fenceCost(n);
  if (!canAfford(st, c)) return 'Not enough resources.';
  const f = st.base.fence, nf = { x0: f.x0 - FENCE_GROW, y0: f.y0 - FENCE_GROW, x1: f.x1 + FENCE_GROW, y1: f.y1 + FENCE_GROW };
  if (nf.x0 < 2 || nf.y0 < 2 || nf.x1 > MAP_W - 3 || nf.y1 > MAP_H - 3) return 'No room to expand.';
  pay(st, c);
  // structures that end up on the new perimeter, or outside-only ones now inside, are refunded
  st.base.fence = nf;
  for (const b of [...st.base.buildings]) {
    let bad = false;
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (onPerimeter(st, x, y) || (BUILDINGS[b.type].place === 'outside' && inside(st, x, y))) bad = true;
    if (bad) { refund(st, buildCost(b.type, Math.max(1, b.lvl))); removeBuilding(st, b); }
  }
  st.base.expand = n;
  st.base.walls = {};
  rebuildWalls(st, false);
  st.base.gate.hp = gateMaxHp(st);
  // soldiers stationed on the old wall come down
  for (const s of st.soldiers) if (s.station && s.station.k === 'wall') s.station = null;
  alert(st, 'g', 'Fence expanded', `Safe zone is now ${nf.x1 - nf.x0 - 1}×${nf.y1 - nf.y0 - 1} tiles`);
  return null;
}

export function upgradeWalls(st) {
  const next = st.base.wallTier + 1, W = WALL_TIERS[next];
  if (!W) return 'Walls are already concrete.';
  if (!st.research.done[W.research]) return `Research ${RESEARCH[W.research].n} first.`;
  const n = Object.keys(st.base.walls).length + 2, cost = {};
  for (const k in W.upgrade) cost[k] = W.upgrade[k] * n;
  if (!pay(st, cost)) return 'Not enough resources.';
  const oldMax = wallMaxHp(st);
  st.base.wallTier = next;
  const mx = wallMaxHp(st);
  for (const i in st.base.walls) st.base.walls[i] = Math.round(st.base.walls[i] / oldMax * mx) || Math.round(mx * 0.25);
  st.base.gate.hp = gateMaxHp(st);
  touch(st);
  alert(st, 'g', `Walls upgraded to ${W.n.toLowerCase()}`, `${mx} HP per section`);
  return null;
}
export function wallUpgradeCost(st) {
  const W = WALL_TIERS[st.base.wallTier + 1]; if (!W) return null;
  const n = Object.keys(st.base.walls).length + 2, cost = {};
  for (const k in W.upgrade) cost[k] = W.upgrade[k] * n;
  return cost;
}

// Repairs: walls cost 1 wood/scrap per 25 HP, buildings 1 wood per 12 HP.
export function repairCost(st) {
  const tier = WALL_TIERS[st.base.wallTier], mx = wallMaxHp(st), cost = { wood: 0, scrap: 0 };
  let missing = 0;
  for (const i in st.base.walls) missing += mx - st.base.walls[i];
  missing += gateMaxHp(st) - st.base.gate.hp;
  const wallUnits = Math.ceil(missing / 25);
  for (const k in tier.repair) cost[k] += wallUnits * tier.repair[k];
  let bm = 0;
  for (const b of st.base.buildings) if (b.lvl > 0) bm += b.maxHp - b.hp;
  cost.wood += Math.ceil(bm / 12);
  if (!cost.wood) delete cost.wood; if (!cost.scrap) delete cost.scrap;
  return cost;
}
export function repairAll(st) {
  const c = repairCost(st);
  if (!Object.keys(c).length) return 'Nothing to repair.';
  // pay what we can; repair proportionally
  let f = 1;
  for (const k in c) if (c[k] > 0) f = Math.min(f, (st.res[k] || 0) / c[k]);
  if (f <= 0.01) return 'Not enough wood or scrap.';
  for (const k in c) st.res[k] -= c[k] * f;
  const mx = wallMaxHp(st);
  for (const i in st.base.walls) st.base.walls[i] += (mx - st.base.walls[i]) * f;
  st.base.gate.hp += (gateMaxHp(st) - st.base.gate.hp) * f;
  for (const b of st.base.buildings) if (b.lvl > 0) { b.hp += (b.maxHp - b.hp) * f; if (b.ruined && b.hp >= b.maxHp * 0.5) { b.ruined = false; alert(st, 'g', `${BUILDINGS[b.type].n} rebuilt`); } }
  touch(st);
  return f < 1 ? 'Partly repaired — ran short of materials.' : null;
}

// ---------------------------------------------------------------- occupancy cache
// occ: 0 free, 1 building/structure, 2 wall, 3 gate, 4 obstacle, 5 walkable trap
const caches = new WeakMap();
export function touch(st) { st.base.ver = (st.base.ver || 0) + 1; }
export function baseGrid(st) {
  let c = caches.get(st);
  if (c && c.ver === st.base.ver) return c;
  const N = MAP_W * MAP_H, occ = new Uint8Array(N), bmap = new Int32Array(N);
  for (const p of st.base.props) occ[idx(p.x, p.y)] = 4;
  for (const b of st.base.buildings) {
    const walk = b.type === 'spikes' || b.type === 'wire';
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) { const i = idx(x, y); occ[i] = walk ? 5 : 1; bmap[i] = b.id; }
  }
  for (const i in st.base.walls) if (st.base.walls[i] > 0) occ[i] = 2;
  for (const i of gateTiles(st)) occ[i] = 3;
  c = { ver: st.base.ver, occ, bmap, flow: null, flowC: null, flowT: -1, flowCT: -1 };
  caches.set(st, c);
  return c;
}
export function unitPass(st) { const { occ } = baseGrid(st); return (i) => occ[i] === 0 || occ[i] === 3 || occ[i] === 5; }

// Flow fields toward buildings (and active decoys). Climbers treat wooden walls as cheap.
export function baseFlow(st, climber) {
  const c = baseGrid(st);
  const key = climber ? 'flowC' : 'flow', tkey = key + 'T';
  if (c[key] && c[tkey] === st.base.flowStamp) return c[key];
  const { occ, bmap } = c, walls = st.base.walls, gate = st.base.gate, wood = st.base.wallTier === 0;
  const cost = (i) => {
    const o = occ[i];
    if (o === 0 || o === 5) return 1;
    if (o === 2) return climber && wood ? 4 : 1 + walls[i] / 18;
    if (o === 3) return gate.open ? 1 : 1 + gate.hp / 18;
    return Infinity;
  };
  const sources = [];
  for (const b of st.base.buildings) {
    if (b.type === 'spikes' || b.type === 'wire' || b.ruined) continue;
    const bias = b.type === 'decoy' ? (b.active > 0 ? -200 : null) : b.type === 'hq' ? 0 : 6;
    if (bias === null) continue;
    for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) sources.push([idx(x, y), bias]);
  }
  // Dijkstra needs non-negative seeds: shift
  const minB = Math.min(0, ...sources.map((s) => s[1]));
  const f = flowField(MAP_W, MAP_H, cost, sources.map(([i, d]) => [i, d - minB]));
  c[key] = f; c[tkey] = st.base.flowStamp;
  return f;
}

// ---------------------------------------------------------------- placement
export function placeCheck(st, type, x, y, ignoreId = null) {
  const d = BUILDINGS[type], [w, h] = d.size, { occ, bmap } = baseGrid(st), f = st.base.fence;
  const [g0, g1] = gateTiles(st);
  const gy0 = ty(g0), gy1 = ty(g1);
  for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) {
    if (xx < 1 || yy < 1 || xx >= MAP_W - 1 || yy >= MAP_H - 1) return 'Out of bounds';
    const i = idx(xx, yy);
    if (occ[i] !== 0 && !(ignoreId && bmap[i] === ignoreId && (occ[i] === 1 || occ[i] === 5))) return 'Blocked';
    if (onPerimeter(st, xx, yy)) return 'On the fence line';
    const ins = inside(st, xx, yy);
    if (d.place === 'inside' && !ins) return 'Must be inside the fence';
    if (d.place === 'outside' && ins) return 'Must be outside the fence';
    if (ins && (xx === f.x0 + 1 || xx === f.x1 - 1 || yy === f.y0 + 1 || yy === f.y1 - 1)) return 'Keep the wall walk clear';
    if (yy >= gy0 - 1 && yy <= gy1 + 1 && xx > f.x1 && xx <= f.x1 + 3) return 'Keep the gate road clear';
    if (st.base.road && yy >= gy0 && yy <= gy1 && xx > f.x1) return 'On the road';
  }
  return null;
}

export function buildCheck(st, type) {
  const d = BUILDINGS[type];
  if (d.unique && st.base.buildings.some((b) => b.type === type)) return 'Only one allowed';
  if (d.hqReq && hqLvl(st) < d.hqReq) return `Needs Command level ${d.hqReq}`;
  if (d.research && !st.research.done[d.research]) return `Research ${RESEARCH[d.research].n}`;
  if (d.cat === 'trap' && type !== 'barrel' && !built(st, 'workshop').length) return 'Needs a Scrap Workshop';
  if (!canAfford(st, buildCost(type, 1))) return 'Not enough resources';
  return null;
}
export function activeJobs(st) { return st.base.buildings.filter((b) => b.build && BUILDINGS[b.type].cat !== 'trap').length; }
export function maxJobs(st) { return 2 + Math.floor((hqLvl(st) - 1) / 2); }

export function placeBuilding(st, type, x, y) {
  const why = buildCheck(st, type) || placeCheck(st, type, x, y);
  if (why) return { err: why };
  const d = BUILDINGS[type];
  if (d.cat !== 'trap' && activeJobs(st) >= maxJobs(st)) return { err: `Builders busy (${maxJobs(st)} jobs at once)` };
  pay(st, buildCost(type, 1));
  const b = makeBuilding(st, type, x, y, 0);
  const t = buildTime(type, 1);
  b.build = { to: 1, left: t, total: t };
  touch(st);
  return { b };
}
export function makeBuilding(st, type, x, y, lvl) {
  const d = BUILDINGS[type];
  const b = { id: nid(st), type, lvl, x, y, w: d.size[0], h: d.size[1], hp: 1, maxHp: buildingMaxHp(type, Math.max(1, lvl)), workers: [], soldiers: [], build: null, ruined: false, on: true, uses: d.uses || 0, active: 0, ang: 0 };
  b.hp = b.maxHp;
  st.base.buildings.push(b);
  touch(st);
  return b;
}
export function upgradeCheck(st, b) {
  const d = BUILDINGS[b.type];
  if (b.build) return 'Already under construction';
  if (b.ruined) return 'Repair it first';
  if (b.lvl >= d.maxLvl) return 'Max level';
  if (b.type !== 'hq' && b.lvl + 1 > hqLvl(st)) return `Needs Command level ${b.lvl + 1}`;
  if (b.type === 'hq' && b.lvl >= 2 && st.base.expand < b.lvl - 2) return `Expand the fence first`;
  if (!canAfford(st, buildCost(b.type, b.lvl + 1))) return 'Not enough resources';
  if (activeJobs(st) >= maxJobs(st)) return `Builders busy (${maxJobs(st)} jobs at once)`;
  return null;
}
export function upgrade(st, b) {
  const why = upgradeCheck(st, b);
  if (why) return why;
  pay(st, buildCost(b.type, b.lvl + 1));
  const t = buildTime(b.type, b.lvl + 1);
  b.build = { to: b.lvl + 1, left: t, total: t };
  return null;
}
export function removeBuilding(st, b) {
  for (const wid of b.workers) { const w = workerById(st, wid); if (w) w.job = null; }
  for (const sid of b.soldiers) { const s = soldierById(st, sid); if (s && s.station && s.station.b === b.id) s.station = null; }
  st.base.buildings = st.base.buildings.filter((x) => x !== b);
  touch(st);
}
export function demolish(st, b) {
  if (b.type === 'hq') return 'Command cannot be demolished.';
  const c = buildCost(b.type, Math.max(1, b.lvl));
  refund(st, c, b.lvl > 0 ? 0.5 : 1);
  removeBuilding(st, b);
  return null;
}
export function moveBuilding(st, b, x, y) {
  if (isNightish(st)) return 'Cannot move buildings after dusk.';
  const why = placeCheck(st, b.type, x, y, b.id);
  if (why) return why;
  b.x = x; b.y = y; touch(st);
  for (const sid of b.soldiers) { const s = soldierById(st, sid); if (s) { s.x = (b.x + b.w / 2) * T; s.y = (b.y + b.h / 2) * T; } }
  return null;
}

export function isNightish(st) { const m = st.time % 1440; return m >= 1080 || m < 300; }

// ---------------------------------------------------------------- workers
export function workerEff(st, w) {
  if (w.hp < w.maxHp * 0.4 || w.sick > 0 || w.training) return 0;
  return w.morale < 30 ? 0.75 : 1;
}
export function staffPower(st, b) { // sum of skill multipliers of working staff
  const sk = BUILDINGS[b.type].skill;
  let p = 0;
  for (const id of b.workers) { const w = workerById(st, id); if (w) p += skillMult(w.skills[sk] || 1) * workerEff(st, w); }
  return p;
}
export function assignWorker(st, w, b) {
  if (w.training) return 'In training';
  if (b && b.workers.length >= slotsOf(b)) return 'No free slot';
  if (w.job) { const ob = bById(st, w.job); if (ob) ob.workers = ob.workers.filter((x) => x !== w.id); }
  w.job = b ? b.id : null;
  if (b) b.workers.push(w.id);
  return null;
}
export function autoAssign(st, b) {
  const sk = BUILDINGS[b.type].skill;
  if (!sk) return;
  const idle = st.workers.filter((w) => !w.job && !w.training).sort((a, c) => c.skills[sk] - a.skills[sk]);
  while (b.workers.length < slotsOf(b) && idle.length) assignWorker(st, idle.shift(), b);
}
export function autoAssignAll(st) {
  const order = ['water', 'farm', 'kitchen', 'hq', 'infirmary', 'workshop', 'ammo', 'generator', 'lab', 'radio', 'refinery', 'armory', 'garage'];
  for (const t of order) for (const b of built(st, t)) autoAssign(st, b);
}

// ---------------------------------------------------------------- power
export function powerState(st) {
  let supply = 0;
  for (const g of built(st, 'generator')) {
    if (!g.on || g.broken || st.res.fuel <= 0) continue;
    supply += BUILDINGS.generator.power[g.lvl - 1] * (g.workers.length ? 1 : 0.6);
  }
  const prio = ['turret', 'spotlight', 'radio', 'lab', 'refinery'];
  const consumers = st.base.buildings.filter((b) => b.lvl > 0 && !b.ruined && BUILDINGS[b.type].use).sort((a, b) => prio.indexOf(a.type) - prio.indexOf(b.type));
  let used = 0, demand = 0;
  const powered = new Set();
  for (const b of consumers) { const u = BUILDINGS[b.type].use; demand += u; if (used + u <= supply + 1e-9) { used += u; powered.add(b.id); } }
  return { supply, demand, used, powered };
}

// ---------------------------------------------------------------- economy tick (minutes of game time)
export function economy(st, mins, report) {
  const f = mins / 1440, P = powerState(st);
  st.power = { supply: P.supply, demand: P.demand };
  const lm = (b) => 1 + 0.15 * (b.lvl - 1);
  const rate = st.rates = { food: 0, water: 0, wood: 0, scrap: 0, ammo: 0, medicine: 0, fuel: 0, rp: 0 };
  // produce `out` per day; converters consume `inp` per day and slow down when the input runs short
  const run = (out, perDay, inp, inPerDay) => {
    let k = 1;
    if (inp && inPerDay > 0) { const need = inPerDay * f; k = need > 0 ? Math.min(1, (st.res[inp] || 0) / need) : 1; st.res[inp] = Math.max(0, st.res[inp] - need * k); rate[inp] -= inPerDay * k; }
    rate[out] += perDay * k;
    if (out !== 'rp') st.res[out] = Math.max(0, (st.res[out] || 0) + perDay * k * f);
    else if (st.research.cur) st.research.prog += perDay * k * f;
  };
  for (const b of st.base.buildings) {
    if (b.lvl <= 0 || b.ruined) continue;
    b.powered = BUILDINGS[b.type].use ? P.powered.has(b.id) : true;
    const p = staffPower(st, b);
    if (!p && b.type !== 'generator') continue;
    switch (b.type) {
      case 'farm': run('food', 7 * p * lm(b) * (st.research.done.hydroponics ? 1.3 : 1), st.research.done.hydroponics ? null : 'water', 1.5 * b.workers.length); break;
      case 'water': run('water', 9 * p * lm(b)); break;
      case 'workshop': run('scrap', 5 * p * lm(b), 'wood', 3 * p); break;
      case 'ammo': run('ammo', 24 * p * lm(b), 'scrap', 3 * p); break;
      case 'refinery': if (b.powered) run('fuel', 4 * p * lm(b), 'food', 2 * p); break;
      case 'infirmary': run('medicine', 0.8 * p * lm(b)); break;
      case 'lab': if (b.powered) run('rp', 6 * p * lm(b)); break;
      case 'generator': if (b.on && !b.broken && st.res.fuel > 0) { const use = BUILDINGS.generator.fuelDay[b.lvl - 1]; st.res.fuel = Math.max(0, st.res.fuel - use * f); rate.fuel -= use; } break;
    }
  }
  // generator noise
  for (const g of built(st, 'generator')) if (g.on && st.res.fuel > 0) st.noise += (30 + 10 * g.lvl) * f;
  if (st.res.fuel <= 0) for (const g of built(st, 'generator')) if (g.on && !g.noFuelWarned) { g.noFuelWarned = true; alert(st, 'r', 'Generator out of fuel', 'Lights, turrets and the radio are down'); }
  for (const g of built(st, 'generator')) if (st.res.fuel > 1) g.noFuelWarned = false;
  clampRes(st);
  // construction
  const hq = st.base.buildings.find((b) => b.type === 'hq');
  const speed = 1 + 0.3 * (hq ? staffPower(st, hq) : 0);
  for (const b of st.base.buildings) {
    if (!b.build) continue;
    b.build.left -= mins * speed;
    if (b.build.left <= 0) {
      const wasNew = b.lvl === 0;
      b.lvl = b.build.to; b.build = null;
      const mx = buildingMaxHp(b.type, b.lvl);
      b.hp = Math.min(mx, b.hp + (mx - b.maxHp)); if (wasNew) b.hp = mx;
      b.maxHp = mx;
      if (BUILDINGS[b.type].uses) b.uses = BUILDINGS[b.type].uses * (st.research.done.adv_traps ? 2 : 1);
      touch(st);
      if (BUILDINGS[b.type].cat !== 'trap') alert(st, 'g', `${BUILDINGS[b.type].n} ${wasNew ? 'built' : 'upgraded to level ' + b.lvl}`, wasNew && slotsOf(b) ? 'Assign workers to it' : '');
      if (wasNew && slotsOf(b) && st.settings.autoAssign) autoAssign(st, b);
    }
  }
}

export function resetBuildingHp(st) { for (const b of st.base.buildings) b.maxHp = buildingMaxHp(b.type, Math.max(1, b.lvl)); }
