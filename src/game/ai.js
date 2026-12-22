import { clamp, rb } from '../core/util.js';
import { EDGE } from '../world/track.js';
import { findTarget, aiWindup, reachOf } from './combat.js';

// 对手与警察的驾驶/战斗决策。AI 与玩家使用同一套物理，只是由这里产生输入。

const LANES = [-6, -2, 2, 6];
const CENTRIFUGAL = 0.55;

export function steerTo(r, race, tx) {
  const st = r.stats;
  const c = race.track.curvatureAt(r.s + 6);
  const maxLat = st.handling * (0.45 + 0.55 * Math.min(r.v / 32, 1));
  const ff = (c * r.v * r.v * CENTRIFUGAL) / Math.max(1, maxLat);
  return clamp((tx - r.x) * 0.55 - r.latV * 0.08 + ff, -1, 1);
}

export function curveLimit(r, race, grip) {
  let maxC = 0;
  for (let d = 10; d <= 70; d += 12) maxC = Math.max(maxC, Math.abs(race.track.curvatureAt(r.s + d)));
  return maxC > 1e-4 ? Math.sqrt(grip / maxC) : 999;
}

// 车道是否被交通占用
export function laneBlocked(race, r, x, look) {
  for (const c of race.traffic.cars) {
    const ds = c.s - r.s;
    const closing = c.dir < 0 ? look * 1.7 : look;
    if (ds > -4 && ds < closing && Math.abs(c.x - x) < c.hw + 1.4) return true;
  }
  for (const an of race.traffic.animals) {
    const ds = an.s - r.s;
    if (!an.harmless && ds > -3 && ds < look && Math.abs(an.x - x) < 2.2) return true;
  }
  return false;
}

export function rivalControl(r, race, dt) {
  const player = race.player;
  const track = race.track;
  const ctl = { throttle: 1, brake: 0, steer: 0, nitro: false, topMul: 1 };
  const ds = r.s - player.s;

  // 速度：弯道限速 + 橡皮筋
  let topMul = r.topMul;
  if (!race.playerFinished) {
    if (ds > 320) topMul *= 0.9;
    else if (ds > 160) topMul *= 0.96;
    else if (ds < -600) topMul *= 1.22;
    else if (ds < -260) topMul *= 1.1;
  }
  // 清场任务：对手不许掉队也不许跑远
  let hunt = false;
  if (race.mission && race.mission.type === 'takedown') {
    // 两人贴身缠斗，其余在前后游走等位
    const order = race.rivals.filter((o) => o.riding).sort((a, b) => Math.abs(a.s - player.riderS) - Math.abs(b.s - player.riderS)).indexOf(r);
    hunt = order < 2;
    const off = hunt ? (order ? 1.5 : 0) : order % 2 ? 11 : -10;
    topMul = clamp(((player.riding ? player.v : 26) + clamp((off - ds) * 0.5, -15, 24)) / r.stats.maxSpeed, 0.3, 1.55);
  }
  ctl.topMul = topMul;
  const vCurve = curveLimit(r, race, 9 + r.skill * 5);
  if (r.v > vCurve + 2) ctl.brake = clamp((r.v - vCurve) / 8, 0.2, 1);
  else if (r.v > vCurve) ctl.throttle = 0.2;

  // 车道选择：弯内侧的赛车线 + 随机游走 + 躲避交通
  r.laneT -= dt;
  if (r.laneT <= 0) {
    r.laneT = rb(2, 5);
    r.targetX = rb(-6.5, 6.5);
  }
  let tx = r.targetX;
  const c = track.curvatureAt(r.s + 40);
  tx += clamp(c * 900, -3, 3) * r.skill;
  const look = 22 + r.skill * 34 + r.v * 0.4;
  if (laneBlocked(race, r, tx, look) || laneBlocked(race, r, r.x, look)) {
    let best = tx;
    let bestD = Infinity;
    for (const lx of LANES) {
      if (laneBlocked(race, r, lx, look)) continue;
      const d = Math.abs(lx - r.x);
      if (d < bestD) { bestD = d; best = lx; }
    }
    if (bestD === Infinity) ctl.brake = 0.6;
    tx = best;
    r.targetX = best;
  }

  // 战斗：好斗的人贴近玩家，记仇的人更狠
  const aggr = Math.max(hunt ? 0.75 : 0, r.aggr * race.def.aggr + Math.min(0.4, (r.grudge || 0) * 0.08));
  const nearPlayer = player.riding && Math.abs(ds) < 7;
  if (nearPlayer && (aggr > 0.45 || r.isBoss) && race.state === 'racing') {
    const side = r.x > player.x ? 1 : -1;
    tx = player.x + side * (1.3 + (1 - aggr) * 0.8);
    // 在玩家身边保持速度
    if (ds > 2.5) ctl.throttle = 0.3;
    else if (ds < -1.5) ctl.topMul *= 1.05;
  }
  tx = clamp(tx, -(EDGE - 1), EDGE - 1);
  ctl.steer = steerTo(r, race, tx);

  // 攻击
  if (race.state === 'racing' && r.attackCd <= 0 && !r.pending && r.stun <= 0) {
    const reach = reachOf(r);
    let target = null;
    if (r.windup > 0 && r.windTarget && r.windTarget.riding) target = r.windTarget;
    else {
      const t = findTarget(race, r, reach, 0);
      if (t) {
        const want = t.isPlayer ? aggr : t.kind === 'cop' ? aggr * 0.2 : aggr * 0.45;
        if (Math.random() < want * dt * 3.2) target = t;
      }
    }
    if (target) {
      const dsT = target.s - r.s;
      const dx = Math.abs(target.x - r.x);
      if (dsT > -3 && dsT < 4.5 && dx < reach + 0.8) aiWindup(race, r, target, dt);
      else r.windup = 0;
    } else r.windup = 0;
  }

  // 氮气：落后时偶尔喷
  r.nitroT = (r.nitroT || 0) - dt;
  if (r.nitroT <= 0) {
    r.nitroT = rb(6, 14);
    r.nitroOn = ds < -40 ? rb(1.2, 2.5) : 0;
  }
  if (r.nitroOn > 0 && ctl.brake === 0) {
    r.nitroOn -= dt;
    ctl.nitro = true;
  }
  if (race.state === 'finished' && r.finishTime != null) ctl.throttle = 0.5;
  return ctl;
}

// 头目：始终缠在玩家身边，轮流使用招式。每招都有红光前摇，给玩家反应时间
export function bossControl(r, race, dt) {
  const player = race.player;
  const ctl = rivalControl(r, race, dt);
  const ds = r.s - player.riderS;
  const pv = player.riding ? player.v : 24;
  const lv = r.rageLv || 0;
  // 粘人速度
  let want = pv + clamp((2.5 - ds) * 0.55, -14, 26);
  if (ds > 70) want = Math.min(want, 20);
  ctl.topMul = clamp(want / r.stats.maxSpeed, 0.25, 1.6);
  if (r.v > want + 3) ctl.brake = clamp((r.v - want) / 14, 0, 0.7);
  if (!player.riding) return ctl;

  r.moveT = (r.moveT ?? 5) - dt;
  if (r.tele) {
    r.tele.t -= dt;
    if (r.tele.t <= 0) {
      const m = r.tele.k;
      r.tele = null;
      race.bossMove(r, m);
    }
  } else if (r.moveT <= 0 && Math.abs(ds) < 14 && r.stun <= 0 && race.state === 'racing') {
    r.moveT = 5.2 - lv * 0.7 + Math.random() * 2;
    const list = race.mission.def.moves;
    const k = list[Math.floor(Math.random() * list.length)];
    r.tele = { k, t: k === 'heavy' ? 0.05 : 0.75 - lv * 0.06 };
    if (k !== 'heavy') race.onTele(r, k);
  }
  if (r.tele && r.tele.k === 'ram') ctl.steer = steerTo(r, race, clamp(player.x + (r.x > player.x ? 3.6 : -3.6), -(EDGE - 0.6), EDGE - 0.6));
  if (r.ramT > 0) { r.ramT -= dt; ctl.steer = Math.sign(player.x - r.x); }
  if (r.dashT > 0) { r.dashT -= dt; ctl.topMul = 1.7; ctl.brake = 0; ctl.nitro = true; }
  if (r.dropN > 0 && ds > 3) {
    r.dropCd = (r.dropCd || 0) - dt;
    ctl.steer = steerTo(r, race, clamp(player.x, -7, 7));
    if (r.dropCd <= 0) { r.dropCd = 0.38; r.dropN -= 1; race.mission.haz.add(r.dropK, r.s - 1.5, r.x, { owner: r }); }
  }
  return ctl;
}

export function copControl(r, race, dt) {
  const player = race.player;
  const ctl = { throttle: 1, brake: 0, steer: 0, nitro: false, topMul: 1 };
  const ps = player.riderS;
  const px = player.mode === 'ride' ? player.x : player.crash.rx;
  const ds = ps - r.s;
  let tx = px + (r.x > px ? 1.4 : -1.4);
  if (ds > 60) ctl.topMul = 1.18;
  const vCurve = curveLimit(r, race, 13);
  if (r.v > vCurve + 3) ctl.brake = 0.5;
  // 玩家倒地：减速停到旁边准备逮捕
  if (player.mode !== 'ride') {
    const want = clamp((ds - 3) * 1.2, 0, 60);
    if (r.v > want) ctl.brake = clamp((r.v - want) / 10, 0.2, 1);
    ctl.throttle = r.v < want ? 1 : 0;
    tx = px + 2;
  }
  if (laneBlocked(race, r, r.x, 30)) {
    for (const lx of LANES) if (!laneBlocked(race, r, lx, 30)) { tx = lx; break; }
  }
  ctl.steer = steerTo(r, race, clamp(tx, -(EDGE - 1), EDGE - 1));
  if (race.state === 'racing' && player.riding && r.attackCd <= 0 && !r.pending && r.stun <= 0) {
    const dsP = player.s - r.s;
    if (dsP > -3 && dsP < 4.5 && Math.abs(player.x - r.x) < reachOf(r) + 0.6) aiWindup(race, r, player, dt);
    else r.windup = 0;
  }
  return ctl;
}

// 完赛后的自动驾驶
export function cruiseControl(r, race) {
  return { throttle: 0.4, brake: r.v > 24 ? 0.3 : 0, steer: steerTo(r, race, clamp(r.x, -5, 5)), nitro: false, topMul: 0.6 };
}
