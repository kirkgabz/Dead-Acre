// The city map: terrain, roads, ruined blocks, fog of war, infestation and expedition routes.
// Location pins are DOM elements placed by the UI using toScreen().
import { WORLD_W, WORLD_H, BASE_WX, BASE_WY, LOC_TYPES } from '../sim/data.js';
import { FOG_CELL, FOG_W, FOG_H } from '../sim/world.js';
import { TAU, rng, canvas, ground, glow, rr, shade } from './gfx.js';

export class WorldView {
  constructor(cv) { this.cv = cv; this.ctx = cv.getContext('2d'); this.cam = null; this.bgKey = null; this.bg = null; this.fogC = canvas(FOG_W, FOG_H); this.W = 1; this.H = 1; this.dpr = 1; }
  resize(w, h) { this.dpr = Math.min(2, window.devicePixelRatio || 1); this.W = w; this.H = h; this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr); this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px'; }
  camera() { if (!this.cam) this.cam = { x: BASE_WX, y: BASE_WY, z: Math.max(0.4, Math.min(1, Math.min(this.W / 1700, this.H / 1150))) }; return this.cam; }
  clamp() { const c = this.camera(); c.z = Math.max(0.3, Math.min(2, c.z)); const hw = this.W / 2 / c.z, hh = this.H / 2 / c.z; c.x = WORLD_W < hw * 2 ? WORLD_W / 2 : Math.max(hw - 100, Math.min(WORLD_W - hw + 100, c.x)); c.y = WORLD_H < hh * 2 ? WORLD_H / 2 : Math.max(hh - 100, Math.min(WORLD_H - hh + 100, c.y)); }
  toWorld(sx, sy) { const c = this.camera(); return { x: (sx - this.W / 2) / c.z + c.x, y: (sy - this.H / 2) / c.z + c.y }; }
  toScreen(wx, wy) { const c = this.camera(); return { x: (wx - c.x) * c.z + this.W / 2, y: (wy - c.y) * c.z + this.H / 2 }; }
  zoomAt(sx, sy, f) { const a = this.toWorld(sx, sy); this.camera().z *= f; this.clamp(); const b = this.toWorld(sx, sy); this.cam.x += a.x - b.x; this.cam.y += a.y - b.y; this.clamp(); }
  pick(st, sx, sy) { let best = null, bd = 34 * 34; for (const l of st.world.locs) { if (!l.seen) continue; const p = this.toScreen(l.x, l.y), d = (p.x - sx) ** 2 + (p.y - sy) ** 2; if (d < bd) { bd = d; best = l; } } return best; }

  background(st) {
    if (this.bgKey === st.seed) return this.bg;
    const W = WORLD_W, H = WORLD_H, c = canvas(W, H), ctx = c.getContext('2d'), R = rng(st.seed * 3 + 1);
    ground(ctx, W, H, st.seed % 991 + 11, { base: '#2c3024', blobs: ['#343a2a', '#272b20', '#3a3a2a', '#30342a', '#25291f'], grass: false }, 0.5);
    // river
    ctx.save(); ctx.strokeStyle = '#1f3240'; ctx.lineWidth = 46; ctx.lineCap = 'round'; ctx.beginPath();
    const ry = 200 + R() * 300; ctx.moveTo(-50, ry); for (let x = 0; x <= W + 100; x += 120) ctx.lineTo(x, ry + Math.sin(x / 260 + R()) * 90 + x * 0.32); ctx.stroke();
    ctx.strokeStyle = 'rgba(120,160,190,.14)'; ctx.lineWidth = 10; ctx.stroke(); ctx.restore();
    // city blocks around each location, denser near the centre
    for (const l of st.world.locs) {
      const n = l.type === 'residential' ? 30 : l.type === 'farm' ? 5 : 14;
      for (let i = 0; i < n; i++) {
        const a = R() * TAU, d = 20 + R() * (l.type === 'farm' ? 80 : 110), x = l.x + Math.cos(a) * d, y = l.y + Math.sin(a) * d * 0.8;
        const w = 10 + R() * (l.type === 'residential' ? 16 : 34), h = 8 + R() * (l.type === 'residential' ? 14 : 26);
        ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x + 3, y + 3, w, h);
        ctx.fillStyle = ['#4a4844', '#55524c', '#3f3e3a', '#5e4a3c', '#4a5048'][(R() * 5) | 0]; ctx.fillRect(x, y, w, h);
        if (R() < 0.3) { ctx.fillStyle = 'rgba(20,14,10,.6)'; ctx.fillRect(x + R() * w * 0.5, y + R() * h * 0.5, w * 0.4, h * 0.4); } // burnt
      }
      if (l.type === 'farm') { ctx.save(); ctx.translate(l.x - 60, l.y + 20); ctx.rotate(R() - 0.5); for (let k = 0; k < 9; k++) { ctx.fillStyle = k % 2 ? '#3d4a2a' : '#4a4430'; ctx.fillRect(0, k * 9, 120, 8); } ctx.restore(); }
    }
    // suburbs: scattered houses everywhere else
    for (let i = 0; i < 900; i++) { const x = R() * W, y = R() * H; if (Math.hypot(x - BASE_WX, y - BASE_WY) < 120) continue; ctx.fillStyle = `rgba(${70 + R() * 30 | 0},${68 + R() * 25 | 0},${60 + R() * 20 | 0},.75)`; ctx.fillRect(x, y, 6 + R() * 8, 5 + R() * 7); }
    for (let i = 0; i < 160; i++) { const x = R() * W, y = R() * H; ctx.fillStyle = 'rgba(40,60,30,.6)'; ctx.beginPath(); ctx.arc(x, y, 6 + R() * 14, 0, TAU); ctx.fill(); }
    // roads
    const roadLine = (pts, w, col) => { ctx.strokeStyle = 'rgba(10,10,10,.6)'; ctx.lineWidth = w + 4; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.beginPath(); ctx.moveTo(...pts[0]); for (const p of pts.slice(1)) ctx.lineTo(...p); ctx.stroke(); ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke(); };
    roadLine([[-20, BASE_WY + 4], [W + 20, BASE_WY - 30]], 12, '#4a4a46'); roadLine([[BASE_WX - 40, -20], [BASE_WX + 30, H + 20]], 12, '#4a4a46');
    for (const [x0, y0, x1, y1] of st.world.roads) { const mx = (x0 + x1) / 2 + (R() - 0.5) * 60, my = (y0 + y1) / 2 + (R() - 0.5) * 60; roadLine([[x0, y0], [mx, my], [x1, y1]], 6, '#45443f'); }
    ctx.setLineDash([14, 12]); ctx.strokeStyle = 'rgba(205,180,90,.25)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-20, BASE_WY + 4); ctx.lineTo(W + 20, BASE_WY - 30); ctx.stroke(); ctx.setLineDash([]);
    // grid paper overlay for the "map" feel
    ctx.strokeStyle = 'rgba(255,230,190,.035)'; ctx.lineWidth = 1; for (let x = 0; x < W; x += 100) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); } for (let y = 0; y < H; y += 100) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    this.bgKey = st.seed; this.bg = c;
    return c;
  }

  draw(st, ui, t) {
    const ctx = this.ctx, c = this.camera(); this.clamp();
    const d = this.dpr;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#141611'; ctx.fillRect(0, 0, this.cv.width, this.cv.height);
    ctx.setTransform(d * c.z, 0, 0, d * c.z, d * (this.W / 2 - c.x * c.z), d * (this.H / 2 - c.y * c.z));
    ctx.drawImage(this.background(st), 0, 0);
    // safe radius from outposts
    for (const l of st.world.locs) {
      if (!l.seen) continue;
      if (l.infest > 0 && !l.cleared) glow(ctx, l.x, l.y, 40 + l.infest * 1.6, `rgba(200,30,20,${Math.min(0.45, 0.12 + l.infest / 250)})`);
      if (l.outpost) { ctx.save(); ctx.strokeStyle = 'rgba(127,211,106,.5)'; ctx.setLineDash([6, 6]); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(l.x, l.y, 90, 0, TAU); ctx.stroke(); ctx.restore(); }
    }
    // home
    ctx.save(); glow(ctx, BASE_WX, BASE_WY, 90, 'rgba(242,166,59,.25)'); ctx.fillStyle = '#6a5a43'; ctx.fillRect(BASE_WX - 22, BASE_WY - 16, 44, 32); ctx.strokeStyle = '#a07a4a'; ctx.lineWidth = 3; ctx.strokeRect(BASE_WX - 22, BASE_WY - 16, 44, 32); ctx.restore();
    // expeditions
    for (const e of st.expeditions) {
      const l = st.world.locs.find((x) => x.id === e.loc); if (!l) continue;
      const sel = ui.selExp === e.id;
      ctx.save(); ctx.strokeStyle = e.mode === 'raid' ? 'rgba(255,106,84,.8)' : 'rgba(126,224,138,.75)'; ctx.lineWidth = sel ? 3.5 : 2.5; ctx.setLineDash([8, 7]); ctx.lineDashOffset = -t * 18 * (e.phase === 'back' ? -1 : 1); ctx.beginPath(); ctx.moveTo(BASE_WX, BASE_WY); ctx.lineTo(l.x, l.y); ctx.stroke(); ctx.restore();
      const k = e.phase === 'out' ? 1 - e.left / e.travel : e.phase === 'back' ? e.left / e.travel : 1;
      const x = BASE_WX + (l.x - BASE_WX) * Math.max(0, Math.min(1, k)), y = BASE_WY + (l.y - BASE_WY) * Math.max(0, Math.min(1, k));
      glow(ctx, x, y, 26, e.mode === 'raid' ? 'rgba(255,90,60,.6)' : 'rgba(126,224,138,.6)');
      ctx.fillStyle = '#10110d'; ctx.beginPath(); ctx.arc(x, y, 9, 0, TAU); ctx.fill(); ctx.strokeStyle = e.mode === 'raid' ? '#ff6a54' : '#7ee08a'; ctx.lineWidth = 2.5; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.font = '700 9px Bahnschrift, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(e.members.length, x, y + 0.5);
    }
    // selected location ring
    const sl = ui.selLoc != null && st.world.locs.find((l) => l.id === ui.selLoc);
    if (sl) { ctx.save(); ctx.strokeStyle = '#f2a63b'; ctx.lineWidth = 2.5; ctx.shadowColor = '#f2a63b'; ctx.shadowBlur = 14; ctx.beginPath(); ctx.arc(sl.x, sl.y, 34 + Math.sin(t * 3) * 2, 0, TAU); ctx.stroke(); ctx.restore(); }
    // fog of war: 1 cell per 50 px, smoothed when scaled up
    const fc = this.fogC, fx = fc.getContext('2d'), img = fx.createImageData(FOG_W, FOG_H);
    for (let i = 0; i < FOG_W * FOG_H; i++) { img.data[i * 4] = 14; img.data[i * 4 + 1] = 15; img.data[i * 4 + 2] = 11; img.data[i * 4 + 3] = st.world.fog[i] ? 0 : 235; }
    fx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true; ctx.drawImage(fc, 0, 0, FOG_W * FOG_CELL, FOG_H * FOG_CELL);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const vg = ctx.createRadialGradient(this.cv.width / 2, this.cv.height / 2, Math.min(this.cv.width, this.cv.height) * 0.35, this.cv.width / 2, this.cv.height / 2, Math.max(this.cv.width, this.cv.height) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.6)'); ctx.fillStyle = vg; ctx.fillRect(0, 0, this.cv.width, this.cv.height);
    void LOC_TYPES; void rr; void shade;
  }
}
