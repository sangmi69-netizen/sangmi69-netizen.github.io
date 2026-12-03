/* ============================================================
   Compose — 오디오 엔진 (Web Audio API)
   악기별 합성 음색 · 재생/일시정지 · 메트로놈 · 반복 · 코드 반주
   ============================================================ */
(function (global) {
  'use strict';
  const C = global.ComposeCore;

  const midiToFreq = m => 440 * Math.pow(2, (m - 69) / 12);

  function AudioEngine() {
    this.ctx = null;
    this.master = null;
    this.reverb = null;
    this.reverbGain = null;
    this.nodes = [];
    this.previewNode = null;
  }

  AudioEngine.prototype.ensure = function () {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    }
    const AC = global.AudioContext || global.webkitAudioContext;
    const ctx = new AC();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = 0.85;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.knee.value = 24; comp.ratio.value = 3.5;
    comp.attack.value = 0.004; comp.release.value = 0.25;
    master.connect(comp);
    comp.connect(ctx.destination);
    this.master = master;

    // 리버브 (합성 임펄스)
    try {
      const len = Math.floor(ctx.sampleRate * 1.7);
      const buf = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
        }
      }
      const conv = ctx.createConvolver();
      conv.buffer = buf;
      const g = ctx.createGain(); g.gain.value = 0.16;
      conv.connect(g); g.connect(comp);
      this.reverb = conv; this.reverbGain = g;
    } catch (e) { this.reverb = null; }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  };

  AudioEngine.prototype.now = function () { return this.ctx ? this.ctx.currentTime : 0; };

  /* ---------- 기본 빌딩 블록 ---------- */
  function env(ctx, node, t, a, d, s, r, peak, sus, end) {
    const g = node.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(0.0001, t);
    g.linearRampToValueAtTime(peak, t + a);
    if (s > 0) {
      g.exponentialRampToValueAtTime(Math.max(0.0001, peak * sus), t + a + d);
      g.setValueAtTime(Math.max(0.0001, peak * sus), Math.max(t + a + d, end - r));
      g.exponentialRampToValueAtTime(0.0001, end);
    } else {
      g.exponentialRampToValueAtTime(0.0001, end);
    }
  }

  function osc(ctx, type, freq, t, dur, gainNode) {
    const o = ctx.createOscillator();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (gainNode) o.connect(gainNode);
    o.start(t); o.stop(t + dur + 0.05);
    return o;
  }

  function noiseBuffer(ctx, dur) {
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }
  function noise(ctx, t, dur) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, Math.max(0.05, dur));
    src.start(t); src.stop(t + dur + 0.02);
    return src;
  }

  /* ---------- 악기별 음색 ---------- */
  const SYNTH = {};

  SYNTH.piano = function (ctx, dest, midi, t, dur, vel) {
    const f = midiToFreq(midi);
    const end = t + Math.max(0.12, dur * 0.98);
    const out = ctx.createGain();
    out.gain.value = 1;
    out.connect(dest);
    const harm = [1, 2, 3, 4, 5, 6];
    const gains = [0.5, 0.22, 0.11, 0.07, 0.035, 0.02];
    const decay = Math.max(0.35, Math.min(3.4, 3.0 * Math.pow(261 / f, 0.45)));
    const nodes = [];
    for (let i = 0; i < harm.length; i++) {
      const o = ctx.createOscillator();
      o.type = i === 0 ? 'triangle' : 'sine';
      o.frequency.setValueAtTime(f * harm[i] * (1 + (i === 0 ? 0 : 0.0006 * i)), t);
      const g = ctx.createGain();
      const peak = gains[i] * vel * 0.11;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(peak, t + 0.004 + i * 0.001);
      const d = decay / Math.pow(harm[i], 0.75);
      g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.1, Math.min(end + 0.4, t + d)));
      o.connect(g); g.connect(out);
      o.start(t); o.stop(Math.min(end + 0.5, t + Math.max(0.1, d)) + 0.05);
      nodes.push(o);
    }
    // 해머 노이즈
    try {
      const n = noise(ctx, t, 0.03);
      const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2400;
      const ng = ctx.createGain(); ng.gain.value = vel * 0.05;
      n.connect(hp); hp.connect(ng); ng.connect(out);
    } catch (e) { }
    return nodes;
  };

  SYNTH.organ = function (ctx, dest, midi, t, dur, vel) {
    const f = midiToFreq(midi), end = t + Math.max(0.1, dur);
    const out = ctx.createGain(); out.gain.value = 0.11 * vel; out.connect(dest);
    const parts = [[1, 1], [2, 0.5], [3, 0.35], [4, 0.25], [6, 0.12], [8, 0.08]];
    const nodes = [];
    parts.forEach(p => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f * p[0];
      const g = ctx.createGain(); g.gain.value = p[1];
      o.connect(g); g.connect(out);
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(p[1], t + 0.012);
      g.gain.setValueAtTime(p[1], end - 0.06);
      g.gain.linearRampToValueAtTime(0, end);
      o.start(t); o.stop(end + 0.05); nodes.push(o);
    });
    return nodes;
  };

  SYNTH.strings = function (ctx, dest, midi, t, dur, vel) {
    const f = midiToFreq(midi), end = t + Math.max(0.15, dur);
    const out = ctx.createGain(); out.gain.value = 0.09 * vel;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; lp.Q.value = 0.4;
    lp.connect(out); out.connect(dest);
    const nodes = [];
    [-7, 0, 6].forEach((cents, i) => {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.value = f; o.detune.value = cents;
      const g = ctx.createGain(); g.gain.value = i === 1 ? 0.5 : 0.28;
      o.connect(g); g.connect(lp);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(g.gain.value, t + 0.14);
      g.gain.setValueAtTime(g.gain.value, Math.max(t + 0.15, end - 0.08));
      g.gain.exponentialRampToValueAtTime(0.0001, end + 0.12);
      o.start(t); o.stop(end + 0.2); nodes.push(o);
    });
    // 비브라토
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5.1;
    const lg = ctx.createGain(); lg.gain.value = 3.5;
    lfo.connect(lg);
    nodes.forEach(n => { if (n.frequency) lg.connect(n.detune); });
    lfo.start(t); lfo.stop(end + 0.2); nodes.push(lfo);
    return nodes;
  };

  SYNTH.flute = function (ctx, dest, midi, t, dur, vel) {
    const f = midiToFreq(midi), end = t + Math.max(0.12, dur);
    const out = ctx.createGain(); out.gain.value = 0.16 * vel; out.connect(dest);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'triangle'; o2.frequency.value = f * 2;
    const g2 = ctx.createGain(); g2.gain.value = 0.12;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(1, t + 0.07);
    g.gain.setValueAtTime(1, Math.max(t + 0.08, end - 0.1));
    g.gain.exponentialRampToValueAtTime(0.0001, end + 0.08);
    o.connect(g); o2.connect(g2); g2.connect(g); g.connect(out);
    o.start(t); o.stop(end + 0.1); o2.start(t); o2.stop(end + 0.1);
    // 숨소리
    const n = noise(ctx, t, Math.min(0.4, dur)); const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = f * 2; bp.Q.value = 1.2;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.0001, t); ng.gain.linearRampToValueAtTime(0.05 * vel, t + 0.05);
    ng.gain.exponentialRampToValueAtTime(0.0001, Math.min(end, t + 0.5));
    n.connect(bp); bp.connect(ng); ng.connect(out);
    return [o, o2];
  };

  SYNTH.clarinet = function (ctx, dest, midi, t, dur, vel) {
    const f = midiToFreq(midi), end = t + Math.max(0.12, dur);
    const out = ctx.createGain(); out.gain.value = 0.1 * vel; out.connect(dest);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1900;
    lp.connect(out);
    const nodes = [];
    [['square', 1, 0.4], ['sine', 3, 0.22], ['sine', 5, 0.08]].forEach(p => {
      const o = ctx.createOscillator(); o.type = p[0]; o.frequency.value = f * p[1];
      const g = ctx.createGain(); g.gain.value = p[2];
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(p[2], t + 0.05);
      g.gain.setValueAtTime(p[2], Math.max(t + 0.06, end - 0.06));
      g.gain.exponentialRampToValueAtTime(0.0001, end + 0.06);
      o.connect(g); g.connect(lp); o.start(t); o.stop(end + 0.1); nodes.push(o);
    });
    return nodes;
  };

  SYNTH.brass = function (ctx, dest, midi, t, dur, vel) {
    const f = midiToFreq(midi), end = t + Math.max(0.12, dur);
    const out = ctx.createGain(); out.gain.value = 0.09 * vel; out.connect(dest);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2.2;
    lp.frequency.setValueAtTime(Math.max(300, f * 1.5), t);
    lp.frequency.linearRampToValueAtTime(Math.min(4200, f * 6.5), t + 0.12);
    lp.frequency.exponentialRampToValueAtTime(Math.max(500, f * 2.4), Math.max(t + 0.15, end));
    lp.connect(out);
    const nodes = [];
    [-4, 4].forEach(cents => {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = cents;
      const g = ctx.createGain(); g.gain.value = 0.5;
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.5, t + 0.055);
      g.gain.setValueAtTime(0.5, Math.max(t + 0.06, end - 0.07));
      g.gain.exponentialRampToValueAtTime(0.0001, end + 0.07);
      o.connect(g); g.connect(lp); o.start(t); o.stop(end + 0.1); nodes.push(o);
    });
    return nodes;
  };

  SYNTH.guitar = function (ctx, dest, midi, t, dur, vel) {
    const f = midiToFreq(midi), end = t + Math.max(0.25, Math.min(dur + 0.2, 2.4));
    const out = ctx.createGain(); out.gain.value = 0.18 * vel; out.connect(dest);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(6000, f * 10), t);
    lp.frequency.exponentialRampToValueAtTime(Math.max(400, f * 2.2), t + 0.45);
    lp.Q.value = 1.1;
    lp.connect(out);
    const nodes = [];
    [['sawtooth', 1, 0.45], ['triangle', 2, 0.18], ['sine', 3, 0.08]].forEach(p => {
      const o = ctx.createOscillator(); o.type = p[0]; o.frequency.value = f * p[1];
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(p[2], t + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, Math.min(end, t + 2.2));
      o.connect(g); g.connect(lp); o.start(t); o.stop(Math.min(end, t + 2.2) + 0.05); nodes.push(o);
    });
    try {
      const n = noise(ctx, t, 0.02); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3000;
      const ng = ctx.createGain(); ng.gain.value = 0.06 * vel;
      n.connect(hp); hp.connect(ng); ng.connect(out);
    } catch (e) { }
    return nodes;
  };

  SYNTH.eguitar = function (ctx, dest, midi, t, dur, vel) {
    const f = midiToFreq(midi), end = t + Math.max(0.15, dur);
    const out = ctx.createGain(); out.gain.value = 0.1 * vel; out.connect(dest);
    const shaper = ctx.createWaveShaper();
    const curve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; curve[i] = Math.tanh(x * 3.2); }
    shaper.curve = curve;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200;
    shaper.connect(lp); lp.connect(out);
    const nodes = [];
    [-5, 5].forEach(cents => {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = cents;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.35, t + 0.01);
      g.gain.setValueAtTime(0.35, Math.max(t + 0.02, end - 0.06));
      g.gain.exponentialRampToValueAtTime(0.0001, end + 0.05);
      o.connect(g); g.connect(shaper); o.start(t); o.stop(end + 0.1); nodes.push(o);
    });
    return nodes;
  };

  SYNTH.bass = function (ctx, dest, midi, t, dur, vel) {
    const f = midiToFreq(midi), end = t + Math.max(0.12, dur);
    const out = ctx.createGain(); out.gain.value = 0.2 * vel; out.connect(dest);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(900, f * 4);
    lp.connect(out);
    const nodes = [];
    [['sine', 1, 0.7], ['triangle', 2, 0.2], ['square', 1, 0.06]].forEach(p => {
      const o = ctx.createOscillator(); o.type = p[0]; o.frequency.value = f * p[1];
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(p[2], t + 0.012);
      g.gain.setValueAtTime(p[2], Math.max(t + 0.02, end - 0.05));
      g.gain.exponentialRampToValueAtTime(0.0001, end + 0.05);
      o.connect(g); g.connect(lp); o.start(t); o.stop(end + 0.08); nodes.push(o);
    });
    return nodes;
  };

  SYNTH.pad = function (ctx, dest, midi, t, dur, vel) {
    const f = midiToFreq(midi), end = t + Math.max(0.4, dur);
    const out = ctx.createGain(); out.gain.value = 0.05 * vel; out.connect(dest);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
    lp.connect(out);
    const nodes = [];
    [-9, 0, 9].forEach(c => {
      const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = c;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.18, t + 0.45);
      g.gain.setValueAtTime(0.18, Math.max(t + 0.5, end - 0.35));
      g.gain.exponentialRampToValueAtTime(0.0001, end + 0.35);
      o.connect(g); g.connect(lp); o.start(t); o.stop(end + 0.4); nodes.push(o);
    });
    return nodes;
  };

  SYNTH.choir = function (ctx, dest, midi, t, dur, vel) {
    const f = midiToFreq(midi), end = t + Math.max(0.3, dur);
    const out = ctx.createGain(); out.gain.value = 0.09 * vel; out.connect(dest);
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 720; f1.Q.value = 3;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1180; f2.Q.value = 3.5;
    const mix = ctx.createGain(); mix.gain.value = 1;
    f1.connect(mix); f2.connect(mix); mix.connect(out);
    const nodes = [];
    [['sawtooth', -6], ['sawtooth', 6], ['triangle', 0]].forEach(p => {
      const o = ctx.createOscillator(); o.type = p[0]; o.frequency.value = f; o.detune.value = p[1];
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.4, t + 0.22);
      g.gain.setValueAtTime(0.4, Math.max(t + 0.25, end - 0.2));
      g.gain.exponentialRampToValueAtTime(0.0001, end + 0.2);
      o.connect(g); g.connect(f1); g.connect(f2);
      o.start(t); o.stop(end + 0.25); nodes.push(o);
    });
    return nodes;
  };

  SYNTH.voice = function (ctx, dest, midi, t, dur, vel) {
    return SYNTH.choir(ctx, dest, midi, t, dur, vel);
  };

  /* ---------- 드럼 ---------- */
  function drumHit(ctx, dest, midi, t, vel) {
    const out = ctx.createGain(); out.gain.value = 0.9 * vel; out.connect(dest);
    const nodes = [];
    const add = (src, dur) => { nodes.push(src); };
    if (midi === 36 || midi === 35) { // kick
      const o = ctx.createOscillator(); o.type = 'sine';
      o.frequency.setValueAtTime(140, t);
      o.frequency.exponentialRampToValueAtTime(46, t + 0.12);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.35); add(o);
      const n = noise(ctx, t, 0.02); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2500;
      const ng = ctx.createGain(); ng.gain.value = 0.25; ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
      n.connect(hp); hp.connect(ng); ng.connect(out);
      return nodes;
    }
    if (midi === 38 || midi === 40) { // snare
      const n = noise(ctx, t, 0.2); const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1800; bp.Q.value = 0.8;
      const ng = ctx.createGain(); ng.gain.setValueAtTime(0.7, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      n.connect(bp); bp.connect(ng); ng.connect(out);
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(190, t);
      const g = ctx.createGain(); g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.14); add(o);
      return nodes;
    }
    if (midi === 42 || midi === 44) { // hihat closed
      const n = noise(ctx, t, 0.09); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 7800;
      const ng = ctx.createGain(); ng.gain.setValueAtTime(0.32, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.075);
      n.connect(hp); hp.connect(ng); ng.connect(out);
      return nodes;
    }
    if (midi === 46) { // open hat
      const n = noise(ctx, t, 0.42); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6800;
      const ng = ctx.createGain(); ng.gain.setValueAtTime(0.3, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
      n.connect(hp); hp.connect(ng); ng.connect(out);
      return nodes;
    }
    if (midi === 49 || midi === 57) { // crash
      const n = noise(ctx, t, 1.6); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 4200;
      const ng = ctx.createGain(); ng.gain.setValueAtTime(0.35, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 1.5);
      n.connect(hp); hp.connect(ng); ng.connect(out);
      return nodes;
    }
    if (midi === 51 || midi === 59) { // ride
      const n = noise(ctx, t, 1.0); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 6200;
      const ng = ctx.createGain(); ng.gain.setValueAtTime(0.18, t); ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
      n.connect(hp); hp.connect(ng); ng.connect(out);
      return nodes;
    }
    // toms
    const freqs = { 41: 110, 43: 130, 45: 160, 47: 190, 48: 220, 50: 250 };
    const fq = freqs[midi] || 150;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(fq * 1.6, t); o.frequency.exponentialRampToValueAtTime(fq, t + 0.1);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.4);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.42);
    return nodes;
  }

  AudioEngine.prototype.play = function (inst, midi, t, dur, vel, dest) {
    const ctx = this.ensure();
    const d = dest || this.master;
    const fn = SYNTH[inst] || SYNTH.piano;
    if (inst === 'drums') return drumHit(ctx, d, midi, t, vel || 0.9);
    return fn(ctx, d, midi, t, dur, vel == null ? 0.9 : vel);
  };

  AudioEngine.prototype.preview = function (inst, midi, dur) {
    if (midi == null) return;
    const ctx = this.ensure();
    const t = ctx.currentTime + 0.02;
    this.play(inst, midi, t, dur || 0.6, 0.8, this.master);
  };

  AudioEngine.prototype.metronome = function (t, accent) {
    const ctx = this.ensure();
    const o = ctx.createOscillator(); o.type = 'square';
    o.frequency.value = accent ? 1760 : 1175;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(accent ? 0.18 : 0.1, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    o.connect(g); g.connect(this.master);
    o.start(t); o.stop(t + 0.06);
  };

  /* ============================================================
     Player — 악보 재생
     ============================================================ */
  function Player(engine) {
    this.engine = engine;
    this.score = null;
    this.playing = false;
    this.startTime = 0;
    this.startTick = 0;
    this.endTick = 0;
    this.timers = [];
    this.raf = null;
    this.onMeasure = null;
    this.onEnd = null;
    this.onTick = null;
    this.loop = false;
    this.loopA = 0; this.loopB = 0;
    this.metronome = false;
    this.chordAccomp = false;
    this.partGains = {};
    this.paused = false;
    this.lastMeasure = -1;
  }

  Player.prototype.secondsPerTick = function (bpm) { return (60 / bpm) / 480; };

  Player.prototype.buildPartNodes = function () {
    const ctx = this.engine.ensure();
    const anySolo = this.score.parts.some(p => p.solo);
    this.partGains = {};
    this.score.parts.forEach(p => {
      const g = ctx.createGain();
      let v = p.volume == null ? 0.9 : p.volume;
      if (p.mute || (anySolo && !p.solo)) v = 0;
      g.gain.value = v * 0.55;
      g.connect(this.engine.master);
      this.partGains[p.id] = g;
    });
  };

  // 특정 tick 구간을 startTime(오디오 시각)에 예약
  Player.prototype.scheduleRange = function (fromTick, toTick, startTime) {
    const score = this.score;
    const ctx = this.engine.ctx;
    const spt = this.secondsPerTick(score.tempo);
    const cap = C.capacity(score.timeSig);
    const nodes = [];
    const self = this;

    score.parts.forEach(part => {
      const dest = self.partGains[part.id] || self.engine.master;
      part.staves.forEach(staff => {
        const drum = part.instrument === 'drumset';
        staff.measures.forEach((m, mi) => {
          m.events.forEach(ev => {
            if (ev.rest) return;
            const absStart = mi * cap + ev.start;
            if (absStart < fromTick || absStart >= toTick) return;
            let durTicks = C.eventTicks(ev);
            // 붙임줄: 다음 같은 음까지 길이 연장
            if (ev.tie) {
              let cur = ev, curAbs = absStart, guard = 0;
              while (cur && cur.tie && guard++ < 16) {
                const nx = self.nextEventSameKey(staff, curAbs, cur);
                if (!nx) break;
                durTicks += nx.len;
                curAbs = nx.abs;
                cur = nx.ev;
              }
            }
            const t = startTime + (absStart - fromTick) * spt;
            const dur = Math.max(0.05, durTicks * spt * (ev.artic === 'staccato' ? 0.55 : 1));
            const vel = ev.dyn === 'pp' ? 0.45 : ev.dyn === 'p' ? 0.62 : ev.dyn === 'mp' ? 0.75 : ev.dyn === 'mf' ? 0.85 : ev.dyn === 'f' ? 1 : ev.dyn === 'ff' ? 1.15 : 0.9;
            const keys = ev.keys.slice().sort((a, b) => C.keyToMidi(a) - C.keyToMidi(b));
            keys.forEach(k => {
              let midi;
              if (drum) { const d = C.drumByKey(k); midi = d ? d.midi : 38; }
              else midi = C.keyToMidi(k);
              if (midi < 12 || midi > 110) return;
              try {
                const ns = self.engine.play(part.synth || 'piano', midi, t, drum ? 0.25 : dur, drum ? 0.9 : vel, dest);
                if (ns) nodes.push.apply(nodes, ns);
              } catch (e) { }
            });
            if (ev.dyn) { /* dynamic already applied */ }
          });
        });
      });
    });

    // 코드 반주 (신스)
    if (this.chordAccomp && score.chords && score.chords.length) {
      const chordNotes = { '': [0, 4, 7], m: [0, 3, 7], dim: [0, 3, 6], aug: [0, 4, 8], '7': [0, 4, 7, 10], maj7: [0, 4, 7, 11], m7: [0, 3, 7, 10], sus4: [0, 5, 7] };
      score.chords.forEach(ch => {
        const mi = ch.measure;
        const absStart = mi * cap;
        if (absStart < fromTick || absStart >= toTick) return;
        const info = parseChordSymbol(ch.symbol);
        if (!info) return;
        const t = startTime + (absStart - fromTick) * spt;
        const tones = (chordNotes[info.quality] || chordNotes['']).map(iv => 48 + info.root + iv);
        const barSec = cap * spt;
        const style = ch.style || 'block';
        if (style === 'arpeggio' || style === 'alberti') {
          const step = cap / (score.timeSig.den === 8 ? 6 : 8);
          for (let i = 0; i < cap / step; i++) {
            const seq = style === 'alberti' ? [0, 2, 1, 2] : [0, 1, 2, 3];
            const idx = seq[i % seq.length] % tones.length;
            const tt = t + i * step * spt;
            try { self.engine.play('pad', tones[idx], tt, Math.max(0.12, step * spt * 1.2), 0.42, self.engine.master); } catch (e) { }
          }
        } else {
          const half = score.timeSig.den !== 8 && score.timeSig.num % 2 === 0;
          const blocks = half ? 2 : 1;
          for (let b = 0; b < blocks; b++) {
            tones.forEach(m => { try { self.engine.play('pad', m, t + b * barSec / blocks, barSec / blocks, 0.35, self.engine.master); } catch (e) { } });
          }
        }
      });
    }

    // 메트로놈
    if (this.metronome) {
      const beat = C.beatTicks(score.timeSig);
      const first = Math.floor(fromTick / beat) * beat;
      for (let tk = first; tk < toTick; tk += beat) {
        if (tk < fromTick) continue;
        const t = startTime + (tk - fromTick) * spt;
        const isBar = (tk % cap) === 0;
        try { self.engine.metronome(t, isBar); } catch (e) { }
      }
    }
    return nodes;
  };

  Player.prototype.nextEventSameKey = function (staff, absStart, ev) {
    const cap = C.capacity(this.score.timeSig);
    const need = absStart + C.eventTicks(ev);
    let best = null;
    staff.measures.forEach((m, mi) => {
      m.events.forEach(e => {
        if (e.rest) return;
        const a = mi * cap + e.start;
        if (a === need && e.keys.some(k => ev.keys.includes(k))) {
          if (!best || a < best.abs) best = { abs: a, ev: e, len: C.eventTicks(e) };
        }
      });
    });
    return best;
  };

  Player.prototype.playFrom = function (fromTick, opts) {
    opts = opts || {};
    const score = opts.score || this.score;
    if (!score) return;
    this.score = score;
    this.engine.ensure();
    this.stop(true);
    this.buildPartNodes();
    const cap = C.capacity(score.timeSig);
    const total = C.measureCount(score) * cap;
    const toTick = opts.toTick != null ? opts.toTick : total;
    const from = Math.max(0, Math.min(fromTick, total - 1));
    this.startTick = from;
    this.endTick = toTick;
    this.startTime = this.engine.now() + 0.12;
    this.playing = true;
    this.paused = false;
    this.lastMeasure = -1;
    this.scheduleRange(from, toTick, this.startTime);
    this.startRaf(toTick);
    this.scheduleLoopTimer();
  };

  Player.prototype.scheduleLoopTimer = function () {
    const self = this;
    const spt = this.secondsPerTick(this.score.tempo);
    const endTime = this.startTime + (this.endTick - this.startTick) * spt;
    const ms = Math.max(0, (endTime - this.engine.now()) * 1000) + 40;
    this.timers.forEach(t => clearTimeout(t));
    this.timers = [];
    this.timers.push(setTimeout(function () {
      if (!self.playing) return;
      if (self.loop) {
        self.playFrom(self.loopA, { toTick: self.loopB || self.endTick });
      } else {
        self.stop();
        if (self.onEnd) self.onEnd();
      }
    }, ms));
  };

  Player.prototype.startRaf = function (toTick) {
    const self = this;
    const spt = this.secondsPerTick(this.score.tempo);
    const cap = C.capacity(this.score.timeSig);
    cancelAnimationFrame(this.raf);
    const loop = function () {
      if (!self.playing) return;
      const el = self.engine.now() - self.startTime;
      const tick = self.startTick + el / spt;
      const mi = Math.floor(tick / cap);
      if (self.onTick) self.onTick(tick);
      if (mi !== self.lastMeasure && mi >= 0) {
        self.lastMeasure = mi;
        if (self.onMeasure) self.onMeasure(mi);
      }
      if (tick >= toTick + 0.05 && !self.loop) { /* onEnd 처리됨 */ }
      self.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  };

  Player.prototype.currentTick = function () {
    if (!this.playing || !this.score) return this.startTick || 0;
    const spt = this.secondsPerTick(this.score.tempo);
    return this.startTick + (this.engine.now() - this.startTime) / spt;
  };

  Player.prototype.stop = function (soft) {
    this.playing = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = null;
    this.timers.forEach(t => clearTimeout(t));
    this.timers = [];
    if (this.engine.ctx) {
      // 예약된 소리를 즉시 끊기 위해 파트 게인을 잠시 0으로
      Object.keys(this.partGains).forEach(k => {
        const g = this.partGains[k];
        try {
          g.gain.cancelScheduledValues(this.engine.now());
          g.gain.setValueAtTime(0, this.engine.now());
        } catch (e) { }
      });
      this.partGains = {};
    }
    if (!soft) this.paused = false;
  };

  Player.prototype.pause = function () {
    if (!this.playing) return;
    this.pauseTick = this.currentTick();
    this.paused = true;
    this.stop(true);
  };

  Player.prototype.resume = function () {
    if (!this.paused) return;
    this.playFrom(this.pauseTick || 0, { toTick: this.loopB && this.loop ? this.loopB : undefined });
  };

  /* ---------- 코드 기호 파서 ---------- */
  const QUALITY = [
    ['maj7', 'maj7'], ['M7', 'maj7'], ['m7', 'm7'], ['min7', 'm7'], ['sus4', 'sus4'], ['sus2', 'sus4'],
    ['dim7', 'dim'], ['dim', 'dim'], ['aug', 'aug'], ['7', '7'], ['m', 'm'], ['', '']
  ];
  const NOTE_PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function parseChordSymbol(sym) {
    if (!sym) return null;
    const m = /^([A-G])([#b]?)(.*)$/.exec(sym.trim());
    if (!m) return null;
    let root = NOTE_PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    root = ((root % 12) + 12) % 12;
    const rest = m[3].replace(/\s+/g, '');
    let quality = '';
    for (const q of QUALITY) { if (rest === q[0] || rest.startsWith(q[0])) { quality = q[1]; break; } }
    if (/^m(?!aj)/.test(rest) && !/m7/.test(rest)) quality = 'm';
    return { root: root, quality: quality };
  }

  global.ComposeAudio = { AudioEngine, Player, midiToFreq, parseChordSymbol };
})(window);
