import * as THREE from 'three';
import { MAT } from './materials.js';
import { CARBON, TIRE } from './paint.js';
import { M } from './bikeMats.js';
import { loft, patchSurf, tubeVar, rbox, cylX, latheX, spring, brakeDisc, sprocket, extrudeX, Kit } from '../gfx/shape.js';

// 摩托通用总成：车轮、前叉、车把、后摇臂与链条、发动机、排气、车架、灯具、牌照等。

export const lerpP = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
export function latheY(p, x, y, z) { const g = new THREE.LatheGeometry(p.map(([r, h]) => new THREE.Vector2(r, h)), 28); g.translate(x, y, z); return g; }
export function latheZ(p, y = 0, z = 0, seg = 36) { const g = new THREE.LatheGeometry(p.map(([r, h]) => new THREE.Vector2(r, h)), seg); g.rotateX(Math.PI / 2); g.translate(0, y, z); return g; }

const flat = new Map();
function flatPaint(c) {
  if (!flat.has(c)) flat.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.2 }));
  return flat.get(c);
}

export function buildWheel(R, W, style, front, color) {
  const K = new Kit();
  const w = W / 2;
  const off = style === 'dirt';
  const classic = style === 'cruiser' || style === 'cop';
  const T = off ? 0.088 : classic ? 0.085 : 0.066; // 胎高
  const rim = R - T;
  const prof = [[rim + 0.004, -w * 0.72], [rim + T * 0.3, -w * 0.93], [rim + T * 0.55, -w]];
  for (let i = 0; i <= 10; i += 1) { const a = -1 + i / 5; prof.push([R - T * 0.34 * Math.abs(a) ** 2.2 * (off ? 0.8 : 1), a * w * 0.985]); }
  prof.push([rim + T * 0.55, w], [rim + T * 0.3, w * 0.93], [rim + 0.004, w * 0.72]);
  K.add(TIRE, latheX(prof, 72));
  if (off) for (let i = 0; i < 40; i += 1) for (const x of [-w * 0.62, 0, w * 0.62]) {
    const g = rbox(W * 0.24, 0.022, 0.026, 0.004, x, R + 0.004 - Math.abs(x) * 0.18, 0);
    g.rotateX(((i + (x ? 0.5 : 0)) / 40) * Math.PI * 2);
    K.add(TIRE, g);
  }
  const rimMat = style === 'sport' ? M.gold : style === 'super' || style === 'naked' ? M.black : style === 'ev' ? CARBON : off ? M.alu : M.chrome;
  const rw = w * 0.76;
  K.add(rimMat, latheX([[rim + 0.012, -rw], [rim - 0.006, -rw - 0.002], [rim - 0.012, -rw * 0.82], [rim - 0.03, -rw * 0.4], [rim - 0.032, rw * 0.4], [rim - 0.012, rw * 0.82], [rim - 0.006, rw + 0.002], [rim + 0.012, rw]], 64));
  if (style === 'super' || style === 'naked') {
    // 轮圈彩边
    K.add(flatPaint(color), latheX([[rim - 0.004, rw + 0.0005], [rim - 0.0045, rw + 0.003], [rim - 0.01, rw + 0.003], [rim - 0.0105, rw + 0.0005]], 64), latheX([[rim - 0.0105, -rw - 0.0005], [rim - 0.01, -rw - 0.003], [rim - 0.0045, -rw - 0.003], [rim - 0.004, -rw - 0.0005]], 64));
  }
  K.add(rimMat, latheX([[0.018, -w * 0.62], [0.042, -w * 0.62], [0.046, -w * 0.4], [0.036, -w * 0.2], [0.036, w * 0.2], [0.046, w * 0.4], [0.042, w * 0.62], [0.018, w * 0.62]], 28));
  K.add(M.steel, cylX(0.016, W * 1.25, 0, 0, 0, 16));
  const ri = rim - 0.024;
  if (off || classic) {
    const n = off ? 32 : 36;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const s = i % 2 ? 1 : -1;
      const b = a + (i % 4 < 2 ? 0.42 : -0.42);
      K.add(M.chrome, tubeVar([[s * w * 0.55, Math.cos(b) * 0.04, Math.sin(b) * 0.04, 0.0022], [s * w * 0.08, Math.cos(a) * (ri + 0.004), Math.sin(a) * (ri + 0.004), 0.0022]], { seg: 1, radial: 5, cap: false }));
    }
  } else if (style === 'ev') {
    K.add(CARBON, latheX([[0.04, -w * 0.42], [ri * 0.6, -w * 0.5], [ri + 0.004, -w * 0.3], [ri + 0.004, w * 0.3], [ri * 0.6, w * 0.5], [0.04, w * 0.42]], 48));
    for (const s of [-1, 1]) for (const q of [0.92, 0.36]) {
      const t = new THREE.TorusGeometry(ri * q, 0.0035, 6, 64);
      t.rotateY(Math.PI / 2);
      t.translate(s * w * (q > 0.5 ? 0.36 : 0.46), 0, 0);
      K.add(MAT.cyanGlow, t);
    }
  } else {
    // 铸造轮辐
    const n = style === 'super' ? 7 : 5;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const P = (r, da, x) => [x, Math.cos(a + da) * r, Math.sin(a + da) * r];
      for (const s of [-1, 1]) {
        const pts = style === 'super'
          ? [[...P(0.034, -0.1, s * w * 0.12), 0.013], [...P(ri * 0.55, 0.06, s * w * 0.16), 0.0085], [...P(ri + 0.004, 0.24, 0), 0.0095]]
          : [[...P(0.032, s * 0.18, 0), 0.0165], [...P(ri * 0.5, s * 0.1, 0), 0.0115], [...P(ri + 0.004, s * 0.2, 0), 0.0125]];
        K.add(rimMat, tubeVar(pts, { seg: 12, radial: 8, cap: false }));
      }
    }
  }
  // 打孔刹车盘
  const dr = front ? R * 0.5 : R * 0.36;
  for (const s of front && !off && style !== 'cruiser' ? [-1, 1] : [-1]) {
    const x = s * (w * 0.62 + 0.012);
    K.add(M.steel, brakeDisc(dr, dr * 0.66, 0.005, off ? 14 : 22, x));
    for (let i = 0; i < 6; i += 1) {
      const g = rbox(0.004, dr * 0.42, 0.016, 0.002, x, dr * 0.5, 0);
      g.rotateX((i / 6) * Math.PI * 2);
      K.add(style === 'super' || style === 'sport' ? M.gold : M.black, g);
    }
  }
  if (!front && style !== 'cruiser') {
    K.add(M.steel, sprocket(R * 0.36, 42, 0.006, w * 0.62 + 0.012));
    K.add(M.black, latheX([[0.03, w * 0.5], [R * 0.26, w * 0.6], [R * 0.26, w * 0.6 + 0.008], [0.03, w * 0.62]], 28));
  }
  return K.group();
}

export function forks(F, spec, { upper = M.gold, lower = M.black, r = 0.024, spread = 0.105, usd = true, caliper = M.gold } = {}) {
  const [, hy, hz] = spec.head;
  for (const s of [-1, 1]) {
    const a = [s * spread, hy + 0.055, hz + 0.02];
    const b = [s * spread, spec.fr - 0.01, spec.fz + 0.025];
    const m = lerpP(a, b, usd ? 0.62 : 0.5);
    if (usd) {
      F.add(upper, tubeVar([[...a, r * 1.16], [...lerpP(a, m, 0.5), r * 1.18], [...m, r * 1.12]], { seg: 6, radial: 20 }));
      F.add(M.black, tubeVar([[...lerpP(a, m, 0.94), r * 1.28], [...m, r * 1.28]], { seg: 2, radial: 20 }));
      F.add(M.chrome, tubeVar([[...m, r * 0.82], [...b, r * 0.82]], { seg: 2, radial: 16 }));
    } else {
      F.add(M.chrome, tubeVar([[...a, r * 0.9], [...m, r * 0.9]], { seg: 2, radial: 18 }));
      F.add(lower, tubeVar([[...lerpP(a, m, 0.88), r * 1.2], [...m, r * 1.24], [...lerpP(m, b, 0.7), r * 1.16], [...b, r * 0.95]], { seg: 8, radial: 18 }));
    }
    F.add(M.alu, tubeVar([[...lerpP(a, b, -0.02), r * 0.9], [...lerpP(a, b, -0.045), r * 0.72]], { seg: 1, radial: 8 }));
    // 轴座 + 对向卡钳
    F.add(usd ? M.black : lower, rbox(0.034, 0.1, 0.06, 0.012, b[0], b[1] + 0.02, b[2] - 0.006));
    const dx = s * (spec.fw * 0.31 + 0.014);
    const cy = spec.fr + 0.075;
    const cz = spec.fz + spec.fr * 0.36;
    F.add(caliper, rbox(0.052, 0.115, 0.05, 0.012, dx + s * 0.004, cy, cz));
    for (const o of [-0.03, 0.03]) F.add(M.steel, cylX(0.0125, 0.012, dx + s * 0.031, cy + o, cz, 14));
    // 刹车油管
    F.add(M.hose, tubeVar([[dx + s * 0.01, cy + 0.055, cz + 0.02, 0.0036], [s * spread * 1.12, hy - 0.42, hz - 0.03, 0.0036], [s * spread * 0.7, hy - 0.12, hz + 0.04, 0.0036], [s * spec.grips[1][0] * 0.62, spec.grips[1][1] + 0.01, spec.grips[1][2] - 0.02, 0.0036]], { seg: 22, radial: 6 }));
  }
  // 上下三角台
  for (const [dy, dz, h] of [[0.035, 0.02, 0.026], [-0.135, -0.04, 0.034]]) {
    const g = rbox(spread * 2 + 0.08, h, 0.085, 0.012, 0, 0, 0, [0.42]);
    g.translate(0, hy + dy, hz + dz);
    F.add(M.cast, g);
  }
  F.add(M.steel, cylX(0.013, spread * 2 + 0.05, 0, spec.fr, spec.fz, 16));
}

// 车把：clip=分离把，否则一体把；含握把、拉杆、油壶、开关、后视镜、仪表
export function bars(F, spec, { clip = false, mat = M.black, mirror = 'stalk', rise = 0, dash = null, guard = null } = {}) {
  const [, hy, hz] = spec.head;
  for (const s of [-1, 1]) {
    const g = spec.grips[1];
    const gx = g[0] * s;
    const gy = g[1];
    const gz = g[2];
    const out = [gx * 1.17, gy - 0.004, gz + 0.022];
    const inn = [gx * 0.72, gy + 0.004, gz - 0.02];
    if (clip) {
      F.add(mat, tubeVar([[s * 0.105, hy, hz, 0.013], [...inn, 0.0115], [...out, 0.0115]], { seg: 10, radial: 12 }));
      F.add(M.alu, rbox(0.05, 0.034, 0.05, 0.01, s * 0.112, hy - 0.004, hz + 0.004));
    } else {
      F.add(mat, tubeVar([[0, hy + 0.07 + rise, hz + 0.04, 0.0125], [s * 0.1, hy + 0.072 + rise, hz + 0.038, 0.0125], [...lerpP([s * 0.1, hy + 0.07 + rise, hz + 0.04], inn, 0.75), 0.0125], [...inn, 0.0115], [...out, 0.0115]], { seg: 22, radial: 12 }));
      F.add(M.alu, tubeVar([[s * 0.035, hy + 0.03, hz + 0.03, 0.017], [s * 0.035, hy + 0.078 + rise, hz + 0.04, 0.015]], { seg: 2, radial: 12 }));
    }
    // 橡胶握把 + 平衡块
    const rows = [];
    for (let i = 0; i <= 14; i += 1) rows.push([...lerpP([gx * 0.82, gy, gz - 0.008], [gx * 1.14, gy - 0.004, gz + 0.02], i / 14), 0.0165 + (i % 2) * 0.0012]);
    F.add(M.hose, tubeVar(rows, { seg: 56, radial: 14 }));
    F.add(M.alu, tubeVar([[gx * 1.145, gy - 0.004, gz + 0.02, 0.014], [gx * 1.2, gy - 0.006, gz + 0.026, 0.0155]], { seg: 2, radial: 14 }));
    // 拉杆、开关盒、油壶
    F.add(M.alu, tubeVar([[gx * 0.76, gy + 0.002, gz - 0.04, 0.007], [gx * 0.86, gy - 0.004, gz - 0.066, 0.0062], [gx * 1.12, gy - 0.012, gz - 0.044, 0.0052], [gx * 1.16, gy - 0.012, gz - 0.034, 0.0065]], { seg: 14, radial: 8 }));
    F.add(M.black, rbox(0.045, 0.034, 0.042, 0.009, gx * 0.755, gy + 0.002, gz - 0.016));
    if (s > 0) F.add(M.black, tubeVar([[gx * 0.68, gy + 0.018, gz - 0.045, 0.016], [gx * 0.68, gy + 0.056, gz - 0.045, 0.0175]], { seg: 1, radial: 16 }));
    if (guard && s > 0) {
      const X = Math.abs(gx);
      F.both(guard, patchSurf([[[X * 0.8, gy + 0.055, gz - 0.085], [X * 0.8, gy, gz - 0.1], [X * 0.8, gy - 0.055, gz - 0.085]], [[X * 1.05, gy + 0.06, gz - 0.075], [X * 1.05, gy, gz - 0.09], [X * 1.05, gy - 0.06, gz - 0.07]], [[X * 1.27, gy + 0.035, gz - 0.02], [X * 1.3, gy, gz - 0.02], [X * 1.27, gy - 0.035, gz - 0.015]]], { mirror: false, nu: 10, nv: 8 }));
    }
    if (mirror === 'stalk') {
      const mx = gx * 1.06;
      const my = gy + 0.2;
      const mz = gz - 0.02;
      F.add(M.black, tubeVar([[gx * 0.74, gy + 0.02, gz - 0.01, 0.0055], [gx * 0.86, gy + 0.11, gz - 0.015, 0.005], [mx, my - 0.02, mz, 0.006]], { seg: 10, radial: 8 }));
      const m = new THREE.SphereGeometry(0.058, 20, 14);
      m.scale(1.35, 0.72, 0.3);
      m.translate(mx, my, mz);
      F.add(M.black, m);
      const q = new THREE.CircleGeometry(0.051, 22);
      q.scale(1.33, 0.7, 1);
      q.translate(mx, my, mz + 0.0165);
      F.add(M.mirror, q);
    }
  }
  if (dash) {
    const dz = hz - 0.06;
    const dy = hy + 0.075;
    const b = rbox(0.18, 0.1, 0.034, 0.014, 0, 0, 0, [-0.75]);
    b.translate(0, dy, dz);
    F.add(M.black, b);
    const p = new THREE.PlaneGeometry(0.155, 0.078);
    p.rotateX(-0.75);
    p.translate(0, dy + 0.0128, dz + 0.0128);
    F.addMapped(p, dash);
  }
}

export function rearEnd(K, spec, { arm = M.alu, pivot = [0.1, 0.48, 0.2], h = 0.062, chain = true, shock = M.gold, guard = M.black } = {}) {
  const { rr, rz, rw } = spec;
  for (const s of [-1, 1]) {
    const x = s * (rw * 0.5 + 0.03);
    K.add(arm, loft([[pivot[2] - 0.02, pivot[1], 0.02, h * 0.6, h * 0.6, 4], [pivot[2] + 0.12, (pivot[1] + rr) / 2 + 0.012, 0.021, h * 0.62, h * 0.6, 4], [rz - 0.1, rr + 0.008, 0.019, h * 0.44, h * 0.44, 4], [rz + 0.055, rr, 0.017, h * 0.4, h * 0.4, 4]], { seg: 6, around: 18, x }));
    K.add(M.black, rbox(0.012, 0.03, 0.05, 0.004, x + s * 0.018, rr, rz));
    K.add(M.steel, cylX(0.017, 0.014, x + s * 0.026, rr, rz, 6));
  }
  K.add(arm, rbox(rw + 0.08, h * 0.9, 0.05, 0.015, 0, pivot[1] - 0.004, pivot[2] + 0.06));
  K.add(M.steel, cylX(0.014, rw + 0.12, 0, pivot[1], pivot[2], 14));
  if (chain) {
    const cx = rw * 0.31 + 0.015;
    const R = rr * 0.36;
    const r0 = 0.036;
    const fz = pivot[2] - 0.07;
    const fy = pivot[1];
    for (const [ya, yb] of [[fy + r0, rr + R], [fy - r0, rr - R]]) {
      const n = 34;
      const ang = -Math.atan2(yb - ya, rz - fz);
      for (let i = 0; i < n; i += 1) {
        const t = (i + 0.5) / n;
        const g = rbox(i % 2 ? 0.013 : 0.008, 0.0105, ((rz - fz) / n) * 1.02, 0.002, 0, 0, 0, [ang]);
        g.translate(cx, ya + (yb - ya) * t - Math.sin(t * Math.PI) * (ya > fy ? 0.004 : 0.016), fz + (rz - fz) * t);
        K.add(M.chainM, g);
      }
    }
    K.add(guard, extrudeX([[fz + 0.08, fy + r0 + 0.018], [rz - 0.02, rr + R + 0.02], [rz + 0.03, rr + R + 0.005], [rz + 0.02, rr + R - 0.012], [fz + 0.08, fy + r0 + 0.002]], 0.006, 0.0015, false, cx + 0.018));
  }
  K.add(M.black, rbox(0.04, 0.05, 0.085, 0.01, -(rw * 0.31 + 0.016), rr + rr * 0.33, rz - 0.05));
  if (shock) {
    const a = [0, spec.seat[1] - 0.25, pivot[2] + 0.06];
    const b = [0, pivot[1] - 0.02, pivot[2] + 0.16];
    K.add(M.steel, tubeVar([[...a, 0.013], [...b, 0.013]], { seg: 1, radial: 12 }));
    K.add(shock, spring(lerpP(a, b, 0.12), lerpP(a, b, 0.86), 0.03, 0.0062, 7));
    K.add(M.gold, tubeVar([[0.045, a[1] - 0.03, a[2] + 0.02, 0.017], [0.045, a[1] - 0.14, a[2] + 0.05, 0.017]], { seg: 1, radial: 14 }));
  }
}

export function pegsAnd(K, spec, mat = M.alu, floor = false) {
  for (const p of spec.pegs) {
    const s = Math.sign(p[0]);
    if (floor) {
      K.add(M.hose, loft([[p[2] - 0.12, p[1] - 0.01, 0.04, 0.01, 0.01, 5], [p[2] - 0.06, p[1] - 0.006, 0.055, 0.011, 0.01, 5], [p[2] + 0.13, p[1] - 0.012, 0.052, 0.01, 0.01, 5]], { x: p[0], seg: 4, around: 18 }));
      K.add(M.chrome, tubeVar([[s * 0.14, p[1] + 0.02, p[2] + 0.05, 0.012], [p[0], p[1] - 0.015, p[2] + 0.02, 0.012]], { seg: 3, radial: 10 }));
      continue;
    }
    K.add(M.steel, tubeVar([[p[0] - s * 0.045, p[1], p[2], 0.0115], [p[0] + s * 0.055, p[1] + 0.002, p[2] + 0.006, 0.0105]], { seg: 2, radial: 10 }));
    K.add(mat, extrudeX([[p[2] - 0.02, p[1] + 0.03], [p[2] + 0.035, p[1] + 0.02], [p[2] + 0.05, p[1] - 0.03], [p[2] - 0.02, p[1] - 0.025], [p[2] - 0.12, p[1] + 0.03], [p[2] - 0.115, p[1] + 0.055]], 0.012, 0.003, false, p[0] - s * 0.06));
    K.add(M.black, extrudeX([[p[2] - 0.01, p[1] + 0.03], [p[2] + 0.05, p[1] + 0.1], [p[2] + 0.09, p[1] + 0.06], [p[2] + 0.055, p[1] - 0.01]], 0.004, 0.001, false, p[0] - s * 0.052));
    K.add(M.steel, tubeVar([[p[0] - s * 0.04, p[1] - 0.015, p[2] - 0.02, 0.006], [p[0] - s * 0.025, p[1] - 0.01, p[2] - 0.15, 0.0055], [p[0] + s * 0.03, p[1] - 0.004, p[2] - 0.165, 0.008]], { seg: 8, radial: 8 }));
  }
}

// 直列发动机
export function inlineEngine(K, { y = 0.5, z = -0.06, tilt = 0.42, fin = 0, wide = 0.2, cover = M.bronze } = {}) {
  K.add(M.cast, extrudeX([[z - 0.22, y - 0.02], [z - 0.17, y + 0.09], [z + 0.02, y + 0.12], [z + 0.2, y + 0.1], [z + 0.26, y], [z + 0.2, y - 0.12], [z - 0.02, y - 0.17], [z - 0.17, y - 0.13]], wide * 1.7, 0.02));
  K.add(M.black, extrudeX([[z - 0.12, y - 0.15], [z + 0.08, y - 0.16], [z + 0.06, y - 0.235], [z - 0.1, y - 0.23]], wide * 1.1, 0.015));
  for (const s of [-1, 1]) {
    const cz = s > 0 ? z + 0.07 : z - 0.05;
    const R = s > 0 ? 0.098 : 0.082;
    const g = latheX([[0, 0.034], [R * 0.6, 0.034], [R * 0.86, 0.028], [R, 0.012], [R, -0.02]], 36);
    if (s < 0) g.rotateY(Math.PI);
    g.translate(s * wide * 0.87, y - 0.015, cz);
    K.add(cover, g);
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2 + 0.2;
      K.add(M.steel, cylX(0.0062, 0.01, s * (wide * 0.87 + 0.014), y - 0.015 + Math.cos(a) * R * 1.03, cz + Math.sin(a) * R * 1.03, 6));
    }
  }
  const slab = (d, h, w, dd, mat, r = 0.012) => {
    const g = rbox(w, h, dd, r);
    g.translate(0, d, 0);
    g.rotateX(-tilt);
    g.translate(0, y + 0.08, z - 0.08);
    K.add(mat, g);
  };
  slab(0.055, 0.1, wide * 1.55, 0.17, M.cast);
  if (fin) for (let i = 0; i < 7; i += 1) slab(0.018 + i * 0.0165, 0.004, wide * 1.75, 0.21, M.alu, 0.0018);
  slab(0.145, 0.085, wide * 1.62, 0.185, M.cast, 0.02);
  slab(0.205, 0.05, wide * 1.55, 0.15, M.black, 0.022);
}

// V 型双缸
export function vtwin(K) {
  K.add(M.chrome, extrudeX([[-0.22, 0.42], [-0.16, 0.52], [0.04, 0.55], [0.22, 0.5], [0.28, 0.38], [0.18, 0.28], [-0.12, 0.27], [-0.21, 0.33]], 0.23, 0.03, true));
  for (const [z0, a] of [[-0.075, -0.4], [0.075, 0.4]]) {
    const put = (g, m) => { g.rotateX(a); g.translate(0, 0.5, z0); K.add(m, g); };
    put(new THREE.CylinderGeometry(0.075, 0.078, 0.22, 28).translate(0, 0.1, 0), M.black);
    for (let i = 0; i < 9; i += 1) put(new THREE.CylinderGeometry(0.108, 0.108, 0.0055, 32).translate(0, 0.03 + i * 0.019, 0), i % 2 ? M.black : M.alu);
    put(rbox(0.19, 0.07, 0.2, 0.022, 0, 0.235, 0), M.black);
    for (let i = 0; i < 4; i += 1) put(rbox(0.215, 0.0055, 0.22, 0.002, 0, 0.21 + i * 0.016, 0), M.alu);
    put(rbox(0.13, 0.045, 0.15, 0.02, 0, 0.29, 0), M.chrome);
    for (const dz of [-0.022, 0.022]) put(tubeVar([[0.118, -0.02, dz, 0.0095], [0.1, 0.24, dz * 1.6, 0.0085]], { seg: 2, radial: 10 }), M.chrome);
  }
  K.add(M.chrome, latheX([[0, 0.05], [0.055, 0.048], [0.076, 0.036], [0.082, 0.018], [0.082, 0.0]], 36, 0.12, 0.66, 0.0));
  K.add(M.black, latheX([[0.03, 0.0515], [0.045, 0.051], [0.045, 0.049]], 30, 0.12, 0.66, 0));
  K.add(M.chrome, latheX([[0, 0.03], [0.05, 0.028], [0.075, 0.016], [0.08, 0]], 32, 0.118, 0.4, -0.05));
  for (const [R, z] of [[0.1, -0.1], [0.11, 0.12]]) {
    const pc = latheX([[0, 0.05], [R * 0.72, 0.046], [R, 0.03], [R * 1.08, 0]], 36);
    pc.rotateY(Math.PI);
    pc.translate(-0.115, 0.4, z);
    K.add(M.chrome, pc);
  }
  K.add(M.chrome, rbox(0.05, 0.16, 0.24, 0.02, -0.135, 0.4, 0.01));
}

export function headers(K, n, from, collect, mat = M.ti, r = 0.0195, spread = 0.062) {
  for (let i = 0; i < n; i += 1) {
    const x = (i - (n - 1) / 2) * spread;
    K.add(mat, tubeVar([[x, from[1], from[2], r], [x * 1.05, from[1] - 0.05, from[2] - 0.075, r], [x, from[1] - 0.2, from[2] - 0.075, r], [x * 0.7 + collect[0] * 0.3, collect[1] + 0.02, collect[2] - 0.2, r], [collect[0] + x * 0.25, collect[1], collect[2], r]], { seg: 26, radial: 12, cap: false }));
  }
}

// 排气筒
export function can(K, a, b, r, mat, { tip = M.black, flat: f = 1 } = {}) {
  const A = new THREE.Vector3(...a);
  const D = new THREE.Vector3(...b).sub(A);
  const L = D.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), D.normalize());
  const put = (g, m) => { g.applyQuaternion(q); g.translate(...a); K.add(m, g); };
  put(loft([[0, 0, r * 0.5, r * 0.5, r * 0.5, 2.2], [L * 0.1, 0, r * 0.9 * f, r * 0.95, r * 0.95, 2.4], [L * 0.16, 0, r * f, r, r, 2.6], [L * 0.88, 0, r * f, r, r, 2.6], [L * 0.93, 0, r * 0.94 * f, r * 0.95, r * 0.95, 2.5]], { seg: 5, around: 28 }), mat);
  put(loft([[L * 0.9, 0, r * 1.02 * f, r * 1.02, r * 1.02, 2.6], [L * 0.965, 0, r * 0.96 * f, r * 0.97, r * 0.97, 2.4], [L, 0, r * 0.72 * f, r * 0.72, r * 0.72, 2.2]], { seg: 4, around: 28, cap: false }), tip);
  put(loft([[L * 0.93, 0, r * 0.62 * f, r * 0.62, r * 0.62, 2.1], [L + 0.004, 0, r * 0.7 * f, r * 0.7, r * 0.7, 2.1]], { seg: 2, around: 24, cap: false }), M.steel);
  put(latheZ([[0, L * 0.94], [r * 0.6 * f, L * 0.94]], 0, 0, 24), M.hose);
  for (const t of [0.2, 0.84]) put(loft([[L * t, 0, r * 1.03 * f, r * 1.03, r * 1.03, 2.6], [L * t + 0.012, 0, r * 1.03 * f, r * 1.03, r * 1.03, 2.6]], { seg: 1, around: 28 }), M.steel);
}

export function radiator(K, w, h, y, z, tilt) {
  const t = (g) => { g.rotateX(tilt); g.translate(0, y, z); return g; };
  K.add(M.black, t(rbox(w, h, 0.03, 0.008)));
  for (let i = 0; i < 16; i += 1) K.add(M.cast, t(rbox(w * 0.9, 0.0035, 0.034, 0.001, 0, -h * 0.44 + (i / 15) * h * 0.88, 0)));
  for (const s of [-1, 1]) K.add(M.alu, t(rbox(0.022, h * 1.02, 0.036, 0.008, s * w * 0.5, 0, 0)));
}

export function sparFrame(K, mat = M.alu) {
  const P = [[-0.42, 0.93, 0.075, 0.05], [-0.24, 0.85, 0.165, 0.055], [-0.02, 0.73, 0.17, 0.055], [0.14, 0.6, 0.14, 0.05], [0.2, 0.47, 0.12, 0.045]];
  const g = tubeVar(P.map((p) => [p[2], p[1], p[0], p[3]]), { seg: 26, radial: 10 });
  // 横向压扁成箱型梁
  const a = g.attributes.position;
  for (let i = 0; i < a.count; i += 1) {
    const z = a.getZ(i);
    let b = 0;
    for (let k = 0; k < P.length - 1; k += 1) if (z >= P[k][0]) b = k;
    const t = Math.max(0, Math.min(1, (z - P[b][0]) / (P[b + 1][0] - P[b][0])));
    const c = P[b][2] + (P[b + 1][2] - P[b][2]) * t;
    a.setX(i, c + (a.getX(i) - c) * 0.42);
  }
  g.computeVertexNormals();
  K.both(mat, g);
}

const plates = new Map();
function plateMat(text) {
  if (plates.has(text)) return plates.get(text);
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 168;
  const c = cv.getContext('2d');
  c.fillStyle = '#f3cf2e';
  c.fillRect(0, 0, 256, 168);
  c.strokeStyle = '#141414';
  c.lineWidth = 6;
  c.strokeRect(8, 8, 240, 152);
  c.fillStyle = '#141414';
  c.textAlign = 'center';
  c.font = 'bold 46px "Microsoft YaHei", sans-serif';
  c.fillText('暴·A', 128, 64);
  c.font = '900 72px "Arial Black", sans-serif';
  c.fillText(text, 128, 138);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.45, side: THREE.DoubleSide });
  plates.set(text, m);
  return m;
}
export function plate(K, y, z, tilt, text) {
  const g = new THREE.PlaneGeometry(0.2, 0.13);
  g.rotateX(tilt);
  g.translate(0, y, z);
  K.addMapped(g, plateMat(text));
  const b = rbox(0.21, 0.14, 0.006, 0.004, 0, 0, 0, [tilt]);
  b.translate(0, y, z - 0.006);
  K.add(M.black, b);
}

export function signals(K, x, y, z, dir) {
  K.both(M.hose, tubeVar([[x - 0.06, y, z, 0.006], [x, y, z, 0.0065]], { seg: 2, radial: 8 }));
  const g = loft([[-0.03, 0, 0.008, 0.007, 0.007], [0, 0, 0.0165, 0.0125, 0.0125], [0.025, 0, 0.0155, 0.012, 0.012]], { seg: 4, around: 14 });
  if (dir > 0) g.rotateY(Math.PI);
  g.translate(x + 0.012, y, z);
  K.both(M.amber, g);
}

export function roundLamp(F, z, y, r, shell = M.chrome) {
  F.add(shell, latheZ([[0.001, 0.14], [r * 0.35, 0.135], [r * 0.75, 0.09], [r * 0.97, 0.03], [r * 1.03, 0.0], [r * 1.05, -0.012], [r * 0.98, -0.018], [r * 0.93, -0.004]], y, z));
  F.add(M.chrome, latheZ([[0.012, 0.07], [r * 0.6, 0.05], [r * 0.93, 0.0]], y, z));
  F.add(MAT.headGlow, latheZ([[0.001, 0.028], [r * 0.3, 0.032], [r * 0.34, 0.045]], y, z));
  F.add(M.lens, latheZ([[0.001, -0.02], [r * 0.6, -0.014], [r * 0.95, 0.0]], y, z));
}

// 挡泥板：a 从正上方起算，负为朝前
export function fender(K, mat, R, W, z, y, a0, a1, { rows = 16, bulge = 0.4 } = {}) {
  const ctrl = [];
  for (let i = 0; i <= 6; i += 1) {
    const a = a0 + ((a1 - a0) * i) / 6;
    const row = [];
    for (let j = 0; j <= 4; j += 1) {
      const t = j / 4;
      const x = W * 0.5 * Math.sin((t * Math.PI) / 2) * (i === 0 ? 0.82 : 1);
      const rr = R - (1 - Math.cos((t * Math.PI) / 2)) * W * bulge;
      row.push([x, y + Math.cos(a) * rr, z + Math.sin(a) * rr]);
    }
    ctrl.push(row);
  }
  K.add(mat, patchSurf(ctrl, { nu: rows, nv: 10, thick: 0.004 }));
}
