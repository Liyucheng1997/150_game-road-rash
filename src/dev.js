import { BikeModel } from './models/bike.js';
import { Rider } from './models/rider.js';
import { riderOf, LOOKS } from './cast.js';
import { RIVALS } from './data.js';
import { createVehicle } from './models/vehicles.js';
// 开发调试工具（仅 dev 模式加载）：在控制台驱动整场比赛做平衡测试
/* eslint-disable no-underscore-dangle */

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function installDevTools(game) {
  const w = window;
  w.__errs = [];
  const ce = console.error;
  console.error = (...a) => { w.__errs.push(a.join(' ').slice(0, 900)); ce(...a); };
  window.addEventListener('error', (e) => w.__errs.push(String(e.error && e.error.stack).slice(0, 600)));
  w.__start = async (lv, th, bike = null, auto = true) => {
    if (bike != null) {
      game.save.owned[bike] = true;
      game.save.bike = bike;
    }
    game.prepareRace(lv, th);
    await wait(600);
    game.beginRace();
    game.race.autopilot = auto;
    w.__sum = null;
    return 'started';
  };
  // 快速取景：开赛 → 跳到赛道某处 → 跑若干帧
  w.__shot = async (lv, th, bike = 2, s = 900, frames = 90, variant = null) => {
    game.save.owned[bike] = true;
    game.save.bike = bike;
    game.prepareRace(lv, th, variant);
    await wait(500);
    game.beginRace();
    const race = game.race;
    race.autopilot = true;
    race.countdown = 0.95;
    game.step(3);
    race.player.s = s;
    race.player.v = 40;
    race.player.y = race.track.elevationAt(s);
    race.rivals.forEach((r, i) => { r.s = s + 6 + i * 7; r.v = 40; r.x = [-2, 5, 0, -5, 3, 6, -6][i]; r.y = race.track.elevationAt(r.s); });
    game.step(frames);
    document.querySelector('[data-hud]').hidden = !w.__hud;
    return { s: Math.round(race.player.s), info: { ...game.renderer.renderer.info.render } };
  };
  // 模型特写：az/el 角度，dist 距离，y 注视高度
  w.__look = (o = {}) => {
    if (o.bike != null) game.shotBike(o.bike, o.spin ?? 0);
    game.cam.debug = { az: 0, el: 0.1, dist: 3, y: 0.7, fov: 30, ...o };
    document.querySelector('[data-menus]').hidden = true;
    game.step(o.n ?? 3);
    return 'ok';
  };
  // 群像：把一组角色站成一排检查造型
  w.__cast = (names, o = {}) => {
    if (game.screen !== 'garage') game.go('garage');
    const grp = w.__grp || (w.__grp = game.scene.children.length && null);
    if (grp) game.scene.remove(grp);
    const g = w.__grp = new (game.scene.constructor)();
    const p = game.showroom.model.group.position;
    game.showroom.model.group.visible = false;
    names.forEach((n, i) => {
      const x = (i - (names.length - 1) / 2) * (o.gap ?? 0.8);
      if (o.ride) {
        const d = RIVALS.find((r) => r.name === n) || { style: 'super', color: 0x111111 };
        const b = new BikeModel({ style: d.style, color: d.color, rider: riderOf(n), livery: { name: n } });
        b.group.position.set(x, 0, 0); b.group.rotation.y = o.rot ?? 0.5; b.animate(0.016, 0, 1); b.updateRider(0.3, 0);
        g.add(b.group);
      } else {
        const r = new Rider(riderOf(n, { hi: true }));
        r.root.position.set(x, 0.955, 0); r.root.rotation.y = Math.PI + (o.rot ?? 0);
        r.updateFree(0.016, (o.poses || ['idle'])[i % (o.poses || ['idle']).length]);
        g.add(r.root);
      }
    });
    g.position.copy(p);
    game.scene.add(g);
    game.cam.debug = { az: 0, el: 0.05, dist: 5, y: 0.95, fov: 32, ...o };
    document.querySelector('[data-menus]').hidden = true;
    game.showroom.spinSpeed = 0;
    game.step(3);
    game.showroom.model.group.visible = false;
    game.step(1);
    return Object.keys(LOOKS).join();
  };
  w.__cars = (types, o = {}) => {
    if (game.screen !== 'garage') game.go('garage');
    const g = new (game.scene.constructor)();
    types.forEach((t, i) => { const c = createVehicle(t); c.position.set((i - (types.length - 1) / 2) * (o.gap ?? 3), 0, 0); c.rotation.y = o.rot ?? 0.6; g.add(c); });
    g.position.copy(game.showroom.model.group.position);
    if (w.__grp) game.scene.remove(w.__grp);
    w.__grp = g;
    game.scene.add(g);
    game.cam.debug = { az: 0, el: 0.12, dist: 12, y: 0.8, fov: 34, ...o };
    document.querySelector('[data-menus]').hidden = true;
    game.step(3); game.showroom.model.group.visible = false; game.step(1);
  };
  // 直接进入某个剧情任务并自动驾驶
  w.__mission = async (i, bike = 2, frames = 200, s = null) => {
    game.save.owned[bike] = true;
    game.save.bike = bike;
    const { MISSIONS } = await import('./story.js');
    const { missionDef } = await import('./data.js');
    game.prepare(missionDef(MISSIONS[i]));
    await wait(500);
    game.beginRace();
    game.race.autopilot = true;
    game.race.countdown = 0.95;
    if (s != null) { game.step(3); game.race.player.s = s; game.race.player.v = 40; game.race.player.y = game.race.track.elevationAt(s); }
    game.step(frames);
    return game.race.mission.hud();
  };
  w.__playAll = async (ids, bikes = [2, 2, 4, 5, 5]) => {
    const { MISSIONS } = await import('./story.js');
    const { missionDef } = await import('./data.js');
    w.__R = [];
    for (const i of ids) { const m = MISSIONS[i]; const r = await w.__play(missionDef(m), bikes[m.ch]); w.__R.push(`${m.id} ${m.type} ${r.status} ★${r.stars} t${r.t} hp${r.hp} ko${r.kos} cr${r.crashes} s${r.s}/${r.len} ${r.fail || ''} ${r.err || ''}`); }
    w.__R.push('done');
  };
  w.__endless = async (n = 8, bike = 4) => {
    const { newRun, stageDef } = await import('./endless.js');
    const { bikeStats } = await import('./data.js');
    w.__R = [];
    const run = newRun({});
    game.run = run;
    for (let i = 0; i < n; i += 1) {
      const d = stageDef(run, bikeStats(bike, {}));
      const r = await w.__play(d, bike, 14000);
      w.__R.push(`${run.stage} ${d.mission.type} ${d.theme.name}/${d.theme.vname || '-'} ${r.status} t${r.t} hp${r.hp} ko${r.kos} ${r.fail || ''} ${r.err || ''}`);
      run.stage += 1;
    }
    w.__R.push('done');
  };
  // 批量试玩：自动驾驶跑完整个任务，返回结果
  w.__play = async (def, bike = 4, max = 16000) => {
    game.save.owned[bike] = true;
    game.save.bike = bike;
    game.prepare(def);
    await wait(250);
    game.beginRace();
    const race = game.race;
    race.autopilot = true;
    game.noRender = true;
    let n = 0;
    const o = { kills: 0 };
    try {
      while (!race.done && n < max) {
        game.frame(1 / 60, { throttle: 1, rageDown: race.rage >= 100 });
        n += 1;
        if (n % 900 === 0) await new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
      }
    } catch (e) { o.err = e.stack.slice(0, 500); }
    game.noRender = false;
    const s = race.summary();
    Object.assign(o, { n, t: race.time.toFixed(0), status: s.status, stars: s.stars, fail: s.failText, rank: s.rank, hp: s.hpRatio.toFixed(2), kos: s.stats.kos, combo: s.stats.comboBest, crashes: race.mission ? race.mission.crashes : null, s: Math.round(race.player.riderS), len: race.track.length });
    race.overT = -999;
    return o;
  };
  w.__cont = (frames = 2400) => {
    const race = game.race;
    const t0 = performance.now();
    let n = 0;
    const errs = [];
    while (game.screen === 'race' && n < frames && performance.now() - t0 < 30000) {
      try {
        game.frame(1 / 60, {});
      } catch (e) {
        errs.push(e.stack);
        break;
      }
      n += 1;
      if (race.done && !w.__sum) w.__sum = race.summary();
    }
    const p = race.player;
    return {
      errs, n, ms: ((performance.now() - t0) / Math.max(1, n)).toFixed(2), screen: game.screen, state: race.state,
      t: race.time.toFixed(0), s: Math.round(p.riderS), len: race.track.length, rank: race.rank, hp: Math.round(p.hp),
      kos: race.stats.kos, air: race.stats.maxAir.toFixed(2), mode: p.mode, cops: race.cops.length, heat: race.heat.toFixed(1),
      rivals: race.rivals.map((r) => `${r.name}:${Math.round(r.riderS)}${r.finishTime ? '✓' : ''}`).join(' '),
    };
  };
  w.__result = () => {
    const s = w.__sum;
    if (!s) return null;
    return { status: s.status, rank: s.rank, time: s.time && s.time.toFixed(1), prize: s.prize, ko: s.ko, stunt: s.stunt, repair: s.repair, stats: s.stats, standings: s.standings.map((x) => `${x.name}:${x.ft ? x.ft.toFixed(0) : '-'}`).join(' ') };
  };
  w.__jump = (i = 0) => {
    const race = game.race;
    const p = race.player;
    const j = race.track.jumps[i];
    p.s = j.s - 90;
    p.v = p.stats.maxSpeed;
    p.x = 2;
    p.y = race.track.elevationAt(p.s);
    p.vy = 0;
    for (const c of race.traffic.cars) c.s = -99999;
    let maxAir = 0;
    for (let k = 0; k < 200; k += 1) {
      game.frame(1 / 60, { throttle: 1 });
      if (p.air) maxAir = Math.max(maxAir, p.airT);
    }
    return { maxAir: maxAir.toFixed(2), feed: [...document.querySelectorAll('.feed-item')].map((e) => e.textContent) };
  };
}
