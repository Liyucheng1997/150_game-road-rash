import * as THREE from 'three';
import { MAT, cloth, paint } from './materials.js';
import { clamp, lerp } from '../core/util.js';

// 车手：关节位置每帧由姿态参数 + 两段骨 IK 求解，四肢用胶囊体摆放在关节之间。
// 骑行时手握车把、脚踩脚踏；出拳/踢腿/挥武器只需移动手脚目标点。摔车时脱离摩托做翻滚、躺地、奔跑、上车动画。

const UP = new THREE.Vector3(0, 1, 0);
const L_UPPER = 0.3;
const L_FORE = 0.29;
const L_THIGH = 0.43;
const L_SHIN = 0.44;

const v = () => new THREE.Vector3();
const _d = v();
const _p = v();
const _t = v();
const _m = new THREE.Matrix4();
const _x = v();
const _y = v();
const _z = v();

// 两段骨 IK：从 a 出发够到 target，pole 指定中间关节弯曲方向；结果写入 mid / end
function solve2(a, target, l1, l2, pole, mid, end) {
  _d.subVectors(target, a);
  let dist = _d.length();
  const maxLen = l1 + l2 - 0.001;
  const minLen = Math.abs(l1 - l2) + 0.02;
  dist = clamp(dist, minLen, maxLen);
  _d.normalize();
  end.copy(a).addScaledVector(_d, dist);
  const ca = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - ca * ca));
  _p.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_p.lengthSq() < 1e-6) _p.set(0, 0, 1);
  _p.normalize();
  mid.copy(a).addScaledVector(_d, ca).addScaledVector(_p, h);
}

function place(mesh, a, b) {
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  _t.subVectors(b, a).normalize();
  mesh.quaternion.setFromUnitVectors(UP, _t);
}

// 用 "上" 与 "前" 方向构建朝向
function orient(obj, up, fwd) {
  _y.copy(up).normalize();
  _z.copy(fwd).multiplyScalar(-1);
  _z.addScaledVector(_y, -_z.dot(_y)).normalize();
  _x.crossVectors(_y, _z).normalize();
  _m.makeBasis(_x, _y, _z);
  obj.quaternion.setFromRotationMatrix(_m);
}

const ease = (t) => t * t * (3 - 2 * t);

export class Rider {
  constructor({ jacket = 0x1c1f26, stripe = 0xffffff, helmet = 0xffc629, helmetStripe = 0x16181c, pants = null, cop = false } = {}) {
    this.root = new THREE.Group();
    this.root.name = 'rider';
    const jacketMat = cloth(jacket, 0.55);
    const stripeMat = cloth(stripe, 0.5);
    const pantsMat = pants != null ? cloth(pants, 0.8) : MAT.denim;
    const helmetMat = paint(helmet, { metal: 0.25, rough: 0.25 });
    const helmetStripeMat = paint(helmetStripe, { metal: 0.25, rough: 0.3 });
    const glove = MAT.leather;

    const add = (geo, mat) => {
      const m = new THREE.Mesh(geo, mat);
      m.castShadow = true;
      this.root.add(m);
      return m;
    };

    // 躯干：略扁的锥柱
    const torsoGeo = new THREE.CylinderGeometry(0.19, 0.15, 0.5, 12);
    torsoGeo.scale(1, 1, 0.72);
    this.torso = add(torsoGeo, jacketMat);
    const chestStripe = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.46, 0.02), stripeMat);
    chestStripe.position.set(0, 0, 0.1);
    this.torso.add(chestStripe);
    const backStripe = chestStripe.clone();
    backStripe.position.set(0, 0, -0.1);
    this.torso.add(backStripe);
    if (cop) {
      const badge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.07, 0.02), MAT.gold);
      badge.position.set(0.08, 0.12, -0.105);
      this.torso.add(badge);
      const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 0.05, 12), MAT.leather);
      belt.scale.z = 0.72;
      belt.position.y = -0.24;
      this.torso.add(belt);
    }
    this.pelvis = add(new THREE.BoxGeometry(0.3, 0.16, 0.22), pantsMat);
    this.shoulders = [add(new THREE.SphereGeometry(0.085, 10, 8), jacketMat), add(new THREE.SphereGeometry(0.085, 10, 8), jacketMat)];

    // 头盔：球体 + 面罩 + 条纹
    this.head = new THREE.Group();
    this.root.add(this.head);
    const shell = new THREE.Mesh(new THREE.SphereGeometry(0.155, 18, 14), helmetMat);
    shell.scale.set(1, 1.04, 1.12);
    shell.castShadow = true;
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.158, 18, 10, Math.PI * 1.2, Math.PI * 0.6, Math.PI * 0.32, Math.PI * 0.3), MAT.visor);
    visor.scale.set(1.01, 1.05, 1.13);
    const chin = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 8, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.35), helmetMat);
    chin.position.set(0, -0.02, -0.03);
    chin.scale.set(1.05, 1, 1.2);
    const hstripe = new THREE.Mesh(new THREE.TorusGeometry(0.157, 0.018, 6, 24, Math.PI), helmetStripeMat);
    hstripe.rotation.y = Math.PI / 2;
    hstripe.scale.set(1.12, 1.04, 1);
    this.head.add(shell, visor, chin, hstripe);
    if (cop) {
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.03, 0.02), MAT.gold);
      lamp.position.set(0, 0.07, -0.17);
      this.head.add(lamp);
    }
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.1, 8), MAT.leather);
    this.neck = neck;
    this.root.add(neck);

    // 四肢
    this.upper = [add(new THREE.CapsuleGeometry(0.058, L_UPPER - 0.08, 4, 10), jacketMat), add(new THREE.CapsuleGeometry(0.058, L_UPPER - 0.08, 4, 10), jacketMat)];
    this.fore = [add(new THREE.CapsuleGeometry(0.05, L_FORE - 0.06, 4, 10), jacketMat), add(new THREE.CapsuleGeometry(0.05, L_FORE - 0.06, 4, 10), jacketMat)];
    this.hands = [add(new THREE.SphereGeometry(0.062, 10, 8), glove), add(new THREE.SphereGeometry(0.062, 10, 8), glove)];
    this.thigh = [add(new THREE.CapsuleGeometry(0.078, L_THIGH - 0.12, 4, 10), pantsMat), add(new THREE.CapsuleGeometry(0.078, L_THIGH - 0.12, 4, 10), pantsMat)];
    this.shin = [add(new THREE.CapsuleGeometry(0.062, L_SHIN - 0.1, 4, 10), pantsMat), add(new THREE.CapsuleGeometry(0.062, L_SHIN - 0.1, 4, 10), pantsMat)];
    this.knees = [add(new THREE.SphereGeometry(0.07, 8, 6), MAT.leather), add(new THREE.SphereGeometry(0.07, 8, 6), MAT.leather)];
    const bootGeo = new THREE.BoxGeometry(0.11, 0.13, 0.27);
    bootGeo.translate(0, 0.02, -0.06);
    this.boots = [add(bootGeo, MAT.leather), add(bootGeo.clone(), MAT.leather)];

    // 关节缓存
    this.j = {
      base: v(), chest: v(), neck: v(), headC: v(),
      sh: [v(), v()], el: [v(), v()], hd: [v(), v()],
      hip: [v(), v()], kn: [v(), v()], an: [v(), v()],
    };
    this.pose = {
      tuck: 0.4, bodyLean: 0, look: 0,
      hand: [v(), v()], foot: [v(), v()],
      handPole: [new THREE.Vector3(-1, -0.7, 0.6), new THREE.Vector3(1, -0.7, 0.6)],
      footPole: [new THREE.Vector3(-0.35, 0.3, -1), new THREE.Vector3(0.35, 0.3, -1)],
    };

    // 武器
    this.weaponGroup = new THREE.Group();
    this.root.add(this.weaponGroup);
    this.weapons = buildWeapons();
    for (const w of this.weapons) if (w) this.weaponGroup.add(w);
    this.weaponId = 0;
    this.weaponSide = 1;
    this.setWeapon(0);

    this.anim = { swing: null, kick: null, windup: 0, windSide: 1, hurt: 0, cheer: 0, t: 0 };
  }

  setWeapon(id) {
    this.weaponId = id;
    this.weapons.forEach((w, i) => { if (w) w.visible = i === id; });
  }

  swing(side, dur = 0.34, heavy = false) {
    this.anim.swing = { t: 0, dur: heavy ? dur * 1.35 : dur, side: side >= 0 ? 1 : -1, heavy };
    this.anim.windup = 0;
  }

  kick(side) {
    this.anim.kick = { t: 0, dur: 0.42, side: side >= 0 ? 1 : -1 };
  }

  hurt() {
    this.anim.hurt = 0.45;
  }

  cheer() {
    this.anim.cheer = 0.9;
  }

  // 骑行姿态：anchors 为车把/脚踏/座位在车身坐标中的位置
  updateRide(dt, anchors, lean, extra = {}) {
    const P = this.pose;
    const A = this.anim;
    A.t += dt;
    const seat = anchors.seat;
    P.tuck = damp(P.tuck, anchors.tuck + (extra.tuckBoost || 0), 8, dt);
    const hurtWobble = A.hurt > 0 ? Math.sin(A.hurt * 40) * A.hurt * 0.5 : 0;
    A.hurt = Math.max(0, A.hurt - dt);
    P.bodyLean = damp(P.bodyLean, lean * 0.55 + hurtWobble, 10, dt);
    P.look = damp(P.look, extra.look || 0, 6, dt);
    this.root.position.set(seat[0] + P.bodyLean * 0.09, seat[1], seat[2]);
    this.root.quaternion.identity();

    for (let i = 0; i < 2; i += 1) {
      const g = anchors.grips[i];
      P.hand[i].set(g[0] - seat[0], g[1] - seat[1], g[2] - seat[2]);
      const pg = anchors.pegs[i];
      P.foot[i].set(pg[0] - seat[0], pg[1] - seat[1] + 0.06, pg[2] - seat[2] + 0.02);
    }
    // 出拳 / 挥武器
    if (A.swing) {
      const s = A.swing;
      s.t += dt;
      const k = s.t / s.dur;
      const i = s.side > 0 ? 1 : 0;
      const wind = _t.set(s.side * 0.3, 0.78, 0.28);
      const hit = _p.set(s.side * 1.0, 0.42, -0.25);
      const h = P.hand[i];
      const grip = h.clone();
      if (k < 0.38) h.lerpVectors(grip, wind, ease(k / 0.38));
      else if (k < 0.62) h.lerpVectors(wind, hit, ease((k - 0.38) / 0.24));
      else h.lerpVectors(hit, grip, ease(clamp((k - 0.62) / 0.38, 0, 1)));
      P.look = s.side * 0.6;
      P.bodyLean += s.side * 0.25 * Math.sin(clamp(k, 0, 1) * Math.PI);
      if (s.t >= s.dur) A.swing = null;
    } else if (A.windup > 0) {
      const i = A.windSide > 0 ? 1 : 0;
      P.hand[i].lerp(_t.set(A.windSide * 0.28, 0.82, 0.3), clamp(A.windup * 3, 0, 1));
      P.look = A.windSide * 0.5;
    } else if (A.cheer > 0) {
      A.cheer -= dt;
      const k = Math.sin(clamp(A.cheer / 0.9, 0, 1) * Math.PI);
      P.hand[0].lerp(_t.set(-0.25, 1.05, -0.05 + Math.sin(A.t * 20) * 0.05), k);
    }
    if (A.kick) {
      const kk = A.kick;
      kk.t += dt;
      const k = Math.sin(clamp(kk.t / kk.dur, 0, 1) * Math.PI);
      const i = kk.side > 0 ? 1 : 0;
      P.foot[i].lerp(_t.set(kk.side * 0.95, -0.2, -0.05), k);
      P.bodyLean -= kk.side * 0.2 * k;
      if (kk.t >= kk.dur) A.kick = null;
    }
    this.solve();
  }

  // 自由姿态：mode = tumble / lie / run / stand；root 的位置旋转由外部设定
  updateFree(dt, mode, phase) {
    const P = this.pose;
    const A = this.anim;
    A.t += dt;
    A.swing = null;
    A.kick = null;
    A.windup = 0;
    if (mode === 'tumble') {
      P.tuck = 0.2;
      P.bodyLean = Math.sin(A.t * 9) * 0.3;
      for (let i = 0; i < 2; i += 1) {
        const s = i ? 1 : -1;
        P.hand[i].set(s * (0.62 + Math.sin(A.t * 13 + i) * 0.1), 0.62 + Math.cos(A.t * 11 + i * 2) * 0.25, Math.sin(A.t * 10 + i) * 0.2);
        P.foot[i].set(s * 0.35, -0.72 + Math.sin(A.t * 12 + i) * 0.12, Math.cos(A.t * 9 + i) * 0.35);
      }
    } else if (mode === 'lie') {
      P.tuck = 0.05;
      P.bodyLean = 0;
      P.hand[0].set(-0.5, 0.25, 0.08);
      P.hand[1].set(0.52, 0.3, -0.04);
      P.foot[0].set(-0.22, -0.8, 0.12);
      P.foot[1].set(0.28, -0.78, -0.12);
    } else if (mode === 'run') {
      const ph = phase;
      P.tuck = 0.18;
      P.bodyLean = 0;
      for (let i = 0; i < 2; i += 1) {
        const s = i ? 1 : -1;
        const w = Math.sin(ph + i * Math.PI);
        P.foot[i].set(s * 0.12, -0.82 + Math.max(0, w) * 0.22, -w * 0.38);
        P.hand[i].set(s * 0.28, 0.28, w * 0.3);
      }
    } else {
      P.tuck = 0.05;
      P.bodyLean = 0;
      P.hand[0].set(-0.3, 0.1, -0.05);
      P.hand[1].set(0.3, 0.1, -0.05);
      P.foot[0].set(-0.12, -0.84, 0);
      P.foot[1].set(0.12, -0.84, 0);
    }
    this.solve();
  }

  solve() {
    const P = this.pose;
    const J = this.j;
    const tuck = P.tuck;
    const bl = P.bodyLean;
    // 脊柱方向：前倾 tuck、侧倾 bodyLean
    const sd = _d.set(0, Math.cos(tuck), -Math.sin(tuck));
    sd.applyAxisAngle(_z.set(0, 0, 1), -bl * 0.45);
    const dir = sd.clone();
    const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(_z.set(0, 0, 1), -bl * 0.45);
    J.base.set(0, 0.07, 0.02);
    J.chest.copy(J.base).addScaledVector(dir, 0.46);
    J.neck.copy(J.chest).addScaledVector(dir, 0.08);
    // 头部保持看向前方
    J.headC.copy(J.neck).add(_t.set(Math.sin(P.look) * 0.04, 0.12, -0.06));
    for (let i = 0; i < 2; i += 1) {
      const s = i ? 1 : -1;
      J.sh[i].copy(J.chest).addScaledVector(right, s * 0.2).addScaledVector(dir, -0.02);
      J.hip[i].set(s * 0.11, 0, 0.03);
      solve2(J.sh[i], P.hand[i], L_UPPER, L_FORE, P.handPole[i], J.el[i], J.hd[i]);
      solve2(J.hip[i], P.foot[i], L_THIGH, L_SHIN, P.footPole[i], J.kn[i], J.an[i]);
    }
    // 摆放网格
    place(this.torso, J.base, J.chest);
    orient(this.torso, _t.subVectors(J.chest, J.base), _p.set(0, 0, -1));
    this.pelvis.position.set(0, 0.02, 0.03);
    this.pelvis.rotation.set(-tuck * 0.3, 0, 0);
    place(this.neck, J.chest, J.headC);
    this.head.position.copy(J.headC);
    this.head.rotation.set(-0.1 + tuck * 0.35, -P.look, 0);
    for (let i = 0; i < 2; i += 1) {
      this.shoulders[i].position.copy(J.sh[i]);
      place(this.upper[i], J.sh[i], J.el[i]);
      place(this.fore[i], J.el[i], J.hd[i]);
      this.hands[i].position.copy(J.hd[i]);
      place(this.thigh[i], J.hip[i], J.kn[i]);
      place(this.shin[i], J.kn[i], J.an[i]);
      this.knees[i].position.copy(J.kn[i]);
      this.boots[i].position.copy(J.an[i]);
      orient(this.boots[i], _t.subVectors(J.kn[i], J.an[i]).lerp(UP, 0.6), _p.set(0, 0, -1));
    }
    // 武器握在右手；挥击时指向前臂方向，平时斜扛在肩上
    const wi = this.anim.swing ? (this.anim.swing.side > 0 ? 1 : 0) : this.anim.windup > 0 ? (this.anim.windSide > 0 ? 1 : 0) : 1;
    this.weaponGroup.position.copy(J.hd[wi]);
    const fore = _t.subVectors(J.hd[wi], J.el[wi]).normalize();
    const rest = _p.set(wi ? 0.25 : -0.25, 0.75, 0.6).normalize();
    let k = 0;
    if (this.anim.swing) k = Math.sin(clamp(this.anim.swing.t / this.anim.swing.dur, 0, 1) * Math.PI);
    else if (this.anim.windup > 0) k = 0.2;
    fore.lerp(rest, 1 - k).normalize();
    this.weaponGroup.quaternion.setFromUnitVectors(UP, fore);
  }

  // 武器尖端的世界坐标（用于命中火花）
  weaponTip(out) {
    const w = this.weapons[this.weaponId];
    const len = w ? w.userData.len : 0.1;
    out.set(0, len, 0);
    this.weaponGroup.localToWorld(out);
    return out;
  }
}

function damp(a, b, lambda, dt) {
  return lerp(a, b, 1 - Math.exp(-lambda * dt));
}

function buildWeapons() {
  const list = [null];
  // 铁管
  const pipe = new THREE.Group();
  const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.78, 10), MAT.steel);
  p1.position.y = 0.3;
  const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.05, 10), MAT.darkMetal);
  p2.position.y = 0.68;
  pipe.add(p1, p2);
  pipe.userData.len = 0.7;
  list.push(pipe);
  // 铁链
  const chain = new THREE.Group();
  for (let i = 0; i < 13; i += 1) {
    const link = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.011, 5, 10), MAT.steel);
    link.position.set(Math.sin(i * 0.35) * 0.02 * i * 0.2, 0.04 + i * 0.065, 0);
    link.rotation.set(0, i % 2 ? Math.PI / 2 : 0, 0);
    link.scale.y = 1.4;
    chain.add(link);
  }
  const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.12, 8), MAT.leather);
  chain.add(wrap);
  chain.userData.len = 0.86;
  list.push(chain);
  // 球棒
  const bat = new THREE.Mesh(new THREE.LatheGeometry(
    [[0, -0.1], [0.03, -0.1], [0.022, -0.08], [0.02, 0.2], [0.035, 0.45], [0.048, 0.66], [0.046, 0.72], [0, 0.73]].map(([r, y]) => new THREE.Vector2(r, y)), 12,
  ), MAT.wood);
  bat.castShadow = true;
  const batG = new THREE.Group();
  batG.add(bat);
  batG.userData.len = 0.7;
  list.push(batG);
  // 电击棒
  const prod = new THREE.Group();
  const h = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.028, 0.3, 8), MAT.black);
  h.position.y = 0.05;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.32, 8), paint(0xf2c418, { metal: 0.2, rough: 0.4 }));
  body.position.y = 0.36;
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 6), MAT.cyanGlow);
  tip.position.y = 0.56;
  for (const x of [-0.02, 0.02]) {
    const prong = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.08, 4), MAT.chrome);
    prong.position.set(x, 0.58, 0);
    prod.add(prong);
  }
  prod.add(h, body, tip);
  prod.userData.len = 0.6;
  list.push(prod);
  // 警棍
  const baton = new THREE.Group();
  const b1 = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.66, 10), MAT.black);
  b1.position.y = 0.26;
  const b2 = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.14, 8), MAT.black);
  b2.rotation.z = Math.PI / 2;
  b2.position.set(0.07, 0.05, 0);
  baton.add(b1, b2);
  baton.userData.len = 0.6;
  list.push(baton);
  for (const w of list) if (w) w.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return list;
}
