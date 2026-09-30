import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// 车辆/车手共用材质 + 几何工具

export const MAT = {
  tire: new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.92, metalness: 0 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xe6eaf0, roughness: 0.14, metalness: 1 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x9aa1aa, roughness: 0.35, metalness: 0.9 }),
  darkMetal: new THREE.MeshStandardMaterial({ color: 0x2c2f35, roughness: 0.42, metalness: 0.75 }),
  black: new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.55, metalness: 0.1 }),
  carbon: new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.3, metalness: 0.35 }),
  seat: new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.82, metalness: 0 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xd9a93a, roughness: 0.28, metalness: 1 }),
  titanium: new THREE.MeshStandardMaterial({ color: 0x8e8a92, roughness: 0.3, metalness: 1 }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x3a4c60, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.5 }),
  smoke: new THREE.MeshPhysicalMaterial({ color: 0x1a2028, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.75 }),
  carGlass: new THREE.MeshStandardMaterial({ color: 0x1c2733, roughness: 0.08, metalness: 0.6 }),
  rubberTrim: new THREE.MeshStandardMaterial({ color: 0x202226, roughness: 0.7 }),
  plate: new THREE.MeshStandardMaterial({ color: 0xf0efe8, roughness: 0.5 }),
  red: new THREE.MeshStandardMaterial({ color: 0xc8261e, roughness: 0.4, metalness: 0.2 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.45 }),
  headGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.0, 2.5) }),
  cyanGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.8, 3.2) }),
  amberGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 0.3) }),
  skin: new THREE.MeshStandardMaterial({ color: 0xc8875f, roughness: 0.7 }),
  denim: new THREE.MeshStandardMaterial({ color: 0x2a3548, roughness: 0.85 }),
  leather: new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.6, metalness: 0.05 }),
  visor: new THREE.MeshPhysicalMaterial({ color: 0x0c1016, roughness: 0.05, metalness: 0.6, clearcoat: 1 }),
  wood: new THREE.MeshStandardMaterial({ color: 0x9a6a3a, roughness: 0.65 }),
};

const paintCache = new Map();
export function paint(hex, opts = {}) {
  const key = `${hex}-${opts.metal || 0.45}-${opts.rough || 0.32}`;
  if (paintCache.has(key)) return paintCache.get(key);
  const m = new THREE.MeshPhysicalMaterial({
    color: hex, metalness: opts.metal ?? 0.45, roughness: opts.rough ?? 0.32, clearcoat: 1, clearcoatRoughness: 0.08,
  });
  paintCache.set(key, m);
  return m;
}

const clothCache = new Map();
export function cloth(hex, rough = 0.75) {
  const key = `${hex}-${rough}`;
  if (clothCache.has(key)) return clothCache.get(key);
  const m = new THREE.MeshStandardMaterial({ color: hex, roughness: rough, metalness: 0.02 });
  clothCache.set(key, m);
  return m;
}

export function tailGlow() {
  return new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.15, 0.1) });
}

// ---------------------------------------------------------------- 几何

const UP = new THREE.Vector3(0, 1, 0);
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _q = new THREE.Quaternion();

export function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

// 侧视轮廓 (z, y) 沿 x 挤出成厚度 width 的圆润部件
export function sideExtrude(points, width, bevel = 0.04, smooth = true) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  if (smooth) {
    shape.splineThru(points.slice(1).concat([points[0]]).map(([u, v]) => new THREE.Vector2(u, v)));
  } else {
    for (let i = 1; i < points.length; i += 1) shape.lineTo(points[i][0], points[i][1]);
    shape.lineTo(points[0][0], points[0][1]);
  }
  const depth = Math.max(0.005, width - bevel * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel * 0.9, bevelSegments: 3, curveSegments: 10,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(-Math.PI / 2);
  return geo;
}

// 两点之间的圆柱
export function cylBetween(a, b, r0, r1 = r0, seg = 10, mat = null) {
  _a.set(...a);
  _b.set(...b);
  const len = _a.distanceTo(_b);
  const geo = new THREE.CylinderGeometry(r1, r0, len, seg);
  const m = new THREE.Mesh(geo, mat);
  m.position.copy(_a).add(_b).multiplyScalar(0.5);
  _q.setFromUnitVectors(UP, _b.sub(_a).normalize());
  m.quaternion.copy(_q);
  return m;
}

export function tube(points, radius, mat, seg = 32, radial = 8) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  return new THREE.Mesh(new THREE.TubeGeometry(curve, seg, radius, radial, false), mat);
}

export function lathe(profile, seg, mat) {
  return new THREE.Mesh(new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), seg), mat);
}

// 把一个静态组里的网格按材质合并，大幅减少绘制调用
export function bake(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const byMat = new Map();
  const remove = [];
  const rel = new THREE.Matrix4();
  group.traverse((o) => {
    if (!o.isMesh || o.userData.keep) return;
    let parent = o.parent;
    while (parent && parent !== group) {
      if (parent.userData.keep) return;
      parent = parent.parent;
    }
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    rel.multiplyMatrices(inv, o.matrixWorld);
    g.applyMatrix4(rel);
    if (!byMat.has(o.material)) byMat.set(o.material, []);
    byMat.get(o.material).push(g);
    remove.push(o);
  });
  for (const o of remove) {
    o.parent.remove(o);
    o.geometry.dispose();
  }
  for (const [mat, geos] of byMat) {
    const merged = mergeGeometries(geos);
    for (const g of geos) g.dispose();
    const m = new THREE.Mesh(merged, mat);
    m.castShadow = !(mat.isMeshBasicMaterial);
    m.receiveShadow = true;
    group.add(m);
  }
  return group;
}
