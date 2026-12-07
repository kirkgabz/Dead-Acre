// Simulation tests: run with `node --test tests/`
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, step, tick, api, dayOf, tod, STEP, score } from '../src/sim/sim.js';
import { serialize, deserialize } from '../src/sim/save.js';
import { RES, BUILDINGS, ITEMS, LOC_TYPES } from '../src/sim/data.js';
import * as Bs from '../src/sim/base.js';
import { eventView } from '../src/sim/events.js';
import { raidArena, canExtract } from '../src/sim/raid.js';
import { availableSoldiers } from '../src/sim/world.js';

function finite(st) {
  for (const k of RES) assert.ok(Number.isFinite(st.res[k]) && st.res[k] >= 0, `res ${k}=${st.res[k]}`);
  for (const s of st.soldiers) { assert.ok(Number.isFinite(s.hp), `hp ${s.name}`); assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y), `pos ${s.name}`); }
  for (const A of Object.values(st.arenas)) for (const z of A.zombies) assert.ok(Number.isFinite(z.x) && Number.isFinite(z.y) && Number.isFinite(z.hp), 'zombie');
  for (const b of st.base.buildings) assert.ok(Number.isFinite(b.hp), `building ${b.type}`);
}

// a simple autopilot so the game can play itself
function bot(st, o = {}) {
  while (st.eventQueue.length) {
    const v = eventView(st, st.eventQueue[0]);
    const i = v.choices.findIndex((c) => !c.disabled);
    assert.ok(i >= 0, 'event with no enabled choice: ' + st.eventQueue[0].id);
    api.resolveEvent(st, i);
  }
  if (st.report) api.closeReport(st);
  for (const s of st.soldiers) if (s.pendingPerk) api.choosePerk(st, s, s.pendingPerk[0]);
  const m = tod(st);
  if (m > 1100 && m < 1110 && !st.flags.manned) {
    const hunter = st.soldiers.find((s) => s.cls === 'brawler' && s.where === 'base');
    api.autoMan(st); st.flags.manned = dayOf(st);
    if (hunter) { api.unstation(st, [hunter.id]); hunter.stance = 'aggr'; if (hunter.squad != null) api.setSquad(st, hunter, null); }
  }
  if (m > 700 && m < 706) api.autoAssign(st);
  if (m > 500 && m < 510 && st.flags.manned) { st.flags.manned = 0; api.unstation(st, st.soldiers.map((s) => s.id)); api.repairAll(st); }
  if (o.expeditions && m > 450 && m < 460 && !st.expeditions.length && dayOf(st) > 1) {
    const free = availableSoldiers(st);
    const loc = st.world.locs.filter((l) => l.seen).sort((a, b) => a.danger - b.danger || Math.hypot(a.x - 1200, a.y - 800) - Math.hypot(b.x - 1200, b.y - 800))[0];
    if (free.length >= 3 && loc) api.send(st, { members: free.slice(0, 2).map((s) => s.id), loc: loc.id, mode: 'auto', obj: 'scavenge', dur: 120 });
  }
  if (o.build && m > 600 && m < 606) {
    for (const t of ['ammo', 'workshop', 'generator', 'infirmary', 'radio']) {
      if (Bs.built(st, t).length || st.base.buildings.some((b) => b.type === t)) continue;
      if (Bs.buildCheck(st, t)) continue;
      const f = st.base.fence;
      outer: for (let y = f.y0 + 2; y < f.y1 - 1; y++) for (let x = f.x0 + 2; x < f.x1 - 1; x++) if (!Bs.placeCheck(st, t, x, y)) { api.place(st, t, x, y); break outer; }
      break;
    }
  }
}
function run(st, minutes, o) {
  const end = st.time + minutes;
  let guard = 0;
  while (st.time < end && !st.over && guard++ < 2e6) { bot(st, o); step(st, STEP); }
}

test('new game is sane', () => {
  const st = newGame({ seed: 12345 });
  assert.equal(dayOf(st), 1);
  assert.equal(st.soldiers.length, 4);
  assert.equal(st.workers.length, 8);
  assert.ok(st.world.locs.length >= 20, 'locations generated: ' + st.world.locs.length);
  assert.ok(st.world.locs.some((l) => l.seen), 'some locations visible');
  assert.ok(Object.keys(st.base.walls).length > 50);
  for (const b of st.base.buildings) assert.equal(b.lvl, b.type === 'shelter' ? 2 : 1);
  assert.ok(Bs.beds(st) >= st.workers.length + st.soldiers.length, 'everyone has a bed on day 1');
  assert.ok(st.workers.every((w) => w.job != null), 'all starting workers assigned');
  finite(st);
});

test('same seed gives same world', () => {
  const a = newGame({ seed: 7 }), b = newGame({ seed: 7 });
  assert.equal(JSON.stringify(a.world.locs), JSON.stringify(b.world.locs));
});

test('placement rules', () => {
  const st = newGame({ seed: 1 });
  const f = st.base.fence;
  assert.ok(Bs.placeCheck(st, 'workshop', f.x0, f.y0 + 2), 'cannot place on the fence');
  assert.ok(Bs.placeCheck(st, 'spikes', f.x0 + 3, f.y0 + 3), 'traps go outside');
  assert.equal(Bs.placeCheck(st, 'spikes', f.x0 - 3, f.y0 + 3), null);
  const r = api.place(st, 'spikes', f.x0 - 3, f.y0 + 3);
  assert.ok(r.err, 'spikes need a workshop: ' + JSON.stringify(r));
});

test('first night: horde comes, walls hold, dawn report', () => {
  const st = newGame({ seed: 99 });
  run(st, 1440 - 420 + 420); // to day 2, 07:00
  assert.equal(dayOf(st), 2);
  assert.ok(st.stats.kills > 0, 'killed some zombies: ' + st.stats.kills);
  assert.ok(!st.over, 'survived night 1');
  assert.ok(st.stats.days >= 1);
  finite(st);
});

test('a week with expeditions, building and save/load round trips', () => {
  let st = newGame({ seed: 4242 });
  for (let d = 0; d < 8 && !st.over; d++) {
    run(st, 1440, { expeditions: true, build: true });
    finite(st);
    const json = serialize(st);
    st = deserialize(json);
    assert.equal(serialize(st).length > 1000, true);
  }
  assert.ok(st.stats.expeditions > 0 || st.over, 'expeditions came back');
  console.log(`  day ${dayOf(st)} kills ${st.stats.kills} lost ${st.stats.lost} soldiers ${st.soldiers.length} workers ${st.workers.length} items ${st.items.length} score ${score(st)} over=${st.over && st.over.reason}`);
});

test('manual raid: arena, looting, extraction', () => {
  const st = newGame({ seed: 555 });
  const loc = st.world.locs.filter((l) => l.seen).sort((a, b) => a.danger - b.danger)[0];
  const ids = st.soldiers.slice(0, 3).map((s) => s.id);
  const r = api.send(st, { members: ids, loc: loc.id, mode: 'raid' });
  assert.ok(r.e, r.err);
  run(st, r.e.travel + 10);
  const A = raidArena(st);
  assert.ok(A, 'raid arena exists');
  assert.ok(A.loot.length > 0, 'containers to loot');
  const s = st.soldiers.find((x) => x.id === ids[0]);
  const c = A.loot[0];
  api.search(st, [s.id], c.id);
  for (let i = 0; i < 600 && !c.done && !s.gone; i++) step(st, STEP);
  assert.ok(c.done || s.gone, 'container searched');
  // walk everyone back to the exit and extract
  api.move(st, ids.filter((id) => st.soldiers.some((x) => x.id === id)), A.exit.x, A.exit.y);
  for (let i = 0; i < 900 && !canExtract(st, A); i++) step(st, STEP);
  if (st.soldiers.some((x) => ids.includes(x.id))) {
    assert.ok(canExtract(st, A), 'everyone reached the exit');
    assert.equal(api.extract(st, A), null);
    assert.ok(!raidArena(st), 'arena closed');
  }
  finite(st);
});

test('blood moon night spawns the Hive Mother', () => {
  const st = newGame({ seed: 777 });
  st.time = 6 * 1440 + 1190; // day 7, 19:50
  st.res.ammo = 2000;
  run(st, 400);
  assert.ok(st.night && st.night.bm, 'night 7 is a blood moon');
  assert.ok(st.night.waves.every((w) => w.done), 'all waves released');
  const hive = st.stats.killsBy.hive || st.arenas.base.zombies.some((z) => z.t === 'hive');
  assert.ok(hive || st.over, 'hive mother appeared');
  finite(st);
});

test('data integrity', () => {
  for (const [k, b] of Object.entries(BUILDINGS)) { assert.equal(b.slots.length, b.maxLvl, k + ' slots'); if (b.soldierSlots) assert.equal(b.soldierSlots.length, b.maxLvl, k); }
  for (const [k, L] of Object.entries(LOC_TYPES)) for (const [g] of L.gear) assert.ok(ITEMS[g], `${k} gear ${g}`);
});

test('long endless run stays stable', () => {
  const st = newGame({ seed: 2026 });
  run(st, 1440 * 20, { expeditions: true, build: true });
  finite(st);
  console.log(`  20-day run: day ${dayOf(st)} nights ${st.stats.days} kills ${st.stats.kills} soldiers ${st.soldiers.length} workers ${st.workers.length} over=${st.over && st.over.reason}`);
});
void tick;
