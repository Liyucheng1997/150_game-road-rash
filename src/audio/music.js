// 程序化摇滚配乐：鼓 / 贝斯 / 失真强力和弦 / 主旋律，按小节段落（主歌-副歌-过门）循环。
// 每个主题一首，另有菜单曲；全部实时合成，无需音频文件。

const SONGS = [
  // 0 乡村：明快的公路摇滚
  { bpm: 148, root: 40, scale: [0, 2, 4, 7, 9], prog: [0, 5, 3, 4], drums: 'rock', bassPat: 'eighths', gtr: 'chug', lead: 'square', seed: 11 },
  // 1 海岸：夕阳下的冲浪摇滚
  { bpm: 156, root: 45, scale: [0, 3, 5, 7, 10], prog: [0, 3, 6, 5], drums: 'surf', bassPat: 'walk', gtr: 'surf', lead: 'saw', seed: 23 },
  // 2 沙漠：沉重的沙漠 stoner
  { bpm: 124, root: 38, scale: [0, 1, 4, 5, 7, 8, 10], prog: [0, 0, 1, 0], drums: 'heavy', bassPat: 'drone', gtr: 'riff', lead: 'saw', seed: 37 },
  // 3 都市：霓虹合成器 + 工业鼓
  { bpm: 132, root: 41, scale: [0, 3, 5, 7, 10], prog: [0, 5, 3, 6], drums: 'synth', bassPat: 'octave', gtr: 'pad', lead: 'square', seed: 51 },
  // 4 雪山：快速金属
  { bpm: 172, root: 40, scale: [0, 2, 3, 5, 7, 8, 10], prog: [0, 5, 6, 4], drums: 'metal', bassPat: 'gallop', gtr: 'gallop', lead: 'saw', seed: 67 },
  // 5 菜单：慢速布鲁斯摇滚
  { bpm: 104, root: 40, scale: [0, 3, 5, 6, 7, 10], prog: [0, 0, 3, 0, 4, 3, 0, 4], drums: 'shuffle', bassPat: 'shuffle', gtr: 'blues', lead: 'saw', seed: 5 },
  // 6 头目战：低沉急促的重金属
  { bpm: 164, root: 37, scale: [0, 1, 3, 5, 6, 8, 10], prog: [0, 0, 5, 4], drums: 'metal', bassPat: 'gallop', gtr: 'gallop', lead: 'saw', seed: 91 },
  // 7 过场：只有铺底和心跳般的底鼓
  { bpm: 72, root: 38, scale: [0, 2, 3, 7, 8], prog: [0, 3, 1, 4], drums: 'pulse', bassPat: 'pulse', gtr: 'pad', lead: 'saw', seed: 101, quiet: true },
];

const DRUMS = {
  rock: { k: 'x.......x.x.....', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
  surf: { k: 'x.....x...x.....', s: '....x.......x..x', h: 'xxxxxxxxxxxxxxxx' },
  heavy: { k: 'x.......x..x....', s: '........x.......', h: 'x...x...x...x...' },
  synth: { k: 'x...x...x...x...', s: '....x.......x...', h: '..x...x...x...x.' },
  metal: { k: 'x.x.x.x.x.x.x.x.', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' },
  pulse: { k: 'x..x............', s: '................', h: '................' },
  shuffle: { k: 'x.....x.x.......', s: '....x.......x...', h: 'x..x..x..x..x..x' },
};

const BASS = {
  eighths: [0, null, 0, null, 0, null, 0, null, 0, null, 0, null, 7, null, 5, null],
  walk: [0, null, 0, 3, 5, null, 7, null, 0, null, 10, null, 7, null, 5, 3],
  drone: [0, null, null, null, 0, null, 0, 1, 0, null, null, null, 0, null, 12, null],
  octave: [0, null, 12, null, 0, null, 12, null, 0, null, 12, null, 0, 12, 0, 12],
  gallop: [0, 0, 0, null, 0, 0, 0, null, 0, 0, 0, null, 0, 0, 0, null],
  pulse: [0, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null],
  shuffle: [0, null, null, 4, null, null, 7, null, null, 9, null, null, 10, null, 9, null],
};

const GTR = {
  chug: 'M.M.M.M.O...M.M.',
  surf: 'O.....O.O.....O.',
  riff: 'O.......O..M.M..',
  pad: 'O...............',
  gallop: 'MMM.MMM.MMM.MMM.',
  blues: 'O.....M.O.....M.',
};

function mtof(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function curve(k) {
  const n = 1024;
  const c = new Float32Array(n);
  for (let i = 0; i < n; i += 1) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return c;
}

export class Music {
  constructor(sys) {
    this.sys = sys;
    this.ctx = sys.ctx;
    const ctx = this.ctx;
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    this.out.connect(sys.musicBus);
    // 吉他失真链
    this.gtrIn = ctx.createGain();
    this.gtrShaper = ctx.createWaveShaper();
    this.gtrShaper.curve = curve(9);
    this.gtrShaper.oversample = '2x';
    this.gtrFilter = ctx.createBiquadFilter();
    this.gtrFilter.type = 'lowpass';
    this.gtrFilter.frequency.value = 3000;
    this.gtrOut = ctx.createGain();
    this.gtrOut.gain.value = 0.22;
    this.gtrIn.connect(this.gtrShaper).connect(this.gtrFilter).connect(this.gtrOut).connect(this.out);
    // 主旋律延迟
    this.leadIn = ctx.createGain();
    this.delay = ctx.createDelay(1);
    this.fb = ctx.createGain();
    this.fb.gain.value = 0.32;
    this.leadIn.connect(this.out);
    this.leadIn.connect(this.delay).connect(this.fb).connect(this.delay);
    this.delay.connect(this.out);
    this.song = null;
    this.timer = null;
  }

  play(i) {
    if (this.current === i) return;
    this.current = i;
    const ctx = this.ctx;
    const t = ctx.currentTime;
    this.out.gain.cancelScheduledValues(t);
    this.out.gain.setTargetAtTime(0, t, 0.15);
    clearTimeout(this.startTimer);
    this.startTimer = setTimeout(() => {
      this.song = SONGS[i] || SONGS[0];
      this.stepDur = 60 / this.song.bpm / 4;
      this.delay.delayTime.value = this.stepDur * 3;
      this.step = 0;
      this.bar = 0;
      this.next = ctx.currentTime + 0.1;
      this.makeMelodies();
      this.out.gain.setTargetAtTime(1, ctx.currentTime, 0.3);
      if (!this.timer) this.tick();
    }, 350);
  }

  stop() {
    this.current = null;
    this.out.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
  }

  makeMelodies() {
    const s = this.song;
    const r = rng(s.seed);
    this.melodies = [];
    for (let m = 0; m < 2; m += 1) {
      const notes = [];
      let deg = 2;
      for (let i = 0; i < 16 * 4; i += 1) {
        if (r() < (i % 4 === 0 ? 0.85 : 0.35)) {
          deg = Math.max(0, Math.min(s.scale.length * 2 - 1, deg + Math.floor(r() * 5) - 2));
          const oct = Math.floor(deg / s.scale.length);
          notes.push({ n: s.scale[deg % s.scale.length] + oct * 12, len: r() < 0.3 ? 2 : 1 });
        } else notes.push(null);
      }
      this.melodies.push(notes);
    }
  }

  tick() {
    this.timer = setTimeout(() => this.tick(), 25);
    if (!this.song || this.ctx.state !== 'running') return;
    while (this.next < this.ctx.currentTime + 0.12) {
      this.schedule(this.step, this.next);
      this.next += this.stepDur * (this.song.drums === 'shuffle' && this.step % 2 === 0 ? 1.18 : this.song.drums === 'shuffle' ? 0.82 : 1);
      this.step += 1;
      if (this.step >= 16) {
        this.step = 0;
        this.bar += 1;
      }
    }
  }

  schedule(step, t) {
    const s = this.song;
    const section = Math.floor(this.bar / 4) % 4; // 0 主歌 1 副歌 2 主歌 3 副歌+过门
    const barInSec = this.bar % 4;
    const chord = s.prog[this.bar % s.prog.length];
    const chordRoot = s.scale[chord % s.scale.length] + (chord >= s.scale.length ? 12 : 0);
    const root = s.root + (s.prog.length > 4 ? [0, 0, 5, 0, 7, 5, 0, 7][this.bar % 8] : chordRoot);
    const d = DRUMS[s.drums];
    const fill = section === 3 && barInSec === 3 && step >= 12;
    const breakdown = section === 2 && barInSec < 2;
    // 鼓
    if (fill && !s.quiet) {
      if (step % 1 === 0) this.snare(t, 0.2 + (step - 12) * 0.08);
    } else {
      if (d.k[step] === 'x') this.kick(t);
      if (d.s[step] === 'x' && !breakdown) this.snare(t, 0.45);
      if (d.h[step] === 'x') this.hat(t, step % 4 === 0 ? 0.12 : 0.07);
    }
    if (step === 0 && barInSec === 0 && !s.quiet) this.crash(t);
    // 贝斯
    const bn = BASS[s.bassPat][step];
    if (bn != null) this.bass(t, root - 12 + bn);
    // 吉他
    const g = GTR[s.gtr][step];
    if (!breakdown && g && g !== '.') {
      if (s.gtr === 'pad') this.pad(t, root, 16 * this.stepDur);
      else this.power(t, root, g === 'O' ? this.stepDur * 3.5 : this.stepDur * 0.7, g === 'M');
    }
    // 副歌主旋律
    if (!s.quiet && (section % 2 === 1 || (s.drums === 'shuffle' && section >= 1))) {
      const mel = this.melodies[section === 3 ? 1 : 0];
      const note = mel[barInSec * 16 + step];
      if (note) this.lead(t, s.root + 24 + note.n, this.stepDur * note.len * 1.6, s.lead);
    }
  }

  // ---------------------------------------------------------------- 乐器

  kick(t) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.13);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.9, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 0.3);
  }

  noise(t, type, freq, dur, vol, q = 0.8) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.sys.noise;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(f).connect(g).connect(this.out);
    src.start(t, Math.random());
    src.stop(t + dur + 0.02);
  }

  snare(t, vol) {
    this.noise(t, 'highpass', 1200, 0.17, vol);
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(200, t);
    o.frequency.exponentialRampToValueAtTime(120, t + 0.08);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol * 0.8, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 0.12);
  }

  hat(t, vol) {
    this.noise(t, 'highpass', 7500, 0.045, vol);
  }

  crash(t) {
    this.noise(t, 'highpass', 5000, 1.3, 0.14);
  }

  bass(t, midi) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = mtof(midi);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(900, t);
    f.frequency.exponentialRampToValueAtTime(220, t + this.stepDur * 1.8);
    f.Q.value = 3;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + this.stepDur * 1.9);
    o.connect(f).connect(g).connect(this.out);
    o.start(t);
    o.stop(t + this.stepDur * 2);
  }

  power(t, midi, dur, mute) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(mute ? 0.5 : 0.7, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = mute ? 900 : 3500;
    f.connect(this.gtrIn);
    g.connect(f);
    for (const [iv, det] of [[0, -6], [0, 6], [7, -4], [7, 5], [12, 0]]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = mtof(midi + iv);
      o.detune.value = det;
      o.connect(g);
      o.start(t);
      o.stop(t + dur + 0.02);
    }
  }

  pad(t, midi, dur) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.3);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(600, t);
    f.frequency.exponentialRampToValueAtTime(2400, t + dur * 0.5);
    g.connect(f).connect(this.out);
    for (const [iv, det] of [[12, -8], [15, 8], [19, -5], [24, 6]]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = mtof(midi + iv);
      o.detune.value = det;
      o.connect(g);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  lead(t, midi, dur, wave) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.type = wave === 'square' ? 'square' : 'sawtooth';
    o.frequency.value = mtof(midi);
    const vib = ctx.createOscillator();
    vib.frequency.value = 5.5;
    const vg = ctx.createGain();
    vg.gain.value = 6;
    vib.connect(vg).connect(o.detune);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 2600;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.09, t + 0.015);
    g.gain.setValueAtTime(0.09, t + dur * 0.7);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(f).connect(g).connect(this.leadIn);
    o.start(t);
    vib.start(t);
    o.stop(t + dur + 0.02);
    vib.stop(t + dur + 0.02);
  }
}
