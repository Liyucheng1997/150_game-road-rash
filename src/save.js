import { BIKES, MAX_LEVEL, THEMES, ACHIEVEMENTS } from './data.js';

const KEY = 'roadrash3d-save-v3';
const OLD_KEY = 'roadrash3d-save-v2';

export const DEFAULT_SETTINGS = {
  music: 0.55,
  sfx: 0.85,
  quality: null,   // high | medium | low，首次运行按显卡自动选择
  camera: 0,       // 0 追尾 / 1 远景 / 2 车手视角
  names: true,
  shake: true,
  kocam: true,     // 击倒特写
};

function freshSave() {
  return {
    version: 3,
    money: 0,
    bike: 0,
    owned: BIKES.map((_, i) => i === 0),
    upgrades: {},            // { [bikeIndex]: { engine, tires, armor, nitro } }
    maxLevel: 1,             // 已解锁的最高等级
    results: {},             // { 'L-T': { rank, time } }  每条赛道最好成绩
    rider: { jacket: 0, helmet: 0 },
    settings: { ...DEFAULT_SETTINGS },
    stats: { races: 0, wins: 0, podiums: 0, kos: 0, copKos: 0, busts: 0, wrecks: 0, steals: 0, maxCombo: 0, maxAir: 0, nearMiss: 0, earned: 0, distance: 0 },
    ach: {},
    grudges: {},             // { rivalName: 仇恨值 } —— 被你揍过的人会记仇
    lastLevel: 1,
    lastTheme: 0,
    story: { at: 0, stars: {}, seen: false, finale: null }, // 进度 / 每关星数 / 是否看过序章 / 结局选择
    skills: {}, sp: 0,       // 技能等级 / 技能点
    arms: [0], arm: 0,       // 已解锁武器 / 出战武器
    endless: { best: 0, cash: 0 },
  };
}

function num(v, d = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : d;
}

export function loadSave() {
  const save = freshSave();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const data = JSON.parse(raw);
      save.money = Math.max(0, num(data.money));
      save.bike = Math.min(BIKES.length - 1, Math.max(0, num(data.bike)));
      save.owned = BIKES.map((_, i) => i === 0 || !!(data.owned && data.owned[i]));
      if (!save.owned[save.bike]) save.bike = 0;
      if (data.upgrades && typeof data.upgrades === 'object') {
        for (const k of Object.keys(data.upgrades)) {
          const u = data.upgrades[k] || {};
          save.upgrades[k] = {
            engine: clampLvl(u.engine), tires: clampLvl(u.tires), armor: clampLvl(u.armor), nitro: clampLvl(u.nitro),
          };
        }
      }
      save.maxLevel = Math.min(MAX_LEVEL, Math.max(1, num(data.maxLevel, 1)));
      if (data.results && typeof data.results === 'object') {
        for (const k of Object.keys(data.results)) {
          const r = data.results[k];
          if (r && Number.isFinite(Number(r.rank))) save.results[k] = { rank: Number(r.rank), time: r.time == null ? null : Number(r.time) };
        }
      }
      if (data.rider) save.rider = { jacket: num(data.rider.jacket), helmet: num(data.rider.helmet) };
      if (data.settings) save.settings = { ...DEFAULT_SETTINGS, ...data.settings };
      if (data.stats) for (const k of Object.keys(save.stats)) save.stats[k] = num(data.stats[k]);
      if (data.ach) for (const a of ACHIEVEMENTS) if (data.ach[a.id]) save.ach[a.id] = true;
      if (data.grudges) for (const k of Object.keys(data.grudges)) save.grudges[k] = num(data.grudges[k]);
      if (data.story && typeof data.story === 'object') save.story = { at: num(data.story.at), stars: { ...(data.story.stars || {}) }, seen: !!data.story.seen, finale: data.story.finale || null };
      if (data.skills && typeof data.skills === 'object') for (const k of Object.keys(data.skills)) save.skills[k] = clampLvl(data.skills[k]);
      save.sp = Math.max(0, num(data.sp));
      if (Array.isArray(data.arms)) save.arms = [...new Set([0, ...data.arms.map(Number).filter((n) => n > 0 && n < 9)])];
      save.arm = save.arms.includes(num(data.arm)) ? num(data.arm) : 0;
      if (data.endless) save.endless = { best: num(data.endless.best), cash: num(data.endless.cash) };
      save.lastLevel = Math.min(save.maxLevel, Math.max(1, num(data.lastLevel, 1)));
      save.lastTheme = Math.min(THEMES.length - 1, Math.max(0, num(data.lastTheme)));
      return save;
    }
    // 从 2.x 存档迁移资金、车库和解锁进度
    const old = localStorage.getItem(OLD_KEY);
    if (old) {
      const data = JSON.parse(old);
      save.money = Math.max(0, num(data.money));
      save.owned = BIKES.map((_, i) => i === 0 || !!(data.owned && data.owned[i]));
      save.bike = save.owned[num(data.bike)] ? num(data.bike) : 0;
      save.maxLevel = Math.min(MAX_LEVEL, Math.max(1, num(data.unlocked, 1)));
    }
  } catch {
    /* 存档损坏：回落默认 */
  }
  return save;
}

function clampLvl(v) {
  return Math.min(3, Math.max(0, Math.floor(num(v))));
}

export function persist(save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* 存档失败不影响游戏 */
  }
}

export function resetSave() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
  return freshSave();
}

export function upgradesOf(save, bikeIndex) {
  if (!save.upgrades[bikeIndex]) save.upgrades[bikeIndex] = { engine: 0, tires: 0, armor: 0, nitro: 0 };
  return save.upgrades[bikeIndex];
}

export function resultKey(level, theme) {
  return `${level}-${theme}`;
}

// 某等级是否 5 条赛道都进了前三
export function levelCleared(save, level) {
  for (let t = 0; t < THEMES.length; t += 1) {
    const r = save.results[resultKey(level, t)];
    if (!r || r.rank > 3) return false;
  }
  return true;
}
