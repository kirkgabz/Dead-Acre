// Renders one arena (the base or a raid map): terrain, walls, buildings, units, effects, night lighting, labels.
import { T, MAP_W, MAP_H, BUILDINGS, ITEMS, WALL_TIERS } from '../sim/data.js';
import { gateTiles, gateMaxHp, wallMaxHp, slotsOf, soldierSlotsOf } from '../sim/base.js';
import { darkness, lightsFor, unitsIn } from '../sim/combat.js';
import { stats, itemById } from '../sim/people.js';
import { TAU, rr, shade, glow, rng, canvas, ground, dirt, road, asphalt, tree, car, crate, sandbags, blood, palisadeTile, gateDraw, hive, smoke } from './gfx.js';
import { drawBuilding, drawGhost, drawArt, parts } from './buildings.js';
import { soldier, zombie } from './units.js';

export const FONT = 'Bahnschrift, "DIN Alternate", "Roboto Condensed", "Arial Narrow", "Segoe UI", sans-serif';
const ZMIN = 0.4, ZMAX = 2.4;

export class View {
  constructor(cv) {
    this.cv = cv; this.ctx = cv.getContext('2d');
    this.lc = document.createElement('canvas'); this.lctx = this.lc.getContext('2d');
    this.cams = {}; this.dpr = 1; this.W = 1; this.H = 1;
    this.groundKey = ''; this.groundC = null; this.wallKey = ''; this.wallC = null; this.raidKey = ''; this.raidC = null;
    this.rain = Array.from({ length: 160 }, (_, i) => ({ x: (i * 97) % 1000 / 1000, y: (i * 61) % 1000 / 1000, s: 0.6 + ((i * 37) % 10) / 20 }));
  }
  resize(w, h) {
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.W = w; this.H = h;
    this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr);
    this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
    // the light map runs at half resolution: it is all soft gradients
    this.lc.width = Math.max(1, Math.round(w / 2)); this.lc.height = Math.max(1, Math.round(h / 2));
  }
  cam(st, A) {
    let c = this.cams[A.id];
    if (!c) {
      if (A.kind === 'base') { const f = st.base.fence; c = { x: ((f.x0 + f.x1) / 2 + 0.5) * T, y: ((f.y0 + f.y1) / 2 + 0.5) * T, z: this.fitZoom(st) }; }
      else c = { x: 12 * T, y: A.H / 2 * T, z: 1 };
      this.cams[A.id] = c;
    }
    return c;
  }
  fitZoom(st) { const f = st.base.fence, w = (f.x1 - f.x0 + 4) * T, h = (f.y1 - f.y0 + 6) * T; return Math.max(ZMIN, Math.min(1.3, Math.min(this.W / w, (this.H - 150) / h))); }
  clampCam(c, A) {
    c.z = Math.max(ZMIN, Math.min(ZMAX, c.z));
    const mw = A.W * T, mh = A.H * T, hw = this.W / 2 / c.z, hh = this.H / 2 / c.z;
    c.x = mw < hw * 2 ? mw / 2 : Math.max(hw - 60, Math.min(mw - hw + 60, c.x));
    c.y = mh < hh * 2 ? mh / 2 : Math.max(hh - 80, Math.min(mh - hh + 80, c.y));
  }
  toWorld(c, sx, sy) { return { x: (sx - this.W / 2) / c.z + c.x, y: (sy - this.H / 2) / c.z + c.y }; }
  toScreen(c, wx, wy) { return { x: (wx - c.x) * c.z + this.W / 2, y: (wy - c.y) * c.z + this.H / 2 }; }
  zoomAt(c, A, sx, sy, f) { const a = this.toWorld(c, sx, sy); c.z *= f; this.clampCam(c, A); const b = this.toWorld(c, sx, sy); c.x += a.x - b.x; c.y += a.y - b.y; this.clampCam(c, A); }

  // ------------------------------------------------------------ hit testing (world coords)
  pick(st, A, wx, wy, o = {}) {
    const units = unitsIn(st, A);
    let best = null, bd = 22 * 22 / Math.min(1, this.cam(st, A).z);
    for (const s of units) { const d = (s.x - wx) ** 2 + (s.y - wy) ** 2; if (d < bd) { bd = d; best = { kind: 'soldier', s }; } }
    if (best) return best;
    if (!o.noZombie) { bd = 26 * 26; for (const z of A.zombies) { if (z.hp <= 0) continue; const r = z.t === 'hive' ? 48 : z.t === 'brute' ? 30 : 22; const d = (z.x - wx) ** 2 + (z.y - wy) ** 2; if (d < r * r && d < bd * 4) { bd = d; best = { kind: 'zombie', z }; } } if (best) return best; }
    const tx = Math.floor(wx / T), ty = Math.floor(wy / T);
    if (A.kind === 'base') {
      for (const b of st.base.buildings) if (tx >= b.x && tx < b.x + b.w && ty >= b.y && ty < b.y + b.h) return { kind: 'building', b };
      const i = ty * MAP_W + tx;
      if (gateTiles(st).includes(i)) return { kind: 'gate', i };
      if (st.base.walls[i] != null) return { kind: 'wall', i };
    } else {
      for (const c of A.loot) if (!c.done && (c.x - wx) ** 2 + (c.y - wy) ** 2 < 24 * 24) return { kind: 'loot', c };
      if ((A.exit.x - wx) ** 2 + (A.exit.y - wy) ** 2 < A.exit.r ** 2) return { kind: 'exit' };
    }
    return null;
  }
  unitsInRect(st, A, x0, y0, x1, y1) { const [ax, bx] = [Math.min(x0, x1), Math.max(x0, x1)], [ay, by] = [Math.min(y0, y1), Math.max(y0, y1)]; return unitsIn(st, A).filter((s) => s.x >= ax && s.x <= bx && s.y >= ay && s.y <= by); }

  // ------------------------------------------------------------ caches
  baseGround(st) {
    const f = st.base.fence, key = `${st.seed}|${f.x0},${f.y0},${f.x1},${f.y1}|${st.base.props.length}`;
    if (key === this.groundKey) return this.groundC;
    const W = MAP_W * T, H = MAP_H * T, c = canvas(W, H), ctx = c.getContext('2d');
    ground(ctx, W, H, (st.seed % 997) + 3);
    const gy = (f.y0 + f.y1) >> 1;
    road(ctx, [[10.5 * T, -30], [10.5 * T, H + 30]], 3.4 * T, st.seed + 6);
    road(ctx, [[-30, gy * T], [W + 30, gy * T]], 3.4 * T, st.seed + 5);
    // trampled kill zone just outside the wall, camp ground inside
    ctx.fillStyle = 'rgba(90,75,50,.28)'; rr(ctx, (f.x0 - 2.5) * T, (f.y0 - 2.5) * T, (f.x1 - f.x0 + 6) * T, (f.y1 - f.y0 + 6) * T, 40); ctx.fill();
    dirt(ctx, f.x0 * T + 14, f.y0 * T + 14, (f.x1 - f.x0) * T + 4, (f.y1 - f.y0) * T + 4, 9, true);
    // a worn track from the gate to the centre
    ctx.fillStyle = 'rgba(150,135,110,.2)'; ctx.fillRect(((f.x0 + f.x1) >> 1) * T, (gy - 1) * T + 6, (f.x1 - ((f.x0 + f.x1) >> 1)) * T, 2 * T - 12);
    for (const p of st.base.props) {
      const x = (p.x + 0.5) * T, y = (p.y + 0.5) * T;
      if (p.k === 'wreck') car(ctx, x, y, p.a, p.c, p.s, { wreck: 1, L: 58, W: 27 });
      else tree(ctx, x, y, 16 * p.r, p.s, { dead: p.k === 'deadtree' });
    }
    this.groundKey = key; this.groundC = c;
    return c;
  }
  walls(st, t) {
    const f = st.base.fence, mx = wallMaxHp(st), tier = st.base.wallTier;
    let key = `${tier}|${f.x0},${f.y0},${f.x1},${f.y1}|`;
    for (const i in st.base.walls) key += Math.ceil(Math.max(0, st.base.walls[i]) / mx * 4);
    if (key === this.wallKey) return this.wallC;
    const x0 = (f.x0 - 1) * T, y0 = (f.y0 - 1) * T, w = (f.x1 - f.x0 + 3) * T, h = (f.y1 - f.y0 + 3) * T;
    const c = this.wallC && this.wallC.width === w && this.wallC.height === h ? this.wallC : canvas(w, h), ctx = c.getContext('2d');
    ctx.clearRect(0, 0, w, h); ctx.save(); ctx.translate(-x0, -y0);
    for (const k in st.base.walls) {
      const i = +k, x = i % MAP_W, y = (i / MAP_W) | 0, hp = st.base.walls[k], dmg = hp <= 0 ? 1 : 1 - hp / mx;
      const corner = (x === f.x0 || x === f.x1) && (y === f.y0 || y === f.y1);
      const horiz = y === f.y0 || y === f.y1;
      palisadeTile(ctx, x * T, y * T, horiz, tier, Math.round(dmg * 4) / 4, i);
      if (corner) palisadeTile(ctx, x * T, y * T, !horiz, tier, Math.round(dmg * 4) / 4, i + 7);
    }
    // posts at the corners
    for (const [x, y] of [[f.x0, f.y0], [f.x1, f.y0], [f.x0, f.y1], [f.x1, f.y1]]) { ctx.fillStyle = tier === 0 ? '#4a3620' : '#3a3e40'; ctx.fillRect(x * T + 8, y * T + 8, 16, 16); }
    ctx.restore();
    c.x0 = x0; c.y0 = y0;
    this.wallKey = key; this.wallC = c;
    void t; void WALL_TIERS;
    return c;
  }
  raidGround(st, A) {
    const key = A.id;
    if (key === this.raidKey) return this.raidC;
    const S = 1.5, W = A.W * T, H = A.H * T, c = canvas(W * S, H * S), ctx = c.getContext('2d');
    ctx.scale(S, S);
    const seed = A.loc * 13 + 7;
    if (A.ground === 'asphalt') asphalt(ctx, 0, 0, W, H, seed);
    else if (A.ground === 'dirt') { ground(ctx, W, H, seed, { base: '#5a4c38', blobs: ['#6a5a43', '#4e4232', '#5f5240', '#544634'], grass: false }); }
    else ground(ctx, W, H, seed);
    const R = rng(seed);
    for (const d of A.decor) decorDraw(ctx, d, R, 'under');
    for (const fl of A.floors) floorDraw(ctx, fl, R);
    for (const b of A.blocks) blockDraw(ctx, b, R);
    for (const d of A.decor) decorDraw(ctx, d, R, 'over');
    c.S = S;
    this.raidKey = key; this.raidC = c;
    return c;
  }

  // ------------------------------------------------------------ frame
  draw(st, A, ui, t) {
    const ctx = this.ctx, c = this.cam(st, A); this.clampCam(c, A);
    const dpr = this.dpr, z = c.z;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#15170f'; ctx.fillRect(0, 0, this.cv.width, this.cv.height);
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (this.W / 2 - c.x * z), dpr * (this.H / 2 - c.y * z));
    ctx.imageSmoothingEnabled = true;
    const vx0 = c.x - this.W / 2 / z - 80, vy0 = c.y - this.H / 2 / z - 80, vx1 = c.x + this.W / 2 / z + 80, vy1 = c.y + this.H / 2 / z + 80;
    const vis = (x, y, r = 0) => x + r > vx0 && x - r < vx1 && y + r > vy0 && y - r < vy1;
    const isBase = A.kind === 'base';
    const dk = darkness(st);
    // terrain
    if (isBase) ctx.drawImage(this.baseGround(st), 0, 0);
    else { const g = this.raidGround(st, A); ctx.drawImage(g, 0, 0, A.W * T, A.H * T); }
    // decals
    for (const f of st.fx) if (f.a === A.id && f.k === 'blood' && vis(f.x, f.y, 30)) blood(ctx, f.x, f.y, 22, f.s, 0.55 * Math.min(1, f.t / 6));
    for (const g of A.gas) { const a = Math.min(1, g.t / 2); glow(ctx, g.x, g.y, g.r * 1.3, `rgba(160,210,60,${0.45 * a})`); for (let i = 0; i < 5; i++) { ctx.fillStyle = `rgba(170,220,80,${0.12 * a})`; ctx.beginPath(); ctx.arc(g.x + Math.sin(t * 0.7 + i * 2) * g.r * 0.4, g.y + Math.cos(t * 0.5 + i) * g.r * 0.4, g.r * 0.5, 0, TAU); ctx.fill(); } }
    if (!isBase) this.raidMarks(st, A, ui, t);
    // buildings (base) — traps first, then by their south edge
    const lit = dk > 0.25;
    if (isBase) {
      const bs = st.base.buildings.slice().sort((a, b) => ((BUILDINGS[a.type].cat === 'trap') ? 0 : 1) - ((BUILDINGS[b.type].cat === 'trap') ? 0 : 1) || (a.y + a.h) - (b.y + b.h));
      for (const b of bs) if (BUILDINGS[b.type].cat === 'trap' && vis((b.x + 0.5) * T, (b.y + 0.5) * T, 40)) drawBuilding(ctx, b, { t, lit, dark: dk > 0.3 });
      const wc = this.walls(st, t); ctx.drawImage(wc, wc.x0, wc.y0);
      const f = st.base.fence, gy = (f.y0 + f.y1) >> 1, g = st.base.gate, gm = gateMaxHp(st);
      gateDraw(ctx, f.x1 * T + 16, (gy - 1) * T, (gy + 1) * T, { open: g.open, broken: g.hp <= 0, tier: st.base.wallTier, dmg: 1 - g.hp / gm });
      for (const b of bs) if (BUILDINGS[b.type].cat !== 'trap' && vis((b.x + b.w / 2) * T, (b.y + b.h / 2) * T, (b.w + b.h) * T)) {
        drawBuilding(ctx, b, { t, lit, dark: dk > 0.3 });
        if (ui.selB === b.id || ui.hoverB === b.id) { ctx.save(); ctx.strokeStyle = ui.selB === b.id ? '#f2a63b' : 'rgba(242,166,59,.5)'; ctx.lineWidth = 2.5 / z; if (ui.selB === b.id) { ctx.shadowColor = '#f2a63b'; ctx.shadowBlur = 14; } ctx.strokeRect(b.x * T - 3, b.y * T - 3, b.w * T + 6, b.h * T + 6); ctx.restore(); }
        if (b.alarm > 0) { ctx.save(); ctx.strokeStyle = `rgba(255,74,58,${0.5 + 0.5 * Math.sin(t * 12)})`; ctx.lineWidth = 3 / z; ctx.strokeRect(b.x * T - 2, b.y * T - 2, b.w * T + 4, b.h * T + 4); ctx.restore(); }
      }
      if (ui.mode === 'wall') this.wallHints(st, t);
    }
    // units
    const zs = A.zombies.filter((zz) => vis(zz.x, zz.y, 60)).sort((a, b) => (a.t === 'crawler' ? 0 : 1) - (b.t === 'crawler' ? 0 : 1) || a.y - b.y);
    for (const zz of zs) { if (zz.t === 'hive') { hive(ctx, zz.x, zz.y, 30, zz.id, t); continue; } zombie(ctx, zz, t, { hp: z > 0.7, focus: ui.focusZ === zz.id }); }
    const units = unitsIn(st, A);
    // selected soldiers' paths
    for (const s of units) if (ui.sel.has(s.id) && s.path && s.path.length) { ctx.save(); ctx.strokeStyle = 'rgba(126,224,138,.55)'; ctx.setLineDash([6, 6]); ctx.lineDashOffset = -t * 20; ctx.lineWidth = 2 / z; ctx.beginPath(); ctx.moveTo(s.x, s.y); for (const p of s.path) ctx.lineTo(p[0], p[1]); ctx.stroke(); const e = s.path[s.path.length - 1]; ctx.setLineDash([]); ctx.beginPath(); ctx.arc(e[0], e[1], 6, 0, TAU); ctx.stroke(); ctx.restore(); }
    for (const s of units.slice().sort((a, b) => a.y - b.y)) {
      if (!vis(s.x, s.y, 40)) continue;
      const S = stats(st, s), arm = itemById(st, s.gear.armor);
      soldier(ctx, s.x, s.y, s.ang, { cls: s.cls, seed: s.seed, sel: ui.sel.has(s.id), hp: s.hp / S.maxHp, bit: s.bite && !s.bite.hidden, wcat: S.w.melee ? 'melee' : S.w.cat, armor: arm ? arm.k : null, noAmmo: s.noAmmo && st.time % 60 < 40 });
      if (s.buff.rage > 0) glow(ctx, s.x, s.y, 30, 'rgba(255,60,40,.35)');
      if (s.task && s.task.k === 'search') { ctx.save(); ctx.strokeStyle = '#f2a63b'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(s.x, s.y - 26, 5, -Math.PI / 2, -Math.PI / 2 + TAU * ((t * 0.8) % 1)); ctx.stroke(); ctx.restore(); }
    }
    // explosives in flight / on the ground, flares
    for (const b of A.bombs) { ctx.fillStyle = '#2a3020'; ctx.beginPath(); ctx.arc(b.x, b.y, 4, 0, TAU); ctx.fill(); if (Math.sin(t * 30) > 0) { ctx.fillStyle = '#ff4a3a'; ctx.beginPath(); ctx.arc(b.x, b.y - 1, 1.5, 0, TAU); ctx.fill(); } }
    for (const f of A.flares) { ctx.fillStyle = '#ff6a4a'; ctx.beginPath(); ctx.arc(f.x, f.y, 3, 0, TAU); ctx.fill(); smoke(ctx, f.x, f.y - 4, 7, 4, '200,90,80', t); }
    // lighting
    if (dk > 0.01) this.lighting(st, A, c, dk, t);
    // emissive effects above the dark
    ctx.setTransform(dpr * z, 0, 0, dpr * z, dpr * (this.W / 2 - c.x * z), dpr * (this.H / 2 - c.y * z));
    this.effects(st, A, t, vis);
    if (isBase && ui.ghost) drawGhost(ctx, ui.ghost.type, ui.ghost.tx, ui.ghost.ty, ui.ghost.ok, t);
    if (ui.moveTarget && t - ui.moveTarget.t0 < 0.6) { const m = ui.moveTarget, k = (t - m.t0) / 0.6; ctx.save(); ctx.strokeStyle = m.c || '#7ee08a'; ctx.globalAlpha = 1 - k; ctx.lineWidth = 2.5 / z; ctx.beginPath(); ctx.arc(m.x, m.y, 8 + k * 16, 0, TAU); ctx.stroke(); ctx.restore(); }
    // weather
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.weather(st, t);
    if (isBase && ui.plates !== false && z >= 0.5) this.plates(st, c, t, ui);
    if (!isBase && z >= 0.5) this.raidLabels(st, A, c, t);
    if (ui.drag) { const d = ui.drag; ctx.save(); ctx.fillStyle = 'rgba(126,224,138,.12)'; ctx.strokeStyle = '#7ee08a'; ctx.lineWidth = 1.5; ctx.fillRect(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1), Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0)); ctx.strokeRect(Math.min(d.x0, d.x1), Math.min(d.y0, d.y1), Math.abs(d.x1 - d.x0), Math.abs(d.y1 - d.y0)); ctx.restore(); }
    // vignette
    const vg = ctx.createRadialGradient(this.W / 2, this.H / 2, Math.min(this.W, this.H) * 0.35, this.W / 2, this.H / 2, Math.max(this.W, this.H) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, `rgba(0,0,0,${0.45 + dk * 0.2})`); ctx.fillStyle = vg; ctx.fillRect(0, 0, this.W, this.H);
    if (st.night && st.night.active && st.night.bm) { ctx.fillStyle = 'rgba(120,10,10,.12)'; ctx.fillRect(0, 0, this.W, this.H); }
  }

  lighting(st, A, c, dk, t) {
    const lc = this.lctx, Ls = lightsFor(st, A), sc = this.lc.width / this.W;
    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.globalCompositeOperation = 'source-over';
    lc.clearRect(0, 0, this.lc.width, this.lc.height);
    const bm = st.night && st.night.active && st.night.bm;
    lc.fillStyle = bm ? `rgba(22,4,8,${0.76 * dk})` : `rgba(4,8,22,${0.72 * dk})`;
    lc.fillRect(0, 0, this.lc.width, this.lc.height);
    lc.globalCompositeOperation = 'destination-out';
    lc.setTransform(sc * c.z, 0, 0, sc * c.z, sc * (this.W / 2 - c.x * c.z), sc * (this.H / 2 - c.y * c.z));
    const STR = { spot: 0.95, fire: 0.9, lamp: 0.75, win: 0.55, gate: 0.7, flare: 0.95, blast: 1, torch: 0.85 };
    for (const l of Ls) {
      const s = STR[l.k] ?? 0.7, fl = l.k === 'fire' ? 0.93 + Math.sin(t * 13 + l.x) * 0.07 : 1, r = l.r * fl;
      const g = lc.createRadialGradient(l.x, l.y, 0, l.x, l.y, r);
      g.addColorStop(0, `rgba(0,0,0,${s})`); g.addColorStop(0.55, `rgba(0,0,0,${s * 0.6})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      lc.fillStyle = g; lc.beginPath();
      if (l.cone) { lc.moveTo(l.x, l.y); lc.arc(l.x, l.y, r, l.a - l.sp, l.a + l.sp); lc.closePath(); }
      else lc.arc(l.x, l.y, r, 0, TAU);
      lc.fill();
      if (l.cone) { const g2 = lc.createRadialGradient(l.x, l.y, 0, l.x, l.y, 40); g2.addColorStop(0, `rgba(0,0,0,${s * 0.8})`); g2.addColorStop(1, 'rgba(0,0,0,0)'); lc.fillStyle = g2; lc.beginPath(); lc.arc(l.x, l.y, 40, 0, TAU); lc.fill(); }
    }
    for (const f of st.fx) if (f.a === A.id && (f.k === 'tracer' || f.k === 'boom' || f.k === 'flame')) { const r = f.k === 'boom' ? 150 : f.k === 'flame' ? 90 : 46; const g = lc.createRadialGradient(f.x, f.y, 0, f.x, f.y, r); g.addColorStop(0, 'rgba(0,0,0,.8)'); g.addColorStop(1, 'rgba(0,0,0,0)'); lc.fillStyle = g; lc.fillRect(f.x - r, f.y - r, r * 2, r * 2); }
    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.lc, 0, 0, this.cv.width, this.cv.height);
    // warm colour on top of the lit areas
    ctx.setTransform(this.dpr * c.z, 0, 0, this.dpr * c.z, this.dpr * (this.W / 2 - c.x * c.z), this.dpr * (this.H / 2 - c.y * c.z));
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const l of Ls) {
      if (l.k === 'torch' || l.k === 'win') continue;
      const r = l.k === 'spot' ? l.r : l.r * 0.8, g = ctx.createRadialGradient(l.x, l.y, 0, l.x, l.y, r);
      g.addColorStop(0, l.col.replace(/[\d.]+\)$/, `${0.35 * dk})`)); g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g; ctx.beginPath();
      if (l.cone) { ctx.moveTo(l.x, l.y); ctx.arc(l.x, l.y, r, l.a - l.sp, l.a + l.sp); ctx.closePath(); } else ctx.arc(l.x, l.y, r, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  effects(st, A, t, vis) {
    const ctx = this.ctx;
    for (const f of st.fx) {
      if (f.a !== A.id || f.k === 'blood' || !vis(f.x, f.y, 200)) continue;
      switch (f.k) {
        case 'tracer': { const a = Math.min(1, f.t / 0.08); ctx.save(); ctx.globalAlpha = a; ctx.strokeStyle = f.c || '#ffe9a0'; ctx.lineWidth = 1.6; ctx.shadowColor = f.c || '#ffd070'; ctx.shadowBlur = 6; ctx.beginPath(); ctx.moveTo(f.x, f.y); ctx.lineTo(f.x1, f.y1); ctx.stroke(); ctx.restore(); glow(ctx, f.x, f.y, 14, 'rgba(255,220,120,.9)', a); break; }
        case 'hit': { const k = 1 - f.t / 0.25; ctx.fillStyle = `rgba(200,20,20,${1 - k})`; for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(f.x + Math.cos(i * 1.3) * k * 12, f.y + Math.sin(i * 1.3) * k * 12, 2.2, 0, TAU); ctx.fill(); } break; }
        case 'boom': { const k = 1 - f.t / 0.6; glow(ctx, f.x, f.y, 40 + k * 70, `rgba(255,${160 - k * 100 | 0},40,${0.9 * (1 - k)})`); ctx.strokeStyle = `rgba(255,230,180,${1 - k})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x, f.y, 10 + k * 70, 0, TAU); ctx.stroke(); smoke(ctx, f.x, f.y, 3, 5, '70,65,60', t); break; }
        case 'gas': { const k = 1 - f.t; glow(ctx, f.x, f.y, 30 + k * 40, `rgba(170,220,60,${0.6 * (1 - k)})`); break; }
        case 'heal': { const k = 1 - f.t / 0.9; ctx.fillStyle = `rgba(127,211,106,${1 - k})`; ctx.font = `700 16px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('+', f.x, f.y - 20 - k * 16); glow(ctx, f.x, f.y, 26, `rgba(127,211,106,${0.4 * (1 - k)})`); break; }
        case 'rage': { const k = 1 - f.t / 0.8; ctx.strokeStyle = `rgba(255,74,58,${1 - k})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(f.x, f.y, 14 + k * 26, 0, TAU); ctx.stroke(); break; }
        case 'ring': { const tot = f.r > 100 ? 0.7 : 0.4, k = 1 - f.t / tot; ctx.strokeStyle = f.c || '#fff'; ctx.globalAlpha = Math.max(0, 1 - k); ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(f.x, f.y, f.r * Math.min(1, k + 0.15), 0, TAU); ctx.stroke(); ctx.globalAlpha = 1; break; }
        case 'swing': { const k = 1 - f.t / 0.18; ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.ang); ctx.strokeStyle = `rgba(255,240,220,${0.8 * (1 - k)})`; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(0, 0, 26, -0.9 + k * 1.8 - 0.4, -0.9 + k * 1.8 + 0.4); ctx.stroke(); ctx.restore(); break; }
        case 'flame': { ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(f.ang); for (let i = 0; i < 9; i++) { const d = 14 + i * (f.r - 14) / 9, w = 4 + i * 2.2; ctx.fillStyle = ['rgba(255,240,150,.8)', 'rgba(255,160,40,.7)', 'rgba(255,80,20,.55)'][i % 3]; ctx.beginPath(); ctx.arc(d, Math.sin(t * 30 + i) * w * 0.4, w, 0, TAU); ctx.fill(); } ctx.restore(); break; }
        case 'throw': { const k = 1 - f.t / 0.7, x = f.x + (f.x1 - f.x) * k, y = f.y + (f.y1 - f.y) * k - Math.sin(k * Math.PI) * 50; ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(f.x + (f.x1 - f.x) * k, f.y + (f.y1 - f.y) * k, 3, 0, TAU); ctx.fill(); ctx.fillStyle = '#3a4228'; ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fill(); break; }
        case 'chip': { const k = 1 - f.t / 0.3; ctx.fillStyle = `rgba(160,120,80,${1 - k})`; for (let i = 0; i < 5; i++) ctx.fillRect(f.x + Math.cos(i * 2.1) * k * 16, f.y + Math.sin(i * 2.1) * k * 16 - k * 6, 3, 2); break; }
        case 'spark': { const k = 1 - f.t / 0.3; ctx.fillStyle = `rgba(255,230,140,${1 - k})`; for (let i = 0; i < 6; i++) ctx.fillRect(f.x + Math.cos(i * 1.7 + f.x) * k * 12, f.y + Math.sin(i * 1.7) * k * 12, 2, 2); glow(ctx, f.x, f.y, 14, `rgba(255,220,120,${0.6 * (1 - k)})`); break; }
        case 'text': { const k = 1 - f.t / 2.2; ctx.save(); ctx.font = `700 13px ${FONT}`; ctx.textAlign = 'center'; ctx.globalAlpha = Math.min(1, f.t * 2); ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillText(f.txt, f.x + 1, f.y - k * 24 + 1); ctx.fillStyle = '#ffd890'; ctx.fillText(f.txt, f.x, f.y - k * 24); ctx.restore(); break; }
      }
    }
  }

  weather(st, t) {
    const ctx = this.ctx, k = st.weather && st.weather.k;
    if (k === 'rain') {
      ctx.save(); ctx.strokeStyle = 'rgba(180,200,220,.35)'; ctx.lineWidth = 1;
      for (const d of this.rain) { const x = ((d.x + t * 0.15 * d.s) % 1) * (this.W + 100) - 50, y = ((d.y + t * 1.4 * d.s) % 1) * (this.H + 40) - 20; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 4, y + 16 * d.s); ctx.stroke(); }
      ctx.fillStyle = 'rgba(40,60,80,.12)'; ctx.fillRect(0, 0, this.W, this.H); ctx.restore();
    } else if (k === 'fog') {
      ctx.save();
      for (let i = 0; i < 6; i++) { const x = ((i * 0.23 + t * 0.006 * (1 + i % 3)) % 1.4 - 0.2) * this.W, y = (0.15 + (i * 0.37) % 0.8) * this.H; glow(ctx, x, y, Math.max(this.W, this.H) * 0.45, 'rgba(190,195,200,.22)'); }
      ctx.fillStyle = 'rgba(170,175,180,.12)'; ctx.fillRect(0, 0, this.W, this.H); ctx.restore();
    }
  }

  wallHints(st, t) {
    const ctx = this.ctx, used = new Set(st.soldiers.filter((s) => s.station && s.station.k === 'wall').map((s) => s.station.i));
    ctx.save();
    for (const k in st.base.walls) { const i = +k; if (st.base.walls[k] <= 0) continue; const x = (i % MAP_W) * T, y = ((i / MAP_W) | 0) * T; ctx.fillStyle = used.has(i) ? 'rgba(126,224,138,.35)' : `rgba(242,166,59,${0.16 + 0.1 * Math.sin(t * 4 + i)})`; ctx.fillRect(x + 2, y + 2, T - 4, T - 4); }
    ctx.restore();
  }

  plates(st, c, t, ui) {
    const ctx = this.ctx;
    ctx.save(); ctx.textBaseline = 'middle';
    for (const b of st.base.buildings) {
      const d = BUILDINGS[b.type];
      if (d.cat === 'trap' || b.type === 'spotlight' || b.type === 'turret') continue;
      const p = this.toScreen(c, (b.x + b.w / 2) * T, b.y * T - 4);
      if (p.x < -100 || p.x > this.W + 100 || p.y < -40 || p.y > this.H + 40) continue;
      const danger = b.alarm > 0, sel = ui.selB === b.id;
      let name = d.n.toUpperCase(), text = null, fill = 0, total = 0;
      if (b.type === 'hq') name = 'COMMAND';
      if (b.ruined) text = 'RUINED';
      else if (b.build) text = (b.lvl ? 'UPGRADING ' : 'BUILDING ') + Math.round((1 - b.build.left / b.build.total) * 100) + '%';
      else if (b.type === 'shelter') text = 'BEDS ' + d.beds[b.lvl - 1];
      else if (b.type === 'barracks') text = 'BUNKS ' + d.bunks[b.lvl - 1];
      else if (b.type === 'storage') text = '+' + 250 * b.lvl;
      else if (d.soldierSlots) { fill = b.soldiers.length; total = soldierSlotsOf(b); }
      else { fill = b.workers.length; total = slotsOf(b); }
      if (b.type === 'generator' && !b.build && !b.ruined) { if (b.broken) text = 'BROKEN'; else if (b.on === false) text = 'OFF'; }
      if (d.use && b.powered === false && !b.ruined && !b.build) text = 'NO POWER';
      const small = c.z < 0.8;
      plate(ctx, p.x, p.y - (small ? 12 : 16), small ? null : name, b.lvl, fill, total, { text, danger: danger || b.ruined, sel, flash: danger && Math.sin(t * 10) > 0, small, slotsKind: d.soldierSlots ? 'sol' : 'wk' });
    }
    ctx.restore();
  }

  raidMarks(st, A, ui, t) {
    const ctx = this.ctx, e = A.exit;
    ctx.save();
    ctx.fillStyle = 'rgba(127,211,106,.12)'; ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(127,211,106,.8)'; ctx.lineWidth = 2.5; ctx.setLineDash([10, 8]); ctx.lineDashOffset = -t * 12; ctx.beginPath(); ctx.arc(e.x, e.y, e.r, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
    for (const l of A.loot) {
      if (l.done) { ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.arc(l.x, l.y, 7, 0, TAU); ctx.fill(); continue; }
      const pulse = 0.6 + 0.4 * Math.sin(t * 3 + l.id), col = l.gear ? '95,168,255' : '242,166,59';
      glow(ctx, l.x, l.y, 26, `rgba(${col},${0.35 * pulse})`);
      ctx.strokeStyle = `rgba(${col},.95)`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(l.x, l.y, 9, 0, TAU); ctx.stroke();
      ctx.fillStyle = `rgb(${col})`; ctx.font = `700 11px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(l.gear ? '★' : '?', l.x, l.y + 0.5);
      if (l.prog > 0) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(l.x, l.y, 13, -Math.PI / 2, -Math.PI / 2 + TAU * l.prog / l.need); ctx.stroke(); }
      if (ui.hoverLoot === l.id) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(l.x, l.y, 16, 0, TAU); ctx.stroke(); }
    }
    ctx.restore();
  }
  raidLabels(st, A, c) {
    const ctx = this.ctx; ctx.save(); ctx.font = `700 12px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const p = this.toScreen(c, A.exit.x, A.exit.y - A.exit.r - 10);
    ctx.fillStyle = 'rgba(14,15,13,.8)'; rr(ctx, p.x - 38, p.y - 10, 76, 20, 6); ctx.fill(); ctx.fillStyle = '#7fd36a'; ctx.fillText('EXTRACT', p.x, p.y + 1);
    ctx.restore();
  }
}

// ---------------------------------------------------------------- building plate (screen space)
export function plate(ctx, cx, y, name, lv, fill, total, o = {}) {
  ctx.save();
  ctx.font = `700 ${o.small ? 10 : 12}px ${FONT}`;
  const tw = name ? ctx.measureText(name).width + 10 : 0;
  ctx.font = `600 ${o.small ? 10 : 11}px ${FONT}`;
  const tx = o.text ? ctx.measureText(o.text).width + 8 : 0;
  const pipW = o.text ? tx : total * (o.small ? 8 : 10) + 4;
  const lvW = lv ? (o.small ? 18 : 22) : 0, h = o.small ? 17 : 21, w = 8 + tw + lvW + (pipW > 4 ? pipW + 4 : 0), x = cx - w / 2;
  ctx.fillStyle = o.danger ? 'rgba(60,8,8,.92)' : 'rgba(14,15,13,.86)'; rr(ctx, x, y - h / 2, w, h, 6); ctx.fill();
  ctx.strokeStyle = o.danger ? '#ff4a3a' : o.sel ? '#f2a63b' : 'rgba(255,230,190,.2)'; ctx.lineWidth = o.danger || o.sel ? 1.6 : 1; ctx.stroke();
  let px = x + 6;
  if (name) { ctx.font = `700 ${o.small ? 10 : 12}px ${FONT}`; ctx.fillStyle = '#efe6d6'; ctx.textAlign = 'left'; ctx.fillText(name, px, y + 1); px += tw; }
  if (lv) { ctx.fillStyle = '#f2a63b'; rr(ctx, px, y - (o.small ? 6 : 7), lvW - 4, o.small ? 12 : 14, 3); ctx.fill(); ctx.fillStyle = '#1a1408'; ctx.font = `700 ${o.small ? 8 : 9}px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText('L' + lv, px + (lvW - 4) / 2, y + 1); px += lvW; }
  if (o.text) { ctx.font = `600 ${o.small ? 10 : 11}px ${FONT}`; ctx.fillStyle = o.danger ? '#ff8a7a' : '#c9bfae'; ctx.textAlign = 'left'; ctx.fillText(o.text, px + 2, y + 1); }
  else {
    const r = o.small ? 3 : 3.6, gap = o.small ? 8 : 10;
    for (let i = 0; i < total; i++) {
      ctx.beginPath(); ctx.arc(px + 4 + i * gap, y, r, 0, TAU);
      if (i < fill) { ctx.fillStyle = o.danger ? (o.flash ? '#ff4a3a' : '#8a2a22') : o.slotsKind === 'sol' ? '#7ee08a' : '#f2a63b'; ctx.fill(); }
      else { ctx.strokeStyle = o.danger ? 'rgba(255,90,70,.7)' : 'rgba(255,230,190,.45)'; ctx.lineWidth = 1.2; ctx.stroke(); }
    }
  }
  ctx.restore();
}

// ---------------------------------------------------------------- raid map pieces
const P_ = parts;
function floorDraw(ctx, f, R) {
  const x = f.x * T, y = f.y * T, w = f.w * T, h = f.h * T;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x + 6, y + 8, w, h);
  const base = { tile: '#9a9688', white: '#c8c6be', concrete: '#77756e', wood: '#7a5a3c', hay: '#a08a50' }[f.k] || '#8a8678';
  ctx.fillStyle = base; ctx.fillRect(x, y, w, h);
  if (f.k === 'tile' || f.k === 'white') { ctx.strokeStyle = 'rgba(0,0,0,.08)'; ctx.lineWidth = 1; for (let i = 16; i < w; i += 16) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i, y + h); ctx.stroke(); } for (let i = 16; i < h; i += 16) { ctx.beginPath(); ctx.moveTo(x, y + i); ctx.lineTo(x + w, y + i); ctx.stroke(); } }
  else if (f.k === 'wood') { ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 1; for (let i = 6; i < h; i += 7) { ctx.beginPath(); ctx.moveTo(x, y + i); ctx.lineTo(x + w, y + i); ctx.stroke(); } }
  else if (f.k === 'hay') { for (let i = 0; i < w * h / 40; i++) { ctx.strokeStyle = R() < 0.5 ? 'rgba(220,190,110,.5)' : 'rgba(120,90,40,.4)'; ctx.beginPath(); const px = x + R() * w, py = y + R() * h; ctx.moveTo(px, py); ctx.lineTo(px + (R() - 0.5) * 10, py + (R() - 0.5) * 10); ctx.stroke(); } }
  for (let i = 0; i < w * h / 500; i++) { ctx.fillStyle = `rgba(${R() < 0.6 ? '60,40,20' : '90,10,10'},${0.08 + R() * 0.15})`; ctx.beginPath(); ctx.ellipse(x + R() * w, y + R() * h, 3 + R() * 10, 2 + R() * 6, R() * 3, 0, TAU); ctx.fill(); } // grime and old blood
  if (f.name) { ctx.font = `700 13px ${FONT}`; ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.textAlign = 'center'; ctx.fillText(f.name.toUpperCase(), x + w / 2, y + h / 2); }
  ctx.restore();
}
function blockDraw(ctx, b, R) {
  const x = b.x * T, y = b.y * T, w = b.w * T, h = b.h * T, cx = x + w / 2, cy = y + h / 2;
  switch (b.k) {
    case 'wall': { const col = b.mat === 'metal' ? '#5d6266' : '#6a5a4c'; ctx.fillStyle = shade(col, -0.35); ctx.fillRect(x, y, w, h); ctx.fillStyle = col; ctx.fillRect(x + 3, y + 3, w - 6, h - 6); ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(x + 3, y + 3, w - 6, 3); break; }
    case 'shelf': { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x + 7, y + 5, w - 8, h - 4); ctx.fillStyle = '#6a6e70'; ctx.fillRect(x + 4, y + 2, w - 8, h - 4); for (let i = 0; i < (w * h) / 60; i++) { ctx.fillStyle = ['#c84a2a', '#e0c050', '#3a7ac8', '#5aa04a', '#d8d0c0', '#8a5a3a'][(R() * 6) | 0]; ctx.fillRect(x + 6 + R() * (w - 16), y + 4 + R() * (h - 12), 4 + R() * 4, 3 + R() * 4); } ctx.strokeStyle = '#4a4e50'; ctx.lineWidth = 1; ctx.strokeRect(x + 4.5, y + 2.5, w - 9, h - 5); break; }
    case 'counter': P_.bench(ctx, x + 2, y + 6, w - 4, h - 12, '#8a7a62'); break;
    case 'desk': P_.bench(ctx, x + 3, y + 5, w - 6, h - 10, '#6a4a2e'); ctx.fillStyle = '#e8e4d8'; ctx.fillRect(cx - 4, cy - 3, 8, 6); break;
    case 'car': car(ctx, cx, cy, b.a || 0, b.col || '#5a5f70', b.x * 7 + b.y, { wreck: 1, L: Math.max(w, h) * 0.95, W: Math.min(w, h) * 0.9 }); break;
    case 'truck': car(ctx, cx, cy, h > w ? Math.PI / 2 : 0, b.col || '#6a5a3a', b.x * 5 + b.y, { truck: 1, wreck: 1, L: Math.max(w, h) * 0.95, W: Math.min(w, h) * 0.8 }); break;
    case 'ambulance': car(ctx, cx, cy, 0, '#e8e4dc', b.x + 3, { ambulance: 1, wreck: 1, L: w * 0.95, W: h * 0.75 }); break;
    case 'pump': ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x + 10, y + 9, 16, 18); ctx.fillStyle = '#d8d0c0'; ctx.fillRect(x + 8, y + 6, 16, 18); ctx.fillStyle = '#b8302a'; ctx.fillRect(x + 8, y + 6, 16, 5); ctx.fillStyle = '#222'; ctx.fillRect(x + 11, y + 14, 10, 5); break;
    case 'bed': ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x + 5, y + 7, w - 6, h - 8); ctx.fillStyle = '#b8b8b0'; ctx.fillRect(x + 2, y + 4, w - 4, h - 8); ctx.fillStyle = '#e8e8e0'; ctx.fillRect(x + 4, y + 6, w - 8, h - 12); ctx.fillStyle = '#fff'; ctx.fillRect(x + 4, y + 6, 10, h - 12); ctx.fillStyle = 'rgba(120,10,10,.4)'; ctx.beginPath(); ctx.arc(x + w * 0.6, cy, 5, 0, TAU); ctx.fill(); break;
    case 'tank': { ctx.fillStyle = 'rgba(0,0,0,.35)'; rr(ctx, x + 6, y + 8, w - 4, h - 4, h / 2.4); ctx.fill(); const g = ctx.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, '#c8c4b8'); g.addColorStop(0.4, '#e8e4d8'); g.addColorStop(1, '#7a786e'); ctx.fillStyle = g; rr(ctx, x + 2, y + 3, w - 4, h - 6, h / 2.4); ctx.fill(); ctx.fillStyle = '#b8302a'; ctx.fillRect(x + w * 0.3, y + 3, 5, h - 6); break; }
    case 'crate': for (let i = 0; i < b.w * b.h; i++) crate(ctx, x + (i % b.w) * T + 6, y + ((i / b.w) | 0) * T + 6, 20, i % 2 ? '#8a6a40' : '#4a5a32'); break;
    case 'sofa': ctx.fillStyle = 'rgba(0,0,0,.3)'; rr(ctx, x + 5, y + 7, w - 6, h - 8, 6); ctx.fill(); ctx.fillStyle = '#6a4a5a'; rr(ctx, x + 2, y + 4, w - 4, h - 8, 6); ctx.fill(); ctx.fillStyle = '#7a5a6a'; rr(ctx, x + 6, y + 10, w - 12, h - 16, 4); ctx.fill(); break;
    case 'cell': ctx.fillStyle = '#3a3c3e'; ctx.fillRect(x, y, w, h); ctx.strokeStyle = '#8a8e90'; ctx.lineWidth = 2; for (let i = 4; i < w; i += 6) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i, y + h); ctx.stroke(); } ctx.strokeRect(x + 1, y + 1, w - 2, h - 2); break;
    case 'barrier': ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x + 4, y + 12, w, 12); ctx.fillStyle = '#a8a69e'; ctx.fillRect(x, y + 9, w, 13); ctx.fillStyle = '#d83a2a'; for (let i = 0; i < w; i += 16) ctx.fillRect(x + i, y + 9, 8, 13); break;
    case 'sandbag': for (let r = 0; r < b.h; r++) sandbags(ctx, x + 1, y + r * T + 10, Math.max(1, Math.round(w / 15)), 0); break;
    case 'container': P_.container(ctx, x + 2, y + 2, w - 4, h - 4, b.col || ['#8a3a2a', '#2f5a7a', '#4a6a3a', '#9a6a2a'][(b.x + b.y) % 4]); break;
    case 'tent': P_.tent(ctx, x + 4, y + 4, w - 8, h - 8, b.col || '#55603c', { cross: b.cross }); break;
    case 'tower': drawArt(ctx, 'tower', 2, x, y); break;
    case 'silo': P_.tank(ctx, cx, cy, Math.min(w, h) / 2 - 2, '#9a9890', { ribs: true, ladder: true }); break;
    case 'tractor': ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x + 8, y + 10, w - 8, h - 10); ctx.fillStyle = '#4a7a3a'; rr(ctx, x + 10, y + 8, w - 24, h - 16, 4); ctx.fill(); ctx.fillStyle = '#1c1c1c'; ctx.fillRect(x + 6, y + 2, 16, 8); ctx.fillRect(x + 6, y + h - 10, 16, 8); ctx.fillRect(x + w - 16, y + 6, 10, 6); ctx.fillRect(x + w - 16, y + h - 12, 10, 6); ctx.fillStyle = '#222'; ctx.fillRect(x + 14, cy - 5, 10, 10); break;
    case 'lumber': P_.lumber(ctx, x + 3, y + 5, Math.max(3, Math.round(h / 4)), w - 6); break;
    case 'hay': for (let i = 0; i < b.w * b.h; i++) { const hx = x + (i % b.w) * T + 16, hy = y + ((i / b.w) | 0) * T + 16; ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(hx + 3, hy + 4, 13, 0, TAU); ctx.fill(); ctx.fillStyle = '#c8a850'; ctx.beginPath(); ctx.arc(hx, hy, 13, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(120,90,30,.6)'; ctx.lineWidth = 1; for (let k = 4; k < 13; k += 3) { ctx.beginPath(); ctx.arc(hx, hy, k, 0, TAU); ctx.stroke(); } } break;
    default: ctx.fillStyle = '#5a5a52'; ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
  }
}
function decorDraw(ctx, d, R, pass) {
  const x = d.x * T, y = d.y * T;
  if (pass === 'under') {
    switch (d.k) {
      case 'road': { const w = d.w * T, h = d.h * T; ctx.fillStyle = '#2f302e'; ctx.fillRect(x, y, w, h); ctx.setLineDash([26, 22]); ctx.strokeStyle = 'rgba(205,180,90,.4)'; ctx.lineWidth = 3; ctx.beginPath(); if (w >= h) { ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); } else { ctx.moveTo(x + w / 2, y); ctx.lineTo(x + w / 2, y + h); } ctx.stroke(); ctx.setLineDash([]); break; }
      case 'lines': { ctx.strokeStyle = 'rgba(230,230,220,.35)'; ctx.lineWidth = 2; for (let i = 0; i <= d.w; i += 3) { ctx.beginPath(); ctx.moveTo(x + i * T, y); ctx.lineTo(x + i * T, y + d.h * T); ctx.stroke(); } break; }
      case 'field': { ctx.fillStyle = '#5a4630'; ctx.fillRect(x, y, d.w * T, d.h * T); P_.plants(ctx, x + 4, y + 6, d.w * T - 8, Math.floor(d.h * T / 10), R, { gap: 10, size: 2.6 }); break; }
      case 'pond': { ctx.fillStyle = '#3a5a6a'; ctx.beginPath(); ctx.ellipse(x + 48, y + 30, 64, 38, 0, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.ellipse(x + 30, y + 18, 20, 6, 0, 0, TAU); ctx.fill(); break; }
      case 'helipad': { ctx.fillStyle = '#4a4c48'; ctx.beginPath(); ctx.arc(x + 48, y + 48, 48, 0, TAU); ctx.fill(); ctx.strokeStyle = '#e8e0c8'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x + 48, y + 48, 40, 0, TAU); ctx.stroke(); ctx.fillStyle = '#e8e0c8'; ctx.font = `700 40px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('H', x + 48, y + 50); break; }
      case 'canopy': { ctx.fillStyle = 'rgba(220,220,210,.12)'; ctx.fillRect(x, y, d.w * T, d.h * T); break; }
    }
  } else {
    switch (d.k) {
      case 'canopy': { ctx.save(); ctx.strokeStyle = 'rgba(230,230,220,.4)'; ctx.lineWidth = 3; ctx.strokeRect(x, y, d.w * T, d.h * T); ctx.fillStyle = '#c8302a'; ctx.fillRect(x, y, d.w * T, 5); for (const [px, py] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { ctx.fillStyle = '#8a8a84'; ctx.fillRect(x + px * (d.w * T - 10), y + py * (d.h * T - 10), 10, 10); } ctx.restore(); break; }
      case 'fence': { for (let i = 0; i < d.w; i++) { ctx.fillStyle = '#4a3a2a'; ctx.fillRect(x + i * T + 14, y + 12, 4, 8); } ctx.strokeStyle = '#6a5236'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y + 14); ctx.lineTo(x + d.w * T, y + 14); ctx.moveTo(x, y + 19); ctx.lineTo(x + d.w * T, y + 19); ctx.stroke(); break; }
      case 'sign': { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x + 6, y + 8, 40, 14); ctx.fillStyle = '#d8c040'; ctx.fillRect(x, y + 2, 40, 14); ctx.fillStyle = '#2a2a2a'; ctx.font = `700 10px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('FUEL', x + 20, y + 10); break; }
      case 'tree': tree(ctx, x + 16, y + 16, 20, d.x * 31 + d.y, { dead: (d.x + d.y) % 4 === 0 }); break;
      case 'carts': for (let i = 0; i < 4; i++) { ctx.strokeStyle = '#9a9e a0'.replace(' ', ''); ctx.strokeStyle = '#9a9ea0'; ctx.lineWidth = 1.2; ctx.strokeRect(x + i * 12, y + (i % 2) * 6, 10, 14); } break;
      case 'chute': { ctx.strokeStyle = '#6a5236'; ctx.lineWidth = 3; for (let i = 0; i < 2; i++) { ctx.beginPath(); ctx.moveTo(x, y + i * 26); ctx.lineTo(x + 5 * T, y + i * 26); ctx.stroke(); } for (let i = 0; i <= 5; i++) { ctx.fillStyle = '#4a3a2a'; ctx.fillRect(x + i * T - 2, y - 2, 5, 30); } break; }
    }
  }
}
void ITEMS; void glow; void P_;
