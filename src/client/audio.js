// All audio is synthesised at runtime with WebAudio: no recorded or third-party sounds. Spatial
// sounds go through HRTF panners and a generated convolution reverb sized to the environment.
// Music is a layered, intensity-driven score (drone, pulse, strings, percussion) that follows
// sim.intensity. Event names match the sim's emit() calls.
const MAT_TONE = { 1: 'wood', 2: 'carpet', 3: 'tile', 4: 'concrete', 5: 'metal', 6: 'grass', 11: 'glass', 15: 'dirt' };
export class Audio {
  constructor() { this.ctx = null; this.vol = { master: .9, sfx: 1, music: .55, voice: 1 }; this.voices = 0; this.lastBark = new Map(); }
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return; const c = this.ctx = new A();
    this.master = c.createGain(); this.master.connect(c.destination); this.comp = c.createDynamicsCompressor(); this.comp.threshold.value = -16; this.comp.ratio.value = 4; this.comp.connect(this.master);
    this.sfx = c.createGain(); this.sfx.connect(this.comp); this.musicBus = c.createGain(); this.musicBus.connect(this.comp); this.ui = c.createGain(); this.ui.connect(this.comp);
    this.verb = c.createConvolver(); this.verbGain = c.createGain(); this.verbGain.gain.value = .3; this.verb.connect(this.verbGain); this.verbGain.connect(this.comp); this.setRoom(1.4, .3);
    this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.brown = c.createBuffer(1, c.sampleRate * 4, c.sampleRate); const b = this.brown.getChannelData(0); let l = 0; for (let i = 0; i < b.length; i++) { l = (l + .02 * (Math.random() * 2 - 1)) / 1.02; b[i] = l * 3.5; }
    this.applyVol(); this.startMusic();
  }
  applyVol() { if (!this.ctx) return; this.master.gain.value = this.vol.master; this.sfx.gain.value = this.vol.sfx; this.musicBus.gain.value = this.vol.music; this.ui.gain.value = this.vol.sfx * .7; }
  setRoom(len, wet) { if (!this.ctx) return; const c = this.ctx, n = Math.floor(c.sampleRate * len), ir = c.createBuffer(2, n, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3.2) * (i < 40 ? i / 40 : 1); } this.verb.buffer = ir; this.verbGain.gain.value = wet; }
  // environment presets: outdoor dry, interiors wetter
  setEnv(kind) { const P = { outdoor: [.9, .12], interior: [1.4, .32], large: [2.6, .38], hideout: [1.0, .22], forest: [1.2, .16] }[kind] || [1.4, .3]; this.setRoom(...P); this.ambience(kind); }
  listener(pos, fwd, up) { if (!this.ctx) return; const L = this.ctx.listener, t = this.ctx.currentTime; if (L.positionX) { L.positionX.setTargetAtTime(pos.x, t, .02); L.positionY.setTargetAtTime(pos.y, t, .02); L.positionZ.setTargetAtTime(pos.z, t, .02); L.forwardX.setTargetAtTime(fwd.x, t, .02); L.forwardY.setTargetAtTime(fwd.y, t, .02); L.forwardZ.setTargetAtTime(fwd.z, t, .02); L.upX.value = up.x; L.upY.value = up.y; L.upZ.value = up.z; } else { L.setPosition(pos.x, pos.y, pos.z); L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z); } this.lp = pos; }
  // output chain for one sound: optional panner + muffling (occlusion) + reverb send
  out(pos, o = {}) {
    const c = this.ctx, g = c.createGain(); g.gain.value = o.gain ?? 1; let head = g;
    if (o.muffle) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; g.connect(f); head = f; }
    if (pos) { const p = c.createPanner(); p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = o.ref || 1.5; p.maxDistance = 80; p.rolloffFactor = o.roll || 1.2; if (p.positionX) { p.positionX.value = pos.x; p.positionY.value = pos.y; p.positionZ.value = pos.z; } else p.setPosition(pos.x, pos.y, pos.z); head.connect(p); p.connect(o.bus || this.sfx); const s = c.createGain(); s.gain.value = o.wet ?? .5; p.connect(s); s.connect(this.verb); }
    else head.connect(o.bus || this.ui);
    return g;
  }
  noise(dst, t0, dur, f0, f1, q = 1, type = 'bandpass', env = [0.002, dur], vol = 1, buf) {
    const c = this.ctx, s = c.createBufferSource(); s.buffer = buf || this.noiseBuf; s.loop = true; const f = c.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(f0, t0); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur); f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + env[0]); g.gain.exponentialRampToValueAtTime(.0008, t0 + env[1]); s.connect(f); f.connect(g); g.connect(dst); s.start(t0, Math.random()); s.stop(t0 + dur + .05);
  }
  tone(dst, t0, dur, f0, f1, type = 'sine', vol = .5, att = .004) {
    const c = this.ctx, o = c.createOscillator(); o.type = type; o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur); const g = c.createGain(); g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + att); g.gain.exponentialRampToValueAtTime(.0008, t0 + dur); o.connect(g); g.connect(dst); o.start(t0); o.stop(t0 + dur + .05);
  }
  // ----- sound library -----
  play(name, pos, o = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return; if (this.voices > 48) return; this.voices++; setTimeout(() => this.voices--, 1500);
    const c = this.ctx, t = c.currentTime + .005, out = this.out(pos, o), r = Math.random;
    switch (name) {
      case 'step': { const m = MAT_TONE[o.mat] || 'concrete', v = o.v ?? .5; const f = { wood: 380, carpet: 260, tile: 1600, concrete: 900, metal: 1300, grass: 2400, glass: 3000, dirt: 600 }[m]; this.noise(out, t, .09, f * (.9 + r() * .2), f * .6, m === 'grass' ? .7 : 1.6, 'bandpass', [.003, .09], v * .7); if (m === 'wood') this.tone(out, t, .07, 120 + r() * 30, 80, 'sine', v * .25); if (m === 'metal') this.tone(out, t, .15, 420 + r() * 80, 380, 'triangle', v * .12); if (m === 'glass') this.noise(out, t + .01, .2, 5000, 4000, 3, 'bandpass', [.002, .2], v * .35); break; }
      case 'shot': { const big = { scatterbox: 1.4, longwire: 1.2, ratchet: .45 }[o.eq] ?? 1; if (o.eq === 'ratchet') { this.noise(out, t, .12, 900, 300, 1, 'bandpass', [.001, .12], .9); this.tone(out, t, .08, 300, 120, 'square', .2); break; } this.noise(out, t, .5 * big, 2400, 200, .7, 'lowpass', [.001, .45 * big], 1.2); this.tone(out, t, .25 * big, 140 / big, 40, 'sine', .9); this.noise(out, t + .02, .9, 800, 120, .5, 'lowpass', [.02, .9], .25); break; }
      case 'nshot': this.noise(out, t, .4, 2000, 200, .7, 'lowpass', [.001, .35], 1); this.tone(out, t, .2, 130, 40, 'sine', .7); break;
      case 'dry': this.tone(out, t, .03, 2200, 1800, 'square', .15); this.noise(out, t, .04, 3000, 2500, 4, 'bandpass', [.001, .04], .4); break;
      case 'reload': for (let i = 0; i < 3; i++) this.noise(out, t + i * .18, .06, 2400 - i * 500, 1500, 5, 'bandpass', [.001, .06], .5); break;
      case 'loaded': this.noise(out, t, .07, 1800, 900, 4, 'bandpass', [.001, .07], .7); this.tone(out, t, .05, 600, 500, 'square', .1); break;
      case 'swing': this.noise(out, t, .22, 500, 2200, 2, 'bandpass', [.08, .22], .35); break;
      case 'hit': case 'hurt': { const fl = o.kind !== 'shield'; this.noise(out, t, .14, fl ? 400 : 1600, 120, 1.2, 'lowpass', [.002, .14], .9); this.tone(out, t, .12, fl ? 90 : 700, fl ? 50 : 500, fl ? 'sine' : 'triangle', .6); break; }
      case 'impact': { const f = o.tone === 'wood' ? 300 : o.tone === 'metal' ? 1400 : 700; this.noise(out, t, .15, f * 2, f, 1.5, 'bandpass', [.001, .15], .8); this.tone(out, t, .2, f * .5, f * .3, 'triangle', .25); break; }
      case 'glass': case 'shatter': for (let i = 0; i < 9; i++) { const k = t + r() * .25; this.tone(out, k, .12 + r() * .2, 2500 + r() * 4000, 2000 + r() * 2000, 'sine', .18); } this.noise(out, t, .5, 7000, 3000, 1, 'highpass', [.002, .5], .7); break;
      case 'door': if (o.soft && !o.bang) { this.noise(out, t, .1, 900, 400, 2, 'bandpass', [.002, .1], .3); this.tone(out, t + .05, .3, 300, 380, 'sawtooth', .012); } else if (o.bang) { this.noise(out, t, .4, 300, 80, 1, 'lowpass', [.001, .4], 1.2); this.tone(out, t, .3, 70, 40, 'sine', .9); } else { this.tone(out, t, .45, 380 + r() * 120, 520 + r() * 200, 'sawtooth', .04); this.noise(out, t + .35, .12, 400, 200, 1, 'lowpass', [.002, .12], .5); } break;
      case 'locked': for (let i = 0; i < 2; i++) this.noise(out, t + i * .12, .06, 1500, 900, 4, 'bandpass', [.001, .06], .5); break;
      case 'unlock': this.noise(out, t, .08, 2000, 1200, 4, 'bandpass', [.001, .08], .5); this.tone(out, t + .1, .1, 900, 900, 'square', .08); break;
      case 'part': if (o.metal) { this.noise(out, t, .22, 1800, 900, 3, 'bandpass', [.02, .2], .3); this.tone(out, t + (o.open ? .18 : .05), .1, 420, 260, 'square', .06); } else { this.noise(out, t, .3, 500, 900, 1.6, 'bandpass', [.05, .25], .4); this.noise(out, t + .24, .07, 260, 120, 1, 'lowpass', [.002, .07], .9); } break;
      case 'creak': { const f = 240 + r() * 160, L = .25 + (1 - (o.v || .3)) * .35; for (let i = 0; i < 5; i++) this.tone(out, t + i * L / 5, L / 4, f * (1 + i * .06 + r() * .05), f * (1.1 + i * .06), 'sawtooth', .012 + (o.v || .3) * .02); break; }
      case 'unlock': this.tone(out, t, .04, 1800, 1200, 'square', .12); this.noise(out, t + .1, .08, 1500, 600, 3, 'bandpass', [.001, .08], .8); this.tone(out, t + .12, .06, 500, 300, 'square', .1); break;
      case 'locked': for (let i = 0; i < 3; i++) this.noise(out, t + i * .09, .05, 900, 400, 3, 'bandpass', [.001, .05], .8); break;
      case 'interrupt': case 'block': this.noise(out, t, .12, 700, 200, 1.4, 'bandpass', [.001, .12], 1.1); this.tone(out, t, .1, 160, 70, 'triangle', .6); if (o.sharp) this.tone(out, t, .3, 1900, 1700, 'triangle', .12); break;
      case 'thunder': this.noise(out, t, 3.5, 160, 40, .7, 'lowpass', [.4, 3.5], 1); break;
      case 'search': for (let i = 0; i < 4; i++) this.noise(out, t + i * .09 + r() * .05, .09, 700 + r() * 800, 400, 1.2, 'bandpass', [.01, .09], .35); break;
      case 'got': this.tone(out, t, .08, 880, 880, 'sine', .15); this.tone(out, t + .07, .12, 1320, 1320, 'sine', .12); break;
      case 'heal': this.noise(out, t, .6, 3000, 1500, .8, 'bandpass', [.2, .6], .25); this.tone(out, t + .3, .4, 523, 784, 'sine', .1); break;
      case 'throw': this.noise(out, t, .18, 400, 1500, 2, 'bandpass', [.05, .18], .3); break;
      case 'burst': { const w = o.what; if (w === 'bottle' || w === 'jar') { this.play('glass', pos, { gain: .8 }); break; } if (w === 'flash') { this.noise(out, t, .6, 6000, 800, .5, 'lowpass', [.001, .6], 1.3); this.tone(out, t, .35, 180, 40, 'sine', 1); break; } if (w === 'ember') { this.noise(out, t, 1.4, 900, 300, .6, 'lowpass', [.05, 1.4], .9); this.play('glass', pos, { gain: .5 }); break; } if (w === 'chirper') { this.tone(out, t, .1, 2400, 3000, 'square', .1); break; } const f = { brick: 250, can: 1800, pipe: 2600 }[w] || 600; this.noise(out, t, .2, f * 1.5, f, 2, 'bandpass', [.001, .2], .9); if (w === 'can' || w === 'pipe') for (let i = 0; i < 3; i++) this.tone(out, t + i * .09, .25, f * (1 + i * .03), f * .9, 'triangle', .15 / (i + 1)); break; }
      case 'chirper': this.tone(out, t, .07, 2600, 3400, 'square', .12); this.tone(out, t + .1, .07, 3000, 3800, 'square', .1); break;
      case 'snap': this.noise(out, t, .1, 2500, 600, 2, 'bandpass', [.001, .1], 1); this.tone(out, t, .12, 600, 120, 'square', .3); break;
      case 'zap': this.noise(out, t, .25, 5000, 2000, 6, 'bandpass', [.001, .25], .6); this.tone(out, t, .25, 120, 60, 'sawtooth', .25); break;
      case 'flash': this.play('burst', pos, { what: 'flash' }); break;
      case 'stun': this.tone(out, t, .6, 2800, 2600, 'sine', .08); break;
      case 'ring': case 'chime': for (let i = 0; i < 4; i++) this.tone(out, t + i * .02, 2.2, [523, 659, 784, 1047][i] * (o.k || 1), [520, 655, 780, 1040][i] * (o.k || 1), 'sine', .14); break;
      case 'pound': this.noise(out, t, .5, 200, 50, 1, 'lowpass', [.002, .5], 1.4); this.tone(out, t, .45, 55, 30, 'sine', 1); break;
      case 'alert': this.tone(out, t, .12, 700, 900, 'triangle', .18); break;
      case 'kill': this.noise(out, t, .3, 300, 80, 1, 'lowpass', [.005, .3], .6); break;
      case 'down': this.tone(out, t, 1.2, 300, 90, 'sine', .3); break;
      case 'laststand': this.tone(out, t, .9, 110, 110, 'sawtooth', .15); this.tone(out, t, .9, 164, 164, 'sawtooth', .1); break;
      case 'craft': for (let i = 0; i < 5; i++) this.noise(out, t + i * .12, .07, 1000 + r() * 1500, 700, 3, 'bandpass', [.001, .07], .4); break;
      case 'ability': this.tone(out, t, .5, 220, 660, 'sawtooth', .12); this.noise(out, t, .5, 800, 4000, 1, 'bandpass', [.1, .5], .2); break;
      case 'place': this.noise(out, t, .1, 600, 300, 2, 'bandpass', [.001, .1], .5); break;
      case 'phase': case 'bossintro': this.tone(out, t, 2.5, 55, 52, 'sawtooth', .35); this.tone(out, t, 2.5, 82.4, 80, 'sawtooth', .25); this.noise(out, t, 2.5, 200, 2000, .5, 'bandpass', [.6, 2.5], .3); break;
      case 'over': (o.win ? [523, 659, 784, 1047] : [392, 349, 311, 262]).forEach((f, i) => this.tone(out, t + i * .22, .8, f, f, 'triangle', .15)); break;
      case 'ui': this.tone(out, t, .05, o.f || 1100, o.f || 1100, 'sine', .12); break;
      case 'uiHover': this.tone(out, t, .025, 1700, 1700, 'sine', .04); break;
      case 'used': this.tone(out, t, .2, 440, 880, 'square', .08); break;
      case 'doc': this.noise(out, t, .3, 3000, 2000, 1, 'bandpass', [.05, .3], .3); break;
      default: this.noise(out, t, .1, 1000, 500, 1, 'bandpass', [.002, .1], .3);
    }
  }
  // Infected and human vocalisations: formant-filtered noise and pitched glides, never samples.
  bark(kind, fac, pos, line, o = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return; const key = o.id ?? kind, now = this.ctx.currentTime; if (now - (this.lastBark.get(key) || 0) < .9) return; this.lastBark.set(key, now);
    const c = this.ctx, t = now + .01, out = this.out(pos, { gain: 1.1, ref: 2 }), r = Math.random;
    if (fac === 'bloom') {
      if (kind === 'echoer' || kind === 'carillon') { for (let i = 0; i < 6 + r() * 5; i++) { const k = t + i * (.05 + r() * .04); this.noise(out, k, .04, 1800 + r() * 900, 1200, 8, 'bandpass', [.001, .04], .9); } this.tone(out, t, .5, 220, 180, 'sawtooth', .05); return; }
      if (kind === 'sporeback' || kind === 'rookery') { this.noise(out, t, 1.4, 160, 90, 3, 'bandpass', [.2, 1.4], 1.2, this.brown); this.tone(out, t, 1.3, 70, 50, 'sawtooth', .2); return; }
      if (kind === 'howler') { this.tone(out, t, 1.8, 480, 900, 'sawtooth', .12); this.noise(out, t, 1.8, 1400, 2400, 5, 'bandpass', [.2, 1.8], .6); return; }
      const f = (kind === 'prowler' ? 380 : 600) * (.85 + r() * .3), d = o.alert ? .9 : .5; this.noise(out, t, d, f * 2.4, f * 1.4, 6, 'bandpass', [.05, d], o.alert ? 1.1 : .6); this.tone(out, t, d, f, f * (o.alert ? 1.6 : .8), 'sawtooth', o.alert ? .09 : .04); if (o.alert) this.noise(out, t + .1, .6, 3000, 1800, 3, 'bandpass', [.02, .6], .5);
      return;
    }
    // humans: a short "speech" murmur of shaped vowels with faction-specific pitch
    const base = { tollmen: 105, candlers: 140, ledger: 120, rival: 130 }[fac] || 125, syl = Math.min(10, Math.max(3, (line?.length || 12) / 4));
    for (let i = 0; i < syl; i++) { const k = t + i * .11, f = base * (.9 + r() * .3); const F = [[700, 1200], [400, 2000], [300, 800], [500, 1700]][Math.floor(r() * 4)]; const o2 = c.createOscillator(); o2.type = 'sawtooth'; o2.frequency.setValueAtTime(f, k); o2.frequency.linearRampToValueAtTime(f * (o.alert ? 1.3 : .95), k + .1); const g = c.createGain(); g.gain.setValueAtTime(0, k); g.gain.linearRampToValueAtTime(o.alert ? .22 : .14, k + .02); g.gain.linearRampToValueAtTime(0, k + .1);
      for (const ff of F) { const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = 6; o2.connect(bp); bp.connect(g); } g.connect(out); o2.start(k); o2.stop(k + .12); }
  }
  ambience(kind) {
    if (!this.ctx) return; const c = this.ctx; if (this.amb) { this.amb.gain.setTargetAtTime(0, c.currentTime, .5); const old = this.amb; setTimeout(() => old.disconnect(), 2000); }
    const g = this.amb = c.createGain(); g.gain.value = 0; g.connect(this.sfx); g.gain.setTargetAtTime(kind === 'hideout' ? .12 : .2, c.currentTime, 1);
    const s = c.createBufferSource(); s.buffer = this.brown; s.loop = true; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = kind === 'forest' || kind === 'outdoor' ? 500 : 220; s.connect(f); f.connect(g); s.start();
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.frequency.value = .07; lg.gain.value = kind === 'outdoor' || kind === 'forest' ? 260 : 60; lfo.connect(lg); lg.connect(f.frequency); lfo.start();
    clearInterval(this.ambT); this.ambT = setInterval(() => { if (!this.lp || c.state !== 'running') return; const p = { x: this.lp.x + (Math.random() - .5) * 30, y: this.lp.y + Math.random() * 4, z: this.lp.z + (Math.random() - .5) * 30 };
      if (kind === 'forest' || kind === 'outdoor') { if (Math.random() < .5) { const o = this.out(p, { gain: .15, wet: .2 }), t = c.currentTime; for (let i = 0; i < 3; i++) this.tone(o, t + i * .13, .1, 2600 + Math.random() * 1200, 2200 + Math.random() * 1500, 'sine', .3); } }
      else if (Math.random() < .6) { const o = this.out(p, { gain: .25 }), t = c.currentTime; this.tone(o, t, .12, 1400 + Math.random() * 900, 900, 'sine', .25); } // drips
      if (Math.random() < .12) { const o = this.out(p, { gain: .3 }), t = c.currentTime; this.tone(o, t, 1.6, 90 + Math.random() * 40, 70, 'sawtooth', .02); this.noise(o, t, 1.2, 600, 300, 2, 'bandpass', [.3, 1.2], .15); } // distant groan of the building
    }, 2300);
  }
  // ----- music: four layers crossfaded by intensity -----
  startMusic() {
    const c = this.ctx, mk = () => { const g = c.createGain(); g.gain.value = 0; g.connect(this.musicBus); return g; };
    this.L = { drone: mk(), pad: mk(), pulse: mk(), perc: mk() }; this.key = 49; // G#1-ish root
    const drone = (f, type, vol) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 400; const g = c.createGain(); g.gain.value = vol; o.connect(lp); lp.connect(g); g.connect(this.L.drone); o.start(); return o; };
    drone(this.key, 'sawtooth', .18); drone(this.key * 1.5, 'sawtooth', .08); const det = drone(this.key * 1.003, 'sawtooth', .12); det.detune.value = 8;
    this.mt = 0; this.beat = 0; clearInterval(this.musT);
    this.musT = setInterval(() => this.musicTick(), 125); this.setIntensity(0, 'menu');
  }
  setIntensity(v, state = 'play') { this.int = v; this.mstate = state; if (!this.ctx) return; const t = this.ctx.currentTime, L = this.L, menu = state === 'menu' || state === 'hideout';
    L.drone.gain.setTargetAtTime(menu ? .35 : .5, t, 1.5); L.pad.gain.setTargetAtTime(menu ? .6 : v > .15 ? .5 : .25, t, 2); L.pulse.gain.setTargetAtTime(menu ? 0 : Math.max(0, (v - .2) * 1.2), t, .8); L.perc.gain.setTargetAtTime(menu ? 0 : Math.max(0, (v - .55) * 2), t, .6); }
  musicTick() {
    if (!this.ctx || this.ctx.state !== 'running') return; const c = this.ctx, t = c.currentTime + .05, b = this.beat++, prog = [0, 0, 3, 3, -2, -2, 5, 2], deg = prog[Math.floor(b / 32) % 8], k = this.key * Math.pow(2, deg / 12);
    if (b % 32 === 0) { const chord = this.mstate === 'menu' || this.mstate === 'hideout' ? [2, 3, 4.5] : [2, 2.38, 3]; for (const m of chord) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = k * m * 2; const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.05, t + 1.4); g.gain.linearRampToValueAtTime(0, t + 4); o.connect(g); g.connect(this.L.pad); const s = c.createGain(); s.gain.value = .6; g.connect(s); s.connect(this.verb); o.start(t); o.stop(t + 4.1); } }
    if (this.mstate === 'hideout' && b % 8 === 0 && Math.random() < .5) { const notes = [0, 3, 5, 7, 10, 12], f = k * 4 * Math.pow(2, notes[Math.floor(Math.random() * notes.length)] / 12); this.tone(this.L.pad, t, 1.6, f, f, 'sine', .05); } // plucked guitar-ish motif
    const v = this.int || 0;
    if (v > .2 && b % 2 === 0) { const f = k * (b % 8 === 0 ? 2 : b % 8 === 6 ? 2.38 : 1.5) * 2; this.tone(this.L.pulse, t, .12, f, f, 'square', .05); }
    if (v > .55) { if (b % 4 === 0) { this.tone(this.L.perc, t, .25, 90, 40, 'sine', .7); } if (b % 8 === 4) this.noise(this.L.perc, t, .15, 1800, 900, 1, 'bandpass', [.001, .15], .35); if (v > .8 && b % 2 === 1) this.noise(this.L.perc, t, .04, 8000, 6000, 1, 'highpass', [.001, .04], .12); }
  }
  // Route a batch of sim events to sounds. `me` is the local player id (own steps are quieter).
  events(list, me, occl) {
    for (const e of list) {
      const pos = e.x !== undefined ? { x: e.x, y: (e.y ?? 0) + (e.t === 'step' ? .05 : 0), z: e.z } : null, mine = e.p === me, muffle = pos && occl ? occl(pos) : false;
      switch (e.t) {
        case 'step': this.play('step', mine ? null : pos, { mat: e.mat, v: (e.v || .5) * (mine ? .35 : 1), muffle, bus: mine ? this.sfx : undefined }); break;
        case 'shot': this.play('shot', mine ? null : pos, { eq: e.eq, muffle, gain: mine ? .8 : 1.2, bus: this.sfx }); break;
        case 'nshot': this.play('nshot', pos, { muffle, gain: 1.2 }); break;
        case 'bark': this.bark(e.kind, e.fac, pos, e.line, { alert: e.alert, id: e.id }); break;
        case 'hurt': if (e.p === me) this.play('hurt', null, { bus: this.sfx, gain: 1 }); else this.play('hit', pos, { muffle }); break;
        case 'hit': this.play('hit', pos, { muffle, kind: e.kind }); break;
        case 'burst': this.play('burst', pos, { what: e.what, muffle }); break;
        case 'over': this.play('over', null, { win: e.win }); break;
        case 'heal': case 'got': case 'reload': case 'loaded': case 'dry': case 'craft': case 'ability': case 'doc': case 'laststand': if (!e.p || mine) this.play(e.t, null, { bus: this.sfx }); break;
        case 'down': if (mine) this.play('down', null, { bus: this.sfx }); break;
        case 'chime': case 'ring': this.play('ring', pos, { gain: 1.2, ref: 4 }); break;
        case 'door': this.play('door', pos, { bang: e.bang, soft: e.soft, muffle }); break;
        case 'part': this.play('part', pos, { open: e.open, metal: e.metal, muffle }); break; case 'creak': this.play('creak', pos, { v: e.v, gain: .8, muffle }); break; case 'block': this.play('block', pos, { sharp: e.sharp }); break;
        case 'correct': case 'sound': case 'weather': break;
        default: if (pos) this.play(e.t, pos, { muffle, win: e.win, tone: e.tone, what: e.what });
      }
    }
  }
}
export const audio = new Audio();
