import * as THREE from 'three';
import { MAT, tailGlow } from './materials.js';
import { Rider } from './rider.js';
import { liveryPaint, CARBON, TIRE, dashTexture } from './paint.js';
import { M, FLAME } from './bikeMats.js';
import { buildWheel } from './bikeParts.js';
import { STYLES } from './bikeStyles.js';
import { rbox, setDetail } from '../gfx/shape.js';

// 摩托模型。车壳用放样曲面和曲面片塑形，机械件（发动机、排气、链条、卡钳、减震弹簧、管线、仪表）逐件建模，
// 前叉总成独立转向，前后轮独立滚动。车身坐标：原点在两轮中间的地面，-z 为车头。
// 具体零件在 bikeParts.js，各车型造型在 bikeStyles.js。

export const BIKE_SPEC = {
  naked: { fr: 0.315, rr: 0.32, fw: 0.12, rw: 0.17, fz: -0.72, rz: 0.69, head: [0, 1.0, -0.46], seat: [0, 1.035, 0.17], grips: [[-0.36, 1.075, -0.4], [0.36, 1.075, -0.4]], pegs: [[-0.21, 0.43, 0.24], [0.21, 0.43, 0.24]], tuck: 0.4, exhaust: [[0.24, 0.62, 0.8]], lamp: [0, 0.96, -0.72] },
  sport: { fr: 0.31, rr: 0.32, fw: 0.12, rw: 0.19, fz: -0.72, rz: 0.68, head: [0, 0.97, -0.44], seat: [0, 1.055, 0.26], grips: [[-0.31, 0.935, -0.43], [0.31, 0.935, -0.43]], pegs: [[-0.2, 0.5, 0.34], [0.2, 0.5, 0.34]], tuck: 0.84, footPitch: 0.42, exhaust: [[0.24, 0.6, 0.76]], lamp: [0, 0.86, -0.95] },
  super: { fr: 0.31, rr: 0.325, fw: 0.125, rw: 0.2, fz: -0.73, rz: 0.69, head: [0, 0.97, -0.44], seat: [0, 1.065, 0.28], grips: [[-0.31, 0.93, -0.44], [0.31, 0.93, -0.44]], pegs: [[-0.2, 0.52, 0.36], [0.2, 0.52, 0.36]], tuck: 0.9, footPitch: 0.45, exhaust: [[-0.075, 0.965, 0.92], [0.075, 0.965, 0.92]], lamp: [0, 0.85, -0.96] },
  ev: { fr: 0.315, rr: 0.325, fw: 0.125, rw: 0.2, fz: -0.74, rz: 0.71, head: [0, 0.98, -0.45], seat: [0, 1.05, 0.24], grips: [[-0.32, 0.97, -0.43], [0.32, 0.97, -0.43]], pegs: [[-0.2, 0.49, 0.32], [0.2, 0.49, 0.32]], tuck: 0.76, footPitch: 0.38, exhaust: [[0, 0.72, 0.9]], lamp: [0, 0.88, -0.95] },
  dirt: { fr: 0.36, rr: 0.345, fw: 0.09, rw: 0.13, fz: -0.77, rz: 0.72, head: [0, 1.14, -0.5], seat: [0, 1.17, 0.12], grips: [[-0.4, 1.25, -0.42], [0.4, 1.25, -0.42]], pegs: [[-0.21, 0.47, 0.16], [0.21, 0.47, 0.16]], tuck: 0.3, exhaust: [[0.2, 0.94, 0.8]], lamp: [0, 1.1, -0.72] },
  cruiser: { fr: 0.345, rr: 0.335, fw: 0.14, rw: 0.21, fz: -0.98, rz: 0.72, head: [0, 0.98, -0.56], seat: [0, 0.87, 0.24], grips: [[-0.42, 1.13, -0.2], [0.42, 1.13, -0.2]], pegs: [[-0.27, 0.36, -0.4], [0.27, 0.36, -0.4]], tuck: 0.06, footPitch: -0.35, exhaust: [[0.27, 0.35, 0.98], [0.27, 0.46, 0.93]], lamp: [0, 0.93, -0.82] },
  cop: { fr: 0.335, rr: 0.33, fw: 0.13, rw: 0.18, fz: -0.88, rz: 0.72, head: [0, 1.0, -0.54], seat: [0, 0.95, 0.22], grips: [[-0.39, 1.12, -0.3], [0.39, 1.12, -0.3]], pegs: [[-0.27, 0.4, -0.16], [0.27, 0.4, -0.16]], tuck: 0.14, exhaust: [[0.27, 0.4, 0.92]], lamp: [0, 0.94, -0.9] },
};
const SPEC = BIKE_SPEC;
let DASH = null;

export class BikeModel {
  constructor({ style = 'naked', color = 0xffc629, accent = 0x16181c, rider = {}, cop = false, noRider = false, livery = {}, detail = 1 }) {
    setDetail(detail);
    this.style = cop ? 'cop' : style;
    const spec = SPEC[this.style];
    this.spec = spec;
    this.group = new THREE.Group();
    this.group.rotation.order = 'YXZ';
    this.body = new THREE.Group(); // 簧上质量
    this.group.add(this.body);
    this.tail = tailGlow();
    if (!DASH) DASH = { lcd: new THREE.MeshBasicMaterial({ map: dashTexture('lcd') }), round: new THREE.MeshBasicMaterial({ map: dashTexture('round') }) };

    const L = STYLES[this.style];
    this.paint = liveryPaint({
      color: cop ? 0xf2f3f5 : color, accent: cop ? 0x17306e : accent, pattern: livery.pattern || L.pattern, lights: L.lights || 'none',
      decals: livery.decals || (L.decals ? L.decals(accent, livery) : null), third: livery.third, matte: livery.matte, metal: L.metal,
    });
    this.plain = liveryPaint({ color: cop ? 0x17306e : accent, accent: color, matte: livery.matte });
    const { chassis, front } = L.make({ spec, paint: this.paint, plain: this.plain, tail: this.tail, style: this.style, dash: DASH });
    this.chassis = chassis;
    this.body.add(chassis);

    // 转向轴
    const axle = new THREE.Vector3(0, spec.fr, spec.fz);
    const head = new THREE.Vector3(...spec.head);
    this.steerAxis = head.clone().sub(axle).setX(0).normalize();
    this.steer = new THREE.Group();
    this.steer.position.copy(head);
    front.position.copy(head).negate();
    this.steer.add(front);
    this.group.add(this.steer);

    // 车轮
    this.wheels = [];
    const fw = buildWheel(spec.fr, spec.fw, this.style, true, color);
    fw.position.set(0, spec.fr - head.y, spec.fz - head.z);
    this.steer.add(fw);
    this.wheels.push({ obj: fw, r: spec.fr });
    const rw = buildWheel(spec.rr, spec.rw, this.style, false, color);
    rw.position.set(0, spec.rr, spec.rz);
    this.group.add(rw);
    this.wheels.push({ obj: rw, r: spec.rr });

    setDetail(1);
    if (cop) this.addCopLights();

    // 氮气火焰
    this.flames = [];
    for (const ex of spec.exhaust) {
      const g = new THREE.Group();
      g.position.set(...ex);
      for (const r of [0, Math.PI / 2]) {
        const c = new THREE.CylinderGeometry(0.045, 0.004, 0.85, 12, 1, true);
        c.rotateX(-Math.PI / 2);
        c.translate(0, 0, 0.45);
        const m = new THREE.Mesh(c, FLAME);
        m.rotation.z = r;
        g.add(m);
      }
      g.visible = false;
      this.body.add(g);
      this.flames.push(g);
    }

    this.anchors = { seat: spec.seat, grips: spec.grips.map((g) => [...g]), pegs: spec.pegs, tuck: spec.tuck, footPitch: spec.footPitch };
    this.susp = 0;
    this.suspV = 0;
    if (!noRider) {
      this.rider = new Rider({ ...rider, cop });
      this.group.add(this.rider.root);
      this.rider.updateRide(0.016, this.anchors, 0);
    }
  }

  addCopLights() {
    this.copLights = [];
    const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 0.4, 0.25) });
    const blue = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.2, 11) });
    const off = new THREE.MeshStandardMaterial({ color: 0x20242c, roughness: 0.2 });
    for (const [x, mat] of [[-0.09, red], [0.09, blue]]) {
      const m = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.07, 6, 14), mat);
      m.rotation.z = Math.PI / 2;
      m.position.set(x, 1.5, 0.84);
      const f = new THREE.Mesh(rbox(0.09, 0.035, 0.03, 0.01), mat);
      f.position.set(x * 2.1, 0.86, -0.9);
      this.body.add(m, f);
      this.copLights.push({ m, f, on: mat, off });
    }
  }

  setLod(l) {
    if (this.rider) this.rider.setLod(l);
  }

  // 每帧：轮子滚动、转向、悬挂、火焰、刹车灯、警灯
  animate(dt, speed, time, { nitro = false, brake = false, steer = 0, load = 0 } = {}) {
    for (const w of this.wheels) w.obj.rotation.x -= (speed * dt) / w.r;
    this.steer.quaternion.setFromAxisAngle(this.steerAxis, -steer * 0.16);
    // 悬挂：弹簧阻尼
    const h = Math.min(dt, 0.03);
    const a = -this.susp * 190 - this.suspV * 14 + load * 60 + (speed > 5 ? (Math.random() - 0.5) * Math.min(9, speed * 0.2) : 0);
    this.suspV += a * h;
    this.susp = Math.max(-0.07, Math.min(0.05, this.susp + this.suspV * h));
    this.body.position.y = this.susp * 0.6;
    this.body.rotation.x = this.susp * 0.22 - (brake ? 0.018 : 0);
    FLAME.uniforms.uT.value = time;
    for (const f of this.flames) {
      f.visible = nitro;
      if (nitro) f.scale.set(0.9 + Math.random() * 0.3, 0.9 + Math.random() * 0.3, 0.85 + Math.random() * 0.4);
    }
    this.tail.color.setRGB(brake ? 9 : 2.2, brake ? 0.35 : 0.08, brake ? 0.2 : 0.06);
    if (this.copLights) {
      const ph = Math.floor(time * 9) % 6;
      this.copLights.forEach((l, i) => {
        const on = i === 0 ? ph === 0 || ph === 2 : ph === 3 || ph === 5;
        l.m.material = on ? l.on : l.off;
        l.f.material = on ? l.on : l.off;
      });
    }
  }

  updateRider(dt, lean, extra = {}) {
    if (!this.rider || this.rider.root.parent !== this.group) return;
    this.rider.updateRide(dt, this.anchors, lean, extra);
    this.rider.root.position.y += this.susp * 0.75;
  }

  exhaustWorld(i, out) {
    out.set(...this.spec.exhaust[i % this.spec.exhaust.length]);
    out.z += 0.1;
    return this.group.localToWorld(out);
  }

  headlightWorld(out) {
    out.set(...this.spec.lamp);
    out.z -= 0.12;
    return this.group.localToWorld(out);
  }

  dispose() {
    const kill = (o) => { if (o.isMesh && !o.isSkinnedMesh) o.geometry.dispose(); };
    this.group.traverse(kill);
    if (this.rider) {
      // 摔车时车手可能不在车上，单独释放
      if (this.rider.root.parent !== this.group) this.rider.root.traverse(kill);
      this.rider.dispose();
    }
    this.tail.dispose();
    this.paint.dispose();
    this.plain.dispose();
  }
}

export { MAT, M, CARBON, TIRE };
