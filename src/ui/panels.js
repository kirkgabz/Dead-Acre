// Drawer panels. Each returns { title, sub, icon, body, foot } HTML; actions use data-a attributes.
import { BUILDINGS, BUILD_ORDER, CLASSES, CLASS_ORDER, ITEMS, RESEARCH, VEHICLES, WALL_TIERS, SKILL_N, TRAITS, PERKS, ABILITIES, LOC_TYPES, FACTIONS, MILESTONES, RES, RES_INFO, ZOMBIES, buildCost, buildTime, fenceCost, FENCE_MAX, xpForLevel, MAX_LEVEL } from '../sim/data.js';
import * as Bs from '../sim/base.js';
import { stats, itemById, stash, canEquip, equippedBy, power, biteDuration } from '../sim/people.js';
import { kmOf, travelMin, availableSoldiers, expeditionCheck, squadLabel, outpostCost } from '../sim/world.js';
import { trainCost, api, dayOf } from '../sim/sim.js';
import { warnTime } from '../sim/night.js';
import { canExtract } from '../sim/raid.js';
import { buildingIcon } from '../render/buildings.js';
import { portraitURL } from '../render/units.js';
import { ic } from './icons.js';
import { esc, cost, resIc, clock, dur, n0, stars, itemName, itemStats, clsColor, bar, hpCol } from './fmt.js';

const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const pimg = (p, cls, o = {}) => `<img class="pt" style="--c:${o.civ ? '#6a6458' : clsColor(cls)}" src="${portraitURL(p, cls, o)}" alt="">`;
const btn = (a, label, o = {}) => `<button class="btn ${o.cls || ''}" data-a="${a}" ${Object.entries(o.d || {}).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')} ${o.off ? 'disabled' : ''} ${o.title ? `title="${esc(o.title)}"` : ''}>${o.icon ? ic(o.icon, o.is || 16) : ''}${label}</button>`;
const sec = (label, html, extra = '') => `<div class="sec"><div class="lbl">${label}${extra}</div>${html}</div>`;
export function statusOf(st, s) {
  if (s.where === 'exp') { const e = st.expeditions.find((x) => x.members.includes(s.id)); if (!e) return 'Away'; const l = st.world.locs.find((x) => x.id === e.loc); return `${e.mode === 'raid' && e.phase === 'site' ? 'Raiding' : e.phase === 'out' ? 'Heading to' : e.phase === 'back' ? 'Returning from' : 'At'} ${l ? l.name : '?'}`; }
  if (s.leaving) return 'Leaving through the gate';
  if (s.station) return s.station.k === 'wall' ? 'On the wall' : s.station.k === 'yard' ? 'Training in the yard' : 'In a watchtower';
  if (s.path) return 'Moving';
  return 'At the base';
}

// ================================================================ building
export function buildingPanel(G, b) {
  const st = G.st, ui = G.ui, d = BUILDINGS[b.type];
  const slots = Bs.slotsOf(b), maxSlots = Math.max(...d.slots);
  const chips = [];
  if (b.ruined) chips.push('<span class="chip bad">Ruined</span>');
  if (b.build) chips.push(`<span class="chip">${b.lvl ? 'Upgrading' : 'Building'} ${Math.round((1 - b.build.left / b.build.total) * 100)}%</span>`);
  if (d.use && b.lvl > 0) chips.push(b.powered === false ? '<span class="chip bad">No power</span>' : `<span class="chip good">${ic('bolt', 12)}${d.use} power</span>`);
  let body = `<div class="desc">${esc(d.desc)}</div>`;
  if (b.lvl > 0) body += `<div class="meter"><span class="mute" style="width:46px">HP</span>${bar(b.hp / b.maxHp, hpCol(b.hp / b.maxHp))}<span class="num">${n0(b.hp)}/${n0(b.maxHp)}</span></div>`;
  if (b.build) body += `<div class="meter"><span class="mute" style="width:46px">Build</span>${bar(1 - b.build.left / b.build.total)}<span class="num">${dur(b.build.left / buildSpeed(st))}</span></div>`;
  if (b.ruined) body += `<div class="desc red">Zombies wrecked it. Use Repair all to rebuild it (it works again at half health).</div>`;
  const prod = production(st, b);
  if (prod) body += sec('Output', `<div class="kv">${prod}</div>`);
  // workers
  if (maxSlots > 0) {
    const ws = b.workers.map((id) => st.workers.find((w) => w.id === id)).filter(Boolean);
    let h = '<div class="list">';
    for (const w of ws) h += `<div class="item">${pimg(w, null, { civ: true, bit: w.bite && !w.bite.hidden })}<div class="grow"><div class="t">${esc(w.name)}</div><small>${SKILL_N[d.skill]} ${stars(w.skills[d.skill])}${w.hp < w.maxHp * 0.4 ? ' · <span class="red">injured</span>' : ''}${w.morale < 30 ? ' · <span class="red">miserable</span>' : ''}</small></div>${btn('unassign', '', { cls: 'sm', icon: 'minus', d: { w: w.id }, title: 'Take off this job' })}</div>`;
    for (let i = ws.length; i < slots; i++) h += `<button class="item click" data-a="assignOpen" style="border-style:dashed;justify-content:center;color:var(--dim)">${ic('plus', 14)} Empty slot — assign a worker</button>`;
    if (slots < maxSlots && b.lvl > 0) h += `<div class="mute" style="font-size:12px">Upgrade for more slots (max ${maxSlots}).</div>`;
    h += '</div>';
    if (ui.assignOpen === b.id && ws.length < slots) {
      const idle = st.workers.filter((w) => !w.training && w.job !== b.id).sort((a, c) => (a.job ? 1 : 0) - (c.job ? 1 : 0) || c.skills[d.skill] - a.skills[d.skill]);
      h += `<div class="list scroll" style="max-height:220px">${idle.length ? idle.map((w) => { const jb = w.job ? Bs.bById(st, w.job) : null; return `<button class="item click" data-a="assign" data-w="${w.id}">${pimg(w, null, { civ: true })}<div class="grow" style="text-align:left"><div class="t">${esc(w.name)}</div><small>${stars(w.skills[d.skill])} · ${jb ? 'works at ' + BUILDINGS[jb.type].n : '<span class="green">idle</span>'}</small></div>${ic('plus', 16)}</button>`; }).join('') : '<div class="mute">No workers available. Rescue survivors on expeditions.</div>'}</div>`;
    }
    body += sec(`Workers ${ws.length}/${slots}`, h, ` <span style="margin-left:auto">${btn('autoassign', 'Auto', { cls: 'sm', title: 'Fill empty slots with the best idle workers' })}</span>`);
  }
  // soldier posts
  if (d.soldierSlots && b.lvl > 0) {
    const ss = b.soldiers.map((id) => st.soldiers.find((s) => s.id === id)).filter(Boolean);
    let h = '<div class="list">' + ss.map((s) => `<div class="item">${pimg(s, s.cls)}<div class="grow"><div class="t">${esc(s.name)}</div><small>${CLASSES[s.cls].n} · L${s.lvl}</small></div>${btn('unstationB', '', { cls: 'sm', icon: 'minus', d: { s: s.id } })}</div>`).join('');
    const free = Bs.soldierSlotsOf(b) - ss.length, nsel = [...ui.sel].filter((id) => { const s = st.soldiers.find((x) => x.id === id); return s && s.arena === 'base' && !b.soldiers.includes(id); }).length;
    if (free > 0) h += `<div class="mute" style="font-size:12px">${free} free post${free > 1 ? 's' : ''}. Select soldiers on the map, then tap this ${b.type === 'yard' ? 'yard' : 'tower'}.</div>`;
    h += '</div>';
    if (nsel && free > 0) h += btn('stationSel', `Station ${Math.min(nsel, free)} selected`, { cls: 'pri sm' });
    body += sec(b.type === 'yard' ? `Trainees ${ss.length}/${Bs.soldierSlotsOf(b)}` : `Lookouts ${ss.length}/${Bs.soldierSlotsOf(b)}`, h);
  }
  body += special(G, b);
  // footer
  let foot = '';
  if (!b.ruined && !b.build && b.lvl < d.maxLvl && b.lvl > 0) {
    const why = Bs.upgradeCheck(st, b), c = buildCost(b.type, b.lvl + 1);
    foot += `<div class="col grow" style="gap:4px"><button class="btn pri ${why ? 'why' : ''}" data-a="up" title="${esc(why || '')}">${ic('up', 16)} Upgrade to L${b.lvl + 1}</button><div class="row" style="justify-content:center;gap:10px">${cost(st, c)}<span class="mute" style="font-size:12px">${dur(buildTime(b.type, b.lvl + 1))}</span></div>${why ? `<div class="red" style="font-size:12px;text-align:center">${esc(why)}</div>` : ''}</div>`;
  } else if (b.lvl >= d.maxLvl) foot += `<div class="grow mute" style="align-self:center">Fully upgraded</div>`;
  if (b.ruined || b.hp < b.maxHp) foot += btn('repairAll', 'Repair', { icon: 'wrench', title: 'Repair all walls and buildings' });
  if (b.type !== 'hq') {
    foot += btn('move', '', { icon: 'move', title: 'Move' });
    foot += ui.confirm === 'demolish' + b.id ? btn('demolish2', 'Confirm', { cls: 'red' }) : btn('demolish', '', { icon: 'trash', title: 'Demolish (refunds half)' });
  }
  return { title: d.n, sub: `Level ${Math.max(1, b.lvl)}${d.maxLvl > 1 ? ' / ' + d.maxLvl : ''} ${chips.join(' ')}`, img: buildingIcon(b.type, Math.max(1, b.lvl), 96), body, foot };
}
function buildSpeed(st) { const hq = st.base.buildings.find((b) => b.type === 'hq'); return 1 + 0.3 * (hq ? Bs.staffPower(st, hq) : 0); }
function production(st, b) {
  if (b.lvl <= 0 || b.ruined) return '';
  const p = Bs.staffPower(st, b), lm = 1 + 0.15 * (b.lvl - 1), r = (k, v, per = 'day') => `<span>${resIc(k)} ${RES_INFO[k] ? RES_INFO[k].n : k}</span><span class="${v < 0 ? 'red' : 'green'}">${v > 0 ? '+' : ''}${Math.round(v * 10) / 10} / ${per}</span>`;
  switch (b.type) {
    case 'farm': return r('food', 7 * p * lm * (st.research.done.hydroponics ? 1.3 : 1)) + (st.research.done.hydroponics ? '' : r('water', -1.5 * b.workers.length));
    case 'water': return r('water', 9 * p * lm);
    case 'workshop': return r('scrap', 5 * p * lm) + r('wood', -3 * p);
    case 'ammo': return r('ammo', 24 * p * lm) + r('scrap', -3 * p);
    case 'refinery': return b.powered === false ? '<span>Status</span><span class="red">needs power</span>' : r('fuel', 4 * p * lm) + r('food', -2 * p);
    case 'infirmary': return r('medicine', 0.8 * p * lm) + `<span>Healing</span><span>+${Math.round(4 * b.lvl * Math.min(1, p))} HP / hour</span>`;
    case 'lab': return b.powered === false ? '<span>Status</span><span class="red">needs power</span>' : `<span>${ic('flask', 14)} Research</span><span class="green">+${Math.round(6 * p * lm * 10) / 10} / day</span>`;
    case 'kitchen': { const cook = Math.floor(8 * p * (1 + 0.15 * (b.lvl - 1))), ppl = st.workers.length + st.soldiers.length; return `<span>Cooked meals</span><span class="${cook < ppl ? 'red' : 'green'}">${cook} / ${ppl} people</span>`; }
    case 'generator': { const D = BUILDINGS.generator; return `<span>${ic('bolt', 14)} Power</span><span>${b.on !== false && !b.broken ? D.power[b.lvl - 1] : 0}</span><span>${resIc('fuel')} Fuel</span><span class="red">-${D.fuelDay[b.lvl - 1]} / day</span><span>Noise</span><span>+${30 + 10 * b.lvl} / day</span>`; }
    case 'storage': return `<span>Capacity added</span><span>+${250 * b.lvl}</span><span>Camp capacity</span><span>${Bs.cap(st)}</span>`;
    case 'shelter': return `<span>${ic('bed', 14)} Beds here</span><span>${BUILDINGS.shelter.beds[b.lvl - 1]}</span><span>All beds / people</span><span class="${Bs.beds(st) < st.workers.length + st.soldiers.length ? 'red' : ''}">${Bs.beds(st)} / ${st.workers.length + st.soldiers.length}</span>`;
    case 'barracks': return `<span>Bunks</span><span>${BUILDINGS.barracks.bunks[b.lvl - 1]}</span><span>Army size</span><span>${st.soldiers.length} / ${Bs.soldierCap(st)}</span>`;
    case 'radio': return `<span>Horde warning at</span><span>${b.powered === false ? '<span class="red">no power</span>' : clock(warnTime(st))}</span>`;
    case 'yard': return `<span>XP per hour</span><span>+${5 + 3 * b.lvl} each (07–18h)</span>`;
    case 'hq': return `<span>Build speed</span><span>×${buildSpeed(st).toFixed(2)}</span><span>Jobs at once</span><span>${Bs.activeJobs(st)} / ${Bs.maxJobs(st)}</span>`;
    case 'spikes': case 'wire': return `<span>Uses left</span><span>${Math.max(0, Math.round(b.uses))}</span>`;
    case 'decoy': return `<span>Status</span><span>${b.active > 0 ? '<span class="amber">screaming</span>' : b.uses ? '<span class="green">armed</span>' : '<span class="red">needs re-arming</span>'}</span>`;
    case 'barrel': return `<span>At night</span><span>burns 2 fuel</span>`;
    case 'turret': return `<span>Status</span><span>${b.powered === false ? '<span class="red">no power</span>' : 'armed'}</span><span>Uses</span><span>camp ammo</span>`;
    case 'spotlight': return `<span>Status</span><span>${b.powered === false ? '<span class="red">no power</span>' : 'sweeping'}</span>`;
  }
  return '';
}
function special(G, b) {
  const st = G.st, ui = G.ui;
  if (b.lvl <= 0 || b.ruined) return '';
  switch (b.type) {
    case 'hq': return fenceSection(st);
    case 'generator': return sec('Generator', `<div class="row">${btn('gen', b.on !== false ? 'Switch off' : 'Switch on', { cls: 'sm', icon: 'bolt' })}${b.broken ? btn('fixgen', 'Fix', { cls: 'pri sm', icon: 'wrench' }) + cost(st, { scrap: 25 }) : ''}</div><div class="kv"><span>Camp power</span><span>${Math.round(st.power.supply)} supply / ${Math.round(st.power.demand)} demand</span></div>`);
    case 'decoy': return b.uses || b.active > 0 ? '' : sec('Decoy', `<div class="row">${btn('rearm', 'Re-arm', { cls: 'pri sm' })}${cost(st, { scrap: 10 })}</div>`);
    case 'lab': { const k = st.research.cur; return sec('Research', `${k ? `<div class="t" style="font-weight:700">${esc(RESEARCH[k].n)}</div><div class="meter">${bar(st.research.prog / RESEARCH[k].rp, 'var(--blue)')}<span class="num">${Math.floor(st.research.prog)}/${RESEARCH[k].rp}</span></div>` : '<div class="mute">Nothing being researched.</div>'}${btn('tab', 'Open research', { cls: 'sm', icon: 'flask', d: { t: 'research' } })}`); }
    case 'barracks': return trainSection(G);
    case 'armory': return armorySection(G);
    case 'garage': return garageSection(G);
  }
  void ui;
  return '';
}
export function fenceSection(st) {
  const n = st.base.expand + 1, W = WALL_TIERS[st.base.wallTier], next = WALL_TIERS[st.base.wallTier + 1], rc = Bs.repairCost(st);
  let h = `<div class="kv"><span>Walls</span><span>${W.n} · ${W.hp} HP each</span><span>Gate</span><span>${Math.round(st.base.gate.hp)}/${Bs.gateMaxHp(st)} · ${st.base.gate.open ? 'open' : 'closed'}</span><span>Safe zone</span><span>${st.base.fence.x1 - st.base.fence.x0 - 1}×${st.base.fence.y1 - st.base.fence.y0 - 1} tiles</span></div>`;
  h += `<div class="row" style="flex-wrap:wrap">${btn('gate', st.base.gate.open ? 'Close gate' : 'Open gate', { cls: 'sm', icon: 'gate' })}${btn('repairAll', 'Repair all', { cls: 'sm', icon: 'wrench', off: !Object.keys(rc).length })}${Object.keys(rc).length ? cost(st, rc) : '<span class="mute" style="font-size:12px">Nothing damaged</span>'}</div>`;
  if (n <= FENCE_MAX) h += `<div class="row">${btn('expand', `Expand fence (${n}/${FENCE_MAX})`, { cls: 'sm', icon: 'move', title: `Needs Command level ${n + 1}` })}${cost(st, fenceCost(n))}${Bs.hqLvl(st) < n + 1 ? `<span class="red" style="font-size:12px">Command L${n + 1}</span>` : ''}</div>`;
  if (next) h += `<div class="row">${btn('walls', `${next.n} walls`, { cls: 'sm', icon: 'wall' })}${cost(st, Bs.wallUpgradeCost(st))}${!st.research.done[next.research] ? `<span class="red" style="font-size:12px">Research ${esc(RESEARCH[next.research].n)}</span>` : ''}</div>`;
  return sec('Fence & walls', h);
}
function trainSection(G) {
  const st = G.st, ui = G.ui, bl = Bs.maxLvlOf(st, 'barracks');
  const training = st.workers.filter((w) => w.training);
  let h = `<div class="mute" style="font-size:12px">Turn a worker into a soldier. Army ${st.soldiers.length + training.length}/${Bs.soldierCap(st)}.</div><div class="grid2">`;
  for (const k of CLASS_ORDER) {
    const C = CLASSES[k], locked = C.unlock && bl < C.unlock;
    h += `<button class="item click ${ui.trainCls === k ? 'sel' : ''}" data-a="trainCls" data-c="${k}" style="flex-direction:column;align-items:flex-start;gap:3px;${locked ? 'opacity:.45' : ''}"><div class="row"><span style="width:10px;height:10px;border-radius:3px;background:${C.c}"></span><b>${C.n}</b></div><small>${locked ? `Barracks L${C.unlock}` : esc(C.blurb.split('.')[0])}</small>${locked ? '' : cost(st, trainCost(k))}</button>`;
  }
  h += '</div>';
  if (ui.trainCls) {
    const C = CLASSES[ui.trainCls];
    h += `<div class="desc">${esc(C.blurb)}</div>`;
    const ws = st.workers.filter((w) => !w.training).sort((a, b) => (a.job ? 1 : 0) - (b.job ? 1 : 0) || b.morale - a.morale);
    h += `<div class="list scroll" style="max-height:230px">${ws.map((w) => { const why = api.trainCheck(st, w, ui.trainCls); const jb = w.job ? Bs.bById(st, w.job) : null; return `<div class="item">${pimg(w, null, { civ: true })}<div class="grow"><div class="t">${esc(w.name)}</div><small>${jb ? BUILDINGS[jb.type].n : '<span class="green">idle</span>'} · morale ${Math.round(w.morale)}</small></div><button class="btn sm pri ${why ? 'why' : ''}" data-a="train" data-w="${w.id}" title="${esc(why || '')}">Train</button></div>`; }).join('') || '<div class="mute">No workers.</div>'}</div>`;
  }
  if (training.length) h += `<div class="list">${training.map((w) => `<div class="item">${pimg(w, w.training.cls)}<div class="grow"><div class="t">${esc(w.name)} → ${CLASSES[w.training.cls].n}</div>${bar(1 - w.training.left / w.training.total, CLASSES[w.training.cls].c)}</div><span class="num mute">${dur(w.training.left)}</span></div>`).join('')}</div>`;
  return sec('Train soldiers', h);
}
function armorySection(G) {
  const st = G.st, items = stash(st).sort((a, b) => b.rar - a.rar || a.k.localeCompare(b.k));
  let h = `<div class="kv"><span>Stored</span><span>${items.length} / ${Bs.stashCap(st)}</span><span>Blueprints</span><span>${st.res.blueprints || 0}</span></div>`;
  h += `<div class="row" style="flex-wrap:wrap">${btn('craft', 'Craft weapon', { cls: 'sm', d: { k: 'weapon' } })}${btn('craft', 'Craft armor', { cls: 'sm', d: { k: 'armor' }, off: !st.research.done.armor_smith })}${st.research.done.silencers ? btn('craft', 'Suppressor', { cls: 'sm', d: { k: 'suppressor' } }) : ''}</div><div class="mute" style="font-size:12px">Weapon/armor: 1 blueprint, 60 scrap, 4 parts → uncommon or better. Suppressor: 30 scrap, 2 parts.</div>`;
  h += `<div class="list scroll" style="max-height:300px">${items.map((it) => `<div class="item"><div class="grow"><div class="t">${itemName(it)}</div><small>${itemStats(it)} · ${it.cond}%</small></div>${it.cond < 100 ? btn('repairItem', `${Math.ceil((100 - it.cond) / 4)}`, { cls: 'sm', icon: 'wrench', d: { i: it.id }, title: 'Repair (scrap)' }) : ''}${btn('salvage', '', { cls: 'sm', icon: 'trash', d: { i: it.id }, title: 'Salvage for scrap' })}</div>`).join('') || '<div class="mute">Empty. Expeditions bring back guns and armor.</div>'}</div>`;
  return sec('Armory', h);
}
function garageSection(G) {
  const st = G.st;
  let h = `<div class="list">${st.vehicles.map((v) => `<div class="item">${ic('truck', 22)}<div class="grow"><div class="t">${VEHICLES[v.k].n}</div><small>${VEHICLES[v.k].seats} seats · +${VEHICLES[v.k].carry} carry · ${v.busy ? '<span class="amber">out on a trip</span>' : 'ready'}</small></div>${v.busy ? '' : btn('scrapVeh', '', { cls: 'sm', icon: 'trash', d: { v: v.id } })}</div>`).join('') || '<div class="mute">No vehicles. They make trips 3× faster.</div>'}</div>`;
  h += `<div class="kv"><span>Garage space</span><span>${st.vehicles.length} / ${Bs.vehicleCap(st)}</span></div>`;
  for (const k in VEHICLES) { const V = VEHICLES[k]; h += `<div class="row">${btn('vehicle', `Build ${V.n}`, { cls: 'sm', d: { k }, icon: 'truck' })}${cost(st, V.cost)}${Bs.maxLvlOf(st, 'garage') < V.garage ? `<span class="red" style="font-size:12px">Garage L${V.garage}</span>` : V.research && !st.research.done[V.research] ? `<span class="red" style="font-size:12px">Research</span>` : ''}</div>`; }
  return sec('Vehicles', h);
}

// ================================================================ build menu
const BTABS = [['core', 'Core'], ['production', 'Production'], ['military', 'Military'], ['defense', 'Defense'], ['trap', 'Traps'], ['fence', 'Fence']];
export function buildPanel(G) {
  const st = G.st, ui = G.ui, tab = ui.btab || 'core';
  let body = `<div class="tabs">${BTABS.map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-a="btab" data-t="${k}">${n}</button>`).join('')}</div>`;
  if (tab === 'fence') body += fenceSection(st);
  else {
    body += '<div class="grid2">';
    for (const t of BUILD_ORDER) {
      const d = BUILDINGS[t];
      if (d.cat !== tab) continue;
      const why = Bs.buildCheck(st, t), jobs = d.cat !== 'trap' && Bs.activeJobs(st) >= Bs.maxJobs(st);
      const lock = why && !/Not enough/.test(why) ? why : null;
      const count = st.base.buildings.filter((b) => b.type === t).length;
      body += `<button class="bcard" data-a="place" data-t="${t}" title="${esc(d.desc)}"><img src="${buildingIcon(t)}" alt=""><div class="bi"><div class="row" style="justify-content:space-between"><span class="bn">${d.n}</span><span class="mute" style="font-size:11px">${d.size[0]}×${d.size[1]}${count ? ` · ${count} built` : ''}</span></div>${cost(st, buildCost(t, 1))}${jobs && !lock ? '<small class="amber" style="font-size:11px">Builders busy</small>' : ''}</div>${lock ? `<div class="lock">${esc(lock)}</div>` : ''}</button>`;
    }
    body += '</div>';
  }
  return { title: 'Build', sub: `Builders ${Bs.activeJobs(st)}/${Bs.maxJobs(st)} busy · Command L${Bs.hqLvl(st)}`, icon: 'hammer', body };
}

// ================================================================ squads & people
const STANCES = [['hold', 'Hold'], ['aggr', 'Hunt'], ['retreat', 'Retreat']];
export function squadsPanel(G) {
  const st = G.st, ui = G.ui, tab = ui.ptab || 'soldiers';
  let body = `<div class="tabs"><button class="${tab === 'soldiers' ? 'on' : ''}" data-a="ptab" data-t="soldiers">Soldiers ${st.soldiers.length}</button><button class="${tab === 'workers' ? 'on' : ''}" data-a="ptab" data-t="workers">Workers ${st.workers.length}</button><button class="${tab === 'fallen' ? 'on' : ''}" data-a="ptab" data-t="fallen">Fallen ${st.graveyard.length}</button></div>`;
  if (tab === 'soldiers') {
    for (const q of st.squads) {
      const ms = q.members.map((id) => st.soldiers.find((s) => s.id === id)).filter(Boolean);
      body += `<div class="sec"><div class="lbl" style="color:#7ee08a">Squad ${esc(q.name)} <span class="mute">${ms.length}</span></div>
        <div class="row" style="flex-wrap:wrap"><div class="seg">${STANCES.map(([k, n]) => `<button class="${q.stance === k ? 'on' : ''}" data-a="stance" data-q="${q.id}" data-k="${k}" style="width:auto;padding:0 10px">${n}</button>`).join('')}</div>${btn('selSquad', 'Select', { cls: 'sm', d: { q: q.id } })}${btn('savePreset', '', { cls: 'sm', icon: 'save', d: { q: q.id }, title: 'Save as preset' })}${btn('delSquad', '', { cls: 'sm', icon: 'trash', d: { q: q.id }, title: 'Disband squad' })}</div>
        <div class="list">${ms.map((s) => soldierRow(st, s)).join('') || '<div class="mute" style="font-size:12px">Empty. Open a soldier and assign them here.</div>'}</div></div>`;
    }
    const loose = st.soldiers.filter((s) => s.squad == null);
    body += `<div class="row">${btn('newSquad', 'New squad', { cls: 'sm', icon: 'plus' })}<span class="mute" style="font-size:12px">${st.squads.length}/6 squads</span></div>`;
    if (loose.length) body += sec('Unassigned', `<div class="list">${loose.map((s) => soldierRow(st, s)).join('')}</div>`);
    if (st.presets.length) body += sec('Presets', `<div class="list">${st.presets.map((p) => `<div class="item"><div class="grow"><div class="t">${esc(p.name)}</div><small>${p.members.length} soldiers · ${STANCES.find((x) => x[0] === p.stance)?.[1] || ''}</small></div>${btn('loadPreset', 'Load', { cls: 'sm', d: { p: p.id } })}</div>`).join('')}</div>`);
    if (!st.soldiers.length) body += '<div class="desc">No soldiers left. Train workers at the Barracks.</div>';
  } else if (tab === 'workers') {
    const bl = Bs.built(st, 'barracks').length;
    body += `<div class="row">${btn('autoassign', 'Auto-assign all', { cls: 'sm' })}<span class="mute" style="font-size:12px">${st.workers.filter((w) => !w.job && !w.training).length} idle</span></div><div class="list">`;
    for (const w of st.workers) {
      const jb = w.job ? Bs.bById(st, w.job) : null, best = Object.entries(w.skills).sort((a, b) => b[1] - a[1])[0];
      body += `<div class="item">${pimg(w, w.training ? w.training.cls : null, { civ: !w.training, bit: w.bite && !w.bite.hidden })}<div class="grow"><div class="t">${esc(w.name)}</div><small>${w.training ? `Training as ${CLASSES[w.training.cls].n}` : jb ? BUILDINGS[jb.type].n : '<span class="green">idle</span>'} · best: ${SKILL_N[best[0]]} ${best[1]} · morale ${Math.round(w.morale)}${w.bite && !w.bite.hidden ? ` · <span style="color:var(--toxic)">bitten ${dur(w.bite.left)}</span>` : ''}</small></div>${w.bite && !w.bite.hidden ? btn('exile', 'Exile', { cls: 'sm red', d: { p: w.id } }) : ''}${bl && !w.training ? btn('trainW', 'Train', { cls: 'sm', d: { w: w.id } }) : ''}</div>`;
    }
    body += '</div>';
  } else {
    body += `<div class="list">${st.graveyard.slice().reverse().map((g) => `<div class="item">${ic('skull', 22, '#8a8478')}<div class="grow"><div class="t">${esc(g.name)}</div><small>${g.cls === 'worker' ? 'Worker' : CLASSES[g.cls] ? CLASSES[g.cls].n + (g.lvl ? ' L' + g.lvl : '') : g.cls} · day ${g.day}${g.kills ? ` · ${g.kills} kills` : ''} · ${esc(g.cause)}</small></div></div>`).join('') || '<div class="mute">Nobody has died. Yet.</div>'}</div>`;
  }
  return { title: 'People', sub: `${st.soldiers.length} soldiers · ${st.workers.length} workers · ${Bs.beds(st)} beds`, icon: 'helmet', body };
}
function soldierRow(st, s) {
  const S = stats(st, s);
  return `<button class="item click" data-a="soldier" data-s="${s.id}">${pimg(s, s.cls, { bit: s.bite && !s.bite.hidden })}<div class="grow" style="text-align:left"><div class="t">${esc(s.name)} ${s.pendingPerk ? '<span class="chip good" style="height:18px">Perk!</span>' : ''}</div><small>${CLASSES[s.cls].n} L${s.lvl} · ${esc(statusOf(st, s))}</small><div style="margin-top:4px">${bar(s.hp / S.maxHp, hpCol(s.hp / S.maxHp))}</div></div></button>`;
}
export function soldierPanel(G, s) {
  const st = G.st, ui = G.ui, S = stats(st, s), C = CLASSES[s.cls];
  const atBase = s.where === 'base' && s.arena === 'base';
  let body = `<div class="row" style="gap:14px;align-items:flex-start"><img class="pt-big" style="--c:${C.c}" src="${portraitURL(s, s.cls, { bit: s.bite && !s.bite.hidden })}"><div class="grow col" style="gap:5px"><div class="meter"><span class="mute" style="width:30px">HP</span>${bar(s.hp / S.maxHp, hpCol(s.hp / S.maxHp))}<span class="num">${Math.ceil(s.hp)}/${S.maxHp}</span></div><div class="meter"><span class="mute" style="width:30px">XP</span>${bar(s.lvl >= MAX_LEVEL ? 1 : s.xp / xpForLevel(s.lvl), 'var(--blue)')}<span class="num">${s.lvl >= MAX_LEVEL ? 'MAX' : Math.floor(s.xp) + '/' + xpForLevel(s.lvl)}</span></div><div class="meter"><span class="mute" style="width:30px">STA</span>${bar(s.stamina / 100, '#c8b060')}<span class="num">${Math.round(s.stamina)}</span></div><div class="meter"><span class="mute" style="width:30px">MOR</span>${bar(s.morale / 100, s.morale < 30 ? 'var(--red)' : '#a08ad8')}<span class="num">${Math.round(s.morale)}</span></div></div></div>`;
  body += `<div class="desc">${esc(statusOf(st, s))} · ${s.kills} kills</div>`;
  if (s.bite && !s.bite.hidden) body += `<div class="item" style="border-color:rgba(156,255,74,.5)"><span style="color:var(--toxic)">${ic('warn', 22)}</span><div class="grow"><div class="t" style="color:var(--toxic)">Bitten — turns in ${dur(s.bite.left)}</div><small>A medic's Heal or the infirmary (1 medicine) cures it early on. Later, only The Cure works.</small></div>${atBase ? btn('exile', 'Exile', { cls: 'sm red', d: { p: s.id } }) : ''}</div>`;
  if (s.pendingPerk) body += sec('Choose a perk', `<div class="list">${s.pendingPerk.map((k) => `<button class="choice" data-a="perk" data-s="${s.id}" data-k="${k}"><span>${PERKS[k].n}</span><small>${PERKS[k].d}</small></button>`).join('')}</div>`);
  body += sec('Combat', `<div class="kv"><span>Damage</span><span>${Math.round(S.w.dmg * (S.w.pellets || 1))}${S.w.pellets ? ` (${S.w.pellets}×)` : ''} × ${S.w.rate.toFixed(1)}/s</span><span>Accuracy</span><span>${Math.round(S.w.acc * 100)}%</span><span>Range</span><span>${Math.round(S.w.range / 32)} m</span><span>Armor / bite guard</span><span>${Math.round(S.armor * 100)}% / ${Math.round(S.bite * 100)}%</span><span>Speed / carry</span><span>${Math.round(S.spd)} / ${S.carry}</span><span>Ability</span><span>${S.abilities.map((k) => ABILITIES[k].n).join(', ')}</span><span>Power</span><span>${Math.round(power(st, s))}</span></div>`);
  body += sec('Traits & perks', `<div class="row" style="flex-wrap:wrap;gap:5px">${s.traits.map((t) => `<span class="chip ${TRAITS[t].good === false ? 'bad' : TRAITS[t].good ? 'good' : ''}" title="${esc(TRAITS[t].d)}">${TRAITS[t].n}</span>`).join('')}${s.perks.map((p) => `<span class="chip" title="${esc(PERKS[p].d)}">★ ${PERKS[p].n}</span>`).join('')}</div>`);
  // gear
  let gear = '<div class="slots">';
  for (const slot of ['weapon', 'armor', 'utility']) {
    const it = itemById(st, s.gear[slot]);
    gear += `<button class="slot ${it ? 'full' : ''} ${ui.gearSlot === slot ? 'sel' : ''}" data-a="gearSlot" data-slot="${slot}" style="${ui.gearSlot === slot ? 'border-color:var(--amber)' : ''}"><span class="lbl">${slot}</span>${it ? `<span class="t">${itemName(it)}</span><small class="dim">${itemStats(it)} · ${it.cond}%</small>` : `<span class="mute">${slot === 'weapon' ? 'Fists' : 'Empty'}</span>`}</button>`;
  }
  gear += '</div>';
  if (ui.gearSlot) {
    const slot = ui.gearSlot, cur = itemById(st, s.gear[slot]);
    const opts = st.items.filter((it) => ITEMS[it.k].slot === slot && it.id !== s.gear[slot]).sort((a, b) => b.rar - a.rar);
    gear += `<div class="list scroll" style="max-height:240px">${cur ? `<div class="item"><div class="grow">Unequip ${itemName(cur)}</div>${btn('unequip', 'Unequip', { cls: 'sm', d: { s: s.id, slot }, off: !atBase })}</div>` : ''}${opts.map((it) => { const owner = equippedBy(st, it.id), ok = canEquip(s, it); return `<div class="item" style="${ok ? '' : 'opacity:.5'}"><div class="grow"><div class="t">${itemName(it)}</div><small>${itemStats(it)} · ${it.cond}%${owner ? ` · used by ${esc(owner.name)}` : ''}${ok ? '' : ` · ${C.n}s can't use it`}</small></div>${ok ? btn('equip', 'Equip', { cls: 'sm pri', d: { s: s.id, slot, i: it.id }, off: !atBase }) : ''}</div>`; }).join('') || `<div class="mute">No ${slot} items. Expeditions find gear; the Armory crafts it.</div>`}</div>`;
    if (!atBase) gear += '<div class="red" style="font-size:12px">Gear can only be changed at the base.</div>';
  }
  body += sec('Gear', gear);
  body += sec('Squad', `<div class="row" style="flex-wrap:wrap">${st.squads.map((q) => `<button class="btn sm ${s.squad === q.id ? 'on' : ''}" data-a="setSquad" data-s="${s.id}" data-q="${q.id}">${esc(q.name)}</button>`).join('')}<button class="btn sm ${s.squad == null ? 'on' : ''}" data-a="setSquad" data-s="${s.id}" data-q="">None</button></div>`);
  const foot = `${btn('back', 'Back', { cls: 'sm', icon: 'arrow' })}<span class="grow"></span>${s.arena ? btn('selectOnMap', 'Select', { cls: 'sm', icon: 'target', d: { s: s.id } }) : ''}${atBase ? btn('retire', 'Make worker', { cls: 'sm', d: { s: s.id } }) : ''}`;
  return { title: s.name, sub: `<span style="color:${C.c}">${C.n}</span> · Level ${s.lvl}`, img: null, body, foot };
}

// ================================================================ world
export function riskOf(st, l, members) {
  if (!members.length) return { k: '—', c: 'mute', v: 0 };
  const dps = members.reduce((a, s) => a + power(st, s), 0), hp = members.reduce((a, s) => a + s.hp, 0);
  const pool = (20 + 18 * l.danger) * (0.5 + l.infest / 100), dmg = pool * 0.32 * Math.pow(l.danger, 0.3) / (1 + dps / 45);
  const fights = 4 * Math.min(0.9, 0.1 + 0.05 * l.danger + l.infest / 250);
  const v = dmg * fights / Math.max(1, hp);
  return v < 0.12 ? { k: 'Low', c: 'green', v } : v < 0.3 ? { k: 'Moderate', c: 'amber', v } : v < 0.6 ? { k: 'High', c: 'red', v } : { k: 'Deadly', c: 'red', v };
}
export function worldPanel(G) {
  const st = G.st, ui = G.ui;
  const l = ui.selLoc != null ? st.world.locs.find((x) => x.id === ui.selLoc) : null;
  if (l) return locPanel(G, l);
  let body = '';
  body += sec(`Expeditions ${st.expeditions.length}`, `<div class="list">${st.expeditions.map((e) => expRow(st, e)).join('') || '<div class="mute">Nobody is out. Pick a location on the map.</div>'}</div>`);
  const known = st.world.locs.filter((x) => x.seen).sort((a, b) => kmOf(a) - kmOf(b));
  body += sec(`Known places ${known.length}/${st.world.locs.length}`, `<div class="list">${known.map((x) => `<button class="item click" data-a="loc" data-l="${x.id}">${ic(LOC_TYPES[x.type].icon, 22, dangerCol(x.danger))}<div class="grow" style="text-align:left"><div class="t">${esc(x.name)}</div><small>${LOC_TYPES[x.type].n} · ${kmOf(x).toFixed(1)} km · loot ${Math.round(x.loot)}% ${x.cleared ? '· <span class="green">cleared</span>' : `· infest ${Math.round(x.infest)}`}${x.outpost ? ' · outpost' : ''}</small></div>${stars(Math.round(x.danger), 5)}</button>`).join('')}</div>`);
  return { title: 'World', sub: `Day ${dayOf(st)} · radio reveals more each dawn`, icon: 'map', body };
}
const dangerCol = (d) => (d <= 1.5 ? '#7fd36a' : d <= 2 ? '#c8d060' : d <= 3 ? '#f2a63b' : d <= 4 ? '#ff7a4a' : '#ff4a3a');
function expRow(st, e) {
  const l = st.world.locs.find((x) => x.id === e.loc), ph = e.phase === 'out' ? `Heading out · ${dur(e.left)}` : e.phase === 'site' ? (e.mode === 'raid' ? 'Raiding now' : `On site · ${dur(e.left)} left`) : `Coming home · ${dur(e.left)}`;
  const k = e.phase === 'out' ? 1 - e.left / e.travel : e.phase === 'site' ? (e.mode === 'raid' ? 1 : 1 - e.left / Math.max(1, e.dur)) : 1 - e.left / e.travel;
  const bag = Object.entries(e.bag.res).filter(([, v]) => v >= 1).map(([k2, v]) => `${resIc(k2, 12)}${Math.floor(v)}`).join(' ');
  return `<div class="item" style="flex-direction:column;align-items:stretch"><div class="row"><b class="grow">${esc(squadLabel(st, e))} → ${esc(l ? l.name : '?')}</b>${e.mode === 'raid' && e.phase === 'site' ? btn('goRaid', 'View', { cls: 'sm pri' }) : e.phase !== 'back' ? btn('recall', 'Recall', { cls: 'sm', d: { e: e.id } }) : ''}</div><small class="dim">${ph}${e.waiting ? ' · <span class="amber">waiting for orders</span>' : ''}</small>${bar(k, e.mode === 'raid' ? 'var(--red)' : 'var(--green)')}<small class="dim">${bag || 'Bags empty'}${e.bag.items.length ? ` · ${e.bag.items.length} gear` : ''}${e.bag.survivors ? ` · ${e.bag.survivors} survivor${e.bag.survivors > 1 ? 's' : ''}` : ''} · ammo ${Math.round(e.pack.ammo)}</small>${e.log.length ? `<small class="mute">${esc(e.log[e.log.length - 1].txt)}</small>` : ''}</div>`;
}
function locPanel(G, l) {
  const st = G.st, ui = G.ui, L = LOC_TYPES[l.type], S = ui.send;
  const day = dayOf(st);
  let body = `<div class="row" style="flex-wrap:wrap;gap:5px">${L.n ? `<span class="chip">${L.n}</span>` : ''}<span class="chip" style="color:${dangerCol(l.danger)}">Danger ${stars(Math.round(l.danger), 5)}</span>${l.cleared ? '<span class="chip good">Cleared</span>' : ''}${l.outpost ? '<span class="chip good">Outpost</span>' : ''}${l.type === 'drop' ? `<span class="chip bad">Gone after day ${l.until}</span>` : ''}</div>`;
  body += `<div class="kv"><span>Distance</span><span>${kmOf(l).toFixed(1)} km · ${dur(travelMin(st, l, null))} on foot</span><span>Loot left</span><span>${Math.round(l.loot)}%</span><span>Infestation</span><span>${Math.round(l.infest)}</span><span>Finds</span><span>${Object.keys(L.res).map((k) => resIc(k, 13)).join(' ')} + gear</span><span>Last visit</span><span>${l.lastVisit ? 'day ' + l.lastVisit : 'never'}</span></div>`;
  if (l.cleared && !l.outpost && l.type !== 'drop') body += `<div class="row">${btn('outpost', 'Build outpost', { cls: 'sm grn', d: { l: l.id } })}${cost(st, outpostCost())}<span class="mute" style="font-size:12px">Daily supplies, smaller hordes</span></div>`;
  const here = st.expeditions.filter((e) => e.loc === l.id);
  if (here.length) body += sec('Squads here', `<div class="list">${here.map((e) => expRow(st, e)).join('')}</div>`);
  // send form
  const av = availableSoldiers(st);
  const members = [...S.members].map((id) => st.soldiers.find((s) => s.id === id)).filter((s) => s && av.includes(s));
  let f = `<div class="row" style="flex-wrap:wrap;gap:5px">${st.squads.map((q) => { const n = q.members.filter((id) => av.some((s) => s.id === id)).length; return n ? `<button class="btn sm" data-a="pickSquad" data-q="${q.id}">${esc(q.name)} (${n})</button>` : ''; }).join('')}</div>`;
  f += `<div class="list scroll" style="max-height:210px">${av.map((s) => { const on = S.members.has(s.id), Ss = stats(st, s); return `<button class="item click ${on ? 'sel' : ''}" data-a="pick" data-s="${s.id}">${pimg(s, s.cls, { bit: s.bite && !s.bite.hidden })}<div class="grow" style="text-align:left"><div class="t">${esc(s.name)}</div><small>${CLASSES[s.cls].n} L${s.lvl} · HP ${Math.ceil(s.hp)}/${Ss.maxHp} · sta ${Math.round(s.stamina)}</small></div>${on ? ic('target', 18, '#f2a63b') : ''}</button>`; }).join('') || '<div class="mute">No soldiers at the base.</div>'}</div>`;
  const seg = (a, cur, opts) => `<div class="seg">${opts.map(([k, n]) => `<button class="${cur === k ? 'on' : ''}" data-a="${a}" data-k="${k}" style="width:auto;padding:0 10px">${n}</button>`).join('')}</div>`;
  f += `<div class="row" style="flex-wrap:wrap">${seg('smode', S.mode, [['auto', 'Auto'], ['raid', 'Manual raid']])}${S.mode === 'auto' ? seg('sobj', S.obj, [['scavenge', 'Scavenge'], ['clear', 'Clear']]) : ''}</div>`;
  if (S.mode === 'auto') f += `<div class="row">${seg('sdur', String(S.dur), [['60', '1h'], ['120', '2h'], ['240', '4h'], ['480', '8h']])}<label class="row" style="font-size:12px;gap:6px"><span class="sw ${S.stayOut ? 'on' : ''}" data-a="sstay"></span>Stay out at night</label></div>`;
  else f += '<div class="mute" style="font-size:12px">You control the squad yourself on a map of the site. Loot glows; extract from the green zone.</div>';
  const vs = st.vehicles.filter((v) => !v.busy);
  if (vs.length) f += `<div class="row" style="flex-wrap:wrap">${seg('sveh', S.veh == null ? '' : String(S.veh), [['', 'On foot'], ...vs.map((v) => [String(v.id), VEHICLES[v.k].n])])}</div>`;
  const o = { members: members.map((s) => s.id), loc: l.id, mode: S.mode, obj: S.obj, dur: S.dur, vehicle: S.veh, stayOut: S.stayOut };
  const why = expeditionCheck(st, o), risk = riskOf(st, l, members);
  const tm = travelMin(st, l, S.veh), back = st.time + tm * 2 + (S.mode === 'auto' ? S.dur : 120);
  const late = (st.time % 1440) + tm * 2 + (S.mode === 'auto' ? S.dur : 120) > 1080;
  f += `<div class="kv"><span>Travel</span><span>${dur(tm)} each way</span><span>Back around</span><span class="${late ? 'amber' : ''}">${clock(back)}${late ? ' (after dusk)' : ''}</span><span>Risk</span><span class="${risk.c}">${risk.k}</span></div>`;
  body += sec('Send a squad', f);
  void day;
  const foot = `${btn('locBack', 'All places', { cls: 'sm', icon: 'map' })}<span class="grow"></span><button class="btn pri ${why ? 'why' : ''}" data-a="send" title="${esc(why || '')}">${ic('arrow', 16)} Send ${members.length || ''}</button>`;
  return { title: l.name, sub: `${L.n} · ${kmOf(l).toFixed(1)} km`, icon: L.icon, body, foot };
}

// ================================================================ research
export function researchPanel(G) {
  const st = G.st, lab = Bs.built(st, 'lab');
  let body = '';
  if (!lab.length) body += '<div class="item" style="border-color:rgba(242,166,59,.4)">' + ic('flask', 22, '#f2a63b') + '<div class="grow"><div class="t">Build a Research Lab</div><small>Needs Command level 2 and power from a Generator.</small></div></div>';
  const k = st.research.cur;
  if (k) { const R = RESEARCH[k], rate = st.rates.rp || 0; body += sec('In progress', `<div class="item" style="flex-direction:column;align-items:stretch;border-color:rgba(95,168,255,.45)"><div class="row"><b class="grow">${esc(R.n)}</b>${btn('cancelResearch', 'Cancel', { cls: 'sm' })}</div>${bar(st.research.prog / R.rp, 'var(--blue)')}<small class="dim">${Math.floor(st.research.prog)}/${R.rp} · ${rate > 0 ? `about ${dur((R.rp - st.research.prog) / rate * 1440)} left` : '<span class="red">stalled — staff the lab and power it</span>'}</small></div>`); }
  const list = Object.entries(RESEARCH).sort((a, b) => (st.research.done[a[0]] ? 1 : 0) - (st.research.done[b[0]] ? 1 : 0));
  body += sec('Technologies', `<div class="list">${list.map(([key, R]) => {
    const done = st.research.done[key], why = done ? null : api.researchCheck(st, key), cur = st.research.cur === key;
    const reqs = R.req.filter((r) => !st.research.done[r]);
    return `<div class="item" style="${done ? 'opacity:.6' : ''}${key === 'cure' ? ';border-color:rgba(156,255,74,.4)' : ''}">${ic(done ? 'star' : key === 'cure' ? 'flask' : 'flask', 22, done ? '#7fd36a' : cur ? '#5fa8ff' : '#b4a994')}<div class="grow"><div class="t">${esc(R.n)}</div><small>${esc(R.d)}</small><div class="row" style="gap:10px;margin-top:3px">${done ? '<span class="green" style="font-size:12px">Done</span>' : `${cost(st, R.cost)}<span class="mute" style="font-size:12px">${R.rp} RP</span>${reqs.length ? `<span class="red" style="font-size:12px">Needs ${reqs.map((r) => esc(RESEARCH[r].n)).join(', ')}</span>` : ''}`}</div></div>${done || cur ? '' : `<button class="btn sm ${why ? 'why' : 'pri'}" data-a="research" data-k="${key}" title="${esc(why || '')}">Start</button>`}</div>`;
  }).join('')}</div>`);
  return { title: 'Research', sub: `${Object.keys(st.research.done).length}/${Object.keys(RESEARCH).length} done · ${Math.round(st.rates.rp || 0)} RP/day`, icon: 'flask', body };
}

// ================================================================ log & stats
export function logPanel(G) {
  const st = G.st, ui = G.ui, tab = ui.ltab || 'log';
  let body = `<div class="tabs">${[['log', 'Log'], ['stats', 'Stats'], ['goals', 'Milestones'], ['factions', 'Factions']].map(([k, n]) => `<button class="${tab === k ? 'on' : ''}" data-a="ltab" data-t="${k}">${n}</button>`).join('')}</div>`;
  if (tab === 'log') body += `<div class="list">${st.log.slice(-120).reverse().map((l) => `<div style="font-size:13px;line-height:1.35;padding:4px 0;border-bottom:1px solid var(--line)"><span class="mute num">D${Math.floor(l.t / 1440) + 1} ${clock(l.t)}</span> <span class="${l.k === 'r' ? 'red' : l.k === 'g' ? 'green' : l.k === 'b' ? 'blue' : ''}">${esc(l.txt)}</span></div>`).join('')}</div>`;
  else if (tab === 'stats') {
    const s = st.stats;
    body += `<div class="statgrid"><div><b>${s.days}</b><small>Days</small></div><div><b>${n0(s.kills)}</b><small>Kills</small></div><div><b>${s.lost}</b><small>Lost</small></div><div><b>${s.rescued}</b><small>Rescued</small></div><div><b>${s.expeditions}</b><small>Trips</small></div><div><b>${s.bosses}</b><small>Bosses</small></div></div>`;
    const by = Object.entries(s.killsBy || {}).sort((a, b) => b[1] - a[1]);
    if (by.length) body += sec('Kills by type', `<div class="kv">${by.map(([k, v]) => `<span>${ZOMBIES[k] ? ZOMBIES[k].n : k}</span><span>${n0(v)}</span>`).join('')}</div>`);
    body += sec('Camp', `<div class="kv"><span>Seed</span><span class="num">${st.seed}</span><span>Mode</span><span>${st.mode === 'daily' ? 'Daily ' + esc(st.dailyKey) : 'Endless'}${st.mods && st.mods.n ? ' · ' + esc(st.mods.n) : ''}</span><span>Accuracy</span><span>${s.shots ? Math.round(s.hits / s.shots * 100) : 0}%</span><span>Noise today</span><span>${Math.round(st.noise)}</span></div>`);
  } else if (tab === 'goals') {
    body += `<div class="list">${MILESTONES.map((m) => `<div class="item" style="${st.milestones[m.id] ? '' : 'opacity:.55'}">${ic(st.milestones[m.id] ? 'trophy' : 'target', 22, st.milestones[m.id] ? '#f2a63b' : '#7d7464')}<div class="grow"><div class="t">${esc(m.n)}</div><small>+${m.lp} legacy point${m.lp > 1 ? 's' : ''}</small></div>${st.milestones[m.id] ? '<span class="green">Done</span>' : ''}</div>`).join('')}</div>`;
  } else {
    body += `<div class="list">${Object.entries(FACTIONS).map(([k, F]) => { const r = st.factions[k].rel; return `<div class="item" style="flex-direction:column;align-items:stretch"><div class="row"><b class="grow">${F.n}</b><span class="${r >= 40 ? 'green' : r <= -20 ? 'red' : 'dim'}">${r >= 60 ? 'Allied' : r >= 40 ? 'Friendly' : r <= -40 ? 'Hostile' : r <= -20 ? 'Wary' : 'Neutral'} (${Math.round(r)})</span></div><small class="dim">${esc(F.d)}</small>${bar((r + 100) / 200, r >= 0 ? 'var(--green)' : 'var(--red)')}</div>`; }).join('')}</div>`;
  }
  return { title: 'Log', sub: `Day ${dayOf(st)} · ${clock(st.time)}`, icon: 'log', body };
}
void RES; void cap1; void biteDuration; void canExtract;
