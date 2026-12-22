import { RIVALS, trackDef } from './data.js';
import { BASE_MODS, CARDS } from './skills.js';
import { choice, shuffle } from './core/util.js';

// 无尽模式「亡命天涯」：随机场景 × 天气 × 任务，每闯过一关从三张改造卡里选一张，车况带入下一关。

const VAR = [[null, 'dawn', 'dusk', 'storm', 'night'], [null, 'dawn', 'dusk', 'storm', 'night'], [null, 'dusk', 'night', 'sandstorm'], [null], [null, 'blizzard', 'aurora', 'dusk']];
const TYPES = ['race', 'takedown', 'delivery', 'escape', 'heist', 'disaster', 'bomb', 'smash'];
const NAMES = { race: '亡命竞速', takedown: '拳头说话', delivery: '夜路快件', escape: '冲卡', heist: '顺手牵羊', disaster: '老天追你', bomb: '别踩刹车', smash: '拆车', boss: '拦路人' };

export function newRun(baseMods) {
  return { stage: 1, mods: { ...BASE_MODS, ...baseMods }, hpRatio: 1, weapon: null, taken: [], cash: 0, kos: 0, lastType: null, lastTheme: -1 };
}

export function stageDef(run, bikeStats) {
  const n = run.stage;
  const level = Math.min(5, 1 + Math.floor((n - 1) / 2));
  let theme;
  do theme = Math.floor(Math.random() * 5); while (theme === run.lastTheme);
  let type = 'race';
  if (n % 5 === 0) type = 'boss';
  else if (n > 1) do type = choice(TYPES); while (type === run.lastType);
  run.lastTheme = theme;
  run.lastType = type;
  const variant = type === 'disaster' ? (theme === 4 ? 'blizzard' : theme === 2 ? 'sandstorm' : 'storm') : choice(VAR[theme]);
  if (type === 'disaster' && theme !== 4 && theme !== 2) theme = Math.random() < 0.5 ? 2 : 4;
  const top = bikeStats.maxSpeed * run.mods.speed;
  const len = 2600 + Math.min(n, 12) * 170;
  const foes = shuffle(RIVALS).map((r) => r.name);
  const m = {
    id: `e-${n}`, name: NAMES[type], type, theme, variant: type === 'disaster' ? (theme === 4 ? 'blizzard' : 'sandstorm') : variant, level, len, money: 500 + n * 260,
    rank: n < 4 ? 3 : n < 9 ? 2 : 1, rivals: foes.slice(0, Math.min(7, 4 + Math.floor(n / 2))), mid: [], pre: [], post: [], goal: '',
  };
  const mins = len / (top * 0.8);
  if (type === 'takedown') Object.assign(m, { count: 3 + Math.floor(n / 2), time: 75 + n * 6, rivals: foes.slice(0, 4), len: 7000 });
  if (type === 'delivery') { const g = Math.round(len / 620); Object.assign(m, { time: (len / g / (top * 0.72)) + 9, bonus: Math.max(8, (len / g / (top * (0.74 + n * 0.008)))), rivals: [] }); }
  if (type === 'escape') Object.assign(m, { cops: Math.min(3, 1 + Math.floor(n / 4)), blocks: 3 + Math.floor(n / 2), heli: n > 6, rivals: [] });
  if (type === 'heist') Object.assign(m, { crates: 2 + Math.floor(n / 4), rivals: foes.slice(0, 2), len: 6500 });
  if (type === 'smash') Object.assign(m, { armor: 70 + n * 5, rivals: foes.slice(0, 1), len: 7500 });
  if (type === 'bomb') Object.assign(m, { minSpeed: top * (0.56 + Math.min(n, 12) * 0.008), fuse: 9, rivals: [] });
  if (type === 'disaster') Object.assign(m, { kind: theme === 4 ? 'snow' : 'sand', rivals: [] });
  if (type === 'boss') { const b = choice(['BIFF', 'NATASHA', 'VIPER', 'COP', 'NULL']); Object.assign(m, { boss: b, bossHp: 2 + Math.floor(n / 5), rivals: foes.filter((f) => f !== b).slice(0, 1), len: 12000, moves: { BIFF: ['ram', 'heavy'], NATASHA: ['dash', 'oil', 'heavy'], VIPER: ['spikes', 'shock', 'ram'], COP: ['ram', 'spikes', 'call'], NULL: ['dash', 'ram', 'heavy', 'oil'] }[b] }); }
  m.goal = {
    race: `冲进前 ${m.rank} 名`, takedown: `限时击倒 ${m.count} 人`, delivery: '穿过所有检查点', escape: '冲出警方封锁', heist: `抢下 ${m.crates} 只货箱`, disaster: '别被追上', bomb: `时速不低于 ${Math.round((m.minSpeed || 0) * 3.6)}`, smash: '砸烂前面那辆车', boss: '放倒拦路的头目',
  }[type];
  void mins;
  const d = trackDef(level, theme, m.variant);
  return {
    ...d, mission: m, length: m.len, seed: Math.floor(Math.random() * 1e6), cops: 0, rivalSpeed: top * (0.86 + Math.min(n, 14) * 0.011), prize: [0, m.money, m.money * 0.8, m.money * 0.6],
    traffic: d.traffic * (type === 'race' || type === 'bomb' ? 0.9 : 0.6), rivalNames: m.rivals, mods: run.mods, hpRatio: run.hpRatio, weapon: run.weapon ?? undefined, endless: true,
  };
}

export function applyCard(run, id) {
  const c = CARDS.find((x) => x.id === id);
  if (!c) return;
  c.fx(run.mods);
  if (c.heal) run.hpRatio = Math.min(1, run.hpRatio + c.heal);
  run.taken.push(id);
}
