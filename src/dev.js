// 开发调试工具（仅 dev 模式加载）：在控制台驱动整场比赛做平衡测试
/* eslint-disable no-underscore-dangle */

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export function installDevTools(game) {
  const w = window;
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
