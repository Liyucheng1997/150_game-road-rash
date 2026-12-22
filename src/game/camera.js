import * as THREE from 'three';
import { damp, clamp, rb } from '../core/util.js';

// 追尾 / 远景 / 车手视角；摔车时盯住车手，完赛后环绕运镜

const tmp = new THREE.Vector3();
const look = new THREE.Vector3();
const pos = new THREE.Vector3();

export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.mode = 0;
    this.fov = 62;
    this.shake = 0;
    this.pos = new THREE.Vector3(0, 4, 20);
    this.look = new THREE.Vector3(0, 1, 0);
    this.roll = 0;
    this.orbit = 0;
    this.shakeOn = true;
  }

  addShake(v) {
    if (this.shakeOn) this.shake = Math.max(this.shake, v);
  }

  snap() {
    this.snapNext = true;
  }

  update(dt, race) {
    const cam = this.camera;
    const p = race.player;
    const track = race.track;
    this.shake = Math.max(0, this.shake - dt * 2.6);
    let lambda = 7;
    let fovTarget = 62;

    if (race.koCam) {
      // 击倒特写：贴地侧拍被打飞的人
      const k = race.koCam;
      const c = k.r.crash;
      if (c) {
        track.project(c.rs, c.rx, look, 1.0 + (c.phase === 'fly' ? c.rh * 0.62 : 0));
        track.project(c.rs + (k.a > 0.5 ? 4.6 : -3.4), c.rx + k.side * (5.4 - k.t * 0.6), pos, 0.8 + k.a * 1.2);
      }
      this.pos.copy(pos);
      this.look.copy(look);
      lambda = 60;
      fovTarget = 42;
      this.fov = 42;
    } else if (race.state === 'finished' || race.state === 'over') {
      // 环绕运镜
      this.orbit += dt * 0.45;
      const target = p.mode === 'ride' ? p : null;
      const s = target ? p.s : p.crash.rs;
      const x = target ? p.x : p.crash.rx;
      track.project(s, x, look, 1.2 + (target ? p.y - track.elevationAt(p.s) : 0));
      pos.set(look.x + Math.sin(this.orbit) * 7.5, look.y + 2.4, look.z + Math.cos(this.orbit) * 7.5);
      lambda = 3;
      fovTarget = 55;
    } else if (p.mode !== 'ride') {
      const c = p.crash;
      track.project(c.rs, c.rx, look, 0.8 + (c.phase === 'fly' ? c.rh : 0));
      track.project(c.rs - 9, c.rx * 0.6, pos, 4.2);
      lambda = 4;
      fovTarget = 58;
    } else {
      const air = p.y - track.elevationAt(p.s);
      if (this.mode === 2) {
        // 车手视角
        const m = p.mesh;
        tmp.set(0, 1.78 + (p.model.anchors.seat[1] - 1.06), p.model.anchors.seat[2] - 0.28);
        m.localToWorld(tmp);
        pos.copy(tmp);
        track.project(p.s + 40, p.x * 0.2, look, 1.2 + air);
        lambda = 40;
        fovTarget = 70 + p.v * 0.22;
      } else {
        const far = this.mode === 1;
        const back = far ? 11.5 : 7.2;
        const up = far ? 5.0 : 3.1;
        track.project(p.s - back, p.x * 0.75, pos, up + air * 0.75 + p.v * (far ? 0.02 : 0.012));
        track.project(p.s + (far ? 26 : 18), p.x * 0.55, look, 1.2 + air * 0.8);
        fovTarget = 60 + p.v * 0.24;
        lambda = 9;
      }
      if (p.nitro) fovTarget += 12;
      if (race.rageT > 0) fovTarget -= 14;
      // 空中特技时拉远仰拍
      if (p.air && (p.flip || p.roll)) { pos.y -= 0.9; fovTarget += 6; }
    }

    if (this.snapNext) {
      this.pos.copy(pos);
      this.look.copy(look);
      this.snapNext = false;
    } else {
      const k = 1 - Math.exp(-lambda * dt);
      this.pos.lerp(pos, k);
      this.look.lerp(look, 1 - Math.exp(-Math.max(lambda, 10) * dt));
    }
    cam.position.copy(this.pos);
    if (this.shake > 0) {
      cam.position.x += rb(-1, 1) * this.shake * 0.25;
      cam.position.y += rb(-1, 1) * this.shake * 0.18;
    }
    cam.lookAt(this.look);
    const rollTarget = p.mode === 'ride' && race.state === 'racing' ? -p.lean * (this.mode === 2 ? 0.7 : 0.18) : 0;
    this.roll = damp(this.roll, rollTarget, 5, dt);
    cam.rotateZ(this.roll);
    this.fov = damp(this.fov, clamp(fovTarget, 50, 96), 4, dt);
    cam.fov = this.fov;
    cam.updateProjectionMatrix();
  }

  // 菜单/车库：围绕停在路边的摩托缓慢旋转
  updateMenu(dt, target, dist = 6.5, height = 1.6, speed = 0.18) {
    if (this.debug) {
      const d = this.debug;
      this.camera.position.set(target.x + Math.sin(d.az) * Math.cos(d.el) * d.dist, target.y + d.y + Math.sin(d.el) * d.dist, target.z + Math.cos(d.az) * Math.cos(d.el) * d.dist);
      this.camera.lookAt(target.x + (d.x || 0), target.y + d.y, target.z + (d.z || 0));
      this.camera.fov = d.fov;
      this.camera.updateProjectionMatrix();
      return;
    }
    this.orbit += dt * speed;
    pos.set(target.x + Math.sin(this.orbit) * dist, target.y + height, target.z + Math.cos(this.orbit) * dist);
    this.pos.lerp(pos, 1 - Math.exp(-3 * dt));
    this.camera.position.copy(this.pos);
    look.set(target.x, target.y + 0.8, target.z);
    this.look.lerp(look, 1 - Math.exp(-4 * dt));
    this.camera.lookAt(this.look);
    this.fov = damp(this.fov, 45, 3, dt);
    this.camera.fov = this.fov;
    this.camera.updateProjectionMatrix();
  }
}
