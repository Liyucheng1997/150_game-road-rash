import * as THREE from 'three';
import { MAT, paint, tailGlow, sideExtrude, cylBetween, tube, lathe, bake, mesh } from './materials.js';
import { Rider } from './rider.js';
import { canvasTexture } from './parts.js';

// 摩托车模型：6 种车身（街车/越野/仿赛/超摩/巡航/电摩）+ 警用摩托。
// 车身静态部件按材质烘焙合并，车轮单独旋转，氮气火焰与刹车灯可动态控制。
// 车身坐标：原点在两轮中间的地面，-z 为车头方向。

const SPEC = {
  naked: {
    fr: 0.33, rr: 0.33, fw: 0.1, rw: 0.13, fz: -0.74, rz: 0.7, head: [0, 1.02, -0.5],
    seat: [0, 1.06, 0.2], grips: [[-0.34, 1.1, -0.44], [0.34, 1.1, -0.44]], pegs: [[-0.2, 0.47, 0.2], [0.2, 0.47, 0.2]], tuck: 0.32,
    exhaust: [[0.26, 0.64, 0.86]],
  },
  sport: {
    fr: 0.32, rr: 0.33, fw: 0.1, rw: 0.15, fz: -0.74, rz: 0.68, head: [0, 0.98, -0.47],
    seat: [0, 1.06, 0.24], grips: [[-0.3, 0.98, -0.42], [0.3, 0.98, -0.42]], pegs: [[-0.2, 0.56, 0.3], [0.2, 0.56, 0.3]], tuck: 0.72,
    exhaust: [[0.25, 0.63, 0.82]],
  },
  super: {
    fr: 0.32, rr: 0.34, fw: 0.11, rw: 0.17, fz: -0.76, rz: 0.7, head: [0, 0.98, -0.48],
    seat: [0, 1.08, 0.26], grips: [[-0.3, 0.98, -0.43], [0.3, 0.98, -0.43]], pegs: [[-0.21, 0.58, 0.32], [0.21, 0.58, 0.32]], tuck: 0.78,
    exhaust: [[-0.09, 1.02, 0.9], [0.09, 1.02, 0.9]],
  },
  ev: {
    fr: 0.33, rr: 0.34, fw: 0.11, rw: 0.17, fz: -0.76, rz: 0.72, head: [0, 1.0, -0.5],
    seat: [0, 1.08, 0.22], grips: [[-0.31, 1.0, -0.44], [0.31, 1.0, -0.44]], pegs: [[-0.2, 0.55, 0.28], [0.2, 0.55, 0.28]], tuck: 0.68,
    exhaust: [[0, 0.78, 0.96]],
  },
  dirt: {
    fr: 0.38, rr: 0.36, fw: 0.09, rw: 0.11, fz: -0.8, rz: 0.72, head: [0, 1.18, -0.55],
    seat: [0, 1.25, 0.18], grips: [[-0.41, 1.34, -0.52], [0.41, 1.34, -0.52]], pegs: [[-0.21, 0.56, 0.12], [0.21, 0.56, 0.12]], tuck: 0.25,
    exhaust: [[0.22, 1.02, 0.86]],
  },
  cruiser: {
    fr: 0.35, rr: 0.35, fw: 0.13, rw: 0.18, fz: -0.96, rz: 0.72, head: [0, 1.0, -0.56],
    seat: [0, 0.9, 0.24], grips: [[-0.42, 1.26, -0.3], [0.42, 1.26, -0.3]], pegs: [[-0.3, 0.44, -0.4], [0.3, 0.44, -0.4]], tuck: -0.08,
    exhaust: [[0.26, 0.4, 0.98], [0.26, 0.52, 0.94]],
  },
  cop: {
    fr: 0.35, rr: 0.35, fw: 0.12, rw: 0.16, fz: -0.9, rz: 0.72, head: [0, 1.02, -0.55],
    seat: [0, 0.98, 0.22], grips: [[-0.38, 1.2, -0.38], [0.38, 1.2, -0.38]], pegs: [[-0.26, 0.48, -0.12], [0.26, 0.48, -0.12]], tuck: 0.05,
    exhaust: [[0.26, 0.45, 0.9]],
  },
};

const FLAME_MAT = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.7, 1.6, 4), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
const FLAME_CORE = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3, 3.5), transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });

export class BikeModel {
  constructor({ style = 'naked', color = 0xffc629, accent = 0x16181c, rider = {}, cop = false, noRider = false }) {
    this.style = cop ? 'cop' : style;
    const spec = SPEC[this.style];
    this.spec = spec;
    this.group = new THREE.Group();
    this.group.rotation.order = 'YXZ';
    this.body = new THREE.Group();
    this.group.add(this.body);

    const body = new THREE.Group();
    const bodyMat = paint(cop ? 0xf4f5f7 : color);
    const accentMat = paint(cop ? 0x1b2f6e : accent);
    this.tail = tailGlow();
    const ctx = { bodyMat, accentMat, spec, tail: this.tail };
    BUILDERS[this.style](body, ctx);
    bake(body);
    this.body.add(body);

    // 车轮
    this.wheels = [];
    for (const [z, r, w] of [[spec.fz, spec.fr, spec.fw], [spec.rz, spec.rr, spec.rw]]) {
      const wheel = buildWheel(r, w, this.style, accentMat, bodyMat, z < 0);
      wheel.position.set(0, r, z);
      this.group.add(wheel);
      this.wheels.push({ obj: wheel, r });
    }

    // 警灯（不烘焙，需要闪烁）
    if (cop) {
      this.copLights = [];
      const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.3, 0.2) });
      const blue = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.8, 5) });
      const off = new THREE.MeshStandardMaterial({ color: 0x333a44, roughness: 0.3 });
      for (const [x, mat] of [[-0.14, red], [0.14, blue]]) {
        const m = mesh(new THREE.BoxGeometry(0.16, 0.12, 0.14), mat, x, 1.52, 0.72);
        const f = mesh(new THREE.BoxGeometry(0.08, 0.08, 0.05), mat, x * 1.4, 1.02, -0.98);
        this.group.add(m, f);
        this.copLights.push({ m, f, on: mat, off });
      }
    }

    // 氮气火焰
    this.flames = [];
    for (const ex of spec.exhaust) {
      const g = new THREE.Group();
      g.position.set(...ex);
      const outer = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.9, 10, 1, true), FLAME_MAT);
      outer.rotation.x = Math.PI / 2;
      outer.position.z = 0.45;
      const core = new THREE.Mesh(new THREE.ConeGeometry(0.045, 0.5, 8, 1, true), FLAME_CORE);
      core.rotation.x = Math.PI / 2;
      core.position.z = 0.25;
      g.add(outer, core);
      g.visible = false;
      this.group.add(g);
      this.flames.push(g);
    }

    this.anchors = { seat: spec.seat, grips: spec.grips, pegs: spec.pegs, tuck: spec.tuck };
    if (!noRider) {
      this.rider = new Rider({ ...rider, cop });
      this.group.add(this.rider.root);
      this.rider.updateRide(0.016, this.anchors, 0);
    }
    this.group.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial) o.castShadow = true; });
  }

  // 每帧：轮子滚动、火焰闪烁、刹车灯、警灯
  animate(dt, speed, time, { nitro = false, brake = false } = {}) {
    for (const w of this.wheels) w.obj.rotation.x -= (speed * dt) / w.r;
    for (const f of this.flames) {
      f.visible = nitro;
      if (nitro) {
        const k = 0.75 + Math.random() * 0.5;
        f.scale.set(k, k, 0.8 + Math.random() * 0.7);
      }
    }
    this.tail.color.setRGB(brake ? 4.5 : 1.6, brake ? 0.25 : 0.1, brake ? 0.15 : 0.08);
    if (this.copLights) {
      const phase = Math.floor(time * 7) % 4;
      this.copLights.forEach((l, i) => {
        const on = i === 0 ? phase < 2 : phase >= 2;
        l.m.material = on ? l.on : l.off;
        l.f.material = on ? l.on : l.off;
      });
    }
  }

  updateRider(dt, lean, extra) {
    if (this.rider && this.rider.root.parent === this.group) this.rider.updateRide(dt, this.anchors, lean, extra);
  }

  exhaustWorld(i, out) {
    out.set(...this.spec.exhaust[i % this.spec.exhaust.length]);
    out.z += 0.1;
    return this.group.localToWorld(out);
  }

  headlightWorld(out) {
    out.set(0, 0.95, -1.0);
    return this.group.localToWorld(out);
  }

  dispose() {
    this.group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    // 摔车时车手可能不在车上，单独释放
    if (this.rider && this.rider.root.parent !== this.group) this.rider.root.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    this.tail.dispose();
  }
}

// ---------------------------------------------------------------- 车轮

function buildWheel(R, W, style, accentMat, bodyMat, front) {
  const g = new THREE.Group();
  const th = 0.074;
  const torus = new THREE.TorusGeometry(R - th, th, 12, 36);
  torus.rotateY(Math.PI / 2);
  const tire = new THREE.Mesh(torus, MAT.tire);
  tire.scale.x = W / (th * 2);
  g.add(tire);
  const rimR = R - th * 1.9;
  const rimMat = style === 'sport' || style === 'super' ? accentMat : style === 'ev' ? MAT.carbon : style === 'dirt' ? MAT.steel : style === 'cruiser' || style === 'cop' ? MAT.chrome : MAT.darkMetal;
  const rimG = new THREE.TorusGeometry(rimR, 0.022, 6, 32);
  rimG.rotateY(Math.PI / 2);
  const rim = new THREE.Mesh(rimG, rimMat);
  rim.scale.x = W / 0.06;
  g.add(rim);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, W * 0.9, 12), MAT.steel);
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  if (style === 'dirt' || style === 'cruiser' || style === 'cop') {
    // 钢丝辐条
    for (let i = 0; i < 18; i += 1) {
      const a = (i / 18) * Math.PI * 2;
      const side = i % 2 ? 1 : -1;
      g.add(cylBetween([side * W * 0.3, Math.cos(a + 0.2) * 0.05, Math.sin(a + 0.2) * 0.05], [0, Math.cos(a) * rimR, Math.sin(a) * rimR], 0.005, 0.005, 4, MAT.chrome));
    }
  } else if (style === 'ev') {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(rimR, rimR, W * 0.5, 28), MAT.carbon);
    disc.rotation.z = Math.PI / 2;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(rimR * 0.6, 0.012, 6, 28), MAT.cyanGlow);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = W * 0.26;
    const ring2 = ring.clone();
    ring2.position.x = -W * 0.26;
    g.add(disc, ring, ring2);
  } else {
    // 铸造辐条（Y 形）
    for (let i = 0; i < 5; i += 1) {
      const a = (i / 5) * Math.PI * 2;
      for (const o of [-0.13, 0.13]) {
        g.add(cylBetween([0, Math.cos(a) * 0.05, Math.sin(a) * 0.05], [0, Math.cos(a + o) * rimR, Math.sin(a + o) * rimR], 0.014, 0.01, 5, rimMat));
      }
    }
  }
  // 刹车盘 + 卡钳
  const discR = R * 0.5;
  const sides = front && style !== 'dirt' && style !== 'cruiser' ? [-1, 1] : [1];
  for (const s of sides) {
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(discR, discR, 0.012, 28), MAT.darkMetal);
    disc.rotation.z = Math.PI / 2;
    disc.position.x = s * (W * 0.5 + 0.015);
    g.add(disc);
  }
  bake(g);
  // 卡钳不随轮转：由外部静态放置
  return g;
}

// ---------------------------------------------------------------- 通用部件

function forks(body, spec, upperMat, lowerMat, r = 0.028, spread = 0.11) {
  const [hx, hy, hz] = spec.head;
  const ay = spec.fr;
  const az = spec.fz;
  for (const s of [-1, 1]) {
    const top = [s * spread, hy + 0.04, hz];
    const bot = [s * spread, ay, az];
    const mid = [s * spread, hy + (ay - hy) * 0.45, hz + (az - hz) * 0.45];
    body.add(cylBetween(top, mid, r, r, 10, upperMat));
    body.add(cylBetween(mid, bot, r * 1.25, r * 1.25, 10, lowerMat));
    // 卡钳
    body.add(mesh(new THREE.BoxGeometry(0.05, 0.12, 0.08), MAT.red, s * (spread + 0.02), ay + 0.12, az + 0.14));
  }
  body.add(mesh(new THREE.BoxGeometry(spread * 2 + 0.1, 0.05, 0.1), MAT.darkMetal, hx, hy + 0.02, hz));
  body.add(mesh(new THREE.BoxGeometry(spread * 2 + 0.08, 0.05, 0.09), MAT.darkMetal, hx, hy - 0.14, hz - 0.05));
  put(body, mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 8), MAT.steel, 0, ay, az)).rotation.z = Math.PI / 2;
}

function handlebar(body, spec, mat = MAT.darkMetal, riser = 0) {
  const [gl, gr] = spec.grips;
  const [hx, hy, hz] = spec.head;
  const cy = Math.min(gl[1], hy + 0.06);
  if (riser > 0) body.add(cylBetween([0, hy, hz], [0, cy + 0.02, hz + 0.04], 0.022, 0.022, 8, MAT.chrome));
  body.add(tube([[gl[0] - 0.04, gl[1], gl[2]], [gl[0] * 0.5, (gl[1] + cy) / 2, (gl[2] + hz) / 2], [0, cy, hz + 0.02], [gr[0] * 0.5, (gr[1] + cy) / 2, (gr[2] + hz) / 2], [gr[0] + 0.04, gr[1], gr[2]]], 0.017, mat, 24, 6));
  for (const g of [gl, gr]) {
    const grip = cylBetween([g[0] * 0.82, g[1], g[2]], [g[0] * 1.14, g[1], g[2]], 0.024, 0.024, 8, MAT.black);
    body.add(grip);
  }
}

function mirrors(body, spec, y = 0.2) {
  for (const g of spec.grips) {
    const base = [g[0] * 0.78, g[1] + 0.02, g[2] + 0.02];
    const top = [g[0] * 0.95, g[1] + y, g[2] - 0.02];
    body.add(cylBetween(base, top, 0.008, 0.008, 5, MAT.darkMetal));
    const m = mesh(new THREE.SphereGeometry(0.055, 10, 6), MAT.black, top[0], top[1] + 0.02, top[2]);
    m.scale.set(1.3, 0.8, 0.35);
    body.add(m);
  }
}

function pegs(body, spec) {
  for (const p of spec.pegs) {
    const s = Math.sign(p[0]);
    body.add(cylBetween([p[0] - s * 0.1, p[1], p[2]], [p[0] + s * 0.04, p[1], p[2]], 0.018, 0.018, 6, MAT.darkMetal));
  }
}

function swingarm(body, spec, mat = MAT.darkMetal, pivot = [0.13, 0.55, 0.18], r = 0.035) {
  for (const s of [-1, 1]) {
    body.add(cylBetween([s * pivot[0], pivot[1], pivot[2]], [s * 0.12, spec.rr, spec.rz], r, r * 0.8, 8, mat));
  }
  put(body, mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.34, 8), MAT.steel, 0, spec.rr, spec.rz)).rotation.z = Math.PI / 2;
  body.add(mesh(new THREE.BoxGeometry(0.05, 0.1, 0.1), MAT.darkMetal, 0.13, spec.rr + 0.1, spec.rz - 0.1));
  // 链条罩
  body.add(cylBetween([0.1, pivot[1] - 0.02, pivot[2]], [0.1, spec.rr + 0.04, spec.rz], 0.03, 0.03, 6, MAT.black));
}

function engineBlock(body, y = 0.58, z = -0.06, finColor = 0x6b7078) {
  const finMat = new THREE.MeshStandardMaterial({ color: finColor, roughness: 0.4, metalness: 0.8 });
  const crank = mesh(new THREE.BoxGeometry(0.34, 0.3, 0.46), MAT.darkMetal, 0, y, z);
  body.add(crank);
  for (const s of [-1, 1]) {
    const cover = mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.05, 18), MAT.chrome, s * 0.18, y - 0.02, z + 0.04);
    cover.rotation.z = Math.PI / 2;
    body.add(cover);
  }
  const block = mesh(new THREE.BoxGeometry(0.3, 0.28, 0.26), MAT.darkMetal, 0, y + 0.26, z - 0.18);
  block.rotation.x = -0.35;
  body.add(block);
  for (let i = 0; i < 5; i += 1) {
    const fin = mesh(new THREE.BoxGeometry(0.36, 0.014, 0.3), finMat, 0, y + 0.16 + i * 0.05, z - 0.14 - i * 0.018);
    fin.rotation.x = -0.35;
    body.add(fin);
  }
}

function headlightRound(body, z, y, r = 0.1, chrome = false) {
  const housing = mesh(new THREE.CylinderGeometry(r, r * 0.8, 0.14, 18), chrome ? MAT.chrome : MAT.black, 0, y, z);
  housing.rotation.x = Math.PI / 2;
  body.add(housing);
  const lens = mesh(new THREE.CircleGeometry(r * 0.88, 18), MAT.headGlow, 0, y, z - 0.072);
  lens.rotation.y = Math.PI;
  body.add(lens);
}

function tailLight(body, ctx, x, y, z, w = 0.14) {
  body.add(mesh(new THREE.BoxGeometry(w, 0.05, 0.04), ctx.tail, x, y, z));
}

function fenderArc(body, R, W, mat, z, y, from = -0.35, arc = 2.0) {
  const g = new THREE.TorusGeometry(R, 0.03, 4, 18, arc);
  g.rotateY(Math.PI / 2);
  const m = new THREE.Mesh(g, mat);
  m.scale.x = W / 0.06;
  m.position.set(0, y, z);
  m.rotation.x = from;
  body.add(m);
  return m;
}

// ---------------------------------------------------------------- 各车型

const BUILDERS = {
  naked(body, { bodyMat, accentMat, spec, tail }) {
    forks(body, spec, MAT.darkMetal, MAT.chrome);
    handlebar(body, spec);
    mirrors(body, spec);
    pegs(body, spec);
    swingarm(body, spec);
    engineBlock(body);
    // 油箱
    body.add(new THREE.Mesh(sideExtrude([[-0.54, 0.98], [-0.42, 1.12], [-0.12, 1.16], [0.12, 1.08], [0.18, 0.94], [0.04, 0.86], [-0.32, 0.86], [-0.52, 0.9]], 0.46, 0.06), bodyMat));
    // 侧盖 + 尾段
    body.add(new THREE.Mesh(sideExtrude([[0.1, 0.96], [0.45, 1.01], [0.84, 1.08], [0.88, 1.01], [0.5, 0.88], [0.14, 0.85]], 0.3, 0.04), accentMat));
    // 座垫
    body.add(new THREE.Mesh(sideExtrude([[0.04, 1.03], [0.3, 1.04], [0.62, 1.1], [0.66, 1.05], [0.4, 0.98], [0.07, 0.97]], 0.3, 0.035), MAT.seat));
    // 车架（格栅钢管）
    for (const s of [-1, 1]) {
      body.add(tube([[s * 0.07, spec.head[1] - 0.02, spec.head[2]], [s * 0.15, 0.92, -0.12], [s * 0.14, 0.6, 0.2]], 0.022, accentMat, 16, 6));
      body.add(tube([[s * 0.13, 0.74, 0.16], [s * 0.1, 0.96, 0.7]], 0.016, MAT.darkMetal, 8, 6));
    }
    // 水箱
    const rad = mesh(new THREE.BoxGeometry(0.4, 0.3, 0.05), MAT.black, 0, 0.82, -0.46);
    rad.rotation.x = 0.2;
    body.add(rad);
    // 后减震
    body.add(cylBetween([0, 0.95, 0.12], [0, 0.56, 0.42], 0.03, 0.03, 8, MAT.gold));
    // 排气
    body.add(tube([[0.06, 0.72, -0.36], [0.1, 0.36, -0.22], [0.18, 0.34, 0.18], [0.23, 0.52, 0.48]], 0.03, MAT.chrome, 24, 8));
    body.add(cylBetween([0.23, 0.5, 0.44], [0.26, 0.64, 0.84], 0.07, 0.06, 14, MAT.chrome));
    // 灯 / 仪表 / 挡泥板 / 牌照
    headlightRound(body, -0.66, 0.94, 0.1);
    body.add(mesh(new THREE.BoxGeometry(0.16, 0.08, 0.1), MAT.black, 0, 1.12, -0.54));
    fenderArc(body, spec.fr + 0.05, 0.12, bodyMat, spec.fz, spec.fr, 0.25, 1.6);
    const plate = mesh(new THREE.BoxGeometry(0.2, 0.14, 0.01), MAT.plate, 0, 0.84, 0.98);
    plate.rotation.x = -0.4;
    body.add(plate);
    body.add(cylBetween([0, 1.0, 0.82], [0, 0.86, 0.96], 0.015, 0.015, 5, MAT.black));
    tailLight(body, { tail }, 0, 1.03, 0.88);
  },

  sport(body, ctx) {
    const { bodyMat, accentMat, spec, tail } = ctx;
    forks(body, spec, MAT.black, MAT.gold, 0.027, 0.1);
    handlebar(body, spec, MAT.darkMetal);
    pegs(body, spec);
    swingarm(body, spec, MAT.steel, [0.13, 0.55, 0.16], 0.045);
    engineBlock(body, 0.52, -0.08);
    // 上整流罩（车头）
    body.add(new THREE.Mesh(sideExtrude([[-0.97, 0.84], [-0.91, 0.98], [-0.73, 1.12], [-0.52, 1.2], [-0.42, 1.06], [-0.46, 0.9], [-0.6, 0.8], [-0.84, 0.76]], 0.48, 0.06), bodyMat));
    // 风挡
    body.add(new THREE.Mesh(sideExtrude([[-0.74, 1.13], [-0.56, 1.3], [-0.46, 1.26], [-0.52, 1.19]], 0.34, 0.02), MAT.smoke));
    // 侧整流罩 + 下导流
    body.add(new THREE.Mesh(sideExtrude([[-0.5, 0.84], [-0.36, 0.97], [-0.1, 0.99], [0.05, 0.8], [0.02, 0.42], [-0.2, 0.28], [-0.37, 0.4], [-0.42, 0.66]], 0.46, 0.05), bodyMat));
    // 侧面彩条
    body.add(new THREE.Mesh(sideExtrude([[-0.44, 0.72], [-0.2, 0.88], [0.02, 0.86], [0.0, 0.78], [-0.22, 0.78], [-0.42, 0.64]], 0.475, 0.01, false), accentMat));
    // 油箱
    body.add(new THREE.Mesh(sideExtrude([[-0.46, 1.02], [-0.3, 1.15], [-0.02, 1.13], [0.12, 1.03], [0.1, 0.9], [-0.4, 0.88]], 0.44, 0.05), bodyMat));
    // 座垫
    body.add(new THREE.Mesh(sideExtrude([[0.06, 1.03], [0.38, 1.04], [0.42, 0.98], [0.1, 0.95]], 0.28, 0.03), MAT.seat));
    // 尖尾
    body.add(new THREE.Mesh(sideExtrude([[0.1, 0.96], [0.45, 1.06], [0.92, 1.2], [0.95, 1.13], [0.5, 0.9], [0.14, 0.86]], 0.3, 0.04), bodyMat));
    body.add(new THREE.Mesh(sideExtrude([[0.42, 1.06], [0.7, 1.14], [0.72, 1.1], [0.44, 1.02]], 0.31, 0.01, false), accentMat));
    // 双眼大灯
    for (const s of [-1, 1]) {
      const l = mesh(new THREE.BoxGeometry(0.12, 0.05, 0.04), MAT.headGlow, s * 0.1, 0.88, -0.95);
      l.rotation.set(0.3, 0, s * 0.3);
      body.add(l);
    }
    // 后视镜（整流罩上）
    for (const s of [-1, 1]) {
      const m = mesh(new THREE.SphereGeometry(0.05, 10, 6), MAT.black, s * 0.3, 1.1, -0.62);
      m.scale.set(1.5, 0.8, 0.5);
      body.add(m);
      body.add(cylBetween([s * 0.22, 1.08, -0.6], [s * 0.3, 1.1, -0.62], 0.01, 0.01, 4, MAT.black));
    }
    // 排气（侧挂短管）
    body.add(tube([[0.05, 0.5, -0.4], [0.12, 0.28, -0.1], [0.2, 0.36, 0.3]], 0.032, MAT.titanium, 16, 8));
    body.add(cylBetween([0.2, 0.44, 0.38], [0.25, 0.63, 0.8], 0.075, 0.065, 8, MAT.titanium));
    put(body, mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 10), MAT.black, 0.25, 0.63, 0.81)).rotation.x = Math.PI / 2 - 0.4;
    fenderArc(body, spec.fr + 0.04, 0.12, bodyMat, spec.fz, spec.fr, -0.2, 1.6);
    body.add(cylBetween([0, 0.98, 0.16], [0, 0.58, 0.4], 0.028, 0.028, 8, MAT.gold));
    tailLight(body, { tail }, 0, 1.15, 0.9, 0.12);
    const plate = mesh(new THREE.BoxGeometry(0.18, 0.12, 0.01), MAT.plate, 0, 0.82, 1.02);
    plate.rotation.x = -0.5;
    body.add(plate, cylBetween([0, 0.98, 0.86], [0, 0.86, 1.0], 0.012, 0.012, 5, MAT.black));
  },

  super(body, ctx) {
    BUILDERS.sport(body, ctx);
    const { accentMat } = ctx;
    // 碳纤维定风翼
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(sideExtrude([[-0.84, 0.86], [-0.7, 0.9], [-0.62, 0.86], [-0.8, 0.83]], 0.08, 0.01), MAT.carbon);
      w.position.x = s * 0.3;
      w.rotation.z = s * -0.25;
      body.add(w);
      const w2 = w.clone();
      w2.position.y -= 0.08;
      body.add(w2);
    }
    // 尾下双出排气
    for (const s of [-1, 1]) body.add(cylBetween([s * 0.09, 0.95, 0.55], [s * 0.09, 1.02, 0.9], 0.045, 0.045, 10, MAT.titanium));
    body.add(new THREE.Mesh(sideExtrude([[-0.9, 0.9], [-0.7, 1.08], [-0.66, 1.05], [-0.86, 0.88]], 0.51, 0.005, false), accentMat));
  },

  ev(body, { bodyMat, accentMat, spec, tail }) {
    forks(body, spec, MAT.carbon, MAT.steel, 0.028, 0.1);
    handlebar(body, spec, MAT.carbon);
    pegs(body, spec);
    swingarm(body, spec, MAT.carbon, [0.13, 0.52, 0.12], 0.05);
    // 一体式流线车壳
    body.add(new THREE.Mesh(sideExtrude([[-0.98, 0.8], [-0.84, 1.0], [-0.5, 1.16], [0.0, 1.1], [0.45, 1.1], [0.95, 1.12], [1.0, 1.04], [0.45, 0.84], [-0.1, 0.52], [-0.38, 0.52], [-0.5, 0.76], [-0.8, 0.74]], 0.48, 0.07), bodyMat));
    // 电池包
    body.add(mesh(new THREE.BoxGeometry(0.4, 0.34, 0.7), MAT.carbon, 0, 0.5, -0.1));
    // 发光饰条
    for (const s of [-1, 1]) {
      const strip = mesh(new THREE.BoxGeometry(0.02, 0.025, 1.3), MAT.cyanGlow, s * 0.245, 0.9, -0.05);
      strip.rotation.x = 0.1;
      body.add(strip);
    }
    body.add(new THREE.Mesh(sideExtrude([[-0.72, 1.1], [-0.52, 1.28], [-0.44, 1.24], [-0.52, 1.15]], 0.34, 0.02), MAT.smoke));
    body.add(new THREE.Mesh(sideExtrude([[0.05, 1.12], [0.4, 1.13], [0.42, 1.08], [0.08, 1.07]], 0.28, 0.03), MAT.seat));
    body.add(mesh(new THREE.BoxGeometry(0.36, 0.03, 0.03), MAT.headGlow, 0, 0.92, -0.98));
    tailLight(body, { tail }, 0, 1.08, 1.0, 0.3);
    // 尾部推进环（氮气喷口）
    const ring = mesh(new THREE.TorusGeometry(0.07, 0.015, 6, 20), MAT.cyanGlow, 0, 0.78, 0.94);
    body.add(ring);
    body.add(cylBetween([0, 0.98, 0.12], [0, 0.58, 0.4], 0.03, 0.03, 8, accentMat));
    fenderArc(body, spec.fr + 0.04, 0.12, MAT.carbon, spec.fz, spec.fr, -0.2, 1.6);
  },

  dirt(body, { bodyMat, accentMat, spec, tail }) {
    forks(body, spec, MAT.gold, MAT.black, 0.03, 0.1);
    handlebar(body, spec, MAT.steel, 0.1);
    body.add(mesh(new THREE.BoxGeometry(0.3, 0.05, 0.05), MAT.black, 0, spec.grips[0][1] + 0.02, spec.grips[0][2] + 0.03));
    pegs(body, spec);
    swingarm(body, spec, MAT.steel, [0.12, 0.6, 0.12], 0.035);
    engineBlock(body, 0.56, -0.04, 0x9aa0a8);
    for (const s of [-1, 1]) body.add(tube([[s * 0.06, spec.head[1] - 0.04, spec.head[2]], [s * 0.1, 0.95, -0.2], [s * 0.1, 0.35, -0.2], [s * 0.1, 0.4, 0.15], [s * 0.1, 0.9, 0.2]], 0.02, MAT.steel, 24, 6));
    // 高位前挡泥
    body.add(new THREE.Mesh(sideExtrude([[-1.02, 1.0], [-0.72, 1.05], [-0.45, 1.0], [-0.46, 0.97], [-0.72, 1.0], [-1.0, 0.97]], 0.18, 0.02), accentMat));
    // 号码牌
    const plate = mesh(new THREE.BoxGeometry(0.34, 0.3, 0.03), accentMat, 0, 1.2, -0.66);
    plate.rotation.x = 0.35;
    body.add(plate);
    put(body, mesh(new THREE.BoxGeometry(0.1, 0.05, 0.03), MAT.headGlow, 0, 1.12, -0.7)).rotation.x = 0.35;
    // 油箱护板
    body.add(new THREE.Mesh(sideExtrude([[-0.52, 1.12], [-0.28, 1.22], [0.05, 1.18], [0.1, 1.06], [-0.2, 0.94], [-0.52, 0.96]], 0.48, 0.05), bodyMat));
    // 长平座
    body.add(new THREE.Mesh(sideExtrude([[-0.12, 1.18], [0.76, 1.21], [0.79, 1.16], [-0.08, 1.11]], 0.26, 0.03), MAT.seat));
    // 侧板
    body.add(new THREE.Mesh(sideExtrude([[0.22, 1.13], [0.72, 1.18], [0.68, 1.0], [0.3, 0.96]], 0.34, 0.03), accentMat));
    // 后挡泥
    body.add(new THREE.Mesh(sideExtrude([[0.66, 1.17], [1.08, 1.24], [1.09, 1.2], [0.7, 1.11]], 0.2, 0.015), bodyMat));
    tailLight(body, { tail }, 0, 1.2, 1.04, 0.08);
    // 高位排气
    body.add(tube([[0.05, 0.74, -0.34], [0.16, 0.52, -0.3], [0.18, 0.72, 0.05], [0.2, 0.95, 0.4]], 0.028, MAT.steel, 24, 8));
    body.add(cylBetween([0.2, 0.93, 0.36], [0.22, 1.02, 0.86], 0.06, 0.055, 12, MAT.steel));
    body.add(cylBetween([0, 1.1, 0.12], [0, 0.6, 0.38], 0.032, 0.032, 8, accentMat));
    body.add(mesh(new THREE.BoxGeometry(0.3, 0.05, 0.5), MAT.steel, 0, 0.3, -0.08));
  },

  cruiser(body, { bodyMat, accentMat, spec, tail }) {
    forks(body, spec, MAT.chrome, MAT.chrome, 0.032, 0.13);
    handlebar(body, spec, MAT.chrome, 0.2);
    mirrors(body, spec, 0.16);
    // 前伸踏板 + 操纵杆
    for (const p of spec.pegs) {
      const s = Math.sign(p[0]);
      body.add(cylBetween([p[0] - s * 0.1, p[1], p[2]], [p[0] + s * 0.06, p[1], p[2]], 0.025, 0.025, 8, MAT.chrome));
      body.add(cylBetween([s * 0.16, 0.45, -0.1], [p[0], p[1], p[2]], 0.015, 0.015, 6, MAT.chrome));
    }
    swingarm(body, spec, MAT.chrome, [0.14, 0.45, 0.16], 0.032);
    // V 型双缸
    body.add(mesh(new THREE.BoxGeometry(0.34, 0.26, 0.5), MAT.chrome, 0, 0.42, 0.0));
    for (const [z, a] of [[-0.14, 0.42], [0.14, -0.42]]) {
      const cyl = mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.36, 14), MAT.black, 0, 0.66, z + Math.sin(-a) * 0.05);
      cyl.rotation.x = -a;
      body.add(cyl);
      for (let i = 0; i < 6; i += 1) {
        const fin = mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.012, 14), MAT.steel, 0, 0.56 + i * 0.045, z - Math.sin(a) * (i * 0.045));
        fin.rotation.x = -a;
        body.add(fin);
      }
      const headc = mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.08, 14), MAT.chrome, 0, 0.84, z - Math.sin(a) * 0.2);
      headc.rotation.x = -a;
      body.add(headc);
    }
    put(body, mesh(new THREE.SphereGeometry(0.12, 14, 10), MAT.chrome, 0.19, 0.44, 0.08)).scale.set(0.4, 1, 1);
    // 水滴油箱
    body.add(new THREE.Mesh(sideExtrude([[-0.56, 0.96], [-0.36, 1.1], [-0.05, 1.1], [0.14, 0.99], [0.06, 0.88], [-0.5, 0.86]], 0.42, 0.07), bodyMat));
    body.add(new THREE.Mesh(sideExtrude([[-0.4, 1.0], [-0.1, 1.05], [0.02, 0.98], [-0.35, 0.95]], 0.43, 0.005, false), accentMat));
    // 阶梯座
    body.add(new THREE.Mesh(sideExtrude([[0.04, 0.86], [0.3, 0.84], [0.52, 0.95], [0.64, 0.97], [0.62, 0.89], [0.3, 0.74], [0.07, 0.77]], 0.38, 0.05), MAT.seat));
    // 深挡泥板
    fenderArc(body, spec.rr + 0.06, 0.26, bodyMat, spec.rz, spec.rr, 1.1, 2.3);
    fenderArc(body, spec.fr + 0.06, 0.2, bodyMat, spec.fz, spec.fr, -0.6, 2.2);
    // 马鞍包
    for (const s of [-1, 1]) {
      const bag = new THREE.Mesh(sideExtrude([[0.38, 0.86], [0.86, 0.86], [0.9, 0.6], [0.8, 0.48], [0.42, 0.48]], 0.18, 0.04), MAT.leather);
      bag.position.x = s * 0.3;
      body.add(bag);
      body.add(mesh(new THREE.BoxGeometry(0.02, 0.1, 0.06), MAT.chrome, s * 0.4, 0.72, 0.62));
    }
    // 双排气（右侧）
    for (const [y0, y1] of [[0.62, 0.4], [0.75, 0.52]]) {
      body.add(tube([[0.1, y0, -0.2], [0.22, y1, 0.0], [0.25, y1, 0.5]], 0.03, MAT.chrome, 16, 8));
      body.add(cylBetween([0.25, y1, 0.45], [0.26, y1 - 0.01, 0.96], 0.05, 0.055, 12, MAT.chrome));
    }
    headlightRound(body, -0.74, 0.96, 0.13, true);
    for (const s of [-1, 1]) {
      const sig = mesh(new THREE.SphereGeometry(0.035, 8, 6), MAT.amberGlow, s * 0.22, 0.93, -0.7);
      body.add(sig);
    }
    // 靠背
    body.add(tube([[-0.14, 0.95, 0.66], [-0.12, 1.3, 0.74], [0.12, 1.3, 0.74], [0.14, 0.95, 0.66]], 0.016, MAT.chrome, 16, 6));
    tailLight(body, { tail }, 0, 0.98, 1.02, 0.16);
  },

  cop(body, { bodyMat, accentMat, spec, tail }) {
    forks(body, spec, MAT.chrome, MAT.chrome, 0.03, 0.12);
    handlebar(body, spec, MAT.black, 0.12);
    pegs(body, spec);
    swingarm(body, spec, MAT.darkMetal, [0.14, 0.48, 0.16], 0.035);
    engineBlock(body, 0.5, -0.06);
    // 蝙蝠翼前罩 + 高风挡
    body.add(new THREE.Mesh(sideExtrude([[-0.82, 0.74], [-0.76, 1.02], [-0.6, 1.14], [-0.44, 1.06], [-0.5, 0.8], [-0.66, 0.66]], 0.7, 0.06), bodyMat));
    body.add(new THREE.Mesh(sideExtrude([[-0.66, 1.12], [-0.5, 1.48], [-0.44, 1.46], [-0.54, 1.1]], 0.58, 0.02), MAT.glass));
    body.add(new THREE.Mesh(sideExtrude([[-0.8, 0.84], [-0.5, 0.9], [-0.5, 0.86], [-0.8, 0.8]], 0.71, 0.005, false), accentMat));
    // 油箱 + 座
    body.add(new THREE.Mesh(sideExtrude([[-0.48, 1.0], [-0.3, 1.12], [0.0, 1.1], [0.1, 0.98], [-0.42, 0.9]], 0.44, 0.06), bodyMat));
    body.add(new THREE.Mesh(sideExtrude([[0.04, 0.95], [0.4, 0.95], [0.5, 1.02], [0.56, 0.96], [0.4, 0.86], [0.06, 0.86]], 0.36, 0.05), MAT.seat));
    // 警用边箱（带 POLICE 字样）
    const decal = policeDecal();
    for (const s of [-1, 1]) {
      const box = mesh(new THREE.BoxGeometry(0.2, 0.36, 0.52), bodyMat, s * 0.34, 0.72, 0.62);
      body.add(box);
      const d = mesh(new THREE.PlaneGeometry(0.46, 0.14), decal, s * 0.442, 0.74, 0.62);
      d.rotation.y = s * Math.PI / 2;
      d.userData.keep = true;
      body.add(d);
      body.add(mesh(new THREE.BoxGeometry(0.205, 0.05, 0.53), accentMat, s * 0.34, 0.6, 0.62));
    }
    // 警灯杆
    body.add(cylBetween([0, 0.98, 0.64], [0, 1.45, 0.72], 0.02, 0.02, 6, MAT.black));
    headlightRound(body, -0.84, 0.9, 0.1, true);
    fenderArc(body, spec.fr + 0.05, 0.16, bodyMat, spec.fz, spec.fr, -0.4, 2);
    fenderArc(body, spec.rr + 0.05, 0.2, bodyMat, spec.rz, spec.rr, 1.2, 2.0);
    body.add(tube([[0.08, 0.6, -0.34], [0.18, 0.38, -0.1], [0.24, 0.42, 0.4]], 0.03, MAT.chrome, 16, 8));
    body.add(cylBetween([0.24, 0.42, 0.36], [0.26, 0.45, 0.9], 0.055, 0.055, 12, MAT.chrome));
    tailLight(body, { tail }, 0, 0.98, 0.92, 0.2);
  },
};

let policeMat = null;
function policeDecal() {
  if (policeMat) return policeMat;
  const tex = canvasTexture(256, 80, (ctx, w, h) => {
    ctx.fillStyle = '#1b2f6e';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold italic 56px Impact, "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('POLICE', w / 2, h / 2 + 2);
  });
  policeMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 });
  return policeMat;
}

export { SPEC as BIKE_SPEC };

function put(parent, obj) {
  parent.add(obj);
  return obj;
}
