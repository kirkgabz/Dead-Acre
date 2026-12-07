// Drawing library: every graphic in Dead Acre is drawn in code.
import { rngLocal as rng } from '../sim/rng.js';
export { rng };
export const TAU = Math.PI * 2;

export function shade(hex, amt) {
  let n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const f = (v) => Math.max(0, Math.min(255, Math.round(amt < 0 ? v * (1 + amt) : v + (255 - v) * amt)));
  return '#' + ((1 << 24) | (f(r) << 16) | (f(g) << 8) | f(b)).toString(16).slice(1);
}
export function rr(ctx, x, y, w, h, r) { ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h); }
export function glow(ctx, x, y, r, col, a = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.restore();
}
export function canvas(w, h) {
  const c = typeof OffscreenCanvas !== 'undefined' && !globalThis.__noOffscreen ? new OffscreenCanvas(Math.max(1, Math.ceil(w)), Math.max(1, Math.ceil(h))) : Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.ceil(w)), height: Math.max(1, Math.ceil(h)) });
  return c;
}

// ---------------------------------------------------------------- terrain
export const GRASS = { base: '#464c33', blobs: ['#525a3b', '#3e452f', '#5a573c', '#4a4a33', '#394030', '#5f5b41'] };
export function ground(ctx, W, H, seed, pal = GRASS, density = 1) {
  const R = rng(seed);
  ctx.fillStyle = pal.base; ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < W * H / 800 * density; i++) { const x = R() * W, y = R() * H, r = 6 + R() * 40; ctx.fillStyle = pal.blobs[i % pal.blobs.length]; ctx.globalAlpha = 0.22 + R() * 0.35; ctx.beginPath(); ctx.ellipse(x, y, r, r * (0.5 + R() * 0.5), R() * 3, 0, TAU); ctx.fill(); }
  ctx.globalAlpha = 1;
  if (pal.grass !== false) for (let i = 0; i < W * H / 950 * density; i++) { const x = R() * W, y = R() * H; ctx.strokeStyle = R() < 0.5 ? 'rgba(128,140,84,.42)' : 'rgba(66,76,42,.5)'; ctx.lineWidth = 1.2; ctx.beginPath(); for (let k = 0; k < 3; k++) { ctx.moveTo(x + k * 2, y); ctx.lineTo(x + k * 2 + (R() - 0.5) * 4, y - 3 - R() * 5); } ctx.stroke(); }
  for (let i = 0; i < W * H / 2300 * density; i++) { ctx.fillStyle = `rgba(${150 + R() * 60 | 0},${140 + R() * 50 | 0},${120 + R() * 40 | 0},${0.2 + R() * 0.3})`; ctx.beginPath(); ctx.arc(R() * W, R() * H, 0.8 + R() * 1.8, 0, TAU); ctx.fill(); }
}
export function dirt(ctx, x, y, w, h, seed, tracks = true) {
  const R = rng(seed); ctx.save(); rr(ctx, x, y, w, h, 6); ctx.clip(); ctx.fillStyle = '#6a5a43'; ctx.fillRect(x, y, w, h);
  const c = ['#75644a', '#5f513c', '#7d6b50', '#665640', '#584a37'];
  for (let i = 0; i < w * h / 500; i++) { ctx.fillStyle = c[i % 5]; ctx.globalAlpha = 0.3 + R() * 0.4; ctx.beginPath(); ctx.ellipse(x + R() * w, y + R() * h, 5 + R() * 26, 4 + R() * 12, R() * 3, 0, TAU); ctx.fill(); }
  ctx.globalAlpha = 1;
  for (let i = 0; i < w * h / 120; i++) { ctx.fillStyle = `rgba(${170 + R() * 50 | 0},${155 + R() * 40 | 0},${130 + R() * 30 | 0},${0.18 + R() * 0.3})`; ctx.fillRect(x + R() * w, y + R() * h, 1.5, 1.5); }
  if (tracks) { ctx.strokeStyle = 'rgba(40,30,20,.22)'; ctx.lineWidth = 5; for (let k = 0; k < 2; k++) { ctx.beginPath(); ctx.moveTo(x + w, y + h * 0.47 + k * 22); ctx.bezierCurveTo(x + w * 0.7, y + h * 0.45 + k * 22, x + w * 0.6, y + h * 0.5 + k * 22, x + w * 0.45, y + h * 0.5 + k * 22); ctx.stroke(); } }
  ctx.restore();
}
export function road(ctx, pts, w, seed, o = {}) {
  const R = rng(seed); ctx.save(); ctx.lineCap = o.cap || 'butt'; ctx.lineJoin = 'round';
  const p = () => { ctx.beginPath(); ctx.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) ctx.lineTo(...pts[i]); };
  p(); ctx.strokeStyle = '#2a2a28'; ctx.lineWidth = w + 8; ctx.stroke(); p(); ctx.strokeStyle = o.col || '#3a3a38'; ctx.lineWidth = w; ctx.stroke();
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b] = [pts[i], pts[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L;
    for (let d = 0; d < L; d += 14) { const px = a[0] + dx * d + -dy * (R() - 0.5) * w * 0.9, py = a[1] + dy * d + dx * (R() - 0.5) * w * 0.9; ctx.fillStyle = R() < 0.5 ? 'rgba(255,255,255,.04)' : 'rgba(0,0,0,.12)'; ctx.beginPath(); ctx.ellipse(px, py, 4 + R() * 10, 2 + R() * 5, R() * 3, 0, TAU); ctx.fill(); }
    for (let k = 0; k < L / 90; k++) { let px = a[0] + dx * R() * L + -dy * (R() - 0.5) * w * 0.7, py = a[1] + dy * R() * L + dx * (R() - 0.5) * w * 0.7; ctx.strokeStyle = 'rgba(15,15,14,.6)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(px, py); for (let j = 0; j < 5; j++) { px += (R() - 0.5) * 16; py += (R() - 0.5) * 16; ctx.lineTo(px, py); } ctx.stroke(); }
  }
  if (!o.noLine) { p(); ctx.setLineDash([26, 22]); ctx.strokeStyle = 'rgba(205,180,90,.32)'; ctx.lineWidth = 3; ctx.stroke(); ctx.setLineDash([]); }
  ctx.restore();
}
export function asphalt(ctx, x, y, w, h, seed) {
  const R = rng(seed); ctx.fillStyle = '#3b3c3a'; ctx.fillRect(x, y, w, h);
  for (let i = 0; i < w * h / 300; i++) { ctx.fillStyle = R() < 0.5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.1)'; ctx.beginPath(); ctx.ellipse(x + R() * w, y + R() * h, 3 + R() * 12, 2 + R() * 6, R() * 3, 0, TAU); ctx.fill(); }
  for (let k = 0; k < w * h / 9000; k++) { let px = x + R() * w, py = y + R() * h; ctx.strokeStyle = 'rgba(15,15,14,.55)'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(px, py); for (let j = 0; j < 5; j++) { px += (R() - 0.5) * 18; py += (R() - 0.5) * 18; ctx.lineTo(px, py); } ctx.stroke(); }
}

// ---------------------------------------------------------------- props
export function tree(ctx, x, y, r, seed, o = {}) {
  const R = rng(seed); ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,.34)'; ctx.beginPath(); ctx.ellipse(x + r * 0.4, y + r * 0.4, r * 1.05, r * 0.95, 0, 0, TAU); ctx.fill();
  if (o.dead) {
    ctx.strokeStyle = '#4a3a2a'; ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) { const a = R() * TAU; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); const mx = x + Math.cos(a) * r * 0.6, my = y + Math.sin(a) * r * 0.6; ctx.lineTo(mx, my); ctx.lineWidth = 1.5; ctx.lineTo(mx + Math.cos(a + 0.5) * r * 0.4, my + Math.sin(a + 0.5) * r * 0.4); ctx.moveTo(mx, my); ctx.lineTo(mx + Math.cos(a - 0.5) * r * 0.35, my + Math.sin(a - 0.5) * r * 0.35); ctx.stroke(); }
    ctx.beginPath(); ctx.arc(x, y, 4, 0, TAU); ctx.fillStyle = '#3a2c20'; ctx.fill(); ctx.restore(); return;
  }
  const n = 6 + R() * 4 | 0;
  for (let i = 0; i < n; i++) { const a = R() * TAU, d = R() * r * 0.45, q = r * (0.42 + R() * 0.36), cx = x + Math.cos(a) * d, cy = y + Math.sin(a) * d; const g = ctx.createRadialGradient(cx - q * 0.35, cy - q * 0.4, q * 0.1, cx, cy, q); g.addColorStop(0, o.c0 || '#76844a'); g.addColorStop(1, o.c1 || '#2c3820'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, q, 0, TAU); ctx.fill(); }
  for (let i = 0; i < 14; i++) { ctx.fillStyle = 'rgba(170,190,110,.18)'; ctx.beginPath(); ctx.arc(x - r * 0.3 + (R() - 0.5) * r, y - r * 0.3 + (R() - 0.5) * r, 1.5 + R() * 2.5, 0, TAU); ctx.fill(); }
  ctx.restore();
}
export function car(ctx, x, y, a, col, seed, o = {}) {
  const R = rng(seed), L = o.L || 64, W = o.W || 30; ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  ctx.fillStyle = 'rgba(0,0,0,.42)'; rr(ctx, -L / 2 + 5, -W / 2 + 6, L, W, 8); ctx.fill();
  const g = ctx.createLinearGradient(0, -W / 2, 0, W / 2); g.addColorStop(0, shade(col, 0.25)); g.addColorStop(0.5, col); g.addColorStop(1, shade(col, -0.4));
  ctx.fillStyle = g; rr(ctx, -L / 2, -W / 2, L, W, o.truck ? 4 : 8); ctx.fill();
  if (o.truck) { ctx.fillStyle = shade(col, -0.3); rr(ctx, -L / 2 + 3, -W / 2 + 3, L * 0.55, W - 6, 3); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1; for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(-L / 2 + 3 + i * L * 0.11, -W / 2 + 3); ctx.lineTo(-L / 2 + 3 + i * L * 0.11, W / 2 - 3); ctx.stroke(); } (o.cargo || []).forEach((c, i) => { ctx.fillStyle = c; ctx.fillRect(-L / 2 + 7 + i * 10, -W / 2 + 6 + (i % 2) * 8, 9, 9); }); }
  const roofX = o.truck ? L * 0.1 : -L * 0.22;
  ctx.fillStyle = '#161c20'; rr(ctx, roofX + L * 0.3, -W * 0.38, L * 0.13, W * 0.76, 3); ctx.fill();
  ctx.fillStyle = '#141a1d'; rr(ctx, roofX - L * 0.06, -W * 0.36, L * 0.07, W * 0.72, 3); ctx.fill();
  ctx.fillStyle = shade(col, 0.12); rr(ctx, roofX, -W * 0.4, L * 0.3, W * 0.8, 4); ctx.fill();
  if (o.police) { ctx.fillStyle = '#e8e8e8'; ctx.fillRect(roofX, -W * 0.4, L * 0.3, W * 0.8); ctx.fillStyle = '#d83a2a'; ctx.fillRect(roofX + L * 0.1, -W * 0.38, 4, W * 0.36); ctx.fillStyle = '#3a6ad8'; ctx.fillRect(roofX + L * 0.1, 0, 4, W * 0.36); }
  if (o.ambulance) { ctx.fillStyle = '#f0ede6'; rr(ctx, -L / 2, -W / 2, L * 0.7, W, 3); ctx.fill(); ctx.fillStyle = '#c8302a'; ctx.fillRect(-L * 0.2 - 3, -9, 6, 18); ctx.fillRect(-L * 0.2 - 9, -3, 18, 6); }
  ctx.fillStyle = 'rgba(255,255,255,.14)'; ctx.fillRect(roofX + L * 0.32, -W * 0.3, 2, W * 0.3);
  for (let i = 0; i < 5; i++) { ctx.fillStyle = 'rgba(110,50,20,.45)'; ctx.beginPath(); ctx.arc((R() - 0.5) * L * 0.8, (R() - 0.5) * W * 0.7, 1.5 + R() * 3, 0, TAU); ctx.fill(); }
  if (o.wreck) { ctx.fillStyle = 'rgba(220,230,235,.5)'; for (let i = 0; i < 10; i++) ctx.fillRect(L * 0.1 + (R() - 0.5) * 20, (R() - 0.5) * W, 1.5, 1.5); }
  if (o.lights) { ctx.fillStyle = '#fff6d0'; ctx.fillRect(L / 2 - 3, -W / 2 + 3, 3, 5); ctx.fillRect(L / 2 - 3, W / 2 - 8, 3, 5); }
  ctx.restore();
}
export function barrel(ctx, x, y, col = '#7a3a2a', fire, t = 0) {
  ctx.save(); ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.arc(x + 3, y + 4, 9, 0, TAU); ctx.fill();
  const g = ctx.createRadialGradient(x - 3, y - 3, 1, x, y, 9); g.addColorStop(0, shade(col, 0.3)); g.addColorStop(1, shade(col, -0.3)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, 8.5, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(x, y, 6, 0, TAU); ctx.stroke();
  if (fire) { glow(ctx, x, y, 26, 'rgba(255,150,40,.7)'); for (let i = 0; i < 6; i++) { ctx.fillStyle = ['#ffdf7a', '#ff9a2a', '#ff5a1a'][i % 3]; ctx.beginPath(); ctx.arc(x + (i - 3) * 2 + Math.sin(t * 9 + i) * 1.5, y - 2 + (i % 2) * 3 - Math.abs(Math.sin(t * 7 + i)) * 2, 3.5 - i * 0.3, 0, TAU); ctx.fill(); } }
  ctx.restore();
}
export function crate(ctx, x, y, s = 16, col = '#8a6a40') { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x + 3, y + 4, s, s); ctx.fillStyle = col; ctx.fillRect(x, y, s, s); ctx.strokeStyle = shade(col, -0.4); ctx.lineWidth = 1.2; ctx.strokeRect(x + 1, y + 1, s - 2, s - 2); ctx.beginPath(); ctx.moveTo(x + 1, y + 1); ctx.lineTo(x + s - 1, y + s - 1); ctx.stroke(); }
export function sandbags(ctx, x, y, n, a = 0) { ctx.save(); ctx.translate(x, y); ctx.rotate(a); for (let i = 0; i < n; i++) { ctx.fillStyle = 'rgba(0,0,0,.3)'; rr(ctx, i * 15 + 2, 3, 15, 9, 4); ctx.fill(); ctx.fillStyle = i % 2 ? '#9a8c64' : '#8c7f5a'; rr(ctx, i * 15, 0, 15, 9, 4); ctx.fill(); ctx.strokeStyle = 'rgba(60,50,30,.5)'; ctx.lineWidth = 1; ctx.stroke(); } ctx.restore(); }
export function smoke(ctx, x, y, seed, n = 6, col = '120,120,120', t = 0) { const R = rng(seed); for (let i = 0; i < n; i++) { const r = 8 + i * 4, drift = ((t * 6 + i * 10) % 60); ctx.fillStyle = `rgba(${col},${Math.max(0, 0.28 - i * 0.035)})`; ctx.beginPath(); ctx.arc(x + i * 7 + (R() - 0.5) * 6 + drift * 0.2, y - i * 10 - drift * 0.15, r, 0, TAU); ctx.fill(); } }
export function blood(ctx, x, y, r, seed, a = 0.55) { const R = rng(seed); ctx.save(); ctx.fillStyle = `rgba(80,8,8,${a})`; for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.ellipse(x + (R() - 0.5) * r, y + (R() - 0.5) * r * 0.7, r * (0.2 + R() * 0.35), r * (0.15 + R() * 0.25), R() * 3, 0, TAU); ctx.fill(); } ctx.restore(); }
export function tire(ctx, x, y, r = 7) { ctx.fillStyle = '#1c1c1c'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.fillStyle = '#3a3a3a'; ctx.beginPath(); ctx.arc(x, y, r * 0.45, 0, TAU); ctx.fill(); }
export function acUnit(ctx, x, y) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x + 3, y + 4, 26, 20); ctx.fillStyle = '#8a8d8c'; ctx.fillRect(x, y, 26, 20); ctx.strokeStyle = '#5a5d5c'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x + 13, y + 10, 7, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + 6, y + 10); ctx.lineTo(x + 20, y + 10); ctx.moveTo(x + 13, y + 3); ctx.lineTo(x + 13, y + 17); ctx.stroke(); }
export function solar(ctx, x, y, n, rows = 1) { for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) { const px = x + i * 24, py = y + r * 36; ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(px + 3, py + 4, 22, 32); ctx.fillStyle = '#223047'; ctx.fillRect(px, py, 22, 32); ctx.strokeStyle = 'rgba(140,170,210,.35)'; ctx.lineWidth = 1; for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(px, py + k * 8); ctx.lineTo(px + 22, py + k * 8); ctx.stroke(); } ctx.beginPath(); ctx.moveTo(px + 11, py); ctx.lineTo(px + 11, py + 32); ctx.stroke(); } }

// ---------------------------------------------------------------- defenses
export function palisadeTile(ctx, x, y, horiz, tier, dmg, seed) {
  // one wall tile of size 32 at (x,y) top-left; dmg 0..1 (1 = destroyed)
  const R = rng(seed), T = 32;
  ctx.save();
  if (dmg >= 1) { // rubble
    for (let i = 0; i < 6; i++) { ctx.save(); ctx.translate(x + 6 + R() * 20, y + 6 + R() * 20); ctx.rotate(R() * TAU); ctx.fillStyle = tier === 0 ? (R() < 0.5 ? '#6a4d2e' : '#8a6a44') : tier === 1 ? '#5d6266' : '#8a8a84'; rr(ctx, -9, -3, 18, 6, 2); ctx.fill(); ctx.restore(); }
    ctx.restore(); return;
  }
  ctx.fillStyle = 'rgba(0,0,0,.35)'; horiz ? ctx.fillRect(x, y + 16, T, 14) : ctx.fillRect(x + 12, y, 16, T);
  if (tier === 0) {
    for (let k = 0; k < 3; k++) {
      const px = horiz ? x + 5 + k * 11 : x + 16, py = horiz ? y + 16 : y + 5 + k * 11, r = 6.4 + R() * 1.2;
      if (dmg > 0.6 && R() < dmg - 0.4) continue;
      const g = ctx.createRadialGradient(px - 2, py - 2, 1, px, py, r); g.addColorStop(0, '#b08c5e'); g.addColorStop(1, '#4f3a24'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(px, py, r, 0, TAU); ctx.fill();
      ctx.strokeStyle = 'rgba(60,40,20,.6)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(px, py, r * 0.55, 0, TAU); ctx.stroke();
    }
  } else {
    const col = tier === 1 ? ['#5d6266', '#7d8388'] : ['#7a7a74', '#a3a39b'];
    ctx.fillStyle = col[0]; horiz ? ctx.fillRect(x, y + 7, T, 18) : ctx.fillRect(x + 7, y, 18, T);
    ctx.fillStyle = col[1]; horiz ? ctx.fillRect(x, y + 10, T, 12) : ctx.fillRect(x + 10, y, 12, T);
    ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 1.5; ctx.beginPath(); horiz ? (ctx.moveTo(x + 0.5, y + 7), ctx.lineTo(x + 0.5, y + 25)) : (ctx.moveTo(x + 7, y + 0.5), ctx.lineTo(x + 25, y + 0.5)); ctx.stroke();
    if (tier === 1) { ctx.fillStyle = 'rgba(140,70,30,.5)'; ctx.beginPath(); ctx.arc(x + 8 + R() * 16, y + 10 + R() * 12, 2 + R() * 3, 0, TAU); ctx.fill(); }
    else { ctx.fillStyle = 'rgba(0,0,0,.12)'; for (let i = 0; i < 6; i++) ctx.fillRect(x + 4 + R() * 24, y + 9 + R() * 14, 2, 2); }
  }
  if (dmg > 0.25) { ctx.strokeStyle = 'rgba(20,10,5,.7)'; ctx.lineWidth = 1.5; ctx.beginPath(); let px = x + 8 + R() * 16, py = y + 10 + R() * 12; ctx.moveTo(px, py); for (let j = 0; j < 4; j++) { px += (R() - 0.5) * 10; py += (R() - 0.5) * 10; ctx.lineTo(px, py); } ctx.stroke(); }
  ctx.restore();
}
export function gateDraw(ctx, x, y0, y1, o = {}) {
  ctx.save(); const h = y1 - y0;
  ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(x - 6, y0 + 8, 22, h);
  const leaf = (yy, hh, ang, dir) => { ctx.save(); ctx.translate(x, yy); ctx.rotate(ang); ctx.fillStyle = o.broken ? '#3c3532' : o.tier === 0 ? '#6a5236' : '#555b5e'; ctx.fillRect(-7, 0, 14, hh * dir); ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(6, hh * dir); ctx.stroke(); ctx.fillStyle = o.tier === 0 ? '#8a6a44' : '#7a8084'; for (let i = 0; i < 5; i++) ctx.fillRect(-5, (i * hh / 5 + 4) * dir, 10, 2); ctx.restore(); };
  const half = h / 2, open = o.broken ? 0.5 : o.open ? 1.25 : 0;
  leaf(y0, half, -open, 1); leaf(y1, half, open, -1);
  ctx.fillStyle = '#2a2a28'; ctx.fillRect(x - 9, y0 - 6, 18, 10); ctx.fillRect(x - 9, y1 - 4, 18, 10);
  if (o.dmg > 0.3) { ctx.fillStyle = `rgba(255,90,40,${0.2 + o.dmg * 0.4})`; ctx.beginPath(); ctx.arc(x + 4, y0 + half, 10, 0, TAU); ctx.fill(); }
  ctx.restore();
}
export function spikesDraw(ctx, x, y, seed, uses = 1) { const R = rng(seed); ctx.save(); ctx.fillStyle = 'rgba(30,22,14,.75)'; rr(ctx, x + 3, y + 3, 26, 26, 4); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.stroke(); for (let i = 0; i < 9; i++) { if (uses < 0.4 && i % 2) continue; const px = x + 7 + (i % 3) * 9 + (R() - 0.5) * 3, py = y + 7 + ((i / 3) | 0) * 9 + (R() - 0.5) * 3; ctx.fillStyle = '#8a6a44'; ctx.beginPath(); ctx.moveTo(px - 2.5, py + 3); ctx.lineTo(px, py - 5); ctx.lineTo(px + 2.5, py + 3); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#d8c8a0'; ctx.fillRect(px - 0.5, py - 5, 1, 2); } ctx.restore(); }
export function wireDraw(ctx, x, y) { ctx.save(); ctx.strokeStyle = 'rgba(180,180,175,.85)'; ctx.lineWidth = 1.2; for (let k = 0; k < 2; k++) for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.ellipse(x + 4 + i * 8, y + 10 + k * 12, 6, 5, 0.4, 0, TAU); ctx.stroke(); } ctx.fillStyle = '#4a3a2a'; ctx.fillRect(x + 1, y + 6, 3, 20); ctx.fillRect(x + 28, y + 6, 3, 20); ctx.restore(); }
export function hive(ctx, x, y, r, seed, t = 0) {
  const R = rng(seed); ctx.save(); glow(ctx, x, y, r * 3.2, 'rgba(255,30,30,.35)');
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.beginPath(); ctx.ellipse(x + 14, y + 16, r * 1.15, r, 0, 0, TAU); ctx.fill();
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + R() * 0.3 + Math.sin(t * 2 + i) * 0.08, l = r * (1.4 + R() * 0.5); ctx.strokeStyle = '#5a3a34'; ctx.lineWidth = 11; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(x, y); const mx = x + Math.cos(a + 0.3) * l * 0.6, my = y + Math.sin(a + 0.3) * l * 0.6; ctx.quadraticCurveTo(mx, my, x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke(); ctx.strokeStyle = '#8a5a4e'; ctx.lineWidth = 5; ctx.stroke(); }
  const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r); g.addColorStop(0, '#c98a7a'); g.addColorStop(0.5, '#7a3a34'); g.addColorStop(1, '#2a1210'); ctx.fillStyle = g; ctx.beginPath(); for (let i = 0; i < 20; i++) { const a = i / 20 * TAU, q = r * (1 + (R() - 0.5) * 0.18); ctx.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } ctx.closePath(); ctx.fill();
  for (let i = 0; i < 14; i++) { const a = R() * TAU, d = R() * r * 0.75, q = 4 + R() * 9; const gx = x + Math.cos(a) * d, gy = y + Math.sin(a) * d; const pg = ctx.createRadialGradient(gx - q * 0.3, gy - q * 0.3, 1, gx, gy, q); pg.addColorStop(0, '#fff0a0'); pg.addColorStop(1, '#a8c23a'); ctx.fillStyle = pg; ctx.beginPath(); ctx.arc(gx, gy, q * (1 + Math.sin(t * 3 + i) * 0.08), 0, TAU); ctx.fill(); }
  ctx.fillStyle = '#1a0606'; ctx.beginPath(); ctx.ellipse(x + r * 0.35, y, r * 0.22, r * 0.32, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#e8d8b0'; ctx.lineWidth = 2; for (let i = 0; i < 7; i++) { ctx.beginPath(); ctx.moveTo(x + r * 0.25, y - r * 0.25 + i * r * 0.08); ctx.lineTo(x + r * 0.4, y - r * 0.22 + i * r * 0.08); ctx.stroke(); }
  ctx.restore();
}
