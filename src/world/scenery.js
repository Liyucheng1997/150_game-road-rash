import * as THREE from 'three';
import { PROP_KINDS, buildPropKind } from '../models/props.js';
import { EDGE, RAIL_X, D_MIN, D_MAX, SIDE, BARRIER } from './track.js';
import { mulberry32, noise1 } from '../core/util.js';

const tmpPos = new THREE.Vector3();
const tmpQuat = new THREE.Quaternion();
const tmpQuat2 = new THREE.Quaternion();
const tmpScale = new THREE.Vector3();
const tmpMat = new THREE.Matrix4();
const tmpOff = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const FWD = new THREE.Vector3(0, 0, 1);

// 路边布景：按主题规则把物件撒满整条赛道，每帧只把视野内的实例写进 InstancedMesh
export class Scenery {
  constructor(track, scene) {
    this.track = track;
    this.scene = scene;
    this.night = !!track.theme.night;
    this.entries = [];
    this.rnd = mulberry32(track.seed + 555);
    this.generate();
    this.entries.sort((a, b) => a.s - b.s);
    this.solids = this.entries.filter((e) => PROP_KINDS[e.k].solid && Math.abs(e.x) < 17);
    this.lamps = [];
    this.buildInstances();
  }

  add(k, s, x, o = {}) {
    const kind = PROP_KINDS[k];
    const e = {
      k,
      v: o.v != null ? o.v : Math.floor(this.rnd() * kind.variants),
      s,
      x,
      r: o.r != null ? o.r : this.rnd() * Math.PI * 2,
      sc: o.sc || 1,
      y: o.y || 0,
      oz: o.oz || 0,
      far: !!o.far,
    };
    this.entries.push(e);
    return e;
  }

  // 按密度（每 100 米个数）在一侧/两侧撒点
  scatter(k, per100, xMin, xMax, o = {}) {
    const { length } = this.track;
    const rnd = this.rnd;
    const s0 = o.s0 != null ? o.s0 : -40;
    const s1 = o.s1 != null ? o.s1 : length + D_MAX + 60;
    const step = 100 / per100;
    for (let s = s0; s < s1; s += step * (0.5 + rnd())) {
      const sides = o.side ? [o.side] : [-1, 1];
      const side = sides[Math.floor(rnd() * sides.length)];
      if (o.where && !o.where(s, side)) continue;
      const x = side * (EDGE + xMin + rnd() * (xMax - xMin));
      if (o.avoidJumps && this.track.jumps.some((j) => Math.abs(j.s - s) < 60)) continue;
      this.add(k, s, x, { sc: o.scMin ? o.scMin + rnd() * (o.scMax - o.scMin) : 1, far: o.far, r: o.face ? faceRoad(side, rnd, o.face) : undefined });
    }
  }

  // 固定间距成排
  row(k, every, xAbs, sides, o = {}) {
    const { length } = this.track;
    const s1 = length + D_MAX + 60;
    for (let s = o.s0 != null ? o.s0 : -20; s < s1; s += every) {
      for (const side of sides) {
        if (o.where && !o.where(s, side)) continue;
        const e = this.add(k, s + (o.jitter ? (this.rnd() - 0.5) * o.jitter : 0), side * xAbs, { r: o.r != null ? o.r(side) : 0, v: o.v != null ? (typeof o.v === 'function' ? o.v(s) : o.v) : undefined });
        if (o.then) o.then(e, side);
      }
    }
  }

  generate() {
    const t = this.track;
    const theme = t.theme;
    const rnd = this.rnd;
    const len = t.length;
    const sideType = (s, side) => t.sideAt(s, side);
    const railOn = (s, side) => t.barrierAt(s, side) === BARRIER.RAIL;
    const notCliff = (s, side) => t.sideAt(s, side) !== SIDE.CLIFF;

    // 通用：飞坡预警牌 + 弯道导向牌
    for (const j of t.jumps) {
      this.add('warnSign', j.s - 150, EDGE + 2.4, { v: 0, r: 0 });
      this.add('warnSign', j.s - 150, -(EDGE + 2.4), { v: 0, r: 0 });
    }
    for (let s = 200; s < len + 200; s += 22) {
      const c = t.curvatureAt(s + 30);
      if (Math.abs(c) > 0.0027) {
        const outside = c > 0 ? -1 : 1;
        const x = outside * (railOn(s, outside) ? RAIL_X + 0.7 : t.barrierAt(s, outside) === BARRIER.WALL ? EDGE + 1.2 : EDGE + 1.8);
        this.add('chevron', s, x, { v: c > 0 ? 1 : 0, r: 0 });
      }
    }

    switch (theme.props) {
      case 'country': {
        this.row('pole', 48, EDGE + 2.8, [1], { jitter: 4, where: (s) => t.barrierAt(s, 1) === BARRIER.NONE });
        const farm = (s) => noise1(s / 320, t.seed + 3) > 0.05;
        this.row('fence', 4.1, EDGE + 4.6, [-1, 1], { where: (s) => farm(s), r: () => 0, v: (s) => (noise1(s / 700, t.seed) > 0 ? 1 : 0) });
        this.scatter('oak', 3.2, 6.5, 22, { where: (s) => !farm(s), avoidJumps: true, scMin: 0.85, scMax: 1.25 });
        this.scatter('pine', 1.2, 7, 22, { where: (s) => !farm(s), scMin: 0.9, scMax: 1.2 });
        this.scatter('bush', 4, 3.5, 18);
        this.scatter('oak', 9, 26, 112, { far: true, scMin: 1, scMax: 1.6 });
        this.scatter('pine', 4, 30, 112, { far: true, scMin: 1, scMax: 1.5 });
        this.scatter('hay', 1.5, 16, 60, { where: (s) => farm(s) });
        this.scatter('house', 0.4, 16, 32, { face: true });
        this.scatter('barn', 0.12, 24, 44, { face: true });
        for (let s = 500; s < len; s += 800 + rnd() * 400) {
          const side = rnd() < 0.5 ? -1 : 1;
          const x = side * (EDGE + 30 + rnd() * 16);
          this.add('windmill', s, x, { r: 0 });
          this.add('windmillBlades', s, x, { r: 0, y: 9.4, oz: 0.75 });
        }
        this.row('billboard', 430, EDGE + 7.5, [-1, 1], { s0: 260, jitter: 120, r: (side) => side * -0.25, where: () => rnd() < 0.55 });
        this.add('gasStation', Math.min(len * 0.45, 1800), EDGE + 13, { r: -Math.PI / 2 });
        this.row('warnSign', 850, EDGE + 2.4, [1], { s0: 500, v: 1, r: () => 0 });
        break;
      }
      case 'coast': {
        const flatR = (s) => sideType(s, 1) === SIDE.FLAT;
        this.scatter('palm', 2.6, 4.5, 14, { where: notCliff, scMin: 0.9, scMax: 1.3 });
        this.scatter('palm', 4, 18, 60, { side: 1, far: true, where: flatR, scMin: 1, scMax: 1.4 });
        this.scatter('rockCoast', 3, 8, 40, { side: -1, scMin: 1, scMax: 2.2 });
        this.scatter('rockGray', 1.5, 6, 30, { side: 1, where: (s) => sideType(s, 1) === SIDE.CLIFF, scMin: 1.2, scMax: 2.4 });
        this.scatter('bush', 3, 3.5, 16, { side: 1 });
        this.scatter('beachHut', 0.55, 22, 40, { side: -1, where: (s) => sideType(s, -1) === SIDE.BEACH, face: true });
        this.scatter('lifeguard', 0.25, 30, 45, { side: -1, where: (s) => sideType(s, -1) === SIDE.BEACH, face: true });
        this.scatter('house', 0.35, 16, 30, { side: 1, where: flatR, face: true });
        this.scatter('sailboat', 1.4, 70, 112, { side: -1, far: true });
        for (let s = 700; s < len; s += 1500 + rnd() * 600) this.add('lighthouse', s, EDGE + 42, { r: 0 });
        this.row('streetLamp', 60, EDGE + 1.9, [1], { r: () => -Math.PI / 2, where: (s) => t.barrierAt(s, 1) !== BARRIER.WALL });
        this.row('billboard', 520, EDGE + 7.5, [1], { s0: 300, jitter: 150, r: () => -0.25, where: (s) => flatR(s) });
        break;
      }
      case 'desert': {
        this.scatter('saguaro', 2.4, 4.5, 20, { avoidJumps: true, scMin: 0.9, scMax: 1.3 });
        this.scatter('barrelCactus', 2.5, 3, 16);
        this.scatter('rockRed', 1.6, 6, 26, { scMin: 0.8, scMax: 1.8 });
        this.scatter('deadTree', 0.8, 5, 24);
        this.scatter('saguaro', 5, 24, 110, { far: true, scMin: 1, scMax: 1.4 });
        this.scatter('rockRed', 3, 26, 110, { far: true, scMin: 1.5, scMax: 3.5 });
        this.scatter('mesa', 0.9, 70, 112, { far: true, scMin: 0.8, scMax: 1.4 });
        this.row('pole', 56, EDGE + 3, [-1], { jitter: 5 });
        this.row('skullSign', 700, EDGE + 3, [1], { s0: 350, r: () => 0.2 });
        this.add('gasStation', len * 0.3, -(EDGE + 13), { r: Math.PI / 2 });
        this.add('gasStation', len * 0.75, EDGE + 13, { r: -Math.PI / 2 });
        this.row('billboard', 500, EDGE + 8, [-1, 1], { s0: 250, jitter: 150, r: (side) => side * -0.25, where: () => rnd() < 0.5 });
        break;
      }
      case 'city': {
        for (const side of [-1, 1]) {
          let s = -30;
          while (s < len + D_MAX + 60) {
            const gap = 20 + rnd() * 8;
            this.add('building', s, side * (EDGE + 16 + rnd() * 4), { r: side < 0 ? Math.PI / 2 : -Math.PI / 2 });
            s += gap;
          }
          s = -20;
          while (s < len + D_MAX + 60) {
            this.add('building', s, side * (EDGE + 44 + rnd() * 30), { r: side < 0 ? Math.PI / 2 : -Math.PI / 2, sc: 1.2 + rnd() * 0.8, far: true });
            s += 26 + rnd() * 12;
          }
        }
        this.row('streetLamp', 32, EDGE + 1.7, [-1, 1], { r: (side) => (side < 0 ? Math.PI / 2 : -Math.PI / 2) });
        this.row('cityTree', 32, EDGE + 3.8, [-1, 1], { s0: -4, r: () => rnd() * 6 });
        this.row('trafficLight', 260, EDGE + 1.7, [-1, 1], { s0: 140, r: (side) => (side < 0 ? 0.3 : -0.3) });
        this.row('busStop', 420, EDGE + 3.2, [-1, 1], { s0: 200, r: (side) => (side < 0 ? Math.PI / 2 : -Math.PI / 2), where: () => rnd() < 0.6 });
        this.row('billboard', 300, EDGE + 7, [-1, 1], { s0: 150, jitter: 60, r: (side) => side * -0.3, where: () => rnd() < 0.5 });
        break;
      }
      case 'alpine': {
        this.scatter('snowPine', 5, 5, 28, { avoidJumps: true, scMin: 0.9, scMax: 1.4 });
        this.scatter('snowPine', 12, 28, 112, { far: true, scMin: 1, scMax: 1.6 });
        this.scatter('rockSnow', 2.5, 5, 26, { scMin: 0.9, scMax: 2 });
        this.scatter('rockSnow', 2, 30, 110, { far: true, scMin: 2, scMax: 4 });
        this.row('snowPole', 24, EDGE + 0.8, [-1, 1], { where: (s, side) => !railOn(s, side) });
        this.scatter('chalet', 0.3, 18, 36, { where: (s, side) => sideType(s, side) !== SIDE.CLIFF, face: true });
        this.row('warnSign', 900, EDGE + 2.4, [1, -1], { s0: 450, v: 1, r: () => 0, where: (s, side) => !railOn(s, side) });
        this.row('billboard', 900, EDGE + 7.5, [1], { s0: 400, r: () => -0.25, where: (s) => sideType(s, 1) !== SIDE.CLIFF && sideType(s, 1) !== SIDE.DROP });
        break;
      }
      default:
        break;
    }
  }

  buildInstances() {
    const window = D_MAX - D_MIN + 60;
    // 统计每个 (种类, 变体, 远近) 在任意视窗内的最大数量
    const groups = new Map();
    for (const e of this.entries) {
      const key = `${e.k}|${e.v}|${e.far ? 1 : 0}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(e);
      e.key = key;
    }
    this.instances = new Map();
    const kindCache = new Map();
    for (const [key, list] of groups) {
      let max = 0;
      let j = 0;
      for (let i = 0; i < list.length; i += 1) {
        while (list[i].s - list[j].s > window) j += 1;
        max = Math.max(max, i - j + 1);
      }
      const [k, v, far] = key.split('|');
      if (!kindCache.has(k)) kindCache.set(k, buildPropKind(k, this.night));
      const layers = kindCache.get(k)[Number(v)];
      const kind = PROP_KINDS[k];
      const meshes = layers.map((l) => {
        const m = new THREE.InstancedMesh(l.geo, l.mat, max + 2);
        m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.castShadow = !l.glow && far === '0' && !kind.noShadow;
        m.receiveShadow = !l.glow;
        m.frustumCulled = false;
        m.count = 0;
        this.scene.add(m);
        return m;
      });
      this.instances.set(key, { meshes, n: 0, kind });
    }
  }

  update(time) {
    const t = this.track;
    const vs = t.view.s;
    const lo = vs + D_MIN - 12;
    const hi = vs + D_MAX + 20;
    for (const inst of this.instances.values()) inst.n = 0;
    this.lamps.length = 0;
    const entries = this.entries;
    // 二分查找窗口起点
    let a = 0;
    let b = entries.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (entries[m].s < lo) a = m + 1;
      else b = m;
    }
    const water = t.waterLevel != null ? t.waterLevel - t.view.e : 0;
    for (let i = a; i < entries.length; i += 1) {
      const e = entries[i];
      if (e.s > hi) break;
      const inst = this.instances.get(e.key);
      const kind = inst.kind;
      const yaw = t.projectGround(e.s, e.x, tmpPos, 0);
      if (kind.water) tmpPos.y = water - 0.2;
      tmpPos.y += e.y;
      tmpQuat.setFromAxisAngle(UP, -yaw + e.r);
      if (e.oz) {
        tmpOff.set(0, 0, e.oz).applyQuaternion(tmpQuat);
        tmpPos.add(tmpOff);
      }
      if (kind.spin) {
        tmpQuat2.setFromAxisAngle(FWD, time * 1.6 + e.s);
        tmpQuat.multiply(tmpQuat2);
      }
      if (kind.water) {
        tmpQuat2.setFromAxisAngle(FWD, Math.sin(time * 1.3 + e.s) * 0.06);
        tmpQuat.multiply(tmpQuat2);
      }
      tmpScale.setScalar(e.sc);
      tmpMat.compose(tmpPos, tmpQuat, tmpScale);
      for (const m of inst.meshes) m.setMatrixAt(inst.n, tmpMat);
      inst.n += 1;
      if (kind.lamp && this.night) {
        const d = e.s - vs;
        if (d > -8 && d < 170) {
          tmpOff.set(0, 7.6, 2.2).applyQuaternion(tmpQuat);
          this.lamps.push({ x: tmpPos.x + tmpOff.x, y: tmpPos.y + tmpOff.y, z: tmpPos.z + tmpOff.z, d });
        }
      }
    }
    for (const inst of this.instances.values()) {
      for (const m of inst.meshes) {
        m.count = inst.n;
        m.instanceMatrix.needsUpdate = true;
      }
    }
  }

  // 查询 (s, x) 附近是否撞上实心物件
  collide(s, x, ds = 1.6, pad = 0.55) {
    const list = this.solids;
    let a = 0;
    let b = list.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (list[m].s < s - ds) a = m + 1;
      else b = m;
    }
    for (let i = a; i < list.length && list[i].s <= s + ds; i += 1) {
      const e = list[i];
      const r = PROP_KINDS[e.k].radius * e.sc;
      if (Math.abs(e.x - x) < r + pad) return e;
    }
    return null;
  }

  // 前方一段距离内某条横向位置上是否有障碍（AI 用）
  obstacleAhead(s, x, dist, pad = 1) {
    return this.collide(s + dist / 2, x, dist / 2, pad);
  }

  dispose() {
    for (const inst of this.instances.values()) {
      for (const m of inst.meshes) {
        this.scene.remove(m);
        m.geometry.dispose();
        m.dispose();
      }
    }
    this.instances.clear();
  }
}

function faceRoad(side, rnd, jitter) {
  const base = side < 0 ? Math.PI / 2 : -Math.PI / 2;
  return base + (rnd() - 0.5) * (jitter === true ? 0.5 : jitter);
}

export { PROP_KINDS };
