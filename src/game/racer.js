import * as THREE from 'three';
import { clamp, approach, damp, rb } from '../core/util.js';
import { EDGE, BARRIER } from '../world/track.js';

// 车手实体：玩家 / 对手 / 警察共用同一套骑行物理、腾空、摔车流程。

export const GRAVITY = 12.5;
const CENTRIFUGAL = 0.55;
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const qa = new THREE.Quaternion();
const ea = new THREE.Euler();

export class Racer {
  constructor(opts) {
    Object.assign(this, {
      kind: 'rival', name: '', color: 0xffffff, isPlayer: false,
      s: 0, x: 0, v: 0, latV: 0, lean: 0, steer: 0,
      y: 0, vy: 0, air: false, airT: 0, pitch: 0,
      stamina: 100, maxStamina: 100, hp: 100, maxHp: 100, weapon: 0,
      mode: 'ride', crash: null, stun: 0, attackCd: 0, pending: null, windup: 0, windSide: 1, windTarget: null,
      lastHitBy: null, lastHitT: -99, finishTime: null, nitro: false, braking: false,
      flip: 0, roll: 0, flipV: 0, rollV: 0, animMul: 1, dashT: 0,
      draft: 0, offroad: false, scrape: 0, wobble: 0, launch: 0, grudge: 0,
    }, opts);
    this.model = opts.model;
    this.mesh = this.model.group;
    this.rider = this.model.rider;
  }

  get riding() {
    return this.mode === 'ride';
  }

  // ---------------------------------------------------------------- 骑行物理
  // ctl: { throttle 0~1, brake 0~1, steer -1~1, nitro bool }
  ride(dt, ctl, race) {
    const st = this.stats;
    const track = race.track;
    this.stun = Math.max(0, this.stun - dt);
    this.wobble = Math.max(0, this.wobble - dt);
    const stunned = this.stun > 0;
    let steer = ctl.steer;
    if (stunned) steer = Math.sin(race.time * 17 + this.s) * 0.8;
    if (this.wobble > 0) steer += Math.sin(race.time * 22) * this.wobble;
    this.steer = steer;

    const nitroMul = ctl.nitro ? 1.35 * (st.nitroPower || 1) : 1;
    const draftMul = 1 + this.draft * 0.07;
    let top = st.maxSpeed * nitroMul * draftMul * (ctl.topMul || 1);
    this.nitro = ctl.nitro;
    this.braking = ctl.brake > 0.1;

    // 越野路面
    const ax = Math.abs(this.x);
    this.offroad = ax > EDGE + 0.2;
    if (this.offroad) {
      const cap = 20 + st.offroad * 27;
      top = Math.min(top, cap);
    }
    if (this.launch > 0) this.launch -= dt;

    if (ctl.brake > 0.1) {
      this.v = approach(this.v, 0, 30 * ctl.brake * dt);
    } else if (ctl.throttle > 0.05 || ctl.nitro) {
      const boost = ctl.nitro ? 22 : 0;
      const k = clamp(this.v / top, 0, 1.2);
      const a = (st.accel + boost) * Math.max(0.12, 1 - k * k * 0.85) * Math.max(ctl.throttle, ctl.nitro ? 1 : 0);
      if (this.v > top) this.v = approach(this.v, top, (this.offroad ? 22 - st.offroad * 14 : 9) * dt);
      else this.v = Math.min(top, this.v + a * dt);
    } else {
      this.v = approach(this.v, 0, (4 + this.v * 0.02) * dt);
    }
    if (!this.air) this.v = Math.max(0, this.v - track.slopeAt(this.s) * GRAVITY * 0.75 * dt);
    if (this.offroad && this.v > top) this.v = approach(this.v, top, (24 - st.offroad * 15) * dt);

    // 转向与离心力
    const maxLat = st.handling * (0.45 + 0.55 * Math.min(this.v / 32, 1)) * (this.air ? 0.35 : 1);
    this.latV = approach(this.latV, steer * maxLat, (40 / st.weight) * dt);
    this.x += this.latV * dt;
    if (!this.air) this.x -= track.curvatureAt(this.s) * this.v * this.v * CENTRIFUGAL * dt;
    this.s += this.v * dt;

    this.vertical(dt, track);
    if (this.isPlayer) this.tricks(dt, ctl);
    this.barriers(dt, race);

    const c = track.curvatureAt(this.s);
    const targetLean = clamp(steer * 0.32 + c * this.v * this.v * 0.022, -0.75, 0.75);
    this.lean = damp(this.lean, targetLean, 7, dt);
  }

  // 腾空判定：弹道轨迹高于路面即离地
  vertical(dt, track) {
    const ground = track.elevationAt(this.s);
    this.gy = ground;
    if (this.air) {
      this.vy -= GRAVITY * dt;
      this.y += this.vy * dt;
      this.airT += dt;
      if (this.y <= ground) {
        const impact = track.slopeAt(this.s) * this.v - this.vy;
        this.y = ground;
        this.air = false;
        this.landed = { airT: this.airT, impact };
        this.vy = track.slopeAt(this.s) * this.v;
      }
    } else {
      const predicted = this.y + this.vy * dt - 0.5 * GRAVITY * dt * dt;
      if (this.v > 18 && predicted > ground + 0.05) {
        this.air = true;
        this.airT = 0;
        this.vy -= GRAVITY * dt;
        this.y = predicted;
      } else {
        this.y = ground;
        // 用后向坡度：坡顶处保留上冲速度，路面下落时才能腾空
        this.vy = ((ground - track.elevationAt(this.s - 2.5)) / 2.5) * this.v;
      }
    }
  }

  // 空中特技：按住刹车后空翻，按住踢腿横滚；松手后自动回正到最近的整圈
  tricks(dt, ctl) {
    const TAU = Math.PI * 2;
    if (this.air) {
      // 只有真正飞起来才触发，小颠簸里刹车不会误翻
      const up = this.airT > 0.12 && (this.y - this.gy > 0.7 || Math.abs(this.flip) + Math.abs(this.roll) > 0.5) && !this.auto;
      const f = up && ctl.brake > 0.1 ? 1 : 0;
      const r = up && ctl.kickHeld ? (ctl.steer < -0.1 ? -1 : 1) : 0;
      this.flipV = damp(this.flipV, f * 7.6, 14, dt);
      this.rollV = damp(this.rollV, r * 8.4, 14, dt);
      this.flip += this.flipV * dt;
      this.roll += this.rollV * dt;
      if (!f) this.flip = damp(this.flip, Math.round(this.flip / TAU + 0.12) * TAU, 7, dt);
      if (!r) this.roll = damp(this.roll, Math.round(this.roll / TAU) * TAU, 7, dt);
    }
    if (this.landed) {
      const err = Math.max(Math.abs(this.flip - Math.round(this.flip / TAU) * TAU), Math.abs(this.roll - Math.round(this.roll / TAU) * TAU));
      this.landed.turns = Math.abs(Math.round(this.flip / TAU)) + Math.abs(Math.round(this.roll / TAU));
      this.landed.err = err;
      this.flip = 0; this.roll = 0; this.flipV = 0; this.rollV = 0;
    }
  }

  barriers(dt, race) {
    const track = race.track;
    for (const side of [-1, 1]) {
      const lim = track.limitAt(this.s, side);
      if (side * this.x > lim) {
        const b = track.barrierAt(this.s, side);
        const into = Math.abs(this.latV) + Math.abs(track.curvatureAt(this.s) * this.v * this.v * CENTRIFUGAL);
        this.x = side * lim;
        this.latV = -side * Math.min(4, into * 0.4);
        if (b !== BARRIER.NONE) {
          this.v *= 1 - 0.35 * dt;
          this.scrape = 0.15;
          race.onScrape(this, side, into);
        }
      }
    }
    this.scrape = Math.max(0, this.scrape - dt);
  }

  // ---------------------------------------------------------------- 摔车

  startCrash(race, cause, severity = 1) {
    if (this.mode !== 'ride') return;
    this.mode = 'crash';
    const rider = this.rider;
    const v = this.v;
    this.crash = {
      phase: 'fly', t: 0, cause,
      rs: this.s, rx: this.x, rh: 1.1 + (this.y - race.track.elevationAt(this.s)),
      vs: v * 0.55 + 2, vx: this.latV * 0.5 + rb(-2, 2), vh: 3.5 + v * 0.06 * severity,
      spinX: rb(5, 9) * (Math.random() < 0.5 ? -1 : 1), spinZ: rb(-3, 3),
      bs: this.s, bx: this.x, bv: v * 0.8, bt: 0, tip: Math.random() < 0.5 ? -1.45 : 1.45, spin: rb(-2, 2),
      rot: new THREE.Euler(0, 0, 0, 'YXZ'),
    };
    this.air = false;
    this.flip = 0; this.roll = 0; this.flipV = 0; this.rollV = 0; this.tele = null;
    this.v = 0;
    this.latV = 0;
    this.pending = null;
    this.windup = 0;
    if (rider) {
      race.scene.attach(rider.root);
      rider.anim.swing = null;
      rider.anim.kick = null;
    }
    this.model.flames.forEach((f) => { f.visible = false; });
    this.nitro = false;
  }

  updateCrash(dt, race) {
    const c = this.crash;
    const track = race.track;
    c.t += dt;
    // 摩托滑行翻滚
    c.bs += c.bv * dt;
    c.bv = approach(c.bv, 0, 22 * dt);
    c.bx = clamp(c.bx + Math.sin(c.spin) * c.bv * 0.06 * dt, -track.limitAt(c.bs, -1), track.limitAt(c.bs, 1));
    c.bt += c.spin * dt * (c.bv / 20);
    if (c.bv > 6 && Math.random() < 0.6) race.fxScrape(this);

    if (c.phase === 'fly') {
      c.vh -= GRAVITY * dt;
      c.rs += c.vs * dt;
      c.rx += c.vx * dt;
      c.rh += c.vh * dt;
      c.vs = approach(c.vs, 0, 3 * dt);
      c.rot.x += c.spinX * dt;
      c.rot.z += c.spinZ * dt;
      if (c.rh <= 0.25 && c.vh < 0) {
        if (c.vh < -6 && c.vs > 6) {
          // 弹一下继续滚
          c.vh = -c.vh * 0.35;
          c.vs *= 0.6;
          c.rh = 0.25;
          race.onRiderBounce(this, false);
        } else {
          c.rh = 0.25;
          c.phase = 'down';
          c.t = 0;
          race.onRiderBounce(this, true);
        }
      }
    } else if (c.phase === 'slide') {
      c.rs += c.vs * dt;
      c.vs = approach(c.vs, 0, 14 * dt);
    } else if (c.phase === 'down') {
      c.rs += c.vs * dt;
      c.vs = approach(c.vs, 0, 16 * dt);
      if (c.t > (this.isPlayer ? 0.9 : 1.4) && c.vs < 1 && c.bv < 1) {
        if (!race.canGetUp(this)) return;
        c.phase = 'run';
        c.t = 0;
        c.rh = 0;
      }
    } else if (c.phase === 'run') {
      const ds = c.bs - c.rs;
      const dx = c.bx - c.rx;
      const dist = Math.hypot(ds, dx);
      if (dist < 0.8) {
        c.phase = 'mount';
        c.t = 0;
        c.fromS = c.rs;
        c.fromX = c.rx;
      } else {
        const sp = this.isPlayer ? 7.2 : 5.8;
        c.rs += (ds / dist) * sp * dt;
        c.rx += (dx / dist) * sp * dt;
        c.face = Math.atan2(dx, -ds);
      }
    } else if (c.phase === 'mount') {
      const k = Math.min(1, c.t / 0.42);
      c.rs = c.fromS + (c.bs - c.fromS) * k;
      c.rx = c.fromX + (c.bx - c.fromX) * k;
      c.rh = Math.sin(k * Math.PI) * 0.6;
      if (k >= 1) this.remount(race);
    }
  }

  remount(race) {
    const c = this.crash;
    this.mode = 'ride';
    this.s = c.bs;
    this.x = clamp(c.bx, -(EDGE - 1.5), EDGE - 1.5);
    this.v = 0;
    this.latV = 0;
    this.lean = 0;
    this.y = race.track.elevationAt(this.s);
    this.vy = 0;
    this.crash = null;
    this.stamina = Math.max(this.stamina, this.maxStamina * 0.5);
    this.invuln = 1.2;
    if (this.rider) {
      this.mesh.add(this.rider.root);
    }
    race.onRemount(this);
  }

  // ---------------------------------------------------------------- 渲染

  render(dt, race, visible) {
    const track = race.track;
    const m = this.mesh;
    const time = race.time;
    if (this.mode === 'ride') {
      if (!visible) {
        m.visible = false;
        return;
      }
      m.visible = true;
      const ground = track.elevationAt(this.s);
      const yaw = track.project(this.s, this.x, tmp, this.y - ground);
      m.position.copy(tmp);
      const slope = track.slopeAt(this.s);
      let pitch = Math.atan(slope);
      if (this.air) pitch = Math.atan(this.vy / Math.max(8, this.v)) * 0.8;
      // 起步翘头 / 急刹点头
      let wheelie = 0;
      if (this.launch > 0) wheelie = Math.sin(clamp(this.launch / 0.8, 0, 1) * Math.PI) * 0.32;
      if (this.braking && this.v > 12) wheelie -= 0.06;
      this.pitch = damp(this.pitch, pitch + wheelie, 10, dt);
      const bounce = this.offroad && !this.air ? Math.sin(time * 31 + this.s) * 0.05 : 0;
      m.position.y += Math.max(0, bounce);
      m.rotation.set(this.pitch, -yaw - this.latV * 0.012, -this.lean);
      if (this.flip || this.roll) {
        // 绕车身重心翻转
        tmp2.set(0, 0.8, 0).applyQuaternion(m.quaternion);
        m.position.add(tmp2);
        qa.setFromEuler(ea.set(this.flip, 0, -this.roll, 'XYZ'));
        m.quaternion.multiply(qa);
        m.position.sub(tmp2.set(0, 0.8, 0).applyQuaternion(m.quaternion));
      }
      this.model.setLod(Math.abs(this.s - track.view.s) > 38 ? 1 : 0);
      this.model.animate(dt, this.v, time, { nitro: this.nitro, brake: this.braking, steer: this.steer * 0.6 + this.lean * 0.5, load: this.air ? 0.6 : 0 });
      if (this.rider) {
        this.rider.anim.windup = this.windup;
        this.rider.anim.windSide = this.windSide;
        this.model.updateRider(dt * this.animMul, this.lean * 1.2, { tuckBoost: this.nitro ? 0.15 : 0, speed: this.v, stand: this.air ? 1 : 0 });
      }
    } else {
      const c = this.crash;
      m.visible = true;
      // 倒地摩托
      const yaw = track.project(c.bs, c.bx, tmp, 0.05);
      m.position.copy(tmp);
      const tipTarget = c.phase === 'mount' ? 0 : c.tip;
      m.rotation.set(0, -yaw + c.bt, damp(m.rotation.z, tipTarget, c.phase === 'mount' ? 12 : 5, dt));
      this.model.animate(dt, c.bv, time, { brake: false });
      // 车手
      const r = this.rider;
      if (r) {
        const ryaw = track.project(c.rs, c.rx, tmp2, 0);
        const root = r.root;
        if (c.phase === 'fly') {
          root.position.copy(tmp2).setY(tmp2.y + c.rh);
          ea.set(c.rot.x, -ryaw, c.rot.z, 'YXZ');
          root.quaternion.setFromEuler(ea);
          r.updateFree(dt, 'tumble');
        } else if (c.phase === 'down' || c.phase === 'slide') {
          root.position.copy(tmp2).setY(tmp2.y + 0.22);
          ea.set(-Math.PI / 2 + 0.1, -ryaw + 0.4, 0.2, 'YXZ');
          qa.setFromEuler(ea);
          root.quaternion.slerp(qa, 1 - Math.exp(-14 * dt));
          r.updateFree(dt, 'lie');
        } else if (c.phase === 'run') {
          root.position.copy(tmp2).setY(tmp2.y + 0.93 + Math.abs(Math.sin(c.t * 11)) * 0.08);
          ea.set(0, -ryaw - (c.face || 0), 0, 'YXZ');
          qa.setFromEuler(ea);
          root.quaternion.slerp(qa, 1 - Math.exp(-12 * dt));
          r.updateFree(dt, 'run', c.t * 11);
        } else {
          root.position.copy(tmp2).setY(tmp2.y + 0.93 + c.rh);
          ea.set(0, -ryaw, 0, 'YXZ');
          qa.setFromEuler(ea);
          root.quaternion.slerp(qa, 1 - Math.exp(-12 * dt));
          r.updateFree(dt, 'stand');
        }
      }
    }
  }

  // 车手（或倒地位置）的赛道坐标
  get riderS() {
    return this.mode === 'ride' ? this.s : this.crash.rs;
  }
}
