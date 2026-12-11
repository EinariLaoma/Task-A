// Fully procedural sound: no audio files, everything is synthesized with WebAudio.
let ctx = null, master, sfxBus, ambBus, reverb, reverbSend;
let rainGain, rainFilter, droneGain, droneFilter, heartTimer = 0, tension = 0;
const buffers = {};

function noiseBuffer(sec, type = 'white') {
  const len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0);
  let last = 0, b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (type === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; }
    else if (type === 'pink') { b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048; d[i] = (b0 + b1 + b2 + w * 0.05) * 0.9; }
    else d[i] = w;
  }
  return b;
}
function impulse(sec, decay) {
  const len = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
  return b;
}

export const Audio = {
  ready: false,
  init() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.connect(master);
    ambBus = ctx.createGain(); ambBus.gain.value = 0; ambBus.connect(master);
    reverb = ctx.createConvolver(); reverb.buffer = impulse(3.2, 2.6); reverb.connect(master);
    reverbSend = ctx.createGain(); reverbSend.gain.value = 0.55; reverbSend.connect(reverb);
    buffers.white = noiseBuffer(2); buffers.pink = noiseBuffer(4, 'pink'); buffers.brown = noiseBuffer(4, 'brown');
    // Rain bed: two layers of looped noise, one hissy, one heavy.
    const mk = (buf, type, f, q, g) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const gn = ctx.createGain(); gn.gain.value = g; s.connect(fl); fl.connect(gn); gn.connect(ambBus); s.start(); return [fl, gn]; };
    [rainFilter, rainGain] = mk(buffers.pink, 'lowpass', 5200, 0.3, 0.5);
    mk(buffers.white, 'highpass', 6000, 0.2, 0.05);
    mk(buffers.brown, 'lowpass', 300, 0.5, 0.35);
    // Tension drone
    droneGain = ctx.createGain(); droneGain.gain.value = 0.0; droneFilter = ctx.createBiquadFilter(); droneFilter.type = 'lowpass'; droneFilter.frequency.value = 180;
    droneFilter.connect(droneGain); droneGain.connect(master);
    [43.65, 44.2, 65.4].forEach(f => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; const g = ctx.createGain(); g.gain.value = 0.12; o.connect(g); g.connect(droneFilter); o.start(); });
    this.ready = true;
  },
  setVolume(v) { if (master) master.gain.value = v; },
  resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); },
  setAmbience(v, t = 2) { if (!ctx) return; ambBus.gain.setTargetAtTime(v, ctx.currentTime, t / 3); },
  setMuffled(on) { if (!ctx) return; rainFilter.frequency.setTargetAtTime(on ? 900 : 5200, ctx.currentTime, 0.4); },
  setTension(v) { tension = v; if (!ctx) return; droneGain.gain.setTargetAtTime(0.02 + v * 0.22, ctx.currentTime, 0.5); droneFilter.frequency.setTargetAtTime(120 + v * 500, ctx.currentTime, 0.5); },
  update(dt) {
    if (!ctx) return;
    if (tension > 0.35) { heartTimer -= dt; if (heartTimer <= 0) { heartTimer = 1.15 - tension * 0.55; this.heartbeat(0.25 + tension * 0.5); } }
  },
  _env(node, t0, a, peak, d) { node.gain.setValueAtTime(0.0001, t0); node.gain.exponentialRampToValueAtTime(peak, t0 + a); node.gain.exponentialRampToValueAtTime(0.0001, t0 + a + d); },
  _noise(buf, type, f, q, peak, a, d, wet = 0, delay = 0, pan = 0) {
    if (!ctx) return; const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource(); s.buffer = buffers[buf]; s.playbackRate.value = 0.8 + Math.random() * 0.4;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = ctx.createGain(); this._env(g, t, a, peak, d);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    s.connect(fl); fl.connect(g);
    if (p) { p.pan.value = pan; g.connect(p); p.connect(sfxBus); if (wet) { const w = ctx.createGain(); w.gain.value = wet; p.connect(w); w.connect(reverbSend); } }
    else { g.connect(sfxBus); }
    s.start(t, Math.random() * 1.5); s.stop(t + a + d + 0.1);
  },
  _tone(type, f0, f1, peak, a, d, wet = 0, delay = 0) {
    if (!ctx) return; const t = ctx.currentTime + delay;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    const g = ctx.createGain(); this._env(g, t, a, peak, d); o.connect(g); g.connect(sfxBus);
    if (wet) { const w = ctx.createGain(); w.gain.value = wet; g.connect(w); w.connect(reverbSend); }
    o.start(t); o.stop(t + a + d + 0.05);
  },
  step(surface = 'mud', loud = 1) {
    const v = 0.08 * loud;
    if (surface === 'stone') this._noise('white', 'bandpass', 1800 + Math.random() * 600, 1.2, v * 1.2, 0.005, 0.09);
    else if (surface === 'wood') { this._noise('white', 'bandpass', 700, 2, v * 1.3, 0.004, 0.08); this._tone('sine', 140, 90, v * 0.6, 0.004, 0.08); }
    else { this._noise('pink', 'lowpass', 900 + Math.random() * 500, 1, v * 1.6, 0.01, 0.16); this._noise('white', 'bandpass', 2600, 3, v * 0.35, 0.02, 0.12); }
  },
  shot(dist = 0) {
    const near = dist < 1; const atten = near ? 1 : Math.max(0.12, 1 - dist / 90);
    if (near) { this._noise('white', 'lowpass', 9000, 0.3, 0.9, 0.001, 0.18, 0.9); this._tone('sine', 120, 38, 0.9, 0.001, 0.35); }
    else this._noise('white', 'lowpass', 1600, 0.4, 0.5 * atten, 0.002, 0.3, 1.0);
    this._noise('brown', 'lowpass', 400, 0.5, 0.6 * atten, 0.02, 2.4, 1.2, 0.05);
  },
  distantShot() { const pan = Math.random() * 2 - 1; this._noise('white', 'lowpass', 900, 0.5, 0.12, 0.002, 0.25, 1.5, 0, pan); this._noise('brown', 'lowpass', 220, 0.5, 0.18, 0.05, 2.0, 1.0, 0.08, pan); },
  artillery() { this._noise('brown', 'lowpass', 120, 0.6, 0.5, 0.15, 3.5, 1.0); },
  thunder(delay = 0) { this._noise('brown', 'lowpass', 160, 0.7, 0.9, 0.25 + Math.random() * 0.3, 4.5, 0.8, delay); this._noise('pink', 'lowpass', 600, 0.4, 0.25, 0.05, 1.2, 0.6, delay); },
  click() { this._noise('white', 'bandpass', 3800, 6, 0.25, 0.001, 0.04); },
  lever(down = true) { this._noise('white', 'bandpass', down ? 1400 : 2200, 5, 0.3, 0.002, 0.07); this._tone('triangle', down ? 600 : 900, down ? 300 : 500, 0.06, 0.002, 0.05); },
  shell() { this._tone('sine', 3200, 2400, 0.05, 0.001, 0.2, 0, 0.35); this._tone('sine', 2900, 2500, 0.04, 0.001, 0.15, 0, 0.5); },
  insert() { this._noise('white', 'bandpass', 2600, 4, 0.18, 0.002, 0.05); this._tone('sine', 1800, 1500, 0.04, 0.001, 0.06); },
  whistle(pan = 0) { // police/army whistle: two detuned sines with trill
    if (!ctx) return; const t = ctx.currentTime;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.14, t + 0.05); g.gain.setValueAtTime(0.14, t + 0.9); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; const lfo = ctx.createOscillator(); lfo.frequency.value = 28; const lg = ctx.createGain(); lg.gain.value = 60; lfo.connect(lg);
    [2600, 2680].forEach(f => { const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f; lg.connect(o.frequency); o.connect(g); o.start(t); o.stop(t + 1.2); });
    lfo.start(t); lfo.stop(t + 1.2);
    if (p) { p.pan.value = pan; g.connect(p); p.connect(sfxBus); } else g.connect(sfxBus);
    const w = ctx.createGain(); w.gain.value = 0.5; g.connect(w); w.connect(reverbSend);
  },
  hurt() { this._noise('brown', 'lowpass', 300, 1, 0.8, 0.002, 0.4); this._tone('sine', 90, 40, 0.5, 0.002, 0.5); },
  heartbeat(v = 0.5) { this._tone('sine', 62, 40, 0.5 * v, 0.01, 0.12); this._tone('sine', 58, 38, 0.38 * v, 0.01, 0.14, 0, 0.22); },
  bell(delay = 0) {
    if (!ctx) return; const t = ctx.currentTime + delay; const base = 196;
    [[0.5, 0.5, 6], [1, 0.6, 5], [1.19, 0.35, 4], [1.5, 0.3, 3.5], [2, 0.25, 3], [2.74, 0.15, 2], [3.0, 0.12, 2], [4.07, 0.08, 1.4]].forEach(([r, a, d]) => {
      const o = ctx.createOscillator(); o.frequency.value = base * r * (1 + (Math.random() - 0.5) * 0.004); const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(a * 0.35, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + d * 1.5);
      o.connect(g); g.connect(sfxBus); const w = ctx.createGain(); w.gain.value = 0.7; g.connect(w); w.connect(reverbSend); o.start(t); o.stop(t + d * 1.6);
    });
  },
  paper() { this._noise('white', 'highpass', 3000, 0.5, 0.12, 0.02, 0.25); this._noise('white', 'bandpass', 5000, 1, 0.06, 0.05, 0.3, 0, 0.15); },
  pickup() { this._noise('white', 'bandpass', 2400, 4, 0.15, 0.002, 0.06); this._tone('sine', 880, 870, 0.03, 0.01, 0.2); },
  shout(pan = 0, far = true) { // muffled voice-like formant bursts
    if (!ctx) return; const t0 = ctx.currentTime; const n = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      const t = t0 + i * (0.18 + Math.random() * 0.12); const o = ctx.createOscillator(); o.type = 'sawtooth'; const f = 140 + Math.random() * 60; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * (0.8 + Math.random() * 0.4), t + 0.2);
      const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 500 + Math.random() * 400; f1.Q.value = 4; const f2 = ctx.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = far ? 900 : 2200;
      const g = ctx.createGain(); this._env(g, t, 0.03, far ? 0.06 : 0.12, 0.18); o.connect(f1); f1.connect(f2); f2.connect(g);
      const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null; if (p) { p.pan.value = pan; g.connect(p); p.connect(sfxBus); } else g.connect(sfxBus);
      const w = ctx.createGain(); w.gain.value = 0.9; g.connect(w); w.connect(reverbSend); o.start(t); o.stop(t + 0.3);
    }
  },
  drip() { this._tone('sine', 1400 + Math.random() * 900, 700, 0.025, 0.001, 0.08, 0.3); },
};

// ======================================================================================
// Weapon & impact sound design: buffers synthesised once at init, then played with
// per-shot pitch/gain variation, stereo position, distance filtering and a village echo.
// ======================================================================================
const SB = {};
let echoIn = null;
function synth(sec, fn, ch = 1) {
  const sr = ctx.sampleRate, n = Math.floor(sr * sec), b = ctx.createBuffer(ch, n, sr);
  for (let c = 0; c < ch; c++) { const d = b.getChannelData(c); fn(d, sr, c); }
  return b;
}
// simple one-pole filters / helpers for offline synthesis
const lp = (d, sr, f) => { const a = Math.exp(-2 * Math.PI * f / sr); let y = 0; for (let i = 0; i < d.length; i++) { y = (1 - a) * d[i] + a * y; d[i] = y; } };
const hp = (d, sr, f) => { const a = Math.exp(-2 * Math.PI * f / sr); let y = 0, x0 = 0; for (let i = 0; i < d.length; i++) { const x = d[i]; y = a * (y + x - x0); x0 = x; d[i] = y; } };
const norm = (d, peak = 0.95) => { let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); if (m > 0) for (let i = 0; i < d.length; i++) d[i] *= peak / m; };
const rnd = () => Math.random() * 2 - 1;
function buildSfx() {
  // rifle: supersonic crack + muzzle blast body + sub thump; soft-clipped
  SB.rifle = synth(0.9, (d, sr) => {
    for (let i = 0; i < d.length; i++) {
      const t = i / sr;
      const crack = rnd() * Math.exp(-t * 900) * 1.4;
      const body = rnd() * Math.exp(-t * 38) * (1 - Math.exp(-t * 3000));
      const thump = Math.sin(2 * Math.PI * (55 + 140 * Math.exp(-t * 30)) * t) * Math.exp(-t * 14) * 1.3;
      const ring = Math.sin(2 * Math.PI * 1830 * t) * Math.exp(-t * 60) * 0.12;
      d[i] = crack + body * 0.9 + thump + ring;
    }
    const b = Float32Array.from(d); lp(b, sr, 3200); for (let i = 0; i < d.length; i++) d[i] = d[i] * 0.35 + b[i] * 0.9;
    for (let i = 0; i < d.length; i++) d[i] = Math.tanh(d[i] * 2.2);
    norm(d);
  });
  // distant rifle: low rolling boom
  SB.rifleFar = synth(1.6, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = rnd() * Math.exp(-t * 6) * (1 - Math.exp(-t * 400)) + Math.sin(2 * Math.PI * 48 * t) * Math.exp(-t * 5) * 0.6; } lp(d, sr, 700); lp(d, sr, 900); norm(d, 0.8); });
  SB.pistol = synth(0.5, (d, sr) => {
    for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = rnd() * Math.exp(-t * 1200) * 1.2 + rnd() * Math.exp(-t * 55) * 0.8 + Math.sin(2 * Math.PI * (90 + 200 * Math.exp(-t * 40)) * t) * Math.exp(-t * 22) * 0.9 + Math.sin(2 * Math.PI * 2600 * t) * Math.exp(-t * 90) * 0.15; }
    const b = Float32Array.from(d); lp(b, sr, 4200); for (let i = 0; i < d.length; i++) d[i] = Math.tanh((d[i] * 0.3 + b[i]) * 2.0); norm(d);
  });
  // metallic clicks: a few damped resonances excited by a noise tick
  const metal = (sec, freqs, decay, noiseAmt = 0.6, ticks = [0]) => synth(sec, (d, sr) => {
    for (const t0 of ticks) { const i0 = Math.floor(t0 * sr); for (let i = i0; i < d.length; i++) { const t = (i - i0) / sr; let v = rnd() * Math.exp(-t * 900) * noiseAmt; for (const [f, a] of freqs) v += Math.sin(2 * Math.PI * f * t) * Math.exp(-t * decay) * a; d[i] += v; } }
    hp(d, sr, 300); norm(d, 0.8);
  });
  SB.boltUp = metal(0.16, [[1320, 0.3], [2710, 0.25], [4100, 0.15]], 55, 0.9);
  SB.boltBack = synth(0.24, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; const slide = t < 0.16 ? rnd() * 0.35 * (0.6 + 0.4 * Math.sin(t * 900)) : 0; const stop = t > 0.15 ? (rnd() * Math.exp(-(t - 0.15) * 700) + Math.sin(2 * Math.PI * 2100 * (t - 0.15)) * Math.exp(-(t - 0.15) * 70) * 0.5) : 0; d[i] = slide + stop; } hp(d, sr, 900); norm(d, 0.8); });
  SB.boltFwd = synth(0.2, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; const slide = t < 0.11 ? rnd() * 0.3 : 0; const stop = t > 0.1 ? (rnd() * Math.exp(-(t - 0.1) * 500) * 1.2 + Math.sin(2 * Math.PI * 1500 * (t - 0.1)) * Math.exp(-(t - 0.1) * 60) * 0.6) : 0; d[i] = slide + stop; } hp(d, sr, 600); norm(d, 0.85); });
  SB.boltDown = metal(0.14, [[980, 0.4], [2300, 0.3]], 70, 1.0);
  SB.clipIn = metal(0.3, [[1700, 0.3], [3200, 0.25], [5100, 0.12]], 30, 0.8, [0, 0.04]);
  SB.press = synth(0.35, (d, sr) => { for (const t0 of [0, 0.06, 0.12, 0.17, 0.22]) { const i0 = Math.floor(t0 * sr); for (let i = i0; i < d.length; i++) { const t = (i - i0) / sr; d[i] += rnd() * Math.exp(-t * 600) * 0.7 + Math.sin(2 * Math.PI * 2400 * t) * Math.exp(-t * 80) * 0.2; } } hp(d, sr, 700); norm(d, 0.7); });
  SB.dry = metal(0.08, [[3100, 0.3], [5200, 0.2]], 120, 1.2);
  SB.toggle = metal(0.12, [[1900, 0.3], [3400, 0.2]], 60, 1.0);
  SB.magOut = metal(0.12, [[1200, 0.3], [2500, 0.2]], 80, 0.9);
  SB.magIn = metal(0.2, [[900, 0.35], [2100, 0.25]], 60, 1.1, [0, 0.07]);
  // brass casing tinkle on stone / dull on mud
  SB.shellStone = synth(0.6, (d, sr) => { for (const [t0, a] of [[0, 1], [0.13, 0.6], [0.24, 0.35], [0.31, 0.2]]) { const i0 = Math.floor(t0 * sr); for (let i = i0; i < d.length; i++) { const t = (i - i0) / sr; d[i] += a * (Math.sin(2 * Math.PI * 3150 * t) * 0.5 + Math.sin(2 * Math.PI * 5420 * t) * 0.35 + Math.sin(2 * Math.PI * 7890 * t) * 0.2) * Math.exp(-t * 40); } } norm(d, 0.5); });
  SB.shellMud = synth(0.2, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = rnd() * Math.exp(-t * 60) * 0.6 + Math.sin(2 * Math.PI * 180 * t) * Math.exp(-t * 40); } lp(d, sr, 900); norm(d, 0.4); });
  // impacts
  SB.hitStone = synth(0.25, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = rnd() * Math.exp(-t * 90) + Math.sin(2 * Math.PI * 1100 * t) * Math.exp(-t * 50) * 0.3; } hp(d, sr, 500); norm(d, 0.8); });
  SB.hitWood = synth(0.25, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = rnd() * Math.exp(-t * 120) * 0.7 + Math.sin(2 * Math.PI * 420 * t) * Math.exp(-t * 30) * 0.6 + Math.sin(2 * Math.PI * 760 * t) * Math.exp(-t * 45) * 0.3; } norm(d, 0.8); });
  SB.hitMud = synth(0.3, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = rnd() * Math.exp(-t * 40) * 0.8 + Math.sin(2 * Math.PI * 95 * t) * Math.exp(-t * 25); } lp(d, sr, 1200); norm(d, 0.8); });
  SB.hitFlesh = synth(0.3, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = Math.sin(2 * Math.PI * (120 - 60 * t) * t) * Math.exp(-t * 28) + rnd() * Math.exp(-t * 70) * 0.5; } lp(d, sr, 1600); norm(d, 0.9); });
  SB.helmet = synth(0.9, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = (Math.sin(2 * Math.PI * 860 * t) * 0.6 + Math.sin(2 * Math.PI * 1517 * t) * 0.4 + Math.sin(2 * Math.PI * 2391 * t) * 0.3 + Math.sin(2 * Math.PI * 3610 * t) * 0.15) * Math.exp(-t * 7) + rnd() * Math.exp(-t * 300) * 0.8; } norm(d, 0.7); });
  SB.ricochet = synth(0.6, (d, sr) => { let ph = 0; for (let i = 0; i < d.length; i++) { const t = i / sr; const f = 2600 * Math.exp(-t * 2.2) + 600 + Math.sin(t * 90) * 60; ph += 2 * Math.PI * f / sr; d[i] = Math.sin(ph) * Math.exp(-t * 5) * (1 - Math.exp(-t * 200)) * 0.6 + rnd() * Math.exp(-t * 200) * 0.5; } norm(d, 0.6); });
  // supersonic crack of a bullet passing close, plus the whizz
  SB.crack = synth(0.4, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = rnd() * Math.exp(-t * 1500) * 1.5 + rnd() * Math.exp(-t * 18) * 0.25 * Math.sin(Math.min(1, t * 40) * Math.PI); } hp(d, sr, 1200); norm(d, 0.9); });
  SB.stab = synth(0.3, (d, sr) => { for (let i = 0; i < d.length; i++) { const t = i / sr; d[i] = rnd() * Math.exp(-t * 25) * 0.4 * (t < 0.08 ? t / 0.08 : 1) + Math.sin(2 * Math.PI * 140 * t) * Math.exp(-t * 30) * (t > 0.08 ? 1 : 0); } lp(d, sr, 2000); norm(d, 0.8); });
}
function playBuf(name, { gain = 1, pan = 0, rate = 1, wet = 0, delay = 0, lowpass = 0, echo = 0 } = {}) {
  if (!ctx || !SB[name]) return;
  const t = ctx.currentTime + delay;
  const s = ctx.createBufferSource(); s.buffer = SB[name]; s.playbackRate.value = rate;
  let node = s;
  if (lowpass) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lowpass; node.connect(f); node = f; }
  const g = ctx.createGain(); g.gain.value = gain; node.connect(g);
  let out = g;
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); out = p; }
  out.connect(sfxBus);
  if (wet) { const w = ctx.createGain(); w.gain.value = wet; out.connect(w); w.connect(reverbSend); }
  if (echo && echoIn) { const e = ctx.createGain(); e.gain.value = echo; out.connect(e); e.connect(echoIn); }
  s.start(t);
}
const _init = Audio.init.bind(Audio);
Object.assign(Audio, {
  init() {
    const first = !ctx; _init(); if (!ctx || !first) return;
    buildSfx();
    // village slapback: two filtered delay taps feeding the reverb
    echoIn = ctx.createGain(); const taps = [[0.19, 0.45, 1800], [0.33, 0.3, 1200], [0.52, 0.18, 800]];
    for (const [dl, g, f] of taps) { const d = ctx.createDelay(1); d.delayTime.value = dl; const fl = ctx.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = f; const gn = ctx.createGain(); gn.gain.value = g; echoIn.connect(d); d.connect(fl); fl.connect(gn); gn.connect(sfxBus); gn.connect(reverbSend); }
  },
  sfx: playBuf,
  gunshot(kind = 'rifle', dist = 0, pan = 0) {
    if (dist < 2) { playBuf(kind, { gain: kind === 'rifle' ? 1.0 : 0.8, rate: 0.96 + Math.random() * 0.08, wet: 0.6, echo: 0.9 }); return; }
    const k = Math.max(0.08, 1 - dist / 110);
    playBuf(kind, { gain: 0.55 * k, pan, rate: 0.95 + Math.random() * 0.06, lowpass: 900 + 7000 * k * k, wet: 1.0, echo: 0.7 });
    playBuf('rifleFar', { gain: 0.5 * (1 - k * 0.5), pan, delay: dist / 343 * 0.3, wet: 0.8 });
  },
  impact(surface, dist = 5, pan = 0) {
    const g = Math.max(0.05, 1 - dist / 40) * 0.5;
    const name = surface === 'flesh' ? 'hitFlesh' : surface === 'wood' ? 'hitWood' : surface === 'ground' || surface === 'mud' || surface === 'foliage' ? 'hitMud' : 'hitStone';
    playBuf(name, { gain: g * (surface === 'flesh' ? 1.6 : 1), pan, rate: 0.9 + Math.random() * 0.2, wet: 0.3 });
    if ((surface === 'stone' || surface === 'metal') && Math.random() < 0.35) playBuf('ricochet', { gain: g * 0.8, pan, rate: 0.85 + Math.random() * 0.3, wet: 0.5, delay: 0.02 });
  },
  shellDrop(surface = 'mud', delay = 0.4) { playBuf(surface === 'stone' || surface === 'wood' ? 'shellStone' : 'shellMud', { gain: 0.5, rate: 0.9 + Math.random() * 0.2, delay, pan: 0.3 }); },
  nearMiss(pan = 0) { playBuf('crack', { gain: 0.7, pan, rate: 0.9 + Math.random() * 0.2, wet: 0.2 }); },
});
