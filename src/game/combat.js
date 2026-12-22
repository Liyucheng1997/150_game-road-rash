import * as THREE from 'three';
import { WEAPONS, KICK } from '../data.js';
import { clamp } from '../core/util.js';

// 近战：挥击有前摇与命中帧（挥到 45% 时判定），可以在对手蓄力时反击夺械。

const tmp = new THREE.Vector3();

export function weaponOf(r) {
  return WEAPONS[r.weapon] || WEAPONS[0];
}

// 在攻击者附近找目标；preferSide 为 0 时自动选最近的
export function findTarget(race, a, reach, preferSide = 0) {
  let best = null;
  let bestScore = Infinity;
  for (const t of race.racers) {
    if (t === a || !t.riding) continue;
    if (t.kind === 'cop' && a.kind === 'cop') continue;
    const ds = t.s - a.s;
    const dx = t.x - a.x;
    if (ds < -2.6 || ds > 4.2) continue;
    const adx = Math.abs(dx);
    if (adx > reach + 0.6 || adx < 0.3) continue;
    let score = adx + Math.abs(ds - 0.5) * 0.6;
    if (preferSide && Math.sign(dx) !== preferSide) score += 2;
    if (a.isPlayer && t.kind === 'cop') score += 0.4;
    if (score < bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

export function startAttack(race, a, kick = false, heavy = false, forcedSide = 0) {
  if (!a.riding || a.attackCd > 0 || a.stun > 0) return false;
  const w = kick ? KICK : weaponOf(a);
  const target = findTarget(race, a, w.reach, forcedSide || (a.isPlayer ? Math.sign(a.steer) : 0));
  const side = target ? Math.sign(target.x - a.x) || 1 : forcedSide || (a.steer >= 0 ? 1 : -1);
  const dur = kick ? 0.42 : heavy ? 0.46 : 0.34;
  a.attackCd = (kick ? KICK.cd : w.cd) * (heavy ? 1.4 : 1);
  a.pending = { t: dur * 0.45, kick, heavy, side, target };
  a.windup = 0;
  if (a.rider) {
    if (kick) a.rider.kick(side);
    else a.rider.swing(side, 0.34, heavy);
  }
  race.sfx('swish', a, { heavy });
  return true;
}

// 每帧推进挂起的攻击，到命中帧时结算
export function updateAttack(race, a, dt) {
  a.attackCd = Math.max(0, a.attackCd - dt);
  const p = a.pending;
  if (!p) return;
  p.t -= dt;
  if (p.t > 0) return;
  a.pending = null;
  if (!a.riding) return;
  const w = p.kick ? KICK : weaponOf(a);
  // 优先原目标，其次同侧任何人
  let t = p.target;
  const inRange = (tt) => tt && tt.riding && Math.abs(tt.s - a.s - 0.5) < 3.6 && Math.abs(tt.x - a.x) < w.reach + 0.45 && Math.sign(tt.x - a.x) === p.side;
  if (!inRange(t)) {
    t = null;
    for (const o of race.racers) {
      if (o !== a && inRange(o) && !(o.kind === 'cop' && a.kind === 'cop')) { t = o; break; }
    }
  }
  if (!t) {
    if (a.isPlayer && race.mission) race.mission.hitVehicle(a, w.dmg * (p.heavy ? 1.65 * race.mods.heavy : 1) * race.mods.dmg * (race.rageT > 0 ? 1.6 : 1), p.side, p.heavy);
    return;
  }
  resolveHit(race, a, t, p, w);
}

function resolveHit(race, a, t, p, w) {
  if (t.invuln > 0) return;
  const behind = t.s - a.s > 1.2;
  let dmg = w.dmg * (p.heavy ? 1.65 : 1) * (behind ? 1.2 : 1);
  const countered = !p.kick && t.windup > 0.05;
  const md = race.mods;
  if (countered) dmg *= a.isPlayer ? md.counter : 1.3;
  if (a.isPlayer) dmg *= md.dmg * (p.heavy ? md.heavy : 1) * (p.kick ? md.kick : 1) * (race.rageT > 0 ? 1.7 : 1);
  if (t.isPlayer && race.rageT > 0) dmg *= 0.35;
  if (a.isBoss) dmg *= 1.25;
  if (a.kind !== 'player' && t.isPlayer) dmg *= race.difficultyMul;
  const grit = t.grit || 1;
  const knock = (w.knock * (p.heavy ? 1.5 : 1) * (a.stats.weight || 1)) / (t.stats.weight || 1) * (a.isPlayer && p.kick ? Math.sqrt(md.kick) : 1);
  t.stamina -= dmg / grit;
  t.latV += p.side * knock * 3.2;
  t.x += p.side * knock * 0.35;
  t.v *= p.kick ? 0.96 : 0.985;
  t.wobble = Math.max(t.wobble, p.kick ? 0.5 : 0.25);
  t.windup = 0;
  t.lastHitBy = a;
  t.lastHitT = race.time;
  if (t.rider) t.rider.hurt(p.side);
  if (t.isPlayer && md.thorns) { a.stamina -= md.thorns; a.lastHitBy = t; a.lastHitT = race.time; if (a.stamina <= 0) race.knockDown(a, t, '被倒刺扎翻'); }
  if (a.isPlayer && md.shock && Math.random() < md.shock) { t.stun = Math.max(t.stun, t.isBoss ? 0.6 : 1.3); race.particles.electric(t.mesh.position); }
  if (!p.kick && w.stun) t.stun = t.isBoss || t.isPlayer ? w.stun * 0.45 : w.stun;
  if (!t.isPlayer) t.grudge = (t.grudge || 0) + (a.isPlayer ? 1 : 0);

  // 反击夺械：对手蓄力时被你打中，或拳头打持械者有几率抢到
  let stole = false;
  if (!p.kick && t.weapon > 0 && t.weapon !== 5 && (a.weapon === 0 || a.weapon < t.weapon)) {
    const chance = countered ? 1 : (a.weapon === 0 ? 0.3 : 0.12) + (a.isPlayer ? md.steal : 0);
    if (Math.random() < chance) {
      a.weapon = t.weapon;
      t.weapon = 0;
      if (a.rider) a.rider.setWeapon(a.weapon);
      if (t.rider) t.rider.setWeapon(0);
      stole = true;
    }
  }

  // 命中特效
  if (a.rider) a.rider.weaponTip(tmp);
  else tmp.copy(t.mesh.position).setY(t.mesh.position.y + 1.4);
  if (!a.rider || a.weapon === 0 || p.kick) tmp.copy(t.mesh.position).setY(t.mesh.position.y + (p.kick ? 0.8 : 1.5));
  race.particles.hit(tmp, p.kick ? 0xffe080 : 0xfff0a0, p.heavy ? 26 : 16);
  if (!p.kick && w.stun) race.particles.electric(tmp);
  race.onHit(a, t, { dmg, kick: p.kick, heavy: p.heavy, countered, stole, weapon: p.kick ? -1 : a.weapon, behind, pos: tmp.clone() });

  if (t.stamina <= 0) {
    t.stamina = 0;
    race.knockDown(t, a, p.kick ? '被踹下车' : '被打下车');
  }
}

// AI 蓄力（给玩家看得见的前摇）
export function aiWindup(race, a, target, dt) {
  if (a.windup <= 0) {
    a.windup = 0.001;
    a.windSide = Math.sign(target.x - a.x) || 1;
    a.windTarget = target;
    return;
  }
  a.windup += dt;
  const hold = (0.42 - (a.skill || 0.5) * 0.12) * (a.bigHit ? 1.9 : 1);
  if (a.windup >= hold) {
    a.windup = 0;
    const kick = Math.random() < 0.18 && Math.abs(target.x - a.x) < KICK.reach;
    startAttack(race, a, kick && !a.bigHit, a.bigHit || Math.random() < 0.15 * (a.aggr || 0.5), a.windSide);
    a.bigHit = false;
  }
}

export function reachOf(r, kick = false) {
  return kick ? KICK.reach : weaponOf(r).reach;
}

export { clamp };
