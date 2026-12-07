// Pointer, touch and keyboard input for the base, raid and world views.
import { T, MAP_W, BUILDINGS } from '../sim/data.js';
import * as Bs from '../sim/base.js';
import { api } from '../sim/sim.js';
import { ABILITIES } from '../sim/data.js';
import { SPEEDS } from './ui.js';

const DRAG = 7; // px before a press becomes a drag

export class Input {
  constructor(G) {
    this.G = G; this.ptrs = new Map(); this.press = null; this.pinch = null; this.lastTap = { t: 0, id: null }; this.keys = new Set();
    for (const cv of [G.view.cv, G.wv.cv]) {
      cv.addEventListener('pointerdown', (e) => this.down(e));
      cv.addEventListener('pointermove', (e) => this.move(e));
      cv.addEventListener('pointerup', (e) => this.up(e));
      cv.addEventListener('pointercancel', (e) => this.cancel(e));
      cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { G.ui.hoverB = null; } });
      cv.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
      cv.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    window.addEventListener('keydown', (e) => this.key(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.key));
    window.addEventListener('blur', () => this.keys.clear());
  }
  get st() { return this.G.st; }
  get ui() { return this.G.ui; }
  live() { const G = this.G; return G.screen === 'game' && G.st && !G.hud.blocking(); }
  isWorld() { return this.G.where === 'world'; }
  arena() { return this.G.hud.arena(); }
  camOf() { const G = this.G; return this.isWorld() ? G.wv.camera() : G.view.cam(G.st, this.arena()); }
  toWorld(sx, sy) { const G = this.G; return this.isWorld() ? G.wv.toWorld(sx, sy) : G.view.toWorld(this.camOf(), sx, sy); }
  pan(dx, dy) {
    const G = this.G, c = this.camOf();
    c.x -= dx / c.z; c.y -= dy / c.z;
    if (this.isWorld()) G.wv.clamp(); else G.view.clampCam(c, this.arena());
    if (G.touch && (this.ui.mode === 'place' || this.ui.mode === 'move')) this.ghostAtCenter();
  }
  zoom(sx, sy, f) { const G = this.G; if (this.isWorld()) G.wv.zoomAt(sx, sy, f); else G.view.zoomAt(this.camOf(), this.arena(), sx, sy, f); if (G.touch && (this.ui.mode === 'place' || this.ui.mode === 'move')) this.ghostAtCenter(); }

  // ------------------------------------------------------------ pointer
  down(e) {
    if (!this.live()) return;
    this.G.snd.unlock();
    try { e.target.setPointerCapture(e.pointerId); } catch {}
    this.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (e.pointerType === 'touch') this.G.touch = true;
    else if (e.pointerType === 'mouse') this.G.touch = false;
    if (this.ptrs.size === 2) { // pinch starts; whatever the first finger was doing is cancelled
      const [a, b] = [...this.ptrs.values()];
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      this.press = null; this.ui.drag = null;
      return;
    }
    if (this.ptrs.size > 2) return;
    this.press = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, btn: e.button, touch: e.pointerType !== 'mouse', moved: false, mode: null, shift: e.shiftKey, t: performance.now() };
  }
  move(e) {
    const G = this.G;
    if (!G.st || G.screen !== 'game') return;
    const p = this.ptrs.get(e.pointerId);
    if (p) { p.x = e.clientX; p.y = e.clientY; }
    if (this.pinch && this.ptrs.size >= 2) {
      const [a, b] = [...this.ptrs.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y), cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      this.pan(cx - this.pinch.cx, cy - this.pinch.cy);
      if (this.pinch.d > 10) this.zoom(cx, cy, d / this.pinch.d);
      this.pinch = { d, cx, cy };
      return;
    }
    const pr = this.press;
    if (!pr) { if (e.pointerType === 'mouse') this.hover(e.clientX, e.clientY); return; }
    const dx = e.clientX - pr.x, dy = e.clientY - pr.y;
    pr.x = e.clientX; pr.y = e.clientY;
    if (!pr.moved && Math.hypot(e.clientX - pr.x0, e.clientY - pr.y0) > DRAG) {
      pr.moved = true;
      // mouse left-drag box-selects on the battle maps; everything else pans
      const ui = this.ui;
      pr.mode = !pr.touch && pr.btn === 0 && !this.isWorld() && !ui.mode ? 'box' : 'pan';
      if (pr.mode === 'pan') this.pan(e.clientX - pr.x0 - dx, e.clientY - pr.y0 - dy);
    }
    if (!pr.moved) { if (!pr.touch) this.hover(e.clientX, e.clientY); return; }
    if (pr.mode === 'pan') this.pan(dx, dy);
    else if (pr.mode === 'box') this.ui.drag = { x0: pr.x0, y0: pr.y0, x1: e.clientX, y1: e.clientY };
    if (!pr.touch) this.hover(e.clientX, e.clientY);
  }
  up(e) {
    const p = this.ptrs.get(e.pointerId);
    this.ptrs.delete(e.pointerId);
    if (this.pinch) { if (this.ptrs.size < 2) this.pinch = null; this.press = null; return; }
    const pr = this.press; this.press = null;
    if (!pr || !p || !this.live()) { this.ui.drag = null; return; }
    if (pr.mode === 'box') { this.boxSelect(pr, e); return; }
    if (pr.moved) return;
    const right = pr.btn === 2;
    if (pr.btn === 1) return;
    this.tap(e.clientX, e.clientY, { right, shift: e.shiftKey || pr.shift, touch: pr.touch });
    this.G.hud.dirty = true;
  }
  cancel(e) { this.ptrs.delete(e.pointerId); this.press = null; this.pinch = null; this.ui.drag = null; }
  wheel(e) {
    e.preventDefault();
    if (!this.live()) return;
    const f = Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * 0.0016);
    this.zoom(e.clientX, e.clientY, f);
  }
  hover(sx, sy) {
    const G = this.G, ui = this.ui;
    if (this.isWorld() || !this.live()) return;
    const A = this.arena(), w = this.toWorld(sx, sy);
    if (ui.mode === 'place' || ui.mode === 'move') { this.ghostAt(w.x, w.y); return; }
    if (A.kind === 'base') { const p = G.view.pick(G.st, A, w.x, w.y, { noZombie: true }); ui.hoverB = p && p.kind === 'building' ? p.b.id : null; }
    else { const p = G.view.pick(G.st, A, w.x, w.y); ui.hoverLoot = p && p.kind === 'loot' ? p.c.id : null; }
    G.view.cv.style.cursor = ui.mode ? 'crosshair' : 'default';
  }
  boxSelect(pr, e) {
    const G = this.G, ui = this.ui, A = this.arena();
    const a = this.toWorld(pr.x0, pr.y0), b = this.toWorld(e.clientX, e.clientY);
    ui.drag = null;
    const got = G.view.unitsInRect(G.st, A, a.x, a.y, b.x, b.y).map((s) => s.id);
    if (e.shiftKey) for (const id of got) ui.sel.add(id); else ui.sel = new Set(got);
    if (got.length) { ui.drawer = ui.drawer === 'soldier' || ui.drawer === 'building' ? null : ui.drawer; G.snd.play('click'); }
    G.hud.dirty = true;
  }

  // ------------------------------------------------------------ placement ghost
  ghostAt(wx, wy) {
    const st = this.st, ui = this.ui, d = BUILDINGS[ui.placeType];
    if (!d) return;
    const tx = Math.floor(wx / T - d.size[0] / 2 + 0.5), ty = Math.floor(wy / T - d.size[1] / 2 + 0.5);
    if (ui.ghost && ui.ghost.tx === tx && ui.ghost.ty === ty && ui.ghost.type === ui.placeType && ui.ghost.v === st.base.ver) return;
    let why = Bs.placeCheck(st, ui.placeType, tx, ty, ui.mode === 'move' ? ui.moveB : null);
    if (!why && ui.mode === 'place') { why = Bs.buildCheck(st, ui.placeType); if (!why && d.cat !== 'trap' && Bs.activeJobs(st) >= Bs.maxJobs(st)) why = `Builders busy (${Bs.maxJobs(st)} jobs at once)`; }
    if (!why && ui.mode === 'move' && Bs.isNightish(st)) why = 'Cannot move buildings after dusk';
    ui.ghost = { type: ui.placeType, tx, ty, ok: !why, why, v: st.base.ver };
    this.G.hud.dirty = true;
  }
  ghostAtCenter() { const G = this.G; if (!G.st) return; const c = G.view.cam(G.st, G.st.arenas.base); this.ui.ghost = null; this.ghostAt(c.x, c.y); }
  confirmGhost() {
    const G = this.G, st = this.st, ui = this.ui, g = ui.ghost;
    if (!g) return;
    if (!g.ok) { G.hud.toast(g.why || 'Cannot build there'); return; }
    if (ui.mode === 'place') {
      const r = api.place(st, g.type, g.tx, g.ty);
      if (r.err) { G.hud.toast(r.err); return; }
      G.snd.play('build');
      const d = BUILDINGS[g.type];
      // traps are usually laid in rows: stay in placement while affordable
      if (d.cat === 'trap' && !Bs.buildCheck(st, g.type)) { ui.ghost = null; this.ghostAt((g.tx + d.size[0] / 2) * T, (g.ty + d.size[1] / 2) * T); }
      else G.hud.cancelMode();
    } else if (ui.mode === 'move') {
      const b = Bs.bById(st, ui.moveB);
      if (!b) { G.hud.cancelMode(); return; }
      const r = api.moveBuilding(st, b, g.tx, g.ty);
      if (r) { G.hud.toast(r); return; }
      G.snd.play('build'); G.hud.cancelMode(); G.hud.selectBuilding(b);
    }
  }

  // ------------------------------------------------------------ tap / click
  tap(sx, sy, o) {
    const G = this.G, st = this.st, ui = this.ui, hud = G.hud;
    if (this.isWorld()) {
      const l = G.wv.pick(st, sx, sy);
      ui.selLoc = l ? l.id : null;
      if (l) { G.snd.play('click'); G.focusLoc(l.id, true); }
      hud.open('world');
      return;
    }
    const A = this.arena(), w = this.toWorld(sx, sy);
    // modes first
    if (ui.mode === 'place' || ui.mode === 'move') {
      if (o.right) { hud.cancelMode(); return; }
      this.ghostAt(w.x, w.y);
      if (!o.touch) this.confirmGhost();
      return;
    }
    if (ui.mode === 'ability' && ui.abil) {
      if (o.right) { hud.cancelMode(); return; }
      const D = ABILITIES[ui.abil.k];
      if (D.target === 'zombie') {
        const p = G.view.pick(st, A, w.x, w.y);
        if (!p || p.kind !== 'zombie') { hud.toast('Tap a zombie'); return; }
        hud.useAbilityAt({ zid: p.z.id, x: p.z.x, y: p.z.y });
      } else hud.useAbilityAt({ x: w.x, y: w.y });
      return;
    }
    const sel = hud.selected();
    const ids = sel.map((s) => s.id);
    if (ui.mode === 'wall') {
      if (o.right) { hud.cancelMode(); return; }
      const p = G.view.pick(st, A, w.x, w.y, { noZombie: true });
      if (p && p.kind === 'building' && BUILDINGS[p.b.type].soldierSlots) { this.station(ids, p.b); hud.cancelMode(); return; }
      const i = this.nearWall(w.x, w.y);
      if (i == null) { hud.toast('Tap a wall section'); return; }
      api.stationWall(st, ids, i); G.snd.play('click'); this.marker(w.x, w.y, '#7ee08a'); hud.cancelMode();
      return;
    }
    const p = G.view.pick(st, A, w.x, w.y, { noZombie: !ids.length });
    // right-click: always a command for the selection
    if (o.right) {
      if (!ids.length) { if (ui.drawer) hud.close(); return; }
      this.command(ids, p, w);
      return;
    }
    if (p && p.kind === 'soldier') {
      const s = p.s, now = performance.now();
      if (o.shift) { if (ui.sel.has(s.id)) ui.sel.delete(s.id); else ui.sel.add(s.id); }
      else if (this.lastTap.id === s.id && now - this.lastTap.t < 380 && s.squad != null) hud.selectSquad(s.squad);
      else ui.sel = new Set([s.id]);
      this.lastTap = { t: now, id: s.id };
      if (ui.drawer === 'building' || ui.drawer === 'build') ui.drawer = null;
      if (ui.drawer === 'soldier') hud.openSoldier(s);
      G.snd.play('click');
      return;
    }
    if (ids.length && p && (p.kind === 'zombie' || p.kind === 'loot' || p.kind === 'exit' || p.kind === 'wall' || p.kind === 'gate')) { this.command(ids, p, w); return; }
    if (ids.length && p && p.kind === 'building' && BUILDINGS[p.b.type].soldierSlots && p.b.lvl > 0 && !p.b.soldiers.some((x) => ids.includes(x))) { this.station(ids, p.b); return; }
    if (p && p.kind === 'building') { hud.selectBuilding(p.b); G.snd.play('click'); return; }
    if (p && (p.kind === 'wall' || p.kind === 'gate')) { const hq = st.base.buildings.find((b) => b.type === 'hq'); if (hq) hud.selectBuilding(hq); return; }
    if (ids.length) { this.command(ids, p, w); return; }
    if (ui.drawer === 'building' || ui.drawer === 'soldier') hud.close();
  }
  command(ids, p, w) {
    const G = this.G, st = this.st, ui = this.ui;
    if (p && p.kind === 'zombie') { api.focus(st, ids, p.z.id); ui.focusZ = p.z.id; this.marker(p.z.x, p.z.y, '#ff6a54'); G.snd.play('click'); return; }
    if (p && p.kind === 'loot') {
      // the closest selected soldier searches; the rest follow
      const ss = ids.map((id) => st.soldiers.find((s) => s.id === id)).sort((a, b) => Math.hypot(a.x - p.c.x, a.y - p.c.y) - Math.hypot(b.x - p.c.x, b.y - p.c.y));
      api.search(st, [ss[0].id], p.c.id);
      if (ss.length > 1) api.move(st, ss.slice(1).map((s) => s.id), p.c.x, p.c.y);
      this.marker(p.c.x, p.c.y, '#f2a63b'); G.snd.play('click'); return;
    }
    if (p && (p.kind === 'wall' || p.kind === 'gate')) { api.stationWall(st, ids, p.i); this.marker(w.x, w.y, '#7ee08a'); G.snd.play('click'); return; }
    if (p && p.kind === 'building' && BUILDINGS[p.b.type].soldierSlots && p.b.lvl > 0) { this.station(ids, p.b); return; }
    api.move(st, ids, w.x, w.y); ui.focusZ = null;
    this.marker(w.x, w.y, '#7ee08a'); G.snd.play('click');
  }
  station(ids, b) {
    const G = this.G, free = Bs.soldierSlotsOf(b) - b.soldiers.length;
    if (free <= 0) { G.hud.toast(`The ${BUILDINGS[b.type].n.toLowerCase()} is full`); return; }
    api.stationBuilding(G.st, ids, b);
    if (ids.length > free) G.hud.toast(`Only ${free} fit — the rest stay put`);
    this.marker((b.x + b.w / 2) * T, (b.y + b.h / 2) * T, '#7ee08a'); G.snd.play('click');
  }
  nearWall(wx, wy) {
    const st = this.st, tx = Math.floor(wx / T), ty = Math.floor(wy / T);
    let best = null, bd = 3.5;
    for (const k in st.base.walls) {
      const i = +k, x = i % MAP_W, y = (i / MAP_W) | 0, d = Math.hypot(x - tx, y - ty);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
  marker(x, y, c) { this.ui.moveTarget = { x, y, c, t0: this.G.t }; }

  // ------------------------------------------------------------ keyboard
  key(e) {
    const G = this.G, ui = this.ui, hud = G.hud;
    G.snd.unlock();
    if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) { if (e.key === 'Enter') document.activeElement.blur(); return; }
    if (G.screen !== 'game' || !G.st) { if (e.key === 'Escape' && G.modal) hud.run('m-back', {}); return; }
    const st = G.st, k = e.key;
    if (k === 'Escape') {
      e.preventDefault();
      if (G.modal === 'settings' || G.modal === 'howto') hud.run('m-back', {});
      else if (G.modal === 'pause') G.closePause();
      else if (hud.blocking()) return;
      else if (ui.mode) hud.cancelMode();
      else if (ui.drawer && !(G.where === 'world' && ui.drawer === 'world' && ui.selLoc == null)) { if (ui.drawer === 'world') ui.selLoc = null; else if (ui.drawer === 'soldier') hud.run('back', {}); else hud.close(); }
      else if (G.where === 'world') hud.nav('base');
      else if (ui.sel.size) ui.sel.clear();
      else G.openPause();
      hud.dirty = true; return;
    }
    if (hud.blocking() || e.ctrlKey || e.metaKey || e.altKey) return;
    const K = k.length === 1 ? k.toLowerCase() : k;
    let used = true;
    switch (K) {
      case ' ': api.togglePause(st); break;
      case '1': case '2': case '3': api.setSpeed(st, SPEEDS[+K - 1]); break;
      case 'b': hud.nav('build'); break;
      case 'w': hud.nav('world'); break;
      case 'p': hud.nav('squads'); break;
      case 'r': hud.nav('research'); break;
      case 'l': hud.nav('log'); break;
      case 'h': hud.nav('base'); break;
      case 'm': hud.run('automan', {}); break;
      case 'g': hud.run('gate', {}); break;
      case 'a': if (G.where !== 'world') hud.selectSquad('all'); break;
      case 'f': { const ss = hud.selected(); if (ss.length) G.focusOn(ss.reduce((a, s) => a + s.x, 0) / ss.length, ss.reduce((a, s) => a + s.y, 0) / ss.length); break; }
      case 'Tab': {
        const A = hud.arena(); if (!A || G.where === 'world') break;
        const qs = st.squads.filter((q) => q.members.some((id) => st.soldiers.find((s) => s.id === id && s.arena === A.id)));
        if (!qs.length) break;
        const cur = qs.findIndex((q) => q.members.length && q.members.every((id) => ui.sel.has(id) || !st.soldiers.find((s) => s.id === id && s.arena === A.id)) && ui.sel.size);
        hud.selectSquad(qs[(cur + 1) % qs.length].id); break;
      }
      case '+': case '=': this.zoom(innerWidth / 2, innerHeight / 2, 1.2); break;
      case '-': case '_': this.zoom(innerWidth / 2, innerHeight / 2, 1 / 1.2); break;
      case 'Delete': { const b = hud.building(); if (b && ui.drawer === 'building') hud.run(ui.confirm === 'demolish' + b.id ? 'demolish2' : 'demolish', {}); break; }
      default:
        if (k.startsWith('Arrow')) { this.keys.add(k); break; }
        used = false;
    }
    if (used) { e.preventDefault(); hud.dirty = true; }
  }
  // per frame: arrow-key panning
  frame(dt) {
    if (!this.keys.size || !this.live()) return;
    const v = 700 * dt;
    let dx = 0, dy = 0;
    if (this.keys.has('ArrowLeft')) dx += v; if (this.keys.has('ArrowRight')) dx -= v;
    if (this.keys.has('ArrowUp')) dy += v; if (this.keys.has('ArrowDown')) dy -= v;
    if (dx || dy) this.pan(dx, dy);
  }
}
