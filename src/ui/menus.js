import {
  BIKES, THEMES, LEVELS, MAX_LEVEL, UPGRADES, ACHIEVEMENTS, JACKET_COLORS, HELMET_COLORS, WEAPONS, VARIANTS,
  upgradeCost, bikeStats, trackDef,
} from '../data.js';
import { MISSIONS, CHAPTERS, TYPE_INFO, NAMES } from '../story.js';
import { SKILLS, CARDS } from '../skills.js';
import { upgradesOf, resultKey, levelCleared } from '../save.js';
import { WEAPON_CH, TYPE_CH, SKILL_CH, CARD_CH, TUNE_CH } from './glyph.js';
import { formatTime, money, hexCss } from '../core/util.js';

// 所有菜单界面的 HTML 渲染 + 事件绑定。game 提供状态与动作。

const stars = (n, max = 3) => `<span class="stars3">${Array.from({ length: max }, (_, i) => `<i class="${i < n ? 'on' : ''}"></i>`).join('')}</span>`;

export class Menus {
  constructor(root, game) {
    this.root = root;
    this.game = game;
    this.garageTab = 'bikes';
    this.garagePick = null;
    this.careerLevel = null;
    this.careerTheme = 0;
    this.storyCh = null;
    this.storyPick = null;
    root.addEventListener('pointerover', (e) => {
      if (e.target.closest && e.target.closest('button:not([disabled])') && e.pointerType === 'mouse') game.audio.play('hover', { vol: 0.5 });
    });
    root.addEventListener('click', (e) => {
      const b = e.target.closest && e.target.closest('button');
      if (b && !b.disabled) game.audio.play('click');
    });
  }

  get save() {
    return this.game.save;
  }

  pic(n) {
    return this.game.portraits.get(n);
  }

  panel(cls, html) {
    // 同一面板内切换选项时不重播入场动画
    const old = this.root.firstElementChild;
    const still = !this.root.hidden && old && old.classList.contains(cls.split(' ')[0]);
    this.root.innerHTML = `<section class="panel ${cls}${still ? ' still' : ''}">${html}</section>`;
    this.root.hidden = false;
    return this.root.firstElementChild;
  }

  hide() {
    this.root.hidden = true;
    this.root.innerHTML = '';
  }

  on(sel, fn) {
    for (const el of this.root.querySelectorAll(sel)) el.addEventListener('click', (e) => fn(el, e));
  }

  // ---------------------------------------------------------------- 标题

  title() {
    const s = this.save;
    const bike = BIKES[s.bike];
    const done = s.story.at >= MISSIONS.length;
    const cur = MISSIONS[Math.min(s.story.at, MISSIONS.length - 1)];
    const items = [
      ['story', '血路战役', done ? '全剧终 · 可重玩任意关卡' : s.story.at === 0 && !s.story.seen ? '开始剧情' : `继续 ${cur.id} 「${cur.name}」`],
      ['endless', '亡命天涯', s.endless.best ? `无尽模式 · 最远第 ${s.endless.best} 关` : '无尽模式 · 三选一改造'],
      ['career', '公路联赛', `${s.maxLevel} / ${MAX_LEVEL} 级`],
      ['garage', '车库', bike.name],
      ['records', '战绩', `成就 ${Object.keys(s.ach).length} / ${ACHIEVEMENTS.length}`],
      ['settings', '设置', ''],
      ['help', '操作', ''],
    ];
    this.root.innerHTML = `
      <div class="title-screen">
        <div class="logo"><h1><span>暴力</span><span>摩托</span></h1><p>血 路</p></div>
        <nav class="main-menu">
          ${items.map(([id, n, d], i) => `<button class="mm${i === 0 ? ' first' : ''}" data-go="${id}"><b>${n}</b><small>${d}</small></button>`).join('')}
        </nav>
        <p class="title-foot"><b>${money(s.money)}</b> 资金　<b>${s.sp}</b> 技能点</p>
      </div>`;
    this.root.hidden = false;
    this.on('[data-go]', (el) => this.game.go(el.dataset.go));
  }

  // ---------------------------------------------------------------- 剧情地图

  story() {
    const s = this.save;
    const at = s.story.at;
    if (this.storyCh == null) this.storyCh = MISSIONS[Math.min(at, MISSIONS.length - 1)].ch;
    const ch = this.storyCh;
    const list = MISSIONS.map((m, i) => ({ m, i })).filter((x) => x.m.ch === ch);
    if (this.storyPick == null || MISSIONS[this.storyPick].ch !== ch) this.storyPick = (list.find((x) => x.i === at) || list.filter((x) => x.i <= at).pop() || list[0]).i;
    const maxCh = MISSIONS[Math.min(at, MISSIONS.length - 1)].ch;
    const pick = MISSIONS[this.storyPick];
    const lock = this.storyPick > at;
    const foes = [...new Set([pick.boss, ...pick.pre.map((l) => l.w)].filter((n) => n && n !== 'YE'))].slice(0, 2);
    const cond = pick.variant ? VARIANTS[pick.variant].label : THEMES[pick.theme].night ? '雨夜' : '晴';
    this.panel('panel-story', `
      <header class="ph"><h2>血路战役</h2><nav class="ch-tabs">${CHAPTERS.map((c, i) => `<button class="${i === ch ? 'on' : ''}" data-ch="${i}" ${i > maxCh ? 'disabled' : ''}>${'一二三四五'[i]}</button>`).join('')}</nav></header>
      <div class="st-head"><h3>${CHAPTERS[ch].name}</h3><p>${CHAPTERS[ch].desc}</p></div>
      <div class="st-list">${list.map(({ m, i }) => `<button class="st-item${i === this.storyPick ? ' on' : ''}${i > at ? ' lock' : ''}${i === at ? ' now' : ''}" data-m="${i}">
        <span class="stamp">${TYPE_CH[m.type]}</span><span><b>${i > at ? '？？？' : m.name}</b><small>${TYPE_INFO[m.type].name}</small></span>${i < at || s.story.stars[m.id] ? stars(s.story.stars[m.id] || 0) : ''}</button>`).join('')}</div>
      <div class="st-detail">
        ${lock ? '<p class="dim">先完成前面的任务。</p>' : `
        <div class="st-faces">${foes.map((n) => `<figure><img src="${this.pic(n)}" alt="${NAMES[n]}"><figcaption>${NAMES[n]}</figcaption></figure>`).join('')}</div>
        <div class="st-info"><h4>${pick.id}　${pick.name}</h4><p class="goal">${pick.goal}</p>
          <p class="dim">${THEMES[pick.theme].name} · ${cond} · ${(pick.len / 1000).toFixed(1)} km</p>
          <p class="dim">赏金 ${money(pick.money)}${pick.weapon ? ` · 解锁武器「${WEAPONS[pick.weapon].name}」` : ''}</p></div>`}
      </div>
      <div class="actions"><button class="btn big" data-start ${lock ? 'disabled' : ''}>${this.storyPick < at ? '重玩' : '出发'}</button><button class="btn ghost" data-back>返回</button></div>`);
    this.on('[data-ch]', (el) => { this.storyCh = Number(el.dataset.ch); this.storyPick = null; this.game.previewTheme(CHAPTERS[this.storyCh].theme); this.story(); });
    this.on('[data-m]', (el) => { this.storyPick = Number(el.dataset.m); this.story(); });
    this.on('[data-start]', () => this.game.playStory(this.storyPick));
    this.on('[data-back]', () => this.game.go('title'));
  }

  // ---------------------------------------------------------------- 任务简报（赛前）

  prerace(race) {
    const def = race.def;
    const m = def.mission;
    if (m) {
      const tips = {
        race: '按住油门等绿灯，指针停在绿区就是完美起步。', duel: '咬住对手车尾吃尾流，直道前攒满氮气。', takedown: '对手头顶亮感叹号时抢先出手，能反击夺械。', boss: '红字招式名出现后立刻横向闪开。怒气攒满再打最后一轮。', escape: '路障总有缺口，提前换道。倒地时别让警察靠近。',
        bomb: '过弯提前松一点点，比撞车强。', delivery: '飞坡空翻能攒氮气，险过来车也能。', heist: '贴住车尾正后方，越近撬得越快。', disaster: '路上的氮气罐一个都别放过。', smash: '和它并排，按住空格蓄力重击。',
      }[m.type];
      this.panel('panel-brief', `
        <div class="bf-stamp stamp">${TYPE_CH[m.type]}</div>
        <div class="bf-main"><small>${def.endless ? `亡命天涯 · 第 ${this.game.run.stage} 关` : `${m.id} · ${TYPE_INFO[m.type].name}`}</small><h2>${m.name}</h2><p class="goal">${m.goal}</p><p class="dim">${tips}</p>
        ${def.endless ? `<div class="bf-hp"><span>车况</span><i><u style="width:${this.game.run.hpRatio * 100}%"></u></i></div>` : ''}</div>
        <div class="actions"><button class="btn big" data-go>发车</button><button class="btn ghost" data-back>返回</button></div>`);
    } else {
      const rows = race.rivals.map((r) => `<div class="rv" style="--c:${hexCss(r.color)}"><img src="${this.pic(r.lookName)}" alt=""><div><b>${r.name}${(this.save.grudges[r.name] || 0) >= 2 ? '<em>记仇</em>' : ''}</b><small>${WEAPONS[r.weapon].name}</small></div></div>`).join('');
      const talk = race.rivals[Math.floor(Math.random() * race.rivals.length)];
      const line = talk.def.taunts ? talk.def.taunts[Math.floor(Math.random() * talk.def.taunts.length)] : '';
      this.panel('panel-prerace', `
        <header class="ph"><h2>${def.theme.name}</h2><span class="dim">第 ${def.level} 级 · ${(def.length / 1000).toFixed(1)} km${def.cops ? ' · 有警察' : ''}</span></header>
        <div class="rv-grid">${rows}</div>
        <p class="taunt" style="--c:${hexCss(talk.color)}"><b>${talk.name}</b>「${line}」</p>
        <div class="actions"><button class="btn big" data-go>发车</button><button class="btn ghost" data-back>返回</button></div>`);
    }
    this.on('[data-go]', () => this.game.beginRace());
    this.on('[data-back]', () => this.game.cancelRace());
  }

  // ---------------------------------------------------------------- 联赛

  career() {
    const s = this.save;
    if (this.careerLevel == null) this.careerLevel = s.lastLevel || s.maxLevel;
    const L = this.careerLevel;
    const tabs = LEVELS.map((lv) => `<button class="${lv.n === L ? 'on' : ''}" data-lv="${lv.n}" ${lv.n > s.maxLevel ? 'disabled' : ''}>${lv.name}${levelCleared(s, lv.n) ? ' ✓' : ''}</button>`).join('');
    const cards = THEMES.map((th, i) => {
      const r = s.results[resultKey(L, i)];
      const q = r && r.rank <= 3;
      return `<button class="tk theme-${th.id}${i === this.careerTheme ? ' on' : ''}" data-theme="${i}"><b>${th.name}</b><small class="${q ? 'ok' : r ? 'bad' : ''}">${r ? `第 ${r.rank} 名${r.time ? ` · ${formatTime(r.time)}` : ''}` : '未参赛'}</small></button>`;
    }).join('');
    const th = THEMES[this.careerTheme];
    const def = trackDef(L, this.careerTheme);
    const done = THEMES.filter((_, i) => { const r = s.results[resultKey(L, i)]; return r && r.rank <= 3; }).length;
    this.panel('panel-career', `
      <header class="ph"><h2>公路联赛</h2><span class="cash">${money(s.money)}</span></header>
      <nav class="tabs">${tabs}</nav>
      <div class="tk-grid">${cards}</div>
      <p class="tk-desc">${th.desc}</p>
      <p class="dim">${(def.length / 1000).toFixed(1)} km${def.cops ? ' · 有警察' : ''}　奖金 ${money(def.prize[1])} / ${money(def.prize[2])} / ${money(def.prize[3])}　击倒 ${money(def.koBonus)}</p>
      <p class="dim">本级已晋级 ${done} / 5，全部进前三解锁下一级。</p>
      <div class="actions"><button class="btn big" data-start>参赛</button><button class="btn ghost" data-back>返回</button></div>`);
    this.on('[data-lv]', (el) => { this.careerLevel = Number(el.dataset.lv); this.career(); });
    this.on('[data-theme]', (el) => { this.careerTheme = Number(el.dataset.theme); this.game.previewTheme(this.careerTheme); this.career(); });
    this.on('[data-start]', () => this.game.prepareRace(L, this.careerTheme));
    this.on('[data-back]', () => this.game.go('title'));
  }

  // ---------------------------------------------------------------- 无尽模式

  endless() {
    const s = this.save;
    this.panel('panel-endless', `
      <header class="ph"><h2>亡命天涯</h2></header>
      <p class="lead">一辆车，一条命，没有终点。</p>
      <p>每关随机换地方、换天气、换任务。活下来，就从三张改造卡里挑一张带走。车况不会自动恢复，摔坏了就到此为止。</p>
      <div class="kv"><div><small>最远</small><b>${s.endless.best || 0} 关</b></div><div><small>单轮最高收入</small><b>${money(s.endless.cash || 0)}</b></div><div><small>座驾</small><b>${BIKES[s.bike].name}</b></div></div>
      <div class="actions"><button class="btn big" data-start>上路</button><button class="btn ghost" data-back>返回</button></div>`);
    this.on('[data-start]', () => this.game.startRun());
    this.on('[data-back]', () => this.game.go('title'));
  }

  cards(run, list, sum) {
    this.panel('panel-cards', `
      <header class="ph center"><h2>第 ${run.stage} 关 · 活下来了</h2><p class="dim">本关 ${money(sum)}　累计 ${money(run.cash)}　车况 ${Math.round(run.hpRatio * 100)}%</p></header>
      <div class="cd-row">${list.map((c, i) => `<button class="cd r${c.rare}" data-c="${c.id}" style="--i:${i}"><span class="cd-ch">${CARD_CH[c.id]}</span><b>${c.name}</b><p>${c.desc}</p><small>${['改装', '稀有', '传说'][c.rare]}</small></button>`).join('')}</div>
      ${run.taken.length ? `<div class="cd-own">${run.taken.map((id) => `<span class="stamp sm" title="${CARDS.find((c) => c.id === id).name}">${CARD_CH[id]}</span>`).join('')}</div>` : ''}`);
    this.on('[data-c]', (el) => this.game.pickCard(el.dataset.c));
  }

  runOver(run, best, sum) {
    this.panel('panel-results', `
      <header class="ph center"><h2>${best ? '新的最远纪录' : '到此为止'}</h2><p class="dim">${sum.failText || { wrecked: '摩托报废', busted: '被捕' }[sum.status] || '任务失败'}</p></header>
      <div class="kv big"><div><small>闯过</small><b>${run.stage - 1} 关</b></div><div><small>击倒</small><b>${run.kos}</b></div><div><small>带走现金</small><b>${money(run.cash)}</b></div></div>
      <div class="cd-own center">${run.taken.map((id) => `<span class="stamp sm">${CARD_CH[id]}</span>`).join('')}</div>
      <div class="actions center"><button class="btn big" data-again>再来一轮</button><button class="btn ghost" data-back>返回</button></div>`);
    this.on('[data-again]', () => this.game.startRun());
    this.on('[data-back]', () => this.game.go('title'));
  }

  // ---------------------------------------------------------------- 结算

  results(sum, extra) {
    const st = sum.stats;
    const m = extra.mission;
    const win = sum.status === 'finished';
    const head = win ? (m ? (m.type === 'race' ? `第 ${sum.rank} 名` : '任务完成') : sum.rank === 1 ? '冠军' : `第 ${sum.rank} 名`) : { busted: '被捕', wrecked: '摩托报废', dnf: '未能完赛', failed: '任务失败' }[sum.status];
    const lines = [];
    if (sum.prize) lines.push(['奖金', sum.prize]);
    if (sum.ko) lines.push(['击倒', sum.ko]);
    if (sum.stunt) lines.push(['特技', sum.stunt]);
    if (sum.pickup) lines.push(['拾获', sum.pickup]);
    if (extra.repair) lines.push(['维修费', -extra.repair]);
    if (extra.fine) lines.push(['罚款', -extra.fine]);
    if (extra.tow) lines.push(['拖车费', -extra.tow]);
    const total = lines.reduce((a, [, v]) => a + v, 0);
    const table = !m || m.type === 'race' || m.type === 'duel';
    const rows = table ? sum.standings.map((e, i) => `<div class="rk${e.player ? ' me' : ''}" style="--c:${hexCss(e.color)}"><b>${i + 1}</b><img src="${this.pic(e.look)}" alt=""><span>${e.name}</span><small>${e.ft != null ? formatTime(e.ft) : '—'}</small></div>`).join('') : '';
    this.panel(`panel-results ${win ? 'win' : 'lose'}`, `
      <header class="ph center"><h2 class="slam">${head}</h2>${m && win ? stars(sum.stars) : ''}${sum.failText && !win ? `<p class="dim">${sum.failText}</p>` : ''}</header>
      <div class="rs${table ? '' : ' solo'}">
        <div><div class="ml-list">${lines.map(([k, v]) => `<p><span>${k}</span><b class="${v < 0 ? 'neg' : ''}">${v < 0 ? '-' : '+'}${money(Math.abs(v))}</b></p>`).join('')}<p class="tot"><span>合计</span><b class="${total < 0 ? 'neg' : ''}">${total < 0 ? '-' : '+'}${money(Math.abs(total))}</b></p></div>
        <div class="kv"><div><small>击倒</small><b>${st.kos}</b></div><div><small>最高连击</small><b>${st.comboBest}</b></div><div><small>空翻</small><b>${st.flips || 0}</b></div><div><small>险过</small><b>${st.nearMiss}</b></div></div>
        ${extra.notes.map((n) => `<p class="note ${n.cls || ''}">${n.text}</p>`).join('')}</div>
        ${table ? `<div class="rk-list">${rows}</div>` : ''}
      </div>
      <div class="actions center"><button class="btn big" data-next>${extra.nextLabel || '继续'}</button>${win && m ? '' : '<button class="btn ghost" data-retry>重来</button><button class="btn ghost" data-garage>车库</button>'}</div>`);
    this.on('[data-next]', () => this.game.afterResults());
    this.on('[data-retry]', () => this.game.retry());
    this.on('[data-garage]', () => this.game.go('garage'));
  }

  credits(kind) {
    this.panel('panel-credits', `
      <h2>${kind === 'brother' ? '兄弟' : '无冕之王'}</h2><p class="lead">血路 · 全剧终</p>
      <div class="cr-faces">${['NAN', 'NATASHA', 'ZHOU', 'BIFF', 'IKIRA', 'ROXY'].map((n) => `<img src="${this.pic(n)}" alt="${NAMES[n]}">`).join('')}</div>
      <p class="dim">${kind === 'brother' ? '另一种选择，会有另一个结局。重玩 5-3 试试。' : '有些路口，还可以再选一次。重玩 5-3 试试。'}</p>
      <div class="actions center"><button class="btn big" data-back>回到公路</button></div>`);
    this.on('[data-back]', () => this.game.go('title'));
  }

  // ---------------------------------------------------------------- 车库

  garage() {
    const s = this.save;
    if (this.garagePick == null) this.garagePick = s.bike;
    const T = [['bikes', '摩托'], ['tune', '改装'], ['skills', `技能${s.sp ? ` ${s.sp}` : ''}`], ['arms', '武器'], ['rider', '车手']];
    const body = { bikes: () => this.garageBikes(), tune: () => this.garageTune(), skills: () => this.garageSkills(), arms: () => this.garageArms(), rider: () => this.garageRider() }[this.garageTab]();
    this.panel('panel-garage', `
      <header class="ph"><h2>车库</h2><span class="cash">${money(s.money)}</span></header>
      <nav class="tabs">${T.map(([id, n]) => `<button class="${this.garageTab === id ? 'on' : ''}" data-tab="${id}">${n}</button>`).join('')}</nav>
      <div class="g-body">${body}</div>
      <div class="actions"><button class="btn ghost" data-back>返回</button></div>`);
    this.on('[data-tab]', (el) => { this.garageTab = el.dataset.tab; this.garagePick = s.bike; this.game.previewBike(s.bike); this.garage(); });
    this.on('[data-back]', () => this.game.go('title'));
    this.bindGarage();
  }

  statBars(st) {
    const bar = (label, v, max) => `<div class="sb"><label>${label}</label><i><u style="width:${Math.min(100, (v / max) * 100)}%"></u></i></div>`;
    return `<div class="sbs">${bar('极速', st.maxSpeed, 76)}${bar('加速', st.accel, 30)}${bar('操控', st.handling, 17)}${bar('车重', st.weight, 1.8)}${bar('车况', st.armor, 1.9)}${bar('氮气', st.nitro, 2.1)}${bar('越野', st.offroad, 1)}</div>`;
  }

  garageBikes() {
    const s = this.save;
    const pick = this.garagePick;
    const b = BIKES[pick];
    const st = bikeStats(pick, s.owned[pick] ? upgradesOf(s, pick) : {});
    let btn;
    if (s.bike === pick) btn = '<button class="btn" disabled>使用中</button>';
    else if (s.owned[pick]) btn = `<button class="btn" data-use="${pick}">使用这辆</button>`;
    else btn = `<button class="btn" data-buy="${pick}" ${s.money < b.price ? 'disabled' : ''}>${s.money < b.price ? `还差 ${money(b.price - s.money)}` : `购买 ${money(b.price)}`}</button>`;
    return `<div class="bk-list">${BIKES.map((x, i) => `<button class="bk${i === pick ? ' on' : ''}" data-pick="${i}" style="--c:${hexCss(x.color)}"><b>${x.name}</b><small>${s.owned[i] ? (s.bike === i ? '使用中' : '已拥有') : money(x.price)}</small></button>`).join('')}</div>
      <div class="bk-info"><h3>${b.name}<small>${b.klass}</small></h3><p class="dim">${b.desc}</p>${this.statBars(st)}<p class="spd"><b>${Math.round(st.maxSpeed * 3.6)}</b> km/h</p>${btn}</div>`;
  }

  garageTune() {
    const s = this.save;
    const i = s.bike;
    const up = upgradesOf(s, i);
    const st = bikeStats(i, up);
    return `<div class="tu-list">${UPGRADES.map((u) => {
      const lv = up[u.id] || 0;
      const cost = lv < 3 ? upgradeCost(i, lv) : 0;
      return `<div class="tu"><span class="stamp">${TUNE_CH[u.id]}</span><div><b>${u.name}</b><small>${u.desc}</small><span class="pips">${[0, 1, 2].map((k) => `<i class="${k < lv ? 'on' : ''}"></i>`).join('')}</span></div><button class="btn sm" data-up="${u.id}" ${lv >= 3 || s.money < cost ? 'disabled' : ''}>${lv >= 3 ? '满级' : money(cost)}</button></div>`;
    }).join('')}</div>${this.statBars(st)}<p class="spd"><b>${Math.round(st.maxSpeed * 3.6)}</b> km/h</p>`;
  }

  garageSkills() {
    const s = this.save;
    const br = [['拳', '打架'], ['轮', '骑车'], ['骨', '活着']];
    return `<p class="dim">剩余技能点 <b class="yl">${s.sp}</b>。剧情每颗新星、联赛每次首夺前三各得 1 点。</p>
      <div class="sk-cols">${br.map(([k, n]) => `<div><h4>${n}</h4>${SKILLS.filter((x) => x.br === k).map((x) => {
      const l = s.skills[x.id] || 0;
      return `<button class="sk${l ? ' has' : ''}" data-sk="${x.id}" ${l >= x.max || s.sp < 1 ? 'disabled' : ''}><span class="stamp sm">${SKILL_CH[x.id]}</span><span><b>${x.name}</b><small>${x.desc}</small><span class="pips">${Array.from({ length: x.max }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('')}</span></span></button>`;
    }).join('')}</div>`).join('')}</div>`;
  }

  garageArms() {
    const s = this.save;
    return `<p class="dim">选一件带着上路。剧情里击败对手能解锁更多武器。</p><div class="ar-grid">${WEAPONS.map((w, i) => {
      const own = s.arms.includes(i);
      return `<button class="ar${s.arm === i ? ' on' : ''}" data-arm="${i}" ${own ? '' : 'disabled'}><span class="stamp">${own ? WEAPON_CH[i] : '？'}</span><b>${own ? w.name : '未解锁'}</b><small>${own ? `伤害 ${w.dmg} · 距离 ${w.reach.toFixed(1)}${w.stun ? ' · 眩晕' : ''}` : ''}</small></button>`;
    }).join('')}</div>`;
  }

  garageRider() {
    const s = this.save;
    const sw = (list, key) => list.map((c, i) => `<button class="sw${s.rider[key] === i ? ' on' : ''}" data-${key}="${i}" style="--c:${hexCss(c)}" aria-label="颜色 ${i + 1}"></button>`).join('');
    return `<h4>皮衣</h4><div class="sw-row">${sw(JACKET_COLORS, 'jacket')}</div><h4>头盔</h4><div class="sw-row">${sw(HELMET_COLORS, 'helmet')}</div>`;
  }

  bindGarage() {
    const g = this.game;
    const s = this.save;
    this.on('[data-pick]', (el) => { this.garagePick = Number(el.dataset.pick); g.previewBike(this.garagePick); this.garage(); });
    this.on('[data-use]', (el) => { s.bike = Number(el.dataset.use); g.persist(); g.previewBike(s.bike); this.garage(); });
    this.on('[data-buy]', (el) => {
      const i = Number(el.dataset.buy);
      if (s.money < BIKES[i].price) return;
      s.money -= BIKES[i].price;
      s.owned[i] = true;
      s.bike = i;
      g.audio.play('buy');
      g.checkAchievements();
      g.persist();
      g.toast(`买下 ${BIKES[i].name}`);
      this.garage();
    });
    this.on('[data-up]', (el) => {
      const up = upgradesOf(s, s.bike);
      const lv = up[el.dataset.up] || 0;
      const cost = upgradeCost(s.bike, lv);
      if (lv >= 3 || s.money < cost) return;
      s.money -= cost;
      up[el.dataset.up] = lv + 1;
      g.audio.play('buy');
      g.checkAchievements();
      g.persist();
      this.garage();
    });
    this.on('[data-sk]', (el) => {
      const k = SKILLS.find((x) => x.id === el.dataset.sk);
      const l = s.skills[k.id] || 0;
      if (s.sp < 1 || l >= k.max) return;
      s.sp -= 1;
      s.skills[k.id] = l + 1;
      g.audio.play('perfect');
      g.persist();
      this.garage();
    });
    this.on('[data-arm]', (el) => {
      s.arm = Number(el.dataset.arm);
      g.persist();
      if (g.showroom.model && g.showroom.model.rider) g.showroom.model.rider.setWeapon(s.arm);
      this.garage();
    });
    for (const key of ['jacket', 'helmet']) this.on(`[data-${key}]`, (el) => { s.rider[key] = Number(el.dataset[key]); g.persist(); g.previewBike(s.bike); this.garage(); });
  }

  // ---------------------------------------------------------------- 设置

  settings(inRace = false) {
    const st = this.save.settings;
    const seg = (key, opts) => `<div class="seg" data-seg="${key}">${opts.map(([v, n]) => `<button class="${st[key] === v ? 'on' : ''}" data-v="${v}">${n}</button>`).join('')}</div>`;
    const onoff = [[true, '开'], [false, '关']];
    this.panel('panel-settings', `
      <header class="ph"><h2>设置</h2></header>
      <div class="sets">
        <label class="set"><span>音乐</span><input type="range" min="0" max="1" step="0.05" value="${st.music}" data-set="music"></label>
        <label class="set"><span>音效</span><input type="range" min="0" max="1" step="0.05" value="${st.sfx}" data-set="sfx"></label>
        <div class="set"><span>画质</span>${seg('quality', [['high', '高'], ['medium', '中'], ['low', '低']])}</div>
        <div class="set"><span>视角</span>${seg('camera', [[0, '追尾'], [1, '远景'], [2, '车手']])}</div>
        <div class="set"><span>击倒特写</span>${seg('kocam', onoff)}</div>
        <div class="set"><span>镜头震动</span>${seg('shake', onoff)}</div>
        <div class="set"><span>车手名牌</span>${seg('names', onoff)}</div>
        ${inRace ? '' : '<div class="set"><span>存档</span><button class="btn sm ghost" data-reset>重置全部进度</button></div>'}
      </div>
      <p class="dim">草地和路边布景的密度在下一场比赛生效。</p>
      <div class="actions"><button class="btn" data-back>完成</button></div>`);
    for (const el of this.root.querySelectorAll('[data-set]')) el.addEventListener('input', () => { st[el.dataset.set] = Number(el.value); this.game.applySettings(); });
    for (const sg of this.root.querySelectorAll('[data-seg]')) for (const b of sg.querySelectorAll('button')) {
      b.addEventListener('click', () => {
        const key = sg.dataset.seg;
        let v = b.dataset.v;
        if (key === 'camera') v = Number(v);
        if (v === 'true' || v === 'false') v = v === 'true';
        st[key] = v;
        this.game.applySettings();
        this.settings(inRace);
      });
    }
    this.on('[data-reset]', (el) => {
      if (el.dataset.confirm) { this.game.resetProgress(); return; }
      el.dataset.confirm = '1';
      el.textContent = '再点一次确认';
    });
    this.on('[data-back]', () => (inRace ? this.game.showPause() : this.game.go('title')));
  }

  // ---------------------------------------------------------------- 战绩

  records() {
    const s = this.save;
    const st = s.stats;
    const total = Object.values(s.story.stars).reduce((a, b) => a + b, 0);
    this.panel('panel-records', `
      <header class="ph"><h2>战绩</h2></header>
      <div class="kv wrap">${[['剧情星数', `${total} / ${MISSIONS.length * 3}`], ['比赛', st.races], ['冠军', st.wins], ['击倒', st.kos], ['击倒警察', st.copKos], ['被捕', st.busts], ['报废', st.wrecks], ['夺械', st.steals], ['最高连击', st.maxCombo], ['最长飞跃', `${st.maxAir.toFixed(1)}s`], ['险过', st.nearMiss], ['累计奖金', money(st.earned)], ['总里程', `${(st.distance / 1000).toFixed(1)} km`]].map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>
      <h4>成就 ${Object.keys(s.ach).length} / ${ACHIEVEMENTS.length}</h4>
      <div class="ac-grid">${ACHIEVEMENTS.map((a) => `<div class="ac${s.ach[a.id] ? ' on' : ''}"><b>${a.name}</b><small>${a.desc}</small></div>`).join('')}</div>
      <div class="actions"><button class="btn ghost" data-back>返回</button></div>`);
    this.on('[data-back]', () => this.game.go('title'));
  }

  help() {
    this.panel('panel-help', `
      <header class="ph"><h2>操作</h2></header>
      <div class="hp-grid">
        <div><h4>骑车</h4><p><kbd>W</kbd> 油门　<kbd>S</kbd> 刹车</p><p><kbd>A</kbd><kbd>D</kbd> 转向</p><p><kbd>Shift</kbd> 氮气</p></div>
        <div><h4>打架</h4><p><kbd>空格</kbd> 挥击，按住蓄力重击</p><p><kbd>X</kbd> 踢腿，把人踹进车流</p><p><kbd>Q</kbd> 怒气满时暴走</p></div>
        <div><h4>空中</h4><p>按住 <kbd>S</kbd> 后空翻</p><p>按住 <kbd>X</kbd> 横滚</p><p>松手自动回正再落地</p></div>
        <div><h4>其他</h4><p><kbd>C</kbd> 视角　<kbd>M</kbd> 静音</p><p><kbd>P</kbd> 暂停</p><p>手柄：RT 油门 · LT 刹车 · X 打 · B 踢 · RB 氮气 · LB 暴走</p></div>
      </div>
      <ul class="hp-tips"><li>对手头顶亮 <b class="rd">!</b> 时抢先打中，就是反击，能夺走他的武器。</li><li>打人、险过来车、空翻都攒怒气。暴走时世界变慢，你不变。</li><li>跟在别人车尾有尾流，跑得更快，氮气也回得更快。</li><li>把人踹向护栏、电线杆和对面的车，奖金多一半。</li><li>打警察会涨通缉。倒地时被他追上，就是被捕。</li></ul>
      <div class="actions"><button class="btn" data-back>明白</button></div>`);
    this.on('[data-back]', () => this.game.go('title'));
  }

  pause() {
    const r = this.game.race;
    const m = r && r.def.mission;
    this.panel('panel-pause', `
      <header class="ph center"><h2>暂停</h2>${m ? `<p class="dim">${m.goal}</p>` : ''}</header>
      <div class="pz"><button class="btn big" data-resume>继续</button>${r && r.def.endless ? '' : '<button class="btn ghost" data-restart>重新开始</button>'}<button class="btn ghost" data-settings>设置</button><button class="btn ghost" data-quit>放弃</button></div>`);
    this.on('[data-resume]', () => this.game.togglePause(false));
    this.on('[data-restart]', () => this.game.retry());
    this.on('[data-settings]', () => this.settings(true));
    this.on('[data-quit]', () => this.game.quitRace());
  }
}
