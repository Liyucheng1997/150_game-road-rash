import * as THREE from 'three';
import './gfx/atmosphere.js';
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
import { THEMES, BIKES, MAX_LEVEL, ACHIEVEMENTS, WEAPONS, trackDef, missionDef, bikeStats } from './data.js';
import { MISSIONS, PROLOGUE, ENDINGS, CHAPTERS } from './story.js';
import { skillMods, drawCards } from './skills.js';
import { newRun, stageDef, applyCard } from './endless.js';
import { BikeModel } from './models/bike.js';
import { Rider } from './models/rider.js';
import { createVehicle } from './models/vehicles.js';
import { riderOf } from './cast.js';
import { Portraits } from './ui/portraits.js';
import { Cutscene } from './ui/cutscene.js';
import { loadSave, persist, resetSave, resultKey, levelCleared, upgradesOf } from './save.js';
import { clamp } from './core/util.js';

// ---------------------------------------------------------------- DOM

const app = document.querySelector('#app');
app.innerHTML = `
  <div class="game-root">
    <canvas class="game-canvas" aria-label="暴力摩托 3D 游戏画面"></canvas>
    <div class="hud" data-hud hidden></div>
    <div class="touch" data-touch hidden></div>
    <div class="menus" data-menus></div>
    <div class="cutscene" data-cut hidden></div>
    <div class="toast" data-toast></div>
    <div class="loading" data-loading><b>暴力摩托</b><span>正在生成赛道……</span></div>
  </div>`;
const dom = {
  canvas: app.querySelector('.game-canvas'),
  hud: app.querySelector('[data-hud]'),
  touch: app.querySelector('[data-touch]'),
  menus: app.querySelector('[data-menus]'),
  toast: app.querySelector('[data-toast]'),
  cut: app.querySelector('[data-cut]'),
  loading: app.querySelector('[data-loading]'),
};

// ---------------------------------------------------------------- 游戏

class Game {
  constructor() {
    this.save = loadSave();
    this.renderer = new Renderer(dom.canvas);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.12, 2600);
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
    this.portraits = new Portraits(this.renderer, this.env);
    this.hud.portrait = (n) => this.portraits.get(n);
    this.showroom = new Showroom(this.ctx);
    this.cut = new Cutscene(this, dom.cut);
    this.env.onThunder = () => this.audio.play('thunder', { vol: 0.8, pan: Math.random() * 1.4 - 0.7 });
    this.run = null;
    this.pendingPost = null;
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

    if (!this.save.settings.quality) this.save.settings.quality = this.renderer.suggestQuality();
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
    if (this.showroom && this.showroom.shift) this.showroom.setShift(this.showroom.shift);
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
    if (this.race && name !== 'race') this.endRaceWorld();
    this.screen = name;
    this.paused = false;
    this.hud.show(false);
    dom.touch.hidden = true;
    this.showroom.show(true);
    this.showroom.hideModel = false;
    this.showroom.close = name === 'garage';
    this.showroom.mode = name === 'garage' ? 'close' : 'ride';
    this.showroom.setShift(name === 'title' ? -0.17 : app.clientWidth > app.clientHeight * 1.2 ? 0.22 : 0);
    this.showroom.setBike(this.save.bike, this.save.rider);
    if (name === 'garage') { this.showroom.spin = 2.5; if (this.showroom.model.rider) this.showroom.model.rider.setWeapon(this.save.arm); }
    this.audio.playMusic(5);
    this.audio.muffle(false);
    if (name === 'title') { this.previewTheme(this.titleTheme()); this.menus.title(); } else if (name === 'story') {
      this.menus.storyCh = null;
      this.menus.storyPick = null;
      this.previewTheme(CHAPTERS[MISSIONS[Math.min(this.save.story.at, MISSIONS.length - 1)].ch].theme);
      this.menus.story();
    } else if (name === 'career') {
      this.menus.careerTheme = this.save.lastTheme || 0;
      this.previewTheme(this.menus.careerTheme);
      this.menus.career();
    } else this.menus[name]();
  }

  titleTheme() {
    return CHAPTERS[MISSIONS[Math.min(this.save.story.at, MISSIONS.length - 1)].ch].theme;
  }

  // ---------------------------------------------------------------- 剧情

  showScene(lines, world, done) {
    if (!lines || !lines.length) { done(null); return; }
    this.endRaceWorld(true);
    this.screen = 'cutscene';
    this.showroom.setShift(0);
    this.hud.show(false);
    dom.touch.hidden = true;
    this.audio.playMusic(7);
    this.showroom.show(true);
    this.cut.play(lines, world, done);
  }

  playStory(i) {
    const m = MISSIONS[i];
    this.storyIndex = i;
    const start = () => this.showScene(m.pre, { theme: m.theme, variant: m.variant }, () => this.prepare(missionDef(m)));
    if (i === 0 && !this.save.story.seen) {
      this.save.story.seen = true;
      this.persist();
      this.showScene(PROLOGUE, { theme: 4, variant: 'aurora' }, start);
    } else start();
  }

  // ---------------------------------------------------------------- 无尽

  startRun() {
    this.run = newRun(skillMods(this.save));
    this.nextStage();
  }

  nextStage() {
    this.prepare(stageDef(this.run, bikeStats(this.save.bike, upgradesOf(this.save, this.save.bike))));
  }

  pickCard(id) {
    applyCard(this.run, id);
    this.audio.play('slam');
    this.run.stage += 1;
    this.nextStage();
  }

  previewTheme(i) {
    this.showroom.setTheme(i);
  }

  previewBike(i) {
    this.showroom.setBike(i, this.save.rider);
  }

  // ---------------------------------------------------------------- 比赛

  prepareRace(level, themeIndex, variant = null) {
    this.save.lastLevel = level;
    this.save.lastTheme = themeIndex;
    this.persist();
    this.prepare(trackDef(level, themeIndex, variant));
  }

  prepare(def) {
    dom.loading.classList.remove('done');
    dom.loading.querySelector('b').textContent = def.mission ? def.mission.name : def.theme.name;
    dom.loading.querySelector('span').textContent = def.mission ? def.mission.goal : `第 ${def.level} 级`;
    this.menus.hide();
    // 让加载提示先绘制出来
    setTimeout(() => {
      this.endRaceWorld(true);
      this.showroom.setShift(0);
      this.showroom.show(false);
      this.showroom.disposeWorld();
      this.race = new Race(this.ctx, def);
      this.warmUp();
      this.hud.setup(this.race);
      this.screen = 'prerace';
      this.menus.prerace(this.race);
      this.audio.playMusic(def.mission && ['boss', 'smash'].includes(def.mission.type) ? 6 : def.themeIndex);
      dom.loading.classList.add('done');
    }, 60);
  }

  // 常驻一份隐藏的各类车辆/摩托，保住它们的着色器程序；开赛前统一预编译，避免途中卡顿
  warmUp() {
    if (!this.warm) {
      this.warm = new THREE.Group();
      this.warm.visible = false;
      for (const t of ['sedan', 'taxi', 'van', 'truck', 'bus', 'police']) this.warm.add(createVehicle(t));
      for (const st of ['naked', 'sport', 'super', 'ev', 'dirt', 'cruiser']) this.warm.add(new BikeModel({ style: st, detail: 0.3, noRider: true }).group);
      this.warm.add(new BikeModel({ cop: true, detail: 0.3, rider: riderOf('COP') }).group);
      this.warm.add(new Rider(riderOf('BIFF')).root);
      this.scene.add(this.warm);
    }
    this.renderer.renderer.compile(this.scene, this.camera);
    this.race.renderStatic(0.016);
    this.renderer.render(0.016);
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

  homeOf(def) {
    return def && def.endless ? 'endless' : def && def.mission ? 'story' : 'career';
  }

  cancelRace() {
    const h = this.homeOf(this.race && this.race.def);
    this.endRaceWorld();
    this.go(h);
  }

  // bare：马上要换别的场景，不必恢复菜单背景
  endRaceWorld(bare = false) {
    if (this.race) {
      this.race.dispose();
      this.race = null;
    }
    this.audio.silence();
    this.hud.show(false);
    if (bare) return;
    this.showroom.show(true);
  }

  retry() {
    const def = this.lastDef || (this.race && this.race.def);
    if (!def) return this.go('career');
    this.paused = false;
    this.prepare(def.mission ? missionDef(def.mission) : trackDef(def.level, def.themeIndex));
  }

  quitRace() {
    this.paused = false;
    const def = this.race && this.race.def;
    if (def && def.endless) { this.audio.muffle(false); this.endRun({ status: 'quit', failText: '中途下车' }); return; }
    this.endRaceWorld();
    this.go(this.homeOf(def));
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
    if (this.screen === 'cutscene') {
      if (code === 'Escape') this.cut.finish();
      else if (['Space', 'Enter', 'KeyJ', 'ArrowRight'].includes(code)) this.cut.next();
    } else if (this.screen === 'race') {
      if (code === 'KeyP' || code === 'Escape') this.togglePause();
      if (code === 'KeyC' && !this.paused) this.cycleCamera();
    } else if (code === 'Enter') {
      if (this.screen === 'title') this.go('story');
      else if (this.screen === 'story' && this.menus.storyPick <= this.save.story.at) this.playStory(this.menus.storyPick);
      else if (this.screen === 'career') this.prepareRace(this.menus.careerLevel, this.menus.careerTheme);
      else if (this.screen === 'prerace') this.beginRace();
      else if (this.screen === 'results') this.afterResults();
    } else if (code === 'Escape') {
      if (this.screen === 'prerace') this.cancelRace();
      else if (!['title', 'results', 'cards'].includes(this.screen)) this.go('title');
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
    if (def.endless) { this.finishStage(race, sum); return; }
    const m = def.mission;
    const extra = { notes: [], repair: 0, fine: 0, tow: 0, mission: m };
    let gain = sum.prize + sum.ko + sum.stunt + sum.pickup;
    s.stats.races += 1;
    s.stats.kos += sum.stats.kos;
    s.stats.copKos += sum.stats.copKos;
    s.stats.steals += sum.stats.steals;
    s.stats.nearMiss += sum.stats.nearMiss;
    s.stats.maxCombo = Math.max(s.stats.maxCombo, sum.stats.comboBest);
    s.stats.maxAir = Math.max(s.stats.maxAir, sum.stats.maxAir);
    s.stats.distance += Math.max(0, Math.min(race.player.riderS, def.length));
    this.pendingPost = null;

    if (sum.status === 'finished') {
      extra.repair = Math.min(sum.repair, s.money + gain);
      gain -= extra.repair;
      if (sum.rank === 1) s.stats.wins += 1;
      if (sum.rank <= 3) s.stats.podiums += 1;
      if (m) {
        const i = MISSIONS.findIndex((x) => x.id === m.id);
        const old = s.story.stars[m.id] || 0;
        if (sum.stars > old) {
          s.sp += sum.stars - old;
          s.story.stars[m.id] = sum.stars;
          extra.notes.push({ text: `技能点 +${sum.stars - old}`, cls: 'unlock' });
        }
        if (i === s.story.at) {
          s.story.at += 1;
          if (m.weapon && !s.arms.includes(m.weapon)) { s.arms.push(m.weapon); extra.notes.push({ text: `解锁武器「${WEAPONS[m.weapon].name}」，在车库装备`, cls: 'unlock' }); }
        }
        this.pendingPost = m;
      } else {
        const key = resultKey(def.level, def.themeIndex);
        const prev = s.results[key];
        const wasCleared = levelCleared(s, def.level);
        const better = !prev || sum.rank < prev.rank || (sum.rank === prev.rank && sum.time < (prev.time ?? Infinity));
        if (better) s.results[key] = { rank: sum.rank, time: sum.time };
        if (prev && prev.time && sum.time < prev.time && sum.rank <= prev.rank) extra.notes.push({ text: '刷新本赛道最快纪录', cls: 'good' });
        if (sum.rank <= 3 && (!prev || prev.rank > 3)) { s.sp += 1; extra.notes.push({ text: '技能点 +1', cls: 'unlock' }); }
        if (sum.rank <= 3) extra.notes.push({ text: `${def.theme.name} 晋级`, cls: 'good' });
        else extra.notes.push({ text: '进入前三名才算晋级', cls: 'bad' });
        if (!wasCleared && levelCleared(s, def.level)) {
          if (def.level < MAX_LEVEL && s.maxLevel === def.level) {
            s.maxLevel += 1;
            extra.notes.push({ text: `第 ${def.level} 级全部晋级，解锁第 ${s.maxLevel} 级`, cls: 'unlock' });
            extra.nextLabel = '前往下一级';
            this.menus.careerLevel = s.maxLevel;
          } else if (def.level === MAX_LEVEL) {
            extra.notes.push({ text: '你已征服全部赛道', cls: 'unlock' });
          }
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
      extra.notes.push({ text: '摩托报废被拖走。改装「装甲」能提高车况上限。', cls: 'bad' });
    } else if (sum.status === 'failed') {
      extra.repair = Math.min(sum.repair, s.money + gain);
      gain -= extra.repair;
    } else {
      extra.notes.push({ text: '所有对手都已冲线，比赛结束。', cls: 'bad' });
    }
    s.money = Math.max(0, s.money + gain);
    if (gain > 0) s.stats.earned += gain;
    const newAch = this.checkAchievements(sum);
    for (const a of newAch) extra.notes.push({ text: `成就：${a.name}`, cls: 'unlock' });
    this.persist();

    this.audio.muffle(false);
    this.screen = 'results';
    this.hud.show(false);
    dom.touch.hidden = true;
    this.menus.results(sum, extra);
    this.audio.silence();
  }

  afterResults() {
    const m = this.pendingPost;
    this.pendingPost = null;
    const def = this.lastDef;
    if (m) {
      this.showScene(m.post, { theme: m.theme, variant: m.variant }, (tag) => {
        if (tag === 'ending') {
          const k = this.save.story.finale || 'brother';
          this.persist();
          this.showScene(ENDINGS[k], { theme: k === 'brother' ? 0 : 1, variant: 'dusk' }, () => { this.go('title'); this.screen = 'credits'; this.menus.credits(k); });
        } else this.go('story');
      });
      return;
    }
    this.endRaceWorld();
    this.go(this.homeOf(def));
  }

  finishStage(race, sum) {
    const r = this.run;
    const s = this.save;
    r.kos += sum.stats.kos;
    s.stats.kos += sum.stats.kos;
    s.stats.races += 1;
    this.audio.silence();
    this.audio.muffle(false);
    this.hud.show(false);
    dom.touch.hidden = true;
    const gain = sum.prize + sum.ko + sum.stunt + sum.pickup;
    r.cash += gain;
    if (sum.status !== 'finished') { this.endRun(sum); return; }
    r.hpRatio = Math.max(0.12, sum.hpRatio);
    r.weapon = sum.weapon;
    this.screen = 'cards';
    this.audio.play('cheer');
    this.checkAchievements(sum);
    this.menus.cards(r, drawCards(r.taken), gain);
  }

  endRun(sum) {
    const r = this.run;
    const s = this.save;
    const done = r.stage - 1;
    const best = done > s.endless.best;
    s.endless.best = Math.max(s.endless.best, done);
    s.endless.cash = Math.max(s.endless.cash, r.cash);
    s.money += r.cash;
    s.stats.earned += r.cash;
    this.checkAchievements();
    this.persist();
    this.endRaceWorld();
    this.go('endless');
    this.screen = 'cards';
    this.menus.runOver(r, best && done > 0, sum);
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
    if (s.story.at >= 4) give('story1');
    if (s.story.at >= MISSIONS.length) give('story5');
    if (Object.values(s.story.stars).filter((x) => x >= 3).length >= 10) give('perfect');
    if (s.endless.best >= 5) give('endless5');
    if (s.endless.best >= 10) give('endless10');
    if (sum && (sum.stats.flips || 0) > 0) give('flip');
    if (sum && (sum.stats.bestFlip || 0) >= 2) give('flip3');
    if (sum && (sum.stats.rageKos || 0) >= 3) give('rage3');
    if (!sum) for (const a of got) this.toast(`成就：${a.name}`);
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
    const raw = this.clock.getDelta();
    if (this.screen === 'race' && !this.paused && !document.hidden) this.renderer.adapt(raw);
    this.frame(Math.min(raw, 0.05));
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
        race.tickReal(dt);
        this.realDt = dt;
        dt *= race.timeScale;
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
    } else if (this.screen === 'cards' && this.race) {
      this.race.update(dt, { steer: 0, throttle: 0, brake: 0, nitro: false });
    } else if (this.screen === 'cutscene') {
      this.cut.update(dt);
    } else {
      this.showroom.update(dt);
    }
    this.updateFx(dt);
    if (!this.noRender) this.renderer.render(dt);
  }

  // 把比赛状态翻译成后期效果参数：速度、转向、运动模糊豁免区（同速的车手保持清晰）
  updateFx(dt) {
    const fx = this.renderer.fx;
    const race = this.race;
    const live = race && ['race', 'results', 'cards'].includes(this.screen) && !this.paused;
    const v = live ? (race.scrollV || 0) * race.timeScale : this.showroom.active ? this.showroom.scrollV || 0 : 0;
    fx.vel = v;
    const rd = 1 - Math.exp(-6 * (this.realDt || 0.016));
    fx.rage += ((live && race.rageT > 0 ? 1 : 0) - fx.rage) * rd;
    fx.bw += ((live && race.koCam ? 0.85 : 0) - fx.bw) * rd * 2;
    fx.hurt += ((live && race.player.hp / race.player.maxHp < 0.28 ? 0.5 : 0) - fx.hurt) * rd;
    fx.mbScale = 1;
    fx.turn = live ? (race.track.curvatureAt(race.track.view.s) || 0) * v : 0;
    // 湿路面反射时隐藏路面、地形、雨丝
    const tr = race ? race.track : this.showroom.track;
    const sc = race ? race.scenery : this.showroom.scenery;
    this.renderer.reflectHide = tr ? [tr.group, ...(this.env.weather ? [this.env.weather.obj] : []), ...(sc ? sc.grass.chunks.map((c) => c.m) : [])] : null;
    // 被追赶的任务打开后视镜
    const chased = live && race.mission && ['disaster', 'escape'].includes(race.mission.type) && !race.koCam && this.screen === 'race' && race.state === 'racing';
    this.renderer.mirrorOn = !!chased;
    if (chased) {
      const m = this.renderer.mirrorCam;
      const q = race.player.riding ? race.player.mesh.position : race.player.rider.root.position;
      m.position.set(q.x * 0.6, q.y + 2.3, q.z + 1.6);
      m.lookAt(q.x * 0.5, q.y + 2.6, q.z + 40);
    }
    const masks = this.renderer.masks;
    for (const m of masks) m.w = 0;
    if (live) {
      let i = 0;
      for (const r of race.racers) {
        if (i >= 9 || !r.mesh.visible) continue;
        const rv = r.mode === 'ride' ? r.v : 0;
        if (!r.isPlayer && Math.abs(rv - v) > 24) continue;
        const p = r.mesh.position;
        masks[i].set(p.x, p.y + 0.85, p.z, 1.5);
        i += 1;
      }
    } else if (this.showroom.active && this.showroom.model) {
      const p = this.showroom.model.group.position;
      masks[0].set(p.x, p.y + 0.85, p.z, 1.55);
    }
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
      rumble: race.mission && race.mission.wall ? 0.15 + (race.mission.near || 0) * 0.85 : 0,
      rain: this.env.theme && this.env.theme.weather === 'rain',
      heli: !!(race.mission && race.mission.heli),
      siren,
    });
  }
}

const game = new Game();
if (import.meta.env.DEV) import('./dev.js').then((m) => m.installDevTools(game));
