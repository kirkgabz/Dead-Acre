// Event cards with choices. Base events fire during the day; expedition events at a location.
import { CLASSES, CLASS_ORDER, ITEMS, LOC_TYPES, BUILDINGS, BASE_WX, BASE_WY } from './data.js';
import { rand, randi, randf, pick, chance, weighted, shuffle } from './rng.js';
import { makeWorker, makeSoldier, makeItem, giveBite, biteEarly, moraleAll, changeMorale, everyone, itemLabel, stats } from './people.js';
import { canAfford, pay, addRes, soldierCap, built, gateMaxHp, maxLvlOf } from './base.js';
import { killSoldier } from './combat.js';
import { fight, reveal, locById, kmOf, squadLabel } from './world.js';
import { rollGear, rollRes, addBag } from './loot.js';
import { alert } from './log.js';
import { nid } from './people.js';

const day = (st) => Math.floor(st.time / 1440) + 1;
const fmt = (c) => Object.entries(c).map(([k, v]) => `${v} ${k}`).join(', ');
const atBase = (st) => st.soldiers.filter((s) => s.where === 'base' && s.arena === 'base');
const rel = (st, f, d) => { st.factions[f].rel = Math.max(-100, Math.min(100, st.factions[f].rel + d)); };
const unlockedClasses = (st) => CLASS_ORDER.filter((c) => !CLASSES[c].unlock || maxLvlOf(st, 'barracks') >= CLASSES[c].unlock);

export const EVENTS = {
  // ------------------------------------------------------------ base
  family: {
    title: 'A family at the gate', art: 'family',
    text: () => 'A man, a woman and a teenage boy wave at the gate. They are thin and frightened, and the boy keeps his sleeve pulled down.',
    choices: (st) => [
      { t: 'Let them in', sub: '+3 workers', run: (st) => { const ws = [makeWorker(st), makeWorker(st), makeWorker(st)]; ws.forEach((w) => (w.morale = 50)); if (chance(st, 0.25)) { giveBite(st, ws[2], true); } return `${ws.map((w) => w.name).join(', ')} join the camp.`; } },
      { t: 'Give them food and send them on', sub: '-15 food, morale up', cost: { food: 15 }, run: (st) => { moraleAll(st, 3); rel(st, 'greenway', 5); return 'They thank you and head for the valley.'; } },
      { t: 'Turn them away', sub: 'Morale down', run: (st) => { moraleAll(st, -5); return 'Nobody speaks much at dinner.'; } },
    ],
  },
  raiders: {
    title: 'Rust Dogs at the gate', art: 'raiders',
    text: (st, c) => `Six armed raiders block the road. Their leader wants ${fmt(c.data.demand)} or they will "take it the hard way".`,
    choices: (st, c) => [
      { t: 'Pay the tribute', sub: fmt(c.data.demand), cost: c.data.demand, run: (st) => { rel(st, 'rust', 10); return 'They load up and leave, laughing.'; } },
      { t: 'Fight them off', sub: 'Needs 4 soldiers at the base', disabled: atBase(st).length < 4, run: (st) => {
        const hurt = [];
        for (const s of atBase(st)) if (chance(st, 0.25)) { s.hp -= 30; hurt.push(s.name); if (s.hp <= 0) killSoldier(st, s, 'Shot by Rust Dogs raiders'); }
        addRes(st, 'ammo', 25); rel(st, 'rust', -25); moraleAll(st, 5);
        return `The raiders scatter and leave 25 ammo behind.${hurt.length ? ' Wounded: ' + hurt.join(', ') + '.' : ''}`;
      } },
      { t: 'Refuse', sub: 'They will take it out on the gate', run: (st) => {
        st.base.gate.hp = Math.round(st.base.gate.hp * 0.5); rel(st, 'rust', -15);
        const lost = {}; for (const k of ['food', 'ammo']) { lost[k] = Math.floor(st.res[k] * 0.15); st.res[k] -= lost[k]; }
        return `They shoot up the gate and grab ${fmt(lost)} on the way out.`;
      } },
    ],
  },
  trader: {
    title: 'Free Traders caravan', art: 'trader',
    text: () => 'A convoy of armoured pickups pulls up. "We take scrap, food, ammo. Best prices this side of the river."',
    choices: (st, c) => [
      ...c.data.deals.map((d) => ({ t: `Trade ${fmt(d.give)}`, sub: `for ${d.item ? d.item : fmt(d.get)}`, cost: d.give, run: (st) => { if (d.get) for (const k in d.get) addRes(st, k, d.get[k]); if (d.itemK) makeItem(st, d.itemK, d.rar, 90); rel(st, 'traders', 3); return 'Done. "Pleasure doing business."'; } })),
      { t: 'No thanks', run: () => 'The convoy rolls on.' },
    ],
  },
  sick: {
    title: 'Fever in the shelter', art: 'sick',
    text: () => 'Three people woke up sweating and shaking. Not a bite — just a bad flu. But it spreads.',
    choices: (st) => [
      { t: 'Treat them', sub: '-3 medicine', cost: { medicine: 3 }, run: () => 'Two days of rest and they are fine.' },
      { t: 'Quarantine them', sub: '2 workers off sick for 2 days', run: (st) => { const ws = shuffle(st, st.workers.slice()).slice(0, 2); ws.forEach((w) => (w.sick = 2)); return `${ws.map((w) => w.name).join(' and ')} are kept apart.`; } },
      { t: 'Let it run its course', sub: 'Risky', run: (st) => { const ws = shuffle(st, st.workers.slice()).slice(0, 3); ws.forEach((w) => (w.sick = 3)); moraleAll(st, -5); return `${ws.length} workers are down with fever.`; } },
    ],
  },
  dog: {
    title: 'A stray dog', art: 'dog',
    text: () => 'A scruffy shepherd dog has been circling the fence all morning. It wags when anyone looks at it.',
    choices: () => [
      { t: 'Adopt it', sub: 'Morale up, eats a little', run: (st) => { st.flags.dog = true; moraleAll(st, 6); return 'The dog sleeps by the gate from now on. It growls before anyone else hears them coming.'; } },
      { t: 'Shoo it away', run: () => 'It trots off toward the city.' },
    ],
  },
  supply_drop: {
    title: 'A flare over the city', art: 'drop',
    text: () => 'A cargo plane drones overhead and a parachute drifts down past the rooftops. Military supplies — if you get there first.',
    choices: () => [
      { t: 'Mark it on the map', sub: 'Gone in 2 days', run: (st) => { const l = addDrop(st); return `Marked ${l.name}, ${kmOf(l).toFixed(1)} km out.`; } },
    ],
  },
  radio_plea: {
    title: 'Voices on the radio', art: 'radio',
    text: (st, c) => `"...anyone... we're holed up in ${locById(st, c.data.loc)?.name || 'the city'}... four of us... please."`,
    choices: (st, c) => [
      { t: 'Tell them help is coming', sub: 'More survivors there', run: (st) => { const l = locById(st, c.data.loc); if (l) { l.surv = 3; reveal(st, l.x, l.y, 160); } return 'They cry with relief. Better hurry.'; } },
      { t: 'Stay silent', run: (st) => { moraleAll(st, -2); return 'The voices fade into static.'; } },
    ],
  },
  generator: {
    title: 'Generator sputtering', art: 'gen',
    text: () => 'The generator coughs black smoke and the lights flicker. Something in the injector is shot.',
    choices: (st) => [
      { t: 'Fix it now', sub: '-20 scrap', cost: { scrap: 20 }, run: () => 'Purring like new.' },
      { t: 'Run it anyway', sub: 'It may break', run: (st) => { if (chance(st, 0.55)) { for (const g of built(st, 'generator')) g.broken = true; return 'It dies with a bang. Repair it from its panel.'; } return 'It holds. For now.'; } },
    ],
  },
  deserter: {
    title: 'Someone wants to leave', art: 'deserter',
    text: (st, c) => { const s = st.soldiers.find((x) => x.id === c.data.sid); return `${s ? s.name : 'A soldier'} has packed a bag. "I can't do this anymore. I'm going to find my sister."`; },
    choices: (st, c) => [
      { t: 'Let them go', sub: 'They take their gear', run: (st) => { const s = st.soldiers.find((x) => x.id === c.data.sid); if (s) desert(st, s); return 'The gate closes behind them.'; } },
      { t: 'Talk them round over a meal', sub: '-15 food', cost: { food: 15 }, run: (st) => { const s = st.soldiers.find((x) => x.id === c.data.sid); if (s) changeMorale(st, s, 30); return 'They unpack. For now.'; } },
      { t: 'Order them to stay', sub: 'Their morale drops', run: (st) => { const s = st.soldiers.find((x) => x.id === c.data.sid); if (s) changeMorale(st, s, -10); return 'They stay, but they won’t look at you.'; } },
    ],
  },
  wanderer: {
    title: 'A lone survivor', art: 'wanderer',
    text: (st, c) => `A survivor with a ${ITEMS[c.data.wk].n.toLowerCase()} walks up to the gate. "I can shoot, I can carry. I just need somewhere to sleep."`,
    choices: (st, c) => [
      { t: `Take them as a ${CLASSES[c.data.cls].n}`, sub: 'Joins the army with their weapon', disabled: st.soldiers.length >= soldierCap(st), run: (st) => {
        const s = makeSoldier(st, c.data.cls, { weapon: false });
        const it = makeItem(st, c.data.wk, 1, 80); if (CLASSES[s.cls].cats.includes(ITEMS[it.k].cat)) s.gear.weapon = it.id;
        placeAtGate(st, s); return `${s.name} joins as a ${CLASSES[s.cls].n}.`;
      } },
      { t: 'Take them as a worker', sub: 'Their weapon goes to the armory', run: (st) => { const w = makeWorker(st); makeItem(st, c.data.wk, 1, 80); return `${w.name} joins the workers.`; } },
      { t: 'Send them away', run: () => 'They shrug and walk on.' },
    ],
  },
  greenway: {
    title: 'Greenway Collective', art: 'greenway',
    text: () => 'A rider from the valley farms: "We’re stronger together. Send us food for the winter and we’ll share our harvest after."',
    choices: (st) => [
      { t: 'Send 30 food', sub: 'Relations +25', cost: { food: 30 }, run: (st) => { rel(st, 'greenway', 25); return st.factions.greenway.rel >= 60 ? 'You are now allies. They will send food each week.' : 'They promise to remember it.'; } },
      { t: 'Decline politely', run: () => 'The rider nods and leaves.' },
    ],
  },
  hidden_bite: {
    title: 'A hidden bite', art: 'bite',
    text: (st, c) => { const s = st.soldiers.find((x) => x.id === c.data.sid); return `${s ? s.name : 'A soldier'} has been hiding a bite under a bandage. The skin around it is already grey.`; },
    choices: (st, c) => [
      { t: 'Treat it with medicine', sub: '-2 medicine', cost: { medicine: 2 }, run: (st) => { const s = st.soldiers.find((x) => x.id === c.data.sid); if (!s) return 'Too late.'; if (biteEarly(st, s) || chance(st, 0.35)) { s.bite = null; return `${s.name} will live.`; } s.bite.hidden = false; return 'The infection is too far along. Find a medic fast.'; } },
      { t: 'Quarantine them', sub: 'The infirmary can try', run: (st) => { const s = st.soldiers.find((x) => x.id === c.data.sid); if (s && s.bite) s.bite.hidden = false; return 'They are moved to the infirmary under guard.'; } },
      { t: 'Put them down', sub: 'Morale falls hard', run: (st) => { const s = st.soldiers.find((x) => x.id === c.data.sid); if (s) { killSoldier(st, s, 'Put down before turning'); moraleAll(st, -6); } return 'It is done quietly, behind the barracks.'; } },
    ],
  },

  // ------------------------------------------------------------ expeditions
  locked_room: {
    title: 'A locked storeroom', art: 'door', exp: true,
    text: (st, c) => `${squadName(st, c)} found a steel door with a padlock at ${locName(st, c)}. Something rattles behind it — or it’s just the wind.`,
    choices: (st, c) => [
      { t: 'Force it open', sub: 'Loud', run: (st) => { const e = ex(st, c); const l = locById(st, e.loc); addBag(e.bag, rollRes(st, l.type, 1.6)); e.noise += 30; let r = 'Crates of supplies inside.'; if (chance(st, 0.45)) { const g = rollGear(st, l.type, l.danger); e.bag.items.push(g); r += ` And a ${ITEMS[g.k].n}.`; } return r; } },
      { t: 'Pick the lock', sub: 'Needs a Scout or Engineer', disabled: !hasCls(st, c, ['scout', 'engineer']), run: (st) => { const e = ex(st, c); const l = locById(st, e.loc); e.left -= 20; if (chance(st, 0.75)) { addBag(e.bag, rollRes(st, l.type, 1.3)); if (chance(st, 0.35)) { const g = rollGear(st, l.type, l.danger); e.bag.items.push(g); return `Quiet work. Inside: supplies and a ${ITEMS[g.k].n}.`; } return 'Quiet work. Supplies inside.'; } return 'The pick snaps. Twenty minutes wasted.'; } },
      { t: 'Leave it', run: () => 'They move on.' },
    ],
  },
  trapped: {
    title: 'Someone is trapped', art: 'trapped', exp: true,
    text: (st, c) => `Under a collapsed shelf at ${locName(st, c)}, a woman is pinned and calling out. The noise is drawing attention.`,
    choices: (st, c) => [
      { t: 'Dig her out', sub: '+30 minutes, risky', run: (st) => { const e = ex(st, c); e.left -= 30; const ms = members(st, c); if (chance(st, 0.25) && ms.length) { const s = pick(st, ms); if (chance(st, 0.4)) { giveBite(st, s); alert(st, 'r', `${s.name} was bitten`, 'Pulling a survivor from the rubble'); } s.hp -= 15; } if (chance(st, 0.8)) { e.bag.survivors++; return 'She is bruised but alive, and grateful.'; } return 'By the time they reach her, she is gone.'; } },
      { t: 'Leave her', sub: 'Morale down', run: (st) => { for (const s of members(st, c)) changeMorale(st, s, -8); return 'Nobody talks on the way.'; } },
    ],
  },
  horde_pass: {
    title: 'A horde is passing', art: 'horde', exp: true,
    text: (st, c) => `Hundreds of shapes shuffle down the street outside ${locName(st, c)}. ${squadName(st, c)} has seconds to decide.`,
    choices: (st, c) => [
      { t: 'Hide and wait', sub: 'Lose 40 minutes', run: (st) => { ex(st, c).left -= 40; return 'An hour of held breath. They pass.'; } },
      { t: 'Open fire', sub: 'Big fight, lots of experience', run: (st) => { const e = ex(st, c); const l = locById(st, e.loc); fight(st, e, l, members(st, c), 260 + day(st) * 8); return e.members.length ? 'A long, loud fight. They hold.' : 'The horde swallows them.'; } },
      { t: 'Slip away home', sub: 'Keep what you have', run: (st) => { const e = ex(st, c); e.phase = 'back'; e.left = e.travel; return 'They back out through a side door.'; } },
    ],
  },
  stash: {
    title: 'A hidden stash', art: 'stash', exp: true,
    text: (st, c) => `A loose floorboard at ${locName(st, c)} hides a bundle wrapped in a raincoat.`,
    choices: (st, c) => [
      { t: 'Take it', sub: 'Could be trapped', run: (st) => { const e = ex(st, c); addBag(e.bag, { ammo: randi(st, 10, 30), medicine: randi(st, 1, 3) }); if (chance(st, 0.2)) { const s = pick(st, members(st, c)); if (s) { s.hp -= 25; return `Ammo and medicine — and a grenade tripwire. ${s.name} is hurt.`; } } return 'Ammo and medicine. Someone’s loss.'; } },
      { t: 'Leave it', run: () => 'Not worth the risk.' },
    ],
  },
  stranger: {
    title: 'A wounded stranger', art: 'stranger', exp: true,
    text: (st, c) => `A man in a torn jacket sits against a wall at ${locName(st, c)}, clutching his leg. A rifle lies beside him.`,
    choices: (st, c) => [
      { t: 'Patch him up', sub: '1 medicine from the pack', disabled: (ex(st, c)?.pack.medicine || 0) < 1, run: (st) => { const e = ex(st, c); e.pack.medicine--; e.bag.survivors++; rel(st, 'traders', 5); return 'He limps along with you. "I owe you."'; } },
      { t: 'Take his rifle', sub: 'Morale down', run: (st) => { const e = ex(st, c); e.bag.items.push({ k: 'hunting_rifle', rar: randi(st, 0, 2), cond: randi(st, 50, 90) }); for (const s of members(st, c)) changeMorale(st, s, -5); return 'He curses you as you walk away.'; } },
      { t: 'Walk away', run: () => 'You leave him to it.' },
    ],
  },
  tripwire: {
    title: 'Tripwire', art: 'tripwire', exp: true,
    text: (st, c) => `A thin wire across the doorway at ${locName(st, c)}, tied to a can of nails and a shotgun shell.`,
    choices: (st, c) => [
      { t: 'Disarm it', sub: hasCls(st, c, ['engineer']) ? 'Engineer present' : 'No engineer — risky', run: (st) => { const e = ex(st, c); if (hasCls(st, c, ['engineer']) || chance(st, 0.5)) { addBag(e.bag, { parts: 2, scrap: 5 }); return 'Disarmed. Good parts in that trap.'; } const s = pick(st, members(st, c)); if (s) { s.hp -= 30; if (s.hp <= 0) killSoldier(st, s, 'Killed by a booby trap', false); } return `It goes off. ${s ? s.name + ' takes the blast.' : ''}`; } },
      { t: 'Go around', sub: '+20 minutes', run: (st) => { ex(st, c).left -= 20; return 'The long way round.'; } },
    ],
  },
  rivals: {
    title: 'Rival scavengers', art: 'raiders', exp: true,
    text: (st, c) => `Rust Dogs are already picking ${locName(st, c)} clean. They have seen ${squadName(st, c)}.`,
    choices: (st, c) => [
      { t: 'Pay them off', sub: '20 ammo from the pack', disabled: (ex(st, c)?.pack.ammo || 0) < 20, run: (st) => { ex(st, c).pack.ammo -= 20; rel(st, 'rust', 5); return 'They take the ammo and let you work.'; } },
      { t: 'Fight', sub: 'Take their haul', run: (st) => { const e = ex(st, c); const l = locById(st, e.loc); fight(st, e, l, members(st, c), 140 + day(st) * 5); if (e.members.length) { addBag(e.bag, { ammo: 15, food: 10 }); rel(st, 'rust', -15); return 'The raiders flee and leave their haul.'; } return 'It went badly.'; } },
      { t: 'Back off', sub: 'Head home', run: (st) => { const e = ex(st, c); e.phase = 'back'; e.left = e.travel; return 'Not today.'; } },
    ],
  },
};

export function desert(st, s) {
  s.gone = true;
  for (const q of st.squads) q.members = q.members.filter((m) => m !== s.id);
  for (const b of st.base.buildings) b.soldiers = b.soldiers.filter((m) => m !== s.id);
  for (const e of st.expeditions) e.members = e.members.filter((m) => m !== s.id);
  const ids = new Set([s.gear.weapon, s.gear.armor, s.gear.utility]);
  st.items = st.items.filter((i) => !ids.has(i.id));
  st.soldiers = st.soldiers.filter((x) => x !== s);
  st.stats.deserted = (st.stats.deserted || 0) + 1;
  moraleAll(st, -3);
  alert(st, 'r', `${s.name} left the camp`, 'Took their gear with them');
}
function ex(st, c) { return st.expeditions.find((e) => e.id === c.exp); }
function members(st, c) { const e = ex(st, c); return e ? e.members.map((id) => st.soldiers.find((s) => s.id === id)).filter(Boolean) : []; }
function hasCls(st, c, cls) { return members(st, c).some((s) => cls.includes(s.cls)); }
function locName(st, c) { const e = ex(st, c); const l = e && locById(st, e.loc); return l ? l.name : 'the site'; }
function squadName(st, c) { const e = ex(st, c); return e ? squadLabel(st, e) : 'The squad'; }
function placeAtGate(st, s) { const f = st.base.fence; s.x = (f.x1 - 2) * 32; s.y = ((f.y0 + f.y1) >> 1) * 32; s.arena = 'base'; s.where = 'base'; }

export function addDrop(st) {
  let x = BASE_WX, y = BASE_WY;
  for (let k = 0; k < 50; k++) {
    const a = rand(st) * 6.283, r = randf(st, 420, 900);
    x = BASE_WX + Math.cos(a) * r; y = BASE_WY + Math.sin(a) * r * 0.68;
    if (x > 90 && y > 90 && x < 2310 && y < 1510 && !st.world.locs.some((l) => Math.hypot(l.x - x, l.y - y) < 110)) break;
  }
  const l = { id: nid(st), type: 'drop', name: 'Supply Drop', x: Math.round(x), y: Math.round(y), danger: 3, loot: 100, infest: 30, seen: true, lastVisit: day(st), cleared: false, outpost: false, surv: 0, until: day(st) + 2 };
  st.world.locs.push(l);
  reveal(st, l.x, l.y, 120);
  return l;
}

// choose a daytime base event (or null)
export function rollBaseEvent(st) {
  const d = day(st), F = st.factions;
  const hs = st.flags.hiddenBite && st.soldiers.find((s) => s.id === st.flags.hiddenBite && s.bite && s.bite.hidden);
  if (hs) { st.flags.hiddenBite = null; return { id: 'hidden_bite', data: { sid: hs.id } }; }
  const low = st.soldiers.find((s) => s.morale < 22 && s.where === 'base');
  const opts = [
    ['family', d >= 2 ? 3 : 0], ['raiders', d >= 4 && F.rust.rel < 40 ? 2 + d * 0.05 : 0], ['trader', F.traders.rel > -30 ? 3 : 0],
    ['sick', st.workers.length >= 6 ? 1.2 : 0], ['dog', st.flags.dog ? 0 : 0.7], ['supply_drop', d >= 3 && !st.world.locs.some((l) => l.type === 'drop') ? 1.5 : 0],
    ['radio_plea', built(st, 'radio').length ? 1.5 : 0], ['generator', built(st, 'generator').some((g) => !g.broken) ? 0.8 : 0],
    ['deserter', low ? 3 : 0], ['wanderer', d >= 2 ? 1.8 : 0], ['greenway', F.greenway.rel < 60 && d >= 3 ? 1 : 0],
  ];
  const id = weighted(st, opts);
  if (!opts.find((o) => o[0] === id)[1]) return null;
  const c = { id, data: {} };
  if (id === 'raiders') { const k = 1 + d * 0.08; c.data.demand = { food: Math.round(25 * k), ammo: Math.round(35 * k) }; }
  if (id === 'trader') c.data.deals = traderDeals(st);
  if (id === 'radio_plea') { const ls = st.world.locs.filter((l) => ['hospital', 'residential', 'police'].includes(l.type)); if (!ls.length) return null; c.data.loc = pick(st, ls).id; }
  if (id === 'deserter') c.data.sid = low.id;
  if (id === 'wanderer') { const cls = pick(st, unlockedClasses(st).filter((x) => x !== 'medic')); c.data.cls = cls; c.data.wk = pick(st, Object.keys(ITEMS).filter((k) => ITEMS[k].slot === 'weapon' && CLASSES[cls].cats.includes(ITEMS[k].cat) && !ITEMS[k].minRar)); if (!c.data.wk) return null; }
  return c;
}
function traderDeals(st) {
  const all = [
    { give: { scrap: 40 }, get: { ammo: 60 } }, { give: { food: 40 }, get: { medicine: 4 } }, { give: { ammo: 60 }, get: { parts: 3 } },
    { give: { wood: 60 }, get: { fuel: 20 } }, { give: { scrap: 50 }, get: { food: 45 } }, { give: { medicine: 4 }, get: { ammo: 70 } },
    { give: { water: 40 }, get: { scrap: 35 } }, { give: { fuel: 25 }, get: { blueprints: 1 } },
  ];
  shuffle(st, all);
  const deals = all.slice(0, 2);
  const k = pick(st, ['assault_rifle', 'police_vest', 'combat_shotgun', 'marksman_rifle', 'riot_armor', 'night_vision']);
  const rar = randi(st, 1, 2);
  deals.push({ give: { scrap: 80 + rar * 30, parts: 2 }, itemK: k, rar, item: `${['', 'Uncommon', 'Rare'][rar]} ${ITEMS[k].n}` });
  if (st.factions.traders.rel >= 40) for (const d of deals) for (const r in d.give) d.give[r] = Math.round(d.give[r] * 0.8);
  return deals;
}

export function eventView(st, c) {
  const E = EVENTS[c.id];
  if (!E) return null;
  const choices = E.choices(st, c).map((ch) => ({ ...ch, disabled: !!ch.disabled || (ch.cost ? !canAfford(st, ch.cost) : false) }));
  return { title: E.title, art: E.art, text: E.text(st, c), choices, exp: !!E.exp };
}
export function resolveEvent(st, idx) {
  const c = st.eventQueue[0];
  if (!c) return null;
  const v = eventView(st, c);
  const ch = v && v.choices[idx];
  if (!ch || ch.disabled) return null;
  if (ch.cost && !pay(st, ch.cost)) return null;
  let out = '';
  if (EVENTS[c.id].exp && !ex(st, c)) out = 'The squad is gone.';
  else out = ch.run(st, c) || '';
  st.eventQueue.shift();
  const e = c.exp ? ex(st, c) : null;
  if (e) { e.waiting = false; e.log.push({ t: st.time, txt: `${v.title}: ${out}` }); }
  st.flags.lastEvent = { title: v.title, choice: ch.t, out };
  return out;
}
void BUILDINGS; void LOC_TYPES; void gateMaxHp; void itemLabel; void everyone; void stats; void weighted;
