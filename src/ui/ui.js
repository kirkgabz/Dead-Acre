// HUD controller: builds the DOM overlay, renders it from game state, and turns clicks into sim commands.
import { BUILDINGS, ABILITIES, CLASSES, RES_INFO, LEGACY_PERKS, ZOMBIES, LOC_TYPES, T, buildCost } from '../sim/data.js';
import * as Bs from '../sim/base.js';
import { api, dayOf, tod } from '../sim/sim.js';
import { isBloodMoon, sizeWord, wallHealth } from '../sim/night.js';
import { DIR_N, availableSoldiers, kmOf } from '../sim/world.js';
import { stats, abilityList, itemById } from '../sim/people.js';
import { canExtract, raidArena } from '../sim/raid.js';
import { eventView } from '../sim/events.js';
import { bagWeight } from '../sim/loot.js';
import { portraitURL } from '../render/units.js';
import { ic } from './icons.js';
import { esc, resIc, clock, dur, n0, cost, clsColor } from './fmt.js';
import { buildingPanel, buildPanel, squadsPanel, soldierPanel, worldPanel, researchPanel, logPanel } from './panels.js';
import { eventModal, resultModal, reportModal, overModal, pauseModal, menuScreen, newGameModal, legacyModal, leaderboardModal, settingsModal, howtoModal, todayKey } from './modals.js';
import { saveSummary, saveMeta, exportSave, importSave, fetchLeaderboard, scoreEntry, submitScore, leaderboardReady } from '../store.js';

export const SPEEDS = [1, 2, 4];
const TOP_RES = ['food', 'water', 'wood', 'scrap', 'ammo', 'medicine', 'fuel', 'parts'];
const NAV = [['base', 'home', 'Base'], ['world', 'map', 'World'], ['squads', 'helmet', 'People'], ['build', 'hammer', 'Build'], ['research', 'flask', 'Research'], ['log', 'log', 'Log']];
const errOf = (r) => (typeof r === 'string' ? r : r && r.err ? r.err : null);

export function freshUi() {
  return {
    sel: new Set(), selB: null, hoverB: null, mode: null, ghost: null, placeType: null, moveB: null, abil: null,
    moveTarget: null, drag: null, focusZ: null, plates: true, drawer: null, back: null, soldierId: null,
    assignOpen: null, confirm: null, trainCls: null, gearSlot: null, btab: 'core', ptab: 'soldiers', ltab: 'log',
    selLoc: null, selExp: null, send: { members: new Set(), mode: 'auto', obj: 'scavenge', dur: 120, veh: null, stayOut: false, squad: null },
  };
}

export class UI {
  constructor(G, root) {
    this.G = G; this.root = root;
    this.cache = new Map(); this.seen = new Map(); this.down = false; this.last = 0; this.dirty = true;
    this.toastT = 0; this.dismissed = new Set();
    root.innerHTML = `
      <div class="top"><div class="panel clock" id="u-clock"></div><div class="panel res" id="u-res"></div><div class="panel" id="u-speed"></div></div>
      <div class="pass" id="u-pins"></div>
      <div class="pass"><div class="alerts" id="u-alerts"></div></div>
      <div id="u-banner"></div>
      <div id="u-tip"></div>
      <div id="u-squadbar" class="squadbar"></div>
      <div class="panel nav" id="u-nav"></div>
      <div id="u-selc"></div>
      <div id="u-drawer"></div>
      <div id="u-bar"></div>
      <div id="u-toast"></div>
      <div id="u-modal"></div>
      <div id="u-menu"></div>
      <input type="file" id="u-file" accept=".json,application/json" class="hidden">`;
    this.el = {};
    for (const n of root.querySelectorAll('[id^="u-"]')) this.el[n.id.slice(2)] = n;
    root.addEventListener('pointerdown', (e) => { this.down = !!e.target.closest('#u-drawer, #u-modal, #u-menu'); G.snd.unlock(); }, true);
    window.addEventListener('pointerup', () => { if (this.down) { this.down = false; this.dirty = true; } }, true);
    window.addEventListener('pointercancel', () => { this.down = false; }, true);
    root.addEventListener('click', (e) => {
      const el = e.target.closest('[data-a]');
      if (!el || el.disabled || !root.contains(el)) return;
      e.preventDefault();
      this.run(el.dataset.a, el.dataset, el);
    });
    root.addEventListener('input', (e) => {
      const k = e.target.dataset && e.target.dataset.in;
      if (!k) return;
      const v = +e.target.value; G.meta.settings[k] = v; saveMeta(G.meta);
      if (k === 'sfx') G.snd.setVolume(v); else G.snd.setMusic(v);
    });
    root.addEventListener('wheel', (e) => { if (e.target.closest('.scroll, .drawer, .modal')) e.stopPropagation(); }, { passive: true });
    this.el.file.addEventListener('change', () => this.importFile());
  }

  // ------------------------------------------------------------ helpers
  get st() { return this.G.st; }
  get ui() { return this.G.ui; }
  set(id, html) { if (this.cache.get(id) === html) return false; this.cache.set(id, html); this.el[id].innerHTML = html; return true; }
  toast(msg, ok = false) {
    if (!msg) return;
    this.el.toast.innerHTML = `<div class="toast ${ok ? 'ok' : ''}">${esc(msg)}</div>`; this.cache.delete('toast');
    this.toastT = performance.now() + 2600;
    if (!ok) this.G.snd.play('error');
  }
  fail(r, okMsg) { const e = errOf(r); if (e) { this.toast(e); return true; } if (okMsg) this.toast(okMsg, true); this.G.snd.play('click'); return false; }
  arena() { const st = this.st; if (!st) return null; if (this.G.where === 'raid') return raidArena(st) || st.arenas.base; return st.arenas.base; }
  selected() { const A = this.arena(); return [...this.ui.sel].map((id) => this.st.soldiers.find((s) => s.id === id)).filter((s) => s && A && s.arena === A.id && !s.gone); }
  building() { return this.ui.selB != null ? Bs.bById(this.st, this.ui.selB) : null; }
  blocking() { const G = this.G, st = G.st; return G.screen !== 'game' || !st || !!(st.over || st.eventQueue.length || st.report || G.result || G.modal); }

  open(d, o = {}) {
    const ui = this.ui;
    if (d !== 'soldier') ui.gearSlot = null;
    if (d !== 'building') { ui.assignOpen = null; ui.confirm = null; }
    if (o.back !== undefined) ui.back = o.back;
    ui.drawer = d;
    if (d === 'world') { this.G.setWhere('world'); }
    else if (d === 'build' && this.G.where === 'world') this.G.setWhere('base');
    this.cancelMode();
    this.dirty = true;
  }
  close() { const ui = this.ui; ui.drawer = null; ui.selB = null; ui.confirm = null; ui.assignOpen = null; ui.selLoc = null; if (this.G.where === 'world') this.G.setWhere('base'); this.dirty = true; }
  selectBuilding(b) { const ui = this.ui; if (ui.selB !== b.id) { ui.assignOpen = null; ui.confirm = null; } ui.selB = b.id; this.open('building'); this.G.keepClear((b.x + b.w / 2) * T, (b.y + b.h / 2) * T); }
  openSoldier(s) { const ui = this.ui; const back = ui.drawer && ui.drawer !== 'soldier' ? ui.drawer : ui.back; ui.soldierId = s.id; this.open('soldier', { back }); }
  cancelMode() { const ui = this.ui; ui.mode = null; ui.ghost = null; ui.placeType = null; ui.moveB = null; ui.abil = null; this.dirty = true; }
  startPlace(type) {
    const st = this.st, why = Bs.buildCheck(st, type);
    if (why && !/Not enough/.test(why)) return this.toast(why);
    if (!Bs.canAfford(st, buildCost(type, 1))) return this.toast('Not enough resources');
    const ui = this.ui; this.cancelMode(); ui.drawer = null; ui.selB = null;
    ui.mode = 'place'; ui.placeType = type;
    this.G.setWhere('base');
    this.G.input.ghostAtCenter();
    this.dirty = true;
  }

  // ------------------------------------------------------------ actions
  run(a, d, el) {
    try { this.act(a, d, el); } catch (err) { console.error(err); this.toast('Something went wrong: ' + err.message); }
    this.dirty = true; this.render(true);
  }
  act(a, d, el) {
    const G = this.G, st = G.st, ui = G.ui, b = st ? this.building() : null;
    const S = (id) => st.soldiers.find((x) => x.id === +id);
    const W = (id) => st.workers.find((x) => x.id === +id);
    const Q = (id) => st.squads.find((x) => x.id === +id);
    const IT = (id) => st.items.find((x) => x.id === +id);
    switch (a) {
      // ---------------- top bar / nav
      case 'speed': api.setSpeed(st, SPEEDS[+d.k]); G.snd.play('click'); break;
      case 'pause': api.togglePause(st); G.snd.play('click'); break;
      case 'menu': G.openPause(); break;
      case 'nav': this.nav(d.k); break;
      case 'raid': G.setWhere('raid'); ui.drawer = null; ui.sel.clear(); for (const s of st.soldiers) if (s.arena === raidArena(st)?.id) ui.sel.add(s.id); break;
      case 'close': this.close(); break;
      case 'tab': this.open(d.t); break;
      case 'dismiss': this.dismissed.add(+d.id); break;
      case 'tipok': if (this.tip) { (G.meta.tipsSeen ||= []).push(this.tip.id); saveMeta(G.meta); this.tip = null; } break;
      case 'tipsoff': G.meta.settings.tips = false; saveMeta(G.meta); this.tip = null; break;
      // ---------------- banner
      case 'automan': { const n = api.autoMan(st); G.snd.play('click'); this.toast(n ? `${n} soldier${n > 1 ? 's' : ''} sent to the walls` : 'Walls already manned', !!n); break; }
      case 'gate': api.toggleGate(st); G.snd.play('click'); break;
      // ---------------- selection card
      case 'mini': { const s = S(d.s); if (s) this.openSoldier(s); break; }
      case 'deselect': ui.sel.clear(); this.cancelMode(); break;
      case 'ab': this.ability(d.k); break;
      case 'cmd': this.command(d.k); break;
      case 'sq': this.selectSquad(d.q); break;
      case 'placeCancel': this.cancelMode(); break;
      case 'placeOk': G.input.confirmGhost(); break;
      // ---------------- building
      case 'unassign': { const w = W(d.w); if (w) this.fail(api.assign(st, w, null)); break; }
      case 'assignOpen': ui.assignOpen = ui.assignOpen === b?.id ? null : b?.id; break;
      case 'assign': { const w = W(d.w); if (w && b) { if (!this.fail(api.assign(st, w, b)) && b.workers.length >= Bs.slotsOf(b)) ui.assignOpen = null; } break; }
      case 'autoassign': if (ui.drawer === 'building' && b) api.autoAssign(st, b); else api.autoAssign(st); G.snd.play('click'); break;
      case 'unstationB': api.unstation(st, [+d.s]); break;
      case 'stationSel': if (b) { api.stationBuilding(st, this.selected().map((s) => s.id), b); G.snd.play('click'); } break;
      case 'up': if (b && !this.fail(api.upgrade(st, b))) G.snd.play('build'); break;
      case 'repairAll': this.fail(api.repairAll(st), 'Repairs under way'); break;
      case 'move': if (b) { this.cancelMode(); ui.mode = 'move'; ui.moveB = b.id; ui.placeType = b.type; ui.drawer = null; G.input.ghostAtCenter(); } break;
      case 'demolish': ui.confirm = 'demolish' + b?.id; break;
      case 'demolish2': if (b && !this.fail(api.demolish(st, b))) { this.close(); G.snd.play('smash'); } break;
      case 'gen': if (b) api.toggleGenerator(st, b); break;
      case 'fixgen': if (b) this.fail(api.fixGenerator(st, b), 'Generator fixed'); break;
      case 'rearm': if (b) this.fail(api.rearmDecoy(st, b), 'Decoy armed'); break;
      case 'expand': this.fail(api.expand(st), 'The fence is moving out'); break;
      case 'walls': this.fail(api.upgradeWalls(st), 'Walls upgraded'); break;
      case 'trainCls': ui.trainCls = ui.trainCls === d.c ? null : d.c; break;
      case 'train': { const w = W(d.w); if (w) this.fail(api.train(st, w, ui.trainCls)); break; }
      case 'trainW': {
        const br = Bs.built(st, 'barracks')[0];
        if (!br) { this.toast('Build a Barracks first'); break; }
        ui.trainCls = ui.trainCls || 'rifleman'; this.selectBuilding(br); break;
      }
      case 'craft': this.fail(api.craft(st, d.k), 'Crafted — check the Armory'); break;
      case 'repairItem': { const it = IT(d.i); if (it) this.fail(api.repairItem(st, it)); break; }
      case 'salvage': { const it = IT(d.i); if (it) this.fail(api.salvage(st, it)); break; }
      case 'vehicle': this.fail(api.buildVehicle(st, d.k), 'Vehicle built'); break;
      case 'scrapVeh': { const v = st.vehicles.find((x) => x.id === +d.v); if (v) this.fail(api.scrapVehicle(st, v)); break; }
      // ---------------- build / research / log
      case 'btab': ui.btab = d.t; break;
      case 'place': this.startPlace(d.t); break;
      case 'research': this.fail(api.research(st, d.k), 'Research started'); break;
      case 'cancelResearch': api.cancelResearch(st); break;
      case 'ltab': ui.ltab = d.t; break;
      // ---------------- people
      case 'ptab': ui.ptab = d.t; break;
      case 'stance': { const q = Q(d.q); if (q) api.stance(st, q, d.k); break; }
      case 'selSquad': this.selectSquad(d.q, true); break;
      case 'savePreset': { const q = Q(d.q); if (q) { const p = api.savePreset(st, q); this.toast(`Saved preset “${p.name}”`, true); } break; }
      case 'delSquad': { const q = Q(d.q); if (q) api.deleteSquad(st, q); break; }
      case 'newSquad': this.fail(api.newSquad(st)); break;
      case 'loadPreset': {
        const p = st.presets.find((x) => x.id === +d.p);
        if (!p) break;
        let q = st.squads.find((x) => x.name === p.name.split(' ')[0]);
        if (!q) { const r = api.newSquad(st); if (r.err) { this.toast(r.err); break; } q = r.q; }
        const lost = api.loadPreset(st, p, q);
        this.toast(lost ? `Loaded — ${lost} member${lost > 1 ? 's are' : ' is'} gone` : `Squad ${q.name} loaded`, !lost);
        break;
      }
      case 'soldier': { const s = S(d.s); if (s) this.openSoldier(s); break; }
      case 'exile': {
        const p = S(d.p) || W(d.p);
        if (!p) break;
        if (ui.confirm !== 'exile' + p.id) { ui.confirm = 'exile' + p.id; this.toast(`Tap Exile again to send ${p.name} away for good`); break; }
        ui.confirm = null;
        if (!this.fail(api.exile(st, p)) && ui.drawer === 'soldier') this.open(ui.back || 'squads');
        break;
      }
      case 'perk': { const s = S(d.s); if (s && api.choosePerk(st, s, d.k)) G.snd.play('good'); break; }
      case 'gearSlot': ui.gearSlot = ui.gearSlot === d.slot ? null : d.slot; break;
      case 'unequip': { const s = S(d.s); if (s) this.fail(api.equip(st, s, d.slot, null)); break; }
      case 'equip': { const s = S(d.s); if (s && !this.fail(api.equip(st, s, d.slot, +d.i))) ui.gearSlot = null; break; }
      case 'setSquad': { const s = S(d.s); if (s) api.setSquad(st, s, d.q === '' ? null : +d.q); break; }
      case 'back': this.open(ui.back && ui.back !== 'soldier' ? ui.back : 'squads'); break;
      case 'selectOnMap': {
        const s = S(d.s); if (!s || !s.arena) break;
        G.setWhere(s.arena === 'base' ? 'base' : 'raid');
        ui.sel = new Set([s.id]); ui.drawer = null; G.focusOn(s.x, s.y); break;
      }
      case 'retire': {
        const s = S(d.s); if (!s) break;
        if (ui.confirm !== 'retire' + s.id) { ui.confirm = 'retire' + s.id; this.toast(`Tap again to make ${s.name} a worker (gear goes to the armory)`); break; }
        ui.confirm = null;
        if (!this.fail(api.retire(st, s), `${s.name} is now a worker`)) this.open('squads');
        break;
      }
      // ---------------- world
      case 'loc': ui.selLoc = +d.l; G.focusLoc(+d.l); break;
      case 'locBack': ui.selLoc = null; break;
      case 'goRaid': G.setWhere('raid'); ui.drawer = null; ui.sel = new Set(st.soldiers.filter((s) => s.arena === raidArena(st)?.id).map((s) => s.id)); break;
      case 'recall': { const e = st.expeditions.find((x) => x.id === +d.e); if (e) this.fail(api.recall(st, e), 'Recalled — heading home'); break; }
      case 'outpost': { const l = st.world.locs.find((x) => x.id === +d.l); if (l) this.fail(api.outpost(st, l)); break; }
      case 'pickSquad': {
        const q = Q(d.q), av = availableSoldiers(st), S2 = ui.send;
        if (!q) break;
        const ids = q.members.filter((id) => av.some((s) => s.id === id));
        const all = ids.length && ids.every((id) => S2.members.has(id));
        if (all) { for (const id of ids) S2.members.delete(id); S2.squad = null; } else { S2.members = new Set(ids); S2.squad = q.id; }
        break;
      }
      case 'pick': { const S2 = ui.send, id = +d.s; if (S2.members.has(id)) S2.members.delete(id); else S2.members.add(id); S2.squad = null; break; }
      case 'smode': ui.send.mode = d.k; break;
      case 'sobj': ui.send.obj = d.k; break;
      case 'sdur': ui.send.dur = +d.k; break;
      case 'sstay': ui.send.stayOut = !ui.send.stayOut; break;
      case 'sveh': ui.send.veh = d.k === '' ? null : +d.k; break;
      case 'send': this.send(); break;
      case 'extract': { const A = raidArena(st); if (A && !this.fail(api.extract(st, A))) { G.setWhere('base'); ui.sel.clear(); G.snd.play('good'); } break; }
      // ---------------- modals in game
      case 'choice': {
        const c = st.eventQueue[0]; if (!c) break;
        const v = eventView(st, c), title = v ? v.title : 'Decision';
        const out = api.resolveEvent(st, +d.i);
        if (out == null) { this.toast('You cannot do that'); break; }
        G.result = { title, out }; G.snd.play('click'); break;
      }
      case 'evok': G.result = null; break;
      case 'report': api.closeReport(st); G.save(); G.snd.play('click'); break;
      case 'resume': G.closePause(); break;
      case 'save': G.save().then((ok) => this.toast(ok ? 'Saved' : 'Could not save', ok)); break;
      case 'export': this.exportFile(); break;
      case 'quit': G.quit(); break;
      case 'submit': {
        const name = (this.root.querySelector('#lbname')?.value || '').trim().slice(0, 24) || 'Survivor';
        G.meta.name = name; saveMeta(G.meta);
        if (!leaderboardReady()) { this.toast('Leaderboard is not configured'); break; }
        if (st.over.lb === 'sending' || st.over.lb?.ok) break;
        st.over.lb = 'sending'; this.dirty = true;
        submitScore(scoreEntry(st, name)).then((r) => {
          st.over.lb = r.ok ? r : null; this.dirty = true;
          this.toast(r.ok ? (r.rank ? `On the board at #${r.rank}` : r.message) : r.error, r.ok);
        });
        break;
      }
      // ---------------- menu
      case 'm-continue': G.continueGame(); break;
      case 'm-new': G.toMenu(); G.ng = { daily: null, name: 'Dead Acre', dayLen: G.meta.settings.dayLen, perks: G.meta.active.filter((k) => G.meta.unlocked.includes(k)) }; G.modal = 'new'; break;
      case 'm-daily': G.ng = { daily: todayKey(), name: 'Daily ' + todayKey(), dayLen: G.meta.settings.dayLen, perks: [] }; G.modal = 'new'; break;
      case 'm-legacy': G.modal = 'legacy'; break;
      case 'm-lb': G.modal = 'lb'; G.lb = null; fetchLeaderboard().then((lb) => { G.lb = lb; this.dirty = true; }); break;
      case 'm-settings': G.modalBack = G.modal; G.modal = 'settings'; break;
      case 'm-howto': G.modalBack = G.modal; G.modal = 'howto'; G.meta.seenHowTo = true; saveMeta(G.meta); break;
      case 'm-back': G.modal = G.modalBack === 'pause' ? 'pause' : null; G.modalBack = null; G.confirmReset = false; break;
      case 'm-menu': G.toMenu(); break;
      case 'ng-day': G.ng.dayLen = +d.k; break;
      case 'ng-perk': { const p = G.ng.perks; const i = p.indexOf(d.k); if (i >= 0) p.splice(i, 1); else p.push(d.k); break; }
      case 'start': {
        const name = (this.root.querySelector('#ngname')?.value || '').trim().slice(0, 24) || 'Dead Acre';
        const o = { ...G.ng, name };
        G.meta.settings.dayLen = o.dayLen; if (!o.daily) G.meta.active = o.perks.slice(); saveMeta(G.meta);
        G.newGame(o); break;
      }
      case 'unlock': {
        const P = LEGACY_PERKS[d.k]; const m = G.meta;
        if (!P || m.unlocked.includes(d.k)) break;
        if (m.lp < P.cost) { this.toast(`Needs ${P.cost} legacy points`); break; }
        m.lp -= P.cost; m.unlocked.push(d.k); m.active.push(d.k); saveMeta(m); G.snd.play('good'); break;
      }
      case 'set': { const s = G.meta.settings; s[d.k] = !s[d.k]; saveMeta(G.meta); ui.plates = s.plates; break; }
      case 'resetMeta': {
        if (!G.confirmReset) { G.confirmReset = true; this.toast('Tap Reset again to wipe legacy points, perks and best scores'); break; }
        G.confirmReset = false; localStorage.removeItem('deadacre.meta'); G.reloadMeta(); this.toast('Progress reset', true); break;
      }
      case 'import': this.el.file.value = ''; this.el.file.click(); break;
      case 'install': G.install(); break;
      default: console.warn('unknown action', a);
    }
  }

  nav(k) {
    const G = this.G, ui = this.ui;
    if (k === 'base') { G.setWhere('base'); ui.drawer = null; ui.selB = null; ui.selLoc = null; this.cancelMode(); return; }
    if (k === 'world') { if (G.where === 'world' && ui.drawer === 'world') { this.close(); return; } ui.selLoc = null; this.open('world'); return; }
    if (ui.drawer === k) { ui.drawer = null; return; }
    this.open(k);
  }
  selectSquad(qid, fromPanel) {
    const st = this.st, ui = this.ui, A = this.arena();
    let ids;
    if (qid === 'all') ids = st.soldiers.filter((s) => s.arena === A.id).map((s) => s.id);
    else { const q = st.squads.find((x) => x.id === +qid); if (!q) return; ids = q.members.filter((id) => { const s = st.soldiers.find((x) => x.id === id); return s && s.arena === A.id; }); }
    if (!ids.length) {
      const q = st.squads.find((x) => x.id === +qid), any = q && q.members.some((id) => st.soldiers.find((x) => x.id === id && x.arena));
      if (any && fromPanel) { const s = st.soldiers.find((x) => q.members.includes(x.id) && x.arena); this.G.setWhere(s.arena === 'base' ? 'base' : 'raid'); ui.sel = new Set(q.members.filter((id) => st.soldiers.find((x) => x.id === id && x.arena === s.arena))); ui.drawer = null; return; }
      return this.toast('Nobody from that squad is here');
    }
    const same = ids.length === ui.sel.size && ids.every((id) => ui.sel.has(id));
    ui.sel = new Set(ids);
    if (fromPanel) ui.drawer = null;
    if (same || fromPanel) { const ss = ids.map((id) => st.soldiers.find((s) => s.id === id)); this.G.focusOn(ss.reduce((a, s) => a + s.x, 0) / ss.length, ss.reduce((a, s) => a + s.y, 0) / ss.length); }
  }
  ability(k) {
    const st = this.st, ui = this.ui, D = ABILITIES[k];
    const who = this.selected().filter((s) => abilityList(st, s).some((x) => x.k === k));
    const ready = who.filter((s) => !(s.abCd[k] > 0));
    if (!ready.length) return this.toast(who.length ? `${D.n} is recharging` : 'Nobody selected can do that');
    if (D.target) { if (ui.mode === 'ability' && ui.abil && ui.abil.k === k) { this.cancelMode(); return; } this.cancelMode(); ui.mode = 'ability'; ui.abil = { k, ids: ready.map((s) => s.id) }; return; }
    // instant abilities: everyone selected who has it ready uses it
    let err = null, ok = 0;
    for (const s of ready) { const r = api.ability(st, s, k, null); if (r) err = r; else ok++; }
    if (!ok && err) this.toast(err); else this.G.snd.play('click');
  }
  // ability with a target: use the soldier closest to it, falling back to the next in range
  useAbilityAt(tgt) {
    const st = this.st, ui = this.ui, a = ui.abil;
    if (!a) return;
    const ss = a.ids.map((id) => st.soldiers.find((s) => s.id === id)).filter((s) => s && !(s.abCd[a.k] > 0));
    const px = tgt.x ?? 0, py = tgt.y ?? 0;
    ss.sort((p, q) => Math.hypot(p.x - px, p.y - py) - Math.hypot(q.x - px, q.y - py));
    let err = 'Nobody is ready';
    for (const s of ss) { const r = api.ability(st, s, a.k, tgt); if (!r) { err = null; break; } err = r; }
    if (err) this.toast(err); else { this.cancelMode(); this.G.snd.play('click'); }
  }
  command(k) {
    const st = this.st, ui = this.ui, ids = this.selected().map((s) => s.id);
    if (!ids.length) return;
    if (k === 'wall') { if (ui.mode === 'wall') this.cancelMode(); else { this.cancelMode(); ui.mode = 'wall'; } }
    else if (k === 'unstation') { api.unstation(st, ids); this.G.snd.play('click'); }
    else if (k === 'search') {
      const A = this.arena(), s0 = this.selected()[0];
      const c = A.loot.filter((l) => !l.done).sort((p, q) => Math.hypot(p.x - s0.x, p.y - s0.y) - Math.hypot(q.x - s0.x, q.y - s0.y))[0];
      if (!c) return this.toast('Nothing left to search here');
      api.search(st, [s0.id], c.id); this.G.snd.play('click');
    } else if (k === 'home') {
      const A = this.arena();
      if (A.kind === 'raid') api.move(st, ids, A.exit.x, A.exit.y);
      else { const h = st.base.buildings.find((b) => b.type === 'hq'); if (h) api.move(st, ids, (h.x + h.w / 2) * 32, (h.y + h.h + 1) * 32); }
      this.G.snd.play('click');
    }
  }
  send() {
    const st = this.st, ui = this.ui, S2 = ui.send, l = st.world.locs.find((x) => x.id === ui.selLoc);
    if (!l) return;
    const av = availableSoldiers(st), members = [...S2.members].filter((id) => av.some((s) => s.id === id));
    const r = api.send(st, { members, loc: l.id, mode: S2.mode, obj: S2.obj, dur: S2.dur, vehicle: S2.veh, stayOut: S2.stayOut, squad: S2.squad });
    if (this.fail(r)) return;
    S2.members = new Set(); S2.squad = null; S2.veh = null;
    ui.selLoc = null; ui.selExp = r.e.id;
    for (const id of members) ui.sel.delete(id);
    this.toast(S2.mode === 'raid' ? 'Squad heading out — you take control when they arrive' : 'Squad heading out', true);
  }
  exportFile() {
    const st = this.st, blob = exportSave(st), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `dead-acre-day${dayOf(st)}.json`;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async importFile() {
    const f = this.el.file.files[0]; if (!f) return;
    try { const st = importSave(await f.text()); this.G.startGame(st); this.toast('Save loaded', true); }
    catch (e) { console.error(e); this.toast('That file is not a Dead Acre save'); }
  }

  // ------------------------------------------------------------ render
  render(force = false) {
    const now = performance.now(), G = this.G;
    if (this.toastT && now > this.toastT) { this.toastT = 0; this.el.toast.innerHTML = ''; }
    this.renderPins();
    if (!force && !this.dirty && now - this.last < 220) { if (G.screen === 'game') this.renderFast(); return; }
    this.last = now; this.dirty = false;
    const inGame = G.screen === 'game' && G.st;
    for (const id of ['top', 'nav', 'squadbar', 'alerts', 'banner', 'selc', 'drawer', 'bar', 'tip']) { const n = id === 'top' ? this.root.querySelector('.top') : this.el[id]; if (n) n.classList.toggle('hidden', !inGame); }
    this.renderModals();
    if (!inGame) return;
    this.renderTop(); this.renderNav(); this.renderAlerts(); this.renderBanner(); this.renderSquadbar(); this.renderSel(); this.renderDrawer(); this.renderBar(); this.renderTip();
  }
  renderFast() { this.renderTop(); this.renderAlerts(); }
  // one short hint at a time for new players; each is shown once (Settings → Tips turns them off)
  renderTip() {
    const G = this.G, st = G.st, m = G.meta, now = performance.now();
    if (!m.settings.tips || G.where === 'world' && this.ui.drawer === 'world' && this.ui.selLoc != null) { this.tip = null; return this.set('tip', ''); }
    if (this.tip && (now - this.tip.t > 30000 || !this.tip.def.when(st, G))) { (m.tipsSeen ||= []).push(this.tip.id); saveMeta(m); this.tip = null; }
    if (!this.tip && (!this.tipNext || now > this.tipNext)) {
      const seen = new Set(m.tipsSeen || []);
      const t = TIPS.find((x) => !seen.has(x.id) && x.when(st, G));
      if (t) { this.tip = { id: t.id, def: t, t: now }; this.tipNext = now + 12000; }
    }
    const t = this.tip;
    this.set('tip', t ? `<div class="panel tip">${ic('star', 18, '#f2a63b')}<div class="grow">${t.def.txt}</div><div class="col" style="gap:4px"><button class="btn sm" data-a="tipok">Got it</button><button class="btn sm" style="min-height:22px;font-size:9px;opacity:.7" data-a="tipsoff">No tips</button></div></div>` : '');
  }
  // world map pins: built when something about them changes, moved every frame
  renderPins() {
    const G = this.G, st = G.st, on = G.screen === 'game' && st && G.where === 'world';
    if (!on) { if (this.pinsOn) { this.el.pins.innerHTML = ''; this.cache.delete('pins'); this.pinsOn = false; } return; }
    this.pinsOn = true;
    const ui = this.ui, locs = st.world.locs.filter((l) => l.seen);
    const key = locs.map((l) => `${l.id}:${l.cleared ? 1 : 0}${l.outpost ? 1 : 0}${Math.round(l.danger)}${ui.selLoc === l.id ? 1 : 0}${st.expeditions.some((e) => e.loc === l.id) ? 1 : 0}`).join('|');
    if (this.cache.get('pins') !== key) {
      this.cache.set('pins', key);
      this.el.pins.innerHTML = locs.map((l) => {
        const L = LOC_TYPES[l.type], col = dangerCol(l.danger), sel = ui.selLoc === l.id, here = st.expeditions.some((e) => e.loc === l.id);
        return `<div class="wpin ${sel ? 'sel' : ''}" data-l="${l.id}"><div class="dot" style="--c:${col}">${ic(L.icon, 18, col)}${l.outpost ? `<i class="flag">${ic('star', 10, '#7fd36a')}</i>` : l.cleared ? `<i class="flag">${ic('star', 10, '#c8d0b8')}</i>` : ''}${here ? '<i class="sq"></i>' : ''}</div><div class="nm">${esc(l.name)}</div><div class="km">${kmOf(l).toFixed(1)} km${l.type === 'drop' ? ' · drop' : ''}</div></div>`;
      }).join('');
      this.pinEls = [...this.el.pins.children].map((el) => [el, st.world.locs.find((l) => l.id === +el.dataset.l)]);
    }
    const s = G.uiScale || 1, z = G.wv.camera().z;
    for (const [el, l] of this.pinEls) {
      if (!l) continue;
      const p = G.wv.toScreen(l.x, l.y);
      el.style.left = (p.x / s).toFixed(1) + 'px'; el.style.top = (p.y / s).toFixed(1) + 'px';
      el.classList.toggle('small', z < 0.55);
    }
  }
  renderTop() {
    const st = this.st, m = tod(st), day = dayOf(st);
    const phase = m < 300 ? 'Night' : m < 420 ? 'Dawn' : m < 1080 ? 'Day' : m < 1200 ? 'Dusk' : 'Night';
    const toNight = m >= 420 && m < 1200 ? 1200 - m : 0;
    const bm = isBloodMoon(day);
    this.set('clock', `${ic(m >= 420 && m < 1080 ? 'sun' : 'moon', 26, m >= 420 && m < 1080 ? '#f2c04a' : '#9bb4ff')}<div><div class="day">Day ${day}</div><div class="tm num">${clock(st.time)} · ${phase}${toNight && toNight < 360 ? ` · night in ${dur(toNight)}` : ''}</div></div><div class="col" style="gap:5px"><div class="cycle"><i style="left:${(m / 1440 * 100).toFixed(1)}%"></i></div>${bm ? '<span class="bm">BLOOD MOON TONIGHT</span>' : `<span class="mute" style="font-size:11px">Blood Moon in ${7 - (day % 7)} day${7 - (day % 7) === 1 ? '' : 's'}</span>`}</div>`);
    const ppl = st.workers.length + st.soldiers.length, capN = Bs.cap(st), ration = st.research.done.rations ? 0.85 : 1;
    const net = { ...st.rates }; net.food = (net.food || 0) - ppl * 0.75 * ration; net.water = (net.water || 0) - ppl * 0.75;
    let h = '<div class="row" style="gap:16px;width:100%;justify-content:space-between">';
    for (const k of TOP_RES) {
      const v = st.res[k] || 0, r = net[k] || 0, full = !['parts', 'blueprints'].includes(k) && v >= capN - 0.5;
      const lo = (k === 'food' || k === 'water') ? v < ppl * 1.5 : k === 'ammo' ? v < 60 : false;
      const rs = 'food' in st.rates && Math.abs(r) >= 0.5 ? `<small class="${r < 0 ? 'neg' : 'pos'}">${r > 0 ? '+' : ''}${Math.round(r)}/day</small>` : `<small>${k === 'parts' ? 'rare' : ' '}</small>`;
      h += `<div class="r" title="${RES_INFO[k].n}${full ? ' — storage full' : ''}">${resIc(k, 20)}<div><span class="num ${lo ? 'lo' : full ? 'full' : ''}">${n0(v)}</span>${rs}</div></div>`;
    }
    const beds = Bs.beds(st);
    h += `<div class="r" title="People / beds">${ic('people', 20, '#d8cbb0')}<div><span class="num ${beds < ppl ? 'lo' : ''}">${ppl}</span><small>${beds} beds</small></div></div>`;
    if (st.power.demand > 0 || st.power.supply > 0) h += `<div class="r" title="Power supply / demand">${ic('bolt', 20, '#f2c04a')}<div><span class="num ${st.power.supply < st.power.demand ? 'lo' : ''}">${Math.round(st.power.supply)}</span><small>use ${Math.round(st.power.demand)}</small></div></div>`;
    h += '</div>';
    this.set('res', h);
    const sp = SPEEDS.indexOf(st.speed);
    this.set('speed', `<div class="seg"><button class="${st.paused ? 'on' : ''}" data-a="pause" title="Pause (Space)">${ic(st.paused ? 'play' : 'pause', 16)}</button>${SPEEDS.map((s, i) => `<button class="${!st.paused && sp === i ? 'on' : ''}" data-a="speed" data-k="${i}" title="Speed ${s}× (${i + 1})">${s}×</button>`).join('')}</div><button class="ib" data-a="menu" title="Menu (Esc)">${ic('menu', 20)}</button>`);
  }
  renderNav() {
    const st = this.st, ui = this.ui, G = this.G, R = raidArena(st);
    const perks = st.soldiers.filter((s) => s.pendingPerk).length, bitten = st.soldiers.concat(st.workers).filter((p) => p.bite && !p.bite.hidden).length;
    const on = (k) => (k === 'base' ? G.where === 'base' && !ui.drawer : k === 'world' ? G.where === 'world' : ui.drawer === k || (k === 'squads' && ui.drawer === 'soldier'));
    const badge = (k) => (k === 'squads' && perks + bitten ? `<b>${perks + bitten}</b>` : k === 'world' && st.expeditions.some((e) => e.waiting) ? '<b>!</b>' : '');
    let h = NAV.map(([k, i, n]) => `<button class="${on(k) ? 'on' : ''}" data-a="nav" data-k="${k}" style="position:relative">${ic(i, 22)}${n}${badge(k)}</button>`).join('');
    if (R) h += `<button class="raid ${G.where === 'raid' ? 'on' : ''}" data-a="raid">${ic('target', 22)}Raid</button>`;
    this.set('nav', h);
  }
  renderAlerts() {
    const st = this.st, now = performance.now(), ui = this.ui;
    const list = [];
    for (let i = st.alerts.length - 1; i >= 0 && list.length < 4; i--) {
      const a = st.alerts[i];
      if (this.dismissed.has(a.id)) continue;
      if (!this.seen.has(a.id)) { this.seen.set(a.id, now); if (a.k === 'r') this.G.snd.play('bad'); else if (a.k === 'g') this.G.snd.play('good'); }
      const age = (now - this.seen.get(a.id)) / 1000, life = a.k === 'r' ? 11 : 7;
      if (age > life) break;
      list.push(`<div class="alert ${a.k} ${age > life - 0.6 ? 'fade' : ''}" data-a="dismiss" data-id="${a.id}" style="animation:slidein .25s ease-out">${ic(a.k === 'r' ? 'warn' : a.k === 'g' ? 'star' : a.k === 'b' ? 'radio' : 'log', 20, a.k === 'r' ? '#ff6a5a' : a.k === 'g' ? '#7fd36a' : a.k === 'b' ? '#5fa8ff' : '#f2a63b')}<div class="grow"><b>${esc(a.txt)}</b>${a.sub ? `<small>${esc(a.sub)}</small>` : ''}</div></div>`);
    }
    this.set('alerts', list.join(''));
    this.el.alerts.classList.toggle('shift', !!ui.drawer);
  }
  renderBanner() {
    const st = this.st, G = this.G, N = st.night, m = tod(st), day = dayOf(st), R = raidArena(st);
    let h = '';
    if (G.where === 'raid' && R) {
      const e = st.expeditions.find((x) => x.id === R.expId), l = st.world.locs.find((x) => x.id === R.loc);
      const w = e ? bagWeight(e.bag) : 0, ok = canExtract(st, R), left = R.loot.filter((c) => !c.done).length;
      h = `<div class="panel raidhud"><div><div class="lbl">Raid</div><b>${esc(l ? l.name : 'Site')}</b></div>
        <div class="noise"><div class="lbl">Noise</div>${barH(Math.min(1, R.noise / 40), R.noise > 28 ? 'var(--red)' : 'var(--amber)')}</div>
        <div><div class="lbl">Bag</div><b class="num ${e && w > e.capacity ? 'red' : ''}">${Math.round(w)}/${e ? e.capacity : 0}</b></div>
        <div><div class="lbl">Ammo</div><b class="num">${e ? Math.round(e.pack.ammo) : 0}</b></div>
        <div><div class="lbl">Spots</div><b class="num">${left}</b></div>
        <button class="btn ${ok ? 'grn' : 'why'}" data-a="extract" title="${ok ? 'Leave with the loot' : 'Everyone must stand in the green zone'}">${ic('truck', 16)} Extract</button></div>`;
    } else if (G.where !== 'world' && R) {
      h = `<div class="panel banner r"><span class="t">${ic('swords', 18, '#ff8a7a')} Raid in progress</span><span class="dim">your squad is waiting for orders</span><button class="btn sm red" data-a="raid">View</button></div>`;
    } else if (G.where !== 'world' && N && N.active) {
      const A = st.arenas.base, alive = A.zombies.filter((z) => z.hp > 0 && !z.flee).length, wv = N.waves.filter((w) => w.done).length;
      const boss = A.zombies.find((z) => z.t === 'hive' && z.hp > 0);
      h = `<div class="panel banner r"><span class="t" style="color:${N.bm ? '#ff6a5a' : 'inherit'}">${N.bm ? 'BLOOD MOON' : 'NIGHT ' + N.day}</span><span class="dim">wave ${wv}/${N.waves.length} · ${alive} zombies · walls ${Math.round(wallHealth(st) * 100)}% · dawn in ${dur(m < 300 ? 300 - m : 1740 - m)}</span>${boss ? `<span class="red">Hive Mother ${Math.round(boss.hp / boss.maxHp * 100)}%</span>` : ''}<button class="btn sm" data-a="automan">${ic('wall', 14)} Man walls</button>${st.base.gate.open ? `<button class="btn sm red" data-a="gate">${ic('gate', 14)} Close gate</button>` : ''}</div>`;
    } else if (G.where !== 'world' && N && N.warned && N.day === day && m >= 720 && m < 1200) {
      const extra = N.extra.reduce((a, x) => a + x.n, 0);
      h = `<div class="panel banner r"><span class="t">${ic('radio', 18, '#ff8a7a')} ${N.bm ? 'BLOOD MOON' : sizeWord(N.total + extra) + ' horde'}</span><span class="dim">from the ${DIR_N[N.dir]} · arrives in ${dur(1200 - m)}</span><button class="btn sm" data-a="automan">${ic('wall', 14)} Man walls</button>${st.base.gate.open ? `<button class="btn sm red" data-a="gate">${ic('gate', 14)} Close gate</button>` : ''}</div>`;
    }
    this.set('banner', h);
  }
  renderSquadbar() {
    const st = this.st, G = this.G, ui = this.ui, A = this.arena();
    if (G.where === 'world' || !A) return this.set('squadbar', '');
    const here = st.soldiers.filter((s) => s.arena === A.id && !s.gone);
    let h = '';
    for (const q of st.squads) {
      const ids = q.members.filter((id) => here.some((s) => s.id === id));
      if (!ids.length) continue;
      const on = ids.every((id) => ui.sel.has(id)) && ui.sel.size === ids.length;
      h += `<button class="panel ${on ? 'on' : ''}" data-a="sq" data-q="${q.id}">${esc(q.name)} <i>${ids.length}</i></button>`;
    }
    if (here.length) h += `<button class="panel ${ui.sel.size === here.length ? 'on' : ''}" data-a="sq" data-q="all" title="Select all (A)">All <i>${here.length}</i></button>`;
    this.set('squadbar', h);
  }
  renderSel() {
    const st = this.st, ui = this.ui, G = this.G;
    const ss = this.selected();
    if (ui.sel.size && !ss.length && G.where !== 'world') { for (const id of [...ui.sel]) { const s = st.soldiers.find((x) => x.id === id); if (!s || s.gone || !s.arena) ui.sel.delete(id); } }
    if (!ss.length || ui.drawer || G.where === 'world') return this.set('selc', '');
    const A = this.arena();
    let h = `<div class="panel selc"><div class="row"><b style="font-size:15px">${ss.length === 1 ? esc(ss[0].name) : ss.length + ' soldiers'}</b><span class="mute" style="font-size:12px">${ss.length === 1 ? `${CLASSES[ss[0].cls].n} L${ss[0].lvl} · ${ss[0].kills} kills` : ''}</span><span class="grow"></span><button class="ib" style="width:30px;height:30px" data-a="deselect" title="Deselect (Esc)">${ic('close', 16)}</button></div><div class="members">`;
    for (const s of ss.slice(0, 16)) {
      const S = stats(st, s), f = s.hp / S.maxHp;
      h += `<div class="mini ${s.bite && !s.bite.hidden ? 'bit' : ''}" style="--c:${clsColor(s.cls)}" data-a="mini" data-s="${s.id}" title="${esc(s.name)}"><img src="${portraitURL(s, s.cls, { bit: s.bite && !s.bite.hidden })}" alt=""><span class="lv">${s.lvl}</span>${s.pendingPerk ? '<span class="lv" style="left:auto;right:2px;color:#7fd36a">★</span>' : ''}<div class="hp"><b style="width:${Math.max(0, f * 100).toFixed(0)}%;background:${f > 0.5 ? 'var(--green)' : f > 0.25 ? '#f2c04a' : 'var(--red)'}"></b></div></div>`;
    }
    if (ss.length > 16) h += `<div class="mini" style="display:grid;place-items:center">+${ss.length - 16}</div>`;
    h += '</div><div class="abil">';
    const abil = new Map();
    for (const s of ss) for (const a of abilityList(st, s)) { const c = abil.get(a.k) || { k: a.k, n: a.n, cd: Infinity, max: a.cd || ABILITIES[a.k].cd }; c.cd = Math.min(c.cd, s.abCd[a.k] || 0); abil.set(a.k, c); }
    for (const a of abil.values()) {
      const on = ui.mode === 'ability' && ui.abil && ui.abil.k === a.k;
      h += `<button class="${on ? 'on' : ''} ${a.cd > 0 ? 'cool' : ''}" data-a="ab" data-k="${a.k}" title="${esc(ABILITIES[a.k].d)}">${esc(a.n)}${a.cd > 0 ? ` <span class="num mute">${Math.ceil(a.cd)}s</span><span class="cd" style="width:${(100 - a.cd / ABILITIES[a.k].cd * 100).toFixed(0)}%"></span>` : ''}</button>`;
    }
    if (A.kind === 'base') {
      h += `<button class="${ui.mode === 'wall' ? 'on' : ''}" data-a="cmd" data-k="wall" title="Then tap a wall section (M mans all walls)">${ic('wall', 16)} Wall</button>`;
      if (ss.some((s) => s.station)) h += `<button data-a="cmd" data-k="unstation">${ic('arrow', 16)} Off post</button>`;
    } else {
      h += `<button data-a="cmd" data-k="search" title="Search the nearest glowing spot">${ic('eye', 16)} Search</button><button data-a="cmd" data-k="home" title="Walk to the extraction zone">${ic('truck', 16)} To exit</button>`;
    }
    h += '</div></div>';
    this.set('selc', h);
  }
  renderDrawer() {
    const G = this.G, st = G.st, ui = this.ui;
    let p = null;
    if (G.where === 'world' && !ui.drawer) ui.drawer = 'world';
    switch (ui.drawer) {
      case 'building': { const b = this.building(); if (b) p = buildingPanel(G, b); else ui.drawer = null; break; }
      case 'soldier': { const s = st.soldiers.find((x) => x.id === ui.soldierId); if (s) p = soldierPanel(G, s); else ui.drawer = ui.back || 'squads'; break; }
      case 'build': p = buildPanel(G); break;
      case 'squads': p = squadsPanel(G); break;
      case 'world': p = worldPanel(G); break;
      case 'research': p = researchPanel(G); break;
      case 'log': p = logPanel(G); break;
    }
    if (!p) { this.cache.delete('d-head'); this.cache.delete('d-body'); this.cache.delete('d-foot'); return this.set('drawer', ''); }
    if (this.cache.get('drawer') !== 'shell:' + ui.drawer) {
      this.set('drawer', `<div class="panel drawer"><header id="d-head"></header><div class="body scroll" id="d-body"></div><div class="foot" id="d-foot"></div></div>`);
      this.cache.set('drawer', 'shell:' + ui.drawer);
      for (const k of ['d-head', 'd-body', 'd-foot']) this.cache.delete(k);
    }
    const root = this.el.drawer;
    const head = `${p.img ? `<img src="${p.img}" style="width:64px;height:48px;object-fit:contain" alt="">` : p.icon ? `<span style="color:var(--amber)">${ic(p.icon, 30)}</span>` : ''}<div class="grow"><h2>${esc(p.title)}</h2><div class="dim" style="font-size:13px;margin-top:3px">${p.sub || ''}</div></div><button class="ib x" data-a="close" title="Close (Esc)">${ic('close', 18)}</button>`;
    const typing = document.activeElement && root.contains(document.activeElement) && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
    const upd = (id, html) => {
      if (this.cache.get(id) === html) return;
      if (this.down || typing) { this.dirty = true; return; }
      const n = root.querySelector('#' + id); if (!n) return;
      const sc = n.scrollTop; n.innerHTML = html; n.scrollTop = sc; this.cache.set(id, html);
    };
    upd('d-head', head); upd('d-body', p.body); upd('d-foot', p.foot || '');
    const f = root.querySelector('#d-foot'); if (f) f.style.display = p.foot ? '' : 'none';
  }
  renderBar() {
    const st = this.st, ui = this.ui, G = this.G;
    let h = '';
    if (ui.mode === 'place' || ui.mode === 'move') {
      const t = ui.placeType, g = ui.ghost;
      h = `<div class="panel place-bar">${ic(ui.mode === 'move' ? 'move' : 'hammer', 18, '#f2a63b')}<span><b>${ui.mode === 'move' ? 'Move' : 'Place'} ${esc(BUILDINGS[t].n)}</b> ${ui.mode === 'place' ? cost(st, buildCost(t, 1)) : ''}<br><small class="${g && !g.ok ? 'red' : 'dim'}">${g && !g.ok && g.why ? esc(g.why) : G.touch ? 'Drag the map to aim, then press Place' : 'Click to place · right-click or Esc to cancel'}</small></span>${G.touch ? `<button class="btn sm pri ${g && g.ok ? '' : 'why'}" data-a="placeOk">Place</button>` : ''}<button class="btn sm" data-a="placeCancel">Cancel</button></div>`;
    } else if (ui.mode === 'wall') {
      h = `<div class="panel place-bar">${ic('wall', 18, '#7ee08a')}<span><b>Station on the wall</b><br><small class="dim">Tap a wall section or tower for the ${this.selected().length} selected</small></span><button class="btn sm" data-a="placeCancel">Cancel</button></div>`;
    } else if (ui.mode === 'ability' && ui.abil) {
      const D = ABILITIES[ui.abil.k];
      h = `<div class="panel place-bar">${ic('target', 18, '#ff8a5a')}<span><b>${esc(D.n)}</b><br><small class="dim">${D.target === 'zombie' ? 'Tap a zombie' : 'Tap a spot on the ground'} · ${esc(D.d)}</small></span><button class="btn sm" data-a="placeCancel">Cancel</button></div>`;
    }
    this.set('bar', h);
  }
  renderModals() {
    const G = this.G, st = G.st;
    let h = '', menu = '';
    if (G.screen === 'menu') {
      menu = menuScreen(G);
      if (G.modal === 'new') h = newGameModal(G, G.ng);
      else if (G.modal === 'legacy') h = legacyModal(G);
      else if (G.modal === 'lb') h = leaderboardModal(G, G.lb);
      else if (G.modal === 'settings') h = settingsModal(G);
      else if (G.modal === 'howto') h = howtoModal();
    } else if (st) {
      if (st.over) h = overModal(G);
      else if (G.result) h = resultModal(G.result);
      else if (st.eventQueue.length) h = eventModal(G);
      else if (st.report) h = reportModal(G);
      else if (G.modal === 'settings') h = settingsModal(G);
      else if (G.modal === 'howto') h = howtoModal();
      else if (G.modal === 'pause') h = pauseModal(G);
      else if (G.modal === 'new') h = newGameModal(G, G.ng);
    }
    if (this.cache.get('modal') !== h && !(this.down && this.cache.get('modal'))) this.set('modal', h);
    else if (this.cache.get('modal') !== h) this.dirty = true;
    this.set('menu', menu);
  }
}
const tod2 = (st) => st.time % 1440;
const TIPS = [
  { id: 'start', when: (st) => st.time < 600, txt: '<b>Welcome to your camp.</b> Tap a building to see its workers and upgrades. Workers fill jobs; soldiers hold the walls at night.' },
  { id: 'build', when: (st) => st.time >= 480 && st.time < 1080 && st.base.buildings.length < 12, txt: 'Open <b>Build</b> (B) to add a Scrap Workshop or a Generator. Two jobs can run at once; upgrade Command for more.' },
  { id: 'select', when: (st, G) => G.where === 'base' && !G.ui.sel.size && st.time >= 540 && st.time < 1080, txt: 'Tap a soldier (or <b>Alpha</b> bottom-left) to select. Tap the ground to move, a zombie to focus fire, a wall to climb up.' },
  { id: 'world', when: (st) => st.time > 1440 + 400 && tod2(st) < 960 && !st.expeditions.length, txt: 'Supplies run out. Open the <b>World</b> map (W), pick a place and send a squad. Guns and armor come from expeditions.' },
  { id: 'dusk', when: (st) => tod2(st) >= 1080 && tod2(st) < 1200, txt: '<b>Night is coming.</b> Press <b>Man walls</b> (M) and keep the gate shut. Spotlights and fire barrels help soldiers aim in the dark.' },
  { id: 'bite', when: (st) => st.soldiers.concat(st.workers).some((p) => p.bite && !p.bite.hidden), txt: 'Someone is <b>bitten</b> and will turn. A Medic’s Heal or a staffed Infirmary cures it early. Or exile them in People.' },
  { id: 'perk', when: (st) => st.soldiers.some((s) => s.pendingPerk), txt: 'A soldier levelled up. Open <b>People</b> (P), tap them and choose a perk.' },
  { id: 'ammo', when: (st) => st.res.ammo < 80, txt: '<b>Ammo is low.</b> Staff the Ammo Bench (it turns scrap into rounds) and scavenge gas stations and police posts.' },
  { id: 'food', when: (st) => st.res.food < (st.workers.length + st.soldiers.length) * 2, txt: '<b>Food is low.</b> Staff the Farm and Kitchen, build another Farm, or scavenge supermarkets.' },
  { id: 'beds', when: (st) => Bs.beds(st) < st.workers.length + st.soldiers.length, txt: 'Not everyone has a bed. Upgrade the <b>Shelter</b> or build another, or morale will drop each night.' },
  { id: 'raid', when: (st, G) => G.where === 'raid', txt: '<b>Manual raid.</b> Tap glowing spots to search. Noise draws more zombies. Walk everyone into the green zone and press <b>Extract</b>.' },
  { id: 'blood', when: (st) => isBloodMoon(dayOf(st)) && tod2(st) >= 600 && tod2(st) < 1200, txt: '<b>Blood Moon tonight.</b> A mega horde and the Hive Mother. Repair the walls, stock ammo, and put every soldier on the walls.' },
];
const dangerCol = (d) => (d <= 1.5 ? '#7fd36a' : d <= 2 ? '#c8d060' : d <= 3 ? '#f2a63b' : d <= 4 ? '#ff7a4a' : '#ff4a3a');
const barH = (f, c) => `<div class="bar" style="margin-top:4px"><b style="width:${(Math.max(0, Math.min(1, f)) * 100).toFixed(0)}%;background:${c}"></b></div>`;
void ZOMBIES; void itemById; void saveSummary; void T;
