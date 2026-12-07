// Simulation orchestrator: clock, schedule, people upkeep, and the command API the UI calls.
import { DAY, T, MAP_W, CLASSES, CLASS_ORDER, ITEMS, RESEARCH, VEHICLES, MILESTONES, BUILDINGS, RES, buildCost } from './data.js';
import { rand, randi, chance, pick, weighted } from './rng.js';
import * as P from './people.js';
import * as Bs from './base.js';
import * as C from './combat.js';
import * as Wd from './world.js';
import * as N from './night.js';
import * as Ev from './events.js';
import * as Rd from './raid.js';
import { alert, logLine } from './log.js';
import { newGame } from './state.js';

export { newGame };
export const STEP = 0.1;           // fixed simulation step (seconds at 1x)
export const minPerSec = (st) => DAY / (st.settings.dayLen * 60);
export const dayOf = (st) => Math.floor(st.time / DAY) + 1;
export const tod = (st) => st.time % DAY;

export function blocked(st) { return !!(st.over || st.paused || st.eventQueue.length || st.report); }

// advance by real seconds; returns steps run
export function tick(st, realDt) {
  if (blocked(st)) { st.acc = 0; return 0; }
  st.acc += Math.min(0.25, realDt) * st.speed;
  let n = 0;
  while (st.acc >= STEP && n < 40) { st.acc -= STEP; step(st, STEP); n++; if (blocked(st)) { st.acc = 0; break; } }
  return n;
}

export function step(st, dt) {
  const a = st.time;
  st.time += dt * minPerSec(st);
  st.clock += dt;
  schedule(st, a, st.time);
  if (st.base.flowDirty && st.clock - st.base.flowAt > 1.5) { st.base.flowStamp++; st.base.flowDirty = false; st.base.flowAt = st.clock; }
  N.nightTick(st, dt);
  for (const A of Object.values(st.arenas)) {
    C.stepArena(st, A, dt);
    if (A.kind === 'raid' && st.arenas[A.id]) Rd.raidTick(st, A, dt);
  }
  st.econAcc += dt * minPerSec(st);
  if (st.econAcc >= 5) { const m = st.econAcc; st.econAcc = 0; Bs.economy(st, m); researchCheckDone(st); Wd.expeditionsTick(st, m); peopleTick(st, m); }
  for (const b of st.base.buildings) if (b.alarm > 0) b.alarm = Math.max(0, b.alarm - dt);
  for (const f of st.fx) f.t -= dt;
  if (st.fx.length && st.fx[0].t <= 0) st.fx = st.fx.filter((f) => f.t > 0);
  if (!st.over && st.workers.length + st.soldiers.length === 0) st.over = { reason: 'Everyone is gone.', day: dayOf(st) };
  if (st.over && !st.over.score) finish(st);
}

const crossed = (a, b, m) => Math.floor((b - m) / DAY) > Math.floor((a - m) / DAY);
function schedule(st, a, b) {
  if (crossed(a, b, 300)) N.nightEnd(st);
  if (crossed(a, b, 360) && b > DAY) dawn(st);
  if (crossed(a, b, 480)) meal(st);
  if (crossed(a, b, 600) && chance(st, 0.55)) queueBaseEvent(st);
  if (crossed(a, b, 720)) N.planNight(st);
  if (crossed(a, b, 900) && chance(st, 0.35)) queueBaseEvent(st);
  if (crossed(a, b, N.warnTime(st)) && st.night && st.night.day === dayOf(st)) N.radioWarning(st);
  if (crossed(a, b, 1080)) N.duskSiren(st);
  if (crossed(a, b, 1140)) meal(st);
  if (crossed(a, b, 1200)) N.nightStart(st);
  if (crossed(a, b, 1320)) bedtime(st);
  for (let h = 0; h < 24; h++) if (crossed(a, b, h * 60)) hourly(st, h);
}
function queueBaseEvent(st) { if (st.eventQueue.length) return; const c = Ev.rollBaseEvent(st); if (c) st.eventQueue.push(c); }

// ---------------------------------------------------------------- people upkeep
const people = (st) => [...st.workers, ...st.soldiers];
function meal(st) {
  const ps = people(st);
  if (!ps.length) return;
  let cookCap = 0;
  for (const k of Bs.built(st, 'kitchen')) cookCap += 8 * Bs.staffPower(st, k) * (1 + 0.15 * (k.lvl - 1));
  const ration = st.research.done.rations ? 0.85 : 1;
  let hungry = 0, thirsty = 0, raw = 0;
  const order = ps.slice().sort(() => rand(st) - 0.5);
  for (const p of order) {
    const cooked = cookCap >= 1; if (cooked) cookCap -= 1; else raw++;
    const glut = p.traits && p.traits.includes('glutton') ? 2 : 1;
    const f = 0.75 * ration * glut * (cooked ? 1 : 1.5), w = 0.75;
    if (st.res.food >= f) { st.res.food -= f; p.missed = 0; P.changeMorale(st, p, cooked ? 1 : -2); }
    else { st.res.food = 0; p.missed = (p.missed || 0) + 1; hungry++; if (!(p.traits && p.traits.includes('iron'))) P.changeMorale(st, p, -8); hurt(st, p, p.missed >= 4 ? 15 : 4, 'Starved'); }
    if (st.res.water >= w) { st.res.water -= w; p.dry = 0; }
    else { st.res.water = 0; p.dry = (p.dry || 0) + 1; thirsty++; P.changeMorale(st, p, -10); hurt(st, p, p.dry >= 3 ? 20 : 6, 'Died of thirst'); }
  }
  if (hungry) alert(st, 'r', `${hungry} went hungry`, 'Farm more food or scavenge a supermarket');
  if (thirsty) alert(st, 'r', `${thirsty} had no water`, 'Upgrade the water purifier');
  if (raw && Bs.built(st, 'kitchen').length) logLine(st, '', `${raw} ate raw food — add cooks to the kitchen`);
}
function hurt(st, p, dmg, cause) {
  p.hp -= dmg;
  if (p.hp > 0) return;
  if (st.soldiers.includes(p)) C.killSoldier(st, p, cause, true); else C.killWorker(st, p, cause);
}
function bedtime(st) {
  const home = [...st.workers, ...st.soldiers.filter((s) => s.where === 'base')];
  const over = home.length - Bs.beds(st);
  if (over > 0) {
    const order = home.slice().sort(() => rand(st) - 0.5).slice(0, over);
    for (const p of order) P.changeMorale(st, p, -6);
    alert(st, '', `${over} slept on the ground`, 'Build or upgrade a Shelter');
  }
}
function hourly(st, h) {
  // healing and stamina
  const inf = Bs.built(st, 'infirmary').filter((b) => b.workers.length);
  const infBonus = inf.reduce((a, b) => a + 4 * b.lvl * Math.min(1, Bs.staffPower(st, b)), 0);
  for (const s of st.soldiers) {
    if (s.where !== 'base') continue;
    const S = P.stats(st, s);
    if (st.clock - s.lastHit > 10 && !s.missed) s.hp = Math.min(S.maxHp, s.hp + 2 + infBonus);
    s.stamina = Math.min(100, s.stamina + 30);
    if (s.station && s.station.k === 'yard' && h >= 7 && h < 18 && !s.path) { const b = Bs.bById(st, s.station.b); if (b) P.gainXp(st, s, 5 + 3 * b.lvl); }
  }
  for (const w of st.workers) if (!w.missed) w.hp = Math.min(w.maxHp, w.hp + 2 + infBonus);
  // infirmary treats early bites
  if (inf.length) {
    for (const p of people(st)) {
      if (!p.bite || p.bite.hidden || st.res.medicine < 1) continue;
      if (p.where === 'exp') continue;
      if (P.biteEarly(st, p)) { st.res.medicine -= 1; p.bite = null; alert(st, 'g', `${p.name}'s bite was treated`, 'The infirmary used 1 medicine'); }
    }
  }
  // morale drifts toward 60
  for (const p of people(st)) P.changeMorale(st, p, (60 - p.morale) * 0.02);
  // stragglers by day
  if (h >= 8 && h <= 16 && h % 2 === 0) N.stragglers(st);
}
function peopleTick(st, mins) {
  // bite infections
  for (const p of people(st)) {
    if (!p.bite) continue;
    if (st.research.done.cure && p.where !== 'exp' && Bs.built(st, 'infirmary').some((b) => b.workers.length) && st.res.medicine >= 1) { st.res.medicine -= 1; p.bite = null; alert(st, 'g', `${p.name} was cured`, 'The vaccine works'); continue; }
    p.bite.left -= mins;
    if (p.bite.hidden && p.bite.left < p.bite.total * 0.3) { p.bite.hidden = false; alert(st, 'r', `${p.name} is showing symptoms`, 'They hid a bite. Treat it now or lose them'); }
    if (p.bite.left <= 0) turn(st, p);
  }
  // training soldiers
  for (const w of [...st.workers]) {
    if (!w.training) continue;
    w.training.left -= mins;
    if (w.training.left <= 0) finishTraining(st, w);
  }
}
function turn(st, p) {
  const isS = st.soldiers.includes(p);
  if (isS && p.arena && st.arenas[p.arena]) {
    const A = st.arenas[p.arena];
    C.spawnZombie(st, A, 'runner', p.x, p.y);
    C.killSoldier(st, p, 'Turned into a zombie', true);
  } else if (isS) {
    C.killSoldier(st, p, 'Turned into a zombie', false);
  } else {
    const b = p.job ? Bs.bById(st, p.job) : st.base.buildings.find((x) => x.type === 'hq');
    if (b) { const x = (b.x + b.w / 2) * T, y = (b.y + b.h + 0.6) * T; C.spawnZombie(st, st.arenas.base, 'runner', x, y); }
    C.killWorker(st, p, 'Turned into a zombie');
  }
  alert(st, 'r', `${p.name} turned`, 'A bite went untreated');
}

function dawn(st) {
  const day = dayOf(st);
  if (st.night && !st.night.finished) N.dawnReport(st);
  st.noise = 0;
  Wd.worldDawn(st);
  // radio reveals more of the map each day
  const radio = Bs.built(st, 'radio').filter((b) => b.powered);
  if (radio.length) {
    const lv = Math.max(...radio.map((b) => b.lvl));
    const r = 430 + 170 * lv * (st.research.done.radio_tri ? 1.5 : 1);
    if (r > st.world.revealR) { st.world.revealR = r; Wd.reveal(st, 1200, 800, r); }
  }
  // weather
  const fogW = st.mods.fog ? 30 : 12;
  const k = day < 3 ? 'clear' : weighted(st, [['clear', 70], ['rain', 18], ['fog', fogW]]);
  st.weather = { k };
  if (k === 'rain') alert(st, 'b', 'Rain today', 'Quieter guns: smaller horde tonight. Slower travel');
  if (k === 'fog') alert(st, 'b', 'Fog today', 'Towers and soldiers see shorter tonight');
  // factions
  if (st.factions.greenway.rel >= 60 && day % 3 === 0) { Bs.addRes(st, 'food', 20); alert(st, 'g', 'Greenway sent 20 food', 'Your allies in the valley'); }
  if (st.flags.dog) Bs.addRes(st, 'food', -1);
  // daily reset
  for (const s of st.soldiers) s.selfheal = false;
  for (const w of st.workers) if (w.sick > 0) w.sick--;
  // ammo upkeep: cleaning, practice, spoilage
  st.res.ammo = Math.max(0, st.res.ammo - Math.ceil(st.soldiers.length / 2));
  // workers with no hope left
  for (const w of [...st.workers]) if (w.morale < 10 && chance(st, 0.15)) { C.killWorker(st, w, 'Left the camp in the night'); st.stats.lost--; }
  checkMilestones(st);
  st.flags.save = true;
}

export function checkMilestones(st) {
  for (const m of MILESTONES) if (!st.milestones[m.id] && m.test(st)) { st.milestones[m.id] = dayOf(st); alert(st, 'g', `Milestone: ${m.n}`, `+${m.lp} legacy point${m.lp > 1 ? 's' : ''}`); }
}
export function score(st) { return st.stats.days * 100 + st.stats.kills * 2 + st.stats.rescued * 20 + st.stats.bosses * 500 + Object.keys(st.milestones).length * 50; }
function finish(st) {
  checkMilestones(st);
  st.over.score = score(st);
  st.over.days = st.stats.days;
  st.over.legacy = MILESTONES.filter((m) => st.milestones[m.id]).reduce((a, m) => a + m.lp, 0) + Math.floor(st.stats.days / 5);
  alert(st, 'r', 'The camp has fallen', st.over.reason);
}

// ---------------------------------------------------------------- command API
export const api = {
  // time
  setSpeed: (st, s) => { st.speed = s; st.paused = false; },
  togglePause: (st) => { st.paused = !st.paused; },
  // buildings
  place: (st, type, x, y) => Bs.placeBuilding(st, type, x, y),
  upgrade: (st, b) => Bs.upgrade(st, b),
  demolish: (st, b) => Bs.demolish(st, b),
  moveBuilding: (st, b, x, y) => Bs.moveBuilding(st, b, x, y),
  repairAll: (st) => Bs.repairAll(st),
  expand: (st) => Bs.expandFence(st),
  upgradeWalls: (st) => Bs.upgradeWalls(st),
  toggleGate: (st) => { st.base.gate.open = !st.base.gate.open; st.base.flowDirty = true; return null; },
  toggleGenerator: (st, b) => { b.on = !b.on; return null; },
  fixGenerator: (st, b) => { if (!Bs.pay(st, { scrap: 25 })) return 'Needs 25 scrap'; b.broken = false; return null; },
  rearmDecoy: (st, b) => { if (b.uses > 0) return 'Already armed'; if (!Bs.pay(st, { scrap: 10 })) return 'Needs 10 scrap'; b.uses = 1; return null; },
  assign: (st, w, b) => Bs.assignWorker(st, w, b),
  autoAssign: (st, b) => (b ? Bs.autoAssign(st, b) : Bs.autoAssignAll(st)),
  // soldiers
  move: (st, ids, x, y) => C.cmdMove(st, ids, x, y),
  focus: (st, ids, zid) => C.cmdFocus(st, ids, zid),
  stationWall: (st, ids, i) => C.cmdStationWall(st, ids, i),
  stationBuilding: (st, ids, b) => C.cmdStationBuilding(st, ids, b),
  unstation: (st, ids) => C.cmdUnstation(st, ids),
  autoMan: (st) => C.autoManWalls(st),
  ability: (st, s, k, tgt) => C.useAbility(st, s, k, tgt),
  search: (st, ids, lootId) => C.cmdSearch(st, ids, lootId),
  choosePerk: (st, s, p) => P.choosePerk(st, s, p),
  equip(st, s, slot, itemId) {
    if (s.where !== 'base') return 'Only at the base';
    if (itemId == null) { s.gear[slot] = null; s.hp = Math.min(s.hp, P.stats(st, s).maxHp); return null; }
    const it = P.itemById(st, itemId);
    if (!it || ITEMS[it.k].slot !== slot) return 'Wrong slot';
    if (!P.canEquip(s, it)) return `${CLASSES[s.cls].n}s can't use that`;
    const other = P.equippedBy(st, it.id);
    if (other && other !== s) other.gear[slot] = null;
    s.gear[slot] = it.id;
    return null;
  },
  // squads
  newSquad(st) {
    const used = new Set(st.squads.map((q) => q.name));
    const name = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'].find((n) => !used.has(n));
    if (!name) return { err: 'Six squads is the limit' };
    const q = { id: P.nid(st), name, members: [], stance: 'hold' };
    st.squads.push(q); return { q };
  },
  deleteSquad: (st, q) => { for (const id of q.members) { const s = st.soldiers.find((x) => x.id === id); if (s) s.squad = null; } st.squads = st.squads.filter((x) => x !== q); },
  setSquad(st, s, qid) {
    for (const q of st.squads) q.members = q.members.filter((m) => m !== s.id);
    s.squad = qid;
    if (qid != null) { const q = st.squads.find((x) => x.id === qid); if (q) q.members.push(s.id); }
  },
  stance: (st, q, k) => { q.stance = k; },
  savePreset(st, q, name) {
    const p = { id: P.nid(st), name: name || `${q.name} ${st.presets.length + 1}`, members: q.members.slice(), stance: q.stance };
    st.presets.push(p); if (st.presets.length > 8) st.presets.shift(); return p;
  },
  loadPreset(st, p, q) {
    for (const id of q.members) { const s = st.soldiers.find((x) => x.id === id); if (s) s.squad = null; }
    q.members = [];
    for (const id of p.members) { const s = st.soldiers.find((x) => x.id === id); if (s) api.setSquad(st, s, q.id); }
    q.stance = p.stance;
    return p.members.length - q.members.length;
  },
  // barracks
  trainCheck(st, w, cls) {
    const D = CLASSES[cls];
    if (!Bs.built(st, 'barracks').length) return 'Build a Barracks first';
    if (D.unlock && Bs.maxLvlOf(st, 'barracks') < D.unlock) return `Needs Barracks level ${D.unlock}`;
    if (st.soldiers.length + st.workers.filter((x) => x.training).length >= Bs.soldierCap(st)) return 'Army is at capacity — upgrade the Barracks';
    if (w.training) return 'Already training';
    if (!Bs.canAfford(st, trainCost(cls))) return 'Not enough resources';
    return null;
  },
  train(st, w, cls) {
    const why = api.trainCheck(st, w, cls);
    if (why) return why;
    Bs.pay(st, trainCost(cls));
    Bs.assignWorker(st, w, null);
    w.training = { cls, left: 180, total: 180 };
    alert(st, '', `${w.name} started ${CLASSES[cls].n} training`, 'Ready in 3 hours');
    return null;
  },
  retire(st, s) {
    if (s.where !== 'base' || s.arena !== 'base') return 'Only at the base';
    const w = P.makeWorker(st, { name: s.name });
    if (s.skills) w.skills = s.skills;
    w.morale = s.morale; w.seed = s.seed; w.bite = s.bite;
    C.cmdUnstation(st, [s.id]);
    for (const q of st.squads) q.members = q.members.filter((m) => m !== s.id);
    st.soldiers = st.soldiers.filter((x) => x !== s);
    s.gone = true;
    alert(st, '', `${s.name} hung up their rifle`, 'Now a worker');
    return null;
  },
  // send someone away (usually a bitten survivor before they turn)
  exile(st, p) {
    const isS = st.soldiers.includes(p);
    if (isS && (p.where !== 'base' || p.arena !== 'base')) return 'Only at the base';
    if (isS) {
      C.cmdUnstation(st, [p.id]);
      for (const q of st.squads) q.members = q.members.filter((m) => m !== p.id);
      for (const b of st.base.buildings) b.soldiers = b.soldiers.filter((m) => m !== p.id);
      p.gear = { weapon: null, armor: null, utility: null }; // gear stays in the armory
      p.gone = true;
      st.soldiers = st.soldiers.filter((x) => x !== p);
    } else {
      Bs.assignWorker(st, p, null);
      st.workers = st.workers.filter((x) => x !== p);
    }
    P.moraleAll(st, p.bite ? -2 : -6);
    st.graveyard.push({ name: p.name, cls: isS ? p.cls : 'worker', day: dayOf(st), cause: p.bite ? 'Exiled with a bite' : 'Exiled' });
    alert(st, '', `${p.name} was sent away`, p.bite ? 'Better than letting them turn inside the walls' : 'The camp is quieter tonight');
    return null;
  },
  // armory
  repairItem(st, it) { const c = { scrap: Math.ceil((100 - it.cond) / 4) }; if (!Bs.built(st, 'armory').length) return 'Needs an Armory'; if (!c.scrap) return 'Already in top shape'; if (!Bs.pay(st, c)) return `Needs ${c.scrap} scrap`; it.cond = 100; return null; },
  salvage(st, it) {
    if (P.equippedBy(st, it.id)) return 'Unequip it first';
    st.items = st.items.filter((x) => x !== it);
    Bs.addRes(st, 'scrap', 6 + it.rar * 5); if (it.rar >= 2) Bs.addRes(st, 'parts', it.rar - 1);
    return null;
  },
  craft(st, kind) {
    if (!Bs.built(st, 'armory').length) return 'Needs an Armory';
    if (kind === 'suppressor') { if (!st.research.done.silencers) return 'Research Silenced Weapons'; if (!Bs.pay(st, { scrap: 30, parts: 2 })) return 'Needs 30 scrap, 2 parts'; P.makeItem(st, 'suppressor', 0, 100); return null; }
    if (kind === 'armor' && !st.research.done.armor_smith) return 'Research Armor Smithing';
    if (P.stash(st).length >= Bs.stashCap(st)) return 'Armory is full';
    if (!Bs.pay(st, { blueprints: 1, scrap: 60, parts: 4 })) return 'Needs 1 blueprint, 60 scrap, 4 parts';
    const pool = Object.keys(ITEMS).filter((k) => ITEMS[k].slot === (kind === 'armor' ? 'armor' : 'weapon') && k !== 'katana');
    const k = pick(st, pool), rar = weighted(st, [[1, 50], [2, 38], [3, 12]]);
    const it = P.makeItem(st, k, rar, 100);
    alert(st, 'g', `Crafted ${P.itemLabel(it)}`);
    return null;
  },
  // garage
  buildVehicle(st, k) {
    const V = VEHICLES[k];
    if (Bs.maxLvlOf(st, 'garage') < V.garage) return `Needs Garage level ${V.garage}`;
    if (V.research && !st.research.done[V.research]) return `Research ${RESEARCH[V.research].n}`;
    if (st.vehicles.length >= Bs.vehicleCap(st)) return 'Garage is full — upgrade it';
    if (!Bs.pay(st, V.cost)) return 'Not enough resources';
    Wd.makeVehicle(st, k);
    alert(st, 'g', `${V.n} ready`, 'Pick it when sending an expedition');
    return null;
  },
  scrapVehicle(st, v) { if (v.busy) return 'It is out'; st.vehicles = st.vehicles.filter((x) => x !== v); Bs.addRes(st, 'scrap', 30); return null; },
  // research
  researchCheck(st, k) {
    const R = RESEARCH[k];
    if (st.research.done[k]) return 'Done';
    if (!Bs.built(st, 'lab').length) return 'Build a Research Lab';
    for (const r of R.req) if (!st.research.done[r]) return `Needs ${RESEARCH[r].n}`;
    if (st.research.cur) return 'Already researching';
    if (!Bs.canAfford(st, R.cost)) return 'Not enough resources';
    return null;
  },
  research(st, k) { const why = api.researchCheck(st, k); if (why) return why; Bs.pay(st, RESEARCH[k].cost); st.research.cur = k; st.research.prog = 0; return null; },
  cancelResearch(st) { const k = st.research.cur; if (!k) return; Bs.refund(st, RESEARCH[k].cost, 0.5); st.research.cur = null; st.research.prog = 0; },
  // world
  send: (st, o) => Wd.sendExpedition(st, o),
  recall: (st, e) => Wd.recall(st, e),
  outpost: (st, l) => Wd.buildOutpost(st, l),
  extract: (st, A) => Rd.extract(st, A),
  // events
  resolveEvent: (st, i) => Ev.resolveEvent(st, i),
  closeReport: (st) => { st.report = null; },
};

export function trainCost(cls) { return { food: 15, scrap: 15 + (CLASSES[cls].unlock || 0) * 10 }; }
function finishTraining(st, w) {
  const cls = w.training.cls;
  st.workers = st.workers.filter((x) => x !== w);
  for (const b of st.base.buildings) b.workers = b.workers.filter((x) => x !== w.id);
  const s = P.makeSoldier(st, cls, { name: w.name, seed: w.seed, skills: w.skills, morale: w.morale });
  s.bite = w.bite;
  const br = Bs.built(st, 'barracks')[0] || st.base.buildings.find((b) => b.type === 'hq');
  if (br) { s.x = (br.x + br.w / 2) * T; s.y = (br.y + br.h + 0.7) * T; }
  alert(st, 'g', `${s.name} is now a ${CLASSES[cls].n}`, 'Ready for duty');
}

export function researchCheckDone(st) {
  const k = st.research.cur;
  if (k && st.research.prog >= RESEARCH[k].rp) {
    st.research.done[k] = true; st.research.cur = null; st.research.prog = 0;
    if (k === 'fortified_gate') st.base.gate.hp = Math.min(Bs.gateMaxHp(st), st.base.gate.hp * 2);
    alert(st, 'g', `Research complete: ${RESEARCH[k].n}`, RESEARCH[k].d);
    checkMilestones(st);
  }
}
void CLASS_ORDER; void BUILDINGS; void RES; void buildCost; void MAP_W; void randi; void N; void Wd;
