// 游戏数据：摩托、对手、武器、场景主题、关卡、改装、成就

// ---------------------------------------------------------------- 摩托
// style   车身外形（models/bike.js）：naked / dirt / sport / super / cruiser / ev
// voice   引擎音色（audio/engine.js）：single / twin / four / ev
// weight  车重：越重越难被撞飞、撞人越狠，但转向发沉
// nitro   氮气容量/回充倍率；offroad 草地/沙地容忍度 0~1；armor 车况上限倍率
export const BIKES = [
  {
    id: 'street250', name: '街道 250', klass: '街车', desc: '入门街车，皮实耐操，样样稀松。',
    price: 0, maxSpeed: 46, accel: 13, handling: 10.5, weight: 1.0, nitro: 1.0, offroad: 0.2, armor: 1.0,
    color: 0xffc629, accent: 0x1b1d22, style: 'naked', voice: 'single',
  },
  {
    id: 'wild450', name: '荒野 450', klass: '越野', desc: '拉力越野车：草地沙地如履平地，操控灵巧，飞坡稳。',
    price: 3200, maxSpeed: 50, accel: 15.5, handling: 13.5, weight: 0.9, nitro: 1.1, offroad: 0.9, armor: 1.0,
    color: 0xff6a1f, accent: 0xf2f2f0, style: 'dirt', voice: 'single',
  },
  {
    id: 'race600', name: '竞速 600', klass: '竞速', desc: '轻量化仿赛，提速凶猛，弯道贴地。',
    price: 5600, maxSpeed: 56, accel: 18, handling: 12.8, weight: 0.85, nitro: 1.15, offroad: 0.2, armor: 0.9,
    color: 0x2f8cff, accent: 0xffffff, style: 'sport', voice: 'four',
  },
  {
    id: 'rage883', name: '暴走 883', klass: '巡航', desc: '重型巡航 V 缸，撞谁谁飞，就是转向发沉。',
    price: 7200, maxSpeed: 53, accel: 14.5, handling: 9.8, weight: 1.45, nitro: 1.0, offroad: 0.4, armor: 1.35,
    color: 0x8f1d2c, accent: 0xd8b25a, style: 'cruiser', voice: 'twin',
  },
  {
    id: 'devil1000', name: '魔鬼 1000', klass: '超摩', desc: '公路之王，极速怪兽，带碳纤维定风翼。',
    price: 12500, maxSpeed: 64, accel: 21, handling: 14, weight: 0.95, nitro: 1.25, offroad: 0.25, armor: 1.05,
    color: 0xe8202a, accent: 0x15171b, style: 'super', voice: 'four',
  },
  {
    id: 'bolt_gp', name: '闪电 GP', klass: '竞速', desc: 'GP 厂队战车，极速与加速双绝，如履薄冰。',
    price: 18500, maxSpeed: 69, accel: 24, handling: 13.2, weight: 0.8, nitro: 1.3, offroad: 0.15, armor: 0.9,
    color: 0x1fcf6e, accent: 0x0e1a12, style: 'sport', voice: 'four',
  },
  {
    id: 'phantom_ev', name: '幻影 EV', klass: '电摩', desc: '电动概念车，扭矩瞬爆，氮气池深不见底，几乎无声。',
    price: 24000, maxSpeed: 68, accel: 27, handling: 15, weight: 1.0, nitro: 1.6, offroad: 0.3, armor: 1.0,
    color: 0x16d9e3, accent: 0x0b0f1a, style: 'ev', voice: 'ev',
  },
  {
    id: 'titan_x', name: '泰坦 X', klass: '巡航', desc: '钢铁猛兽，全场最重，一撞两开花，车况超厚。',
    price: 30000, maxSpeed: 66, accel: 20, handling: 11.5, weight: 1.55, nitro: 1.2, offroad: 0.45, armor: 1.6,
    color: 0x5b3fd0, accent: 0xc0c6d0, style: 'cruiser', voice: 'twin',
  },
];

// ---------------------------------------------------------------- 改装（每项 3 级）
export const UPGRADES = [
  { id: 'engine', name: '引擎', desc: '极速 +3% · 加速 +5%', icon: '⚙' },
  { id: 'tires', name: '轮胎', desc: '操控 +6% · 越野 +0.08', icon: '◎' },
  { id: 'armor', name: '装甲', desc: '车况上限 +15% · 车重 +0.05', icon: '⛨' },
  { id: 'nitro', name: '氮气', desc: '氮气效率 +12% · 喷射更猛', icon: '⚡' },
];

export function upgradeCost(bikeIndex, level) {
  const base = Math.max(2600, BIKES[bikeIndex].price);
  return Math.round((base * [0.16, 0.28, 0.45][level]) / 50) * 50;
}

// 叠加改装后的最终性能
export function bikeStats(bikeIndex, up = {}) {
  const b = BIKES[bikeIndex];
  const e = up.engine || 0;
  const t = up.tires || 0;
  const a = up.armor || 0;
  const n = up.nitro || 0;
  return {
    ...b,
    maxSpeed: b.maxSpeed * (1 + e * 0.03),
    accel: b.accel * (1 + e * 0.05),
    handling: b.handling * (1 + t * 0.06),
    offroad: Math.min(1, b.offroad + t * 0.08),
    armor: b.armor * (1 + a * 0.15),
    weight: b.weight + a * 0.05,
    nitro: b.nitro * (1 + n * 0.12),
    nitroPower: 1 + n * 0.04,
  };
}

// ---------------------------------------------------------------- 武器
export const WEAPONS = [
  { id: 'fist', name: '拳头', reach: 2.5, dmg: 14, cd: 0.4, knock: 1.1, icon: '✊' },
  { id: 'pipe', name: '铁管', reach: 3.0, dmg: 24, cd: 0.5, knock: 1.5, icon: '┃' },
  { id: 'chain', name: '铁链', reach: 3.6, dmg: 26, cd: 0.58, knock: 1.3, icon: '⛓' },
  { id: 'bat', name: '球棒', reach: 3.2, dmg: 34, cd: 0.62, knock: 2.0, icon: '🏏' },
  { id: 'prod', name: '电击棒', reach: 2.9, dmg: 16, cd: 0.52, knock: 1.0, stun: 1.4, icon: '⚡' },
  { id: 'baton', name: '警棍', reach: 3.0, dmg: 22, cd: 0.5, knock: 1.5, icon: '┃' },
];
export const KICK = { reach: 2.7, dmg: 9, cd: 0.6, knock: 3.4 };

// ---------------------------------------------------------------- 对手
// aggr 好斗程度，skill 驾驶水平（过弯/躲车），grit 抗揍，weapon 偏好武器
export const RIVALS = [
  { name: 'NATASHA', color: 0xe84f8a, style: 'sport', aggr: 0.7, skill: 0.85, grit: 0.9, weapon: 2,
    taunts: ['别挡道，菜鸟。', '上一个挡我路的，现在还在医院。', '终点见——如果你到得了的话。'] },
  { name: 'SLATER', color: 0x49a1ff, style: 'naked', aggr: 0.5, skill: 0.7, grit: 1.0, weapon: 1,
    taunts: ['公平竞争？在这条路上？', '我只想安安静静赢个奖金。', '你那破车能跑完全程吗？'] },
  { name: 'BIFF', color: 0xff8d3d, style: 'cruiser', aggr: 0.95, skill: 0.45, grit: 1.4, weapon: 3,
    taunts: ['BIFF 要砸人了！', '我的球棒想你了。', '跑？你跑得掉吗？'] },
  { name: 'VIPER', color: 0x66d27e, style: 'super', aggr: 0.8, skill: 0.92, grit: 0.9, weapon: 4,
    taunts: ['被电一下会很舒服哦。', '我连刹车都懒得踩。', '毒蛇从不回头。'] },
  { name: 'IKIRA', color: 0xb879ff, style: 'sport', aggr: 0.35, skill: 0.97, grit: 0.8, weapon: 0,
    taunts: ['弯道见真章。', '我不打架，我只超车。', '……（戴上头盔，一言不发）'] },
  { name: 'RUDE BOY', color: 0x3dd6c8, style: 'naked', aggr: 1.0, skill: 0.55, grit: 1.1, weapon: 1,
    taunts: ['哟，新来的？交保护费了吗？', '我数到三你就趴下。', '警察？我跟他们很熟。'] },
  { name: 'KAIA', color: 0xd9525e, style: 'dirt', aggr: 0.55, skill: 0.78, grit: 1.0, weapon: 2,
    taunts: ['路边的草地是我的主场。', '抄近道是一门艺术。', '想跟上？先学会飞。'] },
  { name: 'AXEL', color: 0xf2c14e, style: 'cruiser', aggr: 0.75, skill: 0.6, grit: 1.3, weapon: 3,
    taunts: ['老子十年前就在这条路上撒野了。', '车重就是正义。', '你那小身板，一撞就飞。'] },
  { name: 'DEX', color: 0x8fd14f, style: 'dirt', aggr: 0.6, skill: 0.72, grit: 1.0, weapon: 0,
    taunts: ['今天风不错，适合飞坡。', '我赌五十块你摔三次。', '跟紧点，别吃我的尾气。'] },
  { name: 'ROXY', color: 0xff6fcf, style: 'sport', aggr: 0.65, skill: 0.88, grit: 0.85, weapon: 4,
    taunts: ['哎呀，你的车况条好短哦～', '粉色是速度的颜色。', '被女孩子超车很丢脸吧？'] },
  { name: 'TANK', color: 0x7a8290, style: 'cruiser', aggr: 0.9, skill: 0.5, grit: 1.6, weapon: 1,
    taunts: ['……（掰了掰指关节）', 'TANK 不需要刹车。', '撞我？你认真的？'] },
  { name: 'LUCKY', color: 0x4fd1ff, style: 'super', aggr: 0.5, skill: 0.9, grit: 0.9, weapon: 2,
    taunts: ['今天是我的幸运日。', '运气也是实力的一部分。', '警察从来抓不到我。'] },
];

// ---------------------------------------------------------------- 场景主题
export const THEMES = [
  {
    id: 'country', name: '麦田公路', en: 'SUNNY VALLEY', desc: '阳光乡道，起伏丘陵，小心横穿马路的奶牛。',
    icon: '🌾', terrain: 'rolling', night: false, weather: 'clear',
    sky: { top: 0x2f78d4, horizon: 0xc6e3f5, bottom: 0x9dbb8a, sunColor: 0xfff0d0, sunSize: 0.9 },
    sun: { color: 0xfff1d6, intensity: 2.6, elev: 42, azim: -35 },
    hemi: { sky: 0xcfe6ff, ground: 0x587a38, intensity: 1.0 },
    fog: { color: 0xc4def0, near: 110, far: 520 },
    exposure: 1.0,
    ground: { base: [0x6aa84f, 0x5f9c47, 0x7fb65a, 0x8fb258], rock: 0x8a8a80, dirt: 0x9b8458, far: 0x6f9a55 },
    road: { base: '#44484f', line: '#f2efe4', center: '#f4c430', edgeDirt: null },
    background: 'hills', bgColors: [0x7fa3c4, 0x93b4cf, 0x6f93b0],
    curviness: 1.0, hilliness: 1.0, jumps: 3, traffic: 1.0, animals: 'cow',
    props: 'country', music: 0,
  },
  {
    id: 'coast', name: '黄昏海岸', en: 'PACIFIC COAST', desc: '夕阳下的滨海公路，一侧是断崖大海，护栏外就是深渊。',
    icon: '🌅', terrain: 'coast', night: false, weather: 'clear',
    sky: { top: 0x274f96, horizon: 0xffb877, bottom: 0x6d8fb0, sunColor: 0xffc27a, sunSize: 1.6 },
    sun: { color: 0xffc58a, intensity: 2.3, elev: 11, azim: -70 },
    hemi: { sky: 0xffd6b0, ground: 0x4b5d6e, intensity: 0.95 },
    fog: { color: 0xf0b98f, near: 120, far: 560 },
    exposure: 1.05,
    ground: { base: [0x8aa65a, 0x7c9a50, 0x9aae62, 0x6f8e4c], rock: 0x9b7f68, dirt: 0xe0c996, far: 0x6d8455, sand: 0xe7d09c },
    water: { color: 0x1d5f8f, deep: 0x0d3150, level: -7 },
    road: { base: '#4a4a4f', line: '#f5f1e6', center: '#f4c430', edgeDirt: 'rgba(226,205,160,0.35)' },
    background: 'islands', bgColors: [0x8c7a98, 0xa58ea0, 0x756a8c],
    curviness: 1.15, hilliness: 0.7, jumps: 2, traffic: 1.1, animals: null,
    props: 'coast', music: 1,
  },
  {
    id: 'desert', name: '死亡峡谷', en: 'DEATH VALLEY', desc: '烈日沙漠，笔直长路与连续飞坡，偶尔有风滚草滚过。',
    icon: '🌵', terrain: 'dunes', night: false, weather: 'clear',
    sky: { top: 0x3a86d6, horizon: 0xf4e3c6, bottom: 0xd9b27a, sunColor: 0xfff6e0, sunSize: 0.8 },
    sun: { color: 0xfff3dc, intensity: 3.0, elev: 58, azim: 20 },
    hemi: { sky: 0xe8f2ff, ground: 0xb58a55, intensity: 1.05 },
    fog: { color: 0xf1ddc0, near: 140, far: 600 },
    exposure: 0.95,
    ground: { base: [0xd9b27a, 0xcfa46b, 0xe2bf88, 0xc99a60], rock: 0xb4643f, dirt: 0xc79a62, far: 0xcfa06a },
    road: { base: '#55524f', line: '#efe8d8', center: '#e8b830', edgeDirt: 'rgba(214,176,118,0.5)' },
    background: 'mesas', bgColors: [0xc27a52, 0xd79a6c, 0xb46a48],
    curviness: 0.75, hilliness: 1.1, jumps: 6, traffic: 0.8, animals: 'tumbleweed',
    props: 'desert', music: 2,
  },
  {
    id: 'city', name: '霓虹都市', en: 'NEON CITY', desc: '午夜都市，车流密集、警察巡逻，霓虹灯下拳拳到肉。',
    icon: '🌃', terrain: 'city', night: true, weather: 'clear',
    sky: { top: 0x04060f, horizon: 0x2b1f4a, bottom: 0x0b0a14, sunColor: 0xcfd8ff, sunSize: 0.55 },
    sun: { color: 0x8ea6ff, intensity: 0.45, elev: 38, azim: 40 },
    hemi: { sky: 0x5a60a0, ground: 0x2a2836, intensity: 1.05 },
    fog: { color: 0x1c1733, near: 70, far: 400 },
    exposure: 1.15,
    ground: { base: [0x55585f, 0x5b5e66, 0x50535a, 0x5e6168], rock: 0x44464c, dirt: 0x3a3c42, far: 0x2a2a33, grass: 0x2c4a2e },
    road: { base: '#2e3036', line: '#e8e6f0', center: '#f0c030', edgeDirt: null },
    background: 'skyline', bgColors: [0x1a1830, 0x221f3c, 0x151427],
    curviness: 0.9, hilliness: 0.45, jumps: 1, traffic: 1.6, animals: null,
    props: 'city', music: 3,
  },
  {
    id: 'alpine', name: '雪峰隘口', en: 'ALPINE PASS', desc: '飘雪的盘山公路，一边峭壁一边悬崖，弯多坡陡，还会遇到野鹿。',
    icon: '🏔️', terrain: 'mountain', night: false, weather: 'snow',
    sky: { top: 0x7f93ab, horizon: 0xdfe5ec, bottom: 0xc9d1da, sunColor: 0xffffff, sunSize: 0.7 },
    sun: { color: 0xf3f6ff, intensity: 1.5, elev: 30, azim: 60 },
    hemi: { sky: 0xeaf1fa, ground: 0x8a9099, intensity: 1.25 },
    fog: { color: 0xd3dbe4, near: 70, far: 380 },
    exposure: 1.0,
    ground: { base: [0xeef2f6, 0xe4e9ef, 0xf6f8fa, 0xdfe5ec], rock: 0x6b6f78, dirt: 0x8d8a86, far: 0xd9e0e8 },
    road: { base: '#4b4f56', line: '#f4f4f4', center: '#f0c030', edgeDirt: 'rgba(245,248,252,0.55)' },
    background: 'peaks', bgColors: [0x9aa8bb, 0xb3bfce, 0x8595aa],
    curviness: 1.45, hilliness: 1.5, jumps: 2, traffic: 0.8, animals: 'deer',
    props: 'alpine', music: 4,
  },
];

// ---------------------------------------------------------------- 关卡
export const LEVELS = [
  { n: 1, name: '新人赛', rivalSpeed: 41.5, aggr: 0.55, traffic: 1.0, cops: 0, length: 5200, prize: [0, 1000, 650, 400], ko: 60 },
  { n: 2, name: '业余联赛', rivalSpeed: 47.5, aggr: 0.7, traffic: 1.2, cops: 1, length: 5700, prize: [0, 1700, 1100, 700], ko: 90 },
  { n: 3, name: '职业联赛', rivalSpeed: 52.5, aggr: 0.82, traffic: 1.35, cops: 1, length: 6200, prize: [0, 2800, 1800, 1100], ko: 130 },
  { n: 4, name: '精英联赛', rivalSpeed: 57.5, aggr: 0.92, traffic: 1.5, cops: 2, length: 6700, prize: [0, 4200, 2700, 1600], ko: 180 },
  { n: 5, name: '传奇之路', rivalSpeed: 62.5, aggr: 1.0, traffic: 1.7, cops: 2, length: 7200, prize: [0, 6500, 4000, 2400], ko: 240 },
];
export const MAX_LEVEL = LEVELS.length;

export function trackDef(level, themeIndex) {
  const L = LEVELS[level - 1];
  const T = THEMES[themeIndex];
  const lengthAdj = [0, 200, 400, -200, 100][themeIndex];
  return {
    level,
    themeIndex,
    theme: T,
    seed: level * 1013 + themeIndex * 7919 + 17,
    length: L.length + lengthAdj,
    curviness: T.curviness * (0.85 + level * 0.07),
    hilliness: T.hilliness * (0.8 + level * 0.1),
    jumps: T.jumps + Math.floor(level / 2),
    traffic: T.traffic * L.traffic,
    cops: L.cops + (T.id === 'city' && level >= 2 ? 1 : 0),
    rivalSpeed: L.rivalSpeed,
    aggr: L.aggr,
    prize: L.prize,
    koBonus: L.ko,
  };
}

// ---------------------------------------------------------------- 车手外观
export const JACKET_COLORS = [0x1c1f26, 0xc22d2d, 0x2d5fc2, 0xf2f2f0, 0x2e8b57, 0xf0a020, 0x7b3fc4, 0xe0508a];
export const HELMET_COLORS = [0xffc629, 0xf2f2f0, 0x16181c, 0xe8202a, 0x2f8cff, 0x1fcf6e, 0xff6a1f, 0xb07cff];

// ---------------------------------------------------------------- 成就
export const ACHIEVEMENTS = [
  { id: 'first_finish', name: '初出茅庐', desc: '完成第一场比赛' },
  { id: 'first_win', name: '冠军滋味', desc: '赢得一场比赛' },
  { id: 'ko5', name: '拳王', desc: '单场击倒 5 名车手' },
  { id: 'combo10', name: '连击大师', desc: '达成 10 连击' },
  { id: 'air15', name: '飞人', desc: '单次腾空超过 1.5 秒' },
  { id: 'nearmiss10', name: '擦肩而过', desc: '单场 10 次险过来车' },
  { id: 'cop_ko', name: '以下犯上', desc: '击倒一名警察' },
  { id: 'steal10', name: '神偷', desc: '累计抢夺 10 件武器' },
  { id: 'rich', name: '富甲一方', desc: '资金达到 $50,000' },
  { id: 'collector', name: '收藏家', desc: '拥有 4 辆摩托' },
  { id: 'maxed', name: '满级改装', desc: '任意一辆摩托四项改装全满' },
  { id: 'legend', name: '暴力摩托之王', desc: '通关第 5 级全部赛道' },
];
