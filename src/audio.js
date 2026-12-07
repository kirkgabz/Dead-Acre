// Procedural sound: every effect is synthesised with Web Audio, no audio files.
export class Sound {
  constructor() { this.ctx = null; this.vol = 0.8; this.music = 0.5; this.last = new Map(); this.amb = null; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.vol; this.master.connect(c.destination);
    this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -14; this.comp.ratio.value = 6; this.comp.connect(this.master);
    const len = c.sampleRate * 2, b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = b;
    this.startAmbience();
  }
  setVolume(v) { this.vol = v; if (this.master) this.master.gain.value = v; }
  setMusic(v) { this.music = v; if (this.amb) this.amb.out.gain.value = 0.25 * v; }
  // ------------------------------------------------------------ building blocks
  noise(t, dur, { type = 'bandpass', f = 1000, q = 1, f2 = null, g = 0.5, a = 0.002, out = this.comp, pan = 0 } = {}) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.setValueAtTime(f, t); fl.Q.value = q; if (f2) fl.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(g, t + a); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl); fl.connect(gn); this.route(gn, pan, out);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  tone(t, dur, { type = 'sine', f = 220, f2 = null, g = 0.3, a = 0.005, vib = 0, out = this.comp, pan = 0, lp = 0 } = {}) {
    const c = this.ctx, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    let node = o;
    if (vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = vib; lg.gain.value = f * 0.06; l.connect(lg); lg.connect(o.frequency); l.start(t); l.stop(t + dur); }
    if (lp) { const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = lp; o.connect(fl); node = fl; }
    const gn = c.createGain(); gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(g, t + a); gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    node.connect(gn); this.route(gn, pan, out);
    o.start(t); o.stop(t + dur + 0.05);
  }
  route(node, pan, out) { if (pan && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); node.connect(p); p.connect(out); } else node.connect(out); }
  // ------------------------------------------------------------ effects
  // k: effect name, v: 0..1 volume (distance already applied), pan -1..1
  play(k, v = 1, pan = 0) {
    if (!this.ctx || this.ctx.state !== 'running' || v < 0.03) return;
    const now = this.ctx.currentTime, gap = GAP[k] ?? 0.05, l = this.last.get(k) || 0;
    if (now - l < gap) return;
    this.last.set(k, now);
    const t = now + 0.005, o = { pan };
    const g = (x) => x * v;
    switch (k) {
      case 'pistol': this.noise(t, 0.12, { f: 2200, q: 0.8, g: g(0.5), ...o }); this.tone(t, 0.08, { f: 180, f2: 60, g: g(0.4), ...o }); break;
      case 'rifle': this.noise(t, 0.22, { f: 1400, q: 0.6, g: g(0.6), ...o }); this.tone(t, 0.12, { f: 140, f2: 45, g: g(0.5), ...o }); break;
      case 'smg': this.noise(t, 0.08, { f: 2600, q: 1, g: g(0.4), ...o }); break;
      case 'lmg': this.noise(t, 0.12, { f: 1200, q: 0.7, g: g(0.5), ...o }); this.tone(t, 0.07, { f: 120, f2: 50, g: g(0.4), ...o }); break;
      case 'turret': this.noise(t, 0.07, { f: 3200, q: 1.5, g: g(0.35), ...o }); break;
      case 'sniper': this.noise(t, 0.55, { type: 'lowpass', f: 3000, f2: 400, g: g(0.75), ...o }); this.tone(t, 0.25, { f: 110, f2: 35, g: g(0.6), ...o }); break;
      case 'shotgun': this.noise(t, 0.35, { type: 'lowpass', f: 2400, f2: 300, g: g(0.8), ...o }); this.tone(t, 0.16, { f: 90, f2: 40, g: g(0.6), ...o }); break;
      case 'bow': this.noise(t, 0.16, { f: 900, f2: 3000, q: 2, g: g(0.25), ...o }); this.tone(t, 0.05, { type: 'triangle', f: 320, f2: 160, g: g(0.2), ...o }); break;
      case 'flame': this.noise(t, 0.3, { type: 'lowpass', f: 900, g: g(0.35), a: 0.03, ...o }); break;
      case 'melee': this.tone(t, 0.12, { f: 140, f2: 55, g: g(0.6), ...o }); this.noise(t, 0.05, { f: 1800, g: g(0.3), ...o }); break;
      case 'boom': this.noise(t, 1.3, { type: 'lowpass', f: 1600, f2: 80, g: g(1), a: 0.004, ...o }); this.tone(t, 0.8, { f: 70, f2: 28, g: g(0.9), ...o }); break;
      case 'die': this.tone(t, 0.5, { type: 'sawtooth', f: 150 + Math.random() * 40, f2: 60, g: g(0.18), lp: 700, ...o }); break;
      case 'groan': this.tone(t, 0.9, { type: 'sawtooth', f: 85 + Math.random() * 50, f2: 70, g: g(0.14), vib: 5, lp: 500, a: 0.15, ...o }); break;
      case 'bite': this.noise(t, 0.12, { f: 600, q: 2, g: g(0.5), ...o }); this.tone(t, 0.3, { type: 'sawtooth', f: 120, f2: 90, g: g(0.2), lp: 600, ...o }); break;
      case 'smash': this.noise(t, 0.14, { f: 700, q: 1.2, g: g(0.45), ...o }); this.tone(t, 0.06, { type: 'square', f: 90, g: g(0.15), ...o }); break;
      case 'scream': this.tone(t, 1.1, { type: 'sawtooth', f: 520, f2: 1300, g: g(0.28), vib: 11, lp: 2600, a: 0.05, ...o }); break;
      case 'boss': this.tone(t, 2.4, { type: 'sawtooth', f: 55, f2: 38, g: g(0.6), vib: 4, lp: 420, a: 0.3, ...o }); this.noise(t, 2.2, { type: 'lowpass', f: 400, g: g(0.4), a: 0.3, ...o }); break;
      case 'siren': for (let i = 0; i < 3; i++) this.tone(t + i * 1.1, 1.05, { type: 'sawtooth', f: 520, f2: 880, g: g(0.16), lp: 1800, a: 0.2 }); break;
      case 'radio': this.noise(t, 0.6, { f: 2500, q: 3, g: g(0.18), a: 0.05 }); this.tone(t + 0.6, 0.12, { type: 'square', f: 880, g: g(0.08) }); this.tone(t + 0.78, 0.12, { type: 'square', f: 880, g: g(0.08) }); break;
      case 'pop': this.noise(t, 0.3, { type: 'lowpass', f: 700, g: g(0.6), ...o }); this.tone(t, 0.2, { f: 90, f2: 40, g: g(0.4), ...o }); break;
      case 'loot': this.tone(t, 0.18, { type: 'triangle', f: 660, g: g(0.2) }); this.tone(t + 0.09, 0.25, { type: 'triangle', f: 990, g: g(0.18) }); break;
      case 'flare': this.noise(t, 0.8, { f: 3000, q: 0.6, g: g(0.2), a: 0.02, ...o }); break;
      case 'click': this.tone(t, 0.05, { type: 'triangle', f: 900, f2: 600, g: 0.08 }); break;
      case 'build': this.noise(t, 0.08, { f: 900, g: 0.25 }); this.tone(t + 0.1, 0.1, { type: 'square', f: 200, g: 0.06 }); break;
      case 'error': this.tone(t, 0.18, { type: 'square', f: 180, g: 0.06 }); break;
      case 'good': this.tone(t, 0.15, { type: 'triangle', f: 523, g: 0.12 }); this.tone(t + 0.12, 0.25, { type: 'triangle', f: 784, g: 0.12 }); break;
      case 'bad': this.tone(t, 0.35, { type: 'sawtooth', f: 220, f2: 140, g: 0.07, lp: 900 }); break;
    }
  }
  // wind by day, a low drone and crickets at night; level follows darkness
  startAmbience() {
    const c = this.ctx, out = c.createGain(); out.gain.value = 0.25 * this.music; out.connect(this.master);
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true;
    const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 420;
    const wg = c.createGain(); wg.gain.value = 0.25; s.connect(f); f.connect(wg); wg.connect(out); s.start();
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = 0.07; lg.gain.value = 180; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
    const d1 = c.createOscillator(), d2 = c.createOscillator(), dg = c.createGain(); d1.type = 'sine'; d1.frequency.value = 55; d2.type = 'sine'; d2.frequency.value = 55.6; dg.gain.value = 0; d1.connect(dg); d2.connect(dg); dg.connect(out); d1.start(); d2.start();
    this.amb = { out, wind: wg, drone: dg };
  }
  ambience(dark, bm) {
    if (!this.amb) return;
    const t = this.ctx.currentTime;
    this.amb.wind.gain.setTargetAtTime(0.28 - dark * 0.12, t, 1.5);
    this.amb.drone.gain.setTargetAtTime(dark * (bm ? 0.22 : 0.09), t, 2);
  }
}
const GAP = { pistol: 0.05, rifle: 0.06, smg: 0.05, lmg: 0.05, turret: 0.08, sniper: 0.15, shotgun: 0.12, bow: 0.1, flame: 0.2, melee: 0.08, boom: 0.15, die: 0.12, groan: 0.5, bite: 0.15, smash: 0.12, scream: 0.6, boss: 3, siren: 4, radio: 2, pop: 0.2, loot: 0.15, flare: 0.5, click: 0.03 };
