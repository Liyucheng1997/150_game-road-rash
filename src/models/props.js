import * as THREE from 'three';
import { Parts, canvasTexture } from './parts.js';
import { mulberry32 } from '../core/util.js';
import { broadTree, pineTree, palmTree, bushPlant, deadTree } from './flora.js';
import { buildingMaterial } from '../gfx/building.js';
import { rocks, mesaRock, saguaroPlant, neonSign, neonWide, holoAd, roofJunk, NEON_N } from './props2.js';

// 路边物件工厂：每种物件若干变体，全部烘焙为顶点色网格，供 InstancedMesh 批量绘制。
// 约定：物件原点在地面，正面朝 +z（朝向驶来的玩家）。

const pick = (rnd, arr) => arr[Math.floor(rnd() * arr.length)];

const WOOD = 0x6b4a2e;
const DARK = 0x2a2d33;
const METAL = 0x8d939b;

// ---------------------------------------------------------------- 植物

function barrelCactus(rnd) {
  const P = new Parts();
  for (let i = 0; i < 3; i += 1) {
    const r = 0.3 + rnd() * 0.25;
    P.sphere(r, 9, 6, 0x5a8540, (rnd() - 0.5) * 1.2, r * 0.8, (rnd() - 0.5) * 1.2, { s: [1, 1.3, 1] });
    P.sphere(0.08, 5, 4, pick(rnd, [0xff5a8a, 0xffd23a]), (rnd() - 0.5) * 0.4, r * 1.9, 0);
  }
  return P;
}

// ---------------------------------------------------------------- 建筑

// 双坡屋顶：沿 x 方向的人字顶，带出檐与山墙
function gable(P, W, D, H, rise, color, wall, over = 0.45) {
  const sh = new THREE.Shape();
  const hd = D / 2 + over;
  const t = 0.16;
  sh.moveTo(-hd, 0); sh.lineTo(0, rise); sh.lineTo(hd, 0); sh.lineTo(hd, t); sh.lineTo(0, rise + t * 1.5); sh.lineTo(-hd, t); sh.lineTo(-hd, 0);
  const g = new THREE.ExtrudeGeometry(sh, { depth: W + over * 2, bevelEnabled: false });
  g.translate(0, 0, -(W + over * 2) / 2);
  g.rotateY(Math.PI / 2);
  P.add(g, color, { p: [0, H - 0.1, 0], shade: 0.05 });
  const tri = new THREE.Shape();
  tri.moveTo(-D / 2, 0); tri.lineTo(0, rise * 0.96); tri.lineTo(D / 2, 0);
  const w = new THREE.ExtrudeGeometry(tri, { depth: W, bevelEnabled: false });
  w.translate(0, 0, -W / 2);
  w.rotateY(Math.PI / 2);
  P.add(w, wall, { p: [0, H - 0.1, 0] });
}

function house(rnd, v) {
  const P = new Parts();
  const wall = pick(rnd, [0xe8dcc6, 0xb9a68a, 0xa8b6bd, 0xc9ab9c, 0xe6e0d0]);
  const W = 7.5 + rnd() * 3;
  const D = 6 + rnd() * 1.6;
  const H = 3.3 + rnd() * 0.8;
  P.box(W + 0.3, 0.4, D + 0.3, 0x6a6660, 0, 0.2, 0);
  P.box(W, H, D, wall, 0, H / 2, 0);
  for (let y = 0.6; y < H; y += 0.28) P.box(W + 0.05, 0.03, D + 0.05, wall, 0, y, 0);
  gable(P, W, D, H, D * 0.36, pick(rnd, [0x5e2f27, 0x3c3734, 0x33444f, 0x54402c]), wall);
  // 门廊
  P.box(W * 0.62, 0.18, 1.9, 0x7a6248, 0, 0.42, D / 2 + 0.95);
  P.box(W * 0.66, 0.14, 2.2, 0x4a4240, 0, 2.75, D / 2 + 1.0, { r: [0.12, 0, 0] });
  for (const x of [-W * 0.3, -W * 0.1, W * 0.1, W * 0.3]) P.box(0.12, 2.3, 0.12, 0xe9e5da, x, 1.6, D / 2 + 1.75);
  P.box(0.95, 2.05, 0.1, 0x5a3420, W * 0.08, 1.5, D / 2 + 0.05);
  const win = (x, y, z, ry) => {
    P.box(1.15, 1.25, 0.1, 0xe9e5da, x, y, z, { r: [0, ry, 0] });
    P.box(0.95, 1.05, 0.14, 0x1a2530, x, y, z, { r: [0, ry, 0] });
    P.box(0.05, 1.05, 0.17, 0xe9e5da, x, y, z, { r: [0, ry, 0] });
    P.box(0.95, 0.05, 0.17, 0xe9e5da, x, y, z, { r: [0, ry, 0] });
  };
  for (const x of [-W * 0.3, -W * 0.12, W * 0.32]) win(x, 1.85, D / 2 + 0.02, 0);
  for (const s of [-1, 1]) for (const z of [-D * 0.22, D * 0.2]) win(s * (W / 2 + 0.02), 1.85, z, Math.PI / 2);
  P.box(0.75, 2.2, 0.75, 0x74503e, -W * 0.28, H + D * 0.26, -D * 0.12);
  P.box(0.9, 0.16, 0.9, 0x5a4a42, -W * 0.28, H + D * 0.26 + 1.1, -D * 0.12);
  if (v === 1) {
    for (let i = -5; i <= 5; i += 1) P.box(0.09, 0.9, 0.05, 0xf2f2ee, i * 0.9, 0.45, D / 2 + 4);
    for (const y of [0.32, 0.68]) P.box(9.3, 0.07, 0.05, 0xf2f2ee, 0, y, D / 2 + 3.97);
  }
  return P;
}

function barn(rnd) {
  const P = new Parts();
  const red = 0xa8342a;
  P.box(8, 4.5, 11, red, 0, 2.25, 0, { shade: 0.03 });
  // 复斜屋顶
  const shape = new THREE.Shape();
  shape.moveTo(-4.3, 0);
  shape.lineTo(-3.2, 2.2);
  shape.lineTo(0, 3.6);
  shape.lineTo(3.2, 2.2);
  shape.lineTo(4.3, 0);
  shape.lineTo(-4.3, 0);
  const roof = new THREE.ExtrudeGeometry(shape, { depth: 11.4, bevelEnabled: false });
  roof.translate(0, 0, -5.7);
  P.add(roof, 0x4a4a4e, { p: [0, 4.5, 0], shade: 0.04 });
  P.box(8.02, 3.2, 0.1, red, 0, 6.1, 5.51, { s: [0.72, 1, 1] });
  P.box(3.2, 3.4, 0.12, 0xf2efe6, 0, 1.7, 5.52);
  P.box(2.8, 3.0, 0.14, 0x8a2a22, 0, 1.6, 5.54);
  P.box(0.16, 3.6, 0.16, 0xf2efe6, 0, 1.7, 5.62, { r: [0, 0, 0.7] });
  P.box(0.16, 3.6, 0.16, 0xf2efe6, 0, 1.7, 5.62, { r: [0, 0, -0.7] });
  // 筒仓
  P.cyl(1.8, 1.8, 9, 12, 0xc9ccd0, 6.5, 4.5, -2);
  P.sphere(1.8, 12, 6, 0x9aa0a8, 6.5, 9, -2, { s: [1, 0.7, 1] });
  return P;
}

function hayBale(rnd) {
  const P = new Parts();
  for (let i = 0; i < 2 + Math.floor(rnd() * 2); i += 1) {
    P.cyl(0.75, 0.75, 1.2, 12, 0xd8b45a, i * 1.6 - 1, 0.75, (rnd() - 0.5) * 2, { r: [0, rnd(), Math.PI / 2], shade: 0.05 });
  }
  return P;
}

function windmill() {
  const P = new Parts();
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    P.box(0.12, 9.5, 0.12, METAL, x * 0.55, 4.6, z * 0.55, { r: [z * 0.1, 0, -x * 0.1] });
  }
  for (let y = 1.5; y < 9; y += 2) P.box(1.3 - y * 0.08, 0.06, 0.06, METAL, 0, y, 0.6 - y * 0.05);
  P.box(0.5, 0.5, 1.2, 0x9aa0a8, 0, 9.4, 0.1);
  P.box(0.05, 1.2, 1.4, 0xc03a2a, 0, 9.6, -0.9);
  return P;
}

function windmillBlades() {
  const P = new Parts();
  for (let i = 0; i < 12; i += 1) {
    const a = (i / 12) * Math.PI * 2;
    P.box(0.28, 1.5, 0.03, 0xe6e8ea, Math.sin(a) * 0.95, Math.cos(a) * 0.95, 0, { r: [0, 0.35, -a] });
  }
  P.cyl(0.15, 0.15, 0.2, 8, DARK, 0, 0, 0, { r: [Math.PI / 2, 0, 0] });
  return P;
}

function beachHut(rnd, v) {
  const P = new Parts();
  const cols = [0x3fa7d6, 0xf26b5b, 0xf2c14e, 0x6fcf97];
  const c = cols[v % cols.length];
  for (const [x, z] of [[-1.3, -1.3], [1.3, -1.3], [-1.3, 1.3], [1.3, 1.3]]) P.box(0.18, 1.2, 0.18, WOOD, x, 0.6, z);
  P.box(3.2, 0.2, 3.4, 0x9a7a52, 0, 1.25, 0);
  P.box(3, 2.2, 3, c, 0, 2.45, 0, { shade: 0.03 });
  for (let i = -1; i <= 1; i += 1) P.box(0.9, 2.2, 0.04, 0xffffff, i * 1.0, 2.45, 1.52);
  P.cone(2.6, 1.3, 4, 0xf2efe6, 0, 4.2, 0, { r: [0, Math.PI / 4, 0] });
  return P;
}

function lifeguard() {
  const P = new Parts();
  for (const [x, z] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) P.box(0.14, 2.6, 0.14, 0xf2efe6, x, 1.3, z);
  P.box(2.2, 0.15, 2.2, 0xf2efe6, 0, 2.65, 0);
  P.box(2, 1.4, 2, 0xe8412c, 0, 3.4, 0);
  P.box(1.6, 0.6, 0.05, 0x2c3a48, 0, 3.6, 1.01);
  P.cone(1.7, 0.7, 4, 0xf2efe6, 0, 4.45, 0, { r: [0, Math.PI / 4, 0] });
  P.box(0.9, 0.08, 2.6, WOOD, 0, 1.3, 2, { r: [0.9, 0, 0] });
  return P;
}

function lighthouse() {
  const P = new Parts();
  for (let i = 0; i < 6; i += 1) {
    P.cyl(1.6 - i * 0.12, 1.72 - i * 0.12, 2.5, 14, i % 2 ? 0xd8392b : 0xf4f2ea, 0, 1.25 + i * 2.5, 0);
  }
  P.cyl(1.2, 1.2, 0.3, 14, DARK, 0, 15.2, 0);
  P.cyl(0.8, 0.8, 1.4, 10, 0xfff2b0, 0, 16, 0, { glow: true });
  P.cone(1.1, 1.2, 10, 0xb02a20, 0, 17.3, 0);
  return P;
}

function sailboat(rnd, v) {
  const P = new Parts();
  const hull = new THREE.CylinderGeometry(0.9, 0.5, 5.5, 6, 1);
  P.add(hull, v ? 0xf2f2f0 : 0x2c4a6e, { p: [0, 0.4, 0], r: [Math.PI / 2, 0, 0], s: [1, 1, 0.55] });
  P.box(0.1, 6.5, 0.1, 0xdddddd, 0, 3.8, 0.2);
  const sail = new THREE.BufferGeometry();
  sail.setAttribute('position', new THREE.Float32BufferAttribute([0, 0.8, 0.3, 0, 7, 0.25, 0, 0.8, 2.6], 3));
  P.add(sail, 0xfbfaf4, { p: [0.06, 0, 0] });
  const sail2 = sail.clone();
  P.add(sail2, 0xfbfaf4, { p: [0.06, 0, 0], r: [0, Math.PI, 0] });
  return P;
}

function chalet(rnd, v) {
  const P = new Parts();
  const W = 6;
  const D = 6;
  P.box(W, 1.2, D, 0x7a7a78, 0, 0.6, 0);
  P.box(W, 2.8, D, v ? 0x8a5a34 : 0x6e4526, 0, 2.6, 0, { shade: 0.04 });
  gable(P, D, W, 4.1, 2.7, 0xe9eff5, 0x5a3a24, 0.9);
  gable(P, D, W, 3.95, 2.7, 0x4a3020, 0x5a3a24, 0.95);
  P.box(1, 1.8, 0.1, 0x3a2414, 0, 2.2, D / 2 + 0.03);
  P.box(W + 0.4, 0.15, 1.2, 0x5a3a24, 0, 2.4, D / 2 + 0.6);
  for (const x of [-1.8, 1.8]) P.box(1, 1, 0.08, 0xffd98a, x, 2.8, D / 2 + 0.04, { glow: true });
  P.box(0.6, 2, 0.6, 0x6b6b6b, 1.6, 6.2, 0);
  return P;
}

// ---------------------------------------------------------------- 道路设施

function powerPole() {
  const P = new Parts();
  P.cyl(0.13, 0.17, 8.5, 7, 0x6b4a30, 0, 4.25, 0);
  P.box(2.4, 0.14, 0.14, 0x5a3e28, 0, 7.8, 0);
  for (const x of [-1, 0, 1]) P.cyl(0.05, 0.06, 0.25, 6, 0x8fb3c9, x, 8.0, 0);
  P.box(0.3, 0.45, 0.3, 0x6a6e74, 0, 6.5, 0.25);
  return P;
}

function streetLamp(rnd, v, night) {
  const P = new Parts();
  P.cyl(0.09, 0.14, 8, 8, 0x3a3e46, 0, 4, 0, { metal: true });
  P.cyl(0.25, 0.3, 0.5, 8, 0x3a3e46, 0, 0.25, 0, { metal: true });
  P.box(0.08, 0.08, 2.4, 0x3a3e46, 0, 7.9, 1.1, { metal: true });
  P.box(0.5, 0.18, 0.9, 0x2a2d33, 0, 7.85, 2.2);
  P.box(0.4, 0.06, 0.75, night ? 0xfff0c8 : 0xdde2e8, 0, 7.73, 2.2, { glow: night });
  return P;
}

function trafficLight(rnd, v, night) {
  const P = new Parts();
  P.cyl(0.09, 0.12, 5, 8, 0x2e3238, 0, 2.5, 0, { metal: true });
  P.box(0.45, 1.3, 0.35, 0x1c1e22, 0, 4.4, 0.1);
  const on = v % 3;
  [0xff2a2a, 0xffc020, 0x2aff6a].forEach((c, i) => {
    P.cyl(0.13, 0.13, 0.06, 10, i === on ? c : 0x222222, 0, 4.8 - i * 0.4, 0.29, { r: [Math.PI / 2, 0, 0], glow: i === on && night });
  });
  return P;
}

function busStop(rnd, v, night) {
  const P = new Parts();
  P.box(3.6, 0.1, 1.4, 0x2e3238, 0, 2.5, 0);
  for (const x of [-1.7, 1.7]) P.box(0.08, 2.5, 0.08, METAL, x, 1.25, -0.6);
  P.box(3.4, 1.8, 0.04, 0x8fb3c9, 0, 1.4, -0.62);
  P.box(1.1, 1.7, 0.08, night ? 0xbfe3ff : 0xdfe7f0, 1.2, 1.3, -0.55, { glow: night });
  P.box(2, 0.1, 0.4, WOOD, -0.4, 0.5, -0.35);
  return P;
}

function cityTree(rnd, v) {
  const P = new Parts();
  P.box(1.5, 0.4, 1.5, 0x5e5e62, 0, 0.2, 0);
  P.box(1.2, 0.42, 1.2, 0x2a2018, 0, 0.21, 0);
  return [...P.build(), ...broadTree(rnd, v, { city: true, tint: [0x4c6a38, 0x55703a] })];
}

function fence(rnd, v) {
  const P = new Parts();
  const c = v ? 0xf0ede4 : 0x7a5a3a;
  for (const x of [-2, 2]) P.box(0.14, 1.2, 0.14, c, x, 0.6, 0);
  P.box(4.1, 0.12, 0.08, c, 0, 0.95, 0);
  P.box(4.1, 0.12, 0.08, c, 0, 0.55, 0);
  return P;
}

function snowPole() {
  const P = new Parts();
  for (let i = 0; i < 4; i += 1) P.cyl(0.04, 0.04, 0.45, 5, i % 2 ? 0x1b1b1b : 0xff7a1a, 0, 0.225 + i * 0.45, 0);
  return P;
}

function warnSign(rnd, v) {
  const P = new Parts();
  P.cyl(0.05, 0.05, 2.6, 6, METAL, 0, 1.3, 0, { metal: true });
  P.box(1.0, 1.0, 0.05, 0xf4c21a, 0, 2.6, 0.06, { r: [0, 0, Math.PI / 4] });
  P.box(1.16, 1.16, 0.04, 0x1b1b1b, 0, 2.6, 0.03, { r: [0, 0, Math.PI / 4] });
  if (v === 0) {
    // 飞坡标志：斜坡 + 小车
    const ramp = new THREE.BufferGeometry();
    ramp.setAttribute('position', new THREE.Float32BufferAttribute([-0.4, 2.35, 0.1, 0.35, 2.35, 0.1, 0.35, 2.7, 0.1], 3));
    P.add(ramp, 0x1b1b1b);
    P.box(0.22, 0.12, 0.03, 0x1b1b1b, 0.05, 2.85, 0.1, { r: [0, 0, 0.4] });
  } else if (v === 1) {
    // 奶牛/鹿出没
    P.box(0.42, 0.2, 0.03, 0x1b1b1b, 0, 2.62, 0.1);
    P.box(0.14, 0.14, 0.03, 0x1b1b1b, -0.26, 2.72, 0.1);
    for (const x of [-0.15, 0.15]) P.box(0.05, 0.18, 0.03, 0x1b1b1b, x, 2.44, 0.1);
  } else {
    // 急弯
    P.box(0.1, 0.45, 0.03, 0x1b1b1b, -0.05, 2.5, 0.1);
    P.box(0.1, 0.3, 0.03, 0x1b1b1b, 0.05, 2.75, 0.1, { r: [0, 0, -0.9] });
  }
  return P;
}

// 弯道导向牌（黄底黑箭头），v=0 指向左、v=1 指向右
function chevron(rnd, v) {
  const P = new Parts();
  P.box(0.07, 1.1, 0.07, METAL, 0, 0.55, 0, { metal: true });
  P.box(1.1, 0.8, 0.05, 0xf4c21a, 0, 1.45, 0.02);
  const d = v === 0 ? -1 : 1;
  for (const off of [-0.22, 0.18]) {
    P.box(0.09, 0.42, 0.03, 0x121212, off + d * 0.05, 1.55, 0.06, { r: [0, 0, d * 0.75] });
    P.box(0.09, 0.42, 0.03, 0x121212, off + d * 0.05, 1.35, 0.06, { r: [0, 0, -d * 0.75] });
  }
  return P;
}

const AD_TEXTS = [
  { bg: '#e8392b', fg: '#ffffff', a: 'NITRO COLA', b: '喝了就能飞', accent: '#ffd23d' },
  { bg: '#1d2b53', fg: '#ffd23d', a: 'ROAD KING', b: '轮胎 · 抓地王者', accent: '#ffffff' },
  { bg: '#ffd23d', fg: '#1b1b1b', a: '暴力摩托', b: '血路杯 · 今夜发车', accent: '#e8392b' },
  { bg: '#15a37a', fg: '#ffffff', a: 'MAD DOG 机油', b: '引擎永不熄火', accent: '#1b1b1b' },
  { bg: '#6a2bd9', fg: '#ffffff', a: 'SUNSET MOTEL', b: '前方 5 公里', accent: '#ff9ad5' },
  { bg: '#f2f2ee', fg: '#e8392b', a: '极速保险', b: '摔车？我们赔！', accent: '#1d2b53' },
];
const adCache = [];
function adMaterial(i, night) {
  const key = `${i}-${night}`;
  if (adCache[key]) return adCache[key];
  const d = AD_TEXTS[i % AD_TEXTS.length];
  const tex = canvasTexture(512, 256, (ctx, w, h) => {
    ctx.fillStyle = d.bg;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = d.accent;
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(w * 0.45, h);
    ctx.lineTo(w * 0.3, 0);
    ctx.lineTo(0, 0);
    ctx.globalAlpha = 0.25;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = d.fg;
    ctx.font = 'italic 900 78px Impact, "Arial Black", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(d.a, w / 2, h * 0.42);
    ctx.font = 'bold 38px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = d.accent;
    ctx.fillText(d.b, w / 2, h * 0.76);
    ctx.strokeStyle = d.fg;
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);
  });
  const mat = night
    ? new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.6, 1.6, 1.6) })
    : new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 });
  adCache[key] = mat;
  return mat;
}

function billboard(rnd, v, night) {
  const P = new Parts();
  for (const x of [-2.6, 2.6]) P.box(0.25, 5.2, 0.25, 0x4a4e56, x, 2.6, -0.1, { metal: true });
  P.box(6.4, 3.4, 0.25, 0xe6e2d8, 0, 6.2, -0.1);
  P.box(6.6, 0.12, 0.8, 0x4a4e56, 0, 4.45, 0.3);
  if (night) for (const x of [-2, 0, 2]) P.box(0.25, 0.15, 0.25, 0xfff2cc, x, 4.6, 0.6, { glow: true });
  P.layer(new THREE.PlaneGeometry(6, 3), adMaterial(v, night), { p: [0, 6.2, 0.04] });
  return P;
}

// 加油站（乡村/沙漠）
function gasStation(rnd, v, night) {
  const P = new Parts();
  for (const x of [-3.5, 3.5]) for (const z of [-2, 2]) P.box(0.3, 4.2, 0.3, 0xe6e6e6, x, 2.1, z);
  P.box(9, 0.6, 6, 0xe6e6e6, 0, 4.5, 0);
  P.box(9.05, 0.3, 6.05, 0xe8392b, 0, 4.35, 0, { glow: night });
  for (const x of [-1.8, 1.8]) {
    P.box(0.7, 1.5, 0.5, 0xd0d4d8, x, 0.75, 0);
    P.box(0.6, 0.4, 0.52, 0xe8392b, x, 1.2, 0);
  }
  P.box(6, 3.2, 4, 0xd8cfc0, 0, 1.6, -6.5);
  P.box(4, 1.6, 0.08, night ? 0xfff0c8 : 0x3a4452, 0, 1.4, -4.48, { glow: night });
  P.cyl(0.14, 0.14, 7, 6, METAL, 5.5, 3.5, 2.5);
  P.box(1.8, 1.4, 0.3, 0xe8392b, 5.5, 7, 2.5, { glow: night });
  return P;
}

function skullSign() {
  const P = new Parts();
  P.box(0.12, 2, 0.12, 0x7a5a3a, 0, 1, 0);
  P.box(1.6, 0.7, 0.08, 0x9a7a52, 0, 1.8, 0.06);
  P.sphere(0.25, 8, 6, 0xf2eee0, 0, 2.35, 0.1);
  for (const x of [-0.5, 0.5]) P.box(0.9, 0.08, 0.08, 0xf2eee0, x * 0.9, 2.2, 0.1, { r: [0, 0, x * 0.8] });
  return P;
}

// ---------------------------------------------------------------- 注册表

// 每种物件：builder(rnd, variant, night) / 变体数 / 碰撞半径 / 是否实心 / 中文名 / 是否投影
export const PROP_KINDS = {
  oak: { build: (r, v) => broadTree(r, v), variants: 4, radius: 0.9, solid: true, label: '大树' },
  pine: { build: (r, v) => pineTree(r, v), variants: 3, radius: 0.9, solid: true, label: '松树' },
  snowPine: { build: (r, v) => pineTree(r, v, 1), variants: 3, radius: 0.9, solid: true, label: '雪松' },
  bush: { build: (r, v) => bushPlant(r, v), variants: 3, radius: 1.0, solid: false, label: '灌木' },
  palm: { build: palmTree, variants: 3, radius: 0.6, solid: true, label: '椰子树' },
  saguaro: { build: saguaroPlant, variants: 3, radius: 0.6, solid: true, label: '仙人掌' },
  barrelCactus: { build: barrelCactus, variants: 2, radius: 0.8, solid: false, label: '仙人球' },
  deadTree: { build: deadTree, variants: 2, radius: 0.5, solid: true, label: '枯树' },
  rockGray: { build: (r, v) => rocks(r, v, 0x7c7a74, 'gray'), variants: 3, radius: 1.6, solid: true, label: '岩石' },
  rockRed: { build: (r, v) => rocks(r, v, 0xb05a34, 'red'), variants: 3, radius: 1.6, solid: true, label: '岩石' },
  rockSnow: { build: (r, v) => rocks(r, v, 0x6c6f78, 'snow'), variants: 3, radius: 1.6, solid: true, label: '岩石' },
  rockCoast: { build: (r, v) => rocks(r, v, 0x8a7460, 'coast'), variants: 3, radius: 1.6, solid: true, label: '礁石' },
  mesa: { build: mesaRock, variants: 3, radius: 20, solid: false, label: '台地', noShadow: true },
  house: { build: house, variants: 3, radius: 4, solid: true, label: '房屋' },
  barn: { build: barn, variants: 1, radius: 5, solid: true, label: '谷仓' },
  hay: { build: hayBale, variants: 2, radius: 1.5, solid: true, label: '草垛' },
  windmill: { build: windmill, variants: 1, radius: 1, solid: true, label: '风车' },
  windmillBlades: { build: windmillBlades, variants: 1, radius: 0, solid: false, label: '', spin: true },
  beachHut: { build: beachHut, variants: 4, radius: 2, solid: true, label: '小屋' },
  lifeguard: { build: lifeguard, variants: 1, radius: 1.2, solid: true, label: '瞭望塔' },
  lighthouse: { build: lighthouse, variants: 1, radius: 2, solid: true, label: '灯塔' },
  sailboat: { build: sailboat, variants: 2, radius: 0, solid: false, label: '', water: true, noShadow: true },
  chalet: { build: chalet, variants: 2, radius: 4, solid: true, label: '木屋' },
  building: { build: (r, v, night) => [{ geo: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), mat: buildingMaterial({ night }) }], variants: 1, radius: 7.5, solid: true, label: '大楼', seeded: true },
  neon: { build: neonSign, variants: NEON_N, radius: 0, solid: false, label: '', noShadow: true },
  neonWide: { build: neonWide, variants: NEON_N, radius: 0, solid: false, label: '', noShadow: true },
  holo: { build: holoAd, variants: 3, radius: 0, solid: false, label: '', noShadow: true },
  roof: { build: roofJunk, variants: 2, radius: 0, solid: false, label: '', noShadow: true },
  streetLamp: { build: streetLamp, variants: 1, radius: 0.35, solid: true, label: '路灯', night: true, lamp: true },
  trafficLight: { build: trafficLight, variants: 3, radius: 0.35, solid: true, label: '红绿灯', night: true },
  busStop: { build: busStop, variants: 1, radius: 1.6, solid: true, label: '公交站', night: true },
  cityTree: { build: cityTree, variants: 2, radius: 0.8, solid: true, label: '行道树' },
  fence: { build: fence, variants: 2, radius: 0, solid: false, label: '栅栏' },
  pole: { build: powerPole, variants: 1, radius: 0.35, solid: true, label: '电线杆' },
  snowPole: { build: snowPole, variants: 1, radius: 0.15, solid: false, label: '雪杆' },
  warnSign: { build: warnSign, variants: 3, radius: 0.3, solid: true, label: '路牌' },
  chevron: { build: chevron, variants: 2, radius: 0.35, solid: true, label: '导向牌' },
  billboard: { build: billboard, variants: 6, radius: 2.8, solid: true, label: '广告牌', night: true },
  gasStation: { build: gasStation, variants: 1, radius: 5, solid: true, label: '加油站', night: true },
  skullSign: { build: skullSign, variants: 1, radius: 0.3, solid: true, label: '木牌' },
};

// 构建一种物件的所有变体（按主题昼夜）
export function buildPropKind(id, night) {
  const kind = PROP_KINDS[id];
  const variants = [];
  for (let v = 0; v < kind.variants; v += 1) {
    const rnd = mulberry32(id.length * 131 + v * 977 + (night ? 5 : 0));
    const b = kind.build(rnd, v, night);
    variants.push(Array.isArray(b) ? b : b.build());
  }
  return variants;
}
