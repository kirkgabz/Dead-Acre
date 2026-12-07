// Real-time combat shared by the base and manual raids.
import { T, MAP_W, MAP_H, ZOMBIES, NIGHT_SPEED, CLASSES, BUILDINGS, ITEMS, ABILITIES, WALL_TIERS } from './data.js';
import { rand, chance, randf, pick } from './rng.js';
import { stats, gainXp, changeMorale, moraleAll, giveBite, biteEarly, nid, itemById } from './people.js';
import { baseGrid, baseFlow, inside, idx, touch, bById, gateTiles, gateMaxHp, wallMaxHp, gateCenter, makeBuilding, placeCheck } from './base.js';
import { astar, smooth, flowField, NB_DX, NB_DY } from './grid.js';
import { alert, fx, sfx } from './log.js';
import { rollGear, rollRes, addBag, bagWeight } from './loot.js';

const SQ = (x) => x * x;
export const isDark = (st) => { const m = st.time % 1440; return m >= 1200 || m < 300; };
export const darkness = (st) => { // 0 day .. 1 night (for rendering + accuracy)
  const m = st.time % 1440;
  if (m >= 1230 || m < 270) return 1;
  if (m >= 1080 && m < 1230) return (m - 1080) / 150;
  if (m >= 270 && m < 420) return 1 - (m - 270) / 150;
  return 0;
};

// ---------------------------------------------------------------- grids
const raidCaches = new WeakMap();
export function gridFor(st, A) {
  if (A.kind === 'base') { const g = baseGrid(st); return { W: MAP_W, H: MAP_H, occ: g.occ, bmap: g.bmap }; }
  let c = raidCaches.get(A);
  if (c && c.ver === A.ver) return c;
  const occ = new Uint8Array(A.W * A.H);
  for (const b of A.blocks) for (let y = b.y; y < b.y + b.h; y++) for (let x = b.x; x < b.x + b.w; x++) if (x >= 0 && y >= 0 && x < A.W && y < A.H) occ[y * A.W + x] = 4;
  c = { ver: A.ver, W: A.W, H: A.H, occ, bmap: new Int32Array(A.W * A.H), flow: null, flowT: -99 };
  raidCaches.set(A, c);
  return c;
}
const tileOf = (G, x, y) => { const tx = Math.floor(x / T), ty = Math.floor(y / T); return tx < 0 || ty < 0 || tx >= G.W || ty >= G.H ? -1 : ty * G.W + tx; };
export function unitPassFn(G) { return (i) => { const o = G.occ[i]; return o === 0 || o === 3 || o === 5; }; }
function zPassFn(st, A, G, climbWood) {
  const gate = A.kind === 'base' ? st.base.gate : null;
  return (i) => {
    if (i < 0) return false;
    const o = G.occ[i];
    if (o === 0 || o === 5) return true;
    if (o === 3) return gate.open || gate.hp <= 0;
    if (o === 2) return climbWood;
    return false;
  };
}

// ---------------------------------------------------------------- spatial hash
const CELL = 64;
function buildHash(list) {
  const h = new Map();
  for (const z of list) { const k = ((z.x / CELL) | 0) * 4096 + ((z.y / CELL) | 0); let a = h.get(k); if (!a) h.set(k, (a = [])); a.push(z); }
  return h;
}
function query(h, x, y, r, out = []) {
  out.length = 0;
  const x0 = ((x - r) / CELL) | 0, x1 = ((x + r) / CELL) | 0, y0 = ((y - r) / CELL) | 0, y1 = ((y + r) / CELL) | 0;
  for (let cx = Math.max(0, x0); cx <= x1; cx++) for (let cy = Math.max(0, y0); cy <= y1; cy++) { const a = h.get(cx * 4096 + cy); if (a) for (const z of a) out.push(z); }
  return out;
}

// ---------------------------------------------------------------- units in an arena
export function unitsIn(st, A) { return st.soldiers.filter((s) => s.arena === A.id && !s.gone); }
export function zHpMult(st) { const d = Math.floor(st.time / 1440) + 1; return 1 + Math.max(0, d - 12) * 0.035; }

export function spawnZombie(st, A, t, x, y, o = {}) {
  const Z = ZOMBIES[t], m = o.hpMult ?? zHpMult(st);
  const z = { id: nid(st), t, x, y, hp: Z.hp * m, maxHp: Z.hp * m, cd: rand(st), tgt: null, slow: 0, burn: 0, buff: 0, flee: false, idle: !!o.idle, sx: randf(st, 2, 6), trap: -1, stuck: 0, ang: rand(st) * 6.28, wx: x, wy: y, wt: 0, climb: 0 };
  A.zombies.push(z);
  return z;
}

// ---------------------------------------------------------------- lights
export function lightsFor(st, A) {
  const L = [];
  const dark = isDark(st);
  if (A.kind === 'base') {
    const powerOn = st.power && st.power.supply > 0;
    for (const b of st.base.buildings) {
      if (b.lvl <= 0 || b.ruined) continue;
      const cx = (b.x + b.w / 2) * T, cy = (b.y + b.h / 2) * T;
      if (b.type === 'spotlight') { if (b.powered) L.push({ x: cx, y: cy, r: 330 * (st.research.done.floodlights ? 1.5 : 1) * (b.lvl === 2 ? 1.15 : 1), cone: 1, a: b.ang, sp: 0.32, col: 'rgba(255,250,215,.22)', k: 'spot' }); }
      else if (b.type === 'barrel') { if (b.lit) L.push({ x: cx, y: cy, r: 125, col: 'rgba(255,150,50,.55)', k: 'fire' }); }
      else if (b.type === 'tower') L.push({ x: cx, y: cy, r: 150, col: 'rgba(255,200,120,.35)', k: 'lamp' });
      else if (powerOn && BUILDINGS[b.type].cat !== 'trap' && b.type !== 'turret') L.push({ x: cx, y: cy, r: 55 + 14 * Math.max(b.w, b.h), col: 'rgba(255,190,100,.32)', k: 'win' });
    }
    if (powerOn) { const g = gateCenter(st); L.push({ x: g.x - 20, y: g.y, r: 120, col: 'rgba(255,210,140,.35)', k: 'gate' }); }
  }
  for (const f of A.flares) L.push({ x: f.x, y: f.y, r: 230 * Math.min(1, f.t / 3), col: 'rgba(255,80,60,.45)', k: 'flare' });
  for (const e of A.blasts || []) L.push({ x: e.x, y: e.y, r: 160, col: 'rgba(255,170,80,.6)', k: 'blast' });
  if (dark) for (const s of unitsIn(st, A)) if (!s.station || A.kind === 'raid') L.push({ x: s.x, y: s.y, r: 175, cone: 1, a: s.ang, sp: 0.42, col: 'rgba(255,245,210,.12)', k: 'torch' });
  return L;
}
function litAt(L, x, y) {
  for (const l of L) {
    const d2 = SQ(x - l.x) + SQ(y - l.y);
    if (d2 > l.r * l.r) continue;
    if (!l.cone) return true;
    let da = Math.atan2(y - l.y, x - l.x) - l.a;
    da = Math.atan2(Math.sin(da), Math.cos(da));
    if (Math.abs(da) <= l.sp) return true;
  }
  return false;
}

// ---------------------------------------------------------------- damage
export function hurtZombie(st, A, z, dmg, kind, src) {
  if (z.hp <= 0) return;
  const Z = ZOMBIES[z.t];
  if (Z.armored) dmg *= kind === 'bullet' ? 0.35 : kind === 'melee' || kind === 'fire' ? 1.5 : 1;
  if (kind === 'fire') z.burn = 3;
  z.hp -= dmg;
  if (src && z.idle) z.idle = false;
  if (z.hp <= 0) killZombie(st, A, z, src);
}
function killZombie(st, A, z, src) {
  z.hp = 0;
  const Z = ZOMBIES[z.t];
  st.stats.kills++;
  st.stats.killsBy[z.t] = (st.stats.killsBy[z.t] || 0) + 1;
  if (st.night && st.night.active) { st.night.kills++; }
  if (A.kind === 'raid') A.kills = (A.kills || 0) + 1;
  if (src) { src.kills++; gainXp(st, src, Z.xp); if (src.squad != null) for (const o of st.soldiers) if (o.squad === src.squad && o !== src && o.arena === A.id) gainXp(st, o, Z.xp * 0.25); }
  if (Z.gas) { A.gas.push({ x: z.x, y: z.y, r: 64, t: 6 }); fx(st, { k: 'gas', a: A.id, x: z.x, y: z.y, t: 1 }); sfx(st, 'pop', z.x, z.y, A.id); }
  if (Z.boss) { st.stats.bosses++; alert(st, 'g', 'The Hive Mother is dead', 'Her brood scatters'); moraleAll(st, 15); }
  fx(st, { k: 'blood', a: A.id, x: z.x, y: z.y, t: 30, s: z.id });
  if (chance(st, 0.35)) sfx(st, 'die', z.x, z.y, A.id, 0.6);
}

export function hurtUnit(st, A, s, dmg, z) {
  const S = stats(st, s);
  s.hp -= dmg * (1 - S.armor);
  s.lastHit = st.clock;
  fx(st, { k: 'hit', a: A.id, x: s.x, y: s.y, t: 0.25 });
  if (z && !ZOMBIES[z.t].boss) {
    const p = 0.09 * (CLASSES[s.cls].biteX || 1) * (1 - S.bite);
    if (!s.bite && chance(st, p)) {
      const hidden = chance(st, 0.3) && !s.traits.includes('leader');
      giveBite(st, s, hidden);
      if (!hidden) alert(st, 'r', `${s.name} was bitten`, 'A medic or the infirmary can treat it in time');
      else st.flags.hiddenBite = s.id;
    }
  }
  if (S.selfheal && !s.selfheal && s.hp > 0 && s.hp < S.maxHp * 0.35) { s.selfheal = true; s.hp = Math.min(S.maxHp, s.hp + S.selfheal); fx(st, { k: 'heal', a: A.id, x: s.x, y: s.y, t: 0.8 }); }
  if (s.hp <= 0) killSoldier(st, s, z ? `Killed by a ${ZOMBIES[z.t].n.toLowerCase()}` : 'Killed', A.kind === 'base');
}

export function killSoldier(st, s, cause, keepGear = true) {
  if (s.gone) return;
  s.gone = true;
  for (const q of st.squads) q.members = q.members.filter((m) => m !== s.id);
  for (const b of st.base.buildings) b.soldiers = b.soldiers.filter((m) => m !== s.id);
  for (const e of st.expeditions) e.members = e.members.filter((m) => m !== s.id);
  if (!keepGear) { const ids = new Set([s.gear.weapon, s.gear.armor, s.gear.utility]); st.items = st.items.filter((i) => !ids.has(i.id)); }
  st.soldiers = st.soldiers.filter((x) => x !== s);
  st.graveyard.push({ name: s.name, cls: s.cls, lvl: s.lvl, kills: s.kills, day: Math.floor(st.time / 1440) + 1, cause });
  st.stats.lost++;
  if (st.night && st.night.active) st.night.lost.push(s.name);
  moraleAll(st, -8);
  alert(st, 'r', `${s.name} is dead`, `${CLASSES[s.cls].n}, level ${s.lvl} — ${cause}`);
}

function hurtBuilding(st, b, dmg) {
  if (b.ruined) return;
  b.hp -= dmg;
  b.alarm = 2;
  if (b.workers.length && chance(st, 0.12)) {
    const wid = pick(st, b.workers), w = st.workers.find((x) => x.id === wid);
    if (w) {
      w.hp -= 12;
      if (st.night && st.night.active) st.night.injured[w.id] = 1;
      if (w.hp <= 0) killWorker(st, w, `Killed when the ${BUILDINGS[b.type].n.toLowerCase()} was overrun`);
    }
  }
  if (b.hp <= 0) {
    b.hp = 0;
    if (BUILDINGS[b.type].cat === 'trap' || b.type === 'tower' || b.type === 'spotlight' || b.type === 'turret') {
      if (b.type === 'tower') for (const sid of b.soldiers) { const s = st.soldiers.find((x) => x.id === sid); if (s) s.station = null; }
      st.base.buildings = st.base.buildings.filter((x) => x !== b);
      alert(st, 'r', `${BUILDINGS[b.type].n} destroyed`);
    } else {
      b.ruined = true;
      alert(st, 'r', `${BUILDINGS[b.type].n} has fallen`, 'Repair it in daylight');
      if (b.type === 'hq') st.over = { reason: 'Command was overrun.', day: Math.floor(st.time / 1440) + 1 };
    }
    touch(st);
  }
}
export function killWorker(st, w, cause) {
  if (w.job) { const b = bById(st, w.job); if (b) b.workers = b.workers.filter((x) => x !== w.id); }
  st.workers = st.workers.filter((x) => x !== w);
  st.graveyard.push({ name: w.name, cls: 'worker', lvl: 0, kills: 0, day: Math.floor(st.time / 1440) + 1, cause });
  st.stats.lost++;
  if (st.night && st.night.active) st.night.lost.push(w.name);
  moraleAll(st, -6);
  alert(st, 'r', `${w.name} died`, cause);
}

// ---------------------------------------------------------------- commands
function freeTileNear(G, pass, ti, taken) {
  const W = G.W, H = G.H, x0 = ti % W, y0 = (ti / W) | 0;
  for (let r = 0; r < 8; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
    const x = x0 + dx, y = y0 + dy;
    if (x < 0 || y < 0 || x >= W || y >= H) continue;
    const i = y * W + x;
    if (pass(i) && !taken.has(i)) return i;
  }
  return ti;
}
export function pathTo(st, A, s, goalTile, exact) {
  const G = gridFor(st, A), pass = unitPassFn(G);
  const start = tileOf(G, s.x, s.y);
  if (start < 0) return;
  const p = astar(G.W, G.H, pass, start, goalTile);
  let pts = [[s.x, s.y], ...p.map((i) => [(i % G.W) * T + T / 2, ((i / G.W) | 0) * T + T / 2])];
  if (exact && p.length && p[p.length - 1] === goalTile) pts[pts.length - 1] = exact;
  pts = smooth(G.W, (i) => pass(i) || i === goalTile, pts, T);
  s.path = pts.slice(1);
}
function innerOf(st, i) {
  const f = st.base.fence, wx = i % MAP_W, wy = (i / MAP_W) | 0;
  return wx === f.x0 ? idx(wx + 1, wy) : wx === f.x1 ? idx(wx - 1, wy) : wy === f.y0 ? idx(wx, wy + 1) : idx(wx, wy - 1);
}
function unstation(st, s) {
  if (!s.station) return;
  if (s.station.b) { const b = bById(st, s.station.b); if (b) b.soldiers = b.soldiers.filter((x) => x !== s.id); }
  if (s.station.k === 'wall') {
    // climb back down on the inside of the wall
    const here = Math.floor(s.y / T) * MAP_W + Math.floor(s.x / T), inner = innerOf(st, s.station.i);
    s.path = here === s.station.i ? [[(inner % MAP_W) * T + T / 2, ((inner / MAP_W) | 0) * T + T / 2]] : null;
  } else s.path = null;
  s.station = null;
}
export function cmdMove(st, ids, x, y) {
  const units = ids.map((id) => st.soldiers.find((s) => s.id === id)).filter((s) => s && s.arena && !s.leaving);
  if (!units.length) return;
  const A = st.arenas[units[0].arena], G = gridFor(st, A), pass = unitPassFn(G);
  const taken = new Set();
  const goal = tileOf(G, x, y);
  if (goal < 0) return;
  for (const s of units) {
    if (s.arena !== A.id) continue;
    unstation(st, s); s.focus = null; s.task = null; s.post = null; s.hunt = null; s.idleT = -15;
    const t = freeTileNear(G, pass, goal, taken); taken.add(t);
    pathTo(st, A, s, t, units.length === 1 && pass(goal) ? [x, y] : null);
    s.hold = { x: (t % G.W) * T + T / 2, y: ((t / G.W) | 0) * T + T / 2 };
  }
}
export function cmdFocus(st, ids, zid) {
  for (const id of ids) { const s = st.soldiers.find((x) => x.id === id); if (s) { s.focus = zid; s.post = null; s.hunt = null; } }
}
export function cmdStationWall(st, ids, wallTile) {
  const f = st.base.fence, walls = st.base.walls;
  // perimeter tiles sorted by distance from the tapped one
  const per = Object.keys(walls).map(Number).filter((i) => walls[i] > 0);
  const tx0 = wallTile % MAP_W, ty0 = (wallTile / MAP_W) | 0;
  per.sort((a, b) => (Math.abs(a % MAP_W - tx0) + Math.abs(((a / MAP_W) | 0) - ty0)) - (Math.abs(b % MAP_W - tx0) + Math.abs(((b / MAP_W) | 0) - ty0)));
  const used = new Set(st.soldiers.filter((s) => s.station && s.station.k === 'wall').map((s) => s.station.i));
  const A = st.arenas.base;
  let n = 0;
  for (const id of ids) {
    const s = st.soldiers.find((x) => x.id === id);
    if (!s || s.arena !== 'base' || s.leaving) continue;
    if (s.station && s.station.k === 'wall') used.delete(s.station.i);
    let pickT = -1;
    for (const i of per) { if (used.has(i)) continue; // keep one tile of spacing when possible
      if ((i % MAP_W - tx0) % 2 === 0 || (((i / MAP_W) | 0) - ty0) % 2 === 0) { pickT = i; break; } }
    if (pickT < 0) pickT = per.find((i) => !used.has(i)) ?? -1;
    if (pickT < 0) break;
    used.add(pickT); unstation(st, s);
    s.station = { k: 'wall', i: pickT }; s.focus = null; s.task = null; s.post = null; s.hunt = null; s.idleT = -15;
    // walk to the tile just inside the wall, then climb up: never route around the outside
    const wx = pickT % MAP_W, wy = (pickT / MAP_W) | 0;
    pathTo(st, A, s, innerOf(st, pickT), null);
    (s.path = s.path || []).push([wx * T + T / 2, wy * T + T / 2]);
    n++;
  }
  void f;
  return n;
}
export function towerSlots(b) { const d = BUILDINGS[b.type]; return d.soldierSlots ? d.soldierSlots[Math.max(0, b.lvl - 1)] : 0; }
export function stationSpot(b, k) {
  const cx = (b.x + b.w / 2) * T, cy = (b.y + b.h / 2) * T;
  if (b.type === 'yard') { const n = 6, col = k % 3, row = (k / 3) | 0; return [b.x * T + T * 0.9 + col * (b.w * T - T * 1.8) / 2, b.y * T + T * 1 + row * T * 1.2]; void n; }
  const off = [[-12, -12], [12, 12], [12, -12], [-12, 12]][k % 4];
  return [cx + off[0], cy + off[1]];
}
export function cmdStationBuilding(st, ids, b) {
  const A = st.arenas.base;
  if (b.lvl <= 0 || b.ruined) return 0;
  let n = 0;
  for (const id of ids) {
    const s = st.soldiers.find((x) => x.id === id);
    if (!s || s.arena !== 'base' || s.leaving) continue;
    if (b.soldiers.includes(s.id)) continue;
    if (b.soldiers.length >= towerSlots(b)) break;
    unstation(st, s);
    b.soldiers.push(s.id);
    s.station = { k: b.type === 'yard' ? 'yard' : 'tower', b: b.id }; s.focus = null; s.task = null; s.post = null; s.hunt = null; s.idleT = -15;
    const k = b.soldiers.length - 1, [sx, sy] = stationSpot(b, k);
    const goal = idx(Math.floor(sx / T), Math.floor(sy / T));
    pathTo(st, A, s, goal, [sx, sy]);
    n++;
  }
  return n;
}
export function cmdUnstation(st, ids) { for (const id of ids) { const s = st.soldiers.find((x) => x.id === id); if (s) { unstation(st, s); s.post = null; s.hunt = null; } } }

// Night prep helper: towers first, then walls on the warned side.
export function autoManWalls(st) {
  const free = st.soldiers.filter((s) => s.arena === 'base' && !s.leaving && (!s.station || s.station.k === 'yard'));
  // shooters take the towers, melee fighters hold the wall line
  const ranged = free.filter((s) => !stats(st, s).w.melee);
  let n = 0;
  for (const b of st.base.buildings.filter((b) => b.type === 'tower' && b.lvl > 0 && !b.ruined)) {
    while (ranged.length && b.soldiers.length < towerSlots(b)) { const s = ranged.shift(); free.splice(free.indexOf(s), 1); cmdStationBuilding(st, [s.id], b); n++; }
  }
  if (!free.length) return n;
  const f = st.base.fence, dir = st.night && st.night.revealed ? st.night.dir : 'E';
  const cx = (f.x0 + f.x1) >> 1, cy = (f.y0 + f.y1) >> 1;
  const target = dir === 'N' ? idx(cx, f.y0) : dir === 'S' ? idx(cx, f.y1) : dir === 'W' ? idx(f.x0, cy) : idx(f.x1, cy - 2);
  cmdStationWall(st, free.map((s) => s.id), target);
  return n + free.length;
}

// ---------------------------------------------------------------- abilities
export function useAbility(st, s, k, tgt) {
  const S = stats(st, s);
  if (!S.abilities.includes(k)) return 'Not available';
  if ((s.abCd[k] || 0) > 0) return 'Recharging';
  const A = st.arenas[s.arena];
  if (!A) return 'Not here';
  const D = ABILITIES[k];
  const exp = A.kind === 'raid' ? st.expeditions.find((e) => e.id === A.expId) : null;
  const take = (res, n) => { if (exp) { if ((exp.pack[res] || 0) < n) return false; exp.pack[res] -= n; return true; } if ((st.res[res] || 0) < n) return false; st.res[res] -= n; return true; };
  if (D.target === 'ground' && tgt) {
    const d = Math.hypot(tgt.x - s.x, tgt.y - s.y), max = k === 'flare' ? 340 : k === 'trap' ? 170 : 240;
    if (d > max) return 'Out of range';
  }
  switch (k) {
    case 'grenade': A.bombs.push({ x: tgt.x, y: tgt.y, t: 0.7, src: s.id, fx: s.x, fy: s.y }); fx(st, { k: 'throw', a: A.id, x: s.x, y: s.y, x1: tgt.x, y1: tgt.y, t: 0.7 }); break;
    case 'rage': s.buff.rage = 8; fx(st, { k: 'rage', a: A.id, x: s.x, y: s.y, t: 0.8 }); break;
    case 'suppress': s.buff.suppress = 6; break;
    case 'blast': {
      if (!take('ammo', 2)) return 'No ammo';
      for (const z of A.zombies) { const d = Math.hypot(z.x - s.x, z.y - s.y); if (d < 80 && z.hp > 0) { hurtZombie(st, A, z, 24 * S.dmgX, 'blast', s); push(st, A, z, (z.x - s.x) / (d || 1), (z.y - s.y) / (d || 1), 44); } }
      fx(st, { k: 'ring', a: A.id, x: s.x, y: s.y, r: 80, t: 0.4, c: '#ffd080' }); sfx(st, 'shotgun', s.x, s.y, A.id); addNoise(st, A, 8);
      break;
    }
    case 'headshot': {
      const z = A.zombies.find((q) => q.id === tgt?.zid && q.hp > 0);
      if (!z) return 'Pick a zombie';
      if (Math.hypot(z.x - s.x, z.y - s.y) > S.w.range * 1.25) return 'Out of range';
      if (!take('ammo', 1)) return 'No ammo';
      hurtZombie(st, A, z, ZOMBIES[z.t].boss ? 400 : z.hp + 999, 'pierce', s);
      fx(st, { k: 'tracer', a: A.id, x: s.x, y: s.y, x1: z.x, y1: z.y, t: 0.2, c: '#bfe6ff' }); sfx(st, 'sniper', s.x, s.y, A.id); addNoise(st, A, 7 * S.noiseX);
      break;
    }
    case 'heal': {
      const med = take('medicine', 1);
      const amt = 45 * (st.research.done.field_med ? 1.5 : 1) * (med ? 1 : 0.5);
      let cured = 0;
      for (const o of unitsIn(st, A)) {
        if (Math.hypot(o.x - s.x, o.y - s.y) > 95) continue;
        o.hp = Math.min(stats(st, o).maxHp, o.hp + amt);
        if (med && o.bite && biteEarly(st, o)) { o.bite = null; cured++; }
        fx(st, { k: 'heal', a: A.id, x: o.x, y: o.y, t: 0.9 });
      }
      if (cured) alert(st, 'g', `${s.name} cured ${cured === 1 ? 'a bite' : cured + ' bites'}`);
      break;
    }
    case 'trap': {
      if (!take('scrap', 5)) return 'Needs 5 scrap';
      if (A.kind === 'base') {
        const tx = Math.floor(tgt.x / T), ty = Math.floor(tgt.y / T);
        const why = placeCheck(st, 'spikes', tx, ty);
        if (why && why !== 'Must be outside the fence') { st.res.scrap += 5; return why; }
        const b = makeBuilding(st, 'spikes', tx, ty, 1); b.uses = 4 * (st.research.done.adv_traps ? 2 : 1);
      } else A.traps.push({ x: tgt.x, y: tgt.y, uses: 4 });
      break;
    }
    case 'flare': A.flares.push({ x: tgt.x, y: tgt.y, t: 25 }); sfx(st, 'flare', tgt.x, tgt.y, A.id); if (A.kind === 'raid') wakeNear(A, tgt.x, tgt.y, 220); break;
  }
  s.abCd[k] = D.cd;
  return null;
}

function addNoise(st, A, n) { if (A.kind === 'base') st.noise += n; else { A.noise = (A.noise || 0) + n; } }
function wakeNear(A, x, y, r) { for (const z of A.zombies) if (z.idle && SQ(z.x - x) + SQ(z.y - y) < r * r) { z.idle = false; z.wx = x; z.wy = y; } }
function push(st, A, z, dx, dy, d) {
  if (ZOMBIES[z.t].boss || z.t === 'brute') d *= 0.25;
  const G = gridFor(st, A), pass = zPassFn(st, A, G, false);
  const nx = z.x + dx * d, ny = z.y + dy * d;
  if (pass(tileOf(G, nx, ny))) { z.x = nx; z.y = ny; }
}

// ---------------------------------------------------------------- step
const tmp = [];
export function stepArena(st, A, dt) {
  const G = gridFor(st, A), units = unitsIn(st, A), dark = isDark(st);
  const isBase = A.kind === 'base';
  const zs = A.zombies;
  const hash = buildHash(zs);
  const L = dark ? lightsFor(st, A) : null;
  const fog = st.weather && st.weather.k === 'fog';
  const exp = !isBase ? st.expeditions.find((e) => e.id === A.expId) : null;
  const ammoPool = { get: () => (exp ? exp.pack.ammo : st.res.ammo), use: (n) => { if (exp) exp.pack.ammo = Math.max(0, exp.pack.ammo - n); else st.res.ammo = Math.max(0, st.res.ammo - n); } };
  const fuelPool = { get: () => (exp ? exp.pack.fuel || 0 : st.res.fuel), use: (n) => { if (exp) exp.pack.fuel = Math.max(0, (exp.pack.fuel || 0) - n); else st.res.fuel = Math.max(0, st.res.fuel - n); } };

  // ---- explosions, gas, flares
  A.blasts = (A.blasts || []).filter((b) => (b.t -= dt) > 0);
  for (const b of A.bombs) {
    b.t -= dt;
    if (b.t <= 0) {
      const src = st.soldiers.find((s) => s.id === b.src);
      for (const z of query(hash, b.x, b.y, 80, tmp).slice()) { const d = Math.hypot(z.x - b.x, z.y - b.y); if (d < 80 && z.hp > 0) hurtZombie(st, A, z, 75 * (1 - d / 160), 'blast', src); }
      fx(st, { k: 'boom', a: A.id, x: b.x, y: b.y, t: 0.6 }); sfx(st, 'boom', b.x, b.y, A.id); addNoise(st, A, 20);
      A.blasts.push({ x: b.x, y: b.y, t: 0.4 });
      if (!isBase) wakeNear(A, b.x, b.y, 400);
    }
  }
  A.bombs = A.bombs.filter((b) => b.t > 0);
  for (const g of A.gas) {
    g.t -= dt;
    for (const s of units) { if (s.station && s.station.k !== 'wall') continue; if (SQ(s.x - g.x) + SQ(s.y - g.y) < g.r * g.r && !stats(st, s).gas) hurtUnit(st, A, s, 9 * dt, null); }
  }
  A.gas = A.gas.filter((g) => g.t > 0);
  for (const f of A.flares) f.t -= dt;
  A.flares = A.flares.filter((f) => f.t > 0);

  // ---- soldiers
  const Scache = new Map();
  // zombies inside the fence: soldiers with nothing to shoot from their posts go after them
  const intruders = isBase ? zs.filter((z) => z.hp > 0 && inside(st, Math.floor(z.x / T), Math.floor(z.y / T))) : [];
  for (const s of units) {
    if (s.gone) continue;
    const S = stats(st, s); Scache.set(s.id, S);
    s.cd -= dt;
    for (const k in s.abCd) if (s.abCd[k] > 0) s.abCd[k] = Math.max(0, s.abCd[k] - dt);
    for (const k in s.buff) if (s.buff[k] > 0) s.buff[k] = Math.max(0, s.buff[k] - dt);
    if (s.hp > S.maxHp) s.hp = S.maxHp;
    // station validity
    if (s.station && s.station.k === 'wall' && !(st.base.walls[s.station.i] > 0)) { s.station = null; s.path = null; }
    if (s.station && s.station.b) { const b = bById(st, s.station.b); if (!b || b.ruined) s.station = null; }
    const elevated = s.station && !s.path && (s.station.k === 'wall' || s.station.k === 'tower');
    // movement
    if (s.path && s.path.length) {
      const [wx, wy] = s.path[0], dx = wx - s.x, dy = wy - s.y, d = Math.hypot(dx, dy), step = S.spd * dt;
      if (d <= step) { s.x = wx; s.y = wy; s.path.shift(); if (!s.path.length) s.path = null; }
      else { s.x += dx / d * step; s.y += dy / d * step; s.ang = Math.atan2(dy, dx); }
      if (!isBase || !inside(st, Math.floor(s.x / T), Math.floor(s.y / T))) s.stamina = Math.max(0, s.stamina - 0.25 * dt * S.stamX);
    }
    // leaving through the gate on an expedition
    if (s.leaving && !s.path) { s.arena = null; s.leaving = false; s.station = null; continue; }
    // targeting
    s.rt = (s.rt || 0) - dt;
    let tgt = s.focus != null ? zs.find((z) => z.id === s.focus && z.hp > 0) : null;
    if (s.focus != null && !tgt) s.focus = null;
    const range = S.w.range * (elevated && s.station.k === 'tower' ? 1.25 : 1) * (fog ? (elevated ? 0.75 : 0.85) : 1);
    if (!tgt) {
      if (s.rt <= 0 || !s.tgt || !zs.includes(s.tgt) || s.tgt.hp <= 0) {
        s.rt = 0.3;
        // fire discipline: hold fire on approaching zombies until they are well in range,
        // but anything inside the fence is engaged at full range
        const eff = S.w.melee ? range : range * (dark ? 0.75 : 0.92);
        let best = null, bd = Infinity;
        for (const z of query(hash, s.x, s.y, range, tmp)) {
          if (z.hp <= 0) continue;
          const d2 = SQ(z.x - s.x) + SQ(z.y - s.y);
          const lim = isBase && inside(st, Math.floor(z.x / T), Math.floor(z.y / T)) ? range : eff;
          if (d2 > lim * lim) continue;
          // prefer intruders, then the closest
          const score = d2 * (isBase && lim === range && !S.w.melee ? 0.25 : 1);
          if (score < bd) { bd = score; best = z; }
        }
        s.tgt = best;
      }
      tgt = s.tgt && s.tgt.hp > 0 ? s.tgt : null;
    }
    const stance = squadStance(st, s);
    const coward = s.traits.includes('coward') && s.hp < S.maxHp * 0.35;
    // intruder response: leave an idle post to clear the camp, then go back to it
    if (isBase && !s.leaving && !s.task && s.focus == null) {
      if (intruders.length && !tgt && stance !== 'retreat' && !coward && !(s.station && s.path)) {
        s.idleT = (s.idleT || 0) + dt;
        if (s.idleT > 2) {
          if (s.station) { if (s.station.k !== 'yard') s.post = { ...s.station }; unstation(st, s); s.repath = 0; }
          if ((s.repath = (s.repath || 0) - dt) <= 0) {
            s.repath = 1;
            let z = null, bd = Infinity;
            for (const q of intruders) { const d = SQ(q.x - s.x) + SQ(q.y - s.y); if (d < bd) { bd = d; z = q; } }
            const goal = freeTileNear(G, unitPassFn(G), tileOf(G, z.x, z.y), new Set());
            if (goal >= 0) { pathTo(st, A, s, goal); s.hunt = z.id; }
          }
        }
      } else {
        if (tgt || !intruders.length) s.idleT = Math.min(0, s.idleT || 0);
        if (!intruders.length) s.hunt = null;
        if (s.post && !intruders.length && !tgt && !s.path) {
          const p = s.post; s.post = null;
          if (p.k === 'wall' && st.base.walls[p.i] > 0) cmdStationWall(st, [s.id], p.i);
          else if (p.b) { const b = bById(st, p.b); if (b && !b.ruined && b.soldiers.length < towerSlots(b)) cmdStationBuilding(st, [s.id], b); }
        }
      }
    }
    if (s.idleT < 0) s.idleT = Math.min(0, s.idleT + dt);
    // retreat / coward: back off from close zombies
    if (!s.station && (stance === 'retreat' || coward) && !s.path) {
      const near = query(hash, s.x, s.y, 110, tmp).find((z) => z.hp > 0 && SQ(z.x - s.x) + SQ(z.y - s.y) < 110 * 110);
      if (near) {
        const home = isBase ? st.base.buildings.find((b) => b.type === 'hq') : null;
        if (home) pathTo(st, A, s, idx(home.x + 1, home.y + home.h), null);
        else { const dx = s.x - near.x, dy = s.y - near.y, d = Math.hypot(dx, dy) || 1; const gx = s.x + dx / d * 120, gy = s.y + dy / d * 120; const t = tileOf(G, gx, gy); if (t >= 0 && unitPassFn(G)(t)) pathTo(st, A, s, t); }
      }
    }
    // focus target out of range: walk toward it unless holding a post
    if (tgt && !s.station) {
      const d = Math.hypot(tgt.x - s.x, tgt.y - s.y);
      const want = S.w.melee ? S.w.range + ZOMBIES[tgt.t].r : range * 0.95;
      const sameSide = !isBase || inside(st, Math.floor(tgt.x / T), Math.floor(tgt.y / T)) === inside(st, Math.floor(s.x / T), Math.floor(s.y / T));
      if (d > want && (s.focus === tgt.id || ((stance === 'aggr' || S.w.melee || s.hunt != null) && sameSide))) {
        if (!s.path || (s.repath = (s.repath || 0) - dt) <= 0) { s.repath = 0.6; const t = tileOf(G, tgt.x, tgt.y); if (t >= 0) pathTo(st, A, s, t, [tgt.x, tgt.y]); }
      } else if ((s.focus === tgt.id || s.hunt != null) && s.path && d <= want) s.path = null;
    }
    // aggressive: chase anything within 280 px
    if (!tgt && !s.station && stance === 'aggr' && !s.path && !s.task) {
      const sIn = isBase && inside(st, Math.floor(s.x / T), Math.floor(s.y / T));
      const near = query(hash, s.x, s.y, 280, tmp).filter((z) => z.hp > 0 && (!isBase || inside(st, Math.floor(z.x / T), Math.floor(z.y / T)) === sIn)).sort((a, b) => SQ(a.x - s.x) + SQ(a.y - s.y) - SQ(b.x - s.x) - SQ(b.y - s.y))[0];
      if (near && (s.repath = (s.repath || 0) - dt) <= 0) { s.repath = 1; const t = tileOf(G, near.x, near.y); if (t >= 0) pathTo(st, A, s, t); }
    }
    // fire
    if (tgt && s.cd <= 0) {
      const d = Math.hypot(tgt.x - s.x, tgt.y - s.y);
      let w = S.w, melee = !!w.melee;
      const needAmmo = !melee && !w.fire && (w.ammo || 0) > 0;
      if (needAmmo && ammoPool.get() < w.ammo) {
        w = stats(st, { ...s, gear: { ...s.gear, weapon: null } }).w; melee = true; s.noAmmo = true;
        if (st.clock - (st.ammoWarn || -99) > 30) { st.ammoWarn = st.clock; alert(st, 'r', isBase ? 'OUT OF AMMO' : 'Raid squad is out of ammo', isBase ? 'Gunners are down to fists. Staff the Ammo Bench, use melee soldiers' : 'Fall back to the extraction zone'); }
      } else s.noAmmo = false;
      if (w.fire && fuelPool.get() < w.fuel) { w = stats(st, { ...s, gear: { ...s.gear, weapon: null } }).w; melee = true; s.noAmmo = true; }
      const reach = melee ? w.range + ZOMBIES[tgt.t].r : range;
      if (d <= reach) {
        s.ang = Math.atan2(tgt.y - s.y, tgt.x - s.x);
        s.cd = 1 / w.rate;
        let acc = w.acc;
        if (!melee) acc *= 1 - 0.35 * (d / range);
        if (elevated) acc *= 1.1;
        if (dark && !S.nv && !litAt(L, tgt.x, tgt.y)) acc *= 0.7;
        acc = Math.max(0.05, Math.min(0.98, acc));
        if (melee) {
          if (chance(st, acc)) hurtZombie(st, A, tgt, w.dmg, 'melee', s);
          fx(st, { k: 'swing', a: A.id, x: s.x, y: s.y, ang: s.ang, t: 0.18 });
          if (chance(st, 0.3)) sfx(st, 'melee', s.x, s.y, A.id, 0.5);
          // brawlers get bitten in close quarters
          if (s.cls === 'brawler' && !elevated && !ZOMBIES[tgt.t].boss && chance(st, 0.006 * (1 - S.bite))) { if (!s.bite) { giveBite(st, s, chance(st, 0.3)); if (!s.bite.hidden) alert(st, 'r', `${s.name} was bitten in close combat`); else st.flags.hiddenBite = s.id; } }
        } else if (w.fire) {
          fuelPool.use(w.fuel);
          for (const z of query(hash, s.x, s.y, w.range, tmp).slice()) {
            if (z.hp <= 0) continue;
            const dz = Math.hypot(z.x - s.x, z.y - s.y); if (dz > w.range) continue;
            let da = Math.atan2(z.y - s.y, z.x - s.x) - s.ang; da = Math.atan2(Math.sin(da), Math.cos(da));
            if (Math.abs(da) < 0.38) hurtZombie(st, A, z, w.dmg, 'fire', s);
          }
          fx(st, { k: 'flame', a: A.id, x: s.x, y: s.y, ang: s.ang, r: w.range, t: 0.2 });
          if (chance(st, 0.2)) sfx(st, 'flame', s.x, s.y, A.id, 0.6);
          addNoise(st, A, w.noise * 0.3);
        } else {
          ammoPool.use(w.ammo);
          st.stats.shots = (st.stats.shots || 0) + 1;
          const pellets = w.pellets || 1;
          let hits = 0;
          for (let p = 0; p < pellets; p++) {
            let victim = tgt;
            if (pellets > 1 && p > 1) { const near = query(hash, tgt.x, tgt.y, 34, tmp).filter((z) => z.hp > 0); if (near.length) victim = pick(st, near); }
            if (victim.hp > 0 && chance(st, acc)) {
              let dmg = w.dmg;
              if (w.head && chance(st, w.head) && !ZOMBIES[victim.t].boss) dmg *= 3;
              hurtZombie(st, A, victim, dmg, 'bullet', s); hits++; st.stats.hits = (st.stats.hits || 0) + 1;
              if (w.knock && victim.hp > 0) push(st, A, victim, Math.cos(s.ang), Math.sin(s.ang), w.knock / pellets);
            }
          }
          if (w.pierce) { // anti-materiel: punches through a line of zombies
            let n = w.pierce - 1;
            for (const z of query(hash, (s.x + tgt.x) / 2, (s.y + tgt.y) / 2, d, tmp).slice()) {
              if (n <= 0 || z === tgt || z.hp <= 0) continue;
              const t = ((z.x - s.x) * Math.cos(s.ang) + (z.y - s.y) * Math.sin(s.ang));
              const off = Math.abs(-(z.x - s.x) * Math.sin(s.ang) + (z.y - s.y) * Math.cos(s.ang));
              if (t > 0 && t < range && off < 14) { hurtZombie(st, A, z, w.dmg * 0.7, 'bullet', s); n--; }
            }
          }
          const miss = hits ? 0 : 1;
          fx(st, { k: 'tracer', a: A.id, x: s.x + Math.cos(s.ang) * 16, y: s.y + Math.sin(s.ang) * 16, x1: tgt.x + (miss ? randf(st, -18, 18) : 0), y1: tgt.y + (miss ? randf(st, -18, 18) : 0), t: 0.09, c: w.cat === 'sniper' ? '#cfe8ff' : null, pel: pellets > 1 });
          sfx(st, w.cat, s.x, s.y, A.id);
          addNoise(st, A, w.noise);
          if (!isBase) wakeNear(A, s.x, s.y, w.noise * 45);
        }
      }
    }
    // engineer: repairs walls and buildings nearby while idle
    if (isBase && s.cls === 'engineer' && !s.path && (!tgt || s.station)) engineerRepair(st, s, dt);
    // medic aura and field dressing
    if (s.cls === 'medic') for (const o of units) if (o !== s && SQ(o.x - s.x) + SQ(o.y - s.y) < 90 * 90) o.hp = Math.min((Scache.get(o.id) || stats(st, o)).maxHp, o.hp + 0.6 * dt);
    if (s.perks.includes('medtrained') && st.clock - s.lastHit > 6) s.hp = Math.min(S.maxHp, s.hp + dt);
    // loot search (raids)
    if (s.task && s.task.k === 'search' && !s.path) searchTick(st, A, s, S, dt);
  }
  // soldier separation (ground only)
  for (let i = 0; i < units.length; i++) {
    const a = units[i]; if (a.gone || a.station || !a.arena) continue;
    for (let j = i + 1; j < units.length; j++) {
      const b = units[j]; if (b.gone || b.station || !b.arena) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
      if (d2 < 324 && d2 > 0.01) { const d = Math.sqrt(d2), p = (18 - d) * 0.5; a.x -= dx / d * p * 0.5; a.y -= dy / d * p * 0.5; b.x += dx / d * p * 0.5; b.y += dy / d * p * 0.5; }
    }
  }

  // ---- turrets
  if (isBase) {
    for (const b of st.base.buildings) {
      if (b.type !== 'turret' || b.lvl <= 0 || !b.powered || b.ruined) continue;
      b.cd = (b.cd || 0) - dt;
      if (b.cd > 0 || st.res.ammo < 1) continue;
      const cx = (b.x + 0.5) * T, cy = (b.y + 0.5) * T, R = 270 + 30 * (b.lvl - 1);
      let best = null, bd = R * R;
      for (const z of query(hash, cx, cy, R, tmp)) { if (z.hp <= 0) continue; const d2 = SQ(z.x - cx) + SQ(z.y - cy); if (d2 < bd) { bd = d2; best = z; } }
      if (!best) continue;
      b.ang = Math.atan2(best.y - cy, best.x - cx);
      b.cd = 0.25;
      b.shots = (b.shots || 0) + 1; if (b.shots % 3 === 0) st.res.ammo = Math.max(0, st.res.ammo - 1);
      let acc = 0.6; if (dark && !litAt(L, best.x, best.y)) acc *= 0.6;
      if (chance(st, acc)) hurtZombie(st, A, best, 10 * (1 + 0.3 * (b.lvl - 1)), 'bullet', null);
      fx(st, { k: 'tracer', a: A.id, x: cx + Math.cos(b.ang) * 12, y: cy + Math.sin(b.ang) * 12, x1: best.x, y1: best.y, t: 0.07 });
      if (b.shots % 2 === 0) sfx(st, 'turret', cx, cy, A.id, 0.6);
      st.noise += 2;
    }
    // spotlights sweep toward the nearest zombie, or idle-sweep
    for (const b of st.base.buildings) {
      if (b.type !== 'spotlight' || b.lvl <= 0) continue;
      const cx = (b.x + 0.5) * T, cy = (b.y + 0.5) * T;
      let best = null, bd = 400 * 400;
      for (const z of query(hash, cx, cy, 400, tmp)) { const d2 = SQ(z.x - cx) + SQ(z.y - cy); if (d2 < bd) { bd = d2; best = z; } }
      const want = best ? Math.atan2(best.y - cy, best.x - cx) : (b.home ?? 0) + Math.sin(st.clock * 0.5 + b.id) * 0.9;
      let da = want - b.ang; da = Math.atan2(Math.sin(da), Math.cos(da));
      b.ang += Math.max(-1.6 * dt, Math.min(1.6 * dt, da));
    }
  }

  // ---- zombies
  const nightMul = dark ? NIGHT_SPEED : 1;
  let flow = null, flowC = null;
  if (isBase) { flow = baseFlow(st, false); flowC = st.base.wallTier === 0 ? baseFlow(st, true) : flow; }
  else flow = raidFlow(st, A, G, units);
  const passN = zPassFn(st, A, G, false), passC = zPassFn(st, A, G, isBase && st.base.wallTier === 0);
  const aggro = dark ? 260 : 160;
  const groundUnits = units.filter((s) => !s.gone && s.arena === A.id);
  for (const z of zs) {
    if (z.hp <= 0) continue;
    const Z = ZOMBIES[z.t];
    if (z.burn > 0) { z.burn -= dt; hurtZombie(st, A, z, 6 * dt, 'burnTick', null); if (z.hp <= 0) continue; }
    z.cd -= dt; if (z.buff > 0) z.buff -= dt;
    let spd = Z.spd * nightMul * (z.buff > 0 ? 1.4 : 1) * (z.slow > 0 ? 0.5 : 1) * (z.climb > 0 ? 0.4 : 1);
    z.slow = 0;
    const ti = tileOf(G, z.x, z.y);
    // traps
    if (isBase && ti >= 0 && G.occ[ti] === 5) {
      const b = bById(st, G.bmap[ti]);
      if (b && !Z.under && !Z.boss) {
        const adv = st.research.done.adv_traps ? 2 : 1;
        if (b.type === 'spikes' && z.trap !== ti) { z.trap = ti; hurtZombie(st, A, z, 30 * adv, 'trap', null); b.uses--; fx(st, { k: 'hit', a: A.id, x: z.x, y: z.y, t: 0.25 }); if (b.uses <= 0) { st.base.buildings = st.base.buildings.filter((x) => x !== b); touch(st); } }
        if (b.type === 'wire') { z.slow = 1; hurtZombie(st, A, z, 4 * adv * dt, 'trap', null); b.uses -= dt; if (b.uses <= 0) { st.base.buildings = st.base.buildings.filter((x) => x !== b); touch(st); } }
        if (z.hp <= 0) continue;
      }
    }
    if (!isBase && A.traps.length && !Z.under) for (const tr of A.traps) if (tr.uses > 0 && SQ(tr.x - z.x) + SQ(tr.y - z.y) < 300 && z.trap !== tr) { z.trap = tr; tr.uses--; hurtZombie(st, A, z, 30, 'trap', null); }
    if (isBase && dark) for (const b of st.base.buildings) if (b.type === 'barrel' && b.lit && SQ((b.x + 0.5) * T - z.x) + SQ((b.y + 0.5) * T - z.y) < 46 * 46) hurtZombie(st, A, z, 10 * dt, 'fire', null);
    if (z.hp <= 0) continue;
    // specials
    if (Z.scream) { z.sx -= dt; if (z.sx <= 0) { z.sx = 7; for (const o of query(hash, z.x, z.y, 230, tmp)) o.buff = 6; fx(st, { k: 'ring', a: A.id, x: z.x, y: z.y, r: 230, t: 0.7, c: '#ff4a3a' }); sfx(st, 'scream', z.x, z.y, A.id); if (isBase && st.night && st.night.active && st.night.called < 24 && chance(st, 0.35)) { st.night.called += 2; for (let k = 0; k < 2; k++) edgeSpawn(st, A, 'shambler', st.night.dir); } if (!isBase) wakeNear(A, z.x, z.y, 300); } }
    if (Z.boss) { z.sx -= dt; if (z.sx <= 0) { z.sx = 8; for (let k = 0; k < 2; k++) { const a = rand(st) * 6.28; const c = spawnZombie(st, A, 'crawler', z.x + Math.cos(a) * 40, z.y + Math.sin(a) * 40); if (!passN(tileOf(G, c.x, c.y))) { c.x = z.x; c.y = z.y; } } } }
    // fleeing at dawn
    if (z.flee) {
      const ex = z.x < G.W * T / 2 ? -40 : G.W * T + 40, ey = z.y;
      moveZ(z, ex, ey, spd * dt, G, passN, true);
      if (z.x < -20 || z.x > G.W * T + 20 || (z.fleeT = (z.fleeT || 0) + dt) > 60) z.hp = 0, z.gone = true;
      continue;
    }
    if (z.idle) { // raid zombies shuffle around until something wakes them
      z.wt -= dt;
      if (z.wt <= 0) { z.wt = randf(st, 2, 5); z.tx = z.wx + randf(st, -60, 60); z.ty = z.wy + randf(st, -60, 60); }
      if (z.tx != null) moveZ(z, z.tx, z.ty, spd * 0.35 * dt, G, passN, false);
      for (const s of groundUnits) if (SQ(s.x - z.x) + SQ(s.y - z.y) < SQ(dark ? 150 : 120)) { z.idle = false; break; }
      continue;
    }
    // pick a soldier to chase
    let tgt = null, td = aggro * aggro;
    const zin = isBase && ti >= 0 && inside(st, ti % MAP_W, (ti / MAP_W) | 0);
    for (const s of groundUnits) {
      const onWall = s.station && !s.path && (s.station.k === 'wall' || s.station.k === 'tower');
      if (onWall && !(Z.climb && s.station.k === 'wall' && st.base.wallTier === 0)) continue;
      if (isBase && !onWall) { const st2 = tileOf(G, s.x, s.y); if (st2 < 0 || inside(st, st2 % MAP_W, (st2 / MAP_W) | 0) !== zin) continue; }
      const d2 = SQ(s.x - z.x) + SQ(s.y - z.y);
      if (d2 < td) { td = d2; tgt = s; }
    }
    const climbWood = Z.climb && isBase && st.base.wallTier === 0;
    const pass = climbWood ? passC : passN;
    if (tgt) {
      const d = Math.sqrt(td);
      z.ang = Math.atan2(tgt.y - z.y, tgt.x - z.x);
      if (d <= Z.r + 14) { if (z.cd <= 0) { z.cd = 1; hurtUnit(st, A, tgt, Z.dmg * zHpMultDmg(st), z); sfx(st, 'bite', z.x, z.y, A.id, 0.5); } continue; }
      if (z.stuck < 1.5 && moveZ(z, tgt.x, tgt.y, spd * dt, G, pass, false)) { z.stuck = Math.max(0, z.stuck - dt); continue; }
      z.stuck += dt; if (z.stuck > 3) z.stuck = 0; // blocked: fall through to the flow field for a while
    }
    // daytime stragglers circle the fence instead of tearing it down
    if (z.wander && isBase && !dark) {
      z.wt -= dt;
      if (z.wt <= 0 || z.tx == null) {
        z.wt = randf(st, 8, 16);
        const f = st.base.fence, side = pick(st, ['N', 'E', 'S', 'W']), u = rand(st);
        z.tx = (side === 'W' ? f.x0 - 3 : side === 'E' ? f.x1 + 3 : f.x0 + (f.x1 - f.x0) * u) * T;
        z.ty = (side === 'N' ? f.y0 - 3 : side === 'S' ? f.y1 + 3 : f.y0 + (f.y1 - f.y0) * u) * T;
      }
      moveZ(z, z.tx, z.ty, spd * 0.6 * dt, G, passN, false);
      continue;
    }
    // follow the flow field
    const F = climbWood ? flowC : flow;
    if (!F || ti < 0) { moveZ(z, G.W * T / 2, G.H * T / 2, spd * dt, G, pass, true); continue; }
    if (z.climb > 0) z.climb -= dt;
    const cx = ti % G.W, cy = (ti / G.W) | 0;
    let best = -1, bd = F[ti];
    for (let k = 0; k < 8; k++) {
      const nx = cx + NB_DX[k], ny = cy + NB_DY[k];
      if (nx < 0 || ny < 0 || nx >= G.W || ny >= G.H) continue;
      const n = ny * G.W + nx;
      if (k >= 4 && (!pass(cy * G.W + nx) || !pass(ny * G.W + cx))) continue;
      if (F[n] < bd) { bd = F[n]; best = n; }
    }
    if (best < 0) { if (F[ti] === Infinity) moveZ(z, G.W * T / 2, G.H * T / 2, spd * dt, G, pass, true); continue; }
    const o = G.occ[best];
    if (isBase && o === 1) { // attack a building
      const b = bById(st, G.bmap[best]);
      z.ang = Math.atan2(((best / G.W) | 0) * T + 16 - z.y, (best % G.W) * T + 16 - z.x);
      if (b && z.cd <= 0) { z.cd = 1; hurtBuilding(st, b, Z.wall * 0.8 * zHpMultDmg(st)); sfx(st, 'smash', z.x, z.y, A.id, 0.4); }
      continue;
    }
    if (isBase && (o === 2 && !climbWood || o === 3 && !st.base.gate.open && st.base.gate.hp > 0)) {
      z.ang = Math.atan2(((best / G.W) | 0) * T + 16 - z.y, (best % G.W) * T + 16 - z.x);
      if (z.cd <= 0) {
        z.cd = 1;
        const dmg = Z.wall * zHpMultDmg(st);
        if (o === 2) { st.base.walls[best] -= dmg; if (st.base.walls[best] <= 0) { st.base.walls[best] = 0; touch(st); breachAlert(st, best); } }
        else { st.base.gate.hp -= dmg; if (st.base.gate.hp <= 0) { st.base.gate.hp = 0; touch(st); alert(st, 'r', 'The gate is down!', 'Zombies are pouring in'); } }
        st.base.flowDirty = true;
        fx(st, { k: 'chip', a: A.id, x: (best % G.W) * T + 16, y: ((best / G.W) | 0) * T + 16, t: 0.3 });
        if (chance(st, 0.25)) sfx(st, 'smash', z.x, z.y, A.id, 0.4);
      }
      continue;
    }
    if (o === 2 && climbWood && G.occ[ti] !== 2) z.climb = 1.5;
    const gx = (best % G.W) * T + T / 2, gy = ((best / G.W) | 0) * T + T / 2;
    moveZ(z, gx, gy, spd * dt, G, pass, false);
  }
  // separation
  for (const z of zs) {
    if (z.hp <= 0) continue;
    const r = ZOMBIES[z.t].r;
    for (const o of query(hash, z.x, z.y, 40, tmp)) {
      if (o === z || o.hp <= 0 || o.id < z.id) continue;
      const dx = o.x - z.x, dy = o.y - z.y, d2 = dx * dx + dy * dy, rr = (r + ZOMBIES[o.t].r) * 0.75;
      if (d2 < rr * rr && d2 > 0.01) {
        const d = Math.sqrt(d2), p = (rr - d) * 0.5, ux = dx / d, uy = dy / d;
        const ta = tileOf(G, z.x, z.y), tb = tileOf(G, o.x, o.y);
        const na = tileOf(G, z.x - ux * p, z.y - uy * p), nb = tileOf(G, o.x + ux * p, o.y + uy * p);
        if (na === ta || passN(na)) { z.x -= ux * p; z.y -= uy * p; }
        if (nb === tb || passN(nb)) { o.x += ux * p; o.y += uy * p; }
      }
    }
  }
  A.zombies = zs.filter((z) => z.hp > 0);
  // decoys
  if (isBase) for (const b of st.base.buildings) {
    if (b.type !== 'decoy' || b.lvl <= 0) continue;
    if (b.active > 0) { b.active -= dt; if (b.active <= 0) { b.active = 0; st.base.flowDirty = true; } }
    else if (b.uses > 0 && dark && A.zombies.length) {
      const cx = (b.x + 0.5) * T, cy = (b.y + 0.5) * T;
      if (query(hash, cx, cy, 360, tmp).some((z) => z.hp > 0 && SQ(z.x - cx) + SQ(z.y - cy) < 360 * 360)) { b.active = 40; b.uses = 0; st.base.flowDirty = true; alert(st, 'b', 'Noise decoy triggered', 'Zombies are drawn to it for 40 seconds'); sfx(st, 'siren', cx, cy, 'base', 0.5); }
    }
  }
}
function zHpMultDmg(st) { const d = Math.floor(st.time / 1440) + 1; return 1 + Math.max(0, d - 15) * 0.02; }
function breachAlert(st, i) {
  if (st.clock - (st.lastBreach || -99) < 15) return;
  st.lastBreach = st.clock;
  const f = st.base.fence, x = i % MAP_W, y = (i / MAP_W) | 0;
  const side = y === f.y0 ? 'north' : y === f.y1 ? 'south' : x === f.x0 ? 'west' : 'east';
  alert(st, 'r', `Breach in the ${side} wall!`, 'Send soldiers to plug it');
  if (st.night && st.night.active) st.night.breaches++;
}

function moveZ(z, tx, ty, step, G, pass, free) {
  const dx = tx - z.x, dy = ty - z.y, d = Math.hypot(dx, dy);
  if (d < 0.5) return true;
  const s = Math.min(step, d), ux = dx / d, uy = dy / d;
  z.ang = Math.atan2(dy, dx);
  const nx = z.x + ux * s, ny = z.y + uy * s;
  const ok = (x, y) => { const i = tileOf(G, x, y); return free && i < 0 ? true : pass(i); };
  if (ok(nx, ny)) { z.x = nx; z.y = ny; return true; }
  if (ok(nx, z.y)) { z.x = nx; return true; }
  if (ok(z.x, ny)) { z.y = ny; return true; }
  return false;
}

// spawn just outside the map edge on a side (N/E/S/W)
export function edgeSpawn(st, A, t, dir, o) {
  const G = gridFor(st, A), Wp = G.W * T, Hp = G.H * T;
  const pass = zPassFn(st, A, G, false);
  for (let k = 0; k < 20; k++) {
    const u = 0.5 + randf(st, -0.38, 0.38);
    let x, y;
    if (dir === 'N') { x = Wp * u; y = 8; } else if (dir === 'S') { x = Wp * u; y = Hp - 8; } else if (dir === 'W') { x = 8; y = Hp * u; } else { x = Wp - 8; y = Hp * u; }
    if (pass(tileOf(G, x, y))) return spawnZombie(st, A, t, x, y, o);
  }
  return spawnZombie(st, A, t, dir === 'W' ? 8 : Wp - 8, Hp / 2, o);
}

function raidFlow(st, A, G, units) {
  const c = G;
  if (c.flow && st.clock - c.flowT < 1) return c.flow;
  const src = [];
  for (const s of units) { const i = tileOf(G, s.x, s.y); if (i >= 0) src.push([i, 0]); }
  if (!src.length) return null;
  c.flow = flowField(G.W, G.H, (i) => (G.occ[i] === 0 ? 1 : Infinity), src);
  c.flowT = st.clock;
  return c.flow;
}

function squadStance(st, s) { const q = s.squad != null ? st.squads.find((x) => x.id === s.squad) : null; return q ? q.stance : s.stance || 'hold'; }

function engineerRepair(st, s, dt) {
  const tx = Math.floor(s.x / T), ty = Math.floor(s.y / T), mx = wallMaxHp(st);
  const tier = WALL_TIERS[st.base.wallTier], res = tier.repair.wood ? 'wood' : 'scrap';
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const i = idx(tx + dx, ty + dy);
    if (st.base.walls[i] != null && st.base.walls[i] < mx && st.res[res] >= 0.05) {
      const was = st.base.walls[i];
      const amt = Math.min(mx - st.base.walls[i], 10 * dt);
      st.base.walls[i] += amt; st.res[res] -= amt / 25;
      if (was <= 0 && st.base.walls[i] > 0) touch(st);
      if (chance(st, dt * 2)) fx(st, { k: 'spark', a: 'base', x: (i % MAP_W) * T + 16, y: ((i / MAP_W) | 0) * T + 16, t: 0.3 });
      return;
    }
  }
  const g = gateTiles(st);
  if (g.some((i) => Math.abs(i % MAP_W - tx) <= 2 && Math.abs(((i / MAP_W) | 0) - ty) <= 2) && st.base.gate.hp < gateMaxHp(st) && st.res[res] >= 0.05) {
    const was = st.base.gate.hp;
    const amt = Math.min(gateMaxHp(st) - st.base.gate.hp, 10 * dt); st.base.gate.hp += amt; st.res[res] -= amt / 25;
    if (was <= 0) touch(st);
  }
}

// ---------------------------------------------------------------- raid looting
export function searchTick(st, A, s, S, dt) {
  const c = A.loot.find((l) => l.id === s.task.id);
  if (!c || c.done) { s.task = null; return; }
  if (Math.hypot(c.x - s.x, c.y - s.y) > 56) { s.task = null; return; }
  c.prog += dt * S.loot;
  if (c.prog >= c.need) {
    c.done = true; s.task = null;
    const e = st.expeditions.find((x) => x.id === A.expId);
    if (!e) return;
    const loc = st.world.locs.find((l) => l.id === e.loc);
    const mult = 1.6 * (st.research.done.scavenging ? 1.2 : 1) * (0.4 + 0.6 * (loc ? loc.loot / 100 : 1)) * c.size;
    const res = rollRes(st, loc ? loc.type : 'residential', mult);
    addBag(e.bag, res);
    let got = Object.entries(res).map(([k, v]) => `${v} ${k}`).join(', ');
    if (c.gear || chance(st, 0.18 * S.loot)) {
      const g = rollGear(st, loc ? loc.type : 'residential', loc ? loc.danger : 2, s.traits.includes('lucky') ? 1.4 : 1);
      e.bag.items.push(g);
      got += (got ? ', ' : '') + ITEMS[g.k].n;
    }
    if (loc) loc.loot = Math.max(0, loc.loot - 3);
    fx(st, { k: 'text', a: A.id, x: c.x, y: c.y - 10, txt: got || 'Empty', t: 2.2 });
    sfx(st, 'loot', c.x, c.y, A.id, 0.7);
    if (bagWeight(e.bag) > e.capacity) alert(st, '', 'Squad is overloaded', 'Extra loot will be left behind');
  }
}
export function cmdSearch(st, ids, lootId) {
  const s = st.soldiers.find((x) => x.id === ids[0]);
  if (!s || !s.arena) return;
  const A = st.arenas[s.arena], c = A.loot.find((l) => l.id === lootId);
  if (!c || c.done) return;
  const G = gridFor(st, A);
  const goal = freeTileNear(G, unitPassFn(G), tileOf(G, c.x, c.y), new Set());
  s.focus = null; s.station = null;
  pathTo(st, A, s, goal);
  s.task = { k: 'search', id: lootId };
}
