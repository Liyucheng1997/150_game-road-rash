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
    color: 0xffc629, accent: 0x1b1d22, style: 'naked', livery: { name: 'STREET' }, voice: 'single',
  },
  {
    id: 'wild450', name: '荒野 450', klass: '越野', desc: '拉力越野车：草地沙地如履平地，操控灵巧，飞坡稳。',
    price: 3200, maxSpeed: 50, accel: 15.5, handling: 13.5, weight: 0.9, nitro: 1.1, offroad: 0.9, armor: 1.0,
    color: 0xff6a1f, accent: 0xf2f2f0, style: 'dirt', livery: { name: '荒野' }, voice: 'single',
  },
  {
    id: 'race600', name: '竞速 600', klass: '竞速', desc: '轻量化仿赛，提速凶猛，弯道贴地。',
    price: 5600, maxSpeed: 56, accel: 18, handling: 12.8, weight: 0.85, nitro: 1.15, offroad: 0.2, armor: 0.9,
    color: 0x2f8cff, accent: 0xffffff, style: 'sport', livery: { name: 'RUSH 600', num: '07' }, voice: 'four',
  },
  {
    id: 'rage883', name: '暴走 883', klass: '巡航', desc: '重型巡航 V 缸，撞谁谁飞，就是转向发沉。',
    price: 7200, maxSpeed: 53, accel: 14.5, handling: 9.8, weight: 1.45, nitro: 1.0, offroad: 0.4, armor: 1.35,
    color: 0x8f1d2c, accent: 0xd8b25a, style: 'cruiser', livery: { name: '暴走' }, voice: 'twin',
  },
  {
    id: 'devil1000', name: '魔鬼 1000', klass: '超摩', desc: '公路之王，极速怪兽，带碳纤维定风翼。',
    price: 12500, maxSpeed: 64, accel: 21, handling: 14, weight: 0.95, nitro: 1.25, offroad: 0.25, armor: 1.05,
    color: 0xe8202a, accent: 0x15171b, style: 'super', livery: { name: 'DEVIL' }, voice: 'four',
  },
  {
    id: 'bolt_gp', name: '闪电 GP', klass: '竞速', desc: 'GP 厂队战车，极速与加速双绝，如履薄冰。',
    price: 18500, maxSpeed: 69, accel: 24, handling: 13.2, weight: 0.8, nitro: 1.3, offroad: 0.15, armor: 0.9,
    color: 0x1fcf6e, accent: 0x0e1a12, style: 'sport', livery: { name: 'BOLT GP', num: '1' }, voice: 'four',
  },
  {
    id: 'phantom_ev', name: '幻影 EV', klass: '电摩', desc: '电动概念车，扭矩瞬爆，氮气池深不见底，几乎无声。',
    price: 24000, maxSpeed: 68, accel: 27, handling: 15, weight: 1.0, nitro: 1.6, offroad: 0.3, armor: 1.0,
    color: 0x16d9e3, accent: 0x0b0f1a, style: 'ev', livery: { name: 'PHANTOM' }, voice: 'ev',
  },
  {
    id: 'titan_x', name: '泰坦 X', klass: '巡航', desc: '钢铁猛兽，全场最重，一撞两开花，车况超厚。',
    price: 30000, maxSpeed: 66, accel: 20, handling: 11.5, weight: 1.55, nitro: 1.2, offroad: 0.45, armor: 1.6,
    color: 0x5b3fd0, accent: 0xc0c6d0, style: 'cruiser', livery: { name: 'TITAN', pattern: 'titan', third: 0x15151a, matte: 1 }, voice: 'twin',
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
  { id: 'fist', name: '拳头', reach: 2.5, dmg: 18, cd: 0.4, knock: 1.1, icon: '✊' },
  { id: 'pipe', name: '铁管', reach: 3.0, dmg: 24, cd: 0.5, knock: 1.5, icon: '┃' },
  { id: 'chain', name: '铁链', reach: 3.6, dmg: 26, cd: 0.58, knock: 1.3, icon: '⛓' },
  { id: 'bat', name: '球棒', reach: 3.2, dmg: 34, cd: 0.62, knock: 2.0, icon: '🏏' },
  { id: 'prod', name: '电击棒', reach: 2.9, dmg: 16, cd: 0.52, knock: 1.0, stun: 1.4, icon: '⚡' },
  { id: 'baton', name: '警棍', reach: 3.0, dmg: 22, cd: 0.5, knock: 1.5, icon: '┃' },
  { id: 'crowbar', name: '撬棍', reach: 3.1, dmg: 29, cd: 0.54, knock: 1.7, icon: '⌐' },
  { id: 'pan', name: '平底锅', reach: 2.8, dmg: 27, cd: 0.56, knock: 2.6, stun: 0.7, icon: '🍳' },
  { id: 'katana', name: '武士刀', reach: 3.7, dmg: 40, cd: 0.6, knock: 1.1, icon: '🗡' },
];
export const KICK = { reach: 2.7, dmg: 9, cd: 0.6, knock: 3.4 };

// ---------------------------------------------------------------- 对手
// aggr 好斗程度，skill 驾驶水平（过弯/躲车），grit 抗揍，weapon 偏好武器
export const RIVALS = [
  { name: 'NATASHA', color: 0xc01838, style: 'sport', aggr: 0.7, skill: 0.85, grit: 0.9, weapon: 2,
    taunts: ['别挡道，菜鸟。', '上一个挡我路的，现在还在医院。', '终点见——如果你到得了的话。'] },
  { name: 'SLATER', color: 0x49a1ff, style: 'naked', aggr: 0.5, skill: 0.7, grit: 1.0, weapon: 1,
    taunts: ['公平竞争？在这条路上？', '我只想安安静静赢个奖金。', '你那破车能跑完全程吗？'] },
  { name: 'BIFF', color: 0xff8d3d, style: 'cruiser', aggr: 0.95, skill: 0.45, grit: 1.4, weapon: 3,
    taunts: ['铁墩要砸人了！', '我的球棒想你了。', '跑？你跑得掉吗？'] },
  { name: 'VIPER', color: 0x66d27e, style: 'super', aggr: 0.8, skill: 0.92, grit: 0.9, weapon: 4,
    taunts: ['被电一下会很舒服哦。', '我连刹车都懒得踩。', '青鳞从不回头。'] },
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
    taunts: ['……（掰了掰指关节）', '坦克不需要刹车。', '撞我？你认真的？'] },
  { name: 'LUCKY', color: 0x4fd1ff, style: 'super', aggr: 0.5, skill: 0.9, grit: 0.9, weapon: 2,
    taunts: ['今天是我的幸运日。', '运气也是实力的一部分。', '警察从来抓不到我。'] },
];

// 只在剧情头目战登场的角色
export const BOSSES = {
  NULL: { name: 'NULL', color: 0x141418, style: 'super', aggr: 1, skill: 1, grit: 1.2, weapon: 0, matte: true },
  COP: { name: 'COP', color: 0x2a4aa0, style: 'cop', cop: true, aggr: 1, skill: 0.9, grit: 1.5, weapon: 5 },
};
export const riderDef = (n) => RIVALS.find((r) => r.name === n) || BOSSES[n];

// ---------------------------------------------------------------- 场景主题
export const THEMES = [
  {
    id: 'country', name: '麦田公路', en: 'SUNNY VALLEY', desc: '金色麦浪翻滚的乡道，起伏丘陵，小心横穿马路的奶牛。',
    icon: '🌾', terrain: 'rolling', night: false, weather: 'pollen', wind: 0.5,
    sky: { top: 0x1f5fb8, horizon: 0xa9cdea, bottom: 0x8a9a78, sunColor: 0xffe2b0, sunSize: 1.0 },
    clouds: { cover: 0.42, lit: 0xffffff, dark: 0x8296b4, gain: 1.25 },
    sun: { color: 0xffe6bd, intensity: 3.6, elev: 34, azim: -38 },
    hemi: { sky: 0xa9cdf5, ground: 0x6f7a3c, intensity: 0.75 },
    fog: { color: 0xa8c6de, density: 0.0021, fall: 0.012, glow: 0xffdca0, glowK: 0.55 },
    exposure: 0.92, grade: { sat: 1.12, con: 1.07, temp: 0.35, rays: 0.55 },
    ground: { tex: 'grass', base: [0x5f8a2e, 0x6f962f, 0x86993a, 0x9aa044], rock: 0x8a857a, dirt: 0x7d6442, far: 0x6d8a45 },
    grass: { kind: 'meadow', colA: 0x6f9a2c, colB: 0xb8c050, h: 0.42, density: 1, wheat: true, flowers: 1 },
    road: { base: 0x4d4e50, line: 0xe8e6de, center: 0xe0a51c, driftK: 0.18 },
    background: 'hills', bgColors: [0x5d7f3e, 0x84934c, 0x7d7a6c], bgHaze: 0.5,
    curviness: 1.0, hilliness: 1.0, jumps: 3, traffic: 1.0, animals: 'cow',
    props: 'country', music: 0,
  },
  {
    id: 'coast', name: '黄昏海岸', en: 'PACIFIC COAST', desc: '夕阳下的滨海公路，一侧是断崖大海，护栏外就是深渊。',
    icon: '🌅', terrain: 'coast', night: false, weather: 'pollen', wind: 0.65,
    sky: { top: 0x24407f, horizon: 0xf2a267, bottom: 0x4c5c78, sunColor: 0xffa850, sunSize: 2.6 },
    clouds: { cover: 0.5, lit: 0xffb27a, dark: 0x5a4a72, gain: 1.35 },
    sun: { color: 0xffa25c, intensity: 4.0, elev: 9, azim: -26 },
    hemi: { sky: 0xa99bc8, ground: 0x5a5a58, intensity: 0.8 },
    fog: { color: 0xd9966e, density: 0.0021, fall: 0.012, glow: 0xff9040, glowK: 0.5 },
    exposure: 0.9, grade: { sat: 1.14, con: 1.12, temp: 0.4, rays: 0.5, bloom: 0.26 },
    ground: { tex: 'grass', base: [0x6f8a3c, 0x7c8c44, 0x95914e, 0x66803a], rock: 0x8d7259, dirt: 0xb99a68, far: 0x6d7a4a, sand: 0xd2b27a, dirtTex: 'sand' },
    grass: { kind: 'dune', colA: 0x77883a, colB: 0xc4b066, h: 0.5, density: 0.7, flowers: 0.5 },
    water: { color: 0x15506e, deep: 0x062238, level: -9 },
    road: { base: 0x4c4b4c, line: 0xece6d8, center: 0xe0a51c, driftK: 0.32, drift: 0xc9a670 },
    background: 'islands', bgColors: [0x5c6440, 0x77704a, 0x7d6552], bgHaze: 0.62,
    curviness: 1.15, hilliness: 0.7, jumps: 2, traffic: 1.1, animals: null,
    props: 'coast', music: 1,
  },
  {
    id: 'desert', name: '死亡峡谷', en: 'DEATH VALLEY', desc: '烈日沙漠，笔直长路与连续飞坡，偶尔有风滚草滚过。',
    icon: '🌵', terrain: 'dunes', night: false, weather: 'sand', wind: 0.7,
    sky: { top: 0x1f62b0, horizon: 0xe9cda0, bottom: 0xb58a58, sunColor: 0xfff0d0, sunSize: 0.9 },
    clouds: { cover: 0.2, lit: 0xffffff, dark: 0xb89a86, gain: 1.2 },
    sun: { color: 0xffe9c8, intensity: 4.3, elev: 41, azim: 32 },
    hemi: { sky: 0xb9d4f2, ground: 0xb07a48, intensity: 0.8 },
    fog: { color: 0xe2bf90, density: 0.0019, fall: 0.02, glow: 0xffe0a8, glowK: 0.45 },
    exposure: 0.8, grade: { sat: 1.1, con: 1.09, temp: 0.45, rays: 0.35 },
    ground: { tex: 'sand', base: [0xc79258, 0xbd8850, 0xd4a468, 0xb27c48], rock: 0xa8552f, dirt: 0xa8703c, far: 0xc08a54 },
    grass: { kind: 'dry', colA: 0x9a8440, colB: 0xd6bc74, h: 0.4, density: 0.16, flowers: 0 },
    road: { base: 0x5a5450, line: 0xe8e0d0, center: 0xdca020, driftK: 0.6, drift: 0xc89a62 },
    background: 'mesas', bgColors: [0xb8743f, 0xc98c54, 0xa8552f], bgHaze: 0.42,
    curviness: 0.75, hilliness: 1.1, jumps: 6, traffic: 0.8, animals: 'tumbleweed',
    props: 'desert', music: 2,
  },
  {
    id: 'city', name: '霓虹雨夜', en: 'NEON CITY', desc: '暴雨倾盆的午夜都市，湿滑路面倒映霓虹，车流密集、警笛四起。',
    icon: '🌃', terrain: 'city', night: true, weather: 'rain', wet: 1, lightning: true, wind: 0.5, stars: 0,
    sky: { top: 0x05070f, horizon: 0x2a1f42, bottom: 0x08080f, sunColor: 0xbccbff, sunSize: 0.8 },
    clouds: { cover: 0.72, lit: 0x3c3458, dark: 0x0a0c18, gain: 1.0 },
    sun: { color: 0x8ea6ff, intensity: 0.4, elev: 48, azim: 40 },
    hemi: { sky: 0x4a4f8c, ground: 0x2a2030, intensity: 0.55 },
    fog: { color: 0x1d1732, density: 0.0042, fall: 0.012, glow: 0x6a7ad0, glowK: 0.1, max: 0.96 },
    exposure: 1.12, envK: 0.55, grade: { sat: 1.2, con: 1.1, temp: -0.25, bloom: 0.62, lift: [0.012, 0.0, 0.03], gain: [1.02, 0.98, 1.05] },
    ground: { tex: 'concrete', base: [0x55585f, 0x5b5e66, 0x50535a, 0x5e6168], rock: 0x44464c, dirt: 0x3a3c42, far: 0x1b1a22, grass: 0x2c4a2e },
    grass: null,
    road: { base: 0x34353a, line: 0xdcdce4, center: 0xe0a51c, driftK: 0 },
    background: 'skyline', bgColors: [0x1a1830, 0x221f3c, 0x151427],
    curviness: 0.9, hilliness: 0.22, jumps: 1, traffic: 1.6, animals: null,
    props: 'city', music: 3,
  },
  {
    id: 'alpine', name: '雪峰隘口', en: 'ALPINE PASS', desc: '飘雪的盘山公路，一边峭壁一边悬崖，弯多坡陡，还会遇到野鹿。',
    icon: '🏔️', terrain: 'mountain', night: false, weather: 'snow', wind: 0.6,
    sky: { top: 0x3f6aa6, horizon: 0xc9d8e8, bottom: 0xa9b6c6, sunColor: 0xfff0dc, sunSize: 1.0 },
    clouds: { cover: 0.55, lit: 0xffffff, dark: 0x7f90ac, gain: 1.15 },
    sun: { color: 0xffe9d2, intensity: 3.0, elev: 21, azim: 48 },
    hemi: { sky: 0xb4cef0, ground: 0x8a93a4, intensity: 0.85 },
    fog: { color: 0xbccde0, density: 0.0026, fall: 0.009, glow: 0xffe2bc, glowK: 0.4 },
    exposure: 0.82, grade: { sat: 1.08, con: 1.08, temp: -0.12, rays: 0.5, bloom: 0.22 },
    ground: { tex: 'snow', base: [0xdce6f0, 0xd2deea, 0xe4ecf4, 0xccd8e6], rock: 0x6a6c74, dirt: 0x9aa0a8, far: 0xd0dbe7, sand: 0xb9c0c9 },
    grass: { kind: 'alpine', colA: 0x8a7c4c, colB: 0xc9b88a, h: 0.38, density: 0.13, flowers: 0 },
    road: { base: 0x47494e, line: 0xe6e8ec, center: 0xe0a51c, driftK: 0.5, drift: 0xdde6ee },
    background: 'peaks', bgColors: [0x46584a, 0x5a6658, 0x6e7078], bgSnow: 40, bgHaze: 0.45,
    curviness: 1.45, hilliness: 1.5, jumps: 2, traffic: 0.8, animals: 'deer',
    props: 'alpine', music: 4,
  },
];

// ---------------------------------------------------------------- 时段 / 天气变体：同一条路换一副面孔（剧情与无尽模式使用）
const mix = (a, b) => {
  const out = { ...a };
  for (const k of Object.keys(b)) out[k] = b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && a[k] && typeof a[k] === 'object' ? mix(a[k], b[k]) : b[k];
  return out;
};

const NIGHT = {
  night: true, stars: 1, weather: 'none', envK: 0.5, exposure: 1.2,
  sky: { top: 0x050a1c, horizon: 0x1c2c50, bottom: 0x0a0e18, sunColor: 0xcfdcff, sunSize: 0.6 },
  clouds: { cover: 0.32, lit: 0x4a5a86, dark: 0x0c1222, gain: 1 },
  sun: { color: 0x9db8ff, intensity: 1.05, elev: 36, azim: 28 }, hemi: { sky: 0x4c66a8, ground: 0x20242c, intensity: 0.6 },
  fog: { color: 0x16223e, density: 0.0026, glow: 0x6f8ad8, glowK: 0.12 }, bgHaze: 0.55,
  grade: { sat: 1.1, con: 1.1, temp: -0.35, rays: 0, bloom: 0.55 },
};

export const VARIANTS = {
  dawn: { label: '破晓', over: {
    sky: { top: 0x33508e, horizon: 0xf5b98c, bottom: 0x6a6a78, sunColor: 0xffc890, sunSize: 1.8 }, clouds: { cover: 0.48, lit: 0xffc9a0, dark: 0x6d6a90 },
    sun: { color: 0xffbf86, intensity: 3.2, elev: 10, azim: 24 }, hemi: { sky: 0xaab4e0, ground: 0x605a50, intensity: 0.8 },
    fog: { color: 0xd3a68c, density: 0.0026, fall: 0.03, glow: 0xffb070, glowK: 0.42 }, exposure: 0.86, grade: { rays: 0.5, temp: 0.3, con: 1.12 } } },
  dusk: { label: '残阳', over: {
    sky: { top: 0x2b2f66, horizon: 0xe8743c, bottom: 0x3c3040, sunColor: 0xff7a30, sunSize: 3 }, clouds: { cover: 0.55, lit: 0xff8f58, dark: 0x4a2f52, gain: 1.4 },
    sun: { color: 0xff8240, intensity: 3.6, elev: 7, azim: -18 }, hemi: { sky: 0x8a78b0, ground: 0x4a4038, intensity: 0.75 },
    fog: { color: 0xb8643c, density: 0.0026, glow: 0xff7020, glowK: 0.5 }, exposure: 1.02, grade: { rays: 0.55, temp: 0.35, bloom: 0.3, con: 1.08, sat: 0.98 } } },
  night: { label: '月夜', over: NIGHT },
  storm: { label: '雷暴', over: {
    weather: 'rain', wet: 0.9, lightning: true, wind: 1, headlight: true,
    sky: { top: 0x232c3a, horizon: 0x5f6c7c, bottom: 0x3a424c, sunColor: 0x8a96a8, sunSize: 0.4 }, clouds: { cover: 0.95, lit: 0x76828f, dark: 0x1e2630, gain: 1 },
    sun: { color: 0xb8c6dc, intensity: 0.8, elev: 50, azim: 20 }, hemi: { sky: 0x8a9cb8, ground: 0x4a4c48, intensity: 0.9 },
    fog: { color: 0x54606e, density: 0.0052, glow: 0x8a96a8, glowK: 0.1 }, exposure: 1.35, grade: { sat: 0.92, con: 1.12, temp: -0.25, rays: 0 }, bgHaze: 0.72 } },
  sandstorm: { label: '沙暴', over: {
    weather: 'sandstorm', wind: 1.4, headlight: true,
    sky: { top: 0x8a5a30, horizon: 0xc98a4c, bottom: 0x8a5c34, sunColor: 0xffc080, sunSize: 1.6 }, clouds: { cover: 0.9, lit: 0xd9a064, dark: 0x7a4a28, gain: 1 },
    sun: { color: 0xffb870, intensity: 1.8, elev: 30, azim: 20 }, hemi: { sky: 0xd09a60, ground: 0x8a5a34, intensity: 0.95 },
    fog: { color: 0xb87a42, density: 0.0125, fall: 0.006, glow: 0xffb060, glowK: 0.5 }, exposure: 0.95, grade: { sat: 1.0, con: 1.1, temp: 0.6, rays: 0.4 }, bgHaze: 0.95 } },
  blizzard: { label: '暴风雪', over: {
    weather: 'blizzard', wind: 1.6, headlight: true,
    sky: { top: 0x7c8a9c, horizon: 0xb4c0cc, bottom: 0x98a4b0, sunColor: 0xdde6f0, sunSize: 0.5 }, clouds: { cover: 0.95, lit: 0xc4ced8, dark: 0x7c8896, gain: 1 },
    sun: { color: 0xe2ecf8, intensity: 1.1, elev: 34, azim: 30 }, hemi: { sky: 0xc4d4e6, ground: 0x98a2ae, intensity: 1.0 },
    fog: { color: 0xa9b6c4, density: 0.0085, fall: 0.004, glow: 0xdde6f0, glowK: 0.12 }, exposure: 0.92, grade: { sat: 0.92, con: 1.12, temp: -0.35, rays: 0, bloom: 0.2 }, bgHaze: 0.9 } },
  aurora: { label: '极光之夜', over: mix(NIGHT, { aurora: 1, weather: 'snow', exposure: 1.25, hemi: { sky: 0x4c86a0, ground: 0x3a4454, intensity: 0.8 }, fog: { color: 0x16303c } }) },
};

export function themeOf(index, variant = null) {
  const T = THEMES[index];
  const v = variant && VARIANTS[variant];
  if (!v) return T;
  const t = mix(T, v.over);
  if (T.night && !v.over.night) Object.assign(t, { night: false });
  t.variant = variant;
  t.vname = v.label;
  return t;
}

// ---------------------------------------------------------------- 关卡
export const LEVELS = [
  { n: 1, name: '新人赛', rivalSpeed: 41.5, aggr: 0.55, traffic: 1.0, cops: 0, length: 5200, prize: [0, 1000, 650, 400], ko: 60 },
  { n: 2, name: '业余联赛', rivalSpeed: 47.5, aggr: 0.7, traffic: 1.2, cops: 1, length: 5700, prize: [0, 1700, 1100, 700], ko: 90 },
  { n: 3, name: '职业联赛', rivalSpeed: 52.5, aggr: 0.82, traffic: 1.35, cops: 1, length: 6200, prize: [0, 2800, 1800, 1100], ko: 130 },
  { n: 4, name: '精英联赛', rivalSpeed: 57.5, aggr: 0.92, traffic: 1.5, cops: 2, length: 6700, prize: [0, 4200, 2700, 1600], ko: 180 },
  { n: 5, name: '传奇之路', rivalSpeed: 62.5, aggr: 1.0, traffic: 1.7, cops: 2, length: 7200, prize: [0, 6500, 4000, 2400], ko: 240 },
];
export const MAX_LEVEL = LEVELS.length;

export function trackDef(level, themeIndex, variant = null) {
  const L = LEVELS[level - 1];
  const T = themeOf(themeIndex, variant);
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

// 剧情任务 → 赛道定义
export function missionDef(m) {
  const d = trackDef(m.level, m.theme, m.variant || null);
  const L = LEVELS[m.level - 1];
  return {
    ...d, mission: m, length: m.len, seed: 4211 + m.id.split('').reduce((a, c) => a * 31 + c.charCodeAt(0), 7) % 99991,
    cops: 0, rivalSpeed: L.rivalSpeed * (m.rivalMul || 1), prize: [0, m.money, Math.round(m.money * 0.6), Math.round(m.money * 0.35)],
    traffic: d.traffic * ({ boss: 0.55, takedown: 0.6, heist: 0.55, smash: 0.5, disaster: 0.75, escape: 0.6, bomb: 0.9 }[m.type] ?? 1),
    jumps: d.jumps + (m.type === 'disaster' || m.type === 'delivery' ? 2 : 0), rivalNames: m.rivals || null,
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
  { id: 'story1', name: '旧账', desc: '击败碎骨者铁墩' },
  { id: 'story5', name: '血路尽头', desc: '通关剧情战役' },
  { id: 'flip', name: '后空翻', desc: '在空中完成一次特技并安全落地' },
  { id: 'flip3', name: '空中飞人', desc: '单次腾空转满两圈' },
  { id: 'rage3', name: '暴走族', desc: '一次暴走中击倒 3 人' },
  { id: 'endless5', name: '亡命天涯', desc: '无尽模式闯过 5 关' },
  { id: 'endless10', name: '天涯尽头', desc: '无尽模式闯过 10 关' },
  { id: 'perfect', name: '满分路书', desc: '任意 10 关剧情任务拿到三星' },
];
