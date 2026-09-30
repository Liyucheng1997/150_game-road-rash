import * as THREE from 'three';
import './style.css';
import { Renderer } from './core/renderer.js';
import { Input } from './core/input.js';
import { Environment } from './world/environment.js';
import { Particles } from './game/particles.js';
import { CameraRig } from './game/camera.js';
import { Race } from './game/race.js';
import { AudioSys } from './audio/audio.js';
import { Hud } from './ui/hud.js';
import { Menus } from './ui/menus.js';
import { Showroom } from './ui/showroom.js';
import { setupTouch } from './ui/touch.js';
import { THEMES, BIKES, MAX_LEVEL, ACHIEVEMENTS, trackDef, bikeStats } from './data.js';
import { loadSave, persist, resetSave, resultKey, levelCleared, upgradesOf } from './save.js';
import { clamp, money } from './core/util.js';

// ---------------------------------------------------------------- DOM

const app = document.querySelector('#app');
app.innerHTML = `
  <div class="game-root">
    <canvas class="game-canvas" aria-label="暴力摩托 3D 游戏画面"></canvas>
    <div class="hud" data-hud hidden></div>
    <div class="touch" data-touch hidden></div>
    <div class="menus" data-menus></div>
    <div class="toast" data-toast></div>
    <div class="loading" data-loading><b>暴力摩托</b><span>正在生成赛道……</span></div>
  </div>`;
const dom = {
  canvas: app.querySelector('.game-canvas'),
  hud: app.querySelector('[data-hud]'),
  touch: app.querySelector('[data-touch]'),
  menus: app.querySelector('[data-menus]'),
  toast: app.querySelector('[data-toast]'),
  loading: app.querySelector('[data-loading]'),
};

// ---------------------------------------------------------------- 游戏

class Game {
  constructor() {
    this.save = loadSave();
    this.renderer = new Renderer(dom.canvas);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 2600);
    this.renderer.setup(this.scene, this.camera);
    this.env = new Environment(this.scene, this.renderer);
    this.particles = new Particles(this.scene);
    this.cam = new CameraRig(this.camera);
    this.audio = new AudioSys();
    this.input = new Input();
    this.hud = new Hud(dom.hud, this.camera);
    this.menus = new Menus(dom.menus, this);
    this.ctx = {
      scene: this.scene, env: this.env, particles: this.particles, audio: this.audio, hud: this.hud,
      cam: this.cam, save: this.save, renderer: this.renderer, hitStop: (t) => { this.hitStop = Math.max(this.hitStop, t); },
    };
    this.showroom = new Showroom(this.ctx);
    this.screen = 'title';
    this.race = null;
    this.paused = false;
    this.hitStop = 0;
    this.clock = new THREE.Clock();
    this.touchOn = setupTouch(dom.touch, this.input, () => this.togglePause());

    this.input.onKey((code) => this.onKey(code));
    window.addEventListener('pointerdown', () => this.audio.init());
    window.addEventListener('keydown', () => this.audio.init());
    window.addEventListener('resize', () => this.resize());
    window.addEventListener('blur', () => { if (this.screen === 'race' && !this.paused && this.race && this.race.state !== 'over') this.togglePause(true); });

    this.applySettings();
    this.resize();
    this.showroom.setTheme(this.save.lastTheme || 0);
    this.showroom.setBike(this.save.bike, this.save.rider);
    this.go('title');
    dom.loading.classList.add('done');
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
    window.__rr = this;
  }

  persist() {
    persist(this.save);
  }

  applySettings() {
    const st = this.save.settings;
    this.renderer.setQuality(st.quality);
    this.env.setShadowQuality(st.quality);
    this.audio.setVolumes(st.music, st.sfx);
    this.cam.mode = st.camera;
    this.cam.shakeOn = st.shake;
    this.hud.names = st.names;
    this.persist();
    this.resize();
  }

  resize() {
    const w = app.clientWidth;
    const h = app.clientHeight;
    this.renderer.resize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.particles.setViewport(h * this.renderer.renderer.getPixelRatio(), this.camera.fov);
  }

  toast(text) {
    dom.toast.textContent = text;
    dom.toast.classList.add('on');
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => dom.toast.classList.remove('on'), 1600);
  }

  // ---------------------------------------------------------------- 界面切换

  go(name) {
    if (name === 'quick') {
      const lv = 1 + Math.floor(Math.random() * this.save.maxLevel);
      const th = Math.floor(Math.random() * THEMES.length);
      this.prepareRace(lv, th);
      return;
    }
    if (this.race && name !== 'race') this.endRaceWorld();
    this.screen = name;
    this.paused = false;
    this.hud.show(false);
    dom.touch.hidden = true;
    this.showroom.show(true);
    this.showroom.close = name === 'garage';
    this.showroom.setBike(this.save.bike, this.save.rider);
    this.audio.playMusic(5);
    this.audio.muffle(false);
    if (name === 'title') this.menus.title();
    else if (name === 'career') {
      this.menus.careerTheme = this.save.lastTheme || 0;
      this.previewTheme(this.menus.careerTheme);
      this.menus.career();
    } else if (name === 'garage') this.menus.garage();
    else if (name === 'settings') this.menus.settings();
    else if (name === 'records') this.menus.records();
    else if (name === 'help') this.menus.help();
  }

  previewTheme(i) {
    this.showroom.setTheme(i);
  }

  previewBike(i) {
    this.showroom.setBike(i, this.save.rider);
  }

  // ---------------------------------------------------------------- 比赛

  prepareRace(level, themeIndex) {
    this.save.lastLevel = level;
    this.save.lastTheme = themeIndex;
    this.persist();
    dom.loading.classList.remove('done');
    this.menus.hide();
    // 让加载提示先绘制出来
    setTimeout(() => {
      this.endRaceWorld();
      this.showroom.show(false);
      this.showroom.disposeWorld();
      const def = trackDef(level, themeIndex);
      this.race = new Race(this.ctx, def);
      this.hud.setup(this.race);
      this.screen = 'prerace';
      this.menus.prerace(this.race);
      this.audio.playMusic(themeIndex);
      dom.loading.classList.add('done');
    }, 30);
  }

  beginRace() {
    this.menus.hide();
    this.screen = 'race';
    this.paused = false;
    this.hud.show(true);
    this.hud.setup(this.race);
    dom.touch.hidden = !this.touchOn;
    this.cam.snap();
    this.audio.init();
  }

  cancelRace() {
    this.endRaceWorld();
    this.go('career');
  }

  endRaceWorld() {
    if (this.race) {
      this.race.dispose();
      this.race = null;
    }
    this.audio.silence();
    this.showroom.setTheme(this.save.lastTheme || 0);
    this.showroom.show(true);
  }

  retry() {
    const def = this.lastDef || (this.race && this.race.def);
    if (!def) return this.go('career');
    this.paused = false;
    this.prepareRace(def.level, def.themeIndex);
  }

  quitRace() {
    this.paused = false;
    this.endRaceWorld();
    this.go('career');
  }

  togglePause(force) {
    if (this.screen !== 'race' || !this.race) return;
    this.paused = force != null ? force : !this.paused;
    this.audio.muffle(this.paused);
    if (this.paused) {
      this.audio.silence();
      this.menus.pause();
    } else this.menus.hide();
  }

  showPause() {
    this.menus.pause();
  }

  onKey(code) {
    if (code === 'KeyM') this.toast(this.audio.toggleMute() ? '已静音' : '声音开启');
    if (this.screen === 'race') {
      if (code === 'KeyP' || code === 'Escape') this.togglePause();
      if (code === 'KeyC' && !this.paused) this.cycleCamera();
    } else if (code === 'Enter') {
      if (this.screen === 'title') this.go('career');
      else if (this.screen === 'career') this.prepareRace(this.menus.careerLevel, this.menus.careerTheme);
      else if (this.screen === 'prerace') this.beginRace();
      else if (this.screen === 'results') this.afterResults();
    } else if (code === 'Escape') {
      if (this.screen === 'prerace') this.cancelRace();
      else if (this.screen !== 'title' && this.screen !== 'results') this.go('title');
    }
  }

  cycleCamera() {
    this.save.settings.camera = (this.save.settings.camera + 1) % 3;
    this.cam.mode = this.save.settings.camera;
    this.toast(['追尾视角', '远景视角', '车手视角'][this.cam.mode]);
    this.persist();
  }

  // ---------------------------------------------------------------- 结算

  finishRace() {
    const race = this.race;
    const sum = race.summary();
    const s = this.save;
    const def = race.def;
    this.lastDef = def;
    const extra = { notes: [], repair: 0, fine: 0, tow: 0 };
    let gain = sum.prize + sum.ko + sum.stunt + sum.pickup;
    s.stats.races += 1;
    s.stats.kos += sum.stats.kos;
    s.stats.copKos += sum.stats.copKos;
    s.stats.steals += sum.stats.steals;
    s.stats.nearMiss += sum.stats.nearMiss;
    s.stats.maxCombo = Math.max(s.stats.maxCombo, sum.stats.comboBest);
    s.stats.maxAir = Math.max(s.stats.maxAir, sum.stats.maxAir);
    s.stats.distance += Math.max(0, Math.min(race.player.riderS, def.length));

    if (sum.status === 'finished') {
      extra.repair = Math.min(sum.repair, s.money + gain);
      gain -= extra.repair;
      if (sum.rank === 1) s.stats.wins += 1;
      if (sum.rank <= 3) s.stats.podiums += 1;
      const key = resultKey(def.level, def.themeIndex);
      const prev = s.results[key];
      const wasCleared = levelCleared(s, def.level);
      const better = !prev || sum.rank < prev.rank || (sum.rank === prev.rank && sum.time < (prev.time ?? Infinity));
      if (better) s.results[key] = { rank: sum.rank, time: sum.time };
      if (prev && prev.time && sum.time < prev.time && sum.rank <= prev.rank) extra.notes.push({ text: '⏱ 刷新本赛道最快纪录！', cls: 'good' });
      if (sum.rank <= 3) extra.notes.push({ text: `✔ ${def.theme.name} 晋级成功`, cls: 'good' });
      else extra.notes.push({ text: '进入前三名才算晋级，再试一次！', cls: 'bad' });
      if (!wasCleared && levelCleared(s, def.level)) {
        if (def.level < MAX_LEVEL && s.maxLevel === def.level) {
          s.maxLevel += 1;
          extra.notes.push({ text: `🔓 第 ${def.level} 级全部晋级！解锁第 ${s.maxLevel} 级`, cls: 'unlock' });
          extra.nextLabel = '前往下一级';
          this.menus.careerLevel = s.maxLevel;
        } else if (def.level === MAX_LEVEL) {
          extra.notes.push({ text: '👑 你已征服全部赛道 —— 暴力摩托之王！', cls: 'unlock' });
        }
      }
    } else if (sum.status === 'busted') {
      s.stats.busts += 1;
      extra.fine = Math.min(s.money + gain, 400 + def.level * 250 + Math.round(sum.heat * 200));
      gain -= extra.fine;
      extra.notes.push({ text: '被警察逮捕，本场成绩作废。', cls: 'bad' });
    } else if (sum.status === 'wrecked') {
      s.stats.wrecks += 1;
      extra.tow = Math.min(s.money + gain, 300 + def.level * 200);
      gain -= extra.tow;
      extra.notes.push({ text: '摩托报废被拖走，本场成绩作废。车库改装「装甲」可提高车况上限。', cls: 'bad' });
    } else {
      extra.notes.push({ text: '所有对手都已冲线，比赛结束。', cls: 'bad' });
    }
    s.money = Math.max(0, s.money + gain);
    if (gain > 0) s.stats.earned += gain;
    const newAch = this.checkAchievements(sum);
    for (const a of newAch) extra.notes.push({ text: `🏅 解锁成就：${a.name}`, cls: 'unlock' });
    this.persist();

    this.screen = 'results';
    this.hud.show(false);
    dom.touch.hidden = true;
    this.menus.results(sum, extra);
    this.audio.silence();
  }

  afterResults() {
    this.endRaceWorld();
    this.go('career');
  }

  checkAchievements(sum = null) {
    const s = this.save;
    const got = [];
    const give = (id) => {
      if (!s.ach[id]) {
        s.ach[id] = true;
        got.push(ACHIEVEMENTS.find((a) => a.id === id));
      }
    };
    if (sum) {
      if (sum.status === 'finished') give('first_finish');
      if (sum.status === 'finished' && sum.rank === 1) give('first_win');
      if (sum.stats.kos >= 5) give('ko5');
      if (sum.stats.nearMiss >= 10) give('nearmiss10');
      if (sum.stats.copKos >= 1) give('cop_ko');
    }
    if (s.stats.maxCombo >= 10) give('combo10');
    if (s.stats.maxAir >= 1.5) give('air15');
    if (s.stats.steals >= 10) give('steal10');
    if (s.money >= 50000) give('rich');
    if (s.owned.filter(Boolean).length >= 4) give('collector');
    if (BIKES.some((_, i) => { const u = s.upgrades[i]; return u && u.engine === 3 && u.tires === 3 && u.armor === 3 && u.nitro === 3; })) give('maxed');
    if (levelCleared(s, MAX_LEVEL)) give('legend');
    if (!sum) for (const a of got) this.toast(`🏅 成就：${a.name}`);
    return got;
  }

  resetProgress() {
    const settings = { ...this.save.settings };
    const fresh = resetSave();
    Object.keys(this.save).forEach((k) => delete this.save[k]);
    Object.assign(this.save, fresh, { settings });
    this.persist();
    this.menus.careerLevel = null;
    this.toast('进度已重置');
    this.go('title');
  }

  // ---------------------------------------------------------------- 主循环

  loop() {
    requestAnimationFrame(this.loop);
    this.frame(Math.min(this.clock.getDelta(), 0.05));
  }

  // 调试：不依赖 rAF 手动推进若干帧（后台标签页里 rAF 会暂停）
  step(n = 60, dt = 1 / 60, inp = null) {
    for (let i = 0; i < n; i += 1) this.frame(dt, inp);
  }

  // 调试：车库转台上某辆车的固定角度
  shotBike(i, spin = Math.PI / 2) {
    if (this.screen !== 'garage') this.go('garage');
    this.menus.hide();
    this.showroom.spinSpeed = 0;
    this.previewBike(i);
    this.showroom.spin = spin;
    this.step(90);
  }

  frame(dt, forced = null) {
    const inp = forced ? { steer: 0, throttle: 0, brake: 0, nitro: false, ...forced } : this.input.poll();
    if (this.screen === 'race' && this.race) {
      if (inp.pauseDown) this.togglePause();
      if (inp.cameraDown && !this.paused) this.cycleCamera();
      if (!this.paused) {
        if (this.hitStop > 0) {
          this.hitStop = Math.max(0, this.hitStop - dt);
          dt *= 0.25;
        }
        const race = this.race;
        race.update(dt, inp);
        this.hud.update(race, this.audio);
        this.updateAudio(dt, inp, race);
        if (race.done) this.finishRace();
      }
    } else if (this.screen === 'prerace' && this.race) {
      this.race.renderStatic(dt);
      this.particles.update(dt, 0);
    } else if (this.screen === 'results' && this.race) {
      this.race.update(dt, { steer: 0, throttle: 0, brake: 0, nitro: false });
    } else {
      this.showroom.update(dt);
    }
    this.renderer.render();
  }

  updateAudio(dt, inp, race) {
    const p = race.player;
    const riding = p.riding;
    const cd = race.state === 'countdown';
    const nearest = race.racers
      .filter((r) => !r.isPlayer && r.riding && r.kind !== 'cop' && Math.abs(r.s - p.s) < 90)
      .sort((a, b) => Math.abs(a.s - p.s) - Math.abs(b.s - p.s))
      .slice(0, 2)
      .map((r) => {
        const ds = r.s - p.s;
        const rel = r.v - p.v;
        return {
          rpm: clamp(0.35 + (r.v / r.stats.maxSpeed) * 0.6, 0.2, 1),
          vol: clamp(1 / (1 + Math.abs(ds) / 10), 0, 1),
          pan: clamp((r.x - p.x) / 9, -1, 1),
          pitch: 1 + clamp((ds > 0 ? -rel : rel) / 90, -0.15, 0.15),
        };
      });
    let siren = null;
    for (const c of race.cops) {
      const ds = c.riderS - p.riderS;
      if (Math.abs(ds) < 260) {
        const vol = clamp(1 / (1 + Math.abs(ds) / 35), 0, 1);
        if (!siren || vol > siren.vol) siren = { vol, pan: clamp((c.x - p.x) / 10, -1, 1) };
      }
    }
    if (!siren) {
      for (const c of race.traffic.cars) {
        if (!c.police) continue;
        const ds = c.s - p.s;
        if (Math.abs(ds) < 200) siren = { vol: clamp(1 / (1 + Math.abs(ds) / 35), 0, 1), pan: clamp((c.x - p.x) / 10, -1, 1) };
      }
    }
    const throttle = riding && (race.state === 'racing' || cd) ? inp.throttle : 0;
    this.audio.update(dt, {
      voice: p.stats.voice,
      ratio: riding ? p.v / p.stats.maxSpeed : 0,
      throttle,
      forcedRpm: cd ? 0.15 + race.rpmStart * 0.85 : null,
      engineOn: riding && race.state !== 'over',
      speed: riding ? p.v : 0,
      skid: riding && p.braking && p.v > 15 ? 0.7 : riding && Math.abs(p.lean) > 0.55 && p.v > 30 ? 0.35 : 0,
      gravel: riding && p.offroad ? clamp(p.v / 20, 0, 1) : 0,
      nitro: p.nitro,
      rivals: nearest,
      siren,
    });
  }
}

const game = new Game();
if (import.meta.env.DEV) import('./dev.js').then((m) => m.installDevTools(game));
