import * as THREE from 'three';
import { clamp, lerp } from '../core/util.js';
import { bodyGeometry, outfitMaterial, DirectSkeleton, BONES, B, REST, L_UPPER, L_FORE, L_THIGH, L_SHIN } from './human.js';
import { buildHead } from './head.js';
import { WEAPON_BUILDERS, updateChain } from './weapons.js';

// 车手动画：姿态参数 → 脊柱/两段骨 IK → 16 根骨骼矩阵 → 蒙皮人体。
// 骑行时手握车把、脚踩脚踏；出拳、踢腿、蓄力、翻滚、奔跑、剧情站姿都由程序生成。

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const BACK = V(0, 0, 1);
const FWD = V(0, 0, -1);
const _d = V(); const _p = V(); const _t = V(); const _u = V(); const _x = V(); const _y = V(); const _z = V(); const _w = V();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const damp = (a, b, l, dt) => lerp(a, b, 1 - Math.exp(-l * dt));

function frame(out, pos, yDir, zRef) {
  _y.copy(yDir).normalize();
  _z.copy(zRef).addScaledVector(_y, -zRef.dot(_y));
  if (_z.lengthSq() < 1e-8) _z.set(0, 0, 1).addScaledVector(_y, -_y.z);
  _z.normalize();
  _x.crossVectors(_y, _z);
  return out.makeBasis(_x, _y, _z).setPosition(pos);
}
const vec = (a) => V(a[0], a[1], a[2]);
const sub = (a, b) => vec(a).sub(vec(b));

const REST_INV = (() => {
  const R = REST;
  const F = [];
  const put = (n, p, y, z) => { F[B[n]] = frame(new THREE.Matrix4(), vec(p), y, z).invert(); };
  put('pelvis', R.hipC, UP, BACK);
  put('spine', R.base, sub(R.mid, R.base), BACK);
  put('chest', R.mid, sub(R.chest, R.mid), BACK);
  put('neck', R.chest, sub(R.head, R.chest), BACK);
  ['L', 'R'].forEach((s, i) => {
    put(`uarm${s}`, R.sh[i], sub(R.el[i], R.sh[i]), BACK);
    put(`farm${s}`, R.el[i], sub(R.hd[i], R.el[i]), BACK);
    put(`hand${s}`, R.hd[i], sub(R.hd[i], R.el[i]), FWD);
    put(`thigh${s}`, R.hip[i], sub(R.kn[i], R.hip[i]), FWD);
    put(`shin${s}`, R.kn[i], sub(R.an[i], R.kn[i]), FWD);
    put(`foot${s}`, R.an[i], UP, BACK);
  });
  return F;
})();

// 两段骨 IK；bend 输出关节弯曲方向
function solve2(a, target, l1, l2, pole, mid, end, bend) {
  _d.subVectors(target, a);
  let dist = _d.length();
  dist = clamp(dist, Math.abs(l1 - l2) + 0.05, l1 + l2 - 0.002);
  _d.normalize();
  end.copy(a).addScaledVector(_d, dist);
  const ca = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - ca * ca));
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_p.lengthSq() < 1e-6) _p.set(0, 0, 1);
  _p.normalize();
  bend.copy(_p);
  mid.copy(a).addScaledVector(_d, ca).addScaledVector(_p, h);
}

export class Rider {
  constructor(o = {}) {
    const look = o.look || {};
    const cop = !!o.cop;
    this.root = new THREE.Group();
    this.root.name = 'rider';
    const build = look.build || 'normal';
    this.geoHi = bodyGeometry(build, 0);
    this.geoLo = bodyGeometry(build, 1);
    this.outfit = outfitMaterial({
      jacket: o.jacket ?? 0x1c1f26, stripe: o.stripe ?? 0xffffff, pants: o.pants ?? 0x222a38, glove: look.glove, skin: look.face && look.face.skin,
      style: cop ? 3 : look.style ?? 0, emblem: cop ? '公路警察' : look.emblem, sub: cop ? 'HIGHWAY' : look.sub, ink: look.ink,
    });
    this.body = new THREE.SkinnedMesh(this.geoHi, this.outfit);
    this.body.castShadow = true;
    this.body.receiveShadow = true;
    this.body.frustumCulled = false;
    this.skel = new DirectSkeleton();
    this.body.bindMode = 'detached';
    this.body.bind(this.skel, new THREE.Matrix4());
    this.root.add(this.body);

    this.head = buildHead(cop
      ? { gear: 'open', helmet: o.helmet, helmetStripe: o.helmetStripe, pattern: 0, face: { skin: 0xc48a66, glasses: 'gold', beard: 'mustache', hairColor: 0x2a1c12, jaw: 1.1, ...(look.face || {}) } }
      : { gear: 'full', pattern: 0, ...look, helmet: o.helmet, helmetStripe: o.helmetStripe }, look.hi);
    this.root.add(this.head);

    const J = { base: V(), mid: V(), chest: V(), headC: V(), dir1: V(), dir2: V(), right: V(1), back: V(), hipR: V(1) };
    for (const k of ['sh', 'el', 'hd', 'hip', 'kn', 'an', 'ab', 'lb']) J[k] = [V(), V()];
    this.j = J;
    this.pose = {
      tuck: 0.4, bodyLean: 0, look: 0, twist: 0, nod: 0, tilt: 0, lift: 0,
      hand: [V(), V()], foot: [V(), V()], grip: [1, 1], footPitch: [0, 0],
      handPole: [V(-0.9, -0.5, 0.75), V(0.9, -0.5, 0.75)], footPole: [V(-0.3, 0.35, -1), V(0.3, 0.35, -1)],
    };
    this.frames = BONES.map(() => new THREE.Matrix4());

    this.weaponGroup = new THREE.Group();
    this.root.add(this.weaponGroup);
    this.weapons = [];
    this.weaponDir = V(0, 1, 0);
    this.setWeapon(0);
    this.anim = { swing: null, kick: null, windup: 0, windSide: 1, hurt: 0, hurtSide: 1, cheer: 0, taunt: 0, t: Math.random() * 10, speed: 0 };
  }

  setLod(l) {
    const g = l ? this.geoLo : this.geoHi;
    if (this.body.geometry !== g) this.body.geometry = g;
  }

  setWeapon(id) {
    this.weaponId = id;
    if (id > 0 && !this.weapons[id]) {
      const w = WEAPON_BUILDERS[id]();
      w.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      // 铁链在身体坐标系模拟，其他武器随手
      if (w.userData.chain) this.root.add(w); else this.weaponGroup.add(w);
      this.weapons[id] = w;
    }
    this.weapons.forEach((w, i) => { if (w) w.visible = i === id; });
  }

  swing(side, dur = 0.34, heavy = false) {
    this.anim.swing = { t: 0, dur: heavy ? dur * 1.45 : dur * 1.1, side: side >= 0 ? 1 : -1, heavy, kind: Math.random() < 0.5 ? 0 : 1 };
    this.anim.windup = 0;
  }

  kick(side) {
    this.anim.kick = { t: 0, dur: 0.46, side: side >= 0 ? 1 : -1 };
  }

  hurt(side = 1) {
    this.anim.hurt = 0.5;
    this.anim.hurtSide = side;
  }

  cheer() {
    this.anim.cheer = 1.0;
  }

  // 骑行姿态
  updateRide(dt, anchors, lean, extra = {}) {
    const P = this.pose;
    const A = this.anim;
    A.t += dt;
    const seat = anchors.seat;
    const sp = extra.speed ?? 20;
    A.hurt = Math.max(0, A.hurt - dt);
    const hw = A.hurt > 0 ? Math.sin((0.5 - A.hurt) * 16) * A.hurt * 1.1 * A.hurtSide : 0;
    P.tuck = damp(P.tuck, anchors.tuck + (extra.tuckBoost || 0) + (A.hurt > 0 ? -0.15 : 0), 7, dt);
    P.bodyLean = damp(P.bodyLean, lean * 0.62 + hw, 11, dt);
    P.look = damp(P.look, (extra.look || 0) + lean * 0.35, 7, dt);
    P.twist = damp(P.twist, lean * 0.18, 9, dt);
    P.tilt = damp(P.tilt, -lean * 0.55 + hw * 0.5, 8, dt);
    P.nod = 0;
    P.lift = damp(P.lift, extra.stand || 0, 9, dt);
    const buzz = Math.sin(A.t * 47) * 0.0016 * Math.min(1, sp / 30);
    // 入弯时身体向内侧挂出
    this.root.position.set(seat[0] + P.bodyLean * 0.11, seat[1] - 0.045 + buzz + P.lift * 0.14, seat[2] - P.lift * 0.05);
    this.root.quaternion.identity();
    const rx = this.root.position.x; const ry = this.root.position.y; const rz = this.root.position.z;
    for (let i = 0; i < 2; i += 1) {
      const g = anchors.grips[i];
      P.hand[i].set(g[0] - rx, g[1] - ry + 0.045, g[2] - rz + 0.078);
      P.grip[i] = 1;
      const pg = anchors.pegs[i];
      P.foot[i].set(pg[0] - rx, pg[1] - ry + 0.095, pg[2] - rz + 0.055);
      P.footPitch[i] = anchors.footPitch ?? 0.18;
    }
    if (anchors.tuck < 0.12) { P.handPole[0].set(-0.8, -0.9, 0.35); P.handPole[1].set(0.8, -0.9, 0.35); } else { P.handPole[0].set(-1, -0.55, 0.6); P.handPole[1].set(1, -0.55, 0.6); }
    P.footPole[0].set(-0.32 - Math.max(0, -lean) * 0.7, 0.35, -1);
    P.footPole[1].set(0.32 + Math.max(0, lean) * 0.7, 0.35, -1);

    if (A.swing) {
      const s = A.swing;
      s.t += dt;
      const k = s.t / s.dur;
      const i = s.side > 0 ? 1 : 0;
      const armed = this.weaponId > 0;
      const wind = armed ? _t.set(s.side * 0.34, 0.86 + (s.heavy ? 0.08 : 0), 0.3) : _t.set(s.side * 0.26, 0.5, 0.2);
      const hit = armed ? _u.set(s.side * 0.72, s.kind && !s.heavy ? 0.62 : 0.4, -0.16) : _u.set(s.side * 0.78, 0.6, -0.12);
      const thru = _w.set(s.side * 0.5, 0.12, -0.42);
      const grip = P.hand[i].clone();
      const h = P.hand[i];
      if (k < 0.34) h.lerpVectors(grip, wind, ease(k / 0.34));
      else if (k < 0.52) h.lerpVectors(wind, hit, ((k - 0.34) / 0.18) ** 1.6);
      else if (k < 0.7 && armed) h.lerpVectors(hit, thru, ease((k - 0.52) / 0.18));
      else h.lerpVectors(armed ? thru : hit, grip, ease((k - 0.7) / 0.3));
      P.grip[i] = k > 0.93 ? 1 : 0;
      P.look = lerp(P.look, s.side * 0.95, 0.35);
      const tw = k < 0.36 ? -ease(k / 0.36) : k < 0.56 ? lerp(-1, 1, (k - 0.36) / 0.2) : 1 - ease((k - 0.56) / 0.44);
      P.twist += s.side * tw * (s.heavy ? 0.75 : 0.5);
      P.bodyLean += s.side * 0.3 * Math.sin(clamp(k, 0, 1) * Math.PI);
      P.lift = Math.max(P.lift, Math.sin(clamp(k, 0, 1) * Math.PI) * (s.heavy ? 0.9 : 0.45));
      if (s.t >= s.dur) A.swing = null;
    } else if (A.windup > 0) {
      const i = A.windSide > 0 ? 1 : 0;
      const k = ease(clamp(A.windup * 3.4, 0, 1));
      P.hand[i].lerp(this.weaponId > 0 ? _t.set(A.windSide * 0.34, 0.9, 0.3) : _t.set(A.windSide * 0.3, 0.52, 0.24), k);
      P.grip[i] = 0;
      P.look = lerp(P.look, A.windSide * 0.9, 0.3);
      P.twist -= A.windSide * 0.55 * k;
      P.lift = Math.max(P.lift, k * 0.4);
    } else if (A.cheer > 0) {
      A.cheer -= dt;
      const k = ease(Math.sin(clamp(A.cheer, 0, 1) * Math.PI) * 1.4);
      P.hand[0].lerp(_t.set(-0.3, 1.02 + Math.sin(A.t * 18) * 0.05, -0.05), k);
      if (k > 0.1) P.grip[0] = 0;
      P.nod = k * 0.15;
    }
    if (A.kick) {
      const kk = A.kick;
      kk.t += dt;
      const k0 = kk.t / kk.dur;
      const i = kk.side > 0 ? 1 : 0;
      const k = k0 < 0.3 ? ease(k0 / 0.3) * 0.35 : k0 < 0.5 ? lerp(0.35, 1, (k0 - 0.3) / 0.2) : 1 - ease((k0 - 0.5) / 0.5);
      if (k0 < 0.3) P.foot[i].lerp(_t.set(kk.side * 0.34, -0.12, -0.12), ease(k0 / 0.3));
      else P.foot[i].lerp(_t.set(kk.side * 0.92, -0.06, -0.02), k);
      P.footPitch[i] = lerp(P.footPitch[i], -0.5, k);
      P.bodyLean -= kk.side * 0.36 * k;
      P.look = lerp(P.look, kk.side * 0.9, 0.3);
      if (kk.t >= kk.dur) A.kick = null;
    }
    // 迎风的辫子
    if (this.head.userData.tail) this.head.userData.tail.rotation.x = -clamp(sp / 34, 0, 1.25) + Math.sin(A.t * 13) * 0.12;
    this.solve(dt, sp);
  }

  // 自由姿态。mode: tumble / lie / getup / run / stand / 剧情站姿（idle, cross, hips, point, fist, phone, sit）
  updateFree(dt, mode, phase = 0) {
    const P = this.pose;
    const A = this.anim;
    A.t += dt;
    const t = A.t;
    if (mode !== 'idle') { A.swing = null; A.kick = null; A.windup = 0; }
    P.grip[0] = 0; P.grip[1] = 0; P.lift = 0; P.nod = 0; P.tilt = 0; P.twist = 0;
    P.footPitch[0] = 0; P.footPitch[1] = 0;
    P.handPole[0].set(-0.6, -0.4, 1); P.handPole[1].set(0.6, -0.4, 1);
    P.footPole[0].set(-0.2, 0.2, -1); P.footPole[1].set(0.2, 0.2, -1);
    const br = Math.sin(t * 1.7) * 0.006;
    if (mode === 'tumble') {
      P.tuck = 0.55 + Math.sin(t * 7) * 0.5;
      P.bodyLean = Math.sin(t * 9) * 0.4;
      P.twist = Math.sin(t * 11) * 0.5;
      P.tilt = Math.sin(t * 8) * 0.4;
      for (let i = 0; i < 2; i += 1) {
        const s = i ? 1 : -1;
        P.hand[i].set(s * (0.52 + Math.sin(t * 13 + i) * 0.15), 0.6 + Math.cos(t * 11 + i * 2) * 0.32, -0.2 + Math.sin(t * 10 + i) * 0.35);
        P.foot[i].set(s * (0.22 + 0.12 * Math.sin(t * 6 + i)), -0.66 + Math.sin(t * 12 + i * 2) * 0.18, Math.cos(t * 9 + i * 2.2) * 0.45);
        P.footPitch[i] = 0.5;
      }
    } else if (mode === 'lie') {
      P.tuck = 0.03; P.bodyLean = 0.1; P.look = 0.5; P.twist = 0.12;
      P.hand[0].set(-0.55, 0.3, 0.1); P.hand[1].set(0.42, 0.72, 0.02);
      P.foot[0].set(-0.26, -0.8, 0.06); P.foot[1].set(0.2, -0.6, -0.2);
      P.footPitch[0] = 0.6; P.footPitch[1] = 0.4;
    } else if (mode === 'run') {
      const w = Math.sin(phase);
      P.tuck = 0.3; P.bodyLean = 0; P.twist = w * 0.22; P.look = 0;
      for (let i = 0; i < 2; i += 1) {
        const s = i ? 1 : -1;
        const a = Math.sin(phase + i * Math.PI);
        const c = Math.cos(phase + i * Math.PI);
        P.foot[i].set(s * 0.09, -0.86 + Math.max(0, c) * 0.34, -a * 0.42 + 0.02);
        P.footPitch[i] = c > 0 ? c * 0.9 : -0.1;
        P.hand[i].set(s * 0.24, 0.27 + a * 0.14, -0.1 + a * 0.32);
        P.handPole[i].set(s * 0.5, -0.4, 1);
      }
    } else {
      // 站姿
      P.tuck = 0.04 + br; P.bodyLean = 0.03 * Math.sin(t * 0.6); P.look = Math.sin(t * 0.43) * 0.12; P.nod = Math.sin(t * 0.9) * 0.03;
      P.foot[0].set(-0.15, -0.865, 0.03); P.foot[1].set(0.17, -0.865, 0.0);
      P.hand[0].set(-0.3, 0.0, -0.04 + br); P.hand[1].set(0.3, 0.0, -0.04 - br);
      if (mode === 'cross') {
        P.hand[0].set(0.13, 0.335 + br, -0.185); P.hand[1].set(-0.12, 0.29 + br, -0.2);
        P.handPole[0].set(-1, -0.7, -0.1); P.handPole[1].set(1, -0.7, -0.1);
      } else if (mode === 'hips') {
        P.hand[0].set(-0.19, 0.08, -0.03); P.hand[1].set(0.19, 0.08, -0.03); P.handPole[0].set(-1, 0.2, 0.5); P.handPole[1].set(1, 0.2, 0.5);
        P.bodyLean = 0.06;
      } else if (mode === 'point') {
        P.hand[1].set(0.2 + Math.sin(t * 2) * 0.02, 0.52, -0.62); P.twist = -0.25; P.tuck = 0.14; P.hand[0].set(-0.26, 0.04, 0.05);
      } else if (mode === 'fist') {
        P.hand[0].set(-0.16, 0.36 + Math.sin(t * 5) * 0.012, -0.32); P.hand[1].set(0.17, 0.42 - Math.sin(t * 5) * 0.012, -0.27); P.tuck = 0.18; P.foot[0].set(-0.17, -0.85, -0.16); P.foot[1].set(0.2, -0.85, 0.16); P.twist = 0.25;
        P.handPole[0].set(-0.6, -1, 0.2); P.handPole[1].set(0.6, -1, 0.2);
      } else if (mode === 'phone') {
        P.hand[1].set(0.14, 0.62, -0.1); P.handPole[1].set(1, -0.8, -0.1); P.tilt = 0.18; P.hand[0].set(-0.17, 0.1, -0.05);
      } else if (mode === 'weapon') {
        P.hand[1].set(0.3, 0.2, -0.16); P.handPole[1].set(0.9, -0.4, 0.6); P.look = 0.1; P.hand[0].set(-0.27, 0.02, -0.05);
      }
    }
    this.solve(dt, 0);
  }

  solve(dt, sp) {
    const P = this.pose;
    const J = this.j;
    const roll = -P.bodyLean * 0.5;
    const a1 = P.tuck * 0.72 - (P.tuck > 0.5 ? 0.02 : 0);
    const a2 = P.tuck * 1.32;
    J.dir1.set(0, Math.cos(a1), -Math.sin(a1)).applyAxisAngle(BACK, roll);
    J.dir2.set(0, Math.cos(a2), -Math.sin(a2)).applyAxisAngle(BACK, roll * 1.25);
    J.base.set(0, 0.07, 0.02);
    J.mid.copy(J.base).addScaledVector(J.dir1, 0.22);
    J.chest.copy(J.mid).addScaledVector(J.dir2, 0.24);
    J.right.set(1, 0, 0).applyAxisAngle(BACK, roll * 1.25).applyAxisAngle(J.dir2, -P.twist);
    J.hipR.set(1, 0, 0).applyAxisAngle(BACK, roll * 0.3);
    // 头：沿颈前伸并始终看向前方
    J.headC.copy(J.chest).addScaledVector(J.dir2, 0.085).add(_t.set(Math.sin(P.look) * 0.012 + roll * -0.05, 0.128, -0.028 - P.tuck * 0.03));
    for (let i = 0; i < 2; i += 1) {
      const s = i ? 1 : -1;
      J.sh[i].copy(J.chest).addScaledVector(J.right, s * 0.19).addScaledVector(J.dir2, -0.02);
      _t.subVectors(P.hand[i], J.sh[i]);
      J.sh[i].addScaledVector(_t, 0.055 * clamp(_t.length() / 0.5, 0, 1));
      J.hip[i].copy(J.hipR).multiplyScalar(s * 0.1).add(_u.set(0, 0, 0.03));
      solve2(J.sh[i], P.hand[i], L_UPPER, L_FORE, P.handPole[i], J.el[i], J.hd[i], J.ab[i]);
      solve2(J.hip[i], P.foot[i], L_THIGH, L_SHIN, P.footPole[i], J.kn[i], J.an[i], J.lb[i]);
    }
    const F = this.frames;
    J.back.crossVectors(J.right, J.dir2);
    frame(F[B.pelvis], _t.set(0, 0, 0.03), _u.set(0, Math.cos(P.tuck * 0.42), -Math.sin(P.tuck * 0.42)).applyAxisAngle(BACK, roll * 0.4), BACK);
    frame(F[B.spine], J.base, J.dir1, _u.set(0, 0, 1));
    frame(F[B.chest], J.mid, J.dir2, J.back);
    frame(F[B.neck], J.chest, _u.subVectors(J.headC, J.chest), J.back);
    const names = ['L', 'R'];
    // 头
    this.head.position.copy(J.headC);
    this.head.rotation.set(-0.06 - P.nod + Math.min(0.32, P.tuck * 0.3), -P.look, P.tilt * 0.8, 'YXZ');
    // 武器方向
    const A = this.anim;
    const wi = A.swing ? (A.swing.side > 0 ? 1 : 0) : A.windup > 0 ? (A.windSide > 0 ? 1 : 0) : 1;
    let k = 0;
    if (A.swing) { const q = A.swing.t / A.swing.dur; k = q < 0.34 ? 0 : q < 0.52 ? ease((q - 0.34) / 0.14) : 1 - ease((q - 0.7) / 0.3); }
    _w.subVectors(J.hd[wi], J.el[wi]).normalize(); // 前臂方向
    if (P.grip[wi]) this.weaponDir.set(wi ? 0.22 : -0.22, 0.72, 0.66).normalize();
    else this.weaponDir.set(wi ? 0.25 : -0.25, 0.85, 0.45).normalize().lerp(_w, k * 0.86).normalize();
    for (let i = 0; i < 2; i += 1) {
      const n = names[i];
      frame(F[B[`uarm${n}`]], J.sh[i], _u.subVectors(J.el[i], J.sh[i]), J.ab[i]);
      const fd = _d.subVectors(J.hd[i], J.el[i]).normalize();
      frame(F[B[`farm${n}`]], J.el[i], fd, J.ab[i]);
      // 手：握把时拇指朝内；握武器时手轴对齐武器
      const hx = _u;
      if (P.grip[i] && !(i === wi && this.weaponId > 0 && A.swing)) hx.set(-1, 0, 0);
      else if (i === wi && this.weaponId > 0) hx.copy(this.weaponDir).multiplyScalar(i ? 1 : -1);
      else hx.set(i ? -0.25 : 0.25, i ? 1 : -1, -0.2);
      hx.addScaledVector(fd, -hx.dot(fd)).normalize();
      _z.crossVectors(hx, fd);
      F[B[`hand${n}`]].makeBasis(hx, fd, _z).setPosition(J.hd[i]);
      frame(F[B[`thigh${n}`]], J.hip[i], _t.subVectors(J.kn[i], J.hip[i]), J.lb[i]);
      frame(F[B[`shin${n}`]], J.kn[i], _t.subVectors(J.an[i], J.kn[i]), J.lb[i]);
      const fp = P.footPitch[i];
      frame(F[B[`foot${n}`]], J.an[i], _t.set((i ? 0.06 : -0.06), Math.cos(fp), Math.sin(fp)), _p.set(i ? -0.16 : 0.16, 0, 1));
    }
    const out = this.skel.boneMatrices;
    for (let i = 0; i < F.length; i += 1) _m.multiplyMatrices(F[i], REST_INV[i]).toArray(out, i * 16);

    // 握点：手骨局部 (0, .08, .032)
    const hb = F[B[wi ? 'handR' : 'handL']];
    this.weaponGroup.position.set(0, 0.08, 0.032).applyMatrix4(hb);
    _q.setFromUnitVectors(UP, this.weaponDir);
    this.weaponGroup.quaternion.copy(_q);
    const w = this.weapons[this.weaponId];
    if (w && w.userData.chain) {
      const idle = !A.swing && A.windup <= 0;
      updateChain(w, dt, this.weaponGroup.position, idle ? _w.set(wi ? 0.3 : -0.3, -0.8, 0.5).normalize() : this.weaponDir, idle ? 0.02 : 0.25 + k * 0.6, 2 + sp * 0.5);
    }
  }

  // 武器尖端世界坐标（命中火花）
  weaponTip(out) {
    const w = this.weapons[this.weaponId];
    out.set(0, w ? w.userData.len : 0.1, 0).applyQuaternion(this.weaponGroup.quaternion).add(this.weaponGroup.position);
    return this.root.localToWorld(out);
  }

  dispose() {
    this.outfit.dispose();
    this.skel.dispose();
  }
}
