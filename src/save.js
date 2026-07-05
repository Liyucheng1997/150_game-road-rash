const KEY = 'roadrash3d-save-v2';

export const MAX_LEVEL = 5;

// 8 辆摩托，分 5 个类别。
// style   —— 决定 meshes.js 里的车身外形（naked/dirt/sport/cruiser/super）
// weight  —— 车重，0.7~1.5：越重越难被撞飞、撞人更狠、但操控略钝
// nitro   —— 氮气容量倍率，0.8~1.6
// offroad —— 草地容忍度，0~1：越高在草地上掉速越少（越野车强项）
export const BIKES = [
  {
    name: '街道 250', klass: '街车', desc: '入门街车，皮实耐操，样样稀松',
    price: 0, maxSpeed: 46, accel: 13, handling: 10.5,
    weight: 1.0, nitro: 1.0, offroad: 0.15, color: 0xffd84f, style: 'naked',
  },
  {
    name: '荒野 450', klass: '越野', desc: '越野拉力车，草地如履平地，操控灵巧',
    price: 3000, maxSpeed: 50, accel: 15, handling: 13.5,
    weight: 0.9, nitro: 1.1, offroad: 0.85, color: 0xff7a2f, style: 'dirt',
  },
  {
    name: '竞速 600', klass: '竞速', desc: '轻量化竞速车，提速凶猛，弯道贴地',
    price: 5200, maxSpeed: 56, accel: 18, handling: 12.5,
    weight: 0.85, nitro: 1.15, offroad: 0.2, color: 0x49a1ff, style: 'sport',
  },
  {
    name: '暴走 883', klass: '巡航', desc: '重型巡航，撞谁谁飞，就是转向发沉',
    price: 6800, maxSpeed: 52, accel: 14, handling: 9.5,
    weight: 1.45, nitro: 1.0, offroad: 0.35, color: 0x8a2f3a, style: 'cruiser',
  },
  {
    name: '魔鬼 1000', klass: '超摩', desc: '顶级超级摩托，公路之王，极速怪兽',
    price: 12000, maxSpeed: 66, accel: 22, handling: 14.5,
    weight: 0.95, nitro: 1.25, offroad: 0.25, color: 0xff3b30, style: 'super',
  },
  {
    name: '闪电 GP', klass: '竞速', desc: 'GP 厂队战车，极速与加速双绝，如履薄冰',
    price: 18000, maxSpeed: 70, accel: 24, handling: 13.0,
    weight: 0.8, nitro: 1.3, offroad: 0.15, color: 0x24d67a, style: 'sport',
  },
  {
    name: '幻影 EV', klass: '超摩', desc: '电动概念车，起步瞬爆，氮气池深不见底',
    price: 24000, maxSpeed: 68, accel: 26, handling: 15.0,
    weight: 1.0, nitro: 1.6, offroad: 0.3, color: 0x18e0e6, style: 'super',
  },
  {
    name: '泰坦 X', klass: '巡航', desc: '钢铁猛兽，全场最重，一撞两开花',
    price: 30000, maxSpeed: 64, accel: 19, handling: 11.0,
    weight: 1.5, nitro: 1.2, offroad: 0.4, color: 0x6a4bd6, style: 'cruiser',
  },
];

export const WEAPON_NAMES = ['拳头', '铁棍', '链条', '球棒'];

export const RIVAL_DEFS = [
  { name: 'NATASHA', color: 0xe84f8a },
  { name: 'SLATER', color: 0x49a1ff },
  { name: 'BIFF', color: 0xff8d3d },
  { name: 'VIPER', color: 0x66d27e },
  { name: 'IKIRA', color: 0xb879ff },
  { name: 'RUDE BOY', color: 0x3dd6c8 },
  { name: 'KAIA', color: 0xd9525e },
];

export function levelConfig(level) {
  return {
    length: 4200 + level * 1100,
    trafficEvery: Math.max(2.0, 5.6 - level * 0.7),
    curviness: 0.7 + level * 0.18,
    hilliness: 0.65 + level * 0.22,
    cops: level >= 2 ? 1 : 0,
    rivalBase: 40 + level * 4.5,
  };
}

export function prizeFor(level, rank) {
  const table = [0, 500 + 500 * level, 250 + 300 * level, 100 + 200 * level];
  return table[rank] || 0;
}

const DEFAULT_SAVE = {
  money: 0,
  bike: 0,
  owned: BIKES.map((_, i) => i === 0),
  unlocked: 1,
  best: {},        // { [level]: 最佳完赛秒数 }
};

function freshSave() {
  return { ...DEFAULT_SAVE, owned: [...DEFAULT_SAVE.owned], best: {} };
}

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return freshSave();
    const data = JSON.parse(raw);
    const owned = BIKES.map((_, i) => i === 0 || !!(data.owned && data.owned[i]));
    const best = {};
    if (data.best && typeof data.best === 'object') {
      for (const k of Object.keys(data.best)) {
        const v = Number(data.best[k]);
        if (Number.isFinite(v) && v > 0) best[k] = v;
      }
    }
    return {
      money: Number(data.money) || 0,
      bike: Math.min(BIKES.length - 1, Math.max(0, Number(data.bike) || 0)),
      owned,
      unlocked: Math.min(MAX_LEVEL, Math.max(1, Number(data.unlocked) || 1)),
      best,
    };
  } catch {
    return freshSave();
  }
}

export function persist(save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* 存档失败不影响游戏 */
  }
}
