// New game setup.
import { VERSION, START_TOD, FENCE_START, MAP_W, MAP_H, T, FACTIONS, RES, LEGACY_PERKS } from './data.js';
import { hashStr, rand, randi, chance, pick } from './rng.js';
import { makeWorker, makeSoldier, makeItem } from './people.js';
import { makeBuilding, rebuildWalls, gateMaxHp, autoAssignAll, inside, idx } from './base.js';
import { genWorld, revealAll } from './world.js';

export const DAILY_MODS = [
  { id: 'restless', n: 'Restless Dead', d: 'Hordes are 25% bigger.', horde: 1.25 },
  { id: 'lean', n: 'Lean Times', d: 'Start with 40% less food and water.', res: 0.6 },
  { id: 'armed', n: 'Well Armed', d: 'Start with double ammo, hordes 10% bigger.', ammo: 2, horde: 1.1 },
  { id: 'fog', n: 'Fog Season', d: 'Fog rolls in far more often.', fog: 1 },
  { id: 'crowded', n: 'Crowded Camp', d: 'Start with 3 extra workers but less food.', workers: 3, res: 0.8 },
];

export function newGame(o = {}) {
  const seed = o.seed != null ? o.seed >>> 0 : (Math.random() * 2 ** 32) >>> 0;
  const st = {
    v: VERSION, seed, rs: seed || 1, mode: o.daily ? 'daily' : 'endless', dailyKey: o.daily || null, mods: {},
    name: o.name || 'Dead Acre', time: START_TOD, clock: 0, speed: 1, paused: false, acc: 0, econAcc: 0,
    settings: { dayLen: o.dayLen || 10, autoGate: true, autoAssign: true },
    res: { food: 90, water: 80, wood: 160, scrap: 90, ammo: 300, medicine: 6, fuel: 30, parts: 2, blueprints: 0 },
    base: { fence: { ...FENCE_START }, expand: 0, wallTier: 0, walls: {}, gate: { hp: 0, open: true }, buildings: [], props: [], ver: 1, flowStamp: 0, flowDirty: false, flowAt: 0, road: true },
    nextId: 0, nextAlert: 0,
    workers: [], soldiers: [], squads: [], presets: [], items: [], vehicles: [], graveyard: [],
    arenas: {}, world: null, expeditions: [], night: null, infestHordes: [],
    research: { done: {}, cur: null, prog: 0 },
    factions: Object.fromEntries(Object.entries(FACTIONS).map(([k, f]) => [k, { rel: f.start }])),
    eventQueue: [], flags: {}, alerts: [], log: [], report: null, over: null,
    stats: { days: 0, kills: 0, killsBy: {}, lost: 0, rescued: 0, bosses: 0, expeditions: 0, bloodMoons: 0 },
    milestones: {}, noise: 0, weather: { k: 'clear' }, power: { supply: 0, demand: 0 }, rates: {},
    fx: [], sfx: [], perks: o.perks || [],
  };
  // daily challenge modifier
  if (o.daily) { const m = DAILY_MODS[hashStr(o.daily) % DAILY_MODS.length]; st.mods = { ...m }; }
  if (st.mods.res) { st.res.food = Math.round(st.res.food * st.mods.res); st.res.water = Math.round(st.res.water * st.mods.res); }
  if (st.mods.ammo) st.res.ammo *= st.mods.ammo;

  st.arenas.base = { id: 'base', kind: 'base', W: MAP_W, H: MAP_H, zombies: [], gas: [], flares: [], bombs: [], blasts: [], traps: [], loot: [] };
  genProps(st);
  // starting camp
  const B = (t, x, y, l = 1) => makeBuilding(st, t, x, y, l);
  B('hq', 38, 27); B('shelter', 32, 23, 2); B('kitchen', 37, 23); B('water', 41, 23); B('storage', 45, 23);
  B('farm', 32, 29); B('barracks', 43, 30); B('ammo', 43, 27); B('tower', 32, 26); B('tower', 47, 31);
  rebuildWalls(st, false);
  st.base.gate.hp = gateMaxHp(st);
  // people
  for (let i = 0; i < 8 + (st.mods.workers || 0); i++) makeWorker(st);
  const sol = [makeSoldier(st, 'rifleman'), makeSoldier(st, 'rifleman'), makeSoldier(st, 'brawler'), makeSoldier(st, 'scout')];
  makeItem(st, 'crowbar', 0, 80); makeItem(st, 'leather_jacket', 0, 75);
  // legacy perks
  for (const p of st.perks) {
    if (!LEGACY_PERKS[p]) continue;
    if (p === 'stockpile') { st.res.food += 60; st.res.water += 60; st.res.ammo += 100; }
    if (p === 'veteran') sol.push(makeSoldier(st, 'rifleman', { lvl: 3 }));
    if (p === 'engineer') { sol.push(makeSoldier(st, 'engineer')); st.research.done.metal_walls = true; }
    if (p === 'armory') { makeItem(st, 'assault_rifle', 1, 90); makeItem(st, 'pump_shotgun', 1, 90); makeItem(st, 'revolver', 1, 90); makeItem(st, 'police_vest', 0, 90); }
  }
  sol.forEach((s, i) => { s.x = (36 + i * 1.3) * T; s.y = 26.6 * T; s.ang = 0; });
  st.squads.push({ id: ++st.nextId, name: 'Alpha', members: sol.slice(0, 4).map((s) => s.id), stance: 'hold' });
  for (const s of sol.slice(0, 4)) s.squad = st.squads[0].id;
  autoAssignAll(st);
  genWorld(st);
  if (st.perks.includes('scout_net')) revealAll(st);
  st.alerts = []; st.log = [];
  return st;
}

// Trees and wrecked cars outside the largest possible fence, off the roads.
function genProps(st) {
  const f = FENCE_START, M = 4 * 3 + 2;
  const keepOut = (x, y) => x >= f.x0 - M && x <= f.x1 + M && y >= f.y0 - M && y <= f.y1 + M;
  const gy = (f.y0 + f.y1) >> 1;
  const onRoad = (x, y) => (y >= gy - 3 && y <= gy + 2) || (x >= 8 && x <= 12);
  const used = new Set();
  for (let i = 0; i < 110; i++) {
    const x = randi(st, 1, MAP_W - 2), y = randi(st, 1, MAP_H - 2);
    if (keepOut(x, y) || onRoad(x, y) || used.has(idx(x, y))) continue;
    used.add(idx(x, y));
    st.base.props.push({ k: chance(st, 0.12) ? 'deadtree' : 'tree', x, y, r: 0.9 + rand(st) * 0.7, s: randi(st, 1, 9999) });
  }
  for (let i = 0; i < 9; i++) {
    const x = randi(st, 2, MAP_W - 3), y = randi(st, 2, MAP_H - 3);
    if (keepOut(x, y) || used.has(idx(x, y))) continue;
    used.add(idx(x, y));
    st.base.props.push({ k: 'wreck', x, y, a: rand(st) * 6.28, s: randi(st, 1, 9999), c: pick(st, ['#6d3b2e', '#4c5a63', '#7a6a4a', '#3f4a3a', '#5a5f70']) });
  }
  void inside; void RES;
}
