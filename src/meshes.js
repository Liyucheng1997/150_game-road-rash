import * as THREE from 'three';

const M = {
  tire: new THREE.MeshLambertMaterial({ color: 0x14161a }),
  chrome: new THREE.MeshLambertMaterial({ color: 0xb9c4d0 }),
  darkMetal: new THREE.MeshLambertMaterial({ color: 0x2a2f36 }),
  seat: new THREE.MeshLambertMaterial({ color: 0x1c1f24 }),
  visor: new THREE.MeshLambertMaterial({ color: 0x10141c }),
  skin: new THREE.MeshLambertMaterial({ color: 0xc8875f }),
  pants: new THREE.MeshLambertMaterial({ color: 0x27303d }),
  headlight: new THREE.MeshLambertMaterial({ color: 0xfff3c0, emissive: 0xd8c680 }),
  taillight: new THREE.MeshLambertMaterial({ color: 0xff5544, emissive: 0x992211 }),
  glass: new THREE.MeshLambertMaterial({ color: 0x223140 }),
  wood: new THREE.MeshLambertMaterial({ color: 0x6b4a2b }),
  club: new THREE.MeshLambertMaterial({ color: 0x8a6a3c }),
  chain: new THREE.MeshLambertMaterial({ color: 0x8b8f98 }),
  copRed: new THREE.MeshLambertMaterial({ color: 0xff3333, emissive: 0xcc0000 }),
  copBlue: new THREE.MeshLambertMaterial({ color: 0x3366ff, emissive: 0x0022cc }),
};

function box(w, h, d, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return m;
}

function darken(hex, f = 0.55) {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return c;
}

export function createBike({ color, isCop = false, style = 'naked' }) {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshLambertMaterial({ color: isCop ? 0xf2f4f7 : color });
  const accentMat = new THREE.MeshLambertMaterial({ color: isCop ? 0x1b2f5e : darken(color, 0.72) });
  const jacketMat = new THREE.MeshLambertMaterial({ color: isCop ? 0x1b2f5e : darken(color) });
  const helmetMat = new THREE.MeshLambertMaterial({ color: isCop ? 0xf2f4f7 : color });

  // 车轮放在自转分组里，方便滚动动画
  const wheelSpins = [];
  for (const z of [-1.05, 0.85]) {
    const spin = new THREE.Group();
    spin.position.set(0, 0.42, z);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 18), M.tire);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    spin.add(tire);
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.3, 10), M.chrome);
    hub.rotation.z = Math.PI / 2;
    spin.add(hub);
    group.add(spin);
    wheelSpins.push(spin);
  }

  const frame = box(0.5, 0.45, 1.9, bodyMat, 0, 0.85, 0);
  frame.castShadow = true;
  const tank = box(0.55, 0.32, 0.75, bodyMat, 0, 1.14, -0.32);
  tank.castShadow = true;
  const seat = box(0.5, 0.14, 0.75, M.seat, 0, 1.12, 0.38);
  const forkL = box(0.08, 1.0, 0.08, M.chrome, -0.16, 0.8, -1.0);
  const forkR = box(0.08, 1.0, 0.08, M.chrome, 0.16, 0.8, -1.0);
  forkL.rotation.x = -0.3;
  forkR.rotation.x = -0.3;
  const bar = box(0.78, 0.07, 0.07, M.darkMetal, 0, 1.34, -0.8);
  const headlight = box(0.28, 0.22, 0.1, M.headlight, 0, 1.08, -1.32);
  const exhaustL = box(0.12, 0.12, 0.95, M.chrome, -0.3, 0.55, 0.5);
  const exhaustR = box(0.12, 0.12, 0.95, M.chrome, 0.3, 0.55, 0.5);
  group.add(frame, tank, seat, forkL, forkR, bar, headlight, exhaustL, exhaustR);

  // 按车型追加辨识度外形（不改动骑手骨架，保证动画兼容）
  if (!isCop) {
    if (style === 'sport' || style === 'super') {
      // 竞速/超摩：低伏整流罩 + 尾翼 + 风挡
      const fairing = box(0.62, 0.5, 0.9, bodyMat, 0, 0.95, -0.95);
      fairing.rotation.x = 0.22;
      fairing.castShadow = true;
      const screen = box(0.4, 0.28, 0.06, M.glass, 0, 1.32, -1.02);
      screen.rotation.x = 0.5;
      const cowl = box(0.42, 0.34, 0.5, bodyMat, 0, 1.28, 0.72);
      cowl.rotation.x = -0.18;
      group.add(fairing, screen, cowl);
      if (style === 'super') {
        for (const s of [-1, 1]) {
          const wing = box(0.34, 0.06, 0.3, accentMat, s * 0.44, 1.06, -0.9);
          group.add(wing);
        }
        exhaustL.material = exhaustR.material = M.darkMetal;
      }
    } else if (style === 'cruiser') {
      // 巡航/机车：高把手 + 大后挡泥 + 侧箱，坐姿更靠后
      bar.position.set(0, 1.62, -0.72);
      const riser = box(0.08, 0.36, 0.08, M.darkMetal, 0, 1.46, -0.76);
      const rearFender = box(0.62, 0.4, 0.9, bodyMat, 0, 0.95, 0.85);
      rearFender.castShadow = true;
      for (const s of [-1, 1]) {
        const bag = box(0.16, 0.44, 0.6, M.seat, s * 0.42, 0.72, 0.55);
        group.add(bag);
      }
      const bigTank = box(0.62, 0.4, 0.9, bodyMat, 0, 1.16, -0.3);
      group.add(riser, rearFender, bigTank);
    } else if (style === 'dirt') {
      // 越野：高前挡泥板 + 号码牌 + 拉高的悬挂姿态
      const fender = box(0.5, 0.1, 0.7, bodyMat, 0, 1.16, -1.16);
      fender.rotation.x = -0.35;
      const plate = box(0.44, 0.4, 0.08, new THREE.MeshLambertMaterial({ color: 0xf2f2f0 }), 0, 1.3, -1.12);
      plate.rotation.x = 0.35;
      group.add(fender, plate);
    }
  }

  if (isCop) {
    const lightR = box(0.16, 0.14, 0.16, M.copRed, -0.13, 1.5, 0.55);
    const lightB = box(0.16, 0.14, 0.16, M.copBlue, 0.13, 1.5, 0.55);
    group.add(lightR, lightB);
    group.userData.lightR = lightR;
    group.userData.lightB = lightB;
  }

  // 骑手独立分组：玩家摔车时会脱离摩托做动画
  const rider = new THREE.Group();
  const torso = box(0.55, 0.62, 0.32, jacketMat, 0, 1.62, 0.02);
  torso.rotation.x = 0.35;
  torso.castShadow = true;
  rider.add(torso);

  const head = new THREE.Group();
  head.position.set(0, 2.02, -0.24);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.23, 14, 10), helmetMat);
  helmet.castShadow = true;
  const visor = box(0.3, 0.12, 0.06, M.visor, 0, 0, -0.19);
  head.add(helmet, visor);
  rider.add(head);

  const armPivots = {};
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.32, 1.82, -0.08);
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.62, 8), jacketMat);
    arm.position.set(0, -0.26, -0.22);
    arm.rotation.x = -0.85;
    arm.castShadow = true;
    pivot.add(arm);
    const hand = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), M.skin);
    hand.position.set(0, -0.5, -0.44);
    pivot.add(hand);
    rider.add(pivot);
    armPivots[side === -1 ? 'armL' : 'armR'] = pivot;
  }

  const legPivots = {};
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.3, 1.08, 0.3);
    const leg = box(0.16, 0.55, 0.26, M.pants, 0, -0.22, -0.08);
    leg.rotation.x = -0.5;
    pivot.add(leg);
    rider.add(pivot);
    legPivots[side === -1 ? 'legL' : 'legR'] = pivot;
  }

  // 武器挂在右手：0 无 / 1 铁棍 / 2 链条 / 3 球棒
  const club = box(0.08, 0.08, 0.85, M.club, 0, -0.5, -0.75);
  club.visible = false;
  const chain = box(0.05, 0.05, 1.1, M.chain, 0, -0.48, -0.85);
  chain.rotation.x = 0.15;
  chain.visible = false;
  const bat = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.09, 0.95, 8), M.wood);
  bat.rotation.x = Math.PI / 2;
  bat.position.set(0, -0.5, -0.8);
  bat.visible = false;
  armPivots.armR.add(club, chain, bat);

  group.add(rider);
  group.userData.rider = rider;
  group.userData.armL = armPivots.armL;
  group.userData.armR = armPivots.armR;
  group.userData.legL = legPivots.legL;
  group.userData.legR = legPivots.legR;
  group.userData.weapons = [null, club, chain, bat];
  group.userData.wheelSpins = wheelSpins;
  group.userData.riderHome = { pos: rider.position.clone(), rot: rider.rotation.clone() };
  return group;
}

export function setWeapon(group, w) {
  const weapons = group.userData.weapons;
  if (!weapons) return;
  for (let i = 1; i < weapons.length; i += 1) {
    if (weapons[i]) weapons[i].visible = w === i;
  }
}

export function triggerSwing(group, side) {
  group.userData.swing = { t: 0.32, dur: 0.32, side: side >= 0 ? 1 : -1 };
}

export function triggerKick(group) {
  group.userData.kick = { t: 0.4, dur: 0.4 };
}

export function animateBike(group, dt, speed, time) {
  const ud = group.userData;
  if (ud.wheelSpins) {
    for (const spin of ud.wheelSpins) spin.rotation.x -= (speed * dt) / 0.42;
  }
  if (ud.swing) {
    ud.swing.t -= dt;
    const k = Math.sin(Math.max(0, 1 - ud.swing.t / ud.swing.dur) * Math.PI);
    const pivot = ud.swing.side > 0 ? ud.armR : ud.armL;
    pivot.rotation.z = ud.swing.side * -k * 1.5;
    pivot.rotation.x = k * 0.5;
    if (ud.swing.t <= 0) {
      pivot.rotation.set(0, 0, 0);
      delete ud.swing;
    }
  }
  if (ud.kick) {
    ud.kick.t -= dt;
    const k = Math.sin(Math.max(0, 1 - ud.kick.t / ud.kick.dur) * Math.PI);
    ud.legR.rotation.x = -k * 1.2;
    ud.legR.rotation.z = -k * 0.7;
    if (ud.kick.t <= 0) {
      ud.legR.rotation.set(0, 0, 0);
      delete ud.kick;
    }
  }
  if (ud.lightR) {
    const flash = Math.floor(time * 6) % 2 === 0;
    ud.lightR.visible = flash;
    ud.lightB.visible = !flash;
  }
}

const CAR_COLORS = [0xd8dade, 0xc23b2f, 0x2f6fc2, 0x3f9b52, 0xe3b23c, 0x7c8188, 0x8b53b0];

export function createCar(type) {
  const group = new THREE.Group();
  const color = CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)];
  const bodyMat = new THREE.MeshLambertMaterial({ color });
  let hw = 0.95;
  let hl = 2.1;

  if (type === 'bus') {
    hw = 1.15;
    hl = 4.3;
    const body = box(2.3, 2.0, 8.6, new THREE.MeshLambertMaterial({ color: 0xe0a63a }), 0, 1.25, 0);
    body.castShadow = true;
    const windows = box(2.34, 0.55, 7.6, M.glass, 0, 1.75, 0);
    group.add(body, windows);
    for (const z of [-3.1, 3.1]) {
      for (const x of [-1.0, 1.0]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.3, 12), M.tire);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(x, 0.42, z);
        group.add(wheel);
      }
    }
  } else if (type === 'truck') {
    hw = 1.05;
    hl = 2.7;
    const cab = box(2.0, 1.05, 1.6, bodyMat, 0, 0.95, -1.8);
    cab.castShadow = true;
    const windshield = box(1.9, 0.45, 0.1, M.glass, 0, 1.2, -2.55);
    const cargo = box(2.1, 1.9, 3.6, new THREE.MeshLambertMaterial({ color: 0xb9bdc4 }), 0, 1.15, 0.7);
    cargo.castShadow = true;
    group.add(cab, windshield, cargo);
    for (const z of [-1.8, 0.2, 1.9]) {
      for (const x of [-0.92, 0.92]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.3, 12), M.tire);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(x, 0.4, z);
        group.add(wheel);
      }
    }
  } else {
    const body = box(1.9, 0.55, 4.2, bodyMat, 0, 0.62, 0);
    body.castShadow = true;
    const cabin = box(1.7, 0.5, 2.0, bodyMat, 0, 1.12, 0.1);
    const windshield = box(1.55, 0.42, 2.06, M.glass, 0, 1.14, 0.1);
    group.add(body, cabin, windshield);
    for (const z of [-1.4, 1.4]) {
      for (const x of [-0.85, 0.85]) {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 12), M.tire);
        wheel.rotation.z = Math.PI / 2;
        wheel.position.set(x, 0.34, z);
        group.add(wheel);
      }
    }
  }

  // 前后车灯（car 前方为 -z）
  for (const x of [-hw * 0.6, hw * 0.6]) {
    group.add(box(0.22, 0.14, 0.08, M.headlight, x, 0.7, -hl - 0.02));
    group.add(box(0.22, 0.14, 0.08, M.taillight, x, 0.7, hl + 0.02));
  }

  group.userData.hw = hw;
  group.userData.hl = hl;
  return group;
}

const FOLIAGE = [0x2f7d46, 0x3c8b3f, 0x50803a];

export function createProp(type) {
  const group = new THREE.Group();
  let radius = 1;
  let solid = true;
  let label = '路障';

  if (type === 'pole') {
    label = '电线杆';
    radius = 0.5;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 7, 8), M.wood);
    pole.position.y = 3.5;
    pole.castShadow = true;
    const cross = box(1.6, 0.1, 0.1, M.wood, 0, 6.4, 0);
    group.add(pole, cross);
  } else if (type === 'tree') {
    label = '大树';
    radius = 0.9;
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.32, 2.8, 7), M.wood);
    trunk.position.y = 1.4;
    trunk.castShadow = true;
    group.add(trunk);
    const mat = new THREE.MeshLambertMaterial({ color: FOLIAGE[Math.floor(Math.random() * FOLIAGE.length)] });
    if (Math.random() < 0.5) {
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.7, 3.2, 8), mat);
      c1.position.y = 3.6;
      c1.castShadow = true;
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(1.2, 2.4, 8), mat);
      c2.position.y = 5.2;
      group.add(c1, c2);
    } else {
      const crown = new THREE.Mesh(new THREE.SphereGeometry(1.6, 9, 7), mat);
      crown.position.y = 3.6;
      crown.scale.y = 1.15;
      crown.castShadow = true;
      group.add(crown);
    }
  } else if (type === 'bush') {
    label = '灌木';
    radius = 1.0;
    solid = false;
    const mat = new THREE.MeshLambertMaterial({ color: FOLIAGE[Math.floor(Math.random() * FOLIAGE.length)] });
    const bush = new THREE.Mesh(new THREE.SphereGeometry(0.8 + Math.random() * 0.5, 8, 6), mat);
    bush.position.y = 0.5;
    bush.scale.y = 0.7;
    group.add(bush);
  } else if (type === 'sign') {
    label = '路牌';
    radius = 0.6;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.4, 6), M.chrome);
    pole.position.y = 1.2;
    group.add(pole);
    const panel = new THREE.Mesh(
      new THREE.CircleGeometry(0.55, 16),
      new THREE.MeshLambertMaterial({ color: 0xf2f2f0, side: THREE.DoubleSide }),
    );
    panel.position.y = 2.7;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.42, 0.55, 16),
      new THREE.MeshLambertMaterial({ color: 0xc8362a, side: THREE.DoubleSide }),
    );
    ring.position.set(0, 2.7, 0.01);
    group.add(panel, ring);
  } else if (type === 'billboard') {
    label = '广告牌';
    radius = 2.2;
    for (const x of [-2.1, 2.1]) group.add(box(0.18, 3.4, 0.18, M.darkMetal, x, 1.7, 0));
    const colors = [0xd8622f, 0x3a7dbb, 0xc9a13a, 0x4d9950];
    const panel = box(5, 2.4, 0.16, new THREE.MeshLambertMaterial({ color: colors[Math.floor(Math.random() * colors.length)] }), 0, 4.2, 0);
    panel.castShadow = true;
    const frame = box(5.3, 2.7, 0.1, new THREE.MeshLambertMaterial({ color: 0xe8e4da }), 0, 4.2, 0.05);
    group.add(frame, panel);
  } else if (type === 'house') {
    label = '房屋';
    radius = 3.5;
    const palette = [0xd8cfc0, 0xc9b8a0, 0xbcc7cd, 0xd0b8b0];
    const body = box(5, 3, 4.4, new THREE.MeshLambertMaterial({ color: palette[Math.floor(Math.random() * palette.length)] }), 0, 1.5, 0);
    body.castShadow = true;
    const roof = new THREE.Mesh(new THREE.ConeGeometry(3.9, 1.7, 4), new THREE.MeshLambertMaterial({ color: 0x8a4436 }));
    roof.position.y = 3.85;
    roof.rotation.y = Math.PI / 4;
    group.add(body, roof);
  }

  group.userData.radius = radius;
  group.userData.solid = solid;
  group.userData.label = label;
  return group;
}

export function createSkyline() {
  const group = new THREE.Group();
  const mountainMat1 = new THREE.MeshBasicMaterial({ color: 0x8fa9c0, fog: false });
  const mountainMat2 = new THREE.MeshBasicMaterial({ color: 0x7d99b2, fog: false });
  for (let i = 0; i < 11; i += 1) {
    const h = 30 + Math.random() * 45;
    const mountain = new THREE.Mesh(
      new THREE.ConeGeometry(45 + Math.random() * 55, h, 5),
      Math.random() < 0.5 ? mountainMat1 : mountainMat2,
    );
    mountain.position.set(-450 + i * 90 + Math.random() * 40, h / 2 - 12, -270 - Math.random() * 20);
    group.add(mountain);
  }
  const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  for (let i = 0; i < 8; i += 1) {
    const cloud = new THREE.Mesh(new THREE.SphereGeometry(6 + Math.random() * 8, 8, 6), cloudMat);
    cloud.scale.set(2.4, 0.7, 1);
    cloud.position.set(-350 + Math.random() * 700, 55 + Math.random() * 40, -240 - Math.random() * 30);
    group.add(cloud);
  }
  return group;
}

export function createGate(text) {
  const group = new THREE.Group();
  for (const x of [-9, 9]) {
    const post = box(0.4, 6.2, 0.4, M.chrome, x, 3.1, 0);
    group.add(post);
  }
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 96;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#e8e4da';
  ctx.fillRect(0, 0, 512, 96);
  const cell = 16;
  ctx.fillStyle = '#16181c';
  for (let y = 0; y < 96 / cell; y += 1) {
    for (let x = 0; x < 512 / cell; x += 1) {
      if ((x + y) % 2 === 0) ctx.fillRect(x * cell, y * cell, cell, cell);
    }
  }
  ctx.fillStyle = '#ffd84f';
  ctx.strokeStyle = '#16181c';
  ctx.lineWidth = 8;
  ctx.font = 'bold 60px Impact, "Arial Black", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.strokeText(text, 256, 48);
  ctx.fillText(text, 256, 48);
  const texture = new THREE.CanvasTexture(canvas);
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(18.8, 2.2),
    new THREE.MeshBasicMaterial({ map: texture, side: THREE.DoubleSide }),
  );
  banner.position.y = 5.2;
  group.add(banner);
  return group;
}
