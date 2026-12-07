// Manual raids: a generated map of the location that the player controls in real time.
import { T, LOC_TYPES } from './data.js';
import { rand, randi, randf, chance, pick } from './rng.js';
import { nid } from './people.js';
import { alert } from './log.js';
import { spawnZombie, edgeSpawn, gridFor, unitsIn, isDark } from './combat.js';
import { weighted } from './rng.js';
import { ZOMBIE_WEIGHTS } from './data.js';

export const RW = 46, RH = 30;

// layout helpers ----------------------------------------------------------
function room(L, x, y, w, h, doors, o = {}) {
  // walls around the edge, door tiles left open. doors: [[x,y], ...] in absolute tiles
  const isDoor = (tx, ty) => doors.some(([dx, dy]) => dx === tx && dy === ty);
  for (let i = x; i < x + w; i++) for (const j of [y, y + h - 1]) if (!isDoor(i, j)) L.blocks.push({ x: i, y: j, w: 1, h: 1, k: 'wall', mat: o.mat });
  for (let j = y + 1; j < y + h - 1; j++) for (const i of [x, x + w - 1]) if (!isDoor(i, j)) L.blocks.push({ x: i, y: j, w: 1, h: 1, k: 'wall', mat: o.mat });
  L.floors.push({ x, y, w, h, k: o.floor || 'tile', roof: o.roof, name: o.name });
}
const blk = (L, x, y, w, h, k, o = {}) => L.blocks.push({ x, y, w, h, k, ...o });
const deco = (L, k, x, y, o = {}) => L.decor.push({ k, x, y, ...o });
const box = (L, x, y, kind, o = {}) => L.loot.push({ x: (x + 0.5) * T, y: (y + 0.5) * T, kind, ...o });

function layout(st, type) {
  const L = { blocks: [], floors: [], decor: [], loot: [], ground: 'asphalt' };
  const R = () => rand(st);
  switch (type) {
    case 'gas': {
      L.ground = 'asphalt';
      deco(L, 'road', 0, 23, { w: RW, h: 5 });
      deco(L, 'canopy', 14, 7, { w: 14, h: 9 });
      for (const [px, py] of [[17, 10], [21, 10], [25, 10], [17, 13], [21, 13], [25, 13]]) blk(L, px, py, 1, 1, 'pump');
      room(L, 31, 4, 11, 8, [[31, 8], [36, 11]], { floor: 'tile', name: 'Shop', roof: '#7a4a3a' });
      blk(L, 33, 6, 1, 4, 'shelf'); blk(L, 36, 6, 1, 4, 'shelf'); blk(L, 39, 5, 2, 1, 'counter');
      box(L, 34, 6, 'shelf'); box(L, 37, 8, 'shelf'); box(L, 40, 7, 'register'); box(L, 39, 10, 'locker', { gear: chance(st, 0.4) });
      blk(L, 35, 15, 3, 2, 'tank'); box(L, 34, 16, 'crate');
      for (const [cx, cy, a] of [[9, 12, 0], [12, 18, 1.4], [30, 18, 0.2], [41, 17, 1.6]]) { blk(L, cx, cy, 2, 1, 'car', { a, col: pick(st, ['#6d3b2e', '#4c5a63', '#7a6a4a', '#3f4a3a', '#5a5f70']) }); box(L, cx, cy + 1, 'car'); }
      deco(L, 'sign', 12, 5);
      break;
    }
    case 'supermarket': {
      L.ground = 'asphalt';
      room(L, 18, 3, 24, 16, [[18, 9], [18, 10], [30, 18], [31, 18]], { floor: 'tile', name: 'Market', roof: '#6a6e72' });
      for (let i = 0; i < 5; i++) { blk(L, 21 + i * 4, 6, 1, 8, 'shelf'); box(L, 22 + i * 4, 7 + (i % 3) * 2, 'shelf'); }
      blk(L, 21, 16, 6, 1, 'counter'); box(L, 24, 15, 'register');
      room(L, 36, 4, 5, 5, [[36, 6]], { floor: 'concrete', name: 'Stockroom' }); box(L, 38, 5, 'crate'); box(L, 39, 7, 'crate', { gear: chance(st, 0.3) });
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) if (R() < 0.45) blk(L, 4 + c * 3, 5 + r * 6, 2, 1, 'car', { a: 0, col: pick(st, ['#6d3b2e', '#4c5a63', '#7a6a4a', '#5a5f70', '#8a8478']) });
      for (const [x, y] of [[6, 22], [12, 25], [24, 23]]) box(L, x, y, 'car');
      deco(L, 'lines', 2, 3, { w: 14, h: 18 }); deco(L, 'carts', 15, 20);
      break;
    }
    case 'hospital': {
      L.ground = 'asphalt';
      room(L, 14, 2, 28, 22, [[14, 12], [14, 13], [27, 23], [28, 23]], { floor: 'white', name: 'Hospital', roof: '#b5b0a4' });
      // corridors / wards
      for (const [x0, doorY] of [[20, 8], [26, 8], [32, 8]]) { for (let y = 3; y < 11; y++) if (y !== doorY) blk(L, x0, y, 1, 1, 'wall'); }
      for (let x = 15; x < 41; x++) if (x % 6 !== 3) blk(L, x, 11, 1, 1, 'wall');
      for (let i = 0; i < 4; i++) { blk(L, 16 + i * 6, 4, 2, 1, 'bed'); box(L, 17 + i * 6, 6, 'cabinet', { gear: chance(st, 0.25) }); }
      for (let i = 0; i < 3; i++) { blk(L, 17 + i * 8, 16, 2, 1, 'bed'); blk(L, 17 + i * 8, 19, 2, 1, 'bed'); box(L, 19 + i * 8, 17, 'cabinet'); }
      box(L, 38, 20, 'locker', { gear: true }); box(L, 38, 14, 'crate');
      blk(L, 5, 8, 3, 2, 'ambulance'); box(L, 6, 10, 'car', { gear: chance(st, 0.5) });
      deco(L, 'helipad', 4, 17);
      break;
    }
    case 'police': {
      L.ground = 'asphalt';
      room(L, 20, 4, 20, 14, [[20, 10], [20, 11], [30, 17]], { floor: 'concrete', name: 'Precinct', roof: '#4a5568' });
      for (let y = 5; y < 17; y++) if (y !== 8 && y !== 14) blk(L, 30, y, 1, 1, 'wall');
      room(L, 31, 5, 8, 5, [[31, 7]], { floor: 'concrete', name: 'Armory', mat: 'metal' });
      box(L, 34, 6, 'locker', { gear: true }); box(L, 36, 7, 'locker', { gear: true }); box(L, 33, 8, 'crate');
      for (let i = 0; i < 3; i++) { blk(L, 22 + i * 3, 7, 2, 1, 'desk'); box(L, 23 + i * 3, 8, 'cabinet'); }
      for (let i = 0; i < 3; i++) blk(L, 32 + i * 2, 13, 1, 3, 'cell');
      box(L, 25, 14, 'locker', { gear: chance(st, 0.5) });
      for (const [x, y] of [[6, 6], [6, 12], [11, 6], [11, 12]]) { if (R() < 0.75) { blk(L, x, y, 2, 1, 'car', { a: 0, col: '#1e2a3a', police: 1 }); box(L, x, y + 1, 'car', { gear: chance(st, 0.2) }); } }
      for (let x = 4; x < 16; x += 3) blk(L, x, 20, 2, 1, 'barrier');
      break;
    }
    case 'hardware': {
      L.ground = 'asphalt';
      room(L, 22, 3, 20, 12, [[22, 8], [22, 9], [31, 14]], { floor: 'concrete', name: 'Store', roof: '#7a6a4a' });
      for (let i = 0; i < 4; i++) { blk(L, 25 + i * 4, 5, 1, 7, 'shelf'); box(L, 26 + i * 4, 7 + (i % 2) * 2, 'shelf', { gear: chance(st, 0.18) }); }
      blk(L, 38, 12, 3, 1, 'counter'); box(L, 39, 11, 'register');
      for (let i = 0; i < 4; i++) { blk(L, 24 + i * 4, 19, 3, 2, 'lumber'); box(L, 25 + i * 4, 21, 'crate'); }
      blk(L, 8, 8, 3, 2, 'truck'); box(L, 9, 10, 'car');
      deco(L, 'fence', 22, 17, { w: 20 });
      break;
    }
    case 'farm': {
      L.ground = 'grass';
      deco(L, 'field', 3, 3, { w: 14, h: 22 });
      room(L, 22, 4, 12, 9, [[27, 12], [28, 12]], { floor: 'hay', name: 'Barn', roof: '#8a3a2a' });
      for (let i = 0; i < 3; i++) { blk(L, 24 + i * 3, 6, 2, 2, 'hay'); }
      box(L, 32, 6, 'crate', { gear: chance(st, 0.35) }); box(L, 25, 10, 'crate');
      room(L, 36, 16, 8, 7, [[36, 19]], { floor: 'wood', name: 'Farmhouse', roof: '#5a4a3a' });
      box(L, 38, 18, 'cabinet', { gear: chance(st, 0.4) }); box(L, 41, 20, 'cabinet');
      blk(L, 37, 5, 2, 2, 'silo'); blk(L, 40, 5, 2, 2, 'silo');
      blk(L, 24, 18, 3, 2, 'tractor'); box(L, 23, 20, 'car');
      deco(L, 'pond', 28, 22);
      break;
    }
    case 'military': {
      L.ground = 'dirt';
      for (let y = 2; y < 28; y++) if (y < 12 || y > 17) blk(L, 12, y, 1, 1, 'sandbag');
      for (let x = 13; x < 44; x++) if (x % 7 !== 2) blk(L, x, 2, 1, 1, 'sandbag');
      for (const [x, y] of [[16, 5], [24, 5], [32, 5], [16, 20], [24, 20]]) { blk(L, x, y, 5, 3, 'tent'); box(L, x + 2, y + 3, 'locker', { gear: true }); }
      for (const [x, y] of [[34, 14], [38, 14], [34, 20]]) { blk(L, x, y, 3, 2, 'container'); box(L, x + 1, y + 2, 'crate', { gear: chance(st, 0.7) }); }
      blk(L, 40, 22, 4, 2, 'truck', { col: '#4a5a32' }); box(L, 41, 24, 'car', { gear: true });
      blk(L, 28, 13, 2, 2, 'tower');
      for (let x = 2; x < 11; x += 3) blk(L, x, 14, 2, 1, 'barrier');
      break;
    }
    case 'drop': {
      L.ground = 'grass';
      deco(L, 'chute', 20, 10);
      for (const [x, y] of [[21, 13], [24, 15], [19, 16], [26, 12]]) { blk(L, x, y, 2, 1, 'crate'); box(L, x, y + 1, 'crate', { gear: true }); }
      for (let i = 0; i < 8; i++) deco(L, 'tree', randi(st, 3, 43), randi(st, 2, 27));
      break;
    }
    default: { // residential
      L.ground = 'grass';
      deco(L, 'road', 0, 13, { w: RW, h: 4 });
      const houses = [[6, 3], [16, 3], [26, 3], [36, 3], [6, 19], [16, 19], [26, 19], [36, 19]];
      for (const [x, y] of houses) {
        if (R() < 0.15) continue;
        const top = y < 13, door = top ? [x + 3, y + 6] : [x + 3, y];
        room(L, x, y, 7, 7, [door], { floor: 'wood', name: 'House', roof: pick(st, ['#6e4a3a', '#5a5a62', '#7a3f2e', '#4f5a4a', '#8a7a5a']) });
        box(L, x + 2, y + 2, 'cabinet', { gear: chance(st, 0.22) }); box(L, x + 4, y + 4, 'fridge');
        blk(L, x + 1, y + 4, 2, 1, 'sofa');
      }
      for (const [x, y] of [[3, 14], [20, 15], [33, 14]]) { blk(L, x, y, 2, 1, 'car', { a: 0, col: pick(st, ['#6d3b2e', '#4c5a63', '#7a6a4a', '#3f4a3a']) }); box(L, x + 1, y + 1, 'car'); }
      for (let i = 0; i < 6; i++) deco(L, 'tree', randi(st, 2, 44), pick(st, [1, 11, 18, 28]));
    }
  }
  return L;
}

export function createRaidArena(st, e, l) {
  const L = layout(st, l.type);
  const A = {
    id: 'raid:' + e.id, kind: 'raid', W: RW, H: RH, ver: 1, expId: e.id, loc: l.id, type: l.type,
    zombies: [], gas: [], flares: [], bombs: [], blasts: [], traps: [], noise: 0, kills: 0, spawnT: 30,
    blocks: L.blocks, floors: L.floors, decor: L.decor, ground: L.ground,
    exit: { x: 2.5 * T, y: (RH / 2) * T, r: 3.2 * T },
    loot: L.loot.map((c) => ({ id: nid(st), x: c.x, y: c.y, kind: c.kind, gear: !!c.gear, need: randf(st, 2.5, 5.5) * (c.kind === 'locker' ? 1.3 : 1), size: randf(st, 0.6, 1.3), prog: 0, done: false })),
  };
  // remove loot whose tile is blocked
  st.arenas[A.id] = A;
  const G = gridFor(st, A);
  A.loot = A.loot.filter((c) => G.occ[Math.floor(c.y / T) * RW + Math.floor(c.x / T)] !== 4);
  // zombies
  const day = Math.floor(st.time / 1440) + 1;
  const n = Math.round(4 + l.danger * 3 + l.infest / 12 + day * 0.25);
  const W = ZOMBIE_WEIGHTS(day).filter(([k]) => k !== 'screamer' || l.danger >= 3);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 30; k++) {
      const x = randf(st, 10, RW - 2) * T, y = randf(st, 2, RH - 2) * T;
      if (G.occ[Math.floor(y / T) * RW + Math.floor(x / T)] !== 0) continue;
      spawnZombie(st, A, weighted(st, W), x, y, { idle: true });
      break;
    }
  }
  if (l.danger >= 5 && chance(st, 0.6)) spawnZombie(st, A, 'brute', 30 * T, 12 * T, { idle: true });
  // squad at the entry
  const members = e.members.map((id) => st.soldiers.find((s) => s.id === id)).filter(Boolean);
  members.forEach((s, i) => {
    s.arena = A.id; s.where = 'exp'; s.path = null; s.station = null; s.task = null; s.focus = null;
    s.x = (2 + (i % 2)) * T + 16; s.y = (RH / 2 - 2 + i) * T + 8; s.ang = 0;
  });
  return A;
}

// real-time trickle of new zombies drawn by noise
export function raidTick(st, A, dt) {
  A.spawnT -= dt * (isDark(st) ? 2 : 1);
  if (A.noise > 40) { A.noise -= 40; A.spawnT -= 15; }
  if (A.spawnT <= 0) {
    A.spawnT = 28;
    const day = Math.floor(st.time / 1440) + 1;
    const n = randi(st, 1, 2 + Math.floor(day / 8));
    for (let i = 0; i < n; i++) edgeSpawn(st, A, weighted(st, ZOMBIE_WEIGHTS(day)), pick(st, ['N', 'E', 'S', 'E']));
  }
  A.noise = Math.max(0, A.noise - dt * 0.5);
}

export function canExtract(st, A) {
  const units = unitsIn(st, A);
  if (!units.length) return false;
  return units.every((s) => Math.hypot(s.x - A.exit.x, s.y - A.exit.y) <= A.exit.r);
}
export function extract(st, A) {
  const e = st.expeditions.find((x) => x.id === A.expId);
  if (!e) { delete st.arenas[A.id]; return null; }
  if (!canExtract(st, A)) return 'Move everyone into the green extraction zone';
  for (const s of unitsIn(st, A)) { s.arena = null; s.path = null; s.task = null; }
  const l = st.world.locs.find((x) => x.id === A.loc);
  if (l) { l.infest = Math.max(0, l.infest - (A.kills || 0) * 1.2); if (l.infest <= 0) { l.cleared = true; alert(st, 'g', `${l.name} is cleared`, 'Build an outpost there from the World map'); } }
  e.kills += A.kills || 0;
  e.phase = 'back'; e.left = e.travel;
  delete st.arenas[A.id];
  alert(st, 'g', 'Squad extracted', `Heading home — ${Math.round(e.travel)} min`);
  return null;
}
export function raidArena(st) { return Object.values(st.arenas).find((a) => a.kind === 'raid') || null; }
void LOC_TYPES;
