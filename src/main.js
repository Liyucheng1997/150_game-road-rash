import * as THREE from 'three';
import './style.css';
import { Track, ROAD_WIDTH, PLAYER_Z } from './track.js';
import {
  createBike, createCar, createProp, createSkyline, createGate,
  animateBike, triggerSwing, triggerKick, setWeapon,
} from './meshes.js';
import { Sound } from './audio.js';
import {
  BIKES, RIVAL_DEFS, WEAPON_NAMES, MAX_LEVEL,
  levelConfig, prizeFor, loadSave, persist,
} from './save.js';

const HW = ROAD_WIDTH / 2;
const RIVAL_COUNT = RIVAL_DEFS.length;

// ---------------------------------------------------------------- DOM

const app = document.querySelector('#app');
app.innerHTML = `
  <div class="game-root">
    <canvas class="game-canvas" aria-label="暴力摩托 3D 游戏画面"></canvas>
    <div class="speedlines" data-speedlines></div>
    <div class="vignette" data-vignette></div>
    <div class="labels" data-labels></div>
    <div class="combo" data-combo hidden><b data-combo-n>0</b><small>连击</small><span class="combo-tag" data-combo-tag></span></div>
    <div class="hud" data-hud hidden>
      <div class="hud-rank"><span data-rank>8</span><small>/8</small></div>
      <div class="hud-topright">
        <div class="hud-time" data-time>0:00.0</div>
        <div class="hud-level" data-hud-level>关卡 1</div>
        <div class="hud-kos">击倒 <b data-kos>0</b></div>
      </div>
      <div class="hud-bars">
        <div class="bar-row"><label>体力</label><div class="bar"><i data-stamina></i></div></div>
        <div class="bar-row"><label>车况</label><div class="bar"><i class="hp" data-bikehp></i></div></div>
        <div class="bar-row"><label>氮气</label><div class="bar"><i class="nitro" data-nitro></i></div></div>
        <div class="bar-row weapon-row"><label>武器</label><b data-weapon>拳头</b></div>
      </div>
      <div class="hud-speed"><span data-speed>0</span><small>km/h</small><em class="nitro-tag" data-nitrotag>NITRO!</em></div>
      <div class="hud-progress" data-progress></div>
    </div>
    <div class="toast" data-toast></div>
    <div class="countdown" data-countdown hidden></div>
    <section class="panel panel-menu" data-menu>
      <h1 class="title">暴力摩托</h1>
      <p class="title-sub">ROAD RASH 3D</p>
      <div class="menu-stats" data-menu-stats></div>
      <div class="level-row" data-level-row></div>
      <div class="controls">
        <div><span class="key">W</span><span class="key">↑</span> 油门</div>
        <div><span class="key">S</span><span class="key">↓</span> 刹车</div>
        <div><span class="key">A</span><span class="key">D</span> 转向</div>
        <div><span class="key">Shift</span> 氮气加速</div>
        <div><span class="key">Space</span> 挥拳 / 武器</div>
        <div><span class="key">X</span> 踢腿</div>
        <div><span class="key">P</span> 暂停 <span class="key">M</span> 静音</div>
      </div>
      <div class="actions">
        <button class="primary-button" data-start>开始比赛</button>
        <button class="secondary-button" data-garage-btn>车库</button>
      </div>
      <p class="hint">连续击倒对手攒 <b>连击</b> 与 <b>氮气</b>；按住 Shift 喷氮气反超。摔车后跑回摩托继续 —— 小心别被警察逮住。</p>
    </section>
    <section class="panel panel-garage" data-garage hidden>
      <h2 class="panel-title">车库</h2>
      <div class="garage-money" data-garage-money></div>
      <div class="garage-list" data-garage-list></div>
      <div class="actions"><button class="secondary-button" data-garage-back>返回</button></div>
    </section>
    <section class="panel panel-results" data-results hidden>
      <h2 class="panel-title" data-results-title>比赛结果</h2>
      <div class="results-body" data-results-body></div>
      <div class="actions">
        <button class="primary-button" data-results-again>再来一场</button>
        <button class="secondary-button" data-results-menu>返回菜单</button>
      </div>
    </section>
    <section class="panel panel-pause" data-pause hidden>
      <h2 class="panel-title">已暂停</h2>
      <div class="actions">
        <button class="primary-button" data-resume>继续</button>
        <button class="secondary-button" data-quit>放弃比赛</button>
      </div>
    </section>
  </div>
`;

const dom = {
  canvas: app.querySelector('.game-canvas'),
  speedlines: app.querySelector('[data-speedlines]'),
  vignette: app.querySelector('[data-vignette]'),
  labels: app.querySelector('[data-labels]'),
  combo: app.querySelector('[data-combo]'),
  comboN: app.querySelector('[data-combo-n]'),
  comboTag: app.querySelector('[data-combo-tag]'),
  hud: app.querySelector('[data-hud]'),
  rank: app.querySelector('[data-rank]'),
  time: app.querySelector('[data-time]'),
  hudLevel: app.querySelector('[data-hud-level]'),
  kos: app.querySelector('[data-kos]'),
  stamina: app.querySelector('[data-stamina]'),
  bikehp: app.querySelector('[data-bikehp]'),
  nitro: app.querySelector('[data-nitro]'),
  nitrotag: app.querySelector('[data-nitrotag]'),
  weapon: app.querySelector('[data-weapon]'),
  speed: app.querySelector('[data-speed]'),
  progress: app.querySelector('[data-progress]'),
  toast: app.querySelector('[data-toast]'),
  countdown: app.querySelector('[data-countdown]'),
  menu: app.querySelector('[data-menu]'),
  menuStats: app.querySelector('[data-menu-stats]'),
  levelRow: app.querySelector('[data-level-row]'),
  start: app.querySelector('[data-start]'),
  garageBtn: app.querySelector('[data-garage-btn]'),
  garage: app.querySelector('[data-garage]'),
  garageMoney: app.querySelector('[data-garage-money]'),
  garageList: app.querySelector('[data-garage-list]'),
  garageBack: app.querySelector('[data-garage-back]'),
  results: app.querySelector('[data-results]'),
  resultsTitle: app.querySelector('[data-results-title]'),
  resultsBody: app.querySelector('[data-results-body]'),
  resultsAgain: app.querySelector('[data-results-again]'),
  resultsMenu: app.querySelector('[data-results-menu]'),
  pause: app.querySelector('[data-pause]'),
  resume: app.querySelector('[data-resume]'),
  quit: app.querySelector('[data-quit]'),
};

// ---------------------------------------------------------------- 渲染器 / 场景

const renderer = new THREE.WebGLRenderer({ canvas: dom.canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8fc4e8);
scene.fog = new THREE.Fog(0x8fc4e8, 120, 310);

const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 600);
camera.position.set(0, 5, PLAYER_Z + 11);

scene.add(new THREE.HemisphereLight(0xdff2ff, 0x4a6b35, 1.45));
const sun = new THREE.DirectionalLight(0xfff4dd, 1.9);
sun.position.set(-28, 42, 6);
sun.target.position.set(0, 0, -18);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.camera.left = -40;
sun.shadow.camera.right = 40;
sun.shadow.camera.top = 70;
sun.shadow.camera.bottom = -70;
scene.add(sun, sun.target);

const skyline = createSkyline();
scene.add(skyline);

const clock = new THREE.Clock();
const input = new Set();
const tmpVec = new THREE.Vector3();
const tmpVec2 = new THREE.Vector3();
const sound = new Sound();

// ---------------------------------------------------------------- 状态

const save = loadSave();

const G = {
  screen: 'menu',        // menu | garage | race | results
  raceState: 'idle',     // idle | countdown | racing | finished | over
  playerMode: 'ride',    // ride | fly | down | run | mount
  paused: false,
  level: save.unlocked,
  cfg: null,
  time: 0,
  countdownT: 0,
  countdownShown: -1,
  resultsTimer: 0,
  overReason: '',
  trackPos: 0,
  speed: 0,
  throttle: 0,
  stamina: 100,
  bikeHP: 100,
  weapon: 0,
  kos: 0,
  attackCd: 0,
  hitCd: 0,
  shake: 0,
  nitro: 100,        // 氮气量 0~100
  nitroActive: false,
  nitroSound: 0,
  combo: 0,          // 当前连击数
  comboT: 0,         // 连击倒计时
  comboBest: 0,
  hitStop: 0,        // 顿帧计时
  trafficT: 5,
  finishTime: null,
  finalRank: 8,
  rank: 8,
  fov: 62,
};

let track = null;
let rivals = [];
let cars = [];
let props = [];
let particles = [];
let cop = null;
let copSpawned = false;
let gates = [];
let crash = null;
let progressDots = [];

const player = {
  x: 0,
  latV: 0,
  lean: 0,
  mesh: null,
  bikeS: 0,
  bikeX: 0,
  bikeV: 0,
  tip: 0,
};

// 根据当前选中的摩托重建玩家车模（颜色/外形随车库变化）
function buildPlayerBike() {
  const def = BIKES[save.bike];
  if (player.mesh) scene.remove(player.mesh);
  player.mesh = createBike({ color: def.color, style: def.style });
  player.mesh.visible = false;
  scene.add(player.mesh);
}
buildPlayerBike();

// ---------------------------------------------------------------- 输入

window.addEventListener('resize', resize);
window.addEventListener('keydown', (event) => {
  sound.init();
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) event.preventDefault();
  input.add(event.code);
  if (event.repeat) return;
  if (event.code === 'KeyM') {
    const muted = sound.toggle();
    showToast(muted ? '已静音' : '声音开启');
  }
  if (event.code === 'KeyP' && G.screen === 'race') togglePause();
  if (event.code === 'Space' || event.code === 'KeyJ') playerAttack(false);
  if (event.code === 'KeyX' || event.code === 'KeyK') playerAttack(true);
  if (event.code === 'Enter') {
    if (G.screen === 'menu') startRace(G.level);
    else if (G.paused) togglePause();
  }
});
window.addEventListener('keyup', (event) => input.delete(event.code));
window.addEventListener('blur', () => {
  input.clear();
  if (G.screen === 'race' && !G.paused && G.raceState !== 'idle') togglePause();
});
window.addEventListener('pointerdown', () => sound.init(), { once: true });

dom.start.addEventListener('click', () => startRace(G.level));
dom.garageBtn.addEventListener('click', () => showScreen('garage'));
dom.garageBack.addEventListener('click', () => showScreen('menu'));
dom.resultsAgain.addEventListener('click', () => startRace(G.level));
dom.resultsMenu.addEventListener('click', () => showScreen('menu'));
dom.resume.addEventListener('click', togglePause);
dom.quit.addEventListener('click', () => {
  G.paused = false;
  dom.pause.hidden = true;
  showScreen('menu');
});

// ---------------------------------------------------------------- 界面切换

function showScreen(name) {
  G.screen = name;
  dom.menu.hidden = name !== 'menu';
  dom.garage.hidden = name !== 'garage';
  dom.results.hidden = name !== 'results';
  dom.hud.hidden = name !== 'race';
  dom.pause.hidden = true;
  dom.countdown.hidden = true;
  G.paused = false;
  if (name !== 'race') {
    G.raceState = 'idle';
    clearLabels();
  }
  if (name === 'menu') renderMenu();
  if (name === 'garage') renderGarage();
}

function renderMenu() {
  const best = save.best[String(G.level)];
  dom.menuStats.innerHTML = `
    <div class="stat-chip">资金 <b>$${save.money}</b></div>
    <div class="stat-chip">座驾 <b>${BIKES[save.bike].name}</b></div>
    <div class="stat-chip">已解锁 <b>关卡 ${save.unlocked}</b></div>
    <div class="stat-chip">关卡 ${G.level} 最佳 <b>${best != null ? formatTime(best) : '—'}</b></div>
  `;
  let chips = '<span class="level-label">选择关卡</span>';
  for (let i = 1; i <= MAX_LEVEL; i += 1) {
    const locked = i > save.unlocked;
    chips += `<button class="level-chip${i === G.level ? ' active' : ''}${locked ? ' locked' : ''}" data-level="${i}" ${locked ? 'disabled' : ''}>${locked ? '🔒' : i}</button>`;
  }
  dom.levelRow.innerHTML = chips;
  for (const btn of dom.levelRow.querySelectorAll('[data-level]')) {
    btn.addEventListener('click', () => {
      G.level = Number(btn.dataset.level);
      renderMenu();
    });
  }
}

function renderGarage() {
  dom.garageMoney.innerHTML = `资金 <b>$${save.money}</b>`;
  dom.garageList.innerHTML = BIKES.map((bike, i) => {
    const owned = save.owned[i];
    const active = save.bike === i;
    const btn = active
      ? '<button class="secondary-button" disabled>使用中</button>'
      : owned
        ? `<button class="primary-button" data-use="${i}">使用</button>`
        : `<button class="primary-button" data-buy="${i}" ${save.money < bike.price ? 'disabled' : ''}>购买 $${bike.price}</button>`;
    const barWidth = (v, max) => Math.round((v / max) * 100);
    return `
      <div class="bike-card${active ? ' active' : ''}">
        <div class="bike-head"><b>${bike.name}</b><i class="klass">${bike.klass}</i></div>
        <p class="bike-desc">${bike.desc}</p>
        <div class="bike-stat"><label>极速</label><div class="bar"><i style="width:${barWidth(bike.maxSpeed, 72)}%"></i></div><span>${Math.round(bike.maxSpeed * 3.6)}</span></div>
        <div class="bike-stat"><label>加速</label><div class="bar"><i style="width:${barWidth(bike.accel, 26)}%"></i></div></div>
        <div class="bike-stat"><label>操控</label><div class="bar"><i style="width:${barWidth(bike.handling, 15)}%"></i></div></div>
        <div class="bike-stat"><label>氮气</label><div class="bar"><i class="nitro" style="width:${barWidth(bike.nitro, 1.6)}%"></i></div></div>
        <div class="bike-stat"><label>越野</label><div class="bar"><i class="off" style="width:${barWidth(bike.offroad, 1)}%"></i></div></div>
        ${btn}
      </div>
    `;
  }).join('');
  for (const btn of dom.garageList.querySelectorAll('[data-buy]')) {
    btn.addEventListener('click', () => {
      const i = Number(btn.dataset.buy);
      if (save.money >= BIKES[i].price) {
        save.money -= BIKES[i].price;
        save.owned[i] = true;
        save.bike = i;
        persist(save);
        showToast(`买下 ${BIKES[i].name}!`);
        renderGarage();
      }
    });
  }
  for (const btn of dom.garageList.querySelectorAll('[data-use]')) {
    btn.addEventListener('click', () => {
      save.bike = Number(btn.dataset.use);
      persist(save);
      renderGarage();
    });
  }
}

function togglePause() {
  if (G.screen !== 'race' || G.raceState === 'idle') return;
  G.paused = !G.paused;
  dom.pause.hidden = !G.paused;
}

// ---------------------------------------------------------------- 比赛生命周期

function startRace(level) {
  teardownRace();
  buildPlayerBike();
  G.level = level;
  G.cfg = levelConfig(level);
  track = new Track(G.cfg.length, G.cfg.curviness, G.cfg.hilliness);
  scene.add(track.ribbon);

  buildProps();
  buildRivals();
  buildGates();
  cars = [];
  cop = null;
  copSpawned = false;
  crash = null;

  Object.assign(G, {
    raceState: 'countdown',
    playerMode: 'ride',
    time: 0,
    countdownT: 3.6,
    countdownShown: -1,
    resultsTimer: 0,
    trackPos: 0,
    speed: 0,
    stamina: 100,
    bikeHP: 100,
    weapon: 0,
    kos: 0,
    attackCd: 0,
    hitCd: 0,
    shake: 0,
    nitro: 55,
    nitroActive: false,
    nitroSound: 0,
    combo: 0,
    comboT: 0,
    comboBest: 0,
    hitStop: 0,
    trafficT: 6,
    finishTime: null,
    rank: 8,
  });
  player.x = 0;
  player.latV = 0;
  player.lean = 0;
  player.mesh.visible = true;
  player.mesh.rotation.set(0, 0, 0);
  setWeapon(player.mesh, 0);
  dom.hudLevel.textContent = `关卡 ${level}`;
  buildProgressDots();
  showScreen('race');
  dom.countdown.hidden = false;
  dom.combo.hidden = true;
  dom.speedlines.style.opacity = '0';
  dom.nitrotag.classList.remove('on');
}

function teardownRace() {
  if (track) scene.remove(track.ribbon);
  track = null;
  for (const r of rivals) { scene.remove(r.mesh); if (r.label) r.label.remove(); }
  rivals = [];
  for (const c of cars) scene.remove(c.mesh);
  cars = [];
  for (const p of props) scene.remove(p.mesh);
  props = [];
  for (const p of particles) scene.remove(p.mesh);
  particles = [];
  for (const g of gates) scene.remove(g.mesh);
  gates = [];
  if (cop) { scene.remove(cop.mesh); if (cop.label) cop.label.remove(); cop = null; }
  restoreRider();
  player.mesh.visible = false;
  clearLabels();
}

function buildRivals() {
  const playerTop = BIKES[save.bike].maxSpeed;
  const weapons = [3, 2, 1, 1, 0, 0, 0].sort(() => Math.random() - 0.5);
  rivals = RIVAL_DEFS.map((def, i) => {
    const mesh = createBike({ color: def.color });
    scene.add(mesh);
    const weapon = weapons[i];
    setWeapon(mesh, weapon);
    const label = document.createElement('div');
    label.className = 'tag';
    label.textContent = def.name;
    label.style.color = `#${new THREE.Color(def.color).getHexString()}`;
    dom.labels.appendChild(label);
    return {
      name: def.name,
      color: def.color,
      mesh,
      label,
      s: 6 + Math.random() * 10,
      x: -6 + (i % 4) * 4 + Math.random(),
      v: 0,
      topSpeed: Math.max(playerTop * 0.9, (G.cfg.rivalBase + playerTop) * 0.485) * rb(0.92, 1.02),
      accel: rb(10, 14),
      stamina: 100,
      weapon,
      state: 'ride',
      downT: 0,
      tipDir: 1,
      attackT: rb(2, 4),
      laneT: rb(1, 4),
      targetX: rb(-6, 6),
      aggr: rb(0.4, 1.1),
      seed: Math.random() * 10,
      finishTime: null,
    };
  });
}

function buildProps() {
  props = [];
  const addProp = (type, s, x) => {
    const mesh = createProp(type);
    scene.add(mesh);
    props.push({ mesh, type, s, x, span: 0, radius: mesh.userData.radius, solid: mesh.userData.solid, label: mesh.userData.label });
    return props[props.length - 1];
  };
  // 电线杆：固定节奏、贴近路边（原版味道）
  for (let i = 0; i < 16; i += 1) {
    const p = addProp('pole', -20 + i * 55, (i % 2 === 0 ? -1 : 1) * 9.8);
    p.span = 16 * 55;
  }
  for (let i = 0; i < 24; i += 1) {
    const p = addProp('tree', -10 + i * 36 + rb(0, 20), (Math.random() < 0.5 ? -1 : 1) * rb(11, 30));
    p.span = 24 * 36;
  }
  for (let i = 0; i < 18; i += 1) {
    const p = addProp('bush', i * 48 + rb(0, 30), (Math.random() < 0.5 ? -1 : 1) * rb(9, 16));
    p.span = 18 * 48;
  }
  for (let i = 0; i < 6; i += 1) {
    const p = addProp('sign', 120 + i * 150 + rb(0, 60), (Math.random() < 0.5 ? -1 : 1) * 9.6);
    p.span = 6 * 150;
  }
  for (let i = 0; i < 4; i += 1) {
    const p = addProp('billboard', 200 + i * 260 + rb(0, 80), (Math.random() < 0.5 ? -1 : 1) * rb(13, 17));
    p.span = 4 * 260;
  }
  for (let i = 0; i < 4; i += 1) {
    const p = addProp('house', 300 + i * 330 + rb(0, 120), (Math.random() < 0.5 ? -1 : 1) * rb(20, 38));
    p.span = 4 * 330;
  }
}

function buildGates() {
  const start = createGate('START');
  const finish = createGate('FINISH');
  scene.add(start, finish);
  gates = [
    { mesh: start, s: 20 },
    { mesh: finish, s: G.cfg.length },
  ];
}

function buildProgressDots() {
  dom.progress.innerHTML = '<i class="track-line"></i>';
  progressDots = [];
  for (const r of rivals) {
    const dot = document.createElement('span');
    dot.className = 'dot';
    dot.style.background = `#${new THREE.Color(r.color).getHexString()}`;
    dom.progress.appendChild(dot);
    progressDots.push({ dot, get: () => r.s });
  }
  const pdot = document.createElement('span');
  pdot.className = 'dot player';
  dom.progress.appendChild(pdot);
  progressDots.push({ dot: pdot, get: () => G.trackPos });
}

// ---------------------------------------------------------------- 主循环

requestAnimationFrame(loop);
resize();
showScreen('menu');
// 菜单背景：先生成一条静态赛道当布景
bootBackdrop();

function bootBackdrop() {
  G.cfg = levelConfig(1);
  track = new Track(G.cfg.length, G.cfg.curviness, G.cfg.hilliness);
  scene.add(track.ribbon);
  buildProps();
  track.updateProjection(0);
  track.updateRibbon();
  positionProps();
  camera.position.set(0, 5, PLAYER_Z + 11);
  camera.lookAt(0, 1.5, PLAYER_Z - 40);
}

function loop() {
  let dt = Math.min(clock.getDelta(), 0.033);
  // 命中顿帧：击倒瞬间短暂放慢，强化打击感
  if (G.hitStop > 0) {
    G.hitStop = Math.max(0, G.hitStop - dt);
    dt *= 0.28;
  }
  if (G.screen === 'race' && !G.paused && G.raceState !== 'idle') update(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}

function update(dt) {
  G.time += dt;
  G.attackCd = Math.max(0, G.attackCd - dt);
  G.hitCd = Math.max(0, G.hitCd - dt);
  G.shake = Math.max(0, G.shake - dt * 3);

  // 连击窗口：一段时间没有新命中就断连
  if (G.combo > 0) {
    G.comboT -= dt;
    if (G.comboT <= 0) G.combo = 0;
  }

  if (G.countdownT > 0) updateCountdown(dt);

  updatePlayer(dt);
  track.updateProjection(G.trackPos);
  track.updateRibbon();

  updateRivals(dt);
  updateCop(dt);
  updateTraffic(dt);
  positionProps();
  checkPropCollisions();
  updateParticles(dt);
  updateGates();
  updateCamera(dt);
  updateHud();
  updateLabels();

  const throttleOn = (input.has('KeyW') || input.has('ArrowUp')) && G.playerMode === 'ride';
  sound.engine(G.speed, throttleOn ? 1 : 0, G.raceState === 'countdown' || G.raceState === 'racing' || G.raceState === 'finished');
  sound.siren(!!cop && Math.abs(cop.s - G.trackPos) < 160, G.time);

  if (G.raceState === 'racing' && G.trackPos >= track.length) {
    G.raceState = 'finished';
    G.finishTime = G.time;
    G.finalRank = G.rank;
    G.resultsTimer = 2.4;
    showToast('冲过终点!');
    sound.blip(880, 0.4, 'square', 0.25);
  }
  if ((G.raceState === 'finished' || G.raceState === 'over') && G.resultsTimer > 0) {
    G.resultsTimer -= dt;
    if (G.resultsTimer <= 0) finishRace();
  }
}

function updateCountdown(dt) {
  G.countdownT -= dt;
  const n = Math.ceil(G.countdownT - 0.6);
  if (G.countdownT <= 0) {
    dom.countdown.hidden = true;
  } else if (n <= 0) {
    if (G.countdownShown !== 0) {
      G.countdownShown = 0;
      dom.countdown.textContent = 'GO!';
      dom.countdown.classList.add('go');
      sound.blip(880, 0.3, 'square', 0.3);
      G.raceState = 'racing';
      G.time = 0;
    }
  } else if (n !== G.countdownShown) {
    G.countdownShown = n;
    dom.countdown.textContent = String(n);
    dom.countdown.classList.remove('go');
    sound.blip(440, 0.15, 'square', 0.22);
  }
}

// ---------------------------------------------------------------- 玩家

function updatePlayer(dt) {
  if (G.playerMode !== 'ride') {
    updateCrash(dt);
    return;
  }

  const bike = BIKES[save.bike];
  const canDrive = G.raceState === 'racing' || G.raceState === 'finished';
  const throttle = canDrive && (input.has('KeyW') || input.has('ArrowUp'));
  const brake = canDrive && (input.has('KeyS') || input.has('ArrowDown'));

  // 氮气加速：按住 Shift 且有氮气时突破极速
  const wantNitro = G.raceState === 'racing' && (input.has('ShiftLeft') || input.has('ShiftRight')) && G.nitro > 0.5;
  if (wantNitro && !G.nitroActive) sound.nitro();
  G.nitroActive = wantNitro;
  const topSpeed = bike.maxSpeed * (G.nitroActive ? 1.4 : 1);

  if (G.raceState === 'finished') {
    G.speed = approach(G.speed, 10, 10 * dt);
  } else if (brake) {
    G.speed = approach(G.speed, 0, 30 * dt);
  } else if (throttle || G.nitroActive) {
    const boost = G.nitroActive ? 28 : 0;
    const a = (bike.accel + boost) * Math.max(0.25, 1 - (G.speed / topSpeed) * 0.6);
    G.speed = approach(G.speed, topSpeed, a * dt);
  } else {
    G.speed = approach(G.speed, 0, 5 * dt);
  }
  // 坡度影响
  G.speed = Math.max(0, G.speed - track.slopeAt(G.trackPos) * 14 * dt);

  // 氮气消耗与回充（击倒对手会额外充能，见 registerCombo）
  if (G.nitroActive) {
    G.nitro = Math.max(0, G.nitro - 30 * dt);
    if (G.nitro <= 0) G.nitroActive = false;
  } else {
    const fast = G.speed > bike.maxSpeed * 0.72 ? 3.4 : 0;
    G.nitro = Math.min(100, G.nitro + (2.4 + fast) * bike.nitro * dt);
  }

  const onGrass = Math.abs(player.x) > HW + 0.3;
  if (onGrass) {
    const grassCap = 20 + bike.offroad * 26;
    G.speed = approach(G.speed, Math.min(G.speed, grassCap), (24 - bike.offroad * 14) * dt);
    G.shake = Math.max(G.shake, 0.25 * (1 - bike.offroad * 0.7));
  }

  const steer = (canDrive ? 1 : 0) * ((input.has('KeyD') || input.has('ArrowRight') ? 1 : 0) - (input.has('KeyA') || input.has('ArrowLeft') ? 1 : 0));
  const maxLat = bike.handling * (0.45 + 0.55 * Math.min(G.speed / 35, 1));
  player.latV = approach(player.latV, steer * maxLat, 42 * dt);
  player.x += player.latV * dt;
  // 离心力：过弯必须主动打方向
  player.x -= track.curvatureAt(G.trackPos) * G.speed * G.speed * 0.85 * dt;
  player.x = THREE.MathUtils.clamp(player.x, -12.8, 12.8);

  G.trackPos += G.speed * dt;

  player.lean = approach(player.lean, steer * 0.4 + track.curvatureAt(G.trackPos) * G.speed * 1.4, 4.5 * dt);
  const bounce = Math.sin(G.time * 13) * 0.03 * Math.min(G.speed / 20, 1) * (onGrass ? 4 : 1);
  player.mesh.position.set(player.x, Math.max(0, bounce), PLAYER_Z);
  player.mesh.rotation.set(throttle && G.speed < 9 && G.raceState === 'racing' ? -0.16 : 0, -player.latV * 0.02, -player.lean);
  animateBike(player.mesh, dt, G.speed, G.time);

  G.stamina = Math.min(100, G.stamina + 1.5 * dt);
  checkCarCollisions();
}

function damagePlayer(amount, cause) {
  if (G.hitCd > 0 || G.playerMode !== 'ride' || G.raceState !== 'racing') return;
  G.stamina -= amount;
  G.hitCd = 0.45;
  G.shake = Math.max(G.shake, 0.8);
  flashVignette();
  sound.punch();
  showToast(cause);
  if (G.stamina <= 0) {
    G.stamina = 0;
    crashPlayer(cause);
  }
}

function addCombo(amount = 1) {
  G.combo += amount;
  G.comboT = 2.6;
  if (G.combo > G.comboBest) G.comboBest = G.combo;
}

// 连击倍率：连击越高，击倒奖金越丰厚
function comboMult() {
  return 1 + Math.min(G.combo, 20) * 0.1;
}

function playerAttack(kick) {
  if (G.screen !== 'race' || G.raceState !== 'racing' || G.playerMode !== 'ride') return;
  if (G.attackCd > 0) return;
  G.attackCd = kick ? 0.62 : 0.46;

  const wt = BIKES[save.bike].weight;
  const reach = kick ? 2.5 : [2.6, 3.1, 3.5, 3.3][G.weapon];
  const dmg = kick ? 15 : [22, 34, 45, 40][G.weapon];
  let hit = false;

  const targets = [...rivals];
  if (cop) targets.push(cop);
  for (const t of targets) {
    if (t.state !== 'ride') continue;
    const ds = t.s - G.trackPos;
    const dx = t.x - player.x;
    if (Math.abs(dx) < reach && ds > -2 && ds < 4.5) {
      hit = true;
      t.stamina -= dmg;
      // 车越重击退越狠
      t.x += Math.sign(dx || 1) * (kick ? 3.0 : 1.5) * wt;
      t.v = Math.max(6, t.v - (kick ? 3 : 1.5));
      burst(t.mesh.position, 0xfff0a0, 12);
      if (!kick && t.weapon > G.weapon && Math.random() < 0.35) {
        G.weapon = t.weapon;
        t.weapon = 0;
        setWeapon(player.mesh, G.weapon);
        setWeapon(t.mesh, 0);
        showToast(`抢到${WEAPON_NAMES[G.weapon]}!`);
      }
      if (t.stamina <= 0) knockDown(t, true);
    }
  }

  if (hit) {
    addCombo(1);
    G.hitStop = Math.max(G.hitStop, 0.05);
    G.shake = Math.max(G.shake, 0.5);
  }

  if (kick) triggerKick(player.mesh);
  else triggerSwing(player.mesh, player.latV >= 0 ? 1 : -1);
  if (hit) sound.punch();
  else sound.swish();
}

// ---------------------------------------------------------------- 摔车流程

function crashPlayer(cause) {
  if (G.playerMode !== 'ride') return;
  sound.crash();
  G.shake = 1.5;
  G.combo = 0;
  G.nitroActive = false;
  showToast(cause);

  const rider = player.mesh.userData.rider;
  scene.attach(rider);
  crash = {
    phase: 'fly',
    t: 0,
    riderVel: new THREE.Vector3(rb(-2, 2), 4.5 + G.speed * 0.06, -(G.speed * 0.32 + 4)),
    riderSpin: rb(4, 8),
  };
  player.bikeS = G.trackPos;
  player.bikeX = player.x;
  player.bikeV = G.speed * 0.7;
  player.tip = Math.random() < 0.5 ? -1.4 : 1.4;
  G.playerMode = 'fly';
  G.speed = 0;
  if (G.weapon > 0) {
    G.weapon = 0;
    setWeapon(player.mesh, 0);
  }
}

function updateCrash(dt) {
  const rider = player.mesh.userData.rider;
  crash.t += dt;

  // 摩托滑行、翻倒
  player.bikeS += player.bikeV * dt;
  player.bikeV = approach(player.bikeV, 0, 26 * dt);
  const yaw = track.project(player.bikeS, player.bikeX, tmpVec);
  player.mesh.position.copy(tmpVec);
  const tipTarget = crash.phase === 'mount' ? 0 : player.tip;
  player.mesh.rotation.set(0, -yaw, approach(player.mesh.rotation.z, tipTarget, crash.phase === 'mount' ? 6 * dt : 4 * dt));

  if (crash.phase === 'fly') {
    crash.riderVel.y -= 13 * dt;
    rider.position.addScaledVector(crash.riderVel, dt);
    rider.rotation.x += crash.riderSpin * dt;
    if (rider.position.y <= 0.35 && crash.riderVel.y < 0) {
      rider.position.y = 0.35;
      crash.phase = 'down';
      crash.t = 0;
      rider.rotation.set(-Math.PI / 2 + 0.2, rider.rotation.y, 0.3);
      burst(rider.position, 0xb0987a, 14);
      sound.thud();
    }
  } else if (crash.phase === 'down') {
    if (crash.t > 0.85) {
      if (G.bikeHP <= 0) {
        gameOver('wrecked');
        return;
      }
      crash.phase = 'run';
      crash.t = 0;
      rider.rotation.set(0, 0, 0);
      rider.position.y = 0;
    }
  } else if (crash.phase === 'run') {
    // 跑向摩托 —— 童年名场面
    tmpVec2.copy(player.mesh.position);
    tmpVec2.y = 0;
    const riderFlat = rider.position.clone().setY(0);
    const dir = tmpVec2.sub(riderFlat);
    const dist = dir.length();
    if (dist < 0.9) {
      crash.phase = 'mount';
      crash.t = 0;
      crash.fromPos = rider.position.clone();
    } else {
      dir.normalize();
      rider.position.addScaledVector(dir, 6.5 * dt);
      rider.position.y = Math.abs(Math.sin(crash.t * 11)) * 0.14;
      rider.rotation.y = Math.atan2(dir.x, dir.z);
      const swing = Math.sin(crash.t * 11) * 0.8;
      player.mesh.userData.armL.rotation.x = swing;
      player.mesh.userData.armR.rotation.x = -swing;
    }
  } else if (crash.phase === 'mount') {
    const k = Math.min(1, crash.t / 0.45);
    player.mesh.rotation.z = approach(player.mesh.rotation.z, 0, 6 * dt);
    rider.position.lerpVectors(crash.fromPos, player.mesh.position, k);
    if (k >= 1) {
      restoreRider();
      G.trackPos = player.bikeS;
      // 重新上车时回到路面内，避免原地再次撞上路边障碍
      player.x = THREE.MathUtils.clamp(player.bikeX, -(HW - 1.2), HW - 1.2);
      player.latV = 0;
      G.playerMode = 'ride';
      G.stamina = Math.max(G.stamina, 45);
      G.hitCd = 1.2;
      crash = null;
    }
  }

  // 摔倒时被警察追上 = 被捕
  if (cop && cop.state === 'ride' && Math.abs(cop.s - G.trackPos) < 15 && G.raceState === 'racing' && crash && crash.phase !== 'fly') {
    gameOver('busted');
  }
}

function restoreRider() {
  const rider = player.mesh.userData.rider;
  const home = player.mesh.userData.riderHome;
  if (rider.parent !== player.mesh) player.mesh.add(rider);
  rider.position.copy(home.pos);
  rider.rotation.copy(home.rot);
  player.mesh.userData.armL.rotation.set(0, 0, 0);
  player.mesh.userData.armR.rotation.set(0, 0, 0);
  player.mesh.rotation.set(0, 0, 0);
}

function gameOver(kind) {
  if (G.raceState !== 'racing') return;
  G.raceState = 'over';
  G.overReason = kind;
  G.resultsTimer = 1.8;
  if (kind === 'busted') {
    showToast('你被逮捕了!');
  } else {
    showToast('摩托报废了!');
    burst(player.mesh.position, 0xff8040, 26);
  }
}

// ---------------------------------------------------------------- 对手

function updateRivals(dt) {
  const racing = G.raceState === 'racing' || G.raceState === 'finished';

  for (const r of rivals) {
    if (!racing) break;
    const ds = r.s - G.trackPos;

    if (r.state === 'down') {
      r.downT -= dt;
      r.v = Math.max(0, r.v - 20 * dt);
      r.s += r.v * dt;
      if (r.downT <= 0) {
        r.state = 'ride';
        r.stamina = 70;
        r.attackT = 2;
      }
      continue;
    }

    let top = r.topSpeed;
    if (ds < -350) top *= 1.2;
    else if (ds > 450) top *= 0.86;
    const curv = Math.abs(track.curvatureAt(r.s));
    if (curv > 1e-4) top = Math.min(top, Math.sqrt(7.5 / curv));
    r.v = approach(r.v, top, (r.v < top ? r.accel : 16) * dt);
    r.s += r.v * dt;
    if (!r.finishTime && r.s >= track.length) r.finishTime = G.time;

    r.laneT -= dt;
    if (r.laneT <= 0) {
      r.laneT = rb(2.5, 6);
      r.targetX = rb(-6, 6.5);
    }
    let tx = r.targetX;
    for (const c of cars) {
      const dsc = c.s - r.s;
      if (dsc > 0 && dsc < 34 && Math.abs(c.x - r.x) < 2.6) tx = c.x > 0 ? c.x - 4.2 : c.x + 4.2;
    }
    if (Math.abs(ds) < 6 && Math.abs(player.x - r.x) < 4.5 && r.aggr > 0.55) {
      tx = player.x + (r.x > player.x ? 1.2 : -1.2);
    }
    r.x = approach(r.x, THREE.MathUtils.clamp(tx, -7, 7), (2.5 + r.aggr * 2.5) * dt);

    // 攻击玩家
    r.attackT -= dt;
    if (G.raceState === 'racing' && G.playerMode === 'ride' && r.attackT <= 0
      && Math.abs(ds) < 4.5 && Math.abs(r.x - player.x) < 2.7) {
      r.attackT = rb(1.3, 2.6);
      triggerSwing(r.mesh, Math.sign(player.x - r.x) || 1);
      const verbs = ['揍了你', '用铁棍打了你', '用链条抽了你', '抡球棒砸了你'];
      damagePlayer(7 + r.weapon * 6 + G.level, `${r.name} ${verbs[r.weapon]}`);
    }

    // 车身碰撞玩家
    if (G.playerMode === 'ride' && Math.abs(ds) < 2.2 && Math.abs(r.x - player.x) < 1.3) {
      r.x += Math.sign(r.x - player.x || 1) * 1.4;
      r.v *= 0.96;
      damagePlayer(5, `和 ${r.name} 撞在一起`);
    }

    // 对手撞上汽车
    for (const c of cars) {
      if (Math.abs(c.s - r.s) < c.hl + 0.9 && Math.abs(c.x - r.x) < c.hw + 0.5) {
        knockDown(r, false);
        if (Math.abs(ds) < 140) showToast(`${r.name} 撞车了!`);
        break;
      }
    }
  }

  // 互相挤开
  for (let i = 0; i < rivals.length; i += 1) {
    for (let j = i + 1; j < rivals.length; j += 1) {
      const a = rivals[i];
      const b = rivals[j];
      if (Math.abs(a.s - b.s) < 2.4 && Math.abs(a.x - b.x) < 1.1) {
        const push = Math.sign(a.x - b.x || 1) * 1.6 * dt;
        a.x += push;
        b.x -= push;
      }
    }
  }

  // 渲染
  for (const r of rivals) {
    const ds = r.s - G.trackPos;
    if (ds < -35 || ds > 320) {
      r.mesh.visible = false;
      continue;
    }
    r.mesh.visible = true;
    const yaw = track.project(r.s, r.x, tmpVec);
    r.mesh.position.copy(tmpVec);
    if (r.state === 'down') {
      r.mesh.rotation.set(0, -yaw, r.tipDir * 1.45);
      r.mesh.position.y += 0.2;
    } else {
      const lean = THREE.MathUtils.clamp(-track.curvatureAt(r.s) * r.v * r.v * 0.05, -0.5, 0.5);
      r.mesh.rotation.set(0, -yaw, lean);
      r.mesh.position.y += Math.sin(G.time * 12 + r.seed) * 0.03;
      animateBike(r.mesh, dt, r.v, G.time);
    }
  }

  // 名次
  let ahead = 0;
  for (const r of rivals) {
    if (r.finishTime !== null && G.finishTime !== null) {
      if (r.finishTime < G.finishTime) ahead += 1;
    } else if (r.s > G.trackPos) {
      ahead += 1;
    }
  }
  G.rank = ahead + 1;
}

function knockDown(r, byPlayer) {
  if (r.state === 'down') return;
  r.state = 'down';
  r.downT = rb(3.5, 6.5);
  r.tipDir = Math.random() < 0.5 ? -1 : 1;
  burst(r.mesh.position, 0xffcf40, 22);
  sound.thud();
  if (byPlayer) {
    G.kos += 1;
    addCombo(1);
    // 击倒回充氮气：连击越高充得越多
    G.nitro = Math.min(100, G.nitro + 22 + G.combo * 1.5);
    G.hitStop = Math.max(G.hitStop, 0.1);
    G.shake = Math.max(G.shake, 1.0);
    sound.crash();
    showToast(G.combo >= 3 ? `击倒 ${r.name}!  ${G.combo} 连击 🔥` : `击倒 ${r.name}!`);
  }
}

// ---------------------------------------------------------------- 警察

function updateCop(dt) {
  if (G.raceState !== 'racing' && G.raceState !== 'finished') return;

  if (!copSpawned && G.cfg.cops > 0 && G.trackPos > track.length * 0.22) {
    copSpawned = true;
    const mesh = createBike({ color: 0xf2f4f7, isCop: true });
    scene.add(mesh);
    const label = document.createElement('div');
    label.className = 'tag cop';
    label.textContent = '警察';
    dom.labels.appendChild(label);
    cop = {
      name: '警察',
      mesh,
      label,
      s: G.trackPos - 180,
      x: 0,
      v: G.speed + 12,
      topSpeed: BIKES[save.bike].maxSpeed * 1.05,
      accel: 16,
      stamina: 130,
      weapon: 1,
      state: 'ride',
      downT: 0,
      tipDir: 1,
      attackT: 2,
      seed: Math.random() * 10,
    };
    setWeapon(mesh, 1);
    showToast('警察来了! 别被追上!');
  }
  if (!cop) return;

  const ds = cop.s - G.trackPos;
  if (ds < -700) {
    scene.remove(cop.mesh);
    cop.label.remove();
    cop = null;
    showToast('甩掉警察了!');
    return;
  }

  if (cop.state === 'down') {
    cop.downT -= dt;
    cop.v = Math.max(0, cop.v - 20 * dt);
    cop.s += cop.v * dt;
    if (cop.downT <= 0) {
      cop.state = 'ride';
      cop.stamina = 130;
    }
  } else {
    let top = cop.topSpeed;
    const curv = Math.abs(track.curvatureAt(cop.s));
    if (curv > 1e-4) top = Math.min(top, Math.sqrt(8.5 / curv));
    // 玩家倒地时警察会减速停到旁边实施逮捕，而不是呼啸而过
    if (G.playerMode !== 'ride' && G.raceState === 'racing') {
      top = THREE.MathUtils.clamp((G.trackPos - 4 - cop.s) * 0.8, 0, top);
    }
    cop.v = approach(cop.v, top, (cop.v > top ? 40 : cop.accel) * dt);
    cop.s += cop.v * dt;
    cop.x = approach(cop.x, THREE.MathUtils.clamp(player.x, -7, 7), 3.5 * dt);

    cop.attackT -= dt;
    if (G.playerMode === 'ride' && cop.attackT <= 0 && Math.abs(ds) < 4.5 && Math.abs(cop.x - player.x) < 2.7) {
      cop.attackT = rb(1.2, 2.2);
      triggerSwing(cop.mesh, Math.sign(player.x - cop.x) || 1);
      damagePlayer(14 + G.level, '警察用警棍打了你');
    }
  }

  if (ds < -35 || ds > 320) {
    cop.mesh.visible = false;
  } else {
    cop.mesh.visible = true;
    const yaw = track.project(cop.s, cop.x, tmpVec);
    cop.mesh.position.copy(tmpVec);
    if (cop.state === 'down') {
      cop.mesh.rotation.set(0, -yaw, cop.tipDir * 1.45);
    } else {
      cop.mesh.rotation.set(0, -yaw, 0);
      animateBike(cop.mesh, dt, cop.v, G.time);
    }
  }
}

// ---------------------------------------------------------------- 交通

function updateTraffic(dt) {
  if (G.raceState !== 'racing' && G.raceState !== 'finished') return;

  G.trafficT -= dt;
  if (G.trafficT <= 0 && cars.length < 10) {
    G.trafficT = G.cfg.trafficEvery * rb(0.7, 1.4);
    const oncoming = Math.random() < 0.45;
    const type = choice(['sedan', 'sedan', 'sedan', 'truck', 'truck', 'bus']);
    const mesh = createCar(type);
    scene.add(mesh);
    const car = {
      mesh,
      dir: oncoming ? -1 : 1,
      x: (oncoming ? -1 : 1) * choice([2.2, 5.6]) + rb(-0.4, 0.4),
      v: oncoming ? rb(17, 26) : rb(15, 23),
      s: G.trackPos + (oncoming ? rb(310, 380) : rb(240, 330)),
      hw: mesh.userData.hw,
      hl: mesh.userData.hl,
      honked: false,
    };
    cars.push(car);
  }

  for (let i = cars.length - 1; i >= 0; i -= 1) {
    const c = cars[i];
    c.s += c.dir * c.v * dt;
    const ds = c.s - G.trackPos;
    if (ds < -60 || ds > 450) {
      scene.remove(c.mesh);
      cars.splice(i, 1);
      continue;
    }
    if (!c.honked && c.dir < 0 && ds < 65 && ds > 0 && Math.abs(c.x - player.x) < 2.6 && G.playerMode === 'ride') {
      c.honked = true;
      sound.horn();
    }
    if (ds < -35 || ds > 320) {
      c.mesh.visible = false;
      continue;
    }
    c.mesh.visible = true;
    const yaw = track.project(c.s, c.x, tmpVec);
    c.mesh.position.copy(tmpVec);
    c.mesh.rotation.set(0, -yaw + (c.dir < 0 ? Math.PI : 0), 0);
  }
}

function checkCarCollisions() {
  if (G.raceState !== 'racing') return;
  for (const c of cars) {
    const ds = c.s - G.trackPos;
    const dx = c.x - player.x;
    if (Math.abs(ds) > c.hl + 1.2 || Math.abs(dx) > c.hw + 0.8) continue;

    if (Math.abs(dx) < c.hw + 0.35) {
      if (c.dir < 0) {
        G.bikeHP -= 32;
        crashPlayer('迎面撞上汽车!');
      } else if (G.speed > c.v + 10) {
        G.bikeHP -= 22;
        crashPlayer('追尾汽车!');
      } else {
        G.speed = Math.min(G.speed, c.v);
        damagePlayer(6, '顶上前车');
      }
    } else {
      // 剐蹭
      player.x = c.x - Math.sign(dx || 1) * (c.hw + 1.0);
      G.speed = Math.max(10, G.speed * 0.9);
      damagePlayer(9, '剐蹭汽车');
      burst(player.mesh.position, 0xffe080, 8);
    }
    return;
  }
}

// ---------------------------------------------------------------- 路边物件

function positionProps() {
  for (const p of props) {
    if (p.span > 0) {
      while (p.s < G.trackPos - 30) p.s += p.span;
    }
    const ds = p.s - G.trackPos;
    if (ds < -30 || ds > 320) {
      p.mesh.visible = false;
      continue;
    }
    p.mesh.visible = true;
    const yaw = track.project(p.s, p.x, tmpVec);
    p.mesh.position.copy(tmpVec);
    p.mesh.rotation.y = -yaw;
  }
}

function checkPropCollisions() {
  if (G.playerMode !== 'ride' || G.raceState !== 'racing') return;
  if (Math.abs(player.x) < HW - 1) return;
  for (const p of props) {
    if (Math.abs(p.x) > 13.8) continue;
    if (Math.abs(p.s - G.trackPos) > 2) continue;
    if (Math.abs(p.x - player.x) > p.radius + 0.7) continue;
    if (p.solid) {
      G.bikeHP -= 16;
      crashPlayer(`撞上${p.label}!`);
    } else {
      G.speed *= 0.9;
      burst(player.mesh.position, 0x4d9950, 6);
    }
    return;
  }
}

function updateGates() {
  for (const g of gates) {
    const ds = g.s - G.trackPos;
    if (ds < -30 || ds > 320) {
      g.mesh.visible = false;
      continue;
    }
    g.mesh.visible = true;
    const yaw = track.project(g.s, 0, tmpVec);
    g.mesh.position.copy(tmpVec);
    g.mesh.rotation.y = -yaw;
  }
}

// ---------------------------------------------------------------- 粒子

function burst(position, color, count) {
  for (let i = 0; i < count; i += 1) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.13, 0.13, 0.13),
      new THREE.MeshBasicMaterial({ color }),
    );
    mesh.position.copy(position);
    mesh.position.y += rb(0.5, 1.6);
    scene.add(mesh);
    particles.push({
      mesh,
      life: rb(0.3, 0.7),
      velocity: new THREE.Vector3(rb(-5, 5), rb(2, 7), rb(-5, 5)),
    });
  }
}

function updateParticles(dt) {
  for (let i = particles.length - 1; i >= 0; i -= 1) {
    const p = particles[i];
    p.life -= dt;
    p.velocity.y -= 10 * dt;
    p.mesh.position.addScaledVector(p.velocity, dt);
    p.mesh.scale.setScalar(Math.max(0.05, p.life * 1.6));
    if (p.life <= 0) {
      scene.remove(p.mesh);
      particles.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------- 摄像机 / HUD

function updateCamera(dt) {
  const isCrash = G.playerMode !== 'ride';
  const shakeX = G.shake > 0 ? rb(-0.2, 0.2) * G.shake : 0;
  const shakeY = G.shake > 0 ? rb(-0.14, 0.14) * G.shake : 0;

  const behind = track.sampleAtD(-10.5, camSample);
  tmpVec2.set(
    player.x * 0.55 + behind.offset * 0.7 + shakeX,
    4.9 + G.speed * 0.022 + shakeY,
    PLAYER_Z + 10.5,
  );
  camera.position.lerp(tmpVec2, 1 - Math.pow(0.0015, dt));

  if (isCrash) {
    const rider = player.mesh.userData.rider;
    camera.lookAt(rider.position.x, rider.position.y + 1, rider.position.z);
  } else {
    const ahead = track.sampleAtD(38, camSample);
    camera.lookAt(
      player.x * 0.5 + ahead.offset * 0.4,
      1.1 + ahead.height * 0.4,
      PLAYER_Z - 28,
    );
  }

  const targetFov = isCrash ? 62 : THREE.MathUtils.clamp(62 + G.speed * 0.22 + (G.nitroActive ? 9 : 0), 62, 92);
  G.fov = approach(G.fov, targetFov, (G.nitroActive ? 55 : 30) * dt);
  camera.fov = G.fov;
  camera.updateProjectionMatrix();

  // 远山视差
  skyline.position.x = approach(skyline.position.x, -track.curvatureAt(G.trackPos) * 9000, 18 * dt);
  skyline.position.y = -track.slopeAt(G.trackPos) * 60;
}

const camSample = { offset: 0, yaw: 0, height: 0 };

function updateHud() {
  dom.speed.textContent = String(Math.round(G.speed * 3.6));
  dom.rank.textContent = String(G.rank);
  dom.kos.textContent = String(G.kos);
  const t = Math.max(0, G.time);
  const m = Math.floor(t / 60);
  const s = (t % 60).toFixed(1).padStart(4, '0');
  dom.time.textContent = `${m}:${s}`;
  dom.stamina.style.width = `${Math.max(0, G.stamina)}%`;
  dom.bikehp.style.width = `${Math.max(0, G.bikeHP)}%`;
  dom.nitro.style.width = `${Math.max(0, G.nitro)}%`;
  dom.nitro.classList.toggle('active', G.nitroActive);
  dom.nitrotag.classList.toggle('on', G.nitroActive);
  dom.weapon.textContent = WEAPON_NAMES[G.weapon];

  // 连击显示
  if (G.combo >= 2) {
    dom.combo.hidden = false;
    dom.comboN.textContent = String(G.combo);
    dom.comboTag.textContent = G.combo >= 8 ? 'UNREAL!' : G.combo >= 5 ? '狂暴!' : '';
    dom.combo.classList.toggle('hot', G.combo >= 5);
    if (G._lastCombo !== G.combo) {
      G._lastCombo = G.combo;
      dom.combo.classList.remove('pop');
      void dom.combo.offsetWidth;
      dom.combo.classList.add('pop');
    }
  } else {
    dom.combo.hidden = true;
    G._lastCombo = 0;
  }

  // 加速线：速度越高越明显，氮气时最强
  const spd = G.speed / BIKES[save.bike].maxSpeed;
  const sl = THREE.MathUtils.clamp((spd - 0.55) / 0.6, 0, 1) * (G.nitroActive ? 1 : 0.55);
  dom.speedlines.style.opacity = sl.toFixed(2);

  for (const { dot, get } of progressDots) {
    const pct = THREE.MathUtils.clamp(get() / track.length, 0, 1);
    dot.style.top = `${(1 - pct) * 100}%`;
  }
}

function updateLabels() {
  const width = app.clientWidth;
  const height = app.clientHeight;
  const targets = [...rivals];
  if (cop) targets.push(cop);
  for (const t of targets) {
    const ds = t.s - G.trackPos;
    if (ds < -5 || ds > 130 || !t.mesh.visible) {
      t.label.style.display = 'none';
      continue;
    }
    tmpVec.copy(t.mesh.position);
    tmpVec.y += 2.9;
    tmpVec.project(camera);
    if (tmpVec.z > 1) {
      t.label.style.display = 'none';
      continue;
    }
    t.label.style.display = 'block';
    t.label.style.left = `${(tmpVec.x * 0.5 + 0.5) * width}px`;
    t.label.style.top = `${(-tmpVec.y * 0.5 + 0.5) * height}px`;
    t.label.style.opacity = String(THREE.MathUtils.clamp(1.3 - ds / 100, 0.15, 1));
  }
}

function clearLabels() {
  for (const el of dom.labels.querySelectorAll('.tag')) el.style.display = 'none';
}

// ---------------------------------------------------------------- 结算

function finishRace() {
  const standings = computeStandings();
  let title = '';
  let extra = '';

  if (G.raceState === 'finished') {
    const rank = G.finalRank;
    const prize = prizeFor(G.level, rank <= 3 ? rank : 0);
    const koBonus = Math.round(G.kos * 50 * (1 + G.comboBest * 0.08));
    save.money += prize + koBonus;
    const stars = rank === 1 ? 3 : rank <= 3 ? 2 : 1;
    title = rank === 1 ? '🏆 夺冠!' : rank <= 3 ? `第 ${rank} 名` : `第 ${rank} 名 完赛`;
    extra = `<div class="stars">${'★'.repeat(stars)}<span class="dim">${'★'.repeat(3 - stars)}</span></div>`;
    extra += `<p class="prize-line">奖金 <b>$${prize}</b>${koBonus ? ` + 击倒 <b>$${koBonus}</b>` : ''}</p>`;
    const key = String(G.level);
    const prev = save.best[key];
    if (G.finishTime != null && (prev == null || G.finishTime < prev)) {
      save.best[key] = G.finishTime;
      extra += `<p class="prize-line unlock">⏱ 新纪录 ${formatTime(G.finishTime)}!</p>`;
    } else if (prev != null) {
      extra += `<p class="prize-line">本关最佳 ${formatTime(prev)}</p>`;
    }
    if (rank <= 3 && G.level === save.unlocked && save.unlocked < MAX_LEVEL) {
      save.unlocked += 1;
      extra += `<p class="prize-line unlock">🔓 解锁关卡 ${save.unlocked}!</p>`;
    }
  } else if (G.overReason === 'busted') {
    const fine = Math.min(save.money, 200);
    save.money -= fine;
    title = '🚨 你被逮捕了';
    extra = `<p class="prize-line bad">罚款 $${fine}，比赛作废。</p>`;
  } else {
    const repair = Math.min(save.money, 150);
    save.money -= repair;
    title = '💥 摩托报废';
    extra = `<p class="prize-line bad">拖车 + 维修费 $${repair}，比赛作废。</p>`;
  }
  persist(save);

  const rows = standings.map((entry, i) => `
    <div class="result-row${entry.player ? ' me' : ''}">
      <span class="pos">${i + 1}</span>
      <span class="name">${entry.name}</span>
      <span class="rtime">${entry.ft !== null ? formatTime(entry.ft) : '未完赛'}</span>
    </div>
  `).join('');

  dom.resultsTitle.textContent = title;
  dom.resultsBody.innerHTML = `${extra}<div class="result-table">${rows}</div>
    <p class="prize-line">当前资金 <b>$${save.money}</b> · 击倒 ${G.kos} 人 · 最高 ${G.comboBest} 连击</p>`;
  showScreen('results');
}

function computeStandings() {
  const list = rivals.map((r) => ({
    name: r.name,
    ft: r.finishTime,
    s: r.s,
    player: false,
  }));
  list.push({ name: '你', ft: G.finishTime, s: G.trackPos, player: true });
  list.sort((a, b) => {
    if (a.ft !== null && b.ft !== null) return a.ft - b.ft;
    if (a.ft !== null) return -1;
    if (b.ft !== null) return 1;
    return b.s - a.s;
  });
  return list;
}

function formatTime(t) {
  const m = Math.floor(t / 60);
  return `${m}:${(t % 60).toFixed(1).padStart(4, '0')}`;
}

// ---------------------------------------------------------------- 杂项

function flashVignette() {
  dom.vignette.classList.remove('hit');
  void dom.vignette.offsetWidth;
  dom.vignette.classList.add('hit');
}

let toastTimer = 0;
function showToast(message) {
  dom.toast.textContent = message;
  dom.toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.toast.classList.remove('visible'), 1100);
}

function resize() {
  const width = app.clientWidth;
  const height = app.clientHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function approach(value, target, amount) {
  if (value < target) return Math.min(target, value + amount);
  return Math.max(target, value - amount);
}

function rb(min, max) {
  return min + Math.random() * (max - min);
}

function choice(items) {
  return items[Math.floor(Math.random() * items.length)];
}

// 调试钩子
window.__rr = { G, player, get track() { return track; }, get rivals() { return rivals; }, get cop() { return cop; }, startRace, save };
