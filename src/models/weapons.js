import * as THREE from 'three';
import { MAT, paint } from './materials.js';

// 近战武器模型。握点在原点，沿 +y 伸出。userData.len 为长度。

const lathe = (pts, mat, seg = 16) => { const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg), mat); return m; };
const M = (geo, mat, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; };

function pipe() {
  const g = new THREE.Group();
  g.add(lathe([[0, -0.1], [0.019, -0.1], [0.019, 0.62], [0.029, 0.622], [0.029, 0.69], [0.02, 0.69], [0.02, 0.64], [0, 0.64]], MAT.steel, 18));
  g.add(lathe([[0.0215, -0.09], [0.0235, -0.08], [0.0235, 0.07], [0.0215, 0.08]], MAT.leather, 14));
  const el = M(new THREE.TorusGeometry(0.03, 0.021, 10, 14, Math.PI / 2), MAT.steel, -0.03, 0.69, 0);
  g.add(el);
  g.userData.len = 0.72;
  return g;
}
function bat() {
  const g = new THREE.Group();
  g.add(lathe([[0, -0.13], [0.026, -0.13], [0.028, -0.115], [0.017, -0.1], [0.0155, 0.1], [0.021, 0.28], [0.032, 0.48], [0.036, 0.6], [0.034, 0.68], [0.024, 0.715], [0, 0.72]], MAT.wood, 20));
  g.add(lathe([[0.0168, -0.1], [0.0195, -0.09], [0.0185, 0.12], [0.0165, 0.13]], MAT.leather, 14));
  // 钉子 + 缠绕铁丝
  for (let i = 0; i < 16; i += 1) {
    const a = i * 2.4;
    const n = M(new THREE.CylinderGeometry(0.0022, 0.0035, 0.05, 6), MAT.steel, Math.cos(a) * 0.045, 0.46 + (i / 16) * 0.2, Math.sin(a) * 0.045);
    n.rotation.set(0, -a, -Math.PI / 2);
    g.add(n);
  }
  g.userData.len = 0.7;
  return g;
}
function prod() {
  const g = new THREE.Group();
  g.add(lathe([[0, -0.11], [0.02, -0.11], [0.022, 0.09], [0.034, 0.1], [0.034, 0.112], [0.02, 0.12], [0.02, 0.44], [0, 0.45]], MAT.black, 16));
  g.add(lathe([[0.0212, 0.2], [0.0225, 0.205], [0.0225, 0.3], [0.0212, 0.305]], paint(0xf2c418, { metal: 0.2, rough: 0.4 }), 14));
  for (const x of [-0.012, 0.012]) g.add(M(new THREE.CylinderGeometry(0.0035, 0.0035, 0.07, 6), MAT.chrome, x, 0.48, 0));
  g.add(M(new THREE.SphereGeometry(0.013, 10, 8), MAT.cyanGlow, 0, 0.515, 0));
  g.userData.len = 0.56;
  return g;
}
function baton() {
  const g = new THREE.Group();
  g.add(lathe([[0, -0.14], [0.016, -0.135], [0.018, 0.0], [0.016, 0.02], [0.0165, 0.5], [0.01, 0.52], [0, 0.522]], MAT.black, 14));
  const h = M(new THREE.CapsuleGeometry(0.014, 0.09, 4, 10), MAT.black, 0.06, 0.03, 0);
  h.rotation.z = Math.PI / 2;
  g.add(h);
  g.userData.len = 0.54;
  return g;
}
function crowbar() {
  const g = new THREE.Group();
  const red = paint(0xb81d1a, { metal: 0.4, rough: 0.45 });
  const c = new THREE.CatmullRomCurve3([[0, -0.12, 0], [0, 0.45, 0], [0, 0.6, 0], [0.035, 0.665, 0], [0.09, 0.655, 0], [0.12, 0.6, 0]].map((p) => new THREE.Vector3(...p)));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(c, 40, 0.0135, 6), red));
  const tip = M(new THREE.BoxGeometry(0.012, 0.055, 0.036), MAT.steel, 0.124, 0.58, 0);
  tip.rotation.z = 0.25;
  g.add(tip);
  g.userData.len = 0.66;
  return g;
}
function pan() {
  const g = new THREE.Group();
  g.add(M(new THREE.CapsuleGeometry(0.014, 0.2, 4, 10), MAT.black, 0, 0.0, 0));
  g.add(M(new THREE.BoxGeometry(0.02, 0.16, 0.01), MAT.steel, 0, 0.18, 0));
  const d = lathe([[0, 0], [0.115, 0], [0.142, 0.042], [0.147, 0.042], [0.119, -0.006], [0, -0.006]], new THREE.MeshStandardMaterial({ color: 0x23252a, roughness: 0.42, metalness: 0.8, side: THREE.DoubleSide }), 32);
  d.rotation.x = Math.PI / 2;
  d.position.y = 0.39;
  g.add(d);
  g.userData.len = 0.46;
  return g;
}
function katana() {
  const g = new THREE.Group();
  g.add(lathe([[0, -0.15], [0.0155, -0.15], [0.0145, 0.1], [0, 0.1]], new THREE.MeshStandardMaterial({ color: 0x7a1420, roughness: 0.7 }), 12));
  g.add(lathe([[0, 0.1], [0.04, 0.1], [0.04, 0.108], [0, 0.108]], MAT.gold, 20));
  const s = new THREE.Shape();
  s.moveTo(-0.014, 0.108); s.quadraticCurveTo(-0.022, 0.5, 0.012, 0.86); s.lineTo(0.02, 0.89); s.quadraticCurveTo(0.012, 0.5, 0.014, 0.108);
  const blade = new THREE.ExtrudeGeometry(s, { depth: 0.002, bevelEnabled: true, bevelSize: 0.002, bevelThickness: 0.002, bevelSegments: 1, curveSegments: 20 });
  g.add(M(blade, new THREE.MeshStandardMaterial({ color: 0xf0f4fa, roughness: 0.07, metalness: 1 }), 0, 0, -0.001));
  g.userData.len = 0.88;
  return g;
}
const LINKS = 13;
function chain() {
  const g = new THREE.Group();
  const geo = new THREE.TorusGeometry(0.02, 0.0062, 7, 14);
  geo.scale(1, 1.5, 1);
  const m = new THREE.InstancedMesh(geo, MAT.chrome, LINKS);
  m.frustumCulled = false;
  g.add(m);
  g.add(M(new THREE.CylinderGeometry(0.02, 0.02, 0.09, 10), MAT.leather));
  g.userData.len = 0.72;
  g.userData.chain = { m, p: null };
  return g;
}

// 顺序与 data.js 的 WEAPONS 对应
export const WEAPON_BUILDERS = [null, pipe, chain, bat, prod, baton, crowbar, pan, katana];

const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _v = new THREE.Vector3();
const _d = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3(1, 1, 1);
const UP = new THREE.Vector3(0, 1, 0);
const YR = new THREE.Quaternion().setFromAxisAngle(UP, Math.PI / 2);

// 铁链：Verlet 绳索，在车手局部坐标里模拟，挥击时甩直、平时下垂飘动
export function updateChain(w, dt, base, dir, tension, windZ) {
  const c = w.userData.chain;
  const L = 0.055;
  if (!c.p) { c.p = []; for (let i = 0; i < LINKS; i += 1) c.p.push({ x: base.clone().addScaledVector(dir, i * L), o: base.clone().addScaledVector(dir, i * L) }); }
  dt = Math.min(dt, 0.033);
  if (dt > 0) {
    for (let i = 0; i < LINKS; i += 1) {
      const n = c.p[i];
      _v.copy(n.x).sub(n.o).multiplyScalar(0.94);
      if (_v.lengthSq() > 0.09) _v.setLength(0.3);
      n.o.copy(n.x);
      n.x.add(_v);
      n.x.y -= 9.8 * dt * dt * (1 - tension);
      n.x.z += windZ * dt * dt;
      n.x.addScaledVector(_d.copy(base).addScaledVector(dir, i * L).sub(n.x), tension * 0.5);
    }
    for (let k = 0; k < 5; k += 1) {
      c.p[0].x.copy(base);
      for (let i = 1; i < LINKS; i += 1) {
        const a = c.p[i - 1].x; const b = c.p[i].x;
        _v.subVectors(b, a);
        const l = _v.length() || 1e-4;
        const f = (l - L) / l;
        if (i === 1) b.addScaledVector(_v, -f); else { a.addScaledVector(_v, f * 0.5); b.addScaledVector(_v, -f * 0.5); }
      }
    }
  }
  for (let i = 0; i < LINKS; i += 1) {
    const a = c.p[Math.max(0, i - 1)].x; const b = c.p[Math.min(LINKS - 1, i + 1)].x;
    _d.subVectors(b, a).normalize();
    _q.setFromUnitVectors(UP, _d);
    if (i % 2) _q.multiply(_q2.copy(YR));
    c.m.setMatrixAt(i, _m.compose(c.p[i].x, _q, _s));
  }
  c.m.instanceMatrix.needsUpdate = true;
}
