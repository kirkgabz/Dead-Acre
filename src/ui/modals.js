// Modal screens: event cards, dawn report, game over, main menu and its sub-screens.
import { LEGACY_PERKS, MILESTONES, RES_INFO } from '../sim/data.js';
import { eventView } from '../sim/events.js';
import { DAILY_MODS } from '../sim/state.js';
import { hashStr } from '../sim/rng.js';
import { ic } from './icons.js';
import { esc, cost, resIc, n0 } from './fmt.js';
import { saveSummary, leaderboardReady } from '../store.js';

const ART = { bite: ['warn', '#9cff4a'], deserter: ['warn', '#f2a63b'], dog: ['heart', '#e0b86a'], door: ['crate', '#b8865a'], drop: ['crate', '#5fa8ff'], family: ['people', '#e0b86a'], gen: ['bolt', '#f2c04a'], greenway: ['food', '#7fd36a'], horde: ['skull', '#ff4a3a'], radio: ['radio', '#5fa8ff'], raiders: ['skull', '#ff7a4a'], sick: ['meds', '#ff6a6a'], stash: ['crate', '#e0b86a'], stranger: ['people', '#b4a994'], trader: ['truck', '#e0b86a'], trapped: ['people', '#ff9a5a'], tripwire: ['bomb', '#ff4a3a'], wanderer: ['helmet', '#7ee08a'] };
const modal = (inner, cls = '') => `<div class="veil"><div class="panel modal ${cls}">${inner}</div></div>`;

export function eventModal(G) {
  const st = G.st, c = st.eventQueue[0], v = eventView(st, c);
  if (!v) return '';
  const [icon, col] = ART[v.art] || ['warn', '#f2a63b'];
  return modal(`<header><div class="lbl">${v.exp ? 'Expedition' : 'At the gate'}</div><h1>${esc(v.title)}</h1></header>
    <div class="body"><div class="evart" style="background:radial-gradient(circle at 50% 60%,${col}33,#16170f 70%)">${ic(icon, 72, col)}</div><div class="desc" style="font-size:16px;color:var(--text)">${esc(v.text)}</div></div>
    <div class="foot">${v.choices.map((ch, i) => `<button class="choice" data-a="choice" data-i="${i}" ${ch.disabled ? 'disabled' : ''}><span>${esc(ch.t)}${ch.sub ? `<br><small>${esc(ch.sub)}</small>` : ''}</span>${ch.cost ? cost(st, ch.cost) : ''}</button>`).join('')}</div>`);
}
export function resultModal(r) {
  return modal(`<header><div class="lbl">Outcome</div><h1>${esc(r.title)}</h1></header><div class="body"><div class="desc" style="font-size:16px;color:var(--text)">${esc(r.out || 'Done.')}</div></div><div class="foot"><button class="btn pri lg" data-a="evok">Continue</button></div>`);
}
export function reportModal(G) {
  const r = G.st.report;
  const used = Object.entries(r.used || {}).filter(([, v]) => v > 0);
  return modal(`<header><div class="lbl ${r.bm ? 'red' : ''}">${r.bm ? 'Blood Moon survived' : 'Dawn report'}</div><h1>Night ${r.day} is over</h1></header>
    <div class="body"><div class="statgrid"><div><b>${n0(r.kills)}</b><small>Killed</small></div><div><b>${n0(r.horde)}</b><small>Horde</small></div><div><b class="${r.lost.length ? 'red' : 'green'}">${r.lost.length}</b><small>Lost</small></div><div><b>${r.injured}</b><small>Injured</small></div><div><b class="${r.breaches ? 'red' : ''}">${r.breaches}</b><small>Breaches</small></div><div><b class="${r.walls < 50 ? 'red' : ''}">${r.walls}%</b><small>Walls (${r.wallsBefore}%)</small></div></div>
    ${r.lost.length ? `<div class="item" style="border-color:rgba(255,74,58,.4)">${ic('skull', 22, '#ff6a5a')}<div class="grow"><div class="t">We lost ${esc(r.lost.join(', '))}</div><small>They will be remembered.</small></div></div>` : '<div class="item">' + ic('heart', 22, '#7fd36a') + '<div class="grow"><div class="t">Everyone made it</div><small>Morale is up.</small></div></div>'}
    ${r.bitten.length ? `<div class="item" style="border-color:rgba(156,255,74,.45)">${ic('warn', 22, '#9cff4a')}<div class="grow"><div class="t" style="color:var(--toxic)">Bitten: ${esc(r.bitten.join(', '))}</div><small>Treat them at the infirmary or with a medic before they turn.</small></div></div>` : ''}
    ${used.length ? `<div class="row" style="gap:14px;flex-wrap:wrap"><span class="lbl">Used</span>${used.map(([k, v]) => `<span class="row" style="gap:4px">${resIc(k)} ${v} ${RES_INFO[k].n.toLowerCase()}</span>`).join('')}</div>` : ''}
    <div class="desc">Morale ${r.morale}. Repair the walls, send out scavengers, and get ready for tonight.</div></div>
    <div class="foot"><button class="btn pri lg" data-a="report">Start day ${r.day + 1}</button></div>`);
}
export function overModal(G) {
  const st = G.st, o = st.over, ms = MILESTONES.filter((m) => st.milestones[m.id]);
  return modal(`<header><div class="lbl red">Game over</div><h1>The camp has fallen</h1></header>
    <div class="body"><div class="desc" style="font-size:16px">${esc(o.reason)}</div>
    <div class="statgrid"><div><b>${o.days}</b><small>Days</small></div><div><b>${n0(st.stats.kills)}</b><small>Kills</small></div><div><b>${n0(o.score)}</b><small>Score</small></div></div>
    <div class="item">${ic('trophy', 24, '#f2a63b')}<div class="grow"><div class="t">+${o.legacy} legacy points</div><small>${ms.length ? esc(ms.map((m) => m.n).join(' · ')) : 'Survive longer to earn milestones'} · spend them on perks for your next camp.</small></div></div>
    ${leaderboardReady() ? `<div class="sec"><div class="lbl">Leaderboard</div>${o.lb?.ok ? `<div class="item">${ic('trophy', 20, '#f2a63b')}<div class="grow"><div class="t">${esc(o.lb.entry.name)} is on the board</div><small>${o.lb.rank ? 'Rank #' + o.lb.rank : esc(o.lb.message)}</small></div></div>` : `<div class="row"><input class="txt" id="lbname" maxlength="24" placeholder="Your name" value="${esc(G.meta.name || '')}"${o.lb === 'sending' ? ' disabled' : ''}><button class="btn pri" data-a="submit"${o.lb === 'sending' ? ' disabled' : ''}>${o.lb === 'sending' ? 'Sending…' : 'Submit'}</button></div><div class="mute" style="font-size:12px">Posts your name and score to the public leaderboard.</div>`}</div>` : ''}</div>
    <div class="foot"><div class="row"><button class="btn pri lg grow" data-a="m-new">New camp</button><button class="btn lg" data-a="m-menu">Main menu</button></div></div>`);
}
export function pauseModal(G) {
  return modal(`<header><div class="lbl">Paused</div><h1>${esc(G.st.name)}</h1></header><div class="body"><div class="col">
    <button class="btn lg" data-a="resume">${ic('play', 18)} Resume</button>
    <button class="btn lg" data-a="save">${ic('save', 18)} Save now</button>
    <button class="btn lg" data-a="export">${ic('arrow', 18)} Export save file</button>
    <button class="btn lg" data-a="m-settings">${ic('gear', 18)} Settings</button>
    <button class="btn lg" data-a="m-howto">${ic('log', 18)} How to play</button>
    <button class="btn lg red" data-a="quit">Save &amp; quit to menu</button></div></div>`);
}

// ---------------------------------------------------------------- main menu
export function todayKey() { return new Date().toISOString().slice(0, 10); }
export function dailyMod(key) { return DAILY_MODS[hashStr(key) % DAILY_MODS.length]; }
export function menuScreen(G) {
  const sum = saveSummary(), m = G.meta;
  return `<div class="menu"><div><div class="logo">DEAD<br><span>ACRE</span></div><div class="tag">Hold the walls. Survive the night.</div>
    <div class="mbtns">
      ${sum ? `<button class="btn pri lg" data-a="m-continue">${ic('play', 18)} Continue <span style="margin-left:auto;font-size:12px;opacity:.75">Day ${sum.day} · ${sum.people} alive</span></button>` : ''}
      <button class="btn ${sum ? '' : 'pri'} lg" data-a="m-new">${ic('plus', 18)} New camp</button>
      <button class="btn lg" data-a="m-daily">${ic('star', 18)} Daily challenge <span style="margin-left:auto;font-size:12px;opacity:.7">${esc(dailyMod(todayKey()).n)}</span></button>
      <button class="btn lg" data-a="m-legacy">${ic('trophy', 18)} Legacy perks <span style="margin-left:auto;font-size:12px;opacity:.7">${m.lp} pts</span></button>
      <button class="btn lg" data-a="m-lb">${ic('people', 18)} Leaderboard</button>
      <div class="row"><button class="btn grow" data-a="m-settings">${ic('gear', 16)} Settings</button><button class="btn grow" data-a="m-howto">${ic('log', 16)} How to play</button><button class="btn" data-a="import" title="Import a save file">${ic('save', 16)}</button></div>
    </div>
    <div class="meta">Best: ${m.best.days} days · ${n0(m.best.score)} pts · ${m.runs} camp${m.runs === 1 ? '' : 's'} so far${G.installable ? ' · <button class="btn sm" data-a="install" style="vertical-align:middle">Install app</button>' : ''}</div></div></div>`;
}
export function newGameModal(G, o) {
  const m = G.meta, daily = o.daily;
  const mod = daily ? dailyMod(daily) : null;
  return modal(`<header><div class="lbl">${daily ? 'Daily challenge · ' + esc(daily) : 'New camp'}</div><h1>${daily ? esc(mod.n) : 'Found your camp'}</h1></header>
    <div class="body">${daily ? `<div class="desc">${esc(mod.d)} Everyone plays the same map today.</div>` : ''}
    ${G.st && !G.st.over || saveSummary() ? `<div class="item" style="border-color:rgba(242,166,59,.45)">${ic('warn', 20, '#f2a63b')}<div class="grow"><small>Starting a new camp replaces your saved one${saveSummary() ? ` (day ${saveSummary().day})` : ''}. Export it first from the pause menu if you want to keep it.</small></div></div>` : ''}
    <div class="sec"><div class="lbl">Camp name</div><input class="txt" id="ngname" maxlength="24" value="${esc(o.name || 'Dead Acre')}"></div>
    <div class="sec"><div class="lbl">Day length</div><div class="seg">${[8, 10, 12].map((d) => `<button class="${o.dayLen === d ? 'on' : ''}" data-a="ng-day" data-k="${d}" style="width:auto;padding:0 14px">${d} min</button>`).join('')}</div><div class="mute" style="font-size:12px">Real minutes per in-game day at 1× speed.</div></div>
    ${!daily && m.unlocked.length ? `<div class="sec"><div class="lbl">Legacy perks</div>${m.unlocked.map((k) => `<div class="tog"><span>${esc(LEGACY_PERKS[k].n)} <small class="dim">— ${esc(LEGACY_PERKS[k].d)}</small></span><span class="sw ${o.perks.includes(k) ? 'on' : ''}" data-a="ng-perk" data-k="${k}"></span></div>`).join('')}</div>` : ''}</div>
    <div class="foot"><div class="row"><button class="btn pri lg grow" data-a="start">${ic('play', 18)} Start</button><button class="btn lg" data-a="m-back">Back</button></div></div>`);
}
export function legacyModal(G) {
  const m = G.meta;
  return modal(`<header><div class="lbl">Legacy</div><h1>${m.lp} points</h1></header><div class="body"><div class="desc">Every fallen camp earns legacy points for milestones and days survived. Unlock perks once; switch them on when you found a new camp.</div>
    <div class="list">${Object.entries(LEGACY_PERKS).map(([k, P]) => { const has = m.unlocked.includes(k); return `<div class="item">${ic(has ? 'star' : 'trophy', 22, has ? '#7fd36a' : '#f2a63b')}<div class="grow"><div class="t">${esc(P.n)}</div><small>${esc(P.d)}</small></div>${has ? '<span class="green">Unlocked</span>' : `<button class="btn sm ${m.lp >= P.cost ? 'pri' : 'off'}" data-a="unlock" data-k="${k}">${P.cost} pts</button>`}</div>`; }).join('')}</div></div>
    <div class="foot"><button class="btn lg" data-a="m-back">Back</button></div>`);
}
export function leaderboardModal(G, lb) {
  const rows = (lb && lb.entries || []).slice().sort((a, b) => b.score - a.score).slice(0, 50);
  return modal(`<header><div class="lbl">Leaderboard</div><h1>Longest survivors</h1></header><div class="body scroll" style="max-height:60vh">
    ${!lb ? '<div class="mute">Loading…</div>' : rows.length ? `<div class="list">${rows.map((e, i) => `<div class="item"><b style="width:28px" class="${i < 3 ? 'amber' : 'mute'}">${i + 1}</b><div class="grow"><div class="t">${esc(e.name)}</div><small>${e.days} days · ${n0(e.kills)} kills${e.daily ? ' · daily ' + esc(e.daily) : ''}</small></div><b class="num">${n0(e.score)}</b></div>`).join('')}</div>` : `<div class="desc">${lb.error ? esc(lb.error) : 'No scores yet. Be the first.'}</div>`}</div>
    <div class="foot"><button class="btn lg" data-a="m-back">Back</button></div>`);
}
export function settingsModal(G) {
  const s = G.meta.settings;
  const tog = (k, label, sub) => `<div class="tog"><span>${label}${sub ? `<br><small class="dim">${sub}</small>` : ''}</span><span class="sw ${s[k] ? 'on' : ''}" data-a="set" data-k="${k}"></span></div>`;
  return modal(`<header><div class="lbl">Settings</div><h1>Options</h1></header><div class="body">
    <div class="sec"><div class="lbl">Sound effects</div><input type="range" min="0" max="1" step="0.05" value="${s.sfx}" data-in="sfx"></div>
    <div class="sec"><div class="lbl">Ambience</div><input type="range" min="0" max="1" step="0.05" value="${s.music}" data-in="music"></div>
    ${tog('plates', 'Building labels', 'Name, level and worker slots above buildings')}
    ${tog('shake', 'Screen shake', 'Explosions and the Hive Mother rattle the camera')}
    ${tog('tips', 'Tips', 'Short hints for new players')}
    <div class="tog"><span>Reset all progress<br><small class="dim">Legacy points, unlocked perks and best scores</small></span><button class="btn sm red" data-a="resetMeta">Reset</button></div></div>
    <div class="foot"><button class="btn lg" data-a="m-back">Done</button></div>`);
}
export function howtoModal() {
  return modal(`<header><div class="lbl">How to play</div><h1>Survive the nights</h1></header><div class="body scroll howto" style="max-height:64vh">
    <p><b>The day.</b> Workers run your camp: assign them to buildings (tap a building). Food, water and beds keep people alive and happy. Build and upgrade from the <b>Build</b> tab. Send squads out from the <b>World</b> map to bring back supplies, survivors, guns and armor.</p>
    <p><b>The warning.</b> At dusk the siren sounds and the radio tells you how big tonight's horde is and which way it comes. A Radio Tower warns you earlier.</p>
    <p><b>The night.</b> Zombies attack the fence and go for your buildings. Put soldiers on the walls and in watchtowers (<b>Man walls</b>), close the gate, place traps outside. Light matters: soldiers miss in the dark, so build spotlights and fire barrels.</p>
    <p><b>Soldiers.</b> Tap a soldier or drag a box to select (on touch: the select button). Tap the ground to move, a zombie to focus fire, a wall to climb up, a tower to man it. Abilities sit on the selection card. Soldiers level up, pick perks and can die for good.</p>
    <p><b>Bites.</b> A bitten person turns after a few hours. A medic or the infirmary can treat early bites; some people hide them.</p>
    <p><b>Expeditions.</b> <b>Auto</b> trips run on their own and report back. <b>Manual raids</b> drop you onto a map of the site: search glowing spots, keep the noise down, and walk everyone into the green zone to extract.</p>
    <p><b>Endless.</b> Every 7th night is a Blood Moon with the Hive Mother. Hordes keep growing. How long can you last?</p>
    <p class="mute">Keys: Space pause · 1 2 3 speed · B build · W world · P people · R research · L log · M man walls · G gate · A select all · Tab next squad · Esc cancel. Mouse: wheel zoom, right-drag pan, right-click command.</p></div>
    <div class="foot"><button class="btn pri lg" data-a="m-back">Got it</button></div>`);
}
