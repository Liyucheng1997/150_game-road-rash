import * as THREE from 'three';
import { createVehicle, setCarNight, disposeVehicle, createAnimal, createPickup } from '../models/vehicles.js';
import { rb, choice, clamp } from '../core/util.js';
import { EDGE, D_MAX } from '../world/track.js';

// 交通车流（同向/对向）、横穿马路的动物、路面道具

const TYPES = {
  country: ['sedan', 'sedan', 'hatch', 'pickup', 'pickup', 'truck', 'van', 'bus'],
  coast: ['sedan', 'sports', 'hatch', 'van', 'pickup', 'bus', 'sports'],
  desert: ['pickup', 'pickup', 'truck', 'truck', 'sedan', 'van'],
  city: ['sedan', 'taxi', 'taxi', 'hatch', 'sports', 'van', 'bus', 'bus', 'truck'],
  alpine: ['sedan', 'hatch', 'van', 'pickup', 'truck', 'bus'],
};

const tmp = new THREE.Vector3();

export class Traffic {
  constructor(race) {
    this.race = race;
    setCarNight(!!race.def.theme.night);
    this.cars = [];
    this.animals = [];
    this.pickups = [];
    this.spawnT = 3;
    this.animalS = 700 + Math.random() * 400;
    this.pickupS = 280;
    this.types = TYPES[race.def.theme.props] || TYPES.country;
  }

  spawnCar(opts = {}) {
    const race = this.race;
    const player = race.player;
    const oncoming = opts.dir ? opts.dir < 0 : Math.random() < 0.46;
    const type = opts.type || choice(this.types);
    const mesh = createVehicle(type, opts.color ?? null);
    race.scene.add(mesh);
    const lane = oncoming ? choice([-2, -6]) : choice([2, 6]);
    const car = {
      mesh, type,
      dir: oncoming ? -1 : 1,
      x: opts.x ?? lane + rb(-0.3, 0.3),
      lane,
      v: opts.v ?? (oncoming ? rb(15, 24) : rb(13, 21)) * (type === 'bus' || type === 'truck' ? 0.85 : 1),
      s: opts.s ?? player.s + (oncoming ? rb(330, 400) : rb(260, 360)),
      hw: mesh.userData.hw,
      hl: mesh.userData.hl,
      block: opts.block || 0,
      honked: false, passed: false, brake: 0, police: type === 'police',
    };
    car.v0 = car.v;
    if (car.block) { car.lane = car.x; car.police = false; car.hw = 2.05; car.hl = 1.15; car.passed = true; }
    this.cars.push(car);
    return car;
  }

  update(dt) {
    const race = this.race;
    const player = race.player;
    const racing = race.state === 'racing' || race.state === 'finished';
    const ps = player.riderS;

    if (racing) {
      this.spawnT -= dt;
      if (this.spawnT <= 0 && this.cars.length < 12 && ps < race.track.length - 150) {
        this.spawnT = (4.6 / race.def.traffic) * rb(0.6, 1.4);
        this.spawnCar();
      }
      // 动物
      if (race.def.theme.animals && ps + 320 > this.animalS && ps < race.track.length - 400) {
        this.spawnAnimal(this.animalS);
        this.animalS += race.def.theme.animals === 'tumbleweed' ? rb(250, 450) : rb(650, 1100);
      }
      // 道具
      if (ps + 300 > this.pickupS && this.pickupS < race.track.length - 200) {
        this.spawnPickup(this.pickupS);
        this.pickupS += rb(260, 420);
      }
    }

    // 车辆
    for (let i = this.cars.length - 1; i >= 0; i -= 1) {
      const c = this.cars[i];
      // 跟车：同车道前方有车则减速
      let want = c.v0;
      for (const o of this.cars) {
        if (c.vip || o === c || o.dir !== c.dir || Math.abs(o.x - c.x) > 2.2) continue;
        const gap = (o.s - c.s) * c.dir;
        if (gap > 0 && gap < 18 + c.hl + o.hl) want = Math.min(want, o.v * 0.9);
      }
      if (c.police) want = this.policeCar(c, dt);
      c.brake = want < c.v - 0.5 ? 1 : 0;
      c.v += clamp(want - c.v, -9 * dt, 4 * dt);
      c.s += c.dir * c.v * dt;
      c.x += clamp(c.lane - c.x, -1.5 * dt, 1.5 * dt);
      const ds = c.s - ps;
      if (!c.vip && (ds < -80 || ds > D_MAX + 80)) {
        race.scene.remove(c.mesh);
        disposeVehicle(c.mesh);
        this.cars.splice(i, 1);
        continue;
      }
      // 鸣笛
      if (!c.honked && c.dir < 0 && ds > 0 && ds < 70 && Math.abs(c.x - player.x) < c.hw + 1.4 && player.riding) {
        c.honked = true;
        race.sfx('horn', c, { big: c.type === 'truck' || c.type === 'bus' });
      }
      // 险过
      if (!c.passed && ds < 0 && player.riding) {
        c.passed = true;
        const gap = Math.abs(c.x - player.x) - c.hw;
        if (gap < 2.0 && gap > 0.4 && player.v > 24 && c.dir < 0) race.onNearMiss(c);
      }
      this.renderCar(c, dt);
    }

    for (let i = this.animals.length - 1; i >= 0; i -= 1) {
      const a = this.animals[i];
      if (!a.hit) {
        a.x += a.vx * dt;
        if (Math.abs(a.x) > EDGE + 6) a.vx = -a.vx * (Math.random() < 0.3 ? 1 : 0.4);
      } else {
        a.hitT += dt;
        a.x += a.vx * dt;
        a.s += a.vs * dt;
        a.vs *= 0.96;
      }
      if (a.s - ps < -60) {
        race.scene.remove(a.mesh);
        disposeVehicle(a.mesh);
        this.animals.splice(i, 1);
        continue;
      }
      const yaw = race.track.project(a.s, a.x, tmp, 0);
      const m = a.mesh;
      m.position.copy(tmp);
      const face = a.vx > 0 ? -Math.PI / 2 : Math.PI / 2;
      m.rotation.set(0, -yaw + face, a.hit ? Math.min(1.5, a.hitT * 4) : 0);
      const t = race.time * (Math.abs(a.vx) * 3 + 2);
      a.mesh.userData.legs.forEach((leg, k) => { leg.rotation.x = Math.sin(t + k * 1.7) * 0.5 * Math.min(1, Math.abs(a.vx)); });
      if (a.mesh.userData.roll) a.mesh.userData.roll.rotation.z -= a.vx * dt / 0.7;
      if (a.harmless) m.position.y += Math.abs(Math.sin(race.time * 5 + a.s)) * 0.6;
    }

    for (let i = this.pickups.length - 1; i >= 0; i -= 1) {
      const p = this.pickups[i];
      const ds = p.s - ps;
      if (ds < -30 || p.taken) {
        race.scene.remove(p.mesh);
        disposeVehicle(p.mesh);
        this.pickups.splice(i, 1);
        continue;
      }
      race.track.project(p.s, p.x, tmp, 0);
      p.mesh.position.copy(tmp);
      const ud = p.mesh.userData;
      ud.inner.rotation.y += dt * 2.4;
      ud.inner.position.y = 1.1 + Math.sin(race.time * 3 + p.s) * 0.15;
      ud.halo.scale.setScalar(1 + Math.sin(race.time * 6) * 0.08);
      if (player.riding && Math.abs(ds) < 1.8 + race.mods.magnet && Math.abs(p.x - player.x) < 1.3 + race.mods.magnet) {
        p.taken = true;
        race.onPickup(p);
      }
    }
  }

  // 警车：追上玩家后插到前方急刹逼停
  policeCar(c, dt) {
    const player = this.race.player;
    const ds = c.s - player.s;
    if (ds < -10) {
      c.lane = player.x > 0 ? 2 : -2;
      return player.v + 16;
    }
    if (ds < 40) {
      c.lane = clamp(player.x, -6, 6);
      return Math.max(8, player.v * 0.78);
    }
    return player.v * 0.9;
  }

  renderCar(c, dt) {
    const race = this.race;
    const yaw = race.track.project(c.s, c.x, tmp, 0);
    const m = c.mesh;
    m.position.copy(tmp);
    const slope = race.track.slopeAt(c.s);
    m.rotation.set(Math.atan(slope) * c.dir, -yaw + (c.dir < 0 ? Math.PI : 0) - (c.lane - c.x) * 0.03 * c.dir + c.block, 0);
    const tail = m.userData.tail;
    if (m.userData.paint) m.userData.paint.userData.brake.value = c.brake ? 1 : 0;
    tail.color.setRGB(c.brake ? 4.5 : 1.6, c.brake ? 0.2 : 0.08, 0.06);
    if (m.userData.copLights) {
      const ph = Math.floor(race.time * 7) % 2;
      m.userData.copLights.forEach((l, i) => { l.m.material = (i === ph) ? l.on : l.off; });
    }
  }

  spawnAnimal(s) {
    const kind = this.race.def.theme.animals;
    const mesh = createAnimal(kind);
    this.race.scene.add(mesh);
    const side = Math.random() < 0.5 ? -1 : 1;
    const speed = kind === 'deer' ? rb(2.5, 4) : kind === 'tumbleweed' ? rb(5, 9) : rb(0.6, 1.2);
    this.animals.push({
      mesh, s, kind,
      x: kind === 'cow' ? rb(-5, 5) : side * (EDGE + 3),
      vx: -side * speed,
      hw: mesh.userData.hw, hl: mesh.userData.hl,
      harmless: !!mesh.userData.harmless, label: mesh.userData.label, hit: false, hitT: 0, vs: 0,
    });
  }

  spawnPickup(s) {
    const r = Math.random();
    const type = r < 0.42 ? 'nitro' : r < 0.68 ? 'cash' : r < 0.86 ? 'repair' : 'arms';
    const mesh = createPickup(type);
    this.race.scene.add(mesh);
    this.pickups.push({ mesh, s, x: choice([-6, -2, 2, 6]) + rb(-0.5, 0.5), type, taken: false });
  }

  // 车手与车辆/动物碰撞
  collide(r) {
    for (const c of this.cars) {
      const ds = c.s - r.s;
      const dx = c.x - r.x;
      if (Math.abs(ds) > c.hl + 1.0 || Math.abs(dx) > c.hw + 0.55) continue;
      const rel = c.dir < 0 ? r.v + c.v : r.v - c.v;
      if (Math.abs(dx) < c.hw + 0.25 && (c.dir < 0 || rel > 6)) return { car: c, rel, headOn: c.dir < 0 };
      return { car: c, rel, side: true, dx };
    }
    for (const a of this.animals) {
      if (a.hit) continue;
      if (Math.abs(a.s - r.s) < a.hl + 0.8 && Math.abs(a.x - r.x) < a.hw + 0.4) return { animal: a };
    }
    return null;
  }

  clear() {
    for (const c of this.cars) { this.race.scene.remove(c.mesh); disposeVehicle(c.mesh); }
    for (const a of this.animals) { this.race.scene.remove(a.mesh); disposeVehicle(a.mesh); }
    for (const p of this.pickups) { this.race.scene.remove(p.mesh); disposeVehicle(p.mesh); }
    this.cars = [];
    this.animals = [];
    this.pickups = [];
  }
}
