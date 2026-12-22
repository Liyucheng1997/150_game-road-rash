import * as THREE from 'three';
import { Hazards, DisasterWall, checkGate, helicopter } from './hazards.js';
import { NAMES } from '../story.js';
import { clamp, rb, damp } from '../core/util.js';
import { EDGE, D_MAX, D_MIN } from '../world/track.js';

// 任务控制器：竞速 / 单挑 / 清场 / 头目 / 逃亡 / 炸弹 / 快递 / 劫车 / 天灾 / 毁车。
// 由 Race 每帧驱动，负责目标判定、专用物件、途中无线电与 HUD 目标条。

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const fmt = (t) => `${Math.max(0, t).toFixed(1)}`;

export class Mission {
  constructor(race, def) {
    this.race = race;
    this.def = def;
    this.type = def.type;
    this.haz = new Hazards(race);
    this.radio = (def.mid || []).map((m) => ({ ...m, done: false }));
    this.crashes = 0;
    this.kos = 0;
    this.warn = 0;
    this.ok = null;
    const len = race.track.length;
    if (this.type === 'delivery') {
      this.time = def.time;
      const n = Math.round(len / 620);
      this.gates = [];
      for (let i = 1; i < n; i += 1) { const m = checkGate(); race.scene.add(m); this.gates.push({ m, s: (len * i) / n, done: false }); }
    }
    if (this.type === 'takedown') this.time = def.time;
    if (this.type === 'bomb') { this.fuse = def.fuse; this.armed = false; }
    if (this.type === 'escape') {
      this.blocks = [];
      for (let i = 0; i < def.blocks; i += 1) this.blocks.push({ s: 700 + ((len - 1300) * i) / Math.max(1, def.blocks - 1), done: false, spike: i % 3 === 2 });
      if (def.heli) this.makeHeli();
    }
    if (this.type === 'disaster') this.wall = new DisasterWall(race, def.kind);
    if (this.type === 'heist') { this.crates = 0; this.grab = 0; }
    if (this.type === 'smash') this.armor = def.armor;
    if (this.type === 'boss') this.phase = 0;
    this.dropT = 5;
  }

  makeHeli() {
    this.heli = helicopter();
    this.race.scene.add(this.heli);
    this.hx = 0;
    this.lightX = 6;
    this.spot = new THREE.SpotLight(0xdfeaff, 900, 60, 0.13, 0.5, 1.4);
    this.race.scene.add(this.spot, this.spot.target);
    const g = new THREE.ConeGeometry(1, 1, 32, 1, true);
    g.translate(0, -0.5, 0);
    this.beam = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: 'varying float vY; void main(){ vY=-position.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying float vY; void main(){ gl_FragColor=vec4(vec3(.55,.68,.9)*.06*(1.-vY*.75),1.); }',
    }));
    this.race.scene.add(this.beam);
    this.lit = 0;
  }

  // ---------------------------------------------------------------- 主循环

  start() {
    const race = this.race;
    if (this.type === 'heist' || this.type === 'smash') {
      const smash = this.type === 'smash';
      this.vip = race.traffic.spawnCar({ type: smash ? 'van' : 'truck', color: smash ? 0x0c0c10 : 0x20242c, dir: 1, s: race.player.s + 70, x: 2, v: 22 });
      this.vip.vip = true;
      this.vip.v0 = 24;
    }
    if (this.type === 'escape') {
      for (let i = 0; i < this.def.cops; i += 1) race.spawnCop(45 + i * 25, i > 0);
      race.heat = 1.5;
    }
  }

  update(dt) {
    const race = this.race;
    const p = race.player;
    const len = race.track.length;
    this.haz.update(dt);
    if (race.state !== 'racing' && race.state !== 'finished') { if (this.wall) this.wall.update(dt); return; }
    // 途中无线电
    const k = p.riderS / len;
    for (const m of this.radio) if (!m.done && k >= m.at) { m.done = true; race.hud.radio(m.w, NAMES[m.w] || m.w, m.t); race.audio.play('radio'); break; }
    this.warn = Math.max(0, this.warn - dt);
    const f = this[`u_${this.type}`];
    if (f) f.call(this, dt, p, len);
  }

  win(text = '任务完成') {
    if (this.ok !== null) return;
    this.ok = true;
    this.race.missionEnd(true, text);
  }

  fail(text) {
    if (this.ok !== null) return;
    this.ok = false;
    this.race.missionEnd(false, text);
  }

  onFinish() {
    const race = this.race;
    if (this.type === 'race') { if (race.finishRank <= this.def.rank) this.ok = true; else { this.ok = false; this.failText = `需要前 ${this.def.rank} 名，你跑了第 ${race.finishRank}`; } } else if (this.type === 'duel') { this.ok = race.finishRank === 1; if (!this.ok) this.failText = '对手先冲线了'; } else if (['delivery', 'escape', 'bomb', 'disaster'].includes(this.type)) this.ok = true;
    else {
      this.ok = false;
      this.failText = { takedown: '击倒数不够，路就到头了', boss: '让他跑掉了', heist: '货车开出了地界', smash: '金先生逃出了山口' }[this.type];
    }
    return this.ok;
  }

  onKO(t) {
    this.kos += 1;
    if (this.type === 'takedown' && this.kos >= this.def.count) this.win('清场完毕');
    if (this.type === 'boss' && t.isBoss) {
      this.phase += 1;
      const left = this.def.bossHp - this.phase;
      if (left <= 0) { this.win('头目倒下'); return; }
      const line = this.def.phase && this.def.phase[this.phase - 1];
      if (line) this.race.hud.radio(t.lookName, NAMES[t.lookName], line);
      t.rageLv = this.phase;
      t.maxStamina *= 1.08;
    }
  }

  onCrash() { this.crashes += 1; }

  // ---------------------------------------------------------------- 各类型

  u_takedown(dt, p, len) {
    if (this.race.state !== 'racing') return;
    this.time -= dt;
    if (this.time <= 0) this.fail('时间到');
    void p; void len;
  }

  u_delivery(dt, p) {
    const race = this.race;
    if (race.state !== 'racing') return;
    this.time -= dt;
    for (const g of this.gates) {
      const ds = g.s - race.track.view.s;
      g.m.visible = !g.done && ds > D_MIN && ds < D_MAX;
      if (g.m.visible) { const yaw = race.track.project(g.s, 0, tmp, 0); g.m.position.copy(tmp); g.m.rotation.y = -yaw; }
      if (!g.done && p.riderS > g.s) {
        g.done = true;
        this.time += this.def.bonus;
        race.hud.feed(`检查点 +${this.def.bonus} 秒`, 'good');
        race.audio.play('perfect');
        race.nitro = Math.min(100, race.nitro + 20);
      }
    }
    if (this.time <= 0) this.fail('超时，这单黄了');
  }

  u_bomb(dt, p) {
    const race = this.race;
    if (race.state !== 'racing') return;
    if (!this.armed) { if (p.v > this.def.minSpeed + 2) { this.armed = true; race.hud.feed('炸弹已启动！别减速！', 'warn'); race.audio.play('beep'); } return; }
    const slow = !p.riding || p.v < this.def.minSpeed;
    const old = this.fuse;
    this.fuse = clamp(this.fuse + (slow ? -dt * (p.riding ? 1 : 0.62) : dt * 0.55), 0, this.def.fuse);
    if (slow && Math.floor(old * 2) !== Math.floor(this.fuse * 2)) race.audio.play('beep', { pitch: 1 + (1 - this.fuse / this.def.fuse) * 0.8 });
    if (slow) this.warn = 0.2;
    if (this.fuse <= 0) {
      race.particles.explosion(p.riding ? p.mesh.position : p.rider.root.position);
      race.audio.play('explode');
      race.cam.addShake(2);
      p.hp = 0;
      this.fail('炸弹爆炸');
    }
  }

  u_escape(dt, p) {
    const race = this.race;
    for (const b of this.blocks) {
      if (b.done || b.s - p.riderS > 330) continue;
      b.done = true;
      const lanes = [-6, -2, 2, 6];
      const gap = Math.floor(Math.random() * 4);
      if (b.spike) {
        lanes.forEach((x, i) => { if (i !== gap) this.haz.add('spikes', b.s, x); });
        race.hud.feed('前方钉刺带！', 'warn');
      } else {
        lanes.forEach((x, i) => { if (i !== gap && !(i === (gap + 2) % 4 && Math.random() < 0.35)) race.traffic.spawnCar({ type: 'police', dir: 1, s: b.s + rb(-1.5, 1.5), x, v: 0, block: rb(1.25, 1.85) }); });
        race.hud.feed('前方路障，找缺口！', 'warn');
      }
    }
    if (race.heat < 1) race.heat = 1;
    if (this.heli) this.updateHeli(dt, p);
  }

  updateHeli(dt, p) {
    const race = this.race;
    const h = this.heli;
    const t = race.time;
    this.hx = damp(this.hx, clamp(p.riding ? p.x * 0.6 : 0, -6, 6) + Math.sin(t * 0.5) * 5, 1.2, dt);
    // 探照灯追踪玩家，但有惯性，可以甩开
    this.lightX += clamp((p.riding ? p.x : p.crash.rx) + Math.sin(t * 0.9) * 2.2 - this.lightX, -3.4 * dt, 3.4 * dt);
    const yaw = race.track.project(p.riderS + 20, this.hx, tmp, 17 + Math.sin(t * 1.1));
    h.position.copy(tmp);
    h.rotation.set(0.16, -yaw + Math.PI + Math.sin(t * 0.4) * 0.25, Math.sin(t * 0.7) * 0.12);
    h.userData.rot.rotation.y += dt * 38;
    h.userData.tr.rotation.x += dt * 46;
    h.userData.red.visible = Math.floor(t * 2.5) % 2 === 0;
    const ls = p.riderS + 1.5 + Math.sin(t * 0.77) * 3;
    race.track.project(ls, this.lightX, tmp2, 0);
    const from = tmp.setY(tmp.y - 1);
    this.spot.position.copy(from);
    this.spot.target.position.copy(tmp2);
    this.beam.position.copy(from);
    const d = tmp2.clone().sub(from);
    const L = d.length();
    this.beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d.normalize());
    this.beam.scale.set(L * 0.13, L, L * 0.13);
    const hit = p.riding && Math.abs(p.x - this.lightX) < 2.2 && Math.abs(p.s - ls) < 4;
    this.lit = clamp(this.lit + (hit ? dt * 0.42 : -dt * 0.3), 0, 1);
    if (this.lit >= 1) { this.lit = 0.25; race.heat = Math.min(3, race.heat + 0.7); race.copSpawnT = 0; race.hud.feed('被探照灯锁定，增援赶到！', 'warn'); }
  }

  u_disaster(dt, p) {
    const near = this.wall.update(dt);
    this.near = near;
    if (this.race.state === 'racing' && this.wall.gap < 1.5) {
      if (p.riding) this.race.crashRacer(p, this.def.kind === 'snow' ? '被雪崩吞没' : '被沙暴吞没', 0, 1.6);
      this.fail(this.def.kind === 'snow' ? '被雪崩吞没' : '被沙暴吞没');
    }
  }

  // 贴近目标车辆的公共行为：保持在玩家前方，间歇丢油桶
  chase(dt, p, near, far) {
    const c = this.vip;
    const race = this.race;
    const ds = c.s - p.riderS;
    const top = p.stats.maxSpeed;
    this.bolt = Math.max(0, (this.bolt || 0) - dt);
    c.v0 = this.bolt > 0 ? top * 1.06 : ds > far ? top * 0.45 : ds < near ? top * 0.92 : top * 0.74;
    this.dropT -= dt;
    if (this.dropT <= 0 && ds > 0 && ds < 95) {
      this.dropT = rb(2.6, 4.4) - (this.def.level - 3) * 0.25;
      this.haz.add('barrel', c.s - c.hl - 0.6, c.x + rb(-0.6, 0.6), { v: c.v * 0.55, vx: rb(-2.4, 2.4), h: 1.4, vh: 1.5, owner: null });
      race.sfx('thud', c);
    }
    c.laneT = (c.laneT || 4) - dt;
    if (c.laneT <= 0) { c.laneT = rb(3, 6); c.lane = [-2, 2, 6, -6][Math.floor(Math.random() * 4)]; }
    return ds;
  }

  u_heist(dt, p) {
    const race = this.race;
    if (race.state !== 'racing' || !this.vip) return;
    const ds = this.chase(dt, p, 9, 60);
    const gap = ds - this.vip.hl;
    this.inRange = p.riding && gap > 0 && gap < 8.5 && Math.abs(this.vip.x - p.x) < 1.9;
    this.grab = clamp(this.grab + (this.inRange ? dt * (0.26 - gap * 0.018) : -dt * 0.12), 0, 1);
    if (this.grab >= 1) {
      this.grab = 0;
      this.crates += 1;
      this.bolt = 3.2; // 司机发现了，猛踩油门变道
      this.vip.laneT = 0;
      race.earned.pickup += 300;
      race.hud.feed(`抢到货箱 ${this.crates}/${this.def.crates}  +$300`, 'good');
      race.audio.play('pickup');
      race.track.project(this.vip.s - this.vip.hl, this.vip.x, tmp, 1.6);
      race.particles.debris(tmp, 0x9a6a3a, 26);
      if (this.crates >= this.def.crates) this.win('货箱到手');
    }
  }

  u_smash(dt, p) {
    const race = this.race;
    if (race.state !== 'racing' || !this.vip) return;
    const ds = this.chase(dt, p, 4, 45);
    // 并排时主动别车
    const c = this.vip;
    if (Math.abs(ds) < 5 && Math.random() < dt * 0.45) c.lane = clamp(p.x, -6, 6);
    if (this.armor < 60 && Math.random() < dt * 14) { race.track.project(c.s - 1.6, c.x, tmp, 1.3); race.particles.smoke(tmp, 1, this.armor < 30 ? 0.12 : 0.4); }
    if (this.armor < 30 && Math.random() < dt * 20) { race.track.project(c.s - 1.4 + rb(-0.4, 0.4), c.x + rb(-0.5, 0.5), tmp, 1.2); race.particles.fire(tmp); }
  }

  // 玩家挥击落空时，检查是否砸在目标车上
  hitVehicle(a, dmg, side, heavy) {
    if (this.type !== 'smash' || !this.vip || !a.isPlayer || this.ok !== null) return false;
    const c = this.vip;
    const race = this.race;
    const dx = c.x - a.x;
    if (Math.abs(c.s - a.s) > c.hl + 1.4 || Math.abs(dx) > c.hw + 2.6 || Math.sign(dx) !== side) return false;
    this.armor = Math.max(0, this.armor - dmg * 0.14);
    race.track.project(a.s, c.x - side * c.hw, tmp, 1.3);
    race.particles.sparks(tmp, heavy ? 34 : 18, -side);
    race.particles.debris(tmp, 0x223040, heavy ? 16 : 7);
    race.audio.play('hit_pipe', { heavy });
    race.ctx.hitStop(heavy ? 0.09 : 0.05);
    race.cam.addShake(heavy ? 0.9 : 0.5);
    race.addCombo(1);
    race.addRage(heavy ? 9 : 6);
    if (this.armor <= 0) {
      race.particles.explosion(tmp);
      race.audio.play('explode');
      c.v0 = 0;
      c.wreck = true;
      this.win('装甲车报废');
    }
    return true;
  }

  u_boss() {
    const b = this.race.boss;
    if (b && !this.shown && this.race.state === 'racing') { this.shown = true; this.race.hud.bossIntro(b.name, this.def.name); }
  }

  // ---------------------------------------------------------------- HUD

  hud() {
    const race = this.race;
    const d = this.def;
    switch (this.type) {
      case 'race': return { t: '目标', v: `冲进前 ${d.rank}`, ok: race.rank <= d.rank };
      case 'duel': return { t: '单挑', v: race.rank === 1 ? '领先' : `落后 ${Math.max(0, Math.round((race.rivals[0]?.riderS || 0) - race.player.riderS))} 米`, ok: race.rank === 1 };
      case 'takedown': return { t: '击倒', v: `${this.kos} / ${d.count}`, sub: `${fmt(this.time)} 秒`, bar: this.kos / d.count, warn: this.time < 15 };
      case 'delivery': return { t: '剩余时间', v: fmt(this.time), sub: `检查点 ${this.gates.filter((g) => g.done).length}/${this.gates.length}`, warn: this.time < 8 };
      case 'bomb': return { t: this.armed ? '引信' : '加速以启动', v: this.armed ? fmt(this.fuse) : '—', sub: `最低 ${Math.round(d.minSpeed * 3.6)} km/h`, bar: this.fuse / d.fuse, danger: true, warn: this.warn > 0 };
      case 'escape': return { t: '逃离封锁', v: `${Math.max(0, (race.track.length - race.player.riderS) / 1000).toFixed(2)} km`, sub: this.heli ? '避开探照灯' : '找路障缺口', bar: this.heli ? this.lit : null, danger: true, warn: this.heli && this.lit > 0.5 };
      case 'disaster': return { t: d.kind === 'snow' ? '雪崩距离' : '沙暴距离', v: `${Math.max(0, Math.round(this.wall.gap || 120))} 米`, bar: 1 - clamp((this.wall.gap || 120) / 130, 0, 1), danger: true, warn: (this.wall.gap || 99) < 38 };
      case 'heist': return { t: '货箱', v: `${this.crates} / ${d.crates}`, sub: this.inRange ? '撬锁中…' : '贴住车尾', bar: this.grab, ok: this.inRange };
      case 'smash': return { t: '装甲', v: `${Math.ceil(this.armor)}%`, sub: '并排挥击', bar: this.armor / 100, danger: true };
      case 'boss': return null;
      default: return null;
    }
  }

  stars() {
    if (!this.ok) return 0;
    const p = this.race.player;
    return 1 + (this.crashes <= 1 ? 1 : 0) + (p.hp / p.maxHp > 0.5 || this.race.stats.comboBest >= 10 ? 1 : 0);
  }

  dispose() {
    this.haz.dispose();
    if (this.wall) this.wall.dispose();
    for (const g of this.gates || []) this.race.scene.remove(g.m);
    if (this.heli) for (const o of [this.heli, this.spot, this.spot.target, this.beam]) this.race.scene.remove(o);
  }
}

export { EDGE };
