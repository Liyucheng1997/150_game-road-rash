import * as THREE from 'three';

// 车辆/车手共用材质 + 几何工具

export const MAT = {
  tire: new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.92, metalness: 0 }),
  chrome: new THREE.MeshStandardMaterial({ color: 0xe6eaf0, roughness: 0.14, metalness: 1 }),
  steel: new THREE.MeshStandardMaterial({ color: 0x9aa1aa, roughness: 0.35, metalness: 0.9 }),
  darkMetal: new THREE.MeshStandardMaterial({ color: 0x2c2f35, roughness: 0.42, metalness: 0.75 }),
  black: new THREE.MeshStandardMaterial({ color: 0x17181c, roughness: 0.55, metalness: 0.1 }),
  carbon: new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.3, metalness: 0.35 }),
  seat: new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.82, metalness: 0 }),
  gold: new THREE.MeshStandardMaterial({ color: 0xe0a83a, roughness: 0.24, metalness: 1 }),
  plate: new THREE.MeshStandardMaterial({ color: 0xf0efe8, roughness: 0.5 }),
  white: new THREE.MeshStandardMaterial({ color: 0xf2f2f0, roughness: 0.45 }),
  headGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 3.0, 2.5) }),
  cyanGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 2.8, 3.2) }),
  amberGlow: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.6, 0.3) }),
  leather: new THREE.MeshStandardMaterial({ color: 0x18191c, roughness: 0.6, metalness: 0.05 }),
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
