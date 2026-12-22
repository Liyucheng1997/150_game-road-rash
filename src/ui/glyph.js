// 图形语言：全局用「印章字」代替图标，配漫画爆炸框。

export const WEAPON_CH = ['拳', '管', '链', '棒', '电', '棍', '撬', '锅', '刀'];
export const TYPE_CH = { race: '竞', duel: '挑', takedown: '清', boss: '首', escape: '逃', bomb: '爆', delivery: '递', heist: '劫', disaster: '灾', smash: '毁' };
export const SKILL_CH = { fist1: '拳', heavy: '重', steal: '夺', rage: '怒', draft: '随', nitro: '气', grip: '弯', air: '飞', body: '骨', armor: '甲', vamp: '血', luck: '财' };
export const CARD_CH = {
  c_dmg: '虎', c_kick: '靴', c_speed: '涡', c_acc: '轻', c_nos: '氮', c_hp: '板', c_fix: '修', c_cash: '赏', c_magnet: '磁', c_shock: '电', c_blast: '炸', c_vamp: '血', c_konos: '夺', c_thorn: '刺', c_regen: '愈', c_rage: '怒', c_revive: '命', c_god: '魔', c_time: '时',
};
export const TUNE_CH = { engine: '擎', tires: '胎', armor: '甲', nitro: '氮' };

// 不规则爆炸星形
export function burst(n = 12) {
  let d = '';
  for (let i = 0; i < n * 2; i += 1) {
    const a = (i / (n * 2)) * Math.PI * 2;
    const r = i % 2 ? 26 + Math.random() * 7 : 42 + Math.random() * 8;
    d += `${i ? 'L' : 'M'}${(50 + Math.cos(a) * r * 1.12).toFixed(1)} ${(50 + Math.sin(a) * r * 0.86).toFixed(1)}`;
  }
  return `<svg viewBox="-8 0 116 100"><path d="${d}Z"/></svg>`;
}
