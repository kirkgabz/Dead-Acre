// Boot, main loop, saving, sound routing and PWA install.
import { newGame, tick, api, dayOf } from './sim/sim.js';
import { darkness } from './sim/combat.js';
import { raidArena } from './sim/raid.js';
import { isBloodMoon } from './sim/night.js';
import { hashStr } from './sim/rng.js';
import { BASE_WX, BASE_WY } from './sim/data.js';
import { View } from './render/view.js';
import { WorldView } from './render/worldView.js';
import { clearBuildingCache } from './render/buildings.js';
import { Sound } from './audio.js';
import { UI, freshUi } from './ui/ui.js';
import { Input } from './ui/input.js';
import { saveGame, loadGame, deleteSave, meta, saveMeta } from './store.js';

const $ = (id) => document.getElementById(id);
const AUTOSAVE = 60; // real seconds

const G = {
  st: null, demo: null, ui: freshUi(), meta: meta(), screen: 'menu', where: 'base', modal: null, modalBack: null, result: null, ng: null, lb: null,
  t: 0, touch: matchMedia('(pointer: coarse)').matches, installable: false, installPrompt: null, shake: 0, lastSave: 0, saving: false, confirmReset: false,
};
G.view = new View($('game'));
G.wv = new WorldView($('world'));
G.snd = new Sound();
G.snd.setVolume(G.meta.settings.sfx); G.snd.setMusic(G.meta.settings.music);
G.hud = new UI(G, $('ui'));
G.input = new Input(G);
window.G = G; // handy for debugging from the console

// ------------------------------------------------------------ screen control
G.setWhere = (w) => {
  if (w === 'raid' && !(G.st && raidArena(G.st))) w = 'base';
  if (G.where !== w) { G.ui.drag = null; G.ui.hoverB = null; if (G.ui.mode && w !== 'base') G.hud.cancelMode(); }
  G.where = w;
  $('game').style.display = w === 'world' ? 'none' : 'block';
  $('world').style.display = w === 'world' ? 'block' : 'none';
  G.hud.dirty = true;
};
G.focusOn = (x, y) => { const A = G.hud.arena(); if (!A) return; const c = G.view.cam(G.st, A); c.x = x; c.y = y; G.view.clampCam(c, A); };
// slide the camera so a point is not hidden behind the drawer
G.keepClear = (wx, wy) => {
  const A = G.hud.arena(); if (!A || G.where === 'world') return;
  const c = G.view.cam(G.st, A), p = G.view.toScreen(c, wx, wy), edge = G.view.W - 470 * (G.uiScale || 1) - 90;
  if (p.x > edge) { c.x += (p.x - edge) / c.z; G.view.clampCam(c, A); }
};
G.focusLoc = (id, onlyIfHidden = false) => {
  const l = G.st.world.locs.find((x) => x.id === id); if (!l) return;
  if (onlyIfHidden) { const p = G.wv.toScreen(l.x, l.y); if (p.x > 60 && p.x < G.wv.W - 470 * (G.uiScale || 1) - 70 && p.y > 90 && p.y < G.wv.H - 130) return; }
  const c = G.wv.camera(), off = Math.min(225, G.wv.W * 0.18) / c.z; // keep it clear of the drawer
  c.x = l.x + off; c.y = l.y; G.wv.clamp();
};
G.save = async () => {
  if (!G.st || G.saving) return false;
  G.saving = true; G.lastSave = performance.now();
  try { return await saveGame(G.st); } catch (e) { console.error('save failed', e); return false; } finally { G.saving = false; }
};
G.startGame = (st) => {
  G.st = st; G.ui = freshUi(); G.ui.plates = G.meta.settings.plates;
  G.screen = 'game'; G.modal = null; G.modalBack = null; G.result = null; G.lb = null;
  G.view.cams = {}; G.wv.cam = null; G.wv.bgKey = null;
  G.view.groundKey = ''; G.view.wallKey = ''; G.view.raidKey = '';
  G.hud.seen.clear(); G.hud.dismissed.clear();
  for (const a of st.alerts) G.hud.seen.set(a.id, -1e9); // old alerts from a loaded save stay quiet
  G.setWhere('base');
  if (!G.meta.seenHowTo) { G.modal = 'howto'; G.modalBack = null; G.meta.seenHowTo = true; saveMeta(G.meta); }
  G.lastSave = performance.now();
  G.save();
  G.hud.dirty = true;
};
G.newGame = (o) => {
  const seed = o.daily ? hashStr('dead-acre:' + o.daily) : undefined;
  G.startGame(newGame({ seed, daily: o.daily || null, name: o.name, dayLen: o.dayLen, perks: o.daily ? [] : o.perks }));
};
G.continueGame = async () => {
  try {
    const st = await loadGame();
    if (!st) { G.hud.toast('No saved camp found'); G.hud.dirty = true; return; }
    G.startGame(st);
  } catch (e) { console.error(e); G.hud.toast('The save could not be loaded'); }
};
G.toMenu = () => {
  if (G.screen === 'game' && G.st && !G.st.over) G.save();
  if (G.st && G.st.over) G.st = null;
  G.screen = 'menu'; G.modal = null; G.modalBack = null; G.result = null;
  G.ui = freshUi();
  G.setWhere('base');
  if (!G.demo) G.demo = makeDemo();
  G.hud.dirty = true;
};
G.quit = () => { G.toMenu(); G.st = null; }; // toMenu serialises the camp before it lets go of it
G.openPause = () => { if (!G.st || G.hud.blocking()) return; G.pausedBefore = G.st.paused; G.st.paused = true; G.modal = 'pause'; G.hud.dirty = true; };
G.closePause = () => { if (G.st) G.st.paused = !!G.pausedBefore; G.modal = null; G.modalBack = null; G.hud.dirty = true; };
G.reloadMeta = () => { G.meta = meta(); G.snd.setVolume(G.meta.settings.sfx); G.snd.setMusic(G.meta.settings.music); };
G.install = async () => {
  if (!G.installPrompt) { G.hud.toast('Use your browser menu: Install app / Add to Home Screen'); return; }
  G.installPrompt.prompt();
  try { await G.installPrompt.userChoice; } catch {}
  G.installPrompt = null; G.installable = false; G.hud.dirty = true;
};

// The main menu shows a live camp at dusk behind the buttons.
function makeDemo() {
  const st = newGame({ seed: 0x5eed, name: 'Demo', dayLen: 10 });
  st.time = 1150; st.alerts = [];
  api.autoMan(st);
  return st;
}

// ------------------------------------------------------------ game over bookkeeping
function onOver(st) {
  const o = st.over;
  if (o.metaDone) return;
  o.metaDone = true;
  const m = G.meta;
  m.lp += o.legacy || 0; m.runs++;
  m.best.score = Math.max(m.best.score, o.score || 0); m.best.days = Math.max(m.best.days, o.days || 0);
  if (st.dailyKey) m.dailyDone[st.dailyKey] = Math.max(m.dailyDone[st.dailyKey] || 0, o.score || 0);
  saveMeta(m);
  deleteSave();
  G.snd.play('boss', 0.6);
  G.hud.dirty = true;
}

// ------------------------------------------------------------ sound routing
function routeSound(st, arenaId) {
  if (!st.sfx.length) return;
  const viewing = G.where === 'world' ? null : arenaId;
  const c = viewing ? G.view.cam(st, st.arenas[viewing] || st.arenas.base) : null;
  for (const s of st.sfx) {
    if (s.arena === 'ui') { G.snd.play(s.k, s.vol); continue; }
    if (!c || s.arena !== viewing) { // off-screen arena: only the important stuff, quietly
      if (['siren', 'radio', 'boss', 'scream', 'boom'].includes(s.k)) G.snd.play(s.k, s.vol * 0.35);
      continue;
    }
    const sx = (s.x - c.x) * c.z, sy = (s.y - c.y) * c.z;
    const d = Math.hypot(sx, sy) / Math.max(G.view.W, G.view.H);
    const v = s.vol * Math.max(0.08, Math.min(1, 1.15 - d * 1.3)) * Math.min(1, 0.55 + c.z * 0.45);
    G.snd.play(s.k, v, Math.max(-0.8, Math.min(0.8, sx / (G.view.W / 2))));
    if ((s.k === 'boom' || s.k === 'boss') && d < 0.6 && G.meta.settings.shake) G.shake = Math.max(G.shake, s.k === 'boss' ? 10 : 6 * (1 - d));
  }
  st.sfx.length = 0;
}

// ------------------------------------------------------------ layout
function resize() {
  const w = innerWidth, h = innerHeight;
  G.view.resize(w, h); G.wv.resize(w, h);
  const s = Math.max(0.78, Math.min(1.35, Math.min(w / 1280, h / 720)));
  const ui = $('ui');
  ui.classList.toggle('compact', w / s < 1220 || h / s < 640);
  ui.style.setProperty('--s', s); ui.style.width = w / s + 'px'; ui.style.height = h / s + 'px';
  document.documentElement.style.setProperty('--s', s);
  G.uiScale = s;
  G.hud.dirty = true;
}
addEventListener('resize', resize);
resize();

// ------------------------------------------------------------ main loop
let last = performance.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, Math.max(0, (now - last) / 1000)); last = now;
  const t = G.t = now / 1000;
  try {
    if (G.screen === 'game' && G.st) {
      const st = G.st;
      if (!G.hud.blocking()) tick(st, dt);
      if (st.over && st.over.score != null) onOver(st);
      if (G.where === 'raid' && !raidArena(st)) G.setWhere('base');
      if (st.flags.save) { st.flags.save = false; G.save(); }
      else if (!st.over && now - G.lastSave > AUTOSAVE * 1000) G.save();
      const A = G.hud.arena();
      routeSound(st, A ? A.id : 'base');
      G.input.frame(dt);
      if (G.where === 'world') G.wv.draw(st, G.ui, t);
      else drawArena(st, A, t, dt);
      G.snd.ambience(G.where === 'world' ? 0.3 : darkness(st), !!(st.night && st.night.active && st.night.bm) || isBloodMoon(dayOf(st)) && darkness(st) > 0.5);
    } else {
      if (!G.demo) G.demo = makeDemo();
      const d = G.demo;
      tick(d, dt);
      d.sfx.length = 0;
      if (d.report || d.eventQueue.length || d.over) G.demo = makeDemo();
      const A = d.arenas.base, c = G.view.cam(d, A), f = d.base.fence;
      c.z = Math.max(0.7, G.view.fitZoom(d) * 1.25);
      c.x = ((f.x0 + f.x1) / 2 + 0.5) * 32 + Math.sin(t * 0.05) * 140 - G.view.W * 0.12 / c.z;
      c.y = ((f.y0 + f.y1) / 2 + 0.5) * 32 + Math.cos(t * 0.04) * 60;
      G.view.draw(d, A, { sel: new Set(), plates: false }, t);
      G.snd.ambience(darkness(d), false);
    }
  } catch (e) {
    console.error(e);
    if (!G.lastErr || now - G.lastErr > 5000) { G.lastErr = now; G.hud.toast('Error: ' + e.message); }
  }
  G.hud.render();
}

// ------------------------------------------------------------ persistence hooks
document.addEventListener('visibilitychange', () => { if (document.hidden && G.screen === 'game' && G.st && !G.st.over) G.save(); });
addEventListener('pagehide', () => { if (G.screen === 'game' && G.st && !G.st.over) G.save(); });

// ------------------------------------------------------------ PWA
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); G.installPrompt = e; G.installable = true; G.hud.dirty = true; });
addEventListener('appinstalled', () => { G.installPrompt = null; G.installable = false; G.hud.dirty = true; });
if ('serviceWorker' in navigator && location.protocol.startsWith('http') && !/[?&]nosw/.test(location.search)) {
  addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch((e) => console.warn('service worker', e)));
}

function drawArena(st, A, t, dt) {
  if (!A) return;
  let ox = 0, oy = 0;
  const c = G.view.cam(st, A);
  if (G.shake > 0.2) { ox = (Math.random() - 0.5) * G.shake / c.z; oy = (Math.random() - 0.5) * G.shake / c.z; c.x += ox; c.y += oy; }
  G.shake = Math.max(0, G.shake - dt * 30);
  G.view.draw(st, A, G.ui, t);
  c.x -= ox; c.y -= oy;
}

// ------------------------------------------------------------ boot
G.toMenu();
requestAnimationFrame(frame);
void BASE_WX; void BASE_WY; void clearBuildingCache;
