import * as THREE from 'three';
import { Track, EDGE, D_MAX, D_MIN, BARRIER } from '../world/track.js';
import { Scenery } from '../world/scenery.js';
import { BikeModel } from '../models/bike.js';
import { createGate } from '../models/vehicles.js';
import { Racer } from './racer.js';
import { Traffic } from './traffic.js';
import { rivalControl, copControl, cruiseControl, steerTo, curveLimit, laneBlocked } from './ai.js';
import { startAttack, updateAttack, findTarget, reachOf } from './combat.js';
import { RIVALS, WEAPONS, bikeStats, JACKET_COLORS, HELMET_COLORS } from '../data.js';
import { upgradesOf } from '../save.js';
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

    this.track = new Track(def, ctx.renderer.maxAnisotropy);
    this.scene.add(this.track.group);
    ctx.env.setTheme(def.theme, this.track);
    this.scenery = new Scenery(this.track, this.scene);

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
    this.track.setView(this.player.s);
    this.cam.snap();
  }

  // ---------------------------------------------------------------- 创建

  buildPlayer() {
    const save = this.save;
    const bike = save.bike;
    const stats = bikeStats(bike, upgradesOf(save, bike));
    const model = new BikeModel({
      style: stats.style, color: stats.color, accent: stats.accent,
      rider: { jacket: JACKET_COLORS[save.rider.jacket] ?? JACKET_COLORS[0], helmet: HELMET_COLORS[save.rider.helmet] ?? HELMET_COLORS[0], helmetStripe: 0x16181c, stripe: 0xf2f2f0 },
    });
    this.scene.add(model.group);
    const p = new Racer({ kind: 'player', name: '你', isPlayer: true, model, stats, color: 0xffd23d, s: -4, x: 3.2, grit: 1 });
    p.maxHp = 100 * stats.armor;
    p.hp = p.maxHp;
    p.y = this.track.elevationAt(p.s);
    this.player = p;
    this.racers.push(p);
  }

  buildRivals() {
    const rnd = mulberry32(this.def.seed + 99);
    const level = this.def.level;
    // 高等级更容易遇到高手
    const pool = shuffle(RIVALS, rnd).sort((a, b) => (b.skill - a.skill) * (level - 2.5) * 0.3 + (rnd() - 0.5));
    const picks = pool.slice(0, 7);
    const slots = [[20, -3.2], [20, 3.2], [14, -3.2], [14, 3.2], [8, -3.2], [8, 3.2], [-4, -3.2]];
    this.rivals = picks.map((d, i) => {
      const model = new BikeModel({
        style: d.style, color: d.color, accent: 0x16181c,
        rider: { jacket: d.color, helmet: d.color, helmetStripe: 0xf2f2f0, stripe: 0x16181c, pants: 0x1c1d22 },
      });
      this.scene.add(model.group);
      const skill = d.skill;
      const stats = {
        maxSpeed: this.def.rivalSpeed * (0.95 + skill * 0.08),
        accel: 10 + skill * 5 + this.def.level * 0.8, handling: 11 + skill * 3.5,
        weight: STYLE_WEIGHT[d.style] || 1, offroad: d.style === 'dirt' ? 0.85 : 0.25, nitroPower: 1,
      };
      const weapon = level === 1 && rnd() < 0.45 ? 0 : d.weapon;
      const r = new Racer({
        kind: 'rival', name: d.name, color: d.color, model, stats,
        s: slots[i][0], x: slots[i][1], skill, aggr: d.aggr, grit: d.grit, weapon,
        topMul: 0.98 + rnd() * 0.04, laneT: rb(1, 3), targetX: slots[i][1],
        grudge: this.save.grudges[d.name] || 0, def: d,
        maxStamina: 100 * d.grit, stamina: 100 * d.grit,
      });
      r.y = this.track.elevationAt(r.s);
      model.rider.setWeapon(weapon);
      this.racers.push(r);
      return r;
    });
  }

  spawnCop(behind = 170) {
    const p = this.player;
    const model = new BikeModel({ cop: true, rider: { jacket: 0x1b2a4a, helmet: 0xf4f5f7, helmetStripe: 0x1b2f6e, stripe: 0xd9a93a, pants: 0x1b2a4a } });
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
    this.hud.feed('🚨 警察来了！别被他追上！', 'warn');
    this.audio.play('siren_start');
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
        else ctl = r.finishTime != null ? cruiseControl(r, this) : rivalControl(r, this, dt);
        this.updateDraft(r);
        r.ride(dt, ctl, this);
        updateAttack(this, r, dt);
        this.checkCollisions(r);
        if (r.landed) this.onLand(r);
        if (r.finishTime == null && r.s >= this.track.length && r.kind !== 'cop') this.onFinish(r);
      } else {
        r.updateCrash(dt, this);
      }
    }
    this.racerBumps();
    this.updateCops(dt);

    // 视点
    const viewS = p.mode === 'ride' ? p.s : p.crash.rs * 0.7 + p.crash.bs * 0.3;
    const prevView = this.track.view.s;
    this.track.setView(viewS);
    const scroll = (viewS - prevView) / Math.max(dt, 1e-4);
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
      if (unfinished === 0) {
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
      const p = this.player;
      const rpm = this.rpmStart;
      if (rpm > 0.55 && rpm < 0.88) {
        p.v = 16;
        p.launch = 0.9;
        this.nitro = Math.min(100, this.nitro + 25);
        this.hud.feed('⚡ 完美起步！', 'good');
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
    if (input.kickDown) startAttack(this, p, true);

    const wantNitro = input.nitro && this.nitro > 1;
    if (wantNitro && !p.nitro) this.audio.play('nitro');
    if (wantNitro) this.nitro = Math.max(0, this.nitro - (28 / (st.nitroPower || 1)) * dt);
    else {
      const cruise = p.v > st.maxSpeed * 0.7 ? 1.8 : 0;
      this.nitro = Math.min(100, this.nitro + (2 + cruise + p.draft * 7) * st.nitro * dt);
    }
    return { throttle: input.throttle, brake: input.brake, steer: input.steer, nitro: wantNitro };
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
    if (r.invuln > 0 && !r.isPlayer) return;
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
          if (r.isPlayer) this.hud.feed('💥 撞飞风滚草', 'info');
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
        if (hit.rel > 12) {
          this.crashRacer(r, '追尾汽车！', 20, 1.1);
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
      r.hp -= bikeDmg * (1.25 - r.stats.armor * 0.25);
      this.hud.feed(`💥 ${cause}`, 'bad');
      this.hud.flash();
      this.cam.addShake(1.4);
      this.combo = 0;
      if (r.weapon > 0) {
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
      this.hud.feed(`💥 ${by ? by.name : ''} 把你${reason}！`, 'bad');
      this.cam.addShake(1.2);
      this.combo = 0;
      t.hp -= 4;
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
    const money = Math.round(base * this.comboMult());
    this.earned.ko += money;
    this.stats.kos += 1;
    this.nitro = Math.min(100, this.nitro + 22 + this.combo * 1.5);
    this.ctx.hitStop(0.12);
    this.cam.addShake(1.0);
    this.player.rider.cheer();
    if (t.kind === 'cop') {
      this.stats.copKos += 1;
      this.heat = Math.min(3, this.heat + 1.2);
      this.hud.feed(`👮 击倒警察！+$${money}  通缉升级`, 'warn');
    } else {
      this.hud.feed(`${environmental ? '🌪 环境击倒' : '👊 击倒'} ${t.name}！ +$${money}`, 'good');
      this.hud.say(t, choice(KO_LINES));
      this.save.grudges[t.name] = Math.min(5, (this.save.grudges[t.name] || 0) + 1);
    }
    this.audio.play('ko');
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
      this.ctx.hitStop(info.heavy ? 0.09 : 0.05);
      this.cam.addShake(info.heavy ? 0.8 : 0.45);
      if (info.countered) this.hud.feed('⚔ 反击！', 'good');
      if (info.stole) {
        this.stats.steals += 1;
        this.earned.stunt += 50;
        this.hud.feed(`🫳 抢到${WEAPONS[a.weapon].name}！`, 'good');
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
      if (info.stole) this.hud.feed(`${a.name} 抢走了你的武器！`, 'bad');
      else if (Math.random() < 0.35) this.hud.feed(`${a.name} ${['揍了你', '抡了你一下', '抽了你一链子', '一棒砸过来', '电了你一下', '警棍伺候'][Math.max(0, info.weapon)] || '踹了你'}`, 'bad');
    }
    const kind = info.kick ? 'kick' : ['punch', 'pipe', 'chain', 'bat', 'prod', 'pipe'][info.weapon] || 'punch';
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
    if (l.airT > 0.55) {
      const money = Math.round(l.airT * 90);
      this.earned.stunt += money;
      this.stats.maxAir = Math.max(this.stats.maxAir, l.airT);
      this.hud.feed(`🛫 飞跃 ${l.airT.toFixed(1)} 秒  +$${money}`, 'good');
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
    const money = Math.round(30 * this.comboMult());
    this.earned.stunt += money;
    this.nitro = Math.min(100, this.nitro + 9);
    this.hud.feed(`💨 险过！ +$${money}`, 'good');
    this.audio.play('whoosh');
  }

  onPickup(p) {
    const pl = this.player;
    if (p.type === 'nitro') {
      this.nitro = Math.min(100, this.nitro + 40);
      this.hud.feed('⚡ 氮气 +40', 'good');
    } else if (p.type === 'repair') {
      pl.hp = Math.min(pl.maxHp, pl.hp + 30);
      pl.stamina = pl.maxStamina;
      this.hud.feed('🔧 车况修复 +30', 'good');
    } else {
      const m = 150 + Math.round(Math.random() * 3) * 50;
      this.earned.pickup += m;
      this.hud.feed(`💰 现金 +$${m}`, 'good');
    }
    this.particles.hit(p.mesh.position.clone().setY(p.mesh.position.y + 1.1), p.type === 'nitro' ? 0x2fb6ff : p.type === 'repair' ? 0x3fdc6a : 0xffd23d, 24);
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
      this.hud.feed(this.finishRank === 1 ? '🏆 冠军！' : `冲线！第 ${this.finishRank} 名`, 'good');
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
      this.hud.banner('🚨 BUSTED 被捕了！', 'bad');
      this.audio.play('busted');
    } else if (reason === 'wrecked') {
      this.hud.banner('💥 摩托报废！', 'bad');
      this.particles.explosion(this.player.crash ? this.player.mesh.position : this.player.mesh.position);
      this.audio.play('explode');
    } else {
      this.hud.banner('⌛ 未能完赛', 'bad');
    }
  }

  // ---------------------------------------------------------------- 警察

  updateCops(dt) {
    if (this.state !== 'racing') return;
    const p = this.player;
    const len = this.track.length;
    // 关卡巡警
    if (!this.copSpawned && this.def.cops > 0 && p.s > len * 0.18 && p.s < len * 0.85) {
      this.copSpawned = true;
      this.spawnCop();
    }
    if (!this.policeCarSpawned && this.def.cops >= 2 && p.s > len * 0.5 && p.s < len * 0.85) {
      this.policeCarSpawned = true;
      this.traffic.spawnCar({ type: 'police', dir: 1, s: p.s - 75, x: 2, v: p.v + 14 });
      this.hud.feed('🚓 警车在后面！', 'warn');
    }
    // 通缉等级追加警力
    this.copSpawnT -= dt;
    const want = Math.ceil(this.heat - 0.2);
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
        this.hud.feed('👋 甩掉警察了！', 'good');
        this.heat = Math.max(0, this.heat - 1);
        continue;
      }
      // 逮捕：玩家倒地时警察停在旁边
      if (p.mode !== 'ride' && c.riding && p.crash.phase !== 'fly' && p.crash.phase !== 'mount') {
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
    const list = [this.player, ...this.rivals].map((r) => ({ name: r.name, ft: r.finishTime, s: r.riderS, player: r.isPlayer, color: r.color }));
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
    const rank = status === 'finished' ? this.finishRank : 8;
    const prize = status === 'finished' ? this.def.prize[rank] || 0 : 0;
    const repair = Math.round(clamp((p.maxHp - Math.max(0, p.hp)) / p.maxHp, 0, 1) * (250 + this.def.level * 150));
    return {
      status, rank, time: p.finishTime, prize,
      ko: this.earned.ko, stunt: this.earned.stunt, pickup: this.earned.pickup,
      repair, standings: this.standings(), stats: { ...this.stats }, heat: this.heat,
    };
  }

  dispose() {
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
