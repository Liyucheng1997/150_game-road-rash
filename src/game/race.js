import * as THREE from 'three';
import { ATM } from '../gfx/atmosphere.js';
import { Track, EDGE, D_MAX, D_MIN, BARRIER } from '../world/track.js';
import { Scenery } from '../world/scenery.js';
import { BikeModel } from '../models/bike.js';
import { createGate } from '../models/vehicles.js';
import { Racer } from './racer.js';
import { Traffic } from './traffic.js';
import { rivalControl, bossControl, copControl, cruiseControl, steerTo, curveLimit, laneBlocked } from './ai.js';
import { startAttack, updateAttack, findTarget, reachOf } from './combat.js';
import { RIVALS, WEAPONS, riderDef, bikeStats, JACKET_COLORS, HELMET_COLORS } from '../data.js';
import { Mission } from './mission.js';
import { skillMods } from '../skills.js';
import { NAMES } from '../story.js';
import { upgradesOf } from '../save.js';
import { riderOf } from '../cast.js';
import { clamp, rb, mulberry32, shuffle, choice, approach } from '../core/util.js';

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();

const STYLE_WEIGHT = { naked: 1.0, sport: 0.85, super: 0.95, cruiser: 1.4, dirt: 0.9, ev: 1.0 };
const KO_LINES = ['啊啊啊——！', '你给我等着！', '我的车！！', '这不公平！', '下次饶不了你……'];
const WIN_LINES = ['哈！趴着吧！', '菜鸟就该躺着。', '下次长点记性。', '拜拜了您嘞～', '就这？'];

// 一场比赛：赛道、布景、车手、交通、警察、计分，全部在这里编排
export class Race {
  constructor(ctx, def) {
    this.ctx = ctx;
    this.scene = ctx.scene;
    this.particles = ctx.particles;
    this.audio = ctx.audio;
    this.hud = ctx.hud;
    this.cam = ctx.cam;
    this.save = ctx.save;
    this.def = def;
    this.time = 0;
    this.state = 'countdown';
    this.countdown = 3.9;
    this.lastCount = -1;
    this.overT = 0;
    this.difficultyMul = 1;
    this.stats = { kos: 0, copKos: 0, steals: 0, nearMiss: 0, maxAir: 0, comboBest: 0, hits: 0 };
    this.earned = { ko: 0, stunt: 0, pickup: 0 };
    this.combo = 0;
    this.comboT = 0;
    this.nitro = 50;
    this.heat = 0;
    this.copSpawnT = 0;
    this.copSpawned = false;
    this.policeCarSpawned = false;
    this.chargeT = 0;
    this.charging = false;
    this.throttleHold = 0;
    this.rpmStart = 0;
    this.playerFinished = false;
    this.bumpCd = 0;
    this.mods = def.mods || skillMods(this.save);
    this.rage = 20;
    this.rageT = 0;
    this.rageKos = 0;
    this.koCam = null;
    this.koCd = 4;
    this.slow = 0;
    this.mission = null;

    this.track = new Track(def, ctx.renderer.maxAnisotropy);
    this.scene.add(this.track.group);
    ctx.env.setTheme(def.theme, this.track);
    this.scenery = new Scenery(this.track, this.scene, ctx.renderer.quality);

    this.gates = [
      { mesh: createGate('START', def.theme.night), s: 12 },
      { mesh: createGate('FINISH', def.theme.night), s: def.length },
    ];
    for (const g of this.gates) this.scene.add(g.mesh);

    this.racers = [];
    this.buildPlayer();
    this.buildRivals();
    this.cops = [];
    this.traffic = new Traffic(this);
    if (def.mission) this.mission = new Mission(this, def.mission);
    this.track.setView(this.player.s);
    this.cam.snap();
  }

  // ---------------------------------------------------------------- 创建

  buildPlayer() {
    const save = this.save;
    const bike = save.bike;
    const stats = bikeStats(bike, upgradesOf(save, bike));
    const md = this.mods;
    stats.maxSpeed *= md.speed;
    stats.accel *= md.accel;
    stats.handling *= md.handling;
    stats.offroad = Math.min(1, stats.offroad + md.offroad);
    const model = new BikeModel({
      style: stats.style, color: stats.color, accent: stats.accent, livery: stats.livery,
      rider: { jacket: JACKET_COLORS[save.rider.jacket] ?? JACKET_COLORS[0], helmet: HELMET_COLORS[save.rider.helmet] ?? HELMET_COLORS[0], helmetStripe: 0x16181c, stripe: 0xf2f2f0, look: { emblem: 'BLOOD', sub: '血路' } },
    });
    this.scene.add(model.group);
    const p = new Racer({ kind: 'player', name: '你', isPlayer: true, model, stats, color: 0xffd23d, s: -4, x: 3.2, grit: 1 });
    p.maxHp = 100 * stats.armor * md.hp;
    p.hp = p.maxHp * (this.def.hpRatio ?? 1);
    p.maxStamina = 100 * md.stamina;
    p.stamina = p.maxStamina;
    p.weapon = this.def.weapon ?? save.arm ?? 0;
    model.rider.setWeapon(p.weapon);
    p.y = this.track.elevationAt(p.s);
    this.player = p;
    this.racers.push(p);
  }

  buildRivals() {
    const rnd = mulberry32(this.def.seed + 99);
    const level = this.def.level;
    // 高等级更容易遇到高手
    const pool = shuffle(RIVALS, rnd).sort((a, b) => (b.skill - a.skill) * (level - 2.5) * 0.3 + (rnd() - 0.5));
    const names = this.def.rivalNames;
    const picks = names ? names.map(riderDef).filter(Boolean) : pool.slice(0, 7);
    const ms = this.def.mission;
    if (ms && ms.boss) picks.unshift(riderDef(ms.boss));
    const slots = [[20, -3.2], [20, 3.2], [14, -3.2], [14, 3.2], [8, -3.2], [8, 3.2], [-4, -3.2]];
    this.rivals = picks.map((d, i) => {
      const boss = ms && ms.boss === d.name && i === 0;
      const model = new BikeModel({
        cop: !!d.cop, style: d.style, color: d.color, accent: 0x16181c,
        rider: riderOf(d.name), detail: 0.5, livery: { name: NAMES[d.name] || d.name, num: String(((i * 17 + 23) % 90) + 9), matte: d.matte },
      });
      this.scene.add(model.group);
      const skill = d.skill;
      const stats = {
        maxSpeed: this.def.rivalSpeed * (0.95 + skill * 0.08),
        accel: 10 + skill * 5 + this.def.level * 0.8, handling: 11 + skill * 3.5,
        weight: STYLE_WEIGHT[d.style] || 1, offroad: d.style === 'dirt' ? 0.85 : 0.25, nitroPower: 1,
      };
      let weapon = level === 1 && rnd() < 0.45 ? 0 : d.weapon;
      if (boss) {
        weapon = ms.bossW ?? d.weapon;
        const pm = this.player.stats.maxSpeed;
        Object.assign(stats, { maxSpeed: Math.max(pm * 1.02, this.def.rivalSpeed), accel: 24, handling: 14.5, weight: 1.35 });
      }
      const r = new Racer({
        kind: 'rival', name: NAMES[d.name] || d.name, lookName: d.name, isBoss: !!boss, color: d.color, model, stats,
        s: slots[i][0], x: slots[i][1], skill, aggr: d.aggr, grit: d.grit, weapon,
        topMul: 0.98 + rnd() * 0.04, laneT: rb(1, 3), targetX: slots[i][1],
        grudge: this.save.grudges[d.name] || 0, def: d,
        maxStamina: (boss ? 130 + level * 14 : 100) * d.grit, stamina: (boss ? 130 + level * 14 : 100) * d.grit,
      });
      if (boss) this.boss = r;
      r.y = this.track.elevationAt(r.s);
      model.rider.setWeapon(weapon);
      this.racers.push(r);
      return r;
    });
  }

  spawnCop(behind = 170, quiet = false) {
    const p = this.player;
    const model = new BikeModel({ cop: true, detail: 0.5, rider: { jacket: 0x1b2a4a, helmet: 0xf4f5f7, helmetStripe: 0x1b2f6e, stripe: 0xd9a93a, pants: 0x1b2a4a } });
    this.scene.add(model.group);
    const ps = this.player.stats;
    const cop = new Racer({
      kind: 'cop', name: '警察', model, color: 0xff4040,
      stats: { maxSpeed: Math.max(ps.maxSpeed * 1.06, this.def.rivalSpeed + 7), accel: 22, handling: 13.5, weight: 1.25, offroad: 0.4, nitroPower: 1 },
      s: p.riderS - behind, x: clamp(p.x, -6, 6), v: p.v + 14, skill: 0.8, aggr: 1, grit: 1.4, weapon: 5,
      maxStamina: 140, stamina: 140,
    });
    cop.y = this.track.elevationAt(cop.s);
    model.rider.setWeapon(5);
    this.cops.push(cop);
    this.racers.push(cop);
    if (!quiet) { this.hud.feed('警察来了！别被他追上！', 'warn'); this.audio.play('siren_start'); }
    return cop;
  }

  removeRacer(r) {
    this.scene.remove(r.mesh);
    if (r.rider && r.rider.root.parent) r.rider.root.parent.remove(r.rider.root);
    r.model.dispose();
    this.racers.splice(this.racers.indexOf(r), 1);
    const i = this.cops.indexOf(r);
    if (i >= 0) this.cops.splice(i, 1);
    this.hud.removeLabel(r);
  }

  // ---------------------------------------------------------------- 主更新

  update(dt, input) {
    this.time += dt;
    const p = this.player;
    if (this.state === 'countdown') this.updateCountdown(dt, input);
    if (this.combo > 0) {
      this.comboT -= dt;
      if (this.comboT <= 0) this.combo = 0;
    }
    this.bumpCd = Math.max(0, this.bumpCd - dt);

    // 车手
    for (const r of [...this.racers]) {
      r.invuln = Math.max(0, (r.invuln || 0) - dt);
      if (r.mode === 'ride') {
        let ctl;
        if (this.state === 'countdown') ctl = { throttle: 0, brake: 1, steer: 0, nitro: false };
        else if (r.isPlayer) ctl = this.state === 'racing' ? (this.autopilot ? this.autoControl(dt) : this.playerControl(dt, input)) : cruiseControl(r, this);
        else if (r.kind === 'cop') ctl = copControl(r, this, dt);
        else if (r.isBoss) ctl = bossControl(r, this, dt);
        else ctl = r.finishTime != null ? cruiseControl(r, this) : rivalControl(r, this, dt);
        this.updateDraft(r);
        r.ride(dt, ctl, this);
        r.auto = !!this.autopilot || !!this.koCam;
        r.animMul = r.isPlayer && this.rageT > 0 ? 2.1 : 1;
        updateAttack(this, r, dt * r.animMul);
        this.checkCollisions(r);
        if (r.landed) this.onLand(r);
        if (r.finishTime == null && r.s >= this.track.length && r.kind !== 'cop') this.onFinish(r);
      } else {
        r.updateCrash(dt, this);
      }
    }
    this.racerBumps();
    this.updateCops(dt);
    if (this.mission) this.mission.update(dt);
    this.recycle();
    if (this.mods.regen && p.hp > 0) p.hp = Math.min(p.maxHp, p.hp + this.mods.regen * dt);

    // 视点
    const viewS = p.mode === 'ride' ? p.s : p.crash.rs * 0.7 + p.crash.bs * 0.3;
    const prevView = this.track.view.s;
    this.track.setView(viewS);
    const scroll = (viewS - prevView) / Math.max(dt, 1e-4);
    this.scrollV = clamp(scroll, -20, 120);
    ATM.uPlayer.value.set(p.mesh.position.x, p.mesh.position.y, p.mesh.position.z, p.v);
    this.track.updateMeshes();
    this.scenery.update(this.time);
    this.traffic.update(dt);
    this.particles.update(dt, clamp(scroll, -80, 120));

    for (const r of this.racers) {
      const ds = r.riderS - viewS;
      r.render(dt, this, ds > D_MIN - 4 && ds < D_MAX);
    }
    for (const g of this.gates) {
      const ds = g.s - viewS;
      g.mesh.visible = ds > D_MIN && ds < D_MAX;
      if (g.mesh.visible) {
        const yaw = this.track.project(g.s, 0, tmp, 0);
        g.mesh.position.copy(tmp);
        g.mesh.rotation.y = -yaw;
      }
    }
    this.effects(dt);
    this.ctx.env.update(dt, this.time, Math.max(0, scroll), this.scenery.lamps);
    if (this.ctx.env.headlight.visible) {
      p.model.headlightWorld(tmp);
      this.ctx.env.headlight.position.copy(tmp);
      this.track.project(p.riderS + 28, p.x, tmp2, 0);
      this.ctx.env.headlight.target.position.copy(tmp2);
    }

    this.computeRanks();
    this.cam.update(dt, this);

    // 结束判定
    if (this.state === 'racing') {
      const unfinished = this.rivals.filter((r) => r.finishTime == null).length;
      if (unfinished === 0 && this.rivals.length && (!this.mission || ['race', 'duel'].includes(this.mission.type))) {
        this.dnfT = (this.dnfT || 0) + dt;
        if (this.dnfT > 25) this.gameOver('dnf');
      }
    }
    if (this.state === 'finished' || this.state === 'over') {
      this.overT += dt;
    }
  }

  // 发车前：只渲染不模拟（阵容展示时镜头环绕发车格）
  renderStatic(dt) {
    this.time += dt * 0.001;
    const p = this.player;
    this.track.setView(p.s);
    this.track.updateMeshes();
    this.scenery.update(performance.now() / 1000);
    for (const r of this.racers) r.render(dt, this, true);
    for (const g of this.gates) {
      const yaw = this.track.project(g.s, 0, tmp, 0);
      g.mesh.position.copy(tmp);
      g.mesh.rotation.y = -yaw;
      g.mesh.visible = true;
    }
    this.ctx.env.update(dt, performance.now() / 1000, 0, this.scenery.lamps);
    if (this.ctx.env.headlight.visible) {
      p.model.headlightWorld(tmp);
      this.ctx.env.headlight.position.copy(tmp);
      this.track.project(p.s + 28, p.x, tmp2, 0);
      this.ctx.env.headlight.target.position.copy(tmp2);
    }
    this.track.project(8, 0, tmp, 0);
    this.cam.updateMenu(dt, tmp, 14, 3.2, 0.12);
  }

  // 清场/头目战中掉队太远的对手，悄悄挪回玩家身后
  recycle() {
    const m = this.mission;
    if (!m || (m.type !== 'takedown' && m.type !== 'boss' && m.type !== 'heist' && m.type !== 'smash')) return;
    const p = this.player;
    for (const r of this.rivals) {
      if (r.finishTime != null) continue;
      if (r.riding && r.s < p.riderS - 170 && p.riding) {
        r.s = p.s - 62 - Math.random() * 20;
        r.x = clamp(-p.x, -6, 6);
        r.v = p.v + 9;
        r.y = this.track.elevationAt(r.s);
        r.vy = 0;
        r.stamina = Math.max(r.stamina, r.maxStamina * 0.75);
      }
    }
  }

  // 真实时间推进（不受慢动作影响）
  tickReal(dt) {
    this.slow = Math.max(0, this.slow - dt);
    this.koCd = Math.max(0, this.koCd - dt);
    if (this.koCam) { this.koCam.t -= dt; if (this.koCam.t <= 0 || this.koCam.r.mode === 'ride') { this.koCam = null; this.cam.snap(); } }
    if (this.rageT > 0) {
      this.rageT -= dt;
      this.rage = Math.max(0, (this.rageT / this.rageMax) * 100);
      if (this.rageT <= 0) { this.rageT = 0; this.rage = 0; this.audio.play('rage_end'); this.audio.muffle(false); }
    }
  }

  get timeScale() {
    if (this.koCam) return 0.2;
    if (this.slow > 0) return 0.3;
    return this.rageT > 0 ? 0.45 : 1;
  }

  addRage(v) {
    if (this.rageT > 0) return;
    const full = this.rage >= 100;
    this.rage = Math.min(100, this.rage + v * this.mods.rage);
    if (!full && this.rage >= 100) { this.hud.feed('怒气已满！按 Q 暴走', 'rage'); this.audio.play('rage_ready'); }
  }

  startRage() {
    if (this.rage < 100 || this.rageT > 0 || !this.player.riding || this.state !== 'racing') return;
    this.rageMax = 5 * this.mods.rageDur;
    this.rageT = this.rageMax;
    this.rageKos = 0;
    this.hud.rageStart();
    this.audio.play('rage');
    this.audio.muffle(true);
    this.cam.addShake(1.1);
    this.player.stamina = Math.min(this.player.maxStamina, this.player.stamina + 30);
    this.particles.ring(this.player.mesh.position, 0xff2a10, 5);
  }

  // 头目招式
  onTele(r, k) {
    const T = { ram: '冲撞', dash: '抢前', oil: '泼油', spikes: '撒钉', shock: '电击', call: '呼叫支援' };
    this.hud.tele(r, T[k]);
    this.audio.play('tele', this.srcOpts(r));
  }

  bossMove(r, k) {
    const p = this.player;
    if (!r.riding) return;
    if (k === 'ram') { r.ramT = 0.55; r.latV = Math.sign(p.x - r.x) * 17; this.audio.play('whoosh', this.srcOpts(r)); }
    else if (k === 'dash') { r.dashT = 1.1; this.audio.play('nitro', this.srcOpts(r)); }
    else if (k === 'oil' || k === 'spikes') { r.dashT = 0.95; r.dropN = k === 'oil' ? 3 : 2; r.dropK = k; r.dropCd = 0; }
    else if (k === 'call') { if (this.cops.length < 1) this.spawnCop(70); else r.bigHit = true; } // 场上最多一名增援
    else if (k === 'heavy') r.bigHit = true;
    else if (k === 'shock') {
      this.particles.ring(r.mesh.position, 0x40c8ff, 4);
      this.particles.electric(r.mesh.position);
      this.audio.play('hit_prod', this.srcOpts(r));
      if (p.riding && Math.abs(p.s - r.s) < 4 && Math.abs(p.x - r.x) < 3.9 && !p.air) { this.damagePlayer(20, 6, '被电弧击中'); p.stun = 0.55; this.cam.addShake(0.9); }
    }
  }

  // 任务达成 / 失败
  missionEnd(ok, text) {
    if (this.state === 'finished' || this.state === 'over') return;
    if (ok) {
      this.state = 'finished';
      this.overT = -0.6;
      this.slow = 1.3;
      this.finishRank = 1;
      this.player.finishTime = this.time;
      this.hud.banner(text, 'good');
      this.audio.play('cheer');
    } else {
      this.failText = text;
      this.gameOver('failed');
    }
  }

  get done() {
    return (this.state === 'finished' && this.overT > 4.2) || (this.state === 'over' && this.overT > 3.2);
  }

  updateCountdown(dt, input) {
    this.countdown -= dt;
    // 起步转速：按住油门转速上升，GO 瞬间在绿区 = 完美起步
    if (input.throttle > 0.5) this.rpmStart = Math.min(1.1, this.rpmStart + dt * 0.9);
    else this.rpmStart = Math.max(0, this.rpmStart - dt * 1.5);
    const n = Math.ceil(this.countdown - 0.9);
    if (n !== this.lastCount && n >= 0) {
      this.lastCount = n;
      if (n > 0) {
        this.hud.countdown(n);
        this.audio.play('count');
      }
    }
    if (this.countdown <= 0.9) {
      this.state = 'racing';
      this.time = 0;
      this.hud.countdown(0);
      this.audio.play('go');
      if (this.mission) this.mission.start();
      const p = this.player;
      const rpm = this.rpmStart;
      if (rpm > 0.55 && rpm < 0.88) {
        p.v = 16;
        p.launch = 0.9;
        this.nitro = Math.min(100, this.nitro + 25);
        this.hud.feed('完美起步！', 'good');
        this.audio.play('perfect');
      } else if (rpm >= 0.95) {
        p.stun = 0.5;
        this.hud.feed('轮胎空转……起步过猛', 'bad');
      } else if (rpm > 0.3) {
        p.launch = 0.5;
      }
      for (const r of this.rivals) {
        r.launch = 0.6;
        r.v = rb(2, 8);
      }
    }
  }

  playerControl(dt, input) {
    const p = this.player;
    const st = p.stats;
    // 攻击输入：点按普通攻击，按住蓄力后松开为重击
    if (input.attackDown) {
      this.charging = true;
      this.chargeT = 0;
    }
    if (this.charging) {
      this.chargeT += dt;
      if (input.attackUp || !input.attackHeld) {
        this.charging = false;
        startAttack(this, p, false, this.chargeT > 0.32);
        this.chargeT = 0;
      }
    }
    if (input.kickDown && !p.air) startAttack(this, p, true);
    if (input.rageDown) this.startRage();
    if (this.koCam) return { ...this.autoControl(dt), nitro: false };

    const wantNitro = input.nitro && this.nitro > 1;
    if (wantNitro && !p.nitro) this.audio.play('nitro');
    if (wantNitro) this.nitro = Math.max(0, this.nitro - (28 / (st.nitroPower || 1)) * this.mods.nitroUse * dt);
    else {
      const cruise = p.v > st.maxSpeed * 0.7 ? 1.8 : 0;
      this.nitro = Math.min(100, this.nitro + (2 + cruise + p.draft * 7 * this.mods.draft) * st.nitro * this.mods.nitroGain * dt);
    }
    return { throttle: input.throttle, brake: input.brake, steer: input.steer, nitro: wantNitro, kickHeld: input.kickHeld };
  }

  // 调试用自动驾驶：躲车、过弯减速、贴近对手开打
  autoControl(dt) {
    const p = this.player;
    const look = 30 + p.v * 0.6;
    let tx = p.autoX ?? 2;
    const foe = this.rivals.find((r) => r.riding && r.s - p.s > -2 && r.s - p.s < 30);
    if (foe) tx = foe.x + (p.x < foe.x ? -1.6 : 1.6);
    if (laneBlocked(this, p, tx, look) || laneBlocked(this, p, p.x, look)) {
      let best = null;
      for (const lx of [2, 6, -2, -6]) if (!laneBlocked(this, p, lx, look) && (best == null || Math.abs(lx - p.x) < Math.abs(best - p.x))) best = lx;
      if (best != null) { tx = best; p.autoX = best; }
    }
    const vip = this.mission && this.mission.vip;
    if (vip) {
      const smash = this.mission.type === 'smash';
      const gap = vip.s - vip.hl - p.s;
      tx = vip.x + (smash ? (p.x > vip.x ? 2.7 : -2.7) : 0);
      const want = vip.v + clamp((gap - (smash ? -2 : 4)) * 0.8, -16, 30);
      if (smash && p.pending == null && p.attackCd <= 0 && Math.abs(gap + 2) < 3) startAttack(this, p, false, true, Math.sign(vip.x - p.x));
      const bar = this.mission.haz.items.find((h) => h.kind === 'barrel' && h.s > p.s && h.s - p.s < 22 && Math.abs(h.x - p.x) < 1.3);
      if (bar) tx = p.x + (bar.x > p.x ? -3 : 3);
      return { throttle: p.v < want ? 1 : 0, brake: p.v > want + 3 ? 0.7 : 0, steer: steerTo(p, this, clamp(tx, -8, 8)), nitro: gap > 40 && this.nitro > 10 };
    }
    tx = clamp(tx, -(EDGE - 1), EDGE - 1);
    const vCurve = curveLimit(p, this, 12);
    if (p.pending == null && p.attackCd <= 0 && findTarget(this, p, reachOf(p))) startAttack(this, p, Math.random() < 0.25);
    const nitro = this.nitro > 30 && vCurve > p.stats.maxSpeed * 1.3;
    if (nitro) this.nitro = Math.max(0, this.nitro - 28 * dt);
    else this.nitro = Math.min(100, this.nitro + (2 + p.draft * 7) * p.stats.nitro * dt);
    return { throttle: p.v > vCurve ? 0 : 1, brake: p.v > vCurve + 3 ? 0.6 : 0, steer: steerTo(p, this, tx), nitro };
  }

  // 尾流：紧跟在别人车后获得加速与氮气
  updateDraft(r) {
    let best = 0;
    if (r.v > 22) {
      for (const o of this.racers) {
        if (o === r || !o.riding) continue;
        const ds = o.s - r.s;
        if (ds > 2.5 && ds < 24 && Math.abs(o.x - r.x) < 1.3) best = Math.max(best, 1 - ds / 30);
      }
      for (const c of this.traffic.cars) {
        if (c.dir < 0) continue;
        const ds = c.s - r.s - c.hl;
        if (ds > 2 && ds < 26 && Math.abs(c.x - r.x) < c.hw + 0.4) best = Math.max(best, 1.2 - ds / 30);
      }
    }
    r.draft = approach(r.draft, clamp(best, 0, 1), 0.05);
  }

  // ---------------------------------------------------------------- 碰撞

  checkCollisions(r) {
    if (r.invuln > 0 && (!r.isPlayer || this.koCam)) return;
    const hit = this.traffic.collide(r);
    if (hit) {
      if (hit.animal) {
        const a = hit.animal;
        if (a.harmless) {
          a.hit = true;
          a.vs = r.v * 0.8;
          a.vx = rb(-3, 3);
          this.particles.debris(a.mesh.position, 0x9a7a4a, 24);
          this.remove(a);
          if (r.isPlayer) this.hud.feed('撞飞风滚草', 'info');
        } else if (r.air) {
          // 飞越动物
        } else {
          a.hit = true;
          a.vs = r.v * 0.3;
          a.vx = (a.x > r.x ? 1 : -1) * 3;
          this.crashRacer(r, `撞上了${a.label}！`, 22, 1.2);
          this.audio.play(a.kind === 'cow' ? 'moo' : 'thud', this.srcOpts(a));
        }
        return;
      }
      const c = hit.car;
      if (hit.side) {
        // 剐蹭
        const side = Math.sign(-hit.dx) || 1;
        r.x = c.x + side * (c.hw + 0.6);
        r.latV = side * 5;
        r.v *= 0.9;
        r.wobble = 0.4;
        if (r.isPlayer && this.bumpCd <= 0) {
          this.bumpCd = 0.5;
          this.damagePlayer(6, 4, '剐蹭汽车');
          this.fxScrape(r);
          this.audio.play('scrape');
        }
        if (!r.isPlayer && Math.random() < 0.3) this.crashRacer(r, '剐蹭汽车', 0);
      } else if (hit.headOn) {
        this.crashRacer(r, '迎面撞上汽车！', 34, 1.5);
        c.brake = 1;
        c.v0 *= 0.3;
        this.audio.play('carcrash', this.srcOpts(r));
      } else {
        if (hit.rel > 12 && !(c.vip && r.isPlayer && hit.rel < 26)) {
          this.crashRacer(r, c.block ? '撞上路障！' : '追尾汽车！', 20, 1.1);
          this.audio.play('carcrash', this.srcOpts(r));
        } else {
          r.v = Math.min(r.v, c.v - 2);
          if (r.isPlayer && this.bumpCd <= 0) {
            this.bumpCd = 0.5;
            this.damagePlayer(5, 3, '顶上前车');
          }
        }
      }
      return;
    }
    // 路边物件
    if (Math.abs(r.x) > EDGE - 0.5 && !r.air) {
      const e = this.scenery.collide(r.s, r.x);
      if (e) {
        const kind = this.scenery.instances.get(e.key).kind;
        this.crashRacer(r, `撞上${kind.label}！`, 16, 1);
        this.audio.play('thud', this.srcOpts(r));
      }
    }
    if (r.offroad && r.isPlayer && Math.random() < 0.5) {
      this.track.project(r.s, r.x, tmp, 0.1);
      this.particles.dust(tmp, this.def.theme.ground.dirt, 1);
    }
  }

  remove(a) {
    setTimeout(() => {
      this.scene.remove(a.mesh);
      const i = this.traffic.animals.indexOf(a);
      if (i >= 0) this.traffic.animals.splice(i, 1);
    }, 50);
  }

  racerBumps() {
    const list = this.racers;
    for (let i = 0; i < list.length; i += 1) {
      const a = list[i];
      if (!a.riding) continue;
      for (let j = i + 1; j < list.length; j += 1) {
        const b = list[j];
        if (!b.riding) continue;
        const ds = a.s - b.s;
        const dx = a.x - b.x;
        if (Math.abs(ds) < 1.9 && Math.abs(dx) < 1.05) {
          const side = Math.sign(dx) || 1;
          const wa = a.stats.weight;
          const wb = b.stats.weight;
          const push = 5;
          a.latV += side * push * (wb / (wa + wb)) * 2;
          b.latV -= side * push * (wa / (wa + wb)) * 2;
          a.x += side * 0.05;
          b.x -= side * 0.05;
          const rm = a.ramT > 0 ? a : b.ramT > 0 ? b : null;
          const vic = rm && (rm === a ? b : a);
          if (rm && vic.isPlayer && vic.invuln <= 0) {
            rm.ramT = 0;
            vic.latV = Math.sign(vic.x - rm.x) * 15;
            vic.wobble = 0.8;
            this.damagePlayer(this.rageT > 0 ? 8 : 24, 7, '被猛烈冲撞！');
            this.cam.addShake(1.3);
            this.audio.play('crash', this.srcOpts(rm));
            this.particles.sparks(tmp.copy(vic.mesh.position).setY(vic.mesh.position.y + 0.6), 26);
          }
          if ((a.isPlayer || b.isPlayer) && this.bumpCd <= 0) {
            this.bumpCd = 0.4;
            this.audio.play('bump');
            const other = a.isPlayer ? b : a;
            this.damagePlayer(3, 0, null);
            other.lastHitBy = this.player;
            other.lastHitT = this.time;
          }
        }
      }
    }
  }

  crashRacer(r, cause, bikeDmg = 0, severity = 1) {
    if (!r.riding) return;
    if (r.isPlayer) {
      r.hp -= bikeDmg * (1.25 - Math.min(1, r.stats.armor * 0.25));
      this.addRage(8);
      this.hud.feed(cause, 'bad');
      this.hud.flash();
      this.cam.addShake(1.4);
      this.combo = 0;
      if (this.mission) this.mission.onCrash();
      if (r.weapon > 0 && Math.random() < 0.4) {
        r.weapon = 0;
        r.rider.setWeapon(0);
        this.hud.feed('武器掉了', 'bad');
      }
    } else {
      // 被玩家打过/推过的人撞车 = 环境击倒
      if (r.lastHitBy === this.player && this.time - r.lastHitT < 3.5) {
        this.creditKO(r, true);
      } else if (Math.abs(r.s - this.player.s) < 160) {
        this.hud.feed(`${r.name} ${cause.replace('！', '')}`, 'info');
      }
    }
    r.startCrash(this, cause, severity);
    this.particles.debris(r.mesh.position, 0x777a80, 18);
    this.particles.sparks(tmp.copy(r.mesh.position).setY(r.mesh.position.y + 0.5), 20);
    this.audio.play('crash', this.srcOpts(r));
  }

  knockDown(t, by, reason) {
    if (!t.riding) return;
    if (t.isPlayer) {
      this.hud.feed(`${by ? by.name : ''} 把你${reason}！`, 'bad');
      this.cam.addShake(1.2);
      this.combo = 0;
      t.hp -= 4;
      if (this.mission) this.mission.onCrash();
      if (by && by.kind === 'rival') this.hud.say(by, choice(WIN_LINES));
      if (t.weapon > 0 && by && by.weapon === 0) {
        by.weapon = t.weapon;
        by.rider.setWeapon(by.weapon);
      }
      if (t.weapon > 0) {
        t.weapon = 0;
        t.rider.setWeapon(0);
      }
    } else if (by && by.isPlayer) {
      this.creditKO(t, false);
    }
    t.startCrash(this, reason, 0.9);
    this.audio.play('crash', this.srcOpts(t));
  }

  creditKO(t, environmental) {
    if (t.koCredited && this.time - t.koCredited < 2) return;
    t.koCredited = this.time;
    this.addCombo(2);
    const base = this.def.koBonus * (t.kind === 'cop' ? 3 : 1) * (environmental ? 1.5 : 1);
    const money = Math.round(base * this.comboMult() * this.mods.money * (t.isBoss ? 3 : 1));
    this.earned.ko += money;
    this.stats.kos += 1;
    this.nitro = this.mods.koNitro ? 100 : Math.min(100, this.nitro + 22 + this.combo * 1.5);
    this.ctx.hitStop(0.12);
    const pl = this.player;
    if (this.mods.koHeal) { pl.hp = Math.min(pl.maxHp, pl.hp + this.mods.koHeal); pl.stamina = Math.min(pl.maxStamina, pl.stamina + 20); }
    if (this.rageT > 0) { this.rageKos += 1; this.stats.rageKos = Math.max(this.stats.rageKos || 0, this.rageKos); this.rageT = Math.min(this.rageMax, this.rageT + 0.7); }
    else this.addRage(17);
    if (this.mods.blast && !this.blasting) {
      this.blasting = true;
      this.particles.explosion(t.mesh.position);
      this.audio.play('explode', this.srcOpts(t));
      for (const o of [...this.racers]) if (o !== t && !o.isPlayer && o.riding && Math.abs(o.riderS - t.riderS) < 9 && Math.abs(o.x - t.x) < 6) { o.lastHitBy = pl; o.lastHitT = this.time; this.knockDown(o, pl, '被炸飞'); }
      this.blasting = false;
    }
    // 击倒特写
    if (this.save.settings.kocam !== false && this.koCd <= 0 && this.state === 'racing' && (t.isBoss || this.combo >= 4 || environmental || Math.random() < 0.4)) {
      this.koCam = { r: t, t: t.isBoss ? 1.7 : 1.15, side: t.x > pl.x ? 1 : -1, a: Math.random() };
      this.koCd = 9;
      pl.invuln = Math.max(pl.invuln || 0, 0.9);
      this.audio.play('whoosh', { pitch: 0.6 });
    }
    this.cam.addShake(1.0);
    this.player.rider.cheer();
    if (t.kind === 'cop') {
      this.stats.copKos += 1;
      this.heat = Math.min(3, this.heat + 1.2);
      this.hud.feed(`击倒警察！ +$${money}  通缉升级`, 'warn');
    } else {
      this.hud.feed(`${environmental ? '借刀击倒' : '击倒'} ${t.name}！ +$${money}`, 'good');
      this.hud.say(t, choice(KO_LINES));
      this.save.grudges[t.name] = Math.min(5, (this.save.grudges[t.name] || 0) + 1);
    }
    this.audio.play('ko');
    this.hud.ko(environmental, t);
    if (this.mission) this.mission.onKO(t);
  }

  damagePlayer(stamina, hp, cause) {
    const p = this.player;
    if (!p.riding || p.invuln > 0) return;
    p.stamina -= stamina;
    p.hp -= hp;
    if (cause) this.hud.feed(cause, 'bad');
    if (stamina > 4) this.hud.flash();
    if (p.stamina <= 0) {
      p.stamina = 0;
      this.knockDown(p, null, '体力耗尽摔下车');
    }
  }

  // ---------------------------------------------------------------- 事件回调

  onHit(a, t, info) {
    const isP = a.isPlayer;
    if (isP) {
      this.stats.hits += 1;
      this.addCombo(1);
      this.addRage(info.heavy ? 8 : info.countered ? 10 : 5);
      this.hud.pow(info.pos, info.weapon, info.heavy, info.countered);
      this.ctx.hitStop(info.heavy ? 0.09 : 0.05);
      this.cam.addShake(info.heavy ? 0.8 : 0.45);
      if (info.countered) this.hud.feed('反击！', 'good');
      if (info.stole) {
        this.stats.steals += 1;
        this.earned.stunt += 50;
        this.hud.feed(`抢到${WEAPONS[a.weapon].name}！`, 'good');
      }
      if (t.kind === 'cop') {
        this.heat = Math.min(3, this.heat + 0.35);
        if (this.heat >= 0.3 && this.cops.length === 0) this.copSpawnT = 0;
      }
    }
    if (t.isPlayer) {
      this.hud.flash();
      this.cam.addShake(0.7);
      this.player.hp -= 1;
      this.addRage(4);
      if (info.stole) this.hud.feed(`${a.name} 抢走了你的武器！`, 'bad');
      else if (Math.random() < 0.35) this.hud.feed(`${a.name} ${['揍了你', '抡了你一下', '抽了你一链子', '一棒砸过来', '电了你一下', '警棍伺候', '撬了你一下', '拍了你一锅', '划了你一刀'][Math.max(0, info.weapon)] || '踹了你'}`, 'bad');
    }
    const kind = info.kick ? 'kick' : ['punch', 'pipe', 'chain', 'bat', 'prod', 'pipe', 'pipe', 'pan', 'blade'][info.weapon] || 'punch';
    this.audio.play(`hit_${kind}`, { ...this.srcOpts(t), heavy: info.heavy });
    if (t.isPlayer || isP) this.audio.play('grunt', { ...this.srcOpts(t), pitch: t.isPlayer ? 1 : 1.2 + Math.random() * 0.3 });
  }

  addCombo(n) {
    this.combo += n;
    this.comboT = 3.2;
    this.stats.comboBest = Math.max(this.stats.comboBest, this.combo);
  }

  comboMult() {
    return 1 + Math.min(this.combo, 20) * 0.1;
  }

  onLand(r) {
    const l = r.landed;
    r.landed = null;
    if (!r.isPlayer) return;
    if (l.turns > 0 || l.err > 0.5) {
      if (l.err > 1.05 + this.mods.landing) { this.crashRacer(r, '特技失误！', 10, 1.1); return; }
      if (l.turns > 0) {
        const m2 = Math.round(180 * l.turns * l.turns * this.comboMult() * this.mods.airGain * this.mods.money);
        this.earned.stunt += m2;
        this.stats.flips = (this.stats.flips || 0) + l.turns;
        this.stats.bestFlip = Math.max(this.stats.bestFlip || 0, l.turns);
        this.nitro = Math.min(100, this.nitro + 30 * l.turns * this.mods.airGain);
        this.addRage(14 * l.turns);
        this.addCombo(2 * l.turns);
        this.hud.feed(`${l.turns > 1 ? `${l.turns} 连翻` : '空翻'}落地！ +$${m2}`, 'good');
        this.audio.play('perfect');
      }
    }
    if (l.airT > 0.55) {
      const money = Math.round(l.airT * 90 * this.mods.airGain * this.mods.money);
      this.earned.stunt += money;
      this.stats.maxAir = Math.max(this.stats.maxAir, l.airT);
      this.hud.feed(`飞跃 ${l.airT.toFixed(1)} 秒  +$${money}`, 'good');
      this.nitro = Math.min(100, this.nitro + l.airT * 10);
    }
    if (l.impact > 5) {
      this.cam.addShake(Math.min(1.2, l.impact * 0.08));
      this.audio.play('land', { heavy: l.impact > 10 });
      this.track.project(r.s, r.x, tmp, 0.1);
      this.particles.dust(tmp, this.def.theme.ground.dirt, 8, 1.2);
    }
    if (l.impact > 15) r.hp -= (l.impact - 15) * 1.5;
  }

  onNearMiss(car) {
    this.stats.nearMiss += 1;
    const money = Math.round(30 * this.comboMult() * this.mods.money);
    this.addRage(6);
    this.earned.stunt += money;
    this.nitro = Math.min(100, this.nitro + 9);
    this.hud.feed(`险过！ +$${money}`, 'good');
    this.audio.play('whoosh');
  }

  onPickup(p) {
    const pl = this.player;
    if (p.type === 'nitro') {
      this.nitro = Math.min(100, this.nitro + 40);
      this.hud.feed('氮气 +40', 'good');
    } else if (p.type === 'repair') {
      pl.hp = Math.min(pl.maxHp, pl.hp + 30);
      pl.stamina = pl.maxStamina;
      this.hud.feed('车况修复 +30', 'good');
    } else if (p.type === 'arms') {
      const pool = [1, 2, 3, 6, 7, 8].filter((w) => w !== pl.weapon);
      const w = pool[Math.floor(Math.random() * (this.def.level > 2 ? pool.length : pool.length - 1))];
      pl.weapon = w;
      pl.rider.setWeapon(w);
      this.hud.feed(`捡到${WEAPONS[w].name}`, 'good');
    } else {
      const m = 150 + Math.round(Math.random() * 3) * 50;
      this.earned.pickup += m;
      this.hud.feed(`现金 +$${m}`, 'good');
    }
    this.particles.hit(p.mesh.position.clone().setY(p.mesh.position.y + 1.1), p.type === 'nitro' ? 0x2fb6ff : p.type === 'repair' ? 0x3fdc6a : p.type === 'arms' ? 0xff6a30 : 0xffd23d, 24);
    this.audio.play('pickup');
  }

  onScrape(r, side, into) {
    if (r.isPlayer) {
      if (this.bumpCd <= 0 && into > 3) {
        this.bumpCd = 0.35;
        this.damagePlayer(0, Math.min(8, into * 0.8), null);
        this.audio.play('scrape');
        this.cam.addShake(0.4);
      }
      this.fxScrape(r, side);
    }
  }

  fxScrape(r, side = 0) {
    if (r.mode === 'ride') this.track.project(r.s, r.x + side * 0.4, tmp, 0.4);
    else this.track.project(r.crash.bs, r.crash.bx, tmp, 0.2);
    this.particles.sparks(tmp, 3, -side);
  }

  onRiderBounce(r, final) {
    const c = r.crash;
    this.track.project(c.rs, c.rx, tmp, 0.3);
    this.particles.dust(tmp, this.def.theme.ground.dirt, final ? 8 : 5, 1);
    this.audio.play('thud', this.srcOpts(r));
    if (r.isPlayer) this.cam.addShake(0.6);
  }

  canGetUp(r) {
    if (r.isPlayer && r.hp <= 0 && this.mods.revive > 0) {
      this.mods.revive -= 1;
      r.hp = r.maxHp;
      this.hud.feed('第二条命！满血复活', 'good');
      this.audio.play('perfect');
    }
    if (r.isPlayer && r.hp <= 0) {
      this.gameOver('wrecked');
      return false;
    }
    return this.state !== 'over';
  }

  onRemount(r) {
    if (r.isPlayer) {
      r.stamina = r.maxStamina;
      this.hud.feed('重新上车！', 'info');
    } else {
      r.stamina = r.maxStamina * 0.7;
    }
  }

  onFinish(r) {
    r.finishTime = this.time;
    if (r.isPlayer) {
      this.playerFinished = true;
      this.state = 'finished';
      this.finishRank = this.rankOf(r);
      if (this.mission && !this.mission.onFinish()) {
        this.failText = this.mission.failText;
        this.hud.banner(this.failText, 'bad');
        this.audio.play('finish');
        return;
      }
      this.slow = 0.9;
      this.hud.banner(this.mission && this.mission.type !== 'race' && this.mission.type !== 'duel' ? '任务完成' : this.finishRank === 1 ? '冠军' : `第 ${this.finishRank} 名`, 'good');
      this.hud.feed(this.finishRank === 1 ? '冠军！' : `冲线！第 ${this.finishRank} 名`, 'good');
      this.audio.play(this.finishRank <= 3 ? 'cheer' : 'finish');
      tmp.copy(r.mesh.position);
      this.particles.confetti(tmp);
    }
  }

  gameOver(reason) {
    if (this.state === 'over' || this.state === 'finished') return;
    this.state = 'over';
    this.overReason = reason;
    this.overT = 0;
    if (reason === 'busted') {
      this.hud.banner('被捕', 'bad');
      this.audio.play('busted');
    } else if (reason === 'wrecked') {
      this.hud.banner('摩托报废', 'bad');
      this.particles.explosion(this.player.crash ? this.player.mesh.position : this.player.mesh.position);
      this.audio.play('explode');
    } else if (reason === 'failed') {
      this.hud.banner(this.failText || '任务失败', 'bad');
      this.audio.play('busted');
    } else {
      this.hud.banner('未能完赛', 'bad');
    }
  }

  // ---------------------------------------------------------------- 警察

  updateCops(dt) {
    if (this.state !== 'racing') return;
    const p = this.player;
    const len = this.track.length;
    if (this.mission && !['escape', 'race', 'duel'].includes(this.mission.type) && this.heat < 0.3 && !this.cops.length) return;
    // 关卡巡警
    if (!this.copSpawned && this.def.cops > 0 && p.s > len * 0.18 && p.s < len * 0.85) {
      this.copSpawned = true;
      this.spawnCop();
    }
    if (!this.policeCarSpawned && this.def.cops >= 2 && p.s > len * 0.5 && p.s < len * 0.85) {
      this.policeCarSpawned = true;
      this.traffic.spawnCar({ type: 'police', dir: 1, s: p.s - 75, x: 2, v: p.v + 14 });
      this.hud.feed('警车在后面！', 'warn');
    }
    // 通缉等级追加警力
    this.copSpawnT -= dt;
    const want = this.mission && this.mission.type === 'boss' ? 0 : Math.ceil(this.heat - 0.2);
    if (want > this.cops.length && this.copSpawnT <= 0 && p.s < len - 300) {
      this.copSpawnT = 9;
      this.spawnCop(140);
    }
    let near = false;
    for (const c of [...this.cops]) {
      const ds = c.riderS - p.riderS;
      if (Math.abs(ds) < 220) near = true;
      if (ds < -650) {
        this.removeRacer(c);
        this.hud.feed('甩掉警察了！', 'good');
        this.heat = Math.max(0, this.heat - 1);
        continue;
      }
      // 逮捕：玩家倒地时警察停在旁边
      if (!(this.mission && this.mission.type === 'boss') && p.mode !== 'ride' && c.riding && p.crash.phase !== 'fly' && p.crash.phase !== 'mount') {
        const dx = Math.abs(c.x - p.crash.rx);
        if (Math.abs(c.s - p.crash.rs) < 9 && dx < 7 && c.v < 10) {
          c.bustT = (c.bustT || 0) + dt;
          if (c.bustT > 0.6) this.gameOver('busted');
        }
      } else c.bustT = 0;
    }
    if (!near) this.heat = Math.max(0, this.heat - dt * 0.03);
  }

  // ---------------------------------------------------------------- 名次 / 特效

  rankOf(r) {
    let ahead = 0;
    for (const o of this.rivals) {
      if (o === r) continue;
      if (o.finishTime != null && (r.finishTime == null || o.finishTime < r.finishTime)) ahead += 1;
      else if (o.finishTime == null && r.finishTime == null && o.riderS > r.riderS) ahead += 1;
    }
    return ahead + 1;
  }

  computeRanks() {
    const p = this.player;
    const prev = this.rank;
    this.rank = p.finishTime != null ? this.finishRank : this.rankOf(p);
    if (prev && this.rank < prev && this.state === 'racing') {
      const passed = this.rivals.find((r) => r.riderS < p.s && r.riderS > p.s - 12);
      if (passed && (!this.lastPass || this.time - this.lastPass > 1.5)) {
        this.lastPass = this.time;
        this.hud.feed(`超越 ${passed.name} → 第 ${this.rank}`, 'info');
      }
    }
  }

  standings() {
    const list = [this.player, ...this.rivals].map((r) => ({ name: r.name, look: r.isPlayer ? 'YE' : r.lookName, ft: r.finishTime, s: r.riderS, player: r.isPlayer, color: r.color }));
    list.sort((a, b) => {
      if (a.ft != null && b.ft != null) return a.ft - b.ft;
      if (a.ft != null) return -1;
      if (b.ft != null) return 1;
      return b.s - a.s;
    });
    return list;
  }

  effects(dt) {
    const p = this.player;
    for (const r of this.racers) {
      if (!r.riding || !r.mesh.visible) continue;
      if (r.nitro) {
        for (let i = 0; i < r.model.flames.length; i += 1) {
          r.model.exhaustWorld(i, tmp);
          this.particles.flame(tmp, 10);
        }
      }
      if (!r.air && !r.offroad && r.v > 12 && (r.braking || Math.abs(r.latV) > 9.5 || r.wobble > 0.3 || r.launch > 0.3)) {
        const a = r.braking || r.launch > 0.3 ? 0.9 : 0.5;
        if (r.skS != null && r.s - r.skS < 6 && r.s > r.skS) this.track.addSkid(r.skS, r.skX, r.s - 0.7, r.x, a);
        r.skS = r.s - 0.7;
        r.skX = r.x;
      } else r.skS = null;
      if (r.braking && r.v > 20 && Math.random() < 0.5) {
        this.track.project(r.s + 0.7, r.x, tmp, 0.1);
        this.particles.smoke(tmp, 1, 0.75);
      }
      if (r.scrape > 0 && r.isPlayer && Math.random() < 0.5) this.fxScrape(r, Math.sign(r.x));
    }
    // 下雪/沙地路段，高速时后轮扬尘
    if (p.riding && p.v > 30 && this.def.theme.id === 'desert' && Math.random() < 0.25) {
      this.track.project(p.s + 0.8, p.x, tmp, 0.05);
      this.particles.dust(tmp, 0xd9b27a, 1);
    }
  }

  // 相对玩家的声源参数
  srcOpts(o) {
    const p = this.player;
    const s = o.s ?? o.riderS;
    const ds = (s ?? p.s) - p.riderS;
    const dx = (o.x ?? 0) - (p.riding ? p.x : p.crash.rx);
    const dist = Math.hypot(ds, dx);
    return { vol: clamp(1.2 / (1 + dist / 18), 0, 1), pan: clamp(dx / 10, -1, 1) };
  }

  sfx(name, src, opts = {}) {
    this.audio.play(name, { ...this.srcOpts(src.isPlayer ? { s: this.player.s, x: this.player.x } : src), ...opts });
  }

  // ---------------------------------------------------------------- 结算

  summary() {
    const p = this.player;
    let status = 'finished';
    if (this.state === 'over') status = this.overReason;
    else if (this.mission && !this.mission.ok) status = 'failed';
    const rank = status === 'finished' ? this.finishRank : 8;
    const prize = status === 'finished' ? Math.round((this.mission && this.mission.type !== 'race' ? this.def.prize[1] : this.def.prize[rank] || 0) * this.mods.money) : 0;
    const repair = Math.round(clamp((p.maxHp - Math.max(0, p.hp)) / p.maxHp, 0, 1) * (250 + this.def.level * 150));
    return {
      status, rank, time: p.finishTime, prize,
      ko: this.earned.ko, stunt: this.earned.stunt, pickup: this.earned.pickup,
      repair, failText: this.failText || '', stars: this.mission ? this.mission.stars() : 0, hpRatio: Math.max(0, p.hp) / p.maxHp, weapon: p.weapon, standings: this.standings(), stats: { ...this.stats }, heat: this.heat,
    };
  }

  dispose() {
    if (this.mission) this.mission.dispose();
    this.traffic.clear();
    for (const r of [...this.racers]) {
      this.scene.remove(r.mesh);
      if (r.rider && r.rider.root.parent) r.rider.root.parent.remove(r.rider.root);
      r.model.dispose();
      this.hud.removeLabel(r);
    }
    this.racers = [];
    for (const g of this.gates) {
      this.scene.remove(g.mesh);
      g.mesh.traverse((o) => {
        if (!o.isMesh) return;
        o.geometry.dispose();
        if (o.material.map) {
          o.material.map.dispose();
          o.material.dispose();
        }
      });
    }
    this.scenery.dispose();
    this.scene.remove(this.track.group);
    this.track.dispose();
    this.particles.clear();
  }
}

export { BARRIER };
