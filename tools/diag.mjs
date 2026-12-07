// Diagnostic: autopilot run with nightly summaries.  node tools/diag.mjs [seed] [days]
import { newGame, step, api, dayOf, tod, STEP } from '../src/sim/sim.js';
import * as Bs from '../src/sim/base.js';
import { eventView } from '../src/sim/events.js';
import { availableSoldiers } from '../src/sim/world.js';
const seed = +(process.argv[2] || 2026), days = +(process.argv[3] || 12);
const st = newGame({ seed });
function bot() {
  while (st.eventQueue.length) { const v = eventView(st, st.eventQueue[0]); api.resolveEvent(st, v.choices.findIndex((c) => !c.disabled)); }
  if (st.report) { const r = st.report; console.log(`night ${r.day}: horde ${r.horde} kills ${r.kills} lost [${r.lost}] breaches ${r.breaches} walls ${r.wallsBefore}->${r.walls}% ammo used ${r.used.ammo} | ammo ${Math.round(st.res.ammo)} food ${Math.round(st.res.food)} water ${Math.round(st.res.water)} sold ${st.soldiers.length} work ${st.workers.length} morale ${r.morale}`); api.closeReport(st); }
  for (const s of st.soldiers) if (s.pendingPerk) api.choosePerk(st, s, s.pendingPerk[0]);
  const m = tod(st);
  if (m > 1100 && m < 1110 && !st.flags.manned) { const h = st.soldiers.find((s) => s.cls === 'brawler' && s.where === 'base'); api.autoMan(st); st.flags.manned = 1; if (h) { api.unstation(st, [h.id]); h.stance = 'aggr'; if (h.squad != null) api.setSquad(st, h, null); } }
  if (m > 500 && m < 510 && st.flags.manned) { st.flags.manned = 0; api.unstation(st, st.soldiers.map((s) => s.id)); api.repairAll(st); }
  if (m > 700 && m < 706) api.autoAssign(st);
  if (m > 450 && m < 460 && !st.expeditions.length && dayOf(st) > 1) {
    const free = availableSoldiers(st);
    const loc = st.world.locs.filter((l) => l.seen).sort((a, b) => a.danger - b.danger || Math.hypot(a.x - 1200, a.y - 800) - Math.hypot(b.x - 1200, b.y - 800))[0];
    if (free.length >= 3 && loc) api.send(st, { members: free.slice(0, 2).map((s) => s.id), loc: loc.id, mode: 'auto', obj: 'scavenge', dur: 120 });
  }
  if (m > 600 && m < 606) for (const t of ['ammo', 'workshop', 'generator', 'infirmary', 'radio']) {
    if (st.base.buildings.some((b) => b.type === t)) continue;
    if (Bs.buildCheck(st, t)) break;
    const f = st.base.fence;
    outer: for (let y = f.y0 + 2; y < f.y1 - 1; y++) for (let x = f.x0 + 2; x < f.x1 - 1; x++) if (!Bs.placeCheck(st, t, x, y)) { api.place(st, t, x, y); break outer; }
    break;
  }
}
let last = 0;
while (dayOf(st) <= days && !st.over) {
  bot(); step(st, STEP);
  if (process.env.DUMP && dayOf(st) === +process.env.DUMP && tod(st) > 60 && !st.flags.dumped) {
    st.flags.dumped = 1;
    const { stats } = await import('../src/sim/people.js');
    for (const s of st.soldiers) console.log('  SOL', s.cls, JSON.stringify(s.station), 'tile', Math.floor(s.x / 32), Math.floor(s.y / 32), 'path', s.path && s.path.length, 'cd', s.cd.toFixed(1), 'tgt', !!s.tgt, 'zd', st.arenas.base.zombies.map((z) => Math.round(Math.hypot(z.x - s.x, z.y - s.y))).join(','), 'noAmmo', s.noAmmo, 'arena', s.arena, s.where);
    for (const z of st.arenas.base.zombies) console.log('  Z', z.t, Math.floor(z.x / 32), Math.floor(z.y / 32), 'hp', Math.round(z.hp), 'wander', z.wander, 'flee', z.flee);
  }
  if (process.argv[4] && st.clock - last > 20 && (tod(st) > 1200 || tod(st) < 300)) { last = st.clock; const zs = st.arenas.base.zombies; console.log(`  ${dayOf(st)} ${Math.floor(tod(st) / 60)}h z=${zs.length} in=${zs.filter((z) => Bs.inside(st, Math.floor(z.x / 32), Math.floor(z.y / 32))).length} ammo=${Math.round(st.res.ammo)} st=${st.soldiers.map((s) => s.cls[0] + (s.station ? s.station.k[0] : '-') + Math.round(s.hp)).join(',')} dmg=${st.base.buildings.filter((b) => b.hp < b.maxHp).map((b) => b.type + Math.round(b.hp)).join(' ')}`); }
}
console.log('END day', dayOf(st), 'over', st.over && st.over.reason, 'kills', st.stats.kills, 'buildings', st.base.buildings.map((b) => b.type + b.lvl).join(' '));
console.log(st.graveyard.map((g) => `  RIP ${g.name} (${g.cls}) day ${g.day}: ${g.cause}`).join('\n'));
console.log(st.log.slice(-25).map((l) => l.txt).join('\n'));
