const KEY = 'roadrash3d-save-v1';

export const MAX_LEVEL = 5;

export const BIKES = [
  { name: '街道 250', desc: '入门街车，皮实耐操', price: 0, maxSpeed: 46, accel: 13, handling: 10.5 },
  { name: '竞速 600', desc: '轻量化竞速车，提速凶猛', price: 4000, maxSpeed: 56, accel: 17, handling: 12.5 },
  { name: '魔鬼 1000', desc: '顶级超级摩托，公路之王', price: 12000, maxSpeed: 66, accel: 22, handling: 14.5 },
];

export const WEAPON_NAMES = ['拳头', '铁棍', '链条'];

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

const DEFAULT_SAVE = { money: 0, bike: 0, owned: [true, false, false], unlocked: 1 };

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULT_SAVE, owned: [...DEFAULT_SAVE.owned] };
    const data = JSON.parse(raw);
    return {
      money: Number(data.money) || 0,
      bike: Math.min(2, Math.max(0, Number(data.bike) || 0)),
      owned: [true, !!(data.owned && data.owned[1]), !!(data.owned && data.owned[2])],
      unlocked: Math.min(MAX_LEVEL, Math.max(1, Number(data.unlocked) || 1)),
    };
  } catch {
    return { ...DEFAULT_SAVE, owned: [...DEFAULT_SAVE.owned] };
  }
}

export function persist(save) {
  try {
    localStorage.setItem(KEY, JSON.stringify(save));
  } catch {
    /* 存档失败不影响游戏 */
  }
}
