import * as THREE from 'three';
import './style.css';

const ROAD_WIDTH = 18;
const WORLD_DEPTH = 170;
const FINISH_DISTANCE = 5000;
const PLAYER_Z = 12;
const LANES = [-6, -2, 2, 6];
const PLAYER_MAX_HEALTH = 100;
const BOOST_MAX = 100;

const app = document.querySelector('#app');
app.innerHTML = `
  <div class="game-root">
    <canvas class="game-canvas" aria-label="暴力摩托 3D 游戏画面"></canvas>
    <div class="hud">
      <div class="hud-top">
        <div class="stat"><span class="stat-label">速度</span><span class="stat-value" data-speed>0</span></div>
        <div class="stat"><span class="stat-label">名次</span><span class="stat-value" data-rank>1 / 8</span></div>
        <div class="stat"><span class="stat-label">距离</span><span class="stat-value" data-distance>0 m</span></div>
        <div class="stat"><span class="stat-label">击倒</span><span class="stat-value" data-kos>0</span></div>
        <div class="stat"><span class="stat-label">状态</span><span class="stat-value" data-state>待命</span></div>
      </div>
      <div class="meters">
        <div class="meter" title="生命"><div class="meter-fill" data-health></div></div>
        <div class="meter" title="氮气"><div class="meter-fill boost" data-boost></div></div>
      </div>
    </div>
    <div class="toast" data-toast></div>
    <section class="center-panel" data-panel>
      <h1 class="title" data-panel-title>暴力摩托 3D</h1>
      <p class="subtitle" data-panel-text>冲过城市外环，贴身靠近对手后挥击，把他们甩到身后。路障会损血，氮气能帮你抢回速度。</p>
      <div class="controls">
        <div><span class="key">W</span><span class="key">↑</span> 加速</div>
        <div><span class="key">S</span><span class="key">↓</span> 刹车</div>
        <div><span class="key">A</span><span class="key">D</span> 转向</div>
        <div><span class="key">Space</span> 近身攻击</div>
        <div><span class="key">Shift</span> 氮气</div>
        <div><span class="key">P</span> 暂停</div>
      </div>
      <div class="actions">
        <button class="primary-button" data-start>开始比赛</button>
        <button class="secondary-button" data-demo>练习模式</button>
      </div>
    </section>
  </div>
`;

const canvas = app.querySelector('.game-canvas');
const panel = app.querySelector('[data-panel]');
const panelTitle = app.querySelector('[data-panel-title]');
const panelText = app.querySelector('[data-panel-text]');
const startButton = app.querySelector('[data-start]');
const demoButton = app.querySelector('[data-demo]');
const toast = app.querySelector('[data-toast]');
const hud = {
  speed: app.querySelector('[data-speed]'),
  rank: app.querySelector('[data-rank]'),
  distance: app.querySelector('[data-distance]'),
  kos: app.querySelector('[data-kos]'),
  state: app.querySelector('[data-state]'),
  health: app.querySelector('[data-health]'),
  boost: app.querySelector('[data-boost]'),
};

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87a7c7);
scene.fog = new THREE.Fog(0x87a7c7, 45, 175);

const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 300);
camera.position.set(0, 8, 24);

const clock = new THREE.Clock();
const input = new Set();
const tmpVec = new THREE.Vector3();

const materials = {
  asphalt: new THREE.MeshStandardMaterial({ color: 0x242b31, roughness: 0.9 }),
  shoulder: new THREE.MeshStandardMaterial({ color: 0x586044, roughness: 0.85 }),
  lane: new THREE.MeshStandardMaterial({ color: 0xf4e9b5, roughness: 0.55 }),
  barrier: new THREE.MeshStandardMaterial({ color: 0xb8443c, roughness: 0.65 }),
  tire: new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.8 }),
  metal: new THREE.MeshStandardMaterial({ color: 0x9ba9b8, metalness: 0.45, roughness: 0.35 }),
  player: new THREE.MeshStandardMaterial({ color: 0xffd84f, roughness: 0.45 }),
  enemy: new THREE.MeshStandardMaterial({ color: 0xe84f59, roughness: 0.45 }),
  rider: new THREE.MeshStandardMaterial({ color: 0x1d2430, roughness: 0.5 }),
  skin: new THREE.MeshStandardMaterial({ color: 0xc8875f, roughness: 0.6 }),
  obstacle: new THREE.MeshStandardMaterial({ color: 0xf06c42, roughness: 0.65 }),
  glass: new THREE.MeshStandardMaterial({
    color: 0x9dd6ff,
    transparent: true,
    opacity: 0.5,
    roughness: 0.2,
  }),
};

const game = {
  status: 'menu',
  practice: false,
  time: 0,
  speed: 0,
  targetSpeed: 44,
  maxSpeed: 60,
  distance: 0,
  health: PLAYER_MAX_HEALTH,
  boost: BOOST_MAX,
  kos: 0,
  attackCooldown: 0,
  hitFlash: 0,
  shake: 0,
  spawnTimer: 0,
  obstacleTimer: 0,
  roadOffset: 0,
  rank: 1,
};

const world = {
  roadPieces: [],
  lanePieces: [],
  props: [],
  enemies: [],
  obstacles: [],
  particles: [],
};

const player = {
  x: 0,
  lateralVelocity: 0,
  lean: 0,
  mesh: createBike(0xffd84f, true),
};
scene.add(player.mesh);

initScene();
resize();
requestAnimationFrame(loop);

window.addEventListener('resize', resize);
window.addEventListener('keydown', (event) => {
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
    event.preventDefault();
  }
  input.add(event.code);
  if (event.code === 'KeyP') togglePause();
  if (event.code === 'Enter' && game.status !== 'playing') startGame(false);
});
window.addEventListener('keyup', (event) => input.delete(event.code));
startButton.addEventListener('click', () => {
  if (game.status === 'paused') {
    game.status = 'playing';
    panel.hidden = true;
    startButton.textContent = '开始比赛';
    return;
  }
  startGame(false);
});
demoButton.addEventListener('click', () => startGame(true));

function initScene() {
  const hemi = new THREE.HemisphereLight(0xd7ebff, 0x3d3328, 1.7);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(0xffffff, 2.4);
  sun.position.set(-18, 32, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -45;
  sun.shadow.camera.right = 45;
  sun.shadow.camera.top = 45;
  sun.shadow.camera.bottom = -45;
  scene.add(sun);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(260, 260),
    new THREE.MeshStandardMaterial({ color: 0x66764d, roughness: 0.95 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.06;
  ground.receiveShadow = true;
  scene.add(ground);

  for (let i = 0; i < 8; i += 1) {
    const road = new THREE.Mesh(new THREE.PlaneGeometry(ROAD_WIDTH, 32), materials.asphalt);
    road.rotation.x = -Math.PI / 2;
    road.position.z = 20 - i * 32;
    road.receiveShadow = true;
    scene.add(road);
    world.roadPieces.push(road);

    const shoulderL = new THREE.Mesh(new THREE.BoxGeometry(1, 0.18, 32), materials.shoulder);
    shoulderL.position.set(-ROAD_WIDTH / 2 - 0.5, 0.02, road.position.z);
    shoulderL.receiveShadow = true;
    scene.add(shoulderL);
    world.roadPieces.push(shoulderL);

    const shoulderR = shoulderL.clone();
    shoulderR.position.x = ROAD_WIDTH / 2 + 0.5;
    scene.add(shoulderR);
    world.roadPieces.push(shoulderR);
  }

  for (let i = 0; i < 40; i += 1) {
    const lane = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 4.4), materials.lane);
    lane.position.set(0, 0.04, 22 - i * 7);
    lane.receiveShadow = true;
    scene.add(lane);
    world.lanePieces.push(lane);
  }

  createRoadside();
}

function createRoadside() {
  for (let i = 0; i < 48; i += 1) {
    const z = 26 - i * 8;
    const side = i % 2 === 0 ? -1 : 1;
    const group = new THREE.Group();
    group.position.set(side * randomBetween(17, 34), 0, z);

    if (i % 5 === 0) {
      const building = new THREE.Mesh(
        new THREE.BoxGeometry(randomBetween(4, 8), randomBetween(6, 18), randomBetween(4, 8)),
        new THREE.MeshStandardMaterial({ color: new THREE.Color().setHSL(randomBetween(0.02, 0.12), 0.35, randomBetween(0.35, 0.6)) }),
      );
      building.position.y = building.geometry.parameters.height / 2;
      building.castShadow = true;
      building.receiveShadow = true;
      group.add(building);
    } else {
      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.26, 2.6, 7),
        new THREE.MeshStandardMaterial({ color: 0x5a3b22, roughness: 0.9 }),
      );
      trunk.position.y = 1.3;
      trunk.castShadow = true;
      const crown = new THREE.Mesh(
        new THREE.ConeGeometry(randomBetween(1.1, 1.9), randomBetween(2.6, 4.2), 8),
        new THREE.MeshStandardMaterial({ color: 0x2f7d46, roughness: 0.85 }),
      );
      crown.position.y = 3.5;
      crown.castShadow = true;
      group.add(trunk, crown);
    }

    scene.add(group);
    world.props.push(group);
  }
}

function createBike(color, isPlayer = false) {
  const group = new THREE.Group();
  group.userData.baseColor = color;

  const bodyMat = new THREE.MeshStandardMaterial({ color, roughness: 0.45 });
  const accentMat = isPlayer ? materials.player : materials.enemy;

  const rearWheel = wheelMesh();
  rearWheel.position.set(0, 0.48, 0.82);
  const frontWheel = wheelMesh();
  frontWheel.position.set(0, 0.48, -1);
  group.add(rearWheel, frontWheel);

  const frame = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.42, 1.9), bodyMat);
  frame.position.y = 0.92;
  frame.castShadow = true;
  group.add(frame);

  const tank = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.36, 0.8), accentMat);
  tank.position.set(0, 1.22, -0.25);
  tank.castShadow = true;
  group.add(tank);

  const fork = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.9, 0.12), materials.metal);
  fork.position.set(0, 0.96, -1.18);
  fork.rotation.x = -0.28;
  fork.castShadow = true;
  group.add(fork);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.22, 0.22), materials.glass);
  head.position.set(0, 1.25, -1.42);
  group.add(head);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.36), materials.rider);
  torso.position.set(0, 1.76, -0.1);
  torso.rotation.x = 0.22;
  torso.castShadow = true;
  group.add(torso);

  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.32, 18, 12), bodyMat);
  helmet.position.set(0, 2.22, -0.38);
  helmet.castShadow = true;
  group.add(helmet);

  const armL = limb(0.13, 0.62, materials.skin);
  armL.position.set(-0.42, 1.78, -0.42);
  armL.rotation.z = 0.55;
  armL.rotation.x = -0.75;
  const armR = limb(0.13, 0.62, materials.skin);
  armR.position.set(0.42, 1.78, -0.42);
  armR.rotation.z = -0.55;
  armR.rotation.x = -0.75;
  group.add(armL, armR);
  group.userData.leftArm = armL;
  group.userData.rightArm = armR;

  const club = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.95), materials.metal);
  club.position.set(0.72, 1.78, -0.38);
  club.rotation.z = -0.42;
  club.castShadow = true;
  group.add(club);
  group.userData.club = club;

  group.scale.setScalar(isPlayer ? 1.08 : 0.98);
  return group;
}

function wheelMesh() {
  const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.28, 24), materials.tire);
  wheel.rotation.z = Math.PI / 2;
  wheel.castShadow = true;
  return wheel;
}

function limb(radius, length, material) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 10), material);
  mesh.castShadow = true;
  return mesh;
}

function startGame(practice) {
  resetWorld();
  game.status = 'playing';
  game.practice = practice;
  game.targetSpeed = practice ? 40 : 48;
  game.maxSpeed = practice ? 54 : 66;
  game.speed = 26;
  game.health = PLAYER_MAX_HEALTH;
  game.boost = BOOST_MAX;
  game.distance = 0;
  game.kos = 0;
  game.spawnTimer = 0.4;
  game.obstacleTimer = 1.2;
  game.rank = 8;
  panel.hidden = true;
  showToast(practice ? '练习开始' : '比赛开始');
}

function resetWorld() {
  for (const enemy of world.enemies) scene.remove(enemy.mesh);
  for (const obstacle of world.obstacles) scene.remove(obstacle.mesh);
  for (const particle of world.particles) scene.remove(particle.mesh);
  world.enemies = [];
  world.obstacles = [];
  world.particles = [];
  player.x = 0;
  player.lateralVelocity = 0;
  player.mesh.position.set(0, 0, PLAYER_Z);
  player.mesh.rotation.set(0, 0, 0);
  game.time = 0;
  game.attackCooldown = 0;
  game.shake = 0;
}

function togglePause() {
  if (game.status === 'playing') {
    game.status = 'paused';
    panelTitle.textContent = '已暂停';
    panelText.textContent = '调整一下节奏，继续后会从当前路段接着跑。';
    startButton.textContent = '继续';
    demoButton.textContent = '重新练习';
    panel.hidden = false;
  } else if (game.status === 'paused') {
    game.status = 'playing';
    panel.hidden = true;
    startButton.textContent = '开始比赛';
  }
}

function loop() {
  const dt = Math.min(clock.getDelta(), 0.033);
  if (game.status === 'playing') update(dt);
  render();
  requestAnimationFrame(loop);
}

function update(dt) {
  game.time += dt;
  game.attackCooldown = Math.max(0, game.attackCooldown - dt);
  game.hitFlash = Math.max(0, game.hitFlash - dt);
  game.shake = Math.max(0, game.shake - dt * 8);

  const accelerating = input.has('KeyW') || input.has('ArrowUp');
  const braking = input.has('KeyS') || input.has('ArrowDown');
  const boosting = input.has('ShiftLeft') || input.has('ShiftRight');
  const boostActive = boosting && game.boost > 0 && game.speed > 26;
  const speedGoal = accelerating ? game.targetSpeed : 30;
  const brakingGoal = braking ? 17 : speedGoal;
  game.speed = approach(game.speed, brakingGoal + (boostActive ? 18 : 0), (accelerating ? 18 : 10) * dt);
  game.speed = Math.min(game.speed, game.maxSpeed + (boostActive ? 20 : 0));

  if (boostActive) {
    game.boost = Math.max(0, game.boost - 34 * dt);
  } else {
    game.boost = Math.min(BOOST_MAX, game.boost + 9 * dt);
  }

  const steer = (input.has('KeyA') || input.has('ArrowLeft') ? 1 : 0) - (input.has('KeyD') || input.has('ArrowRight') ? 1 : 0);
  player.lateralVelocity = approach(player.lateralVelocity, steer * -11.5, 20 * dt);
  player.x += player.lateralVelocity * dt * (0.55 + game.speed / 75);
  player.x = THREE.MathUtils.clamp(player.x, -ROAD_WIDTH / 2 + 1, ROAD_WIDTH / 2 - 1);
  player.lean = approach(player.lean, steer * 0.38, 5.8 * dt);
  player.mesh.position.set(player.x, 0, PLAYER_Z);
  player.mesh.rotation.z = player.lean;
  player.mesh.rotation.y = -player.lateralVelocity * 0.025;
  animateBike(player.mesh, dt, game.speed, false);

  if (input.has('Space')) attack();

  game.distance += game.speed * dt * 1.55;
  game.roadOffset += game.speed * dt;
  scrollWorld(dt);
  updateSpawns(dt);
  updateEnemies(dt);
  updateObstacles(dt);
  updateParticles(dt);
  updateCamera(dt);
  updateHud();
  checkGameEnd();
}

function scrollWorld(dt) {
  const travel = game.speed * dt;
  for (const mesh of [...world.roadPieces, ...world.lanePieces, ...world.props]) {
    mesh.position.z += travel;
    const wrapAt = mesh.geometry?.parameters?.depth ? 72 : 38;
    if (mesh.position.z > wrapAt) {
      mesh.position.z -= WORLD_DEPTH + randomBetween(0, 14);
      if (world.props.includes(mesh)) {
        const side = mesh.position.x < 0 ? -1 : 1;
        mesh.position.x = side * randomBetween(17, 34);
      }
    }
  }
}

function updateSpawns(dt) {
  game.spawnTimer -= dt;
  game.obstacleTimer -= dt;
  const enemyTarget = game.practice ? 4 : 7;

  if (game.spawnTimer <= 0 && world.enemies.length < enemyTarget) {
    spawnEnemy();
    game.spawnTimer = randomBetween(1.0, 2.1);
  }

  if (game.obstacleTimer <= 0) {
    spawnObstacle();
    game.obstacleTimer = randomBetween(0.85, 1.65);
  }
}

function spawnEnemy() {
  const mesh = createBike(randomChoice([0xe84f59, 0x49a1ff, 0xb879ff, 0x66d27e, 0xff8d3d]));
  const lane = randomChoice(LANES);
  mesh.position.set(lane + randomBetween(-0.5, 0.5), 0, -WORLD_DEPTH - randomBetween(0, 28));
  scene.add(mesh);
  world.enemies.push({
    mesh,
    x: mesh.position.x,
    z: mesh.position.z,
    speed: randomBetween(game.speed * 0.76, game.speed * 1.16),
    health: 55,
    sway: randomBetween(0.5, 1.4),
    aggression: randomBetween(0.5, 1.2),
    attackTimer: randomBetween(0.6, 2.4),
    knocked: false,
    distance: Math.max(0, game.distance + randomBetween(80, 400)),
  });
}

function spawnObstacle() {
  const isCone = Math.random() > 0.35;
  const mesh = isCone
    ? new THREE.Mesh(new THREE.ConeGeometry(0.52, 1.35, 4), materials.obstacle)
    : new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 1.2), materials.barrier);
  mesh.position.set(randomChoice(LANES) + randomBetween(-0.55, 0.55), isCone ? 0.68 : 0.4, -WORLD_DEPTH - randomBetween(0, 45));
  mesh.rotation.y = randomBetween(-0.8, 0.8);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  world.obstacles.push({ mesh, radius: isCone ? 0.75 : 0.95, hit: false });
}

function updateEnemies(dt) {
  for (let i = world.enemies.length - 1; i >= 0; i -= 1) {
    const enemy = world.enemies[i];
    const relative = game.speed - enemy.speed;
    enemy.z += relative * dt;
    enemy.distance += enemy.speed * dt * 1.55;
    enemy.attackTimer -= dt;

    const gap = Math.abs(enemy.z - PLAYER_Z);
    if (!enemy.knocked && gap < 16) {
      const chase = Math.sign(player.x - enemy.x) * enemy.aggression * dt * 3.2;
      enemy.x += chase + Math.sin(game.time * enemy.sway + enemy.z) * dt * 0.7;
    } else {
      enemy.x += Math.sin(game.time * enemy.sway + enemy.z * 0.1) * dt * 0.8;
    }

    enemy.x = THREE.MathUtils.clamp(enemy.x, -ROAD_WIDTH / 2 + 1, ROAD_WIDTH / 2 - 1);
    enemy.mesh.position.set(enemy.x, 0, enemy.z);
    enemy.mesh.rotation.z = THREE.MathUtils.clamp((player.x - enemy.x) * 0.08, -0.35, 0.35);
    enemy.mesh.rotation.y = -enemy.mesh.rotation.z * 0.28;
    animateBike(enemy.mesh, dt, enemy.speed, enemy.knocked);

    if (!enemy.knocked && gap < 2.2 && Math.abs(enemy.x - player.x) < 1.25) {
      enemy.speed *= 0.94;
      damagePlayer(16, '被对手挤撞');
      enemy.x += Math.sign(enemy.x - player.x || 1) * 1.4;
      burst(enemy.mesh.position, 0xffd84f, 8);
    }

    if (!enemy.knocked && enemy.attackTimer <= 0 && gap < 3.2 && Math.abs(enemy.x - player.x) < 2.3) {
      enemy.attackTimer = randomBetween(1.5, 2.8);
      damagePlayer(12, '被对手挥击');
      swingArm(enemy.mesh, Math.sign(player.x - enemy.x));
    }

    if (enemy.health <= 0 && !enemy.knocked) {
      enemy.knocked = true;
      enemy.speed = game.speed * 0.28;
      enemy.mesh.rotation.z = Math.sign(enemy.x - player.x || 1) * 1.15;
      game.kos += 1;
      showToast('击倒一名车手');
      burst(enemy.mesh.position, 0xffcf40, 18);
    }

    if (enemy.z > PLAYER_Z + 45 || enemy.z < -WORLD_DEPTH - 65) {
      scene.remove(enemy.mesh);
      world.enemies.splice(i, 1);
    }
  }

  const ahead = world.enemies.filter((enemy) => enemy.distance > game.distance && !enemy.knocked).length;
  game.rank = THREE.MathUtils.clamp(ahead + 1, 1, 8);
}

function updateObstacles(dt) {
  for (let i = world.obstacles.length - 1; i >= 0; i -= 1) {
    const obstacle = world.obstacles[i];
    obstacle.mesh.position.z += game.speed * dt;
    obstacle.mesh.rotation.y += dt * 0.7;
    const dz = Math.abs(obstacle.mesh.position.z - PLAYER_Z);
    const dx = Math.abs(obstacle.mesh.position.x - player.x);

    if (!obstacle.hit && dz < 1.7 && dx < obstacle.radius + 0.65) {
      obstacle.hit = true;
      game.speed = Math.max(15, game.speed - 17);
      damagePlayer(18, '撞上路障');
      obstacle.mesh.position.x += Math.sign(obstacle.mesh.position.x - player.x || 1) * 2.2;
      obstacle.mesh.rotation.z = 1.2;
      burst(obstacle.mesh.position, 0xf06c42, 12);
    }

    if (obstacle.mesh.position.z > PLAYER_Z + 35) {
      scene.remove(obstacle.mesh);
      world.obstacles.splice(i, 1);
    }
  }
}

function attack() {
  if (game.attackCooldown > 0) return;
  game.attackCooldown = 0.56;
  swingArm(player.mesh, player.lateralVelocity <= 0 ? 1 : -1);

  let hit = false;
  for (const enemy of world.enemies) {
    const dx = enemy.x - player.x;
    const dz = enemy.z - PLAYER_Z;
    if (!enemy.knocked && Math.abs(dx) < 2.7 && Math.abs(dz) < 3.2) {
      enemy.health -= 32;
      enemy.speed = Math.max(12, enemy.speed - 9);
      enemy.x += Math.sign(dx || 1) * 1.1;
      burst(enemy.mesh.position, 0xf7f0a1, 14);
      hit = true;
    }
  }
  showToast(hit ? '命中' : '挥空');
}

function swingArm(mesh, direction) {
  const arm = direction >= 0 ? mesh.userData.rightArm : mesh.userData.leftArm;
  const club = mesh.userData.club;
  if (arm) arm.userData.swing = 0.34 * direction;
  if (club) club.userData.swing = 0.42 * direction;
}

function animateBike(mesh, dt, speed, knocked) {
  const spin = speed * dt * 2.4;
  for (const child of mesh.children) {
    if (child.geometry?.type === 'CylinderGeometry' && child.geometry.parameters.radiusTop === 0.38) {
      child.rotation.x -= spin;
    }
  }

  const bounce = Math.sin(game.time * 14 + mesh.position.z) * 0.035;
  mesh.position.y = knocked ? Math.max(0, mesh.position.y - dt * 0.7) : bounce;

  for (const key of ['leftArm', 'rightArm']) {
    const arm = mesh.userData[key];
    if (!arm) continue;
    const swing = arm.userData.swing || 0;
    if (Math.abs(swing) > 0.01) {
      arm.rotation.y = Math.sin((0.42 - Math.abs(swing)) * 18) * Math.sign(swing) * 1.2;
      arm.userData.swing = approach(swing, 0, dt * 1.2);
    } else {
      arm.rotation.y = 0;
    }
  }

  const club = mesh.userData.club;
  if (club) {
    const swing = club.userData.swing || 0;
    club.rotation.y = swing === 0 ? 0 : Math.sin((0.48 - Math.abs(swing)) * 16) * Math.sign(swing) * 1.4;
    club.userData.swing = approach(swing, 0, dt * 1.4);
  }
}

function damagePlayer(amount, reason) {
  if (game.hitFlash > 0) return;
  game.health = Math.max(0, game.health - amount);
  game.hitFlash = 0.38;
  game.shake = 1;
  showToast(reason);
}

function burst(position, color, count) {
  for (let i = 0; i < count; i += 1) {
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, 0.12, 0.12),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.35 }),
    );
    mesh.position.copy(position);
    mesh.position.y += randomBetween(0.8, 1.8);
    scene.add(mesh);
    world.particles.push({
      mesh,
      life: randomBetween(0.35, 0.75),
      velocity: new THREE.Vector3(randomBetween(-4, 4), randomBetween(2, 6), randomBetween(-4, 4)),
    });
  }
}

function updateParticles(dt) {
  for (let i = world.particles.length - 1; i >= 0; i -= 1) {
    const particle = world.particles[i];
    particle.life -= dt;
    particle.velocity.y -= 9 * dt;
    particle.mesh.position.addScaledVector(particle.velocity, dt);
    particle.mesh.scale.setScalar(Math.max(0.05, particle.life));
    if (particle.life <= 0) {
      scene.remove(particle.mesh);
      world.particles.splice(i, 1);
    }
  }
}

function updateCamera(dt) {
  const shakeX = game.shake > 0 ? randomBetween(-0.25, 0.25) * game.shake : 0;
  const shakeY = game.shake > 0 ? randomBetween(-0.18, 0.18) * game.shake : 0;
  const desired = tmpVec.set(player.x * 0.42 + shakeX, 7.5 + game.speed * 0.025 + shakeY, PLAYER_Z + 17 + game.speed * 0.05);
  camera.position.lerp(desired, 1 - Math.pow(0.002, dt));
  camera.lookAt(player.x * 0.55, 1.4, PLAYER_Z - 11 - game.speed * 0.12);
}

function updateHud() {
  hud.speed.textContent = `${Math.round(game.speed * 4.2)} km/h`;
  hud.rank.textContent = `${game.rank} / 8`;
  hud.distance.textContent = `${Math.min(FINISH_DISTANCE, Math.floor(game.distance))} m`;
  hud.kos.textContent = String(game.kos);
  hud.state.textContent = game.practice ? '练习' : '比赛';
  hud.health.style.width = `${game.health}%`;
  hud.boost.style.width = `${game.boost}%`;
}

function checkGameEnd() {
  if (game.health <= 0) {
    endGame('撞毁出局', `最终距离 ${Math.floor(game.distance)} m，击倒 ${game.kos} 名车手。`);
  } else if (!game.practice && game.distance >= FINISH_DISTANCE) {
    const title = game.rank <= 3 ? '冲线成功' : '完成比赛';
    endGame(title, `名次 ${game.rank} / 8，击倒 ${game.kos} 名车手。`);
  }
}

function endGame(title, text) {
  game.status = 'ended';
  panelTitle.textContent = title;
  panelText.textContent = text;
  startButton.textContent = '再来一局';
  demoButton.textContent = '练习模式';
  panel.hidden = false;
}

function render() {
  renderer.render(scene, camera);
}

function resize() {
  const width = app.clientWidth;
  const height = app.clientHeight;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

let toastTimer = 0;
function showToast(message) {
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 720);
}

function approach(value, target, amount) {
  if (value < target) return Math.min(target, value + amount);
  return Math.max(target, value - amount);
}

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

function randomChoice(items) {
  return items[Math.floor(Math.random() * items.length)];
}
