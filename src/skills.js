// 成长系统：技能树（剧情/联赛积累技能点，永久生效）与改造卡（无尽模式每关三选一，仅本轮有效）。
// 两者都只修改同一份 mods 数值表，比赛逻辑按 mods 结算。

export const BASE_MODS = {
  dmg: 1, heavy: 1, kick: 1, stamina: 1, hp: 1, nitroGain: 1, nitroUse: 1, nitroPow: 1, draft: 1, rage: 1, rageDur: 1, money: 1, speed: 1, accel: 1, handling: 1, offroad: 0,
  regen: 0, koHeal: 0, koNitro: 0, steal: 0, shock: 0, blast: 0, thorns: 0, revive: 0, airGain: 1, landing: 0, copSlow: 0, armorHit: 1, counter: 1.3, magnet: 0,
};

export const SKILLS = [
  { id: 'fist1', br: '拳', name: '铁拳', desc: '所有攻击伤害 +12%', max: 3, icon: '✊', fx: (m, l) => { m.dmg *= 1 + 0.12 * l; } },
  { id: 'heavy', br: '拳', name: '蓄势', desc: '重击伤害 +20%', max: 2, icon: '💢', fx: (m, l) => { m.heavy *= 1 + 0.2 * l; } },
  { id: 'steal', br: '拳', name: '空手夺刃', desc: '普通命中夺械几率 +15%', max: 2, icon: '🫳', fx: (m, l) => { m.steal += 0.15 * l; } },
  { id: 'rage', br: '拳', name: '暴脾气', desc: '怒气积累 +20%，暴走延长 0.6 秒', max: 3, icon: '🔥', fx: (m, l) => { m.rage *= 1 + 0.2 * l; m.rageDur += 0.12 * l; } },
  { id: 'draft', br: '轮', name: '贴尾', desc: '尾流效果与氮气回充 +25%', max: 2, icon: '🌬', fx: (m, l) => { m.draft *= 1 + 0.25 * l; } },
  { id: 'nitro', br: '轮', name: '省气', desc: '氮气消耗 -10%', max: 3, icon: '⚡', fx: (m, l) => { m.nitroUse *= 1 - 0.1 * l; } },
  { id: 'grip', br: '轮', name: '压弯', desc: '操控 +6%', max: 3, icon: '🛞', fx: (m, l) => { m.handling *= 1 + 0.06 * l; } },
  { id: 'air', br: '轮', name: '飞人', desc: '特技收益 +30%，落地判定更宽松', max: 2, icon: '🛫', fx: (m, l) => { m.airGain *= 1 + 0.3 * l; m.landing += 0.16 * l; } },
  { id: 'body', br: '骨', name: '硬骨头', desc: '体力上限 +12%', max: 3, icon: '🦴', fx: (m, l) => { m.stamina *= 1 + 0.12 * l; } },
  { id: 'armor', br: '骨', name: '抗撞', desc: '车况上限 +12%', max: 3, icon: '🛡', fx: (m, l) => { m.hp *= 1 + 0.12 * l; } },
  { id: 'vamp', br: '骨', name: '以战养战', desc: '击倒对手恢复 6 点车况和 20 体力', max: 2, icon: '🩸', fx: (m, l) => { m.koHeal += 6 * l; } },
  { id: 'luck', br: '骨', name: '生意经', desc: '所有奖金 +10%', max: 3, icon: '💰', fx: (m, l) => { m.money *= 1 + 0.1 * l; } },
];

export const CARDS = [
  { id: 'c_dmg', name: '指虎', desc: '攻击伤害 +25%', icon: '✊', rare: 0, fx: (m) => { m.dmg *= 1.25; } },
  { id: 'c_kick', name: '铁头靴', desc: '踢腿击退和伤害 +60%', icon: '🥾', rare: 0, fx: (m) => { m.kick *= 1.6; } },
  { id: 'c_speed', name: '黑市涡轮', desc: '极速 +6%', icon: '🌀', rare: 0, fx: (m) => { m.speed *= 1.06; } },
  { id: 'c_acc', name: '轻量化', desc: '加速 +18%，车况上限 -8%', icon: '🪶', rare: 0, fx: (m) => { m.accel *= 1.18; m.hp *= 0.92; } },
  { id: 'c_nos', name: '双联氮气瓶', desc: '氮气消耗 -25%', icon: '⚡', rare: 0, fx: (m) => { m.nitroUse *= 0.75; } },
  { id: 'c_hp', name: '焊接护板', desc: '车况上限 +25%，立即修复 25%', icon: '🛡', rare: 0, heal: 0.25, fx: (m) => { m.hp *= 1.25; } },
  { id: 'c_fix', name: '路边修理工', desc: '立即修复 55% 车况', icon: '🔧', rare: 0, heal: 0.55, fx: () => {} },
  { id: 'c_cash', name: '赏金合同', desc: '本轮奖金 +35%', icon: '💵', rare: 0, fx: (m) => { m.money *= 1.35; } },
  { id: 'c_magnet', name: '磁力车架', desc: '自动吸取更远的道具', icon: '🧲', rare: 0, fx: (m) => { m.magnet += 2.2; } },
  { id: 'c_shock', name: '漏电手套', desc: '每次命中 30% 几率电晕对手', icon: '🔌', rare: 1, fx: (m) => { m.shock += 0.3; } },
  { id: 'c_blast', name: '油箱炸弹', desc: '被你击倒的人会爆炸，波及周围', icon: '💥', rare: 1, fx: (m) => { m.blast += 1; } },
  { id: 'c_vamp', name: '嗜血引擎', desc: '每次击倒恢复 14 车况', icon: '🩸', rare: 1, fx: (m) => { m.koHeal += 14; } },
  { id: 'c_konos', name: '战利品氮气', desc: '击倒时氮气全满', icon: '🏴', rare: 1, fx: (m) => { m.koNitro = 1; } },
  { id: 'c_thorn', name: '倒刺皮衣', desc: '打你的人自己掉体力', icon: '🦔', rare: 1, fx: (m) => { m.thorns += 14; } },
  { id: 'c_regen', name: '自愈凝胶', desc: '每秒恢复 0.7 车况', icon: '💚', rare: 1, fx: (m) => { m.regen += 0.7; } },
  { id: 'c_rage', name: '肾上腺素', desc: '怒气积累 +60%，暴走时间 +30%', icon: '🔥', rare: 1, fx: (m) => { m.rage *= 1.6; m.rageDur += 0.3; } },
  { id: 'c_revive', name: '第二条命', desc: '车况归零时原地满血复活一次', icon: '🫀', rare: 2, fx: (m) => { m.revive += 1; } },
  { id: 'c_god', name: '魔鬼契约', desc: '伤害 ×1.7，但车况上限减半', icon: '😈', rare: 2, fx: (m) => { m.dmg *= 1.7; m.hp *= 0.5; } },
  { id: 'c_time', name: '子弹时间', desc: '暴走时间翻倍', icon: '⏳', rare: 2, fx: (m) => { m.rageDur += 1; } },
];

export function skillMods(save) {
  const m = { ...BASE_MODS };
  for (const s of SKILLS) { const l = save.skills?.[s.id] || 0; if (l) s.fx(m, l); }
  return m;
}

export function drawCards(taken, rnd = Math.random) {
  const pool = CARDS.filter((c) => !(c.rare === 2 && taken.includes(c.id)));
  const out = [];
  while (out.length < 3 && pool.length) {
    const r = rnd();
    const want = r < 0.62 ? 0 : r < 0.92 ? 1 : 2;
    const c = pool.filter((x) => x.rare === want);
    if (!c.length) continue;
    const pick = c[Math.floor(rnd() * c.length)];
    out.push(pick);
    pool.splice(pool.indexOf(pick), 1);
  }
  return out;
}
