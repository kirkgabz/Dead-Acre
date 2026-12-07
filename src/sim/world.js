// Open-world city: locations, fog of war, infestation, outposts, expeditions.
import { LOC_TYPES, LOC_NAMES, STREETS, WORLD_W, WORLD_H, BASE_WX, BASE_WY, PX_PER_KM, FOOT_MIN_PER_KM, VEHICLES, ITEMS, CLASSES, T, MAP_W } from './data.js';
import { rand, randi, randf, pick, chance, shuffle } from './rng.js';
import { stats, power, gainXp, giveBite, makeItem, makeWorker, nid, changeMorale, itemLabel } from './people.js';
import { rollGear, rollRes, addBag, bagWeight } from './loot.js';
import { addRes, stashCap, gateCenter, isNightish, canAfford, pay, cap } from './base.js';
import { stash } from './people.js';
import { killSoldier, zHpMult, pathTo } from './combat.js';
import { alert, logLine } from './log.js';
import { createRaidArena } from './raid.js';

export const FOG_CELL = 50, FOG_W = WORLD_W / FOG_CELL, FOG_H = WORLD_H / FOG_CELL;
export const locById = (st, id) => st.world.locs.find((l) => l.id === id) || null;
export const kmOf = (l) => Math.hypot(l.x - BASE_WX, l.y - BASE_WY) / PX_PER_KM;
export function dirOf(x, y) { const a = Math.atan2(y - BASE_WY, x - BASE_WX); const d = Math.round(a / (Math.PI / 2)); return ['E', 'S', 'W', 'N', 'W'][(d + 4) % 4] || 'E'; }
export const DIR_N = { N: 'north', E: 'east', S: 'south', W: 'west' };

export function genWorld(st) {
  const locs = [];
  const bands = { 1: [260, 640], 2: [380, 820], 3: [520, 950], 4: [640, 1080], 5: [820, 1140] };
  const usedNames = new Set();
  const nameFor = (type) => {
    if (type === 'residential') { for (let k = 0; k < 30; k++) { const n = `${pick(st, STREETS)} ${pick(st, LOC_NAMES.residential)}`; if (!usedNames.has(n)) { usedNames.add(n); return n; } } }
    const opts = LOC_NAMES[type].filter((n) => !usedNames.has(n));
    const n = opts.length ? pick(st, opts) : `${pick(st, STREETS)} ${LOC_TYPES[type].n}`;
    usedNames.add(n); return n;
  };
  const order = [];
  for (const t in LOC_TYPES) for (let i = 0; i < LOC_TYPES[t].count; i++) order.push(t);
  shuffle(st, order);
  order.sort((a, b) => LOC_TYPES[b].danger - LOC_TYPES[a].danger);
  for (const type of order) {
    const L = LOC_TYPES[type];
    const danger = type === 'residential' ? (chance(st, 0.5) ? 1 : 2) : L.danger;
    const [r0, r1] = bands[danger];
    let pos = null;
    for (let k = 0; k < 200 && !pos; k++) {
      const a = rand(st) * Math.PI * 2, r = randf(st, r0, r1);
      const x = BASE_WX + Math.cos(a) * r * 1.0, y = BASE_WY + Math.sin(a) * r * 0.68;
      if (x < 90 || y < 90 || x > WORLD_W - 90 || y > WORLD_H - 90) continue;
      if (locs.some((l) => Math.hypot(l.x - x, l.y - y) < 135)) continue;
      pos = [x, y];
    }
    if (!pos) continue;
    locs.push(newLoc(st, type, pos[0], pos[1], danger, nameFor(type)));
  }
  st.world = { locs, fog: new Array(FOG_W * FOG_H).fill(0), revealR: 430, roads: genRoads(st, locs) };
  reveal(st, BASE_WX, BASE_WY, 430);
}
function newLoc(st, type, x, y, danger, name) {
  return { id: nid(st), type, name, x: Math.round(x), y: Math.round(y), danger, loot: 100, infest: Math.round(15 + danger * 12 + randf(st, 0, 15)), seen: false, lastVisit: 0, cleared: false, outpost: false, surv: 0, until: 0 };
}
// a simple road network: each location connects to its nearest neighbour closer to base
function genRoads(st, locs) {
  const roads = [];
  const nodes = [{ x: BASE_WX, y: BASE_WY, id: 0 }, ...locs];
  for (const l of locs) {
    const d0 = Math.hypot(l.x - BASE_WX, l.y - BASE_WY);
    let best = nodes[0], bd = d0;
    for (const o of locs) { if (o === l) continue; const dob = Math.hypot(o.x - BASE_WX, o.y - BASE_WY), d = Math.hypot(o.x - l.x, o.y - l.y); if (dob < d0 && d < bd) { bd = d; best = o; } }
    roads.push([l.x, l.y, best.x, best.y]);
  }
  return roads;
}

export function reveal(st, x, y, r) {
  const W = st.world;
  const c0 = Math.max(0, Math.floor((x - r) / FOG_CELL)), c1 = Math.min(FOG_W - 1, Math.floor((x + r) / FOG_CELL));
  const r0 = Math.max(0, Math.floor((y - r) / FOG_CELL)), r1 = Math.min(FOG_H - 1, Math.floor((y + r) / FOG_CELL));
  for (let cy = r0; cy <= r1; cy++) for (let cx = c0; cx <= c1; cx++) {
    const px = (cx + 0.5) * FOG_CELL, py = (cy + 0.5) * FOG_CELL;
    if ((px - x) ** 2 + (py - y) ** 2 <= r * r) W.fog[cy * FOG_W + cx] = 1;
  }
  for (const l of W.locs) if (!l.seen && W.fog[Math.floor(l.y / FOG_CELL) * FOG_W + Math.floor(l.x / FOG_CELL)]) { l.seen = true; if (st.time > 500) alert(st, 'b', `Discovered ${l.name}`, `${LOC_TYPES[l.type].n} · ${kmOf(l).toFixed(1)} km`); }
}
export function revealAll(st) { st.world.fog.fill(1); for (const l of st.world.locs) l.seen = true; }

// ---------------------------------------------------------------- daily world update (at dawn)
export function worldDawn(st) {
  const day = Math.floor(st.time / 1440) + 1;
  const outposts = st.world.locs.filter((l) => l.outpost);
  for (const l of st.world.locs) {
    if (l.until && day > l.until) { l.gone = true; continue; }
    l.loot = Math.min(100, l.loot + (l.outpost ? 0 : 5));
    if (l.outpost) { l.infest = 0; continue; }
    if (day - l.lastVisit >= 2) {
      let g = 3 + l.danger + day * 0.12;
      if (outposts.some((o) => Math.hypot(o.x - l.x, o.y - l.y) < 360)) g *= 0.5;
      l.infest = Math.min(100, l.infest + g);
    }
    if (l.cleared && l.infest > 20) l.cleared = false;
    if (l.infest >= 100) {
      l.infest = 65;
      const n = Math.round(6 + day * 0.6);
      st.infestHordes.push({ loc: l.id, n, dir: dirOf(l.x, l.y) });
      alert(st, 'r', `${l.name} has boiled over`, `${n} extra zombies will come from the ${DIR_N[dirOf(l.x, l.y)]} tonight`);
    }
  }
  st.world.locs = st.world.locs.filter((l) => !l.gone);
  // outposts send supplies home
  for (const l of outposts) {
    const r = rollRes(st, l.type, 0.7);
    for (const k in r) addRes(st, k, r[k]);
    if (Object.keys(r).length) logLine(st, 'g', `Outpost ${l.name} sent ${Object.entries(r).map(([k, v]) => v + ' ' + k).join(', ')}`);
  }
}
export function outpostCost() { return { wood: 80, scrap: 50 }; }
export function buildOutpost(st, l) {
  if (!l.cleared) return 'Clear the location first.';
  if (l.outpost) return 'Already an outpost.';
  if (LOC_TYPES[l.type].temp) return 'Cannot hold a supply drop.';
  if (!pay(st, outpostCost())) return 'Needs 80 wood and 50 scrap.';
  l.outpost = true; l.infest = 0;
  reveal(st, l.x, l.y, 260);
  alert(st, 'g', `Outpost established at ${l.name}`, 'Sends supplies daily and keeps infestation down');
  return null;
}
export function safeRadiusBonus(st) { return Math.min(0.4, st.world.locs.filter((l) => l.outpost).length * 0.05); }

// ---------------------------------------------------------------- expeditions
export function travelMin(st, l, vehicleId) {
  const v = vehicleId != null ? st.vehicles.find((x) => x.id === vehicleId) : null;
  const sp = v ? VEHICLES[v.k].speed : 1;
  const rain = st.weather && st.weather.k === 'rain' ? 1.15 : 1;
  return Math.max(10, Math.round(kmOf(l) * FOOT_MIN_PER_KM / sp * rain));
}
export function availableSoldiers(st) { return st.soldiers.filter((s) => s.where === 'base' && s.arena === 'base' && !s.leaving && !s.gone); }

export function expeditionCheck(st, o) {
  const l = locById(st, o.loc);
  if (!l) return 'Unknown location';
  if (!l.seen) return 'Not discovered yet';
  if (!o.members.length) return 'Pick at least one soldier';
  for (const id of o.members) { const s = st.soldiers.find((x) => x.id === id); if (!s || s.where !== 'base' || s.arena !== 'base' || s.leaving) return 'A soldier is not available'; }
  if (st.expeditions.some((e) => e.mode === 'raid' && o.mode === 'raid')) return 'Only one manual raid at a time';
  if (o.vehicle != null) {
    const v = st.vehicles.find((x) => x.id === o.vehicle);
    if (!v || v.busy) return 'Vehicle not available';
    if (o.members.length > VEHICLES[v.k].seats) return `${VEHICLES[v.k].n} seats ${VEHICLES[v.k].seats}`;
    const fuel = Math.ceil(kmOf(l) * 2 * VEHICLES[v.k].fuelKm);
    if (st.res.fuel < fuel) return `Needs ${fuel} fuel for the trip`;
  }
  return null;
}

export function sendExpedition(st, o) {
  const why = expeditionCheck(st, o);
  if (why) return { err: why };
  const l = locById(st, o.loc);
  const members = o.members.map((id) => st.soldiers.find((x) => x.id === id));
  const travel = travelMin(st, l, o.vehicle);
  let capacity = members.reduce((a, s) => a + stats(st, s).carry, 0);
  const v = o.vehicle != null ? st.vehicles.find((x) => x.id === o.vehicle) : null;
  if (v) { capacity += VEHICLES[v.k].carry; v.busy = true; st.res.fuel -= Math.ceil(kmOf(l) * 2 * VEHICLES[v.k].fuelKm); }
  const ammo = Math.min(Math.floor(st.res.ammo), 30 * members.filter((s) => { const w = stats(st, s).w; return !w.melee && !w.fire; }).length);
  const med = Math.min(Math.floor(st.res.medicine), members.some((s) => s.cls === 'medic') ? 3 : 1);
  const fuel = members.some((s) => stats(st, s).w.fire) ? Math.min(Math.floor(st.res.fuel), 12) : 0;
  st.res.ammo -= ammo; st.res.medicine -= med; st.res.fuel -= fuel;
  const e = {
    id: nid(st), loc: l.id, members: members.map((s) => s.id), mode: o.mode || 'auto', obj: o.obj || 'scavenge', dur: o.dur || 120,
    phase: 'out', left: travel, travel, vehicle: v ? v.id : null, pack: { ammo, medicine: med, fuel }, packStart: { ammo, medicine: med, fuel },
    bag: { res: {}, items: [], survivors: 0 }, capacity, log: [], stayOut: !!o.stayOut, ticks: 0, event: false, noise: 0, kills: 0, squad: o.squad ?? null, started: st.time,
  };
  st.expeditions.push(e);
  // walk out of the gate
  const g = gateCenter(st), A = st.arenas.base;
  const exitT = Math.floor(g.y / T) * MAP_W + Math.floor(g.x / T) + 4;
  for (const s of members) {
    if (s.station && s.station.b) { const b = st.base.buildings.find((x) => x.id === s.station.b); if (b) b.soldiers = b.soldiers.filter((x) => x !== s.id); }
    s.station = null; s.focus = null; s.task = null; s.where = 'exp'; s.leaving = true;
    pathTo(st, A, s, exitT, [g.x + 4 * T, g.y]);
    if (!s.path || !s.path.length) { s.arena = null; s.leaving = false; }
  }
  alert(st, '', `${squadLabel(st, e)} heading out`, `${l.name} · ${kmOf(l).toFixed(1)} km · ${e.mode === 'raid' ? 'manual raid' : e.obj === 'clear' ? 'clearing' : 'scavenging'}`);
  return { e };
}
export function squadLabel(st, e) {
  const q = e.squad != null ? st.squads.find((x) => x.id === e.squad) : null;
  if (q) return `Squad ${q.name}`;
  return e.members.length === 1 ? (st.soldiers.find((s) => s.id === e.members[0])?.name || 'A soldier') : `${e.members.length} soldiers`;
}

export function recall(st, e) {
  if (e.phase === 'out') { e.phase = 'back'; e.left = Math.max(5, e.travel - e.left); }
  else if (e.phase === 'site' && e.mode === 'auto') { e.phase = 'back'; e.left = e.travel; }
  else if (e.phase === 'site' && e.mode === 'raid') return 'Extract the raid squad from the raid view';
  return null;
}

// game-minute update for all expeditions
export function expeditionsTick(st, mins) {
  for (const e of [...st.expeditions]) {
    e.members = e.members.filter((id) => st.soldiers.some((s) => s.id === id));
    if (!e.members.length && !(e.phase === 'out' && e.left === e.travel)) { loseExpedition(st, e); continue; }
    if (e.phase === 'site' && e.mode === 'raid') continue; // real-time
    if (e.waiting) continue;
    e.left -= mins;
    if (e.phase === 'out') {
      for (const id of e.members) { const s = st.soldiers.find((x) => x.id === id); if (s) s.stamina = Math.max(0, s.stamina - mins * 0.04 * stats(st, s).stamX * (e.vehicle != null ? 0.3 : 1)); }
      if (e.left <= 0) arrive(st, e);
    } else if (e.phase === 'site') {
      e.acc = (e.acc || 0) + mins;
      while (e.acc >= 10 && e.phase === 'site' && !e.waiting) { e.acc -= 10; siteTick(st, e); }
      if (e.left <= 0 && e.phase === 'site') { e.phase = 'back'; e.left = e.travel; logE(st, e, 'Heading home'); }
    } else if (e.phase === 'back') {
      if (isNightOut(st)) nightRisk(st, e, mins);
      if (e.left <= 0) comeHome(st, e);
    }
  }
}
const isNightOut = (st) => { const m = st.time % 1440; return m >= 1200 || m < 300; };
function logE(st, e, txt) { e.log.push({ t: st.time, txt }); if (e.log.length > 40) e.log.shift(); }

function arrive(st, e) {
  const l = locById(st, e.loc);
  if (!l) { e.phase = 'back'; e.left = e.travel; return; }
  l.lastVisit = Math.floor(st.time / 1440) + 1;
  reveal(st, l.x, l.y, 210 + (e.members.some((id) => st.soldiers.find((s) => s.id === id)?.cls === 'scout') ? 120 : 0));
  // reveal along the route
  for (let k = 1; k < 6; k++) reveal(st, BASE_WX + (l.x - BASE_WX) * k / 6, BASE_WY + (l.y - BASE_WY) * k / 6, 110);
  e.phase = 'site';
  if (e.mode === 'raid') {
    e.left = 0;
    createRaidArena(st, e, l);
    alert(st, 'b', `${squadLabel(st, e)} reached ${l.name}`, 'Manual raid ready — open the Raid view', { raid: e.id });
  } else {
    e.left = e.dur;
    logE(st, e, `Arrived at ${l.name}`);
  }
}

function siteTick(st, e) {
  const l = locById(st, e.loc);
  if (!l) { e.left = 0; return; }
  e.ticks++;
  const members = e.members.map((id) => st.soldiers.find((s) => s.id === id)).filter(Boolean);
  if (!members.length) return;
  const night = isNightOut(st);
  const day = Math.floor(st.time / 1440) + 1;
  // stamina
  for (const s of members) s.stamina = Math.max(0, s.stamina - 4 * stats(st, s).stamX);
  // loot
  const full = bagWeight(e.bag) >= e.capacity;
  if (!full && l.loot > 0 && e.obj === 'scavenge') {
    const lootPow = members.reduce((a, s) => a + stats(st, s).loot * (s.stamina < 15 ? 0.6 : 1), 0);
    const mult = lootPow * 0.12 * (l.loot / 100) * (st.research.done.scavenging ? 1.2 : 1) * (night ? 0.7 : 1);
    const r = rollRes(st, l.type, mult);
    addBag(e.bag, r);
    l.loot = Math.max(0, l.loot - 1.6 * members.length / 2);
    const luck = members.some((s) => s.traits.includes('lucky')) ? 1.4 : 1;
    if (chance(st, 0.075 * lootPow / 4 * (l.loot / 100 + 0.3) * luck)) {
      const g = rollGear(st, l.type, l.danger, luck);
      e.bag.items.push(g);
      logE(st, e, `Found ${ITEMS[g.k].n}`);
    }
    const sv = LOC_TYPES[l.type].surv * 0.25 * (l.surv ? 2.5 : 1);
    if (chance(st, sv)) { e.bag.survivors++; logE(st, e, 'Found a survivor hiding inside'); if (l.surv) l.surv = Math.max(0, l.surv - 1); }
    if (bagWeight(e.bag) >= e.capacity) logE(st, e, 'Bags are full');
  } else if (e.obj === 'clear' && !full && chance(st, 0.4)) {
    addBag(e.bag, rollRes(st, l.type, 0.25));
  }
  // encounters
  let p = (0.1 + 0.05 * l.danger + l.infest / 250 + e.noise / 200) * (night ? 2.5 : 1) * (e.obj === 'clear' ? 1.8 : 1);
  if (st.weather && st.weather.k === 'rain') p *= 0.75;
  e.noise *= 0.8;
  if (chance(st, Math.min(0.9, p))) fight(st, e, l, members, (20 + 18 * l.danger) * (0.5 + l.infest / 100) * zHpMult(st) * (night ? 1.5 : 1) * (e.obj === 'clear' ? 1.4 : 1) * (1 + day * 0.02));
  if (e.obj === 'clear' && l.infest <= 0 && !l.cleared) {
    l.infest = 0; l.cleared = true; e.left = 0;
    alert(st, 'g', `${l.name} is cleared`, 'You can build an outpost there from the World map');
  }
  // event card once per trip
  if (!e.event && e.ticks >= 2 && chance(st, 0.09)) { e.event = true; e.waiting = true; st.eventQueue.push({ id: pickExpeditionEvent(st, e, l), exp: e.id }); }
}

// abstract fight: pool = zombie hit points the squad must chew through
export function fight(st, e, l, members, pool) {
  members = members.filter((s) => !s.gone);
  if (!members.length) return;
  let dps = 0, ammoNeed = 0, noise = 0;
  for (const s of members) {
    const S = stats(st, s);
    const usesAmmo = !S.w.melee && !S.w.fire && (S.w.ammo || 0) > 0;
    const pw = power(st, s) * (s.stamina < 15 ? 0.7 : 1);
    if (usesAmmo && e.pack.ammo <= 0) { dps += pw * 0.15; continue; }
    if (S.w.fire && (e.pack.fuel || 0) <= 0) { dps += pw * 0.15; continue; }
    dps += pw;
    if (usesAmmo) { ammoNeed += S.w.rate * (S.w.ammo || 1); noise += S.w.noise * S.w.rate; }
  }
  const t = pool / Math.max(4, dps);              // seconds of fighting
  const ammoUsed = Math.min(e.pack.ammo, Math.round(ammoNeed * t * 0.6));
  e.pack.ammo -= ammoUsed;
  if (e.pack.fuel) e.pack.fuel = Math.max(0, e.pack.fuel - t * 0.1);
  e.noise += noise * t * 0.05;
  const kills = Math.max(1, Math.round(pool / 45));
  e.kills += kills; st.stats.kills += kills;
  l.infest = Math.max(0, l.infest - kills * (e.obj === 'clear' ? 1.6 : 0.9));
  // damage to the squad shrinks when they kill fast
  let dmg = pool * 0.32 * Math.pow(l.danger, 0.3) / (1 + dps / 45);
  const weights = members.map((s) => (s.cls === 'brawler' ? 1.8 : s.cls === 'heavy' ? 1.3 : s.cls === 'sniper' ? 0.6 : 1));
  const wsum = weights.reduce((a, b) => a + b, 0);
  const names = [];
  members.forEach((s, i) => {
    const S = stats(st, s);
    const share = dmg * weights[i] / wsum * (1 - S.armor);
    if (share < 0.5) return;
    s.hp -= share;
    gainXp(st, s, kills * 4 / members.length + 3);
    const bp = 0.035 * l.danger * (CLASSES[s.cls].biteX || 1) * (1 - S.bite) * Math.min(1.5, share / 15);
    if (!s.bite && chance(st, bp)) { giveBite(st, s, chance(st, 0.3)); if (!s.bite.hidden) { logE(st, e, `${s.name} was bitten`); alert(st, 'r', `${s.name} was bitten at ${l.name}`, 'Treat it within 8 hours'); } else st.flags.hiddenBite = s.id; }
    if (s.hp <= 0) { killSoldier(st, s, `Killed at ${l.name}`, false); names.push(s.name); }
    else if (s.hp < S.maxHp * 0.35 && e.pack.medicine > 0) { e.pack.medicine--; s.hp = Math.min(S.maxHp, s.hp + 40); logE(st, e, `Patched up ${s.name}`); }
  });
  logE(st, e, `Fought off ${kills} zombie${kills > 1 ? 's' : ''}${ammoUsed ? ` (${ammoUsed} ammo)` : ''}${names.length ? ` — lost ${names.join(', ')}` : ''}`);
  // retreat if the squad is in bad shape
  const alive = members.filter((s) => !s.gone);
  if (alive.length && e.phase === 'site' && e.mode === 'auto' && alive.every((s) => s.hp < stats(st, s).maxHp * 0.3)) { e.phase = 'back'; e.left = e.travel; logE(st, e, 'Badly hurt — falling back'); alert(st, 'r', `${squadLabel(st, e)} is falling back`, 'Everyone is badly hurt'); }
}

function nightRisk(st, e, mins) {
  const l = locById(st, e.loc);
  if (!l) return;
  if (chance(st, 0.012 * mins * (e.vehicle != null ? 0.4 : 1))) {
    const members = e.members.map((id) => st.soldiers.find((s) => s.id === id)).filter(Boolean);
    fight(st, e, l, members, 60 * zHpMult(st) * (1 + l.danger * 0.3));
  }
}

function loseExpedition(st, e) {
  const l = locById(st, e.loc);
  st.expeditions = st.expeditions.filter((x) => x !== e);
  if (e.vehicle != null) { const v = st.vehicles.find((x) => x.id === e.vehicle); if (v) { st.vehicles = st.vehicles.filter((x) => x !== v); alert(st, 'r', `${VEHICLES[v.k].n} lost`); } }
  if (st.arenas['raid:' + e.id]) delete st.arenas['raid:' + e.id];
  alert(st, 'r', 'An expedition was lost', l ? `Nobody came back from ${l.name}` : '');
}

function comeHome(st, e) {
  const l = locById(st, e.loc);
  st.expeditions = st.expeditions.filter((x) => x !== e);
  if (e.vehicle != null) { const v = st.vehicles.find((x) => x.id === e.vehicle); if (v) v.busy = false; }
  // carry limit: drop the heaviest overflow
  let over = bagWeight(e.bag) - e.capacity;
  if (over > 0) for (const k of ['wood', 'water', 'food', 'scrap']) { if (over <= 0) break; const n = Math.min(e.bag.res[k] || 0, Math.ceil(over)); e.bag.res[k] = (e.bag.res[k] || 0) - n; over -= n; }
  const got = [];
  const before = {}; for (const k in e.bag.res) before[k] = st.res[k] || 0;
  for (const k in e.bag.res) if (e.bag.res[k] > 0) addRes(st, k, e.bag.res[k]);
  for (const k in e.bag.res) { const n = Math.round((st.res[k] || 0) - before[k]); if (n > 0) got.push(`${n} ${k}`); }
  // leftovers of the pack go back to stores
  addRes(st, 'ammo', Math.floor(e.pack.ammo)); addRes(st, 'medicine', Math.floor(e.pack.medicine)); addRes(st, 'fuel', Math.floor(e.pack.fuel || 0));
  // gear
  let salvaged = 0;
  for (const g of e.bag.items) {
    if (stash(st).length >= stashCap(st)) { salvaged++; addRes(st, 'scrap', 6 + g.rar * 4); if (g.rar >= 2) addRes(st, 'parts', 1); continue; }
    const it = makeItem(st, g.k, g.rar, g.cond);
    got.push(itemLabel(it));
  }
  // survivors
  for (let i = 0; i < e.bag.survivors; i++) { const w = makeWorker(st); w.morale = 55; got.push(`survivor ${w.name}`); st.stats.rescued++; }
  // soldiers walk back in through the gate
  const g = gateCenter(st), A = st.arenas.base;
  const hq = st.base.buildings.find((b) => b.type === 'hq');
  const members = e.members.map((id) => st.soldiers.find((s) => s.id === id)).filter(Boolean);
  members.forEach((s, i) => {
    s.where = 'base'; s.arena = 'base'; s.leaving = false; s.station = null; s.task = null; s.focus = null;
    s.x = g.x + T * 4 + (i % 2) * 14; s.y = g.y - 10 + i * 12;
    if (hq) pathTo(st, A, s, (hq.y + hq.h + 1) * MAP_W + hq.x + (i % hq.w), null);
    changeMorale(st, s, got.length ? 4 : -2);
  });
  st.stats.expeditions++;
  const name = l ? l.name : 'the city';
  alert(st, 'g', `${squadLabel(st, e)} is back from ${name}`, got.length ? got.slice(0, 6).join(', ') + (got.length > 6 ? ` +${got.length - 6} more` : '') : 'Came back empty-handed', { ret: true });
  if (salvaged) logLine(st, '', `Armory full: ${salvaged} item${salvaged > 1 ? 's' : ''} salvaged for scrap`);
  st.lastReturn = { name, got, log: e.log.slice(-8), kills: e.kills, t: st.time };
}

// dusk siren: bring auto squads home
export function duskRecall(st) {
  let n = 0;
  for (const e of st.expeditions) {
    if (e.stayOut || e.mode === 'raid') continue;
    if (e.phase === 'site') { e.phase = 'back'; e.left = e.travel; n++; logE(st, e, 'Siren — heading home'); }
    else if (e.phase === 'out') { e.phase = 'back'; e.left = Math.max(5, e.travel - e.left); n++; }
  }
  return n;
}

// ---------------------------------------------------------------- expedition events
const EXP_EVENTS = ['locked_room', 'trapped', 'horde_pass', 'stash', 'stranger', 'tripwire', 'rivals'];
function pickExpeditionEvent(st, e, l) { return pick(st, EXP_EVENTS); }

export function makeVehicle(st, k) {
  const v = { id: nid(st), k, hp: 100, busy: false, name: VEHICLES[k].n };
  st.vehicles.push(v);
  return v;
}
