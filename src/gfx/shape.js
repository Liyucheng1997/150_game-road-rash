import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// 曲面建模工具：放样、曲面片、变径管、圆角盒、弹簧、打孔刹车盘等，供摩托和车辆使用。

// 全局精细度：远处对手的车用较低精度建模
let DETAIL = 1;
export function setDetail(k) { DETAIL = k; }
const dt = (n, min) => Math.max(min, Math.round(n * DETAIL));

const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
export function sampleRows(rows, u) {
  const f = Math.max(0, Math.min(rows.length - 1.00001, u * (rows.length - 1)));
  const i = Math.floor(f);
  const t = f - i;
  const a = rows[Math.max(0, i - 1)]; const b = rows[i]; const c = rows[i + 1]; const d = rows[Math.min(rows.length - 1, i + 2)];
  return b.map((_, k) => cr(a[k], b[k], c[k], d[k], t));
}

// 沿 z 放样。截面 [z, y中心, 半宽, 上高, 下高, 超椭圆指数n, 顶部收窄]
export function loft(sections, { seg = 8, around = 32, cap = true, x = 0 } = {}) {
  const S = sections.map((s) => [s[0], s[1], s[2], s[3], s[4], s[5] ?? 2.4, s[6] ?? 0]);
  seg = dt(seg, 2);
  around = dt(around, 10);
  const M = (S.length - 1) * seg;
  const pos = [];
  const idx = [];
  for (let i = 0; i <= M; i += 1) {
    const [z, y, w, ht, hb, n, tp] = sampleRows(S, i / M);
    for (let k = 0; k < around; k += 1) {
      const a = (k / around) * Math.PI * 2;
      const c = Math.cos(a); const s = Math.sin(a);
      const e = 2 / Math.max(1.2, n);
      const sy = Math.sign(s) * Math.abs(s) ** e;
      const px = Math.sign(c) * Math.abs(c) ** e * Math.max(0.001, w) * (1 - tp * Math.max(0, sy));
      pos.push(x + px, y + sy * Math.max(0.001, s > 0 ? ht : hb), z);
    }
  }
  for (let i = 0; i < M; i += 1) for (let k = 0; k < around; k += 1) {
    const a = i * around + k; const b = i * around + ((k + 1) % around);
    idx.push(a, b, a + around, b, b + around, a + around);
  }
  if (cap) for (const [row, flip] of [[0, 1], [M, 0]]) {
    const c = pos.length / 3;
    const s = sampleRows(S, row / M);
    pos.push(x, s[1] + (s[3] - s[4]) * 0.5, s[0]);
    for (let k = 0; k < around; k += 1) { const a = row * around + k; const b = row * around + ((k + 1) % around); if (flip) idx.push(c, b, a); else idx.push(c, a, b); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// 曲面片：ctrl[u][v]=[x,y,z]，u 由前到后、v 由上到下（或由中线到外侧），Catmull-Rom 插值；mirror 生成左右两侧；thick 给出边厚
export function patchSurf(ctrl, { nu = 24, nv = 18, mirror = true, thick = 0.006 } = {}) {
  nu = dt(nu, 6);
  nv = dt(nv, 5);
  const build = (sg) => {
    const P = [];
    for (let i = 0; i <= nu; i += 1) {
      const rows = ctrl.map((r) => r.flat());
      const row = sampleRows(rows, i / nu);
      const pts = [];
      for (let k = 0; k < row.length; k += 3) pts.push([row[k], row[k + 1], row[k + 2]]);
      for (let j = 0; j <= nv; j += 1) { const p = sampleRows(pts, j / nv); P.push(p[0] * sg, p[1], p[2]); }
    }
    const W = nv + 1;
    const idx = [];
    for (let i = 0; i < nu; i += 1) for (let j = 0; j < nv; j += 1) {
      const a = i * W + j;
      if (sg < 0) idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); else idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    if (!thick) return g;
    // 内壁 + 封边
    const N = g.attributes.normal.array;
    const n = P.length / 3;
    const Q = P.slice();
    for (let i = 0; i < n * 3; i += 1) Q.push(P[i] - N[i] * thick);
    const id2 = idx.slice();
    for (let i = 0; i < idx.length; i += 3) id2.push(idx[i] + n, idx[i + 2] + n, idx[i + 1] + n);
    const edge = [];
    for (let j = 0; j < nv; j += 1) { edge.push([j, j + 1]); edge.push([nu * W + j + 1, nu * W + j]); }
    for (let i = 0; i < nu; i += 1) { edge.push([(i + 1) * W, i * W]); edge.push([i * W + nv, (i + 1) * W + nv]); }
    for (const [a, b] of edge) { if (sg < 0) id2.push(b, a, a + n, b, a + n, b + n); else id2.push(a, b, a + n, b, b + n, a + n); }
    const h = new THREE.BufferGeometry();
    h.setAttribute('position', new THREE.Float32BufferAttribute(Q, 3));
    h.setIndex(id2);
    const non = h.toNonIndexed();
    non.computeVertexNormals();
    // 正反两面用平滑法线，封边保持硬朗
    const nn = non.attributes.normal.array;
    for (let i = 0; i < id2.length; i += 1) {
      if (i < idx.length) { const k = id2[i] * 3; nn[i * 3] = N[k]; nn[i * 3 + 1] = N[k + 1]; nn[i * 3 + 2] = N[k + 2]; }
      else if (i < idx.length * 2) { const k = (id2[i] - n) * 3; nn[i * 3] = -N[k]; nn[i * 3 + 1] = -N[k + 1]; nn[i * 3 + 2] = -N[k + 2]; }
    }
    return non;
  };
  if (!mirror) return build(1);
  return mergeGeometries([build(1), build(-1)].map(plain));
}

function plain(g) {
  const o = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(o.attributes)) if (k !== 'position' && k !== 'normal') o.deleteAttribute(k);
  return o;
}

// 变径管。pts 为 [x,y,z,r]
export function tubeVar(pts, { seg = 40, radial = 12, cap = true } = {}) {
  seg = seg > 3 ? dt(seg, 3) : seg;
  radial = dt(radial, 5);
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'catmullrom', 0.5);
  const g = new THREE.TubeGeometry(curve, seg, 1, radial, false);
  const p = g.attributes.position; const n = g.attributes.normal;
  const R = pts.map((q) => [q[3]]);
  for (let i = 0; i <= seg; i += 1) {
    const c = curve.getPointAt(i / seg);
    // 弧长参数与控制点参数近似一致
    const r = sampleRows(R, curve.getUtoTmapping(i / seg))[0];
    for (let k = 0; k <= radial; k += 1) { const j = i * (radial + 1) + k; p.setXYZ(j, c.x + n.getX(j) * r, c.y + n.getY(j) * r, c.z + n.getZ(j) * r); }
  }
  if (!cap) return g;
  const list = [plain(g)];
  for (const [t, d] of [[0, -1], [1, 1]]) {
    const c = new THREE.CircleGeometry(R[t ? R.length - 1 : 0][0], radial);
    const tan = curve.getTangentAt(t).multiplyScalar(d);
    c.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan));
    const q = curve.getPointAt(t);
    c.translate(q.x, q.y, q.z);
    list.push(plain(c));
  }
  return mergeGeometries(list);
}

export function rbox(w, h, d, r = 0.01, x = 0, y = 0, z = 0, rot = null) {
  const g = new RoundedBoxGeometry(w, h, d, DETAIL < 0.8 ? 1 : 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
  if (rot) { g.rotateX(rot[0]); g.rotateY(rot[1] || 0); g.rotateZ(rot[2] || 0); }
  g.translate(x, y, z);
  return g;
}
// 沿 x 轴的圆柱
export function cylX(r, w, x, y, z, seg = 24, r2 = r) {
  const g = new THREE.CylinderGeometry(r, r2, w, seg);
  g.rotateZ(Math.PI / 2);
  g.translate(x, y, z);
  return g;
}
// 沿 x 轴旋转体：profile [r, x]
export function latheX(profile, seg = 48, x = 0, y = 0, z = 0) {
  const g = new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), dt(seg, 12));
  g.rotateZ(-Math.PI / 2);
  g.translate(x, y, z);
  return g;
}
export function spring(a, b, R, r, turns) {
  const A = new THREE.Vector3(...a); const D = new THREE.Vector3(...b).sub(A);
  const L = D.length();
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), D.clone().normalize());
  const pts = [];
  for (let i = 0; i <= turns * 14; i += 1) { const t = i / (turns * 14); const an = t * turns * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(an) * R, t * L, Math.sin(an) * R).applyQuaternion(q).add(A)); }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), dt(turns * 18, 20), r, dt(7, 4), false);
}
// 打孔刹车盘（圆面朝 x）
export function brakeDisc(R, r, thick, holes, x) {
  const s = new THREE.Shape();
  s.absarc(0, 0, R, 0, Math.PI * 2, false);
  const inner = new THREE.Path();
  inner.absarc(0, 0, r, 0, Math.PI * 2, true);
  s.holes.push(inner);
  if (DETAIL > 0.8) for (let i = 0; i < holes; i += 1) for (const [k, o] of [[0.32, 0], [0.7, 0.5]]) {
    const a = ((i + o) / holes) * Math.PI * 2;
    const rr = r + (R - r) * k;
    const h = new THREE.Path();
    h.absarc(Math.cos(a) * rr, Math.sin(a) * rr, (R - r) * 0.1, 0, Math.PI * 2, true);
    s.holes.push(h);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: DETAIL < 0.8 ? 6 : 24 });
  g.translate(0, 0, -thick / 2);
  g.rotateY(Math.PI / 2);
  g.translate(x, 0, 0);
  return g;
}
export function sprocket(R, teeth, thick, x) {
  const s = new THREE.Shape();
  for (let i = 0; i <= teeth * 4; i += 1) {
    const a = (i / (teeth * 4)) * Math.PI * 2;
    const r = R + (i % 4 < 2 ? 0.004 : -0.003);
    if (i === 0) s.moveTo(Math.cos(a) * r, Math.sin(a) * r); else s.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  for (let i = 0; i < 6; i += 1) { const a = (i / 6) * Math.PI * 2; const h = new THREE.Path(); h.absarc(Math.cos(a) * R * 0.68, Math.sin(a) * R * 0.68, R * 0.17, 0, Math.PI * 2, true); s.holes.push(h); }
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 12 });
  g.rotateY(Math.PI / 2);
  g.translate(x, 0, 0);
  return g;
}
// 侧面轮廓挤出 [z,y]
export function extrudeX(pts, width, bevel = 0.008, smooth = false, x = 0) {
  const s = new THREE.Shape();
  s.moveTo(pts[0][0], pts[0][1]);
  if (smooth) s.splineThru([...pts.slice(1), pts[0]].map(([a, b]) => new THREE.Vector2(a, b)));
  else for (let i = 1; i < pts.length; i += 1) s.lineTo(pts[i][0], pts[i][1]);
  const d = Math.max(0.002, width - bevel * 2);
  const g = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 10 });
  g.translate(0, 0, -d / 2);
  g.rotateY(-Math.PI / 2);
  g.translate(x, 0, 0);
  return g;
}

// 收集几何体，按材质合并
export class Kit {
  constructor() {
    this.m = new Map();
    this.mapped = [];
  }

  // 带 UV 贴图的部件（仪表、车牌）单独成网格
  addMapped(geo, mat) {
    this.mapped.push([geo, mat]);
  }

  add(mat, ...geos) {
    if (!this.m.has(mat)) this.m.set(mat, []);
    const list = this.m.get(mat);
    for (const g of geos) list.push(plain(g));
    return this;
  }

  // 左右镜像各加一份
  both(mat, geo) {
    const a = plain(geo);
    const b = a.clone();
    const p = b.attributes.position.array; const n = b.attributes.normal.array;
    for (let i = 0; i < p.length; i += 3) { p[i] = -p[i]; n[i] = -n[i]; }
    for (let i = 0; i < p.length; i += 9) for (const A of [p, n]) for (let k = 0; k < 3; k += 1) { const t = A[i + 3 + k]; A[i + 3 + k] = A[i + 6 + k]; A[i + 6 + k] = t; }
    return this.add(mat, a, b);
  }

  group() {
    const g = new THREE.Group();
    for (const [mat, list] of this.m) {
      const geo = mergeGeometries(list);
      for (const l of list) l.dispose();
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = !mat.isMeshBasicMaterial && !mat.transparent;
      m.receiveShadow = true;
      g.add(m);
    }
    for (const [geo, mat] of this.mapped) g.add(new THREE.Mesh(geo, mat));
    return g;
  }
}
