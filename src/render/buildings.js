// Building art. Every type is drawn top-down with a short south facade so it reads as the real thing:
// tanks look like tanks, containers like containers. Each level visibly grows the building.
// Static art is cached per (type, level, ruined, lit); moving parts (smoke, guns, lamps) are drawn live.
import { BUILDINGS, T } from '../sim/data.js';
import { TAU, rr, shade, glow, rng, canvas, crate, sandbags, barrel, smoke, car, tire, spikesDraw, wireDraw, dirt } from './gfx.js';

const S = 2, P = 22; // sprite scale and padding (shadows, overhangs)

// ---------------------------------------------------------------- small parts
function shadowRect(ctx, x, y, w, h, d = 7) { ctx.fillStyle = 'rgba(0,0,0,.36)'; ctx.fillRect(x + d, y + d * 1.1, w, h); }
function roofTex(ctx, x, y, w, h, col, tex, R) {
  const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, shade(col, 0.16)); g.addColorStop(1, shade(col, -0.16));
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  if (tex === 'corr') {
    ctx.lineWidth = 1; for (let i = 3; i < w; i += 4) { ctx.strokeStyle = 'rgba(0,0,0,.2)'; ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i, y + h); ctx.stroke(); ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.beginPath(); ctx.moveTo(x + i + 1.5, y); ctx.lineTo(x + i + 1.5, y + h); ctx.stroke(); }
    for (let i = 0; i < Math.max(2, w * h / 1400); i++) { ctx.fillStyle = `rgba(${130 + R() * 40 | 0},${62 + R() * 30 | 0},28,.33)`; ctx.beginPath(); ctx.ellipse(x + R() * w, y + R() * h, 3 + R() * 9, 2 + R() * 6, R() * 3, 0, TAU); ctx.fill(); }
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke();
  } else if (tex === 'gable') { // pitched roof: ridge across the middle, lit north slope, shaded south slope, shingle rows
    ctx.fillStyle = 'rgba(0,0,0,.2)'; ctx.fillRect(x, y + h / 2, w, h / 2);
    ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 1; for (let yy = y + 3; yy < y + h; yy += 3.5) { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke(); }
    ctx.strokeStyle = shade(col, -0.45); ctx.lineWidth = 2.2; ctx.beginPath(); ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.1)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y + h / 2 - 1.5); ctx.lineTo(x + w, y + h / 2 - 1.5); ctx.stroke();
  } else if (tex === 'concrete') {
    for (let i = 0; i < w * h / 45; i++) { ctx.fillStyle = R() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.09)'; ctx.fillRect(x + R() * w, y + R() * h, 1.5, 1.5); }
    ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 2; ctx.strokeRect(x + 2, y + 2, w - 4, h - 4); // parapet
    ctx.strokeStyle = 'rgba(255,255,255,.08)'; ctx.lineWidth = 1; ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
    ctx.fillStyle = 'rgba(0,0,0,.12)'; ctx.beginPath(); ctx.ellipse(x + w * (0.3 + R() * 0.4), y + h * (0.3 + R() * 0.4), w * 0.15, h * 0.1, 0, 0, TAU); ctx.fill(); // water stain
  } else if (tex === 'canvas') {
    ctx.fillStyle = 'rgba(0,0,0,.16)'; ctx.fillRect(x, y + h / 2, w, h / 2);
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,.1)'; ctx.lineWidth = 1; for (let i = 8; i < w; i += 14) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.quadraticCurveTo(x + i + 2, y + h / 2, x + i, y + h); ctx.stroke(); }
  } else if (tex === 'plank') {
    ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1; for (let i = 4; i < w; i += 5) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i, y + h); ctx.stroke(); }
    for (let i = 0; i < w / 6; i++) { ctx.fillStyle = 'rgba(0,0,0,.18)'; ctx.fillRect(x + R() * w, y + R() * h, 1, 1); }
  } else if (tex === 'quonset') { // half-cylinder hut, ribs across
    const g2 = ctx.createLinearGradient(x, y, x, y + h); g2.addColorStop(0, shade(col, -0.25)); g2.addColorStop(0.35, shade(col, 0.22)); g2.addColorStop(0.6, col); g2.addColorStop(1, shade(col, -0.35));
    ctx.fillStyle = g2; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = 'rgba(0,0,0,.22)'; ctx.lineWidth = 1; for (let i = 5; i < w; i += 6) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i, y + h); ctx.stroke(); }
  }
  ctx.strokeStyle = 'rgba(255,255,255,.12)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y + 0.75); ctx.lineTo(x + w, y + 0.75); ctx.stroke();
}
// a building with a south facade. o: roof, tex, wall, fh, win (count), door ('door'|'roller'|'steel'|null), lit
function box(ctx, x, y, w, h, o, R) {
  const fh = o.fh ?? 11;
  shadowRect(ctx, x, y, w, h);
  const wall = o.wall || shade(o.roof, -0.45);
  ctx.fillStyle = wall; ctx.fillRect(x, y + h - fh, w, fh);
  ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(x, y + h - 2, w, 2);
  if (o.wallTex === 'brick') { ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 0.8; for (let yy = y + h - fh + 3; yy < y + h; yy += 3) { ctx.beginPath(); ctx.moveTo(x, yy); ctx.lineTo(x + w, yy); ctx.stroke(); } }
  const dw = o.door === 'roller' ? Math.min(w * 0.55, 46) : o.door ? 9 : 0, dx = x + (o.doorX != null ? o.doorX : w / 2) - dw / 2;
  if (o.door === 'roller') { ctx.fillStyle = '#5a5e5c'; ctx.fillRect(dx, y + h - fh + 1, dw, fh - 1); ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 1; for (let yy = y + h - fh + 3; yy < y + h; yy += 2) { ctx.beginPath(); ctx.moveTo(dx, yy); ctx.lineTo(dx + dw, yy); ctx.stroke(); } ctx.fillStyle = '#e0b030'; for (let i = 0; i < dw; i += 6) ctx.fillRect(dx + i, y + h - 2, 3, 2); }
  else if (o.door) { ctx.fillStyle = o.door === 'steel' ? '#3e4446' : '#2a1f16'; ctx.fillRect(dx, y + h - fh + 2, dw, fh - 2); if (o.door === 'steel') { ctx.strokeStyle = '#6a7072'; ctx.lineWidth = 1; ctx.strokeRect(dx + 1, y + h - fh + 3, dw - 2, fh - 4); } }
  const nw = o.win ?? Math.floor(w / 26);
  for (let i = 0; i < nw; i++) {
    const wx = x + (i + 0.5) * (w / nw) - 3.5;
    if (dw && wx + 7 > dx - 2 && wx < dx + dw + 2) continue;
    if (o.lit && R() < 0.85) { ctx.fillStyle = '#ffcf7a'; ctx.fillRect(wx, y + h - fh + 3, 7, 4.5); ctx.fillStyle = 'rgba(255,190,90,.35)'; ctx.fillRect(wx - 2, y + h - fh + 1, 11, 9); }
    else { ctx.fillStyle = '#23272a'; ctx.fillRect(wx, y + h - fh + 3, 7, 4.5); ctx.fillStyle = 'rgba(160,190,210,.25)'; ctx.fillRect(wx, y + h - fh + 3, 3, 2); }
    if (o.boarded) { ctx.strokeStyle = '#7a5a3a'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(wx - 1, y + h - fh + 3); ctx.lineTo(wx + 8, y + h - fh + 7); ctx.stroke(); }
  }
  roofTex(ctx, x, y, w, h - fh, o.roof, o.tex, R);
  ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 1.2; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}
function ac(ctx, x, y) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x + 2, y + 2, 14, 11); ctx.fillStyle = '#8f9291'; ctx.fillRect(x, y, 14, 11); ctx.strokeStyle = '#5a5d5c'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(x + 7, y + 5.5, 4, 0, TAU); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x + 3, y + 5.5); ctx.lineTo(x + 11, y + 5.5); ctx.moveTo(x + 7, y + 1.5); ctx.lineTo(x + 7, y + 9.5); ctx.stroke(); }
function vent(ctx, x, y, r = 3.5) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(x + 1.5, y + 1.5, r, 0, TAU); ctx.fill(); ctx.fillStyle = '#7b7f80'; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.fillStyle = '#4a4e50'; ctx.beginPath(); ctx.arc(x, y, r * 0.5, 0, TAU); ctx.fill(); }
function chimney(ctx, x, y, s = 6) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(x + 3, y + 3, s, s); ctx.fillStyle = '#6a4a3a'; ctx.fillRect(x, y, s, s); ctx.fillStyle = '#1a1412'; ctx.fillRect(x + 1.5, y + 1.5, s - 3, s - 3); }
function panels(ctx, x, y, n, rows = 1) { for (let r = 0; r < rows; r++) for (let i = 0; i < n; i++) { const px = x + i * 11, py = y + r * 16; ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(px + 2, py + 2, 10, 14); ctx.fillStyle = '#223047'; ctx.fillRect(px, py, 10, 14); ctx.strokeStyle = 'rgba(140,170,210,.35)'; ctx.lineWidth = 0.7; for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(px, py + k * 3.5); ctx.lineTo(px + 10, py + k * 3.5); ctx.stroke(); } ctx.beginPath(); ctx.moveTo(px + 5, py); ctx.lineTo(px + 5, py + 14); ctx.stroke(); } }
function sbag(ctx, x, y, n, a = 0) { ctx.save(); ctx.translate(x, y); ctx.scale(0.62, 0.62); sandbags(ctx, 0, 0, n, a); ctx.restore(); }
function drum(ctx, x, y, col = '#7a3a2a', r = 4.5) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.arc(x + 1.5, y + 2, r, 0, TAU); ctx.fill(); const g = ctx.createRadialGradient(x - r / 3, y - r / 3, 0.5, x, y, r); g.addColorStop(0, shade(col, 0.3)); g.addColorStop(1, shade(col, -0.3)); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.lineWidth = 0.8; ctx.beginPath(); ctx.arc(x, y, r * 0.65, 0, TAU); ctx.stroke(); ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(x + r * 0.35, y - r * 0.3, 0.9, 0, TAU); ctx.fill(); }
function jerry(ctx, x, y, col = '#2f5a2a') { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x + 1.5, y + 1.5, 6, 9); ctx.fillStyle = col; ctx.fillRect(x, y, 6, 9); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 6, y + 9); ctx.moveTo(x + 6, y); ctx.lineTo(x, y + 9); ctx.stroke(); ctx.fillStyle = '#c8b030'; ctx.fillRect(x + 4, y - 1.5, 2, 2); }
function tank(ctx, x, y, r, col, o = {}) { // vertical cylindrical tank seen from above
  ctx.fillStyle = 'rgba(0,0,0,.36)'; ctx.beginPath(); ctx.arc(x + r * 0.28, y + r * 0.32, r, 0, TAU); ctx.fill();
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r); g.addColorStop(0, shade(col, 0.35)); g.addColorStop(1, shade(col, -0.35));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
  ctx.strokeStyle = shade(col, -0.5); ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(x, y, r * 0.74, 0, TAU); ctx.stroke();
  if (o.ribs) for (let i = 0; i < 8; i++) { const a = i * TAU / 8; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * r * 0.3, y + Math.sin(a) * r * 0.3); ctx.lineTo(x + Math.cos(a) * r * 0.74, y + Math.sin(a) * r * 0.74); ctx.stroke(); }
  ctx.fillStyle = shade(col, -0.45); ctx.beginPath(); ctx.arc(x, y, r * 0.22, 0, TAU); ctx.fill();
  if (o.ladder) { ctx.strokeStyle = '#3a3a38'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + r - 1, y - 3); ctx.lineTo(x + r + 4, y - 3); ctx.moveTo(x + r - 1, y + 3); ctx.lineTo(x + r + 4, y + 3); ctx.stroke(); }
  if (o.stripe) { ctx.strokeStyle = o.stripe; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, r - 1.2, -0.6, 0.6); ctx.stroke(); }
}
function pipe(ctx, pts, w = 3, col = '#6b7174') { ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(pts[0][0] + 1.5, pts[0][1] + 2); for (const p of pts.slice(1)) ctx.lineTo(p[0] + 1.5, p[1] + 2); ctx.stroke(); ctx.strokeStyle = col; ctx.beginPath(); ctx.moveTo(...pts[0]); for (const p of pts.slice(1)) ctx.lineTo(...p); ctx.stroke(); ctx.strokeStyle = 'rgba(255,255,255,.2)'; ctx.lineWidth = w * 0.3; ctx.stroke(); ctx.restore(); }
function tarp(ctx, x, y, w, h, col = '#2f5f8a', a = 0) { ctx.save(); ctx.translate(x + w / 2, y + h / 2); ctx.rotate(a); ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-w / 2 + 3, -h / 2 + 4, w, h); ctx.fillStyle = col; ctx.fillRect(-w / 2, -h / 2, w, h); ctx.strokeStyle = 'rgba(0,0,0,.2)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.moveTo(0, -h / 2); ctx.lineTo(0, h / 2); ctx.stroke(); ctx.fillStyle = 'rgba(255,255,255,.08)'; ctx.fillRect(-w / 2, -h / 2, w, h / 2); ctx.fillStyle = '#ddd'; for (const [px, py] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) ctx.fillRect(px * (w / 2 - 2) - 1, py * (h / 2 - 2) - 1, 2, 2); ctx.restore(); }
function container(ctx, x, y, w, h, col) { // shipping container, ribs across the long side
  shadowRect(ctx, x, y, w, h, 4);
  ctx.fillStyle = col; ctx.fillRect(x, y, w, h);
  const vert = h > w;
  ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1;
  if (vert) for (let i = 3; i < h; i += 3) { ctx.beginPath(); ctx.moveTo(x + 1, y + i); ctx.lineTo(x + w - 1, y + i); ctx.stroke(); }
  else for (let i = 3; i < w; i += 3) { ctx.beginPath(); ctx.moveTo(x + i, y + 1); ctx.lineTo(x + i, y + h - 1); ctx.stroke(); }
  ctx.fillStyle = 'rgba(255,255,255,.12)'; if (vert) ctx.fillRect(x, y, 2, h); else ctx.fillRect(x, y, w, 2);
  ctx.strokeStyle = shade(col, -0.5); ctx.lineWidth = 1.2; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = shade(col, -0.35); if (vert) { ctx.fillRect(x, y + h - 3, w, 3); } else ctx.fillRect(x + w - 3, y, 3, h); // doors end
  ctx.fillStyle = `rgba(140,70,30,.35)`; ctx.beginPath(); ctx.ellipse(x + w * 0.3, y + h * 0.6, w * 0.12, h * 0.15, 0, 0, TAU); ctx.fill();
}
function tent(ctx, x, y, w, h, col = '#55603c', o = {}) { // ridge tent seen from above, ridge runs along the long side
  shadowRect(ctx, x, y, w, h, 5);
  ctx.strokeStyle = 'rgba(220,210,180,.35)'; ctx.lineWidth = 0.7; // guy ropes
  for (const [px, py, qx, qy] of [[x, y, x - 5, y - 4], [x + w, y, x + w + 5, y - 4], [x, y + h, x - 5, y + h + 4], [x + w, y + h, x + w + 5, y + h + 4]]) { ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(qx, qy); ctx.stroke(); }
  ctx.fillStyle = shade(col, 0.12); ctx.fillRect(x, y, w, h / 2); ctx.fillStyle = shade(col, -0.18); ctx.fillRect(x, y + h / 2, w, h / 2);
  ctx.strokeStyle = shade(col, -0.45); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,.12)'; ctx.lineWidth = 1; for (let i = 8; i < w; i += 10) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.quadraticCurveTo(x + i + 1.5, y + h / 4, x + i, y + h / 2); ctx.quadraticCurveTo(x + i + 1.5, y + h * 0.75, x + i, y + h); ctx.stroke(); }
  ctx.fillStyle = shade(col, -0.4); ctx.beginPath(); ctx.moveTo(x + w, y + h / 2 - 4); ctx.lineTo(x + w + 4, y + h / 2); ctx.lineTo(x + w, y + h / 2 + 4); ctx.fill(); // door flap
  if (o.cross) { ctx.fillStyle = '#c8302a'; ctx.fillRect(x + w / 2 - 2.5, y + h / 2 - 7, 5, 14); ctx.fillRect(x + w / 2 - 7, y + h / 2 - 2.5, 14, 5); }
  ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}
function mast(ctx, x, y, len) { // lattice mast: seen from straight above it is mostly its long shadow
  ctx.save(); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len * 0.55, y + len * 0.45); ctx.stroke(); ctx.restore();
  ctx.fillStyle = '#5a5c58'; ctx.fillRect(x - 4, y - 4, 8, 8); ctx.strokeStyle = '#9a9c98'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x - 4, y - 4); ctx.lineTo(x + 4, y + 4); ctx.moveTo(x + 4, y - 4); ctx.lineTo(x - 4, y + 4); ctx.stroke(); ctx.strokeRect(x - 4, y - 4, 8, 8);
}
function dish(ctx, x, y, r, a = -0.7) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(x + 2, y + 3, r, r * 0.7, a, 0, TAU); ctx.fill(); const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r); g.addColorStop(0, '#e8e8e2'); g.addColorStop(1, '#8a8c88'); ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r, r * 0.7, a, 0, TAU); ctx.fill(); ctx.strokeStyle = '#555'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a - 1.2) * r * 0.9, y + Math.sin(a - 1.2) * r * 0.9); ctx.stroke(); }
function flag(ctx, x, y, col = '#9a3a2a') { ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 16, y + 10); ctx.stroke(); ctx.fillStyle = '#ccc'; ctx.beginPath(); ctx.arc(x, y, 1.6, 0, TAU); ctx.fill(); ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 13, y - 2); ctx.lineTo(x + 12, y + 5); ctx.lineTo(x, y + 6); ctx.fill(); }
function plants(ctx, x, y, w, rows, R, o = {}) {
  const gap = o.gap || 9;
  for (let r = 0; r < rows; r++) {
    const yy = y + r * gap;
    ctx.fillStyle = '#4a3824'; ctx.fillRect(x, yy, w, 4);
    ctx.fillStyle = 'rgba(255,255,255,.05)'; ctx.fillRect(x, yy, w, 1);
    const kind = o.kind || (r % 3);
    for (let k = 3; k < w - 2; k += 6) {
      const px = x + k + (R() - 0.5) * 1.5, py = yy + 2, s = (o.size || 2.4) + R() * 1.2;
      ctx.fillStyle = kind === 2 ? '#8a9a3a' : kind === 1 ? '#4f8a3a' : '#5d8a3a';
      ctx.beginPath(); ctx.arc(px, py, s, 0, TAU); ctx.fill();
      if (kind === 2 && R() < 0.3) { ctx.fillStyle = '#c84a2a'; ctx.beginPath(); ctx.arc(px + 1, py, 1, 0, TAU); ctx.fill(); }
      if (kind === 1 && R() < 0.4) { ctx.fillStyle = '#d8c04a'; ctx.beginPath(); ctx.arc(px - 0.5, py - 0.5, 0.9, 0, TAU); ctx.fill(); }
    }
  }
}
function greenhouse(ctx, x, y, w, h) {
  shadowRect(ctx, x, y, w, h, 4);
  ctx.fillStyle = 'rgba(80,120,70,.85)'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = 'rgba(70,140,60,.6)'; for (let i = 0; i < 3; i++) ctx.fillRect(x + 3, y + 4 + i * (h - 6) / 3, w - 6, (h - 6) / 3 - 3);
  const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, 'rgba(220,240,255,.45)'); g.addColorStop(0.5, 'rgba(200,230,250,.12)'); g.addColorStop(1, 'rgba(160,200,230,.3)');
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = 'rgba(230,240,245,.65)'; ctx.lineWidth = 1; for (let i = 0; i <= w; i += 8) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i, y + h); ctx.stroke(); }
  ctx.beginPath(); ctx.moveTo(x, y + h / 2); ctx.lineTo(x + w, y + h / 2); ctx.stroke(); ctx.strokeRect(x, y, w, h);
}
function pallet(ctx, x, y) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x + 2, y + 2, 14, 12); ctx.fillStyle = '#a0845a'; for (let i = 0; i < 4; i++) ctx.fillRect(x, y + i * 3.4, 14, 2.4); }
function ammoCan(ctx, x, y) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x + 1.5, y + 1.5, 9, 5); ctx.fillStyle = '#4a5530'; ctx.fillRect(x, y, 9, 5); ctx.fillStyle = '#c8b860'; ctx.fillRect(x + 1, y + 1.5, 3, 1.2); ctx.fillStyle = '#2a3018'; ctx.fillRect(x + 6, y + 1, 2, 3); }
function bench(ctx, x, y, w, h, top = '#7a5a3a') { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x + 2, y + 3, w, h); ctx.fillStyle = top; ctx.fillRect(x, y, w, h); ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 0.8; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); ctx.strokeStyle = 'rgba(0,0,0,.15)'; for (let i = 3; i < h; i += 3) { ctx.beginPath(); ctx.moveTo(x, y + i); ctx.lineTo(x + w, y + i); ctx.stroke(); } }
function scrapPile(ctx, x, y, n, R) { for (let i = 0; i < n; i++) { ctx.save(); ctx.translate(x + (R() - 0.5) * 16, y + (R() - 0.5) * 12); ctx.rotate(R() * 3); ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-4, -1, 10, 4); ctx.fillStyle = ['#6a6e70', '#7a5a40', '#8a7a68', '#5a4a3a', '#8a4a2a'][i % 5]; ctx.fillRect(-5, -2, 8 + R() * 6, 2.5 + R() * 2); ctx.restore(); } }
function lumber(ctx, x, y, n = 5, len = 22) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x + 2, y + 2, len, n * 3); for (let i = 0; i < n; i++) { ctx.fillStyle = i % 2 ? '#b08a5a' : '#a07a4a'; ctx.fillRect(x, y + i * 3, len, 2.6); ctx.fillStyle = '#c8a070'; ctx.fillRect(x + len - 1.5, y + i * 3, 1.5, 2.6); } }
function picnic(ctx, x, y) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(x + 2, y + 2, 20, 13); ctx.fillStyle = '#7a5a3a'; ctx.fillRect(x + 2, y, 16, 3); ctx.fillRect(x, y + 4.5, 20, 4); ctx.fillRect(x + 2, y + 10, 16, 3); }
function dummy(ctx, x, y) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(x + 2, y + 3, 5, 0, TAU); ctx.fill(); ctx.fillStyle = '#c8b080'; ctx.beginPath(); ctx.arc(x, y, 5, 0, TAU); ctx.fill(); ctx.fillStyle = '#8a6a3a'; ctx.beginPath(); ctx.arc(x, y, 2.5, 0, TAU); ctx.fill(); ctx.strokeStyle = '#4a3a2a'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x - 7, y); ctx.lineTo(x + 7, y); ctx.stroke(); }
function target(ctx, x, y) { ctx.fillStyle = '#3a2a1a'; ctx.fillRect(x - 1, y, 2, 7); ctx.fillStyle = '#e8e0d0'; ctx.beginPath(); ctx.arc(x, y, 5.5, 0, TAU); ctx.fill(); ctx.fillStyle = '#b8302a'; ctx.beginPath(); ctx.arc(x, y, 3.8, 0, TAU); ctx.fill(); ctx.fillStyle = '#e8e0d0'; ctx.beginPath(); ctx.arc(x, y, 2, 0, TAU); ctx.fill(); }
function cross(ctx, x, y, s, col = '#c8302a') { ctx.fillStyle = '#f0ece4'; ctx.beginPath(); ctx.arc(x, y, s * 1.35, 0, TAU); ctx.fill(); ctx.fillStyle = col; ctx.fillRect(x - s * 0.33, y - s, s * 0.66, s * 2); ctx.fillRect(x - s, y - s * 0.33, s * 2, s * 0.66); }
function hazard(ctx, x, y, w, h) { ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); ctx.fillStyle = '#d8b030'; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#1a1a1a'; for (let i = -h; i < w; i += 6) { ctx.beginPath(); ctx.moveTo(x + i, y + h); ctx.lineTo(x + i + 3, y + h); ctx.lineTo(x + i + 3 + h, y); ctx.lineTo(x + i + h, y); ctx.fill(); } ctx.restore(); }
function camoNet(ctx, x, y, w, h, R) { ctx.save(); ctx.globalAlpha = 0.7; for (let i = 0; i < w * h / 30; i++) { ctx.fillStyle = ['#4a5530', '#5a5a3a', '#3a4228', '#6a6040'][i % 4]; ctx.beginPath(); ctx.ellipse(x + R() * w, y + R() * h, 3 + R() * 5, 2 + R() * 3, R() * 3, 0, TAU); ctx.fill(); } ctx.restore(); ctx.strokeStyle = 'rgba(30,30,20,.35)'; ctx.lineWidth = 0.6; for (let i = 0; i < w; i += 4) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i + h * 0.3, y + h); ctx.stroke(); } }
function genset(ctx, x, y, w, h, col = '#c8a030') { shadowRect(ctx, x, y, w, h, 3); ctx.fillStyle = col; ctx.fillRect(x, y, w, h); ctx.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 3; i < w - 3; i += 3) ctx.fillRect(x + i, y + 3, 1.5, h - 6); ctx.fillStyle = shade(col, 0.2); ctx.fillRect(x, y, w, 2); ctx.strokeStyle = 'rgba(0,0,0,.45)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1); ctx.fillStyle = '#2a2a2a'; ctx.beginPath(); ctx.arc(x + w - 4, y + 4, 2.4, 0, TAU); ctx.fill(); }
function cable(ctx, pts) { ctx.save(); ctx.strokeStyle = '#151515'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(...pts[0]); for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, d] = pts[i]; ctx.quadraticCurveTo((a + c) / 2 + 3, (b + d) / 2 + 4, c, d); } ctx.stroke(); ctx.restore(); }
function scaffold(ctx, x, y, w, h) { ctx.save(); ctx.strokeStyle = '#a08a60'; ctx.lineWidth = 1.6; ctx.strokeRect(x + 1, y + 1, w - 2, h - 2); ctx.lineWidth = 1; for (let i = 0; i < w; i += 16) { ctx.beginPath(); ctx.moveTo(x + i, y); ctx.lineTo(x + i + 16, y + h); ctx.stroke(); } ctx.fillStyle = '#6a6e70'; for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]]) { ctx.beginPath(); ctx.arc(px, py, 2.2, 0, TAU); ctx.fill(); } ctx.restore(); }

// ---------------------------------------------------------------- per-type art (W,H = footprint px)
const ART = {
  hq(ctx, W, H, L, R, lit) {
    if (L >= 4) { box(ctx, 4, 2, 34, 40, { roof: '#5f5d58', tex: 'concrete', win: 1, lit }, R); vent(ctx, 14, 12); ac(ctx, 18, 18); }
    const x0 = L >= 4 ? 40 : 6, w = L >= 4 ? 84 : L >= 2 ? 116 : 84;
    box(ctx, x0, 6, w, 66, { roof: L >= 2 ? '#6d6a64' : '#6a5a48', tex: L >= 2 ? 'concrete' : 'corr', door: 'steel', doorX: w / 2, lit, wallTex: L >= 2 ? 'brick' : null, boarded: L === 1 }, R);
    if (L >= 2) { ac(ctx, x0 + 6, 12); vent(ctx, x0 + w - 12, 16); }
    if (L >= 3) { panels(ctx, x0 + 26, 12, Math.min(5, Math.floor((w - 40) / 11))); }
    if (L >= 4) dish(ctx, x0 + w - 16, 40, 7);
    if (L >= 5) { ctx.strokeStyle = 'rgba(240,230,200,.7)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x0 + 30, 40, 12, 0, TAU); ctx.stroke(); ctx.fillStyle = 'rgba(240,230,200,.7)'; ctx.font = '700 14px Bahnschrift, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('H', x0 + 30, 41); }
    // front yard: sandbag nest by the door, flag
    sbag(ctx, x0 + w / 2 - 26, 78, L >= 3 ? 3 : 2); sbag(ctx, x0 + w / 2 + 8, 78, L >= 3 ? 3 : 2);
    flag(ctx, x0 + 4, 80, '#8a2a22');
    if (L === 1) { tarp(ctx, x0 + 46, 14, 26, 20, '#3a5a7a', 0.12); crate(ctx, 96, 74, 12); crate(ctx, 110, 78, 10, '#6a5a3a'); }
    if (L >= 3) { mast(ctx, 120, 80, 40); }
  },
  shelter(ctx, W, H, L, R, lit) {
    if (L === 1) { // scavenged bunkhouse: plank shack plus a tarp lean-to
      box(ctx, 6, 8, 78, 62, { roof: '#6e4a32', tex: 'corr', door: 'door', lit, boarded: true }, R);
      tarp(ctx, 30, 14, 26, 18, '#3a5a7a', -0.1); tarp(ctx, 58, 30, 18, 14, '#7a6a3a', 0.2);
      tent(ctx, 90, 14, 32, 24, '#6a6a4a');
      drum(ctx, 96, 70, '#3a5a7a', 5); lumber(ctx, 92, 80, 3, 26);
      return;
    }
    const twoWing = L >= 4;
    box(ctx, 4, 6, 120, twoWing ? 46 : 66, { roof: L >= 3 ? '#7a3f2e' : '#6e4a32', tex: 'gable', door: 'door', doorX: 30, lit, wallTex: 'brick' }, R);
    if (twoWing) box(ctx, 4, 50, 58, 32, { roof: '#7a3f2e', tex: 'gable', door: 'door', lit }, R);
    chimney(ctx, 96, twoWing ? 10 : 12);
    if (L >= 3) panels(ctx, 50, twoWing ? 8 : 10, 3);
    if (L === 2) tarp(ctx, 66, 12, 20, 14, '#3a5a7a', 0.15);
    if (twoWing) { // clothesline + rain barrel in the court
      ctx.strokeStyle = '#ccc'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(70, 62); ctx.lineTo(118, 66); ctx.stroke();
      for (let i = 0; i < 6; i++) { ctx.fillStyle = ['#8a3a3a', '#3a5a8a', '#d0c8b0', '#5a6a3a'][i % 4]; ctx.fillRect(74 + i * 7, 62.5 + i * 0.6, 4, 6); }
      drum(ctx, 114, 84, '#3a5a7a', 5);
    }
    if (L >= 5) { dish(ctx, 116, 22, 6); box(ctx, 70, 72, 40, 22, { roof: '#6a5a48', tex: 'corr', fh: 7, win: 1, lit }, R); }
  },
  kitchen(ctx, W, H, L, R, lit) {
    if (L === 1) { // field kitchen: tarp canopy, fire pit, pot, crates
      ctx.save(); ctx.fillStyle = 'rgba(30,22,14,.5)'; ctx.beginPath(); ctx.arc(30, 66, 9, 0, TAU); ctx.fill(); ctx.restore();
      for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; ctx.fillStyle = '#7a7670'; ctx.beginPath(); ctx.arc(30 + Math.cos(a) * 9, 66 + Math.sin(a) * 9, 2.2, 0, TAU); ctx.fill(); }
      ctx.fillStyle = '#2a2a2a'; ctx.beginPath(); ctx.arc(30, 66, 5, 0, TAU); ctx.fill(); ctx.fillStyle = '#6a6460'; ctx.beginPath(); ctx.arc(30, 66, 3.5, 0, TAU); ctx.fill();
      tarp(ctx, 44, 10, 46, 36, '#4a6a3a', 0.04);
      bench(ctx, 50, 52, 30, 8); crate(ctx, 10, 12, 12); crate(ctx, 24, 14, 10, '#6a5a3a'); jerry(ctx, 12, 30, '#4a6a8a'); picnic(ctx, 56, 70);
      return;
    }
    box(ctx, 4, 4, 88, 56, { roof: '#5e5a4c', tex: 'corr', door: 'door', doorX: 64, lit, win: 2 }, R);
    chimney(ctx, 18, 12, 8); vent(ctx, 44, 20, 4.5);
    if (L >= 3) chimney(ctx, 30, 12, 6);
    picnic(ctx, 8, 70); if (L >= 3) picnic(ctx, 36, 70);
    // grill drum + propane bottles
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(74, 72, 16, 10); ctx.fillStyle = '#2a2a2a'; rr(ctx, 72, 70, 16, 9, 4); ctx.fill(); ctx.strokeStyle = '#555'; ctx.lineWidth = 0.7; for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(74 + i * 4, 71); ctx.lineTo(74 + i * 4, 78); ctx.stroke(); }
    drum(ctx, 66, 88, '#d8d8d0', 3); drum(ctx, 74, 88, '#d8d8d0', 3);
    if (L >= 4) { ac(ctx, 66, 14); tank(ctx, 86, 64, 5, '#c8c8c0', {}); }
    if (L >= 5) panels(ctx, 50, 26, 3);
  },
  water(ctx, W, H, L, R, lit) {
    if (L === 1) { // rain catcher: tarp funnel over barrels
      tarp(ctx, 10, 10, 50, 40, '#3a5a7a', 0.06);
      ctx.fillStyle = 'rgba(20,30,40,.6)'; ctx.beginPath(); ctx.arc(35, 30, 5, 0, TAU); ctx.fill();
      for (let i = 0; i < 4; i++) drum(ctx, 16 + i * 15, 68, '#3a6a9a', 6);
      pipe(ctx, [[35, 30], [35, 58]], 2.5, '#2a2a2a'); jerry(ctx, 76, 70, '#3a6a9a'); jerry(ctx, 84, 72, '#3a6a9a');
      return;
    }
    // filter shed, then 1-3 ribbed storage tanks; at L5 the first tank is raised on a tower
    box(ctx, 52, 56, 40, 36, { roof: '#4f5a60', tex: 'concrete', door: 'steel', win: 0, fh: 9, lit }, R);
    const spots = [[26, 28], [70, 28], [26, 72]], n = Math.min(3, L - 1);
    if (n >= 2) pipe(ctx, [[26, 28], [26, 50], [60, 50], [70, 28]], 3);
    if (n >= 3) pipe(ctx, [[26, 72], [26, 50]], 3);
    pipe(ctx, [[26, 50], [60, 50], [60, 60]], 3);
    for (let i = 0; i < n; i++) {
      const [x, y] = spots[i];
      if (i === 0 && L >= 5) { ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(x + 20, y + 22, 18, 13, 0.6, 0, TAU); ctx.fill(); ctx.strokeStyle = '#4a4e50'; ctx.lineWidth = 2; for (const [lx, ly] of [[-12, -12], [12, -12], [-12, 12], [12, 12]]) { ctx.beginPath(); ctx.moveTo(x + lx, y + ly); ctx.lineTo(x + lx * 0.6, y + ly * 0.6); ctx.stroke(); } tank(ctx, x, y, 19, '#6a8a9a', { ribs: true, ladder: true, stripe: '#e8e8e0' }); }
      else tank(ctx, x, y, i === 0 ? 18 : 16, i % 2 ? '#7a8890' : '#8a9aa2', { ribs: true, ladder: i === 0 });
    }
    vent(ctx, 64, 66, 3);
    if (L >= 3) { ctx.fillStyle = '#3a6a9a'; ctx.fillRect(78, 64, 8, 4); }
    if (L >= 4) for (let i = 0; i < 3; i++) jerry(ctx, 6 + i * 8, 86, '#3a6a9a');
  },
  farm(ctx, W, H, L, R, lit) {
    // tilled field with a post fence
    ctx.fillStyle = '#5a4630'; ctx.fillRect(2, 2, W - 4, H - 4);
    const fieldW = L >= 3 ? W - 62 : W - 44;
    plants(ctx, 8, 10, fieldW, Math.min(12, 6 + L * 2), R, { gap: L >= 3 ? 9.5 : 10, size: 1.6 + L * 0.35 });
    ctx.strokeStyle = '#6a5236'; ctx.lineWidth = 1.5; ctx.strokeRect(2, 2, W - 4, H - 4);
    for (let i = 2; i <= W - 2; i += 16) { ctx.fillStyle = '#3a2a1a'; ctx.fillRect(i - 1.5, 0.5, 3, 3); ctx.fillRect(i - 1.5, H - 3.5, 3, 3); }
    for (let i = 2; i <= H - 2; i += 16) { ctx.fillStyle = '#3a2a1a'; ctx.fillRect(0.5, i - 1.5, 3, 3); ctx.fillRect(W - 3.5, i - 1.5, 3, 3); }
    const sx = W - (L >= 3 ? 54 : 38);
    // tool shed
    box(ctx, sx + 4, 8, 32, 28, { roof: '#6a4a30', tex: 'corr', door: 'door', win: 0, fh: 8, lit }, R);
    // scarecrow
    if (L >= 2) { ctx.strokeStyle = '#5a4030'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(fieldW * 0.5 - 8, 50); ctx.lineTo(fieldW * 0.5 + 8, 50); ctx.stroke(); ctx.fillStyle = '#8a3a2a'; ctx.fillRect(fieldW * 0.5 - 3, 47, 6, 8); ctx.fillStyle = '#d8c070'; ctx.beginPath(); ctx.arc(fieldW * 0.5, 50, 3.5, 0, TAU); ctx.fill(); }
    // water trough / pond
    ctx.fillStyle = '#4a6a8a'; ctx.beginPath(); ctx.ellipse(sx + 20, H - 22, 12, 7, 0, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.beginPath(); ctx.ellipse(sx + 17, H - 24, 5, 2, 0, 0, TAU); ctx.fill();
    if (L >= 3) greenhouse(ctx, sx + 2, 44, 48, 40);
    if (L >= 4) { greenhouse(ctx, 8, H - 40, fieldW * 0.55, 32); pipe(ctx, [[sx + 20, H - 22], [sx + 20, 92], [8 + fieldW * 0.55, 100]], 1.6, '#3a3a3a'); }
    if (L >= 5) { tank(ctx, sx + 42, H - 18, 11, '#9a9890', { ribs: true }); }
    jerry(ctx, sx + 40, 14, '#7a3a2a');
  },
  storage(ctx, W, H, L, R, lit) {
    const cols = ['#8a3a2a', '#2f5a7a', '#4a6a3a', '#9a6a2a', '#5a4a6a', '#7a2a2a'];
    ctx.fillStyle = 'rgba(160,150,130,.25)'; ctx.fillRect(2, 2, W - 4, H - 4); // gravel pad
    if (L === 1) {
      container(ctx, 6, 8, 58, 22, cols[0]);
      tarp(ctx, 70, 8, 50, 40, '#4a6a8a', 0.03);
      for (let i = 0; i < 4; i++) pallet(ctx, 10 + i * 18, 42);
      for (let i = 0; i < 5; i++) crate(ctx, 10 + i * 15, 64 + (i % 2) * 4, 12, i % 2 ? '#8a6a40' : '#7a5c36');
      drum(ctx, 108, 70, '#2f5a7a', 5); drum(ctx, 118, 76, '#7a3a2a', 5);
      return;
    }
    const slots = [[6, 6, 58, 22], [66, 6, 58, 22], [6, 32, 58, 22], [66, 32, 58, 22], [6, 58, 58, 22]];
    const n = Math.min(5, L + 1);
    for (let i = 0; i < n; i++) { const [x, y, w, h] = slots[i]; container(ctx, x, y, w, h, cols[i]); if (L >= 4 && i < 2) container(ctx, x + 3, y + 3, w - 6, h - 6, shade(cols[(i + 3) % cols.length], 0.05)); } // stacked second tier
    if (n < 5) { for (let i = 0; i < 4; i++) crate(ctx, 10 + i * 14, 64, 12, i % 2 ? '#8a6a40' : '#7a5c36'); pallet(ctx, 72, 64); }
    if (L >= 5) { // forklift
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(92, 70, 18, 12); ctx.fillStyle = '#d8a020'; ctx.fillRect(90, 68, 16, 11); ctx.fillStyle = '#222'; ctx.fillRect(92, 70, 6, 7); ctx.fillStyle = '#555'; ctx.fillRect(106, 69, 9, 2); ctx.fillRect(106, 76, 9, 2);
    } else { drum(ctx, 108, 70, '#2f5a7a', 5); drum(ctx, 118, 76, '#7a3a2a', 5); }
  },
  generator(ctx, W, H, L, R, lit) {
    ctx.fillStyle = 'rgba(120,115,105,.35)'; ctx.fillRect(3, 3, W - 6, H - 6); // concrete pad
    if (L === 1) { genset(ctx, 14, 16, 24, 16, '#c8a030'); jerry(ctx, 44, 16, '#7a2a22'); jerry(ctx, 44, 28, '#7a2a22'); cable(ctx, [[14, 24], [4, 40], [2, 60]]); return; }
    if (L >= 3) { shadowRect(ctx, 4, 4, 56, 40, 4); ctx.fillStyle = '#4e4c46'; ctx.fillRect(4, 4, 56, 40); ctx.strokeStyle = 'rgba(0,0,0,.4)'; ctx.strokeRect(4.5, 4.5, 55, 39); ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(8, 8, 48, 32); } // open-top enclosure
    genset(ctx, 9, 10, 32, 22, L >= 3 ? '#6a7a5a' : '#c8a030');
    if (L >= 4) genset(ctx, 9, L >= 3 ? 33 : 36, 32, 9, '#6a7a5a');
    ctx.fillStyle = '#2a2a2a'; ctx.beginPath(); ctx.arc(48, 14, 3.5, 0, TAU); ctx.fill(); ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(48, 14, 2, 0, TAU); ctx.fill(); // exhaust stack
    drum(ctx, 50, 54, '#8a2a22'); drum(ctx, 40, 56, '#2a4a7a'); if (L >= 2) drum(ctx, 58, 46, '#8a2a22');
    if (L >= 5) tank(ctx, 18, 54, 8, '#9a3a2a', {});
    if (L >= 3) sbag(ctx, 2, 46, 2);
    cable(ctx, [[9, 20], [2, 34], [1, 62]]);
  },
  workshop(ctx, W, H, L, R, lit) {
    // open-sided shed: roof on posts at the back, workspace in front
    const rh = L >= 3 ? 56 : 46, rw = L >= 2 ? 120 : 84;
    box(ctx, 4, 4, rw, rh, { roof: '#555b48', tex: 'corr', door: L >= 3 ? 'roller' : null, win: L >= 3 ? 2 : 0, fh: L >= 2 ? 10 : 6, lit, doorX: rw / 2 }, R);
    if (L >= 3) { ctx.fillStyle = 'rgba(180,220,255,.28)'; ctx.fillRect(16, 12, 22, 12); ctx.fillRect(rw - 38, 12, 22, 12); } // skylights
    bench(ctx, 8, rh + 10, 38, 9);
    ctx.fillStyle = '#3a3e40'; ctx.fillRect(14, rh + 11, 6, 6); ctx.fillStyle = '#6a6e70'; ctx.fillRect(28, rh + 11, 10, 3); // vise and tools
    // anvil
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(56, rh + 16, 14, 7); ctx.fillStyle = '#3a3c3e'; ctx.beginPath(); ctx.moveTo(52, rh + 13); ctx.lineTo(68, rh + 13); ctx.lineTo(66, rh + 19); ctx.lineTo(56, rh + 19); ctx.fill();
    scrapPile(ctx, 100, rh + 22, 8 + L * 3, R); tire(ctx, 82, rh + 24, 5); tire(ctx, 88, rh + 30, 5);
    if (L === 1) scrapPile(ctx, 106, 30, 12, R);
    if (L >= 4) { // gantry hoist over the yard
      ctx.strokeStyle = '#d8a020'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(48, rh + 4); ctx.lineTo(48, H - 4); ctx.moveTo(48, (rh + H) / 2); ctx.lineTo(92, (rh + H) / 2); ctx.stroke();
      ctx.fillStyle = '#222'; ctx.fillRect(72, (rh + H) / 2 - 3, 6, 6);
    }
    if (L >= 5) panels(ctx, 50, 8, 4);
  },
  ammo(ctx, W, H, L, R, lit) {
    // reloading shed with a press bench, brass bins, ammo cans, sandbag blast wall
    const rw = L >= 3 ? 70 : 52;
    box(ctx, 4, 4, rw, 34, { roof: L >= 2 ? '#5a5e4a' : '#6a5a48', tex: 'corr', win: 1, fh: 8, door: 'door', doorX: rw - 10, lit }, R);
    bench(ctx, 6, 42, 40, 8, '#6a4a2a');
    for (let i = 0; i < 3; i++) { ctx.fillStyle = '#2a2a2a'; ctx.fillRect(10 + i * 12, 43, 4, 5); ctx.fillStyle = '#c8a040'; ctx.beginPath(); ctx.arc(16 + i * 12, 46, 1.5, 0, TAU); ctx.fill(); }
    for (let i = 0; i < Math.min(8, 2 + L * 1.5); i++) ammoCan(ctx, 52 + (i % 3) * 11, 44 + ((i / 3) | 0) * 7);
    ctx.fillStyle = '#b08a40'; ctx.beginPath(); ctx.arc(rw + 12, 14, 5, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(255,230,150,.6)'; for (let i = 0; i < 9; i++) { ctx.beginPath(); ctx.arc(rw + 9 + R() * 6, 11 + R() * 6, 0.9, 0, TAU); ctx.fill(); } // brass bucket
    if (L >= 2) sbag(ctx, rw + 4, 26, 2, Math.PI / 2);
    if (L >= 4) { crate(ctx, 82, 6, 10, '#4a5a32'); crate(ctx, 82, 18, 10, '#4a5a32'); }
  },
  armory(ctx, W, H, L, R, lit) {
    // reinforced concrete bunker, steel door, sandbags either side
    box(ctx, 8, 6, 80, 58, { roof: '#5d5f58', tex: 'concrete', door: 'steel', win: 0, fh: 12, wall: '#4a4c46', lit }, R);
    vent(ctx, 24, 20, 4); vent(ctx, 72, 20, 4);
    ctx.fillStyle = '#3e4040'; ctx.fillRect(42, 16, 12, 12); ctx.strokeStyle = '#6a6c6a'; ctx.lineWidth = 1; ctx.strokeRect(42.5, 16.5, 11, 11); // roof hatch
    sbag(ctx, 14, 70, 3); sbag(ctx, 58, 70, 3);
    for (let i = 0; i < Math.min(4, L + 1); i++) crate(ctx, 6 + i * 14, 84, 11, '#4a5a32');
    if (L >= 2) { ctx.fillStyle = '#d8d0b0'; ctx.font = '700 7px Bahnschrift, sans-serif'; ctx.textAlign = 'center'; ctx.fillText('ARMS', 48, 42); }
    if (L >= 3) camoNet(ctx, 6, 4, 84, 30, R);
    if (L >= 4) { ctx.fillStyle = '#333'; ctx.fillRect(70, 82, 18, 8); ctx.fillStyle = '#6a5a3a'; for (let i = 0; i < 4; i++) ctx.fillRect(72 + i * 4, 80, 2, 12); } // gun rack
  },
  refinery(ctx, W, H, L, R, lit) {
    ctx.fillStyle = 'rgba(120,115,105,.3)'; ctx.fillRect(2, 2, W - 4, H - 4);
    box(ctx, 6, 52, 40, 38, { roof: '#585a52', tex: 'corr', door: 'door', win: 1, fh: 9, lit }, R);
    tank(ctx, 28, 24, 15, '#8a8478', { ribs: true, ladder: true }); // fermenter
    tank(ctx, 64, 20, 9, '#7a5a3a', {}); // still boiler
    // distillation column: thin tall cylinder with long shadow
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.moveTo(80, 44); ctx.lineTo(96, 60); ctx.lineTo(100, 56); ctx.lineTo(84, 40); ctx.fill();
    tank(ctx, 82, 42, 5.5, '#a0a49c', {});
    pipe(ctx, [[28, 24], [52, 24], [64, 20]], 2.5); pipe(ctx, [[64, 20], [82, 42]], 2.2, '#8a5a3a'); pipe(ctx, [[82, 42], [82, 66], [60, 70]], 2, '#6b7174');
    for (let i = 0; i < Math.min(5, 1 + L); i++) drum(ctx, 58 + (i % 3) * 11, 74 + ((i / 3) | 0) * 10, i % 2 ? '#2f5a2a' : '#7a6a2a');
    if (L >= 3) tank(ctx, 64, 44, 8, '#8a8478', {});
    if (L >= 4) { ctx.fillStyle = '#3a3a38'; ctx.fillRect(90, 6, 4, 4); } // flare stack base (flame drawn live)
  },
  barracks(ctx, W, H, L, R, lit) {
    ctx.fillStyle = 'rgba(110,95,70,.3)'; ctx.fillRect(2, 2, W - 4, H - 4);
    if (L <= 2) { tent(ctx, 6, 8, 54, 30, '#55603c'); if (L >= 2) tent(ctx, 66, 8, 54, 30, '#4f5a36'); else { crate(ctx, 76, 14, 12, '#4a5a32'); crate(ctx, 90, 18, 10, '#4a5a32'); } }
    else if (L === 3) { box(ctx, 4, 4, 66, 42, { roof: '#4f5a3a', tex: 'corr', door: 'door', win: 2, lit }, R); tent(ctx, 76, 8, 46, 30, '#55603c'); }
    else { box(ctx, 4, 4, 120, 46, { roof: '#5a6248', tex: 'quonset', door: 'door', doorX: 20, win: 3, lit, fh: 10 }, R); }
    // footlockers & sandbag line
    sbag(ctx, 8, 66, L >= 3 ? 6 : 4);
    for (let i = 0; i < 3; i++) crate(ctx, 82 + i * 13, 58, 11, '#4a5a32');
    if (L >= 4) flag(ctx, 120, 64, '#4a5a32');
    if (L >= 5) { camoNet(ctx, 70, 54, 52, 30, R); ammoCan(ctx, 76, 82); ammoCan(ctx, 88, 82); }
    if (L <= 2) { ctx.fillStyle = 'rgba(40,30,20,.5)'; ctx.beginPath(); ctx.arc(30, 60, 5, 0, TAU); ctx.fill(); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; ctx.fillStyle = '#6a6660'; ctx.beginPath(); ctx.arc(30 + Math.cos(a) * 6, 60 + Math.sin(a) * 6, 1.6, 0, TAU); ctx.fill(); } }
  },
  yard(ctx, W, H, L, R, lit) {
    dirt(ctx, 2, 2, W - 4, H - 4, 77 + L, true);
    const n = Math.min(6, 1 + L);
    for (let i = 0; i < n; i++) dummy(ctx, 16 + i * 22, 18);
    for (let i = 0; i < Math.min(5, 1 + L); i++) target(ctx, 20 + i * 26, H - 18);
    if (L >= 2) for (let i = 0; i < 6; i++) tire(ctx, 20 + (i % 2) * 10 + i * 6, 48 + (i % 2) * 6, 4); // tyre run
    if (L >= 3) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(98, 40, 26, 10); ctx.fillStyle = '#7a5a3a'; ctx.fillRect(96, 38, 26, 8); ctx.strokeStyle = '#4a3a2a'; ctx.lineWidth = 0.8; for (let i = 2; i < 26; i += 4) { ctx.beginPath(); ctx.moveTo(96 + i, 38); ctx.lineTo(96 + i, 46); ctx.stroke(); } } // climbing wall
    if (L >= 4) sbag(ctx, 132, 40, 2, Math.PI / 2);
    if (L >= 5) { ctx.strokeStyle = 'rgba(240,230,200,.5)'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1; for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(10 + i * 26, H - 32); ctx.lineTo(10 + i * 26, H - 6); ctx.stroke(); } ctx.setLineDash([]); }
  },
  infirmary(ctx, W, H, L, R, lit) {
    if (L === 1) { tent(ctx, 8, 10, 74, 46, '#d8d2c4', { cross: true }); for (let i = 0; i < 3; i++) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(12 + i * 18, 70, 12, 20); ctx.fillStyle = '#c8c0b0'; ctx.fillRect(10 + i * 18, 68, 12, 20); ctx.fillStyle = '#8a9a8a'; ctx.fillRect(10 + i * 18, 68, 12, 5); } crate(ctx, 96, 20, 12, '#c8c0b0'); return; }
    box(ctx, 4, 6, 120, 58, { roof: '#b5b0a4', tex: 'concrete', door: 'door', doorX: 30, win: 4, lit, wall: '#8a8478' }, R);
    cross(ctx, 76, 28, 10);
    if (L >= 3) { ac(ctx, 10, 12); vent(ctx, 108, 16, 3.5); }
    if (L >= 4) car(ctx, 92, 80, 0, '#e8e4dc', 9, { ambulance: 1, L: 46, W: 20 }); else { for (let i = 0; i < 2; i++) { ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(74 + i * 20, 74, 14, 18); ctx.fillStyle = '#c8c0b0'; ctx.fillRect(72 + i * 20, 72, 14, 18); } }
    if (L >= 5) { tank(ctx, 16, 80, 9, '#5a9ac8', { stripe: '#fff' }); panels(ctx, 30, 12, 3); }
    drum(ctx, 50, 80, '#e0d8c8', 4); // medical waste bin
  },
  garage(ctx, W, H, L, R, lit) {
    ctx.fillStyle = 'rgba(60,58,55,.5)'; ctx.fillRect(2, 58, W - 4, H - 60); // concrete apron
    for (let i = 0; i < 4; i++) { ctx.fillStyle = 'rgba(10,10,10,.35)'; ctx.beginPath(); ctx.ellipse(30 + R() * 70, 70 + R() * 16, 4 + R() * 6, 2 + R() * 4, 0, 0, TAU); ctx.fill(); } // oil stains
    box(ctx, 4, 4, 120, 56, { roof: '#585650', tex: 'corr', door: 'roller', doorX: L >= 3 ? 40 : 60, win: 1, lit, fh: 13 }, R);
    if (L >= 3) { ctx.fillStyle = '#5a5e5c'; ctx.fillRect(74, 47, 40, 12); ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 1; for (let yy = 49; yy < 60; yy += 2) { ctx.beginPath(); ctx.moveTo(74, yy); ctx.lineTo(114, yy); ctx.stroke(); } hazard(ctx, 74, 57, 40, 2); }
    for (let i = 0; i < 3; i++) tire(ctx, 112, 72 + i * 7, 4.5);
    if (L >= 2) { ctx.fillStyle = '#d8a020'; ctx.fillRect(8, 64, 2, 2); }
    if (L >= 4) panels(ctx, 20, 10, 4);
    jerry(ctx, 8, 80, '#7a2a22'); jerry(ctx, 16, 82, '#7a2a22');
  },
  radio(ctx, W, H, L, R, lit) {
    box(ctx, 4, 30, 34, 30, { roof: '#5a5a55', tex: 'corr', door: 'door', win: 1, fh: 8, lit }, R);
    // guy wires from the mast to ground anchors
    const mx = 46, my = 18;
    ctx.strokeStyle = 'rgba(200,200,195,.4)'; ctx.lineWidth = 0.6; for (const [ax, ay] of [[62, 4], [62, 34], [30, 4]]) { ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(ax, ay); ctx.stroke(); ctx.fillStyle = '#555'; ctx.fillRect(ax - 1, ay - 1, 2, 2); }
    // the mast's long cast shadow shows its height; it grows with the level
    const len = 22 + L * 10;
    ctx.save(); ctx.strokeStyle = 'rgba(0,0,0,.32)'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(mx, my); ctx.lineTo(mx + len * 0.55, my + len * 0.45); ctx.stroke(); ctx.lineWidth = 1; for (let i = 4; i < len; i += 5) { const px = mx + i * 0.55, py = my + i * 0.45; ctx.beginPath(); ctx.moveTo(px - 2.5, py + 2); ctx.lineTo(px + 2.5, py - 2); ctx.stroke(); } ctx.restore();
    ctx.fillStyle = '#6a6c68'; ctx.fillRect(mx - 5, my - 5, 10, 10); ctx.strokeStyle = '#b0b2ae'; ctx.lineWidth = 1; ctx.strokeRect(mx - 5, my - 5, 10, 10); ctx.beginPath(); ctx.moveTo(mx - 5, my - 5); ctx.lineTo(mx + 5, my + 5); ctx.moveTo(mx + 5, my - 5); ctx.lineTo(mx - 5, my + 5); ctx.stroke();
    if (L >= 2) dish(ctx, 16, 16, 7);
    if (L >= 4) { ctx.strokeStyle = '#ccc'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(mx - 9, my); ctx.lineTo(mx + 9, my); ctx.moveTo(mx, my - 9); ctx.lineTo(mx, my + 9); ctx.stroke(); }
    genset(ctx, 44, 44, 14, 10, '#c8a030');
  },
  lab(ctx, W, H, L, R, lit) {
    box(ctx, 4, 6, 88, 60, { roof: '#c8c8c0', tex: 'concrete', door: 'steel', doorX: 26, win: 3, lit, wall: '#9a9a92' }, R);
    vent(ctx, 18, 20, 4); vent(ctx, 32, 20, 3);
    if (L >= 2) dish(ctx, 76, 22, 8);
    if (L >= 3) panels(ctx, 44, 12, 2);
    // biohazard sign on the roof
    ctx.save(); ctx.translate(58, 40); ctx.fillStyle = '#d8b030'; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(7, 5); ctx.lineTo(-7, 5); ctx.closePath(); ctx.fill(); ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.arc(0, 1, 2, 0, TAU); ctx.fill(); ctx.restore();
    tank(ctx, 16, 82, 7, '#d0d4d4', { stripe: '#3a8ac8' }); // nitrogen dewar
    if (L >= 4) { container(ctx, 34, 76, 40, 16, '#e0e0da'); ctx.fillStyle = '#3a8ac8'; ctx.fillRect(36, 82, 36, 2); }
    if (L >= 5) tank(ctx, 84, 82, 7, '#d0d4d4', { stripe: '#c8302a' });
  },
  tower(ctx, W, H, L, R, lit) {
    // raised watch platform; posts at the corners, plank floor, railing, a ladder on the inside
    const metal = L >= 2;
    ctx.fillStyle = 'rgba(0,0,0,.4)'; ctx.fillRect(14, 16, 54, 54); // tall: long shadow
    ctx.fillStyle = metal ? '#5a5e60' : '#6b5132'; ctx.fillRect(4, 4, 56, 56);
    if (metal) { ctx.strokeStyle = 'rgba(0,0,0,.25)'; ctx.lineWidth = 1; for (let i = 8; i < 60; i += 6) { ctx.beginPath(); ctx.moveTo(4, i); ctx.lineTo(60, i); ctx.stroke(); } for (let i = 0; i < 30; i++) { ctx.fillStyle = 'rgba(255,255,255,.07)'; ctx.fillRect(4 + R() * 56, 4 + R() * 56, 1.5, 1.5); } }
    else { ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 1; for (let i = 9; i < 60; i += 5) { ctx.beginPath(); ctx.moveTo(i, 4); ctx.lineTo(i, 60); ctx.stroke(); } }
    ctx.strokeStyle = metal ? '#8a8e90' : '#4a3620'; ctx.lineWidth = 3; ctx.strokeRect(5.5, 5.5, 53, 53); // railing
    for (const [px, py] of [[4, 4], [56, 4], [4, 56], [56, 56]]) { ctx.fillStyle = metal ? '#3a3e40' : '#3a2a18'; ctx.fillRect(px, py, 5, 5); }
    ctx.fillStyle = '#2a1e12'; ctx.fillRect(26, 50, 12, 6); // ladder hatch
    if (L >= 3) { sbag(ctx, 8, 6, 3); sbag(ctx, 8, 52, 3); }
  },
  spotlight(ctx, W, H, L, R, lit) {
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(19, 20, 11, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#3a3c3e'; ctx.lineWidth = 2; for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + 0.5; ctx.beginPath(); ctx.moveTo(16, 16); ctx.lineTo(16 + Math.cos(a) * 12, 16 + Math.sin(a) * 12); ctx.stroke(); }
    if (L >= 2) sbag(ctx, 2, 26, 2);
    cable(ctx, [[16, 16], [28, 30], [32, 32]]);
  },
  turret(ctx, W, H, L, R, lit) {
    // sandbag ring, gun drawn live on top
    for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; ctx.save(); ctx.translate(16 + Math.cos(a) * 12, 16 + Math.sin(a) * 12); ctx.rotate(a + Math.PI / 2); ctx.fillStyle = 'rgba(0,0,0,.3)'; rr(ctx, -4, -2, 9, 6, 2.5); ctx.fill(); ctx.fillStyle = i % 2 ? '#9a8c64' : '#8c7f5a'; rr(ctx, -5, -3, 9, 6, 2.5); ctx.fill(); ctx.restore(); }
    ctx.fillStyle = '#3a3c3e'; ctx.beginPath(); ctx.arc(16, 16, 6, 0, TAU); ctx.fill();
    if (L >= 2) { ammoCan(ctx, 20, 24); }
  },
  barrel() {}, spikes() {}, wire() {},
  decoy(ctx) {
    ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(10, 12, 16, 14);
    ctx.fillStyle = '#4a4e50'; ctx.fillRect(8, 9, 16, 14); ctx.strokeStyle = '#2a2c2e'; ctx.lineWidth = 1; ctx.strokeRect(8.5, 9.5, 15, 13);
    ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(16, 16, 4.5, 0, TAU); ctx.fill(); ctx.strokeStyle = '#666'; ctx.beginPath(); ctx.arc(16, 16, 3, 0, TAU); ctx.stroke(); // speaker horn
    ctx.fillStyle = '#c8a030'; ctx.fillRect(20, 10, 3, 3);
    cable(ctx, [[8, 20], [2, 28]]);
  },
};

// ---------------------------------------------------------------- sprite cache
const cache = new Map();
function sprite(type, lvl, ruined, lit) {
  const key = `${type}|${lvl}|${ruined ? 1 : 0}|${lit ? 1 : 0}`;
  let c = cache.get(key);
  if (c) return c;
  const d = BUILDINGS[type], W = d.size[0] * T, H = d.size[1] * T;
  c = canvas((W + P * 2) * S, (H + P * 2) * S);
  const ctx = c.getContext('2d');
  ctx.scale(S, S); ctx.translate(P, P);
  const R = rng(type.length * 7919 + lvl * 131);
  (ART[type] || (() => {}))(ctx, W, H, Math.max(1, lvl), R, lit && !ruined);
  if (ruined) ruinOver(ctx, W, H, R);
  cache.set(key, c);
  return c;
}
function ruinOver(ctx, W, H, R) {
  ctx.save();
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = 'rgba(28,22,16,.62)'; ctx.fillRect(-P, -P, W + P * 2, H + P * 2);
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 5; i++) { const g = ctx.createRadialGradient(R() * W, R() * H, 1, R() * W, R() * H, 14 + R() * 16); g.addColorStop(0, 'rgba(10,8,6,.7)'); g.addColorStop(1, 'rgba(10,8,6,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); } // scorch
  for (let i = 0; i < W * H / 200; i++) { ctx.save(); ctx.translate(R() * W, R() * H); ctx.rotate(R() * 3); ctx.fillStyle = ['#5a5248', '#3a3430', '#6a5a48', '#4a3a2a', '#7a7068'][i % 5]; ctx.fillRect(-3, -2, 3 + R() * 7, 2 + R() * 4); ctx.restore(); } // rubble
  ctx.strokeStyle = '#2a1e14'; ctx.lineWidth = 2.5; for (let i = 0; i < 4; i++) { ctx.beginPath(); const x = R() * W, y = R() * H; ctx.moveTo(x, y); ctx.lineTo(x + (R() - 0.5) * 40, y + (R() - 0.5) * 30); ctx.stroke(); } // broken beams
  ctx.restore();
}
// clear cached sprites (e.g. after a level change we keep them: keys include level, so nothing to do)
export function clearBuildingCache() { cache.clear(); }

// ---------------------------------------------------------------- live drawing
// o: { lit (windows on), t (seconds, for animation), sel, dark }
export function drawBuilding(ctx, b, o = {}) {
  const t = o.t || 0, x = b.x * T, y = b.y * T, W = b.w * T, H = b.h * T, cx = x + W / 2, cy = y + H / 2;
  if (b.type === 'spikes') { spikesDraw(ctx, x, y, b.id, b.uses / (BUILDINGS.spikes.uses || 6)); if (b.build) constructionOverlay(ctx, b, x, y, W, H, t); return; }
  if (b.type === 'wire') { wireDraw(ctx, x, y); if (b.build) constructionOverlay(ctx, b, x, y, W, H, t); return; }
  if (b.type === 'barrel') { barrel(ctx, cx, cy, '#5a4a3a', b.lit && !b.build, t); if (b.build) constructionOverlay(ctx, b, x, y, W, H, t); return; }
  if (b.lvl === 0 && b.build) { foundation(ctx, b, x, y, W, H, t); return; }
  const spr = sprite(b.type, b.lvl, b.ruined, o.lit && b.powered !== false);
  ctx.drawImage(spr, x - P, y - P, W + P * 2, H + P * 2);
  if (b.ruined) { smoke(ctx, cx, cy, b.id, 4, '60,55,50', t); return; }
  live(ctx, b, x, y, W, H, t, o);
  // battle damage: cracks, smoke and small fires as hp drops
  const f = b.hp / b.maxHp;
  if (f < 0.66) { const R = rng(b.id * 31); ctx.save(); ctx.strokeStyle = 'rgba(20,14,10,.7)'; ctx.lineWidth = 1.4; for (let i = 0; i < (f < 0.33 ? 6 : 3); i++) { let px = x + R() * W, py = y + R() * H; ctx.beginPath(); ctx.moveTo(px, py); for (let k = 0; k < 3; k++) { px += (R() - 0.5) * 16; py += (R() - 0.5) * 16; ctx.lineTo(px, py); } ctx.stroke(); } ctx.restore(); }
  if (f < 0.5) smoke(ctx, x + W * 0.7, y + H * 0.3, b.id, 5, '50,48,45', t);
  if (f < 0.33) fire(ctx, x + W * 0.35, y + H * 0.45, t, b.id);
  if (b.build) constructionOverlay(ctx, b, x, y, W, H, t);
}
function fire(ctx, x, y, t, seed) { glow(ctx, x, y, 30, 'rgba(255,120,30,.5)'); for (let i = 0; i < 5; i++) { ctx.fillStyle = ['#ffdf7a', '#ff9a2a', '#ff5a1a'][i % 3]; ctx.beginPath(); ctx.arc(x + Math.sin(t * 9 + i * 2 + seed) * 5, y - i * 3 - Math.abs(Math.sin(t * 7 + i)) * 5, 5 - i * 0.7, 0, TAU); ctx.fill(); } }
function foundation(ctx, b, x, y, W, H, t) {
  const p = 1 - b.build.left / b.build.total;
  ctx.save();
  ctx.fillStyle = 'rgba(150,140,120,.55)'; ctx.fillRect(x + 2, y + 2, W - 4, H - 4);
  ctx.strokeStyle = 'rgba(240,220,160,.6)'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.2; ctx.strokeRect(x + 2.5, y + 2.5, W - 5, H - 5); ctx.setLineDash([]);
  // the finished building rises from the south edge as the job progresses
  const spr = sprite(b.type, 1, false, false), d = BUILDINGS[b.type], sh = (d.size[1] * T + P * 2);
  const reveal = Math.max(0, Math.min(1, p));
  if (reveal > 0.02) { ctx.beginPath(); ctx.rect(x - P, y + H + P - sh * reveal, W + P * 2, sh * reveal); ctx.clip(); ctx.globalAlpha = 0.85; ctx.drawImage(spr, x - P, y - P, W + P * 2, H + P * 2); ctx.globalAlpha = 1; }
  ctx.restore();
  scaffold(ctx, x + 2, y + 2, W - 4, H - 4);
  if (W >= 64) lumber(ctx, x + W - 30, y + H - 12, 3, 24);
  progressBar(ctx, x + W / 2, y + H / 2, p, t);
}
function constructionOverlay(ctx, b, x, y, W, H, t) {
  const p = 1 - b.build.left / b.build.total;
  ctx.save(); ctx.globalAlpha = 0.85; scaffold(ctx, x + 1, y + 1, W - 2, H - 2); ctx.restore();
  progressBar(ctx, x + W / 2, y + H / 2, p, t);
}
function progressBar(ctx, cx, cy, p, t) {
  const w = 40; ctx.save();
  ctx.fillStyle = 'rgba(14,15,13,.85)'; rr(ctx, cx - w / 2 - 3, cy - 6, w + 6, 12, 4); ctx.fill();
  ctx.fillStyle = '#f2a63b'; ctx.fillRect(cx - w / 2, cy - 3, w * Math.max(0.02, p), 6);
  ctx.fillStyle = 'rgba(255,255,255,.3)'; ctx.fillRect(cx - w / 2 + ((t * 30) % w), cy - 3, 3, 6);
  ctx.restore();
}
// moving parts on top of the cached art
function live(ctx, b, x, y, W, H, t, o) {
  const cx = x + W / 2, cy = y + H / 2, on = b.powered !== false;
  switch (b.type) {
    case 'kitchen': if (b.workers.length) { if (b.lvl === 1) { fire(ctx, x + 30, y + 66, t, b.id); smoke(ctx, x + 30, y + 58, b.id, 5, '130,130,130', t); } else smoke(ctx, x + 22, y + 14, b.id, 6, '140,140,140', t); } break;
    case 'shelter': if (b.lvl >= 2) smoke(ctx, x + 99, y + 12, b.id, 4, '120,120,120', t); break;
    case 'generator': { const run = b.on !== false && (b.workers.length > 0 || b.lvl > 0) && !o.noFuel; if (b.on !== false) { const j = run ? Math.sin(t * 60) * 0.5 : 0; ctx.fillStyle = 'rgba(30,30,30,.5)'; ctx.beginPath(); ctx.arc(x + 48 + j, y + 14, 2, 0, TAU); ctx.fill(); smoke(ctx, x + 48, y + 10, b.id, 5, '60,60,60', t); } break; }
    case 'workshop': if (b.workers.length && Math.sin(t * 7 + b.id) > 0.6) { const sx = x + 60, sy = y + (b.lvl >= 3 ? 56 : 46) + 14; glow(ctx, sx, sy, 16, 'rgba(255,220,120,.8)'); for (let i = 0; i < 6; i++) { const a = t * 20 + i * 1.3; ctx.fillStyle = '#ffe9a0'; ctx.fillRect(sx + Math.cos(a) * (3 + (i * 2.3 % 7)), sy + Math.sin(a) * (3 + (i * 1.7 % 6)), 1.5, 1.5); } } break;
    case 'refinery': if (b.workers.length && on) { smoke(ctx, x + 64, y + 14, b.id, 4, '170,170,170', t); if (b.lvl >= 4) { glow(ctx, x + 92, y + 6, 18, 'rgba(255,140,40,.7)'); ctx.fillStyle = '#ffb040'; ctx.beginPath(); ctx.ellipse(x + 92, y + 4 + Math.sin(t * 12) * 1, 2.5, 4.5, 0, 0, TAU); ctx.fill(); } } break;
    case 'radio': { const blink = on && Math.sin(t * 3.2 + b.id) > 0.2; ctx.fillStyle = blink ? '#ff3a2a' : '#5a1a1a'; ctx.beginPath(); ctx.arc(x + 46, y + 18, 2.4, 0, TAU); ctx.fill(); if (blink && o.dark) glow(ctx, x + 46, y + 18, 22, 'rgba(255,60,40,.8)'); break; }
    case 'lab': if (on && o.dark) { glow(ctx, x + 60, y + 60, 26, 'rgba(120,200,255,.35)'); } break;
    case 'spotlight': { ctx.save(); ctx.translate(x + 16, y + 16); ctx.rotate(b.ang || 0); ctx.fillStyle = '#2a2c2e'; rr(ctx, -6, -5, 12, 10, 3); ctx.fill(); ctx.fillStyle = on ? '#fff8d0' : '#7a7a70'; ctx.fillRect(5, -4, 3, 8); ctx.restore(); if (on && o.dark) glow(ctx, x + 16 + Math.cos(b.ang || 0) * 8, y + 16 + Math.sin(b.ang || 0) * 8, 14, 'rgba(255,250,215,.8)'); break; }
    case 'turret': { const lv = b.lvl; ctx.save(); ctx.translate(x + 16, y + 16); ctx.rotate(b.ang || 0); ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.fillRect(-4, -3, 22, 8); ctx.fillStyle = '#4a4e50'; rr(ctx, -7, -6, 14, 12, 3); ctx.fill(); ctx.fillStyle = '#1e2022'; ctx.fillRect(4, -1.6 - (lv >= 3 ? 2 : 0), 16, 3.2); if (lv >= 3) ctx.fillRect(4, 0.4, 16, 3.2); ctx.fillStyle = on ? '#7fd36a' : '#ff4a3a'; ctx.beginPath(); ctx.arc(-3, 0, 1.5, 0, TAU); ctx.fill(); ctx.restore(); break; }
    case 'decoy': if (b.active > 0) { const r = (t * 60) % 40; ctx.save(); ctx.strokeStyle = `rgba(255,200,80,${1 - r / 40})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, 8 + r, 0, TAU); ctx.stroke(); ctx.restore(); glow(ctx, x + 21, y + 11, 10, 'rgba(255,60,40,.9)'); } else if (!b.uses) { ctx.fillStyle = '#7fd36a'; ctx.beginPath(); ctx.arc(x + 21.5, y + 11.5, 1.6, 0, TAU); ctx.fill(); } break;
    case 'tower': if (o.dark) { glow(ctx, x + 8, y + 8, 18, 'rgba(255,210,140,.55)'); ctx.fillStyle = '#ffe0a0'; ctx.beginPath(); ctx.arc(x + 8, y + 8, 2, 0, TAU); ctx.fill(); } break;
  }
  void cy;
}

// ---------------------------------------------------------------- placement ghost and menu icons
export function drawGhost(ctx, type, tx, ty, ok, t = 0) {
  const d = BUILDINGS[type], x = tx * T, y = ty * T, W = d.size[0] * T, H = d.size[1] * T;
  ctx.save();
  ctx.globalAlpha = 0.6;
  if (type === 'spikes') spikesDraw(ctx, x, y, 1, 1); else if (type === 'wire') wireDraw(ctx, x, y); else if (type === 'barrel') barrel(ctx, x + 16, y + 16, '#5a4a3a', false, t);
  else ctx.drawImage(sprite(type, 1, false, false), x - P, y - P, W + P * 2, H + P * 2);
  ctx.globalAlpha = 1;
  ctx.fillStyle = ok ? 'rgba(127,211,106,.22)' : 'rgba(255,74,58,.28)'; ctx.fillRect(x, y, W, H);
  ctx.strokeStyle = ok ? '#7fd36a' : '#ff4a3a'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.lineDashOffset = -t * 20; ctx.strokeRect(x + 1, y + 1, W - 2, H - 2);
  ctx.restore();
}
const icons = new Map();
export function buildingIcon(type, lvl = 1, size = 96) {
  const key = type + lvl + '|' + size;
  if (icons.has(key)) return icons.get(key);
  const d = BUILDINGS[type], W = d.size[0] * T, H = d.size[1] * T;
  const c = document.createElement('canvas'); c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, size); g.addColorStop(0, '#3a3e2c'); g.addColorStop(1, '#2a2d20'); ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
  const sc = (size - 10) / Math.max(W + 12, H + 12);
  ctx.save(); ctx.translate(size / 2, size / 2); ctx.scale(sc, sc); ctx.translate(-W / 2, -H / 2);
  if (type === 'spikes') spikesDraw(ctx, 0, 0, 3, 1); else if (type === 'wire') wireDraw(ctx, 0, 0); else if (type === 'barrel') barrel(ctx, 16, 16, '#5a4a3a', true, 0.4);
  else { ctx.drawImage(sprite(type, lvl, false, false), -P, -P, W + P * 2, H + P * 2); live(ctx, { type, lvl, workers: [1], powered: true, id: 1, ang: -0.6, on: true, active: 0, uses: 0 }, 0, 0, W, H, 0.4, { dark: false }); }
  ctx.restore();
  const url = c.toDataURL(); icons.set(key, url); return url;
}
// draw a building type's art at an arbitrary spot (raid maps reuse it)
export function drawArt(ctx, type, lvl, x, y) { const d = BUILDINGS[type], W = d.size[0] * T, H = d.size[1] * T; ctx.drawImage(sprite(type, lvl, false, false), x - P, y - P, W + P * 2, H + P * 2); }
export const parts = { container, tank, tent, greenhouse, plants, drum, jerry, pallet, bench, lumber, scrapPile, sbag, ammoCan, hazard, cross, picnic, dish, vent, ac, panels, box, tarp };
// for tests / the art gallery
export const _art = { sprite, ART };
