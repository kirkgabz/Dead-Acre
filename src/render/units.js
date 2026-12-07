// Soldiers, zombies and portraits.
import { CLASSES, ITEMS } from '../sim/data.js';
import { TAU, rr, shade, glow, rng, canvas, blood } from './gfx.js';

const SKINS = ['#c8956c', '#a8714c', '#8a5a3a', '#e0b090', '#6a4430', '#d4a07a', '#b07a54'];
const HAIR = ['#2a1e14', '#3a2a1c', '#1a1410', '#6a4a2a', '#8a6a3a', '#4a3a2a', '#202020', '#a08060'];
export function look(seed) { const R = rng(seed); return { skin: SKINS[R() * SKINS.length | 0], hair: HAIR[R() * HAIR.length | 0], beard: R() < 0.3, scar: R() < 0.15, long: R() < 0.35, helmet: ['#4b5233', '#3f4530', '#55583c', '#3a3f35'][R() * 4 | 0] }; }

// top-down soldier at x,y facing a. o: { cls, sel, fire:[x,y], hp(0..1), bit, weapon cat, armor key, s }
export function soldier(ctx, x, y, a, o = {}) {
  const s = o.s || 1.15, cls = CLASSES[o.cls || 'rifleman'], L = o.look || look(o.seed || 1);
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = 'rgba(0,0,0,.38)'; ctx.beginPath(); ctx.ellipse(4, 5, 15 * s, 12 * s, 0, 0, TAU); ctx.fill();
  if (o.sel) { ctx.save(); ctx.strokeStyle = '#7ee08a'; ctx.lineWidth = 2.5; ctx.shadowColor = '#7ee08a'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.ellipse(0, 2, 21 * s, 19 * s, 0, 0, TAU); ctx.stroke(); ctx.restore(); }
  ctx.rotate(a); ctx.scale(s, s);
  const armor = o.armor ? ITEMS[o.armor] : null;
  const body = '#5b6443', vest = armor ? (o.armor === 'hazmat_suit' ? '#c8b830' : o.armor === 'riot_armor' ? '#22262a' : o.armor === 'police_vest' ? '#2a3448' : o.armor === 'leather_jacket' ? '#4a3020' : '#3c412f') : '#4a5038';
  ctx.fillStyle = '#4a4430'; rr(ctx, -14, -8, 8, 16, 3); ctx.fill(); // backpack
  ctx.fillStyle = o.armor === 'hazmat_suit' ? '#d8c840' : body; ctx.beginPath(); ctx.ellipse(0, 0, 8.5, 13, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = vest; ctx.beginPath(); ctx.ellipse(0.5, 0, 6, 9.5, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = body; ctx.lineWidth = 4.5; ctx.lineCap = 'round';
  const cat = o.wcat || 'rifle';
  ctx.beginPath(); ctx.moveTo(1, 10); ctx.lineTo(10, 5); ctx.moveTo(1, -10); ctx.lineTo(15, 0); ctx.stroke();
  const gl = { rifle: 28, sniper: 38, shotgun: 24, lmg: 30, smg: 20, pistol: 15, bow: 22, flame: 26, melee: 0 }[cat] ?? 24;
  if (cat === 'melee') { ctx.strokeStyle = '#8a6a44'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(11, 6); ctx.lineTo(26, 14); ctx.stroke(); ctx.strokeStyle = '#cfd3d6'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(20, 11); ctx.lineTo(29, 16); ctx.stroke(); }
  else {
    ctx.fillStyle = '#1d1e1c'; ctx.fillRect(4, -1.8, gl, cat === 'shotgun' || cat === 'lmg' || cat === 'flame' ? 5 : 3.6);
    ctx.fillStyle = '#3a2e22'; ctx.fillRect(2, -2.5, 7, 5);
    if (cat === 'lmg') { ctx.fillStyle = '#55595c'; ctx.fillRect(8, -5, 9, 10); }
    if (cat === 'flame') { ctx.fillStyle = '#8a3a2a'; ctx.beginPath(); ctx.arc(-10, -4, 4, 0, TAU); ctx.arc(-10, 4, 4, 0, TAU); ctx.fill(); }
    if (cat === 'sniper') { ctx.fillStyle = '#111'; ctx.fillRect(12, -3.5, 8, 2); }
    if (cat === 'bow') { ctx.strokeStyle = '#5a4a3a'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(20, -8); ctx.lineTo(22, 0); ctx.lineTo(20, 8); ctx.stroke(); }
  }
  ctx.fillStyle = L.skin; ctx.beginPath(); ctx.arc(10, 5, 2.6, 0, TAU); ctx.arc(15, 0, 2.6, 0, TAU); ctx.fill();
  ctx.fillStyle = L.skin; ctx.beginPath(); ctx.arc(1, 0, 6.5, 0, TAU); ctx.fill();
  const hc = o.armor === 'riot_armor' || o.armor === 'military_armor' ? '#22262a' : L.helmet;
  ctx.fillStyle = hc; ctx.beginPath(); ctx.arc(0, 0, 6.8, 0, TAU); ctx.fill(); ctx.strokeStyle = shade(hc, -0.35); ctx.lineWidth = 1.4; ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.18)'; ctx.beginPath(); ctx.arc(-1.5, -2, 2.2, 0, TAU); ctx.fill();
  ctx.fillStyle = cls.c; ctx.shadowColor = cls.c; ctx.shadowBlur = 6; rr(ctx, -3, -13.5, 7, 4, 1.5); ctx.fill(); ctx.shadowBlur = 0;
  if (o.cls === 'medic') { ctx.fillStyle = '#fff'; ctx.fillRect(-11, -2, 5, 1.6); ctx.fillRect(-9.3, -3.7, 1.6, 5); }
  ctx.restore();
  if (o.hp != null && o.hp < 0.999) { const w = 26; ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(x - w / 2 - 1, y - 27, w + 2, 6); ctx.fillStyle = o.hp > 0.5 ? '#7fd36a' : o.hp > 0.25 ? '#f2c04a' : '#ff4a3a'; ctx.fillRect(x - w / 2, y - 26, w * Math.max(0, o.hp), 4); }
  if (o.bit) { ctx.save(); ctx.strokeStyle = '#9cff4a'; ctx.lineWidth = 2; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.arc(x, y, 24, 0, TAU); ctx.stroke(); ctx.restore(); }
  if (o.noAmmo) { ctx.save(); ctx.font = '700 10px Bahnschrift, sans-serif'; ctx.fillStyle = '#ff6a5a'; ctx.textAlign = 'center'; ctx.fillText('NO AMMO', x, y - 30); ctx.restore(); }
}
// civilian silhouette (used in raids for hint art and portraits)

// ---------------------------------------------------------------- zombies (cached sprites)
const ZC = ['#5a4a3a', '#3f4a5a', '#6a3a35', '#4a5040', '#6a6050', '#2f3a45', '#584038', '#47423a'], ZS = ['#8d9a7c', '#9aa08a', '#7f8c6e', '#a3a78f', '#87906f'];
const zcache = new Map();
const ZSCALE = { brute: 1.55, bloater: 1.35, armored: 1.08, runner: 0.98, hive: 1 };
function zombieSprite(t, v) {
  const key = t + v;
  let c = zcache.get(key);
  if (c) return c;
  const S = 2, size = t === 'brute' || t === 'bloater' ? 96 : 64;
  c = canvas(size * S, size * S);
  const ctx = c.getContext('2d');
  ctx.scale(S, S); ctx.translate(size / 2, size / 2);
  drawZombie(ctx, t, v);
  c.size = size;
  zcache.set(key, c);
  return c;
}
function drawZombie(ctx, t, v) {
  const R = rng(v * 977 + t.length * 13), s = 1.12 * (ZSCALE[t] || 1);
  ctx.scale(s, s);
  const skin = ZS[R() * ZS.length | 0], cl = t === 'armored' ? '#232c36' : t === 'brute' ? skin : ZC[R() * ZC.length | 0];
  if (t === 'runner') { ctx.strokeStyle = 'rgba(200,200,190,.25)'; ctx.lineWidth = 1.5; for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(-14, i * 6); ctx.lineTo(-26, i * 6); ctx.stroke(); } }
  if (t === 'crawler') { ctx.strokeStyle = cl; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(-8, 4); ctx.lineTo(-22, 8); ctx.moveTo(-8, -4); ctx.lineTo(-22, -10); ctx.stroke(); ctx.fillStyle = cl; ctx.beginPath(); ctx.ellipse(-2, 0, 13, 7, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = skin; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(6, 5); ctx.lineTo(20, 11); ctx.moveTo(6, -5); ctx.lineTo(20, -11); ctx.stroke(); ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(11, 0, 5.5, 0, TAU); ctx.fill(); return; }
  const reach = t === 'runner' ? 20 : 17;
  ctx.strokeStyle = skin; ctx.lineWidth = t === 'brute' ? 6 : 4; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(2, 9); ctx.lineTo(reach, 7 + (R() - 0.5) * 4); ctx.moveTo(2, -9); ctx.lineTo(reach + 2, -6 + (R() - 0.5) * 4); ctx.stroke();
  ctx.fillStyle = shade(skin, -0.1); ctx.beginPath(); ctx.arc(reach, 7, 2.8, 0, TAU); ctx.arc(reach + 2, -6, 2.8, 0, TAU); ctx.fill();
  if (t === 'bloater') { const g = ctx.createRadialGradient(-3, -3, 2, 0, 0, 15); g.addColorStop(0, '#d6dc8a'); g.addColorStop(1, '#6f7a2a'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, 14, 0, TAU); ctx.fill(); for (let i = 0; i < 7; i++) { ctx.fillStyle = 'rgba(230,240,140,.8)'; ctx.beginPath(); ctx.arc((R() - 0.5) * 20, (R() - 0.5) * 20, 1.5 + R() * 2.5, 0, TAU); ctx.fill(); } }
  else {
    ctx.fillStyle = cl; ctx.beginPath(); ctx.ellipse(0, 0, 8, 12.5, 0, 0, TAU); ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1; ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1.2; for (let i = 0; i < 3; i++) { ctx.beginPath(); const yy = (R() - 0.5) * 18; ctx.moveTo(-6, yy); ctx.lineTo(-1, yy + (R() - 0.5) * 6); ctx.stroke(); }
    ctx.fillStyle = 'rgba(110,10,10,.6)'; ctx.beginPath(); ctx.arc((R() - 0.5) * 8, (R() - 0.5) * 14, 2 + R() * 3, 0, TAU); ctx.fill();
    if (t === 'brute') { ctx.strokeStyle = 'rgba(90,20,20,.6)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(-5, -8); ctx.lineTo(4, 6); ctx.stroke(); }
    if (t === 'climber') { ctx.strokeStyle = skin; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(-4, 10); ctx.lineTo(-10, 16); ctx.moveTo(-4, -10); ctx.lineTo(-10, -16); ctx.stroke(); }
  }
  if (t === 'armored') { ctx.fillStyle = '#2a3440'; ctx.beginPath(); ctx.arc(1, 0, 7.2, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(150,190,230,.45)'; ctx.beginPath(); ctx.arc(3, 0, 5.5, -1.2, 1.2); ctx.fill(); ctx.fillStyle = '#3a4450'; ctx.fillRect(-6, -9, 10, 18); }
  else { ctx.fillStyle = skin; ctx.beginPath(); ctx.arc(1, 0, t === 'screamer' ? 7.2 : 6.2, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(40,30,20,.7)'; for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(-2 + (R() - 0.5) * 4, (R() - 0.5) * 7, 1.5 + R() * 1.5, 0, TAU); ctx.fill(); } ctx.fillStyle = 'rgba(140,20,20,.7)'; ctx.beginPath(); ctx.arc(2 + (R() - 0.5) * 4, (R() - 0.5) * 6, 1.3, 0, TAU); ctx.fill(); }
  if (t === 'screamer') { ctx.fillStyle = '#2a0a0a'; ctx.beginPath(); ctx.ellipse(5, 0, 2.5, 3.5, 0, 0, TAU); ctx.fill(); }
}
export function zombie(ctx, z, t, o = {}) {
  if (z.t === 'hive') return;
  const spr = zombieSprite(z.t, z.id % 8);
  const half = spr.size / 2;
  ctx.save(); ctx.translate(z.x, z.y);
  if (z.t === 'bloater') glow(ctx, 0, 0, 40, 'rgba(170,220,60,.3)');
  ctx.fillStyle = 'rgba(0,0,0,.33)'; const sc = ZSCALE[z.t] || 1; ctx.beginPath(); ctx.ellipse(4, 5, 14 * sc, 11 * sc, 0, 0, TAU); ctx.fill();
  const wob = z.t === 'runner' ? 0 : Math.sin(t * 5 + z.id) * 0.12;
  ctx.rotate(z.ang + wob);
  if (z.flee) ctx.globalAlpha = 0.6;
  ctx.drawImage(spr, -half, -half, spr.size, spr.size);
  ctx.restore();
  if (z.burn > 0) { for (let i = 0; i < 4; i++) { ctx.fillStyle = ['#ffdf7a', '#ff9a2a', '#ff5a1a'][i % 3]; ctx.beginPath(); ctx.arc(z.x + Math.sin(t * 11 + i * 2) * 6, z.y - 4 - i * 3 - Math.abs(Math.sin(t * 9 + i)) * 4, 3.5 - i * 0.6, 0, TAU); ctx.fill(); } }
  if (z.t === 'screamer' && z.sx > 6.3) { ctx.save(); ctx.strokeStyle = 'rgba(255,70,60,.7)'; ctx.lineWidth = 2; for (let i = 1; i <= 3; i++) { ctx.beginPath(); ctx.arc(z.x, z.y, 10 + i * 9, z.ang - 0.7, z.ang + 0.7); ctx.stroke(); } ctx.restore(); }
  if (o.hp && z.hp < z.maxHp) { const w = z.maxHp > 200 ? 40 : 24, sc2 = ZSCALE[z.t] || 1; ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(z.x - w / 2 - 1, z.y - 26 * sc2, w + 2, 5); ctx.fillStyle = '#d94a3a'; ctx.fillRect(z.x - w / 2, z.y - 26 * sc2 + 1, w * Math.max(0, z.hp / z.maxHp), 3); }
  if (o.focus) { ctx.save(); ctx.strokeStyle = '#ff4a3a'; ctx.lineWidth = 2; const r = 18 * (ZSCALE[z.t] || 1); ctx.beginPath(); ctx.arc(z.x, z.y, r, 0, TAU); ctx.moveTo(z.x - r - 6, z.y); ctx.lineTo(z.x - r + 4, z.y); ctx.moveTo(z.x + r - 4, z.y); ctx.lineTo(z.x + r + 6, z.y); ctx.moveTo(z.x, z.y - r - 6); ctx.lineTo(z.x, z.y - r + 4); ctx.moveTo(z.x, z.y + r - 4); ctx.lineTo(z.x, z.y + r + 6); ctx.stroke(); ctx.restore(); }
}
export { blood };

// ---------------------------------------------------------------- portraits (front bust)
export function bust(ctx, cx, cy, s, o = {}) {
  const L = o.look || look(o.seed || 5);
  ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
  const skin = L.skin, jk = o.civ ? ['#5a6a7a', '#7a5a4a', '#4a5a4a', '#6a4a5a'][(o.seed || 0) % 4] : '#4f5a3a';
  ctx.fillStyle = jk; ctx.beginPath(); ctx.moveTo(-52, 70); ctx.bezierCurveTo(-50, 32, -34, 22, -14, 20); ctx.lineTo(14, 20); ctx.bezierCurveTo(34, 22, 50, 32, 52, 70); ctx.closePath(); ctx.fill();
  if (!o.civ) {
    ctx.fillStyle = '#363b2c'; ctx.beginPath(); ctx.moveTo(-30, 70); ctx.lineTo(-26, 30); ctx.lineTo(26, 30); ctx.lineTo(30, 70); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,.25)'; for (let i = 0; i < 3; i++) ctx.fillRect(-22 + i * 16, 44, 12, 14);
    ctx.strokeStyle = '#2a2418'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-30, 24); ctx.lineTo(24, 70); ctx.stroke();
    ctx.fillStyle = CLASSES[o.cls || 'rifleman'].c; ctx.save(); ctx.translate(-40, 40); ctx.rotate(-0.35); ctx.fillRect(-7, -5, 14, 9); ctx.restore();
  }
  ctx.fillStyle = shade(skin, -0.18); ctx.fillRect(-9, 4, 18, 20);
  if (o.bit) { ctx.fillStyle = '#e8e2d4'; ctx.fillRect(-9, 12, 18, 7); ctx.fillStyle = '#9a1a1a'; ctx.beginPath(); ctx.arc(3, 15, 3, 0, TAU); ctx.fill(); }
  const fg = ctx.createRadialGradient(-6, -20, 4, 0, -12, 30); fg.addColorStop(0, shade(skin, 0.12)); fg.addColorStop(1, shade(skin, -0.15));
  ctx.fillStyle = o.bit ? '#a9ad8c' : fg; ctx.beginPath(); ctx.ellipse(0, -13, 20, 25, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = shade(skin, -0.1); ctx.beginPath(); ctx.ellipse(-20, -12, 4, 7, 0, 0, TAU); ctx.ellipse(20, -12, 4, 7, 0, 0, TAU); ctx.fill();
  ctx.fillStyle = '#1a1410'; ctx.beginPath(); ctx.ellipse(-8, -13, 2.6, 2, 0, 0, TAU); ctx.ellipse(8, -13, 2.6, 2, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = L.hair; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(-13, -19); ctx.lineTo(-4, -18); ctx.moveTo(4, -18); ctx.lineTo(13, -19); ctx.stroke();
  ctx.strokeStyle = 'rgba(60,30,20,.5)'; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(0, -10); ctx.lineTo(-2, -2); ctx.lineTo(2, -1); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-6, 6); ctx.quadraticCurveTo(0, o.mood > 60 ? 10 : o.mood < 30 ? 4 : 7, 6, 6); ctx.stroke();
  if (L.beard && !o.civ) { ctx.fillStyle = L.hair; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.moveTo(-18, -4); ctx.quadraticCurveTo(-16, 14, 0, 13); ctx.quadraticCurveTo(16, 14, 18, -4); ctx.quadraticCurveTo(10, 10, 0, 9); ctx.quadraticCurveTo(-10, 10, -18, -4); ctx.fill(); ctx.globalAlpha = 1; }
  if (L.scar) { ctx.strokeStyle = 'rgba(140,60,50,.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(10, -24); ctx.lineTo(15, -6); ctx.stroke(); }
  if (!o.civ && o.cls !== 'scout' && o.cls !== 'medic') {
    const hc = L.helmet; ctx.fillStyle = hc; ctx.beginPath(); ctx.arc(0, -22, 24, Math.PI, 0); ctx.lineTo(26, -20); ctx.lineTo(-26, -20); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.ellipse(-8, -36, 8, 4, -0.3, 0, TAU); ctx.fill();
    if (o.cls === 'sniper' || o.cls === 'heavy') { ctx.fillStyle = '#22282c'; ctx.fillRect(-16, -32, 32, 8); ctx.fillStyle = 'rgba(120,200,255,.5)'; ctx.fillRect(-14, -31, 12, 6); ctx.fillRect(2, -31, 12, 6); }
  } else if (o.cls === 'medic') { ctx.fillStyle = L.hair; ctx.beginPath(); ctx.arc(0, -24, 21, Math.PI, 0); ctx.fill(); ctx.fillStyle = '#ff7aa8'; ctx.fillRect(-21, -30, 42, 8); }
  else if (o.cls === 'scout') { ctx.fillStyle = '#3f4a35'; ctx.beginPath(); ctx.arc(0, -24, 21, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.fillRect(-4, -27, 30, 6); }
  else { ctx.fillStyle = L.hair; ctx.beginPath(); ctx.arc(0, -22, 22, Math.PI * 1.02, Math.PI * -0.02); ctx.quadraticCurveTo(14, -34, -4, -30); ctx.quadraticCurveTo(-16, -28, -22, -18); ctx.closePath(); ctx.fill(); if (L.long) { ctx.fillRect(-23, -22, 6, 34); ctx.fillRect(17, -22, 6, 34); } }
  ctx.restore();
}
const pcache = new Map();
// portrait as a data URL for the DOM (cached)
export function portraitURL(p, cls, o = {}) {
  const key = `${p.seed}|${cls}|${o.bit ? 1 : 0}|${o.civ ? 1 : 0}`;
  if (pcache.has(key)) return pcache.get(key);
  const c = document.createElement('canvas'); c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, 0, 0, 128); g.addColorStop(0, '#2a2c24'); g.addColorStop(1, '#16170f'); ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
  bust(ctx, 64, 74, 1.05, { seed: p.seed, cls, bit: o.bit, civ: o.civ, mood: p.morale });
  const url = c.toDataURL();
  if (pcache.size > 400) pcache.clear();
  pcache.set(key, url);
  return url;
}
