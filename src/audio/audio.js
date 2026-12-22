import { Music } from './music.js';

// WebAudio 实时合成：引擎（按车型音色 + 模拟换挡）、对手引擎（多普勒/声像）、环境循环音、打击与撞车音效库、配乐。

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const VOICES = {
  single: { cyl: 1, idle: 1300, red: 9500, depth: 0.55, cut: 520, cutRange: 1700, drive: 3.2, mix: [0.5, 0.55, 0.12], wave: 'sawtooth' },
  twin: { cyl: 2, idle: 900, red: 6200, depth: 0.5, cut: 380, cutRange: 1300, drive: 3.8, mix: [0.55, 0.6, 0.1], wave: 'sawtooth' },
  four: { cyl: 4, idle: 1500, red: 14500, depth: 0.14, cut: 900, cutRange: 3800, drive: 2.2, mix: [0.5, 0.25, 0.35], wave: 'sawtooth' },
  ev: { cyl: 4, idle: 400, red: 16000, depth: 0, cut: 1800, cutRange: 4000, drive: 1.1, mix: [0.3, 0, 0.35], wave: 'triangle' },
};

// 6 挡变速箱：速度比例区间
const GEARS = [0, 0.16, 0.3, 0.45, 0.6, 0.77, 1.05];

function makeCurve(k) {
  const n = 1024;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return c;
}

class EngineVoice {
  constructor(sys, bus, voice = 'four') {
    const ctx = sys.ctx;
    this.ctx = ctx;
    this.a = ctx.createOscillator();
    this.b = ctx.createOscillator();
    this.c = ctx.createOscillator();
    this.ga = ctx.createGain();
    this.gb = ctx.createGain();
    this.gc = ctx.createGain();
    this.shaper = ctx.createWaveShaper();
    this.filter = ctx.createBiquadFilter();
    this.filter.type = 'lowpass';
    this.filter.Q.value = 1.4;
    this.am = ctx.createGain();
    this.lfo = ctx.createOscillator();
    this.lfo.type = 'square';
    this.lfoGain = ctx.createGain();
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.pan = ctx.createStereoPanner();
    this.a.connect(this.ga).connect(this.shaper);
    this.b.connect(this.gb).connect(this.shaper);
    this.c.connect(this.gc).connect(this.shaper);
    this.shaper.connect(this.filter).connect(this.am).connect(this.out).connect(this.pan).connect(bus);
    this.lfo.connect(this.lfoGain).connect(this.am.gain);
    for (const o of [this.a, this.b, this.c, this.lfo]) o.start();
    this.setVoice(voice);
    this.rpm = 0.2;
    this.gear = 1;
    this.shiftT = 0;
  }

  setVoice(name) {
    const v = VOICES[name] || VOICES.four;
    this.v = v;
    this.a.type = v.wave;
    this.b.type = name === 'ev' ? 'sine' : 'square';
    this.c.type = name === 'ev' ? 'sine' : 'sawtooth';
    this.ga.gain.value = v.mix[0];
    this.gb.gain.value = v.mix[1];
    this.gc.gain.value = v.mix[2];
    this.shaper.curve = makeCurve(v.drive);
    this.am.gain.value = 1 - v.depth;
    this.lfoGain.gain.value = v.depth;
  }

  // ratio：速度/极速；返回 {gear, rpm}
  drive(dt, ratio, throttle, forcedRpm = null) {
    let gear = 1;
    while (gear < 6 && ratio > GEARS[gear]) gear += 1;
    if (gear !== this.gear) {
      if (gear > this.gear) this.shiftT = 0.14;
      this.gear = gear;
    }
    const lo = GEARS[gear - 1];
    const hi = GEARS[gear];
    let target = 0.3 + 0.68 * clamp((ratio - lo) / (hi - lo), 0, 1);
    if (ratio < 0.02) target = 0.12 + throttle * 0.25;
    if (forcedRpm != null) target = forcedRpm;
    if (!throttle && forcedRpm == null) target *= 0.9;
    this.shiftT = Math.max(0, this.shiftT - dt);
    if (this.shiftT > 0) target *= 0.72;
    this.rpm += (target - this.rpm) * Math.min(1, dt * (target > this.rpm ? 9 : 6));
    return { gear, rpm: this.rpm };
  }

  apply(rpm, throttle, vol, pan = 0, pitchMul = 1) {
    const t = this.ctx.currentTime;
    const v = this.v;
    const r = v.idle + (v.red - v.idle) * clamp(rpm, 0, 1.1);
    const fire = Math.max(22, (r / 60) * (v.cyl / 2)) * pitchMul;
    this.a.frequency.setTargetAtTime(fire, t, 0.03);
    this.b.frequency.setTargetAtTime(fire * 0.5, t, 0.03);
    this.c.frequency.setTargetAtTime(fire * 2.01, t, 0.03);
    this.lfo.frequency.setTargetAtTime(v.cyl === 2 ? fire * 0.5 : fire, t, 0.03);
    this.filter.frequency.setTargetAtTime(v.cut + v.cutRange * rpm * (0.55 + throttle * 0.45), t, 0.05);
    this.out.gain.setTargetAtTime(vol, t, 0.06);
    this.pan.pan.setTargetAtTime(pan, t, 0.05);
  }
}

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.musicVol = 0.55;
    this.sfxVol = 0.85;
    this.muted = false;
  }

  init() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 4;
    this.master = ctx.createGain();
    this.master.connect(this.comp).connect(ctx.destination);
    this.sfxBus = ctx.createGain();
    this.sfxBus.connect(this.master);
    this.engineBus = ctx.createGain();
    this.engineBus.connect(this.sfxBus);
    this.musicBus = ctx.createGain();
    this.musicFilter = ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 20000;
    this.musicBus.connect(this.musicFilter).connect(this.master);

    const len = ctx.sampleRate * 2;
    this.noise = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i += 1) d[i] = Math.random() * 2 - 1;

    this.player = new EngineVoice(this, this.engineBus, 'four');
    this.rivals = [new EngineVoice(this, this.engineBus, 'four'), new EngineVoice(this, this.engineBus, 'twin')];
    this.wind = this.loop('bandpass', 700, 0.7);
    this.skid = this.loop('bandpass', 2300, 6);
    this.gravel = this.loop('lowpass', 700, 1);
    this.hiss = this.loop('highpass', 2500, 0.8);
    this.rumble = this.loop('lowpass', 130, 0.9);
    this.rainL = this.loop('highpass', 3800, 0.5);
    this.heliL = this.loop('lowpass', 420, 1.2);
    this.heliAm = ctx.createOscillator();
    this.heliAm.type = 'sawtooth';
    this.heliAm.frequency.value = 12;
    const hg = ctx.createGain();
    hg.gain.value = 0.9;
    this.heliAm.connect(hg).connect(this.heliL.g2.gain);
    this.heliAm.start();
    this.gravelAm = ctx.createOscillator();
    this.gravelAm.type = 'square';
    this.gravelAm.frequency.value = 23;
    const amg = ctx.createGain();
    amg.gain.value = 0.4;
    this.gravelAm.connect(amg).connect(this.gravel.g2.gain);
    this.gravelAm.start();
    // 警笛
    this.siren = ctx.createOscillator();
    this.siren.type = 'triangle';
    this.sirenLfo = ctx.createOscillator();
    this.sirenLfo.frequency.value = 0.55;
    const lg = ctx.createGain();
    lg.gain.value = 380;
    this.sirenLfo.connect(lg).connect(this.siren.frequency);
    this.siren.frequency.value = 950;
    this.sirenGain = ctx.createGain();
    this.sirenGain.gain.value = 0;
    this.sirenPan = ctx.createStereoPanner();
    const sf = ctx.createBiquadFilter();
    sf.type = 'lowpass';
    sf.frequency.value = 3000;
    this.siren.connect(sf).connect(this.sirenGain).connect(this.sirenPan).connect(this.sfxBus);
    this.siren.start();
    this.sirenLfo.start();

    this.music = new Music(this);
    this.applyVolumes();
    if (this.pendingMusic != null) this.music.play(this.pendingMusic);
  }

  loop(type, freq, q) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    src.playbackRate.value = 0.7 + Math.random() * 0.6;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    const g2 = ctx.createGain();
    g2.gain.value = 1;
    src.connect(f).connect(g2).connect(g).connect(this.sfxBus);
    src.start();
    return { src, f, g, g2 };
  }

  setVolumes(music, sfx) {
    this.musicVol = music;
    this.sfxVol = sfx;
    this.applyVolumes();
  }

  applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, t, 0.05);
    this.sfxBus.gain.setTargetAtTime(this.sfxVol, t, 0.05);
    this.musicBus.gain.setTargetAtTime(this.musicVol * 0.8, t, 0.05);
  }

  toggleMute() {
    this.muted = !this.muted;
    this.applyVolumes();
    return this.muted;
  }

  playMusic(i) {
    this.pendingMusic = i;
    if (this.music) this.music.play(i);
  }

  muffle(on) {
    if (!this.ctx) return;
    this.musicFilter.frequency.setTargetAtTime(on ? 700 : 20000, this.ctx.currentTime, 0.2);
  }

  // 每帧更新持续音
  update(dt, s) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const set = (param, v, tc = 0.08) => param.setTargetAtTime(v, t, tc);
    if (s.voice && s.voice !== this.voiceName) {
      this.voiceName = s.voice;
      this.player.setVoice(s.voice);
    }
    const eng = this.player.drive(dt, s.ratio || 0, s.throttle || 0, s.forcedRpm);
    this.gear = eng.gear;
    this.rpm = eng.rpm;
    this.player.apply(eng.rpm, s.throttle || 0, s.engineOn ? 0.1 + (s.throttle || 0) * 0.06 : 0);
    for (let i = 0; i < this.rivals.length; i += 1) {
      const r = s.rivals && s.rivals[i];
      if (r) this.rivals[i].apply(r.rpm, 1, r.vol * 0.07, r.pan, r.pitch);
      else this.rivals[i].apply(0.3, 0, 0);
    }
    const sp = s.speed || 0;
    set(this.wind.g.gain, Math.min(0.16, sp * 0.0022) * (s.engineOn ? 1 : 0.3));
    set(this.wind.f.frequency, 500 + sp * 18);
    set(this.skid.g.gain, clamp(s.skid || 0, 0, 1) * 0.12);
    set(this.gravel.g.gain, clamp(s.gravel || 0, 0, 1) * 0.22);
    set(this.hiss.g.gain, s.nitro ? 0.09 : 0, 0.05);
    set(this.rumble.g.gain, clamp(s.rumble || 0, 0, 1) * 1.5, 0.2);
    set(this.rainL.g.gain, s.rain ? 0.05 : 0, 0.4);
    set(this.heliL.g.gain, s.heli ? 0.5 : 0, 0.3);
    set(this.sirenGain.gain, s.siren ? s.siren.vol * 0.06 : 0, 0.15);
    if (s.siren) set(this.sirenPan.pan, s.siren.pan);
  }

  silence() {
    if (!this.ctx) return;
    this.update(0.016, { engineOn: false });
  }

  // ---------------------------------------------------------------- 一次性音效

  env(g, t, a, peak, dur) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + dur);
  }

  out(opts) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.value = clamp(opts.vol ?? 1, 0, 1.5);
    const p = ctx.createStereoPanner();
    p.pan.value = clamp(opts.pan ?? 0, -1, 1);
    g.connect(p).connect(this.sfxBus);
    return g;
  }

  tone(dest, type, f0, f1, t, dur, peak, a = 0.004) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    const g = this.ctx.createGain();
    this.env(g, t, a, peak, dur);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + a + dur + 0.05);
    return o;
  }

  hit(dest, type, f0, f1, q, t, dur, peak, a = 0.002) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.playbackRate.value = 0.8 + Math.random() * 0.4;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    f.Q.value = q;
    const g = this.ctx.createGain();
    this.env(g, t, a, peak, dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 1.5);
    src.stop(t + a + dur + 0.05);
  }

  play(name, opts = {}) {
    if (!this.ctx || this.muted) return;
    if ((opts.vol ?? 1) < 0.03) return;
    const t = this.ctx.currentTime + 0.005;
    const o = this.out(opts);
    const H = opts.heavy ? 1.4 : 1;
    const P = opts.pitch || 1;
    switch (name) {
      case 'swish':
        this.hit(o, 'bandpass', 500, 2600, 1.2, t, opts.heavy ? 0.22 : 0.13, 0.35 * H);
        break;
      case 'hit_punch':
        this.tone(o, 'sine', 160, 55, t, 0.14, 0.9 * H);
        this.hit(o, 'lowpass', 1800, 400, 0.7, t, 0.08, 0.7 * H);
        break;
      case 'hit_kick':
        this.tone(o, 'sine', 120, 40, t, 0.2, 1.0);
        this.hit(o, 'lowpass', 900, 200, 0.7, t, 0.12, 0.6);
        break;
      case 'hit_pipe':
        for (const [f, v] of [[520, 0.3], [1345, 0.22], [2270, 0.16], [3120, 0.1]]) this.tone(o, 'sine', f * P, f * 0.98 * P, t, 0.45 * H, v * H);
        this.hit(o, 'highpass', 3000, 3000, 0.7, t, 0.04, 0.6);
        this.tone(o, 'sine', 140, 60, t, 0.1, 0.5);
        break;
      case 'hit_chain':
        for (let i = 0; i < 6; i += 1) this.hit(o, 'bandpass', 4200 + Math.random() * 2000, 3000, 3, t + i * 0.018 + Math.random() * 0.01, 0.05, 0.35);
        this.tone(o, 'sine', 150, 60, t, 0.1, 0.6);
        break;
      case 'hit_bat':
        this.tone(o, 'sine', 240, 170, t, 0.12, 0.8 * H);
        this.hit(o, 'bandpass', 950, 700, 3, t, 0.09, 0.9 * H);
        this.tone(o, 'sine', 110, 50, t, 0.14, 0.6 * H);
        break;
      case 'hit_prod': {
        const buzz = this.ctx.createOscillator();
        buzz.type = 'sawtooth';
        buzz.frequency.value = 95;
        const am = this.ctx.createOscillator();
        am.frequency.value = 31;
        const amg = this.ctx.createGain();
        amg.gain.value = 0.5;
        const g = this.ctx.createGain();
        this.env(g, t, 0.005, 0.4, 0.4);
        am.connect(amg).connect(g.gain);
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 400;
        buzz.connect(hp).connect(g).connect(o);
        buzz.start(t); am.start(t); buzz.stop(t + 0.5); am.stop(t + 0.5);
        for (let i = 0; i < 5; i += 1) this.hit(o, 'highpass', 5000, 5000, 1, t + Math.random() * 0.3, 0.02, 0.5);
        this.tone(o, 'sine', 150, 60, t, 0.1, 0.5);
        break;
      }
      case 'grunt': {
        // 共振峰合成的 "呃！"
        const v = this.ctx.createOscillator();
        v.type = 'sawtooth';
        const f0 = (130 + Math.random() * 40) * P;
        v.frequency.setValueAtTime(f0, t);
        v.frequency.exponentialRampToValueAtTime(f0 * 0.7, t + 0.2);
        const g = this.ctx.createGain();
        this.env(g, t, 0.01, 0.35, 0.18);
        for (const [ff, qq, gg] of [[650, 6, 1], [1100, 8, 0.6], [2400, 10, 0.25]]) {
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.value = ff * (0.9 + Math.random() * 0.2);
          bp.Q.value = qq;
          const fg = this.ctx.createGain();
          fg.gain.value = gg;
          v.connect(bp).connect(fg).connect(g);
        }
        g.connect(o);
        v.start(t);
        v.stop(t + 0.3);
        break;
      }
      case 'crash':
        this.tone(o, 'sine', 90, 30, t, 0.5, 1.0);
        this.hit(o, 'lowpass', 1400, 200, 0.8, t, 0.5, 0.9);
        this.hit(o, 'bandpass', 3200, 900, 4, t + 0.05, 0.6, 0.35);
        this.tone(o, 'sawtooth', 70, 40, t, 0.35, 0.2);
        break;
      case 'carcrash':
        this.tone(o, 'sine', 70, 25, t, 0.7, 1.2);
        this.hit(o, 'lowpass', 2000, 150, 0.8, t, 0.8, 1.0);
        this.hit(o, 'bandpass', 2600, 700, 5, t + 0.04, 0.9, 0.4);
        for (let i = 0; i < 10; i += 1) this.tone(o, 'sine', 3000 + Math.random() * 4000, 2800, t + 0.05 + Math.random() * 0.4, 0.08, 0.08);
        break;
      case 'explode':
        this.tone(o, 'sine', 60, 20, t, 1.2, 1.3);
        this.hit(o, 'lowpass', 2500, 80, 0.7, t, 1.6, 1.2);
        break;
      case 'thud':
        this.tone(o, 'sine', 95, 40, t, 0.2, 0.8);
        this.hit(o, 'lowpass', 500, 150, 0.7, t, 0.16, 0.6);
        break;
      case 'bump':
        this.tone(o, 'sine', 120, 60, t, 0.1, 0.5);
        this.hit(o, 'lowpass', 900, 300, 0.7, t, 0.06, 0.35);
        break;
      case 'land':
        this.tone(o, 'sine', 80, 35, t, 0.25, opts.heavy ? 0.9 : 0.5);
        this.hit(o, 'lowpass', 700, 150, 0.7, t, 0.2, opts.heavy ? 0.7 : 0.4);
        break;
      case 'scrape':
        this.hit(o, 'bandpass', 3400, 2400, 3, t, 0.35, 0.45);
        this.hit(o, 'bandpass', 1500, 1200, 5, t, 0.25, 0.3);
        break;
      case 'horn':
        if (opts.big) {
          this.tone(o, 'sawtooth', 155, 150, t, 0.7, 0.18, 0.02);
          this.tone(o, 'sawtooth', 196, 190, t, 0.7, 0.14, 0.02);
        } else {
          this.tone(o, 'square', 392, 390, t, 0.4, 0.12, 0.01);
          this.tone(o, 'square', 311, 310, t, 0.4, 0.1, 0.01);
        }
        break;
      case 'whoosh':
        this.hit(o, 'bandpass', 3000, 400, 1.5, t, 0.45, 0.5);
        break;
      case 'nitro':
        this.hit(o, 'bandpass', 400, 3200, 1.2, t, 0.45, 0.5);
        this.tone(o, 'sawtooth', 200, 600, t, 0.35, 0.12);
        break;
      case 'pickup':
        [880, 1175, 1568].forEach((f, i) => this.tone(o, 'triangle', f, f, t + i * 0.06, 0.18, 0.25));
        break;
      case 'ko':
        this.tone(o, 'square', 523, 523, t, 0.12, 0.12);
        this.tone(o, 'square', 784, 784, t + 0.08, 0.22, 0.12);
        this.tone(o, 'sine', 60, 30, t, 0.4, 0.7);
        break;
      case 'count':
        this.tone(o, 'square', 440, 440, t, 0.2, 0.18);
        break;
      case 'go':
        this.tone(o, 'square', 880, 880, t, 0.6, 0.2);
        this.tone(o, 'square', 1320, 1320, t, 0.6, 0.08);
        break;
      case 'perfect':
        [660, 880, 1320, 1760].forEach((f, i) => this.tone(o, 'triangle', f, f, t + i * 0.05, 0.25, 0.2));
        break;
      case 'cheer':
        for (let i = 0; i < 16; i += 1) this.hit(o, 'bandpass', 600 + Math.random() * 2400, 500 + Math.random() * 2000, 2, t + Math.random() * 0.6, 1.8 + Math.random(), 0.12, 0.3);
        this.tone(o, 'sine', 2200, 2600, t + 0.3, 0.3, 0.1);
        [523, 659, 784, 1047].forEach((f, i) => this.tone(o, 'square', f, f, t + i * 0.12, 0.35, 0.1));
        break;
      case 'finish':
        [392, 523, 659].forEach((f, i) => this.tone(o, 'square', f, f, t + i * 0.14, 0.3, 0.1));
        break;
      case 'busted':
        this.tone(o, 'sawtooth', 392, 330, t, 0.45, 0.16);
        this.tone(o, 'sawtooth', 330, 262, t + 0.45, 0.45, 0.16);
        this.tone(o, 'sawtooth', 262, 180, t + 0.9, 0.9, 0.18);
        break;
      case 'moo': {
        const v = this.ctx.createOscillator();
        v.type = 'sawtooth';
        v.frequency.setValueAtTime(130, t);
        v.frequency.linearRampToValueAtTime(110, t + 0.3);
        v.frequency.linearRampToValueAtTime(90, t + 0.9);
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(300, t);
        lp.frequency.linearRampToValueAtTime(900, t + 0.3);
        lp.frequency.linearRampToValueAtTime(400, t + 0.9);
        const g = this.ctx.createGain();
        this.env(g, t, 0.1, 0.3, 0.9);
        v.connect(lp).connect(g).connect(o);
        v.start(t);
        v.stop(t + 1.1);
        break;
      }
      case 'siren_start':
        this.tone(o, 'triangle', 700, 1300, t, 0.35, 0.12);
        this.tone(o, 'triangle', 1300, 700, t + 0.35, 0.4, 0.12);
        break;
      case 'hit_pan':
        for (const [f, v] of [[410, 0.42], [1010, 0.3], [1730, 0.24], [2660, 0.16]]) this.tone(o, 'sine', f * P, f * 0.995 * P, t, 0.85 * H, v * H);
        this.hit(o, 'lowpass', 1600, 300, 0.7, t, 0.06, 0.8);
        break;
      case 'hit_blade':
        this.hit(o, 'highpass', 5200, 8000, 1.4, t, 0.16, 0.6 * H);
        for (const f of [2900, 4350]) this.tone(o, 'sine', f, f * 1.02, t, 0.4, 0.12);
        this.tone(o, 'sine', 120, 50, t, 0.12, 0.6);
        break;
      case 'radio':
        this.hit(o, 'bandpass', 2600, 1800, 2.5, t, 0.09, 0.28);
        this.tone(o, 'square', 1180, 1180, t + 0.07, 0.05, 0.05);
        break;
      case 'beep':
        this.tone(o, 'square', 1480 * P, 1480 * P, t, 0.09, 0.16);
        break;
      case 'burst':
        this.hit(o, 'highpass', 1800, 400, 0.7, t, 0.5, 0.8);
        this.tone(o, 'sine', 160, 50, t, 0.16, 0.9);
        break;
      case 'skid':
        this.hit(o, 'bandpass', 2300, 1700, 8, t, 0.6, 0.7);
        break;
      case 'tele':
        this.tone(o, 'sawtooth', 220, 660, t, 0.4, 0.16);
        this.tone(o, 'square', 110, 330, t, 0.4, 0.1);
        break;
      case 'rage':
        this.tone(o, 'sine', 48, 28, t, 1.4, 1.3);
        this.tone(o, 'sawtooth', 90, 45, t, 1.1, 0.35);
        this.hit(o, 'lowpass', 3000, 120, 1, t, 1.2, 0.8);
        break;
      case 'rage_ready':
        [330, 440, 660].forEach((f, i) => this.tone(o, 'sawtooth', f, f, t + i * 0.07, 0.2, 0.1));
        break;
      case 'rage_end':
        this.tone(o, 'sawtooth', 160, 420, t, 0.4, 0.14);
        this.hit(o, 'bandpass', 400, 3000, 1, t, 0.4, 0.3);
        break;
      case 'thunder':
        this.hit(o, 'lowpass', 900, 60, 0.6, t + 0.15, 2.6, 0.9);
        this.tone(o, 'sine', 55, 25, t + 0.12, 1.8, 0.7);
        break;
      case 'talk': {
        // 角色说话的"叽咕"声：共振峰短音
        const f0 = 150 * P * (0.9 + Math.random() * 0.25);
        const g = this.ctx.createGain();
        this.env(g, t, 0.006, 0.12, 0.055);
        const v = this.ctx.createOscillator();
        v.type = 'sawtooth';
        v.frequency.setValueAtTime(f0, t);
        v.frequency.linearRampToValueAtTime(f0 * (0.9 + Math.random() * 0.25), t + 0.07);
        for (const ff of [450 + Math.random() * 450, 1200 + Math.random() * 900]) { const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = ff; bp.Q.value = 6; v.connect(bp).connect(g); }
        g.connect(o);
        v.start(t);
        v.stop(t + 0.1);
        break;
      }
      case 'slam':
        this.tone(o, 'sine', 100, 32, t, 0.35, 1);
        this.hit(o, 'lowpass', 2400, 200, 0.7, t, 0.18, 0.7);
        break;
      case 'click':
        this.tone(o, 'square', 1200, 900, t, 0.04, 0.08);
        break;
      case 'hover':
        this.tone(o, 'triangle', 1500, 1500, t, 0.03, 0.04);
        break;
      case 'buy':
        this.tone(o, 'square', 1318, 1318, t, 0.08, 0.12);
        this.tone(o, 'square', 1760, 1760, t + 0.07, 0.3, 0.12);
        this.hit(o, 'highpass', 6000, 6000, 1, t, 0.1, 0.2);
        break;
      case 'error':
        this.tone(o, 'square', 180, 150, t, 0.2, 0.15);
        break;
      default:
        break;
    }
  }
}
