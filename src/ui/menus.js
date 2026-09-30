import {
  BIKES, THEMES, LEVELS, MAX_LEVEL, UPGRADES, ACHIEVEMENTS, JACKET_COLORS, HELMET_COLORS, WEAPONS,
  upgradeCost, bikeStats, trackDef,
} from '../data.js';
import { upgradesOf, resultKey, levelCleared } from '../save.js';
import { formatTime, money, hexCss } from '../core/util.js';

// 所有菜单界面的 HTML 渲染 + 事件绑定。game 提供状态与动作。

export class Menus {
  constructor(root, game) {
    this.root = root;
    this.game = game;
    this.garageTab = 'bikes';
    this.garagePick = null;
    this.careerLevel = null;
    this.careerTheme = 0;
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

  panel(cls, html) {
    this.root.innerHTML = `<section class="panel ${cls}">${html}</section>`;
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
    this.root.innerHTML = `
      <div class="title-screen">
        <div class="logo">
          <h1><span>暴力</span><span>摩托</span></h1>
          <p class="logo-sub">ROAD RASH <b>3D</b> · REMASTERED</p>
        </div>
        <nav class="main-menu">
          <button class="menu-btn primary" data-go="career"><b>生涯模式</b><small>5 个等级 × 5 条赛道，前三名晋级</small></button>
          <button class="menu-btn" data-go="quick"><b>快速比赛</b><small>随机一条已解锁赛道</small></button>
          <button class="menu-btn" data-go="garage"><b>车库</b><small>购车 · 改装 · 车手外观</small></button>
          <button class="menu-btn" data-go="records"><b>战绩与成就</b><small>${Object.keys(s.ach).length} / ${ACHIEVEMENTS.length}</small></button>
          <button class="menu-btn" data-go="settings"><b>设置</b><small>音量 · 画质 · 视角</small></button>
          <button class="menu-btn" data-go="help"><b>操作说明</b><small>键盘 / 手柄 / 触屏</small></button>
        </nav>
        <div class="profile-card">
          <div><small>资金</small><b>${money(s.money)}</b></div>
          <div><small>座驾</small><b>${bike.name}</b></div>
          <div><small>等级</small><b>${s.maxLevel} / ${MAX_LEVEL}</b></div>
          <div><small>胜场</small><b>${s.stats.wins}</b></div>
        </div>
        <p class="title-foot">Enter 开始 · M 静音 · 支持手柄与触屏</p>
      </div>`;
    this.root.hidden = false;
    this.on('[data-go]', (el) => this.game.go(el.dataset.go));
  }

  // ---------------------------------------------------------------- 生涯

  career() {
    const s = this.save;
    if (this.careerLevel == null) this.careerLevel = s.lastLevel || s.maxLevel;
    const L = this.careerLevel;
    const tabs = LEVELS.map((lv) => {
      const locked = lv.n > s.maxLevel;
      const cleared = levelCleared(s, lv.n);
      return `<button class="lv-tab${lv.n === L ? ' on' : ''}${locked ? ' locked' : ''}" data-lv="${lv.n}" ${locked ? 'disabled' : ''}>
        <b>${locked ? '🔒' : lv.n}</b><small>${lv.name}</small>${cleared ? '<i>✔</i>' : ''}</button>`;
    }).join('');
    const cards = THEMES.map((th, i) => {
      const r = s.results[resultKey(L, i)];
      const def = trackDef(L, i);
      const q = r && r.rank <= 3;
      return `<button class="track-card theme-${th.id}${i === this.careerTheme ? ' on' : ''}" data-theme="${i}">
        <span class="tc-icon">${th.icon}</span>
        <b>${th.name}</b><em>${th.en}</em>
        <small>${(def.length / 1000).toFixed(1)} km · ${def.cops ? '有警察' : '无警察'}${def.theme.night ? ' · 夜间' : ''}${def.theme.weather === 'snow' ? ' · 雪' : ''}</small>
        <span class="tc-res ${q ? 'ok' : r ? 'bad' : ''}">${r ? `最佳 第${r.rank}名${r.time ? ' · ' + formatTime(r.time) : ''}` : '未参赛'}</span>
        ${q ? '<i class="tc-check">✔ 已晋级</i>' : ''}
      </button>`;
    }).join('');
    const th = THEMES[this.careerTheme];
    const def = trackDef(L, this.careerTheme);
    const done = THEMES.filter((_, i) => { const r = s.results[resultKey(L, i)]; return r && r.rank <= 3; }).length;
    this.panel('panel-career', `
      <header class="panel-head"><h2>生涯模式</h2><span class="money">${money(s.money)}</span></header>
      <div class="lv-tabs">${tabs}</div>
      <p class="lv-note">第 ${L} 级 · ${LEVELS[L - 1].name}：已晋级 <b>${done}/5</b> 条赛道。${L < MAX_LEVEL ? '全部进入前三名即可解锁下一级。' : '全部夺得前三即为传奇！'}</p>
      <div class="track-grid">${cards}</div>
      <div class="track-detail">
        <div><b>${th.icon} ${th.name}</b><p>${th.desc}</p></div>
        <div class="prize-list">奖金 <span>🥇 ${money(def.prize[1])}</span><span>🥈 ${money(def.prize[2])}</span><span>🥉 ${money(def.prize[3])}</span><span>击倒 ${money(def.koBonus)}/人</span></div>
      </div>
      <div class="actions">
        <button class="btn primary big" data-start>出发 ▶</button>
        <button class="btn" data-back>返回</button>
      </div>`);
    this.on('[data-lv]', (el) => { this.careerLevel = Number(el.dataset.lv); this.career(); });
    this.on('[data-theme]', (el) => { this.careerTheme = Number(el.dataset.theme); this.game.previewTheme(this.careerTheme); this.career(); });
    this.on('[data-start]', () => this.game.prepareRace(L, this.careerTheme));
    this.on('[data-back]', () => this.game.go('title'));
  }

  // ---------------------------------------------------------------- 发车前

  prerace(race) {
    const def = race.def;
    const rows = race.rivals.map((r) => {
      const w = WEAPONS[r.weapon];
      const taunt = r.def.taunts[Math.floor(Math.random() * r.def.taunts.length)];
      const grudge = this.save.grudges[r.name] || 0;
      return `<div class="rival-row" style="--c:${hexCss(r.color)}">
        <i class="rv-dot"></i><b>${r.name}</b>
        <span class="rv-meta">${'★'.repeat(Math.round(r.skill * 5))}<em>${w.icon} ${w.name}</em>${grudge >= 2 ? '<em class="grudge">记仇</em>' : ''}</span>
        <q>${taunt}</q>
      </div>`;
    }).join('');
    const st = race.player.stats;
    this.panel('panel-prerace', `
      <header class="panel-head"><h2>${def.theme.icon} ${def.theme.name}</h2><span class="sub">第 ${def.level} 级 · ${(def.length / 1000).toFixed(1)} km · ${def.cops ? '警察巡逻' : '无警察'}</span></header>
      <div class="prerace-body">
        <div class="lineup"><h3>今日对手</h3>${rows}</div>
        <div class="prerace-side">
          <h3>你的座驾</h3>
          <p class="pr-bike"><b>${st.name}</b> <i>${st.klass}</i></p>
          <div class="mini-stats">
            <span>极速 <b>${Math.round(st.maxSpeed * 3.6)}</b></span>
            <span>操控 <b>${st.handling.toFixed(1)}</b></span>
            <span>车重 <b>${st.weight.toFixed(2)}</b></span>
          </div>
          <h3>小贴士</h3>
          <ul class="tips">
            <li>对手名牌出现 <b class="warnc">!</b> 表示正在蓄力 —— 抢先出手可<b>反击夺械</b>。</li>
            <li>按住攻击键蓄力，松开打出<b>重击</b>；踢腿可把人踹进车流/护栏。</li>
            <li>紧跟他人车尾吃<b>尾流</b>，险过对向来车、飞坡都能攒氮气和奖金。</li>
            <li>倒地时别让警察靠近，否则<b>当场被捕</b>。</li>
          </ul>
        </div>
      </div>
      <div class="actions">
        <button class="btn primary big" data-go>开始比赛 ▶</button>
        <button class="btn" data-back>返回</button>
      </div>`);
    this.on('[data-go]', () => this.game.beginRace());
    this.on('[data-back]', () => this.game.cancelRace());
  }

  // ---------------------------------------------------------------- 结算

  results(sum, extra) {
    const st = sum.stats;
    const titles = {
      finished: sum.rank === 1 ? '🏆 冠 军' : sum.rank <= 3 ? `第 ${sum.rank} 名 · 晋级！` : `第 ${sum.rank} 名`,
      busted: '🚨 被 捕', wrecked: '💥 摩托报废', dnf: '⌛ 未能完赛', quit: '已退出',
    };
    const lines = [];
    if (sum.prize) lines.push(['名次奖金', sum.prize]);
    if (sum.ko) lines.push(['击倒奖金', sum.ko]);
    if (sum.stunt) lines.push(['特技奖金', sum.stunt]);
    if (sum.pickup) lines.push(['捡到现金', sum.pickup]);
    if (extra.repair) lines.push(['维修费', -extra.repair]);
    if (extra.fine) lines.push(['罚款', -extra.fine]);
    if (extra.tow) lines.push(['拖车费', -extra.tow]);
    const total = lines.reduce((a, [, v]) => a + v, 0);
    const rows = sum.standings.map((e, i) => `
      <div class="res-row${e.player ? ' me' : ''}" style="--c:${hexCss(e.color)}"><span class="pos">${i + 1}</span><i class="rv-dot"></i><span class="nm">${e.name}</span><span class="tm">${e.ft != null ? formatTime(e.ft) : '未完赛'}</span></div>`).join('');
    const stars = sum.status === 'finished' ? (sum.rank === 1 ? 3 : sum.rank <= 3 ? 2 : 1) : 0;
    this.panel(`panel-results status-${sum.status}`, `
      <header class="panel-head center"><h2>${titles[sum.status]}</h2>
        ${sum.status === 'finished' ? `<div class="stars">${'★'.repeat(stars)}<span>${'★'.repeat(3 - stars)}</span></div>` : ''}
      </header>
      <div class="results-body">
        <div class="res-left">
          <div class="money-lines">
            ${lines.map(([k, v]) => `<div class="ml"><span>${k}</span><b class="${v < 0 ? 'neg' : ''}">${v < 0 ? '-' : '+'}${money(Math.abs(v))}</b></div>`).join('')}
            <div class="ml total"><span>本场合计</span><b class="${total < 0 ? 'neg' : ''}">${total < 0 ? '-' : '+'}${money(Math.abs(total))}</b></div>
            <div class="ml"><span>当前资金</span><b>${money(this.save.money)}</b></div>
          </div>
          <div class="race-stats">
            <span>击倒 <b>${st.kos}</b></span><span>最高连击 <b>${st.comboBest}</b></span>
            <span>最长飞跃 <b>${st.maxAir.toFixed(1)}s</b></span><span>险过 <b>${st.nearMiss}</b></span><span>夺械 <b>${st.steals}</b></span>
          </div>
          ${extra.notes.map((n) => `<p class="note ${n.cls || ''}">${n.text}</p>`).join('')}
        </div>
        <div class="res-table">${rows}</div>
      </div>
      <div class="actions">
        <button class="btn primary big" data-next>${extra.nextLabel || '继续'}</button>
        <button class="btn" data-retry>重赛</button>
        <button class="btn" data-garage>车库</button>
      </div>`);
    this.on('[data-next]', () => this.game.afterResults());
    this.on('[data-retry]', () => this.game.retry());
    this.on('[data-garage]', () => this.game.go('garage'));
  }

  // ---------------------------------------------------------------- 车库

  garage() {
    const s = this.save;
    if (this.garagePick == null) this.garagePick = s.bike;
    const tabs = [['bikes', '摩托'], ['tune', '改装'], ['rider', '车手']].map(([id, n]) => `<button class="g-tab${this.garageTab === id ? ' on' : ''}" data-tab="${id}">${n}</button>`).join('');
    let body = '';
    if (this.garageTab === 'bikes') body = this.garageBikes();
    else if (this.garageTab === 'tune') body = this.garageTune();
    else body = this.garageRider();
    this.panel('panel-garage', `
      <header class="panel-head"><h2>车库</h2><span class="money">${money(s.money)}</span></header>
      <div class="g-tabs">${tabs}</div>
      ${body}
      <div class="actions"><button class="btn" data-back>返回</button></div>`);
    this.on('[data-tab]', (el) => { this.garageTab = el.dataset.tab; this.garagePick = s.bike; this.game.previewBike(s.bike); this.garage(); });
    this.on('[data-back]', () => this.game.go('title'));
    this.bindGarage();
  }

  statBars(st) {
    const bar = (label, v, max, cls = '') => `<div class="sbar"><label>${label}</label><div class="bar"><i class="${cls}" style="width:${Math.min(100, (v / max) * 100)}%"></i></div></div>`;
    return `${bar('极速', st.maxSpeed, 76)}${bar('加速', st.accel, 30)}${bar('操控', st.handling, 17)}${bar('车重', st.weight, 1.8, 'wt')}${bar('车况', st.armor, 1.9, 'hp')}${bar('氮气', st.nitro, 2.1, 'nitro')}${bar('越野', st.offroad, 1, 'off')}`;
  }

  garageBikes() {
    const s = this.save;
    const pick = this.garagePick;
    const list = BIKES.map((b, i) => `
      <button class="bike-item${i === pick ? ' on' : ''}${s.bike === i ? ' using' : ''}" data-pick="${i}" style="--c:${hexCss(b.color)}">
        <i class="swatch"></i><b>${b.name}</b><small>${b.klass}</small>
        <span>${s.owned[i] ? (s.bike === i ? '使用中' : '已拥有') : money(b.price)}</span>
      </button>`).join('');
    const b = BIKES[pick];
    const st = bikeStats(pick, s.owned[pick] ? upgradesOf(s, pick) : {});
    let btn;
    if (s.bike === pick) btn = '<button class="btn" disabled>使用中</button>';
    else if (s.owned[pick]) btn = `<button class="btn primary" data-use="${pick}">使用这辆</button>`;
    else btn = `<button class="btn primary" data-buy="${pick}" ${s.money < b.price ? 'disabled' : ''}>购买 ${money(b.price)}</button>`;
    return `<div class="garage-body">
      <div class="bike-list">${list}</div>
      <div class="bike-info">
        <h3>${b.name} <i class="klass">${b.klass}</i></h3>
        <p class="desc">${b.desc}</p>
        <div class="stat-bars">${this.statBars(st)}</div>
        <p class="top-speed">极速 <b>${Math.round(st.maxSpeed * 3.6)}</b> km/h</p>
        ${btn}
        ${!s.owned[pick] && s.money < b.price ? `<p class="need">还差 ${money(b.price - s.money)}</p>` : ''}
      </div>
    </div>`;
  }

  garageTune() {
    const s = this.save;
    const i = s.bike;
    const up = upgradesOf(s, i);
    const st = bikeStats(i, up);
    const rows = UPGRADES.map((u) => {
      const lv = up[u.id] || 0;
      const cost = lv < 3 ? upgradeCost(i, lv) : 0;
      return `<div class="tune-row">
        <span class="tu-icon">${u.icon}</span>
        <div class="tu-main"><b>${u.name}</b><small>${u.desc}</small>
          <div class="pips">${[0, 1, 2].map((k) => `<i class="${k < lv ? 'on' : ''}"></i>`).join('')}</div></div>
        ${lv < 3 ? `<button class="btn primary" data-up="${u.id}" ${s.money < cost ? 'disabled' : ''}>升级 ${money(cost)}</button>` : '<button class="btn" disabled>已满级</button>'}
      </div>`;
    }).join('');
    return `<div class="garage-body">
      <div class="tune-list"><h3>${BIKES[i].name} 改装</h3>${rows}</div>
      <div class="bike-info"><h3>当前性能</h3><div class="stat-bars">${this.statBars(st)}</div><p class="top-speed">极速 <b>${Math.round(st.maxSpeed * 3.6)}</b> km/h</p></div>
    </div>`;
  }

  garageRider() {
    const s = this.save;
    const sw = (list, key) => list.map((c, i) => `<button class="color-sw${s.rider[key] === i ? ' on' : ''}" data-${key}="${i}" style="--c:${hexCss(c)}"></button>`).join('');
    return `<div class="garage-body single">
      <div class="rider-opts">
        <h3>夹克颜色</h3><div class="sw-row">${sw(JACKET_COLORS, 'jacket')}</div>
        <h3>头盔颜色</h3><div class="sw-row">${sw(HELMET_COLORS, 'helmet')}</div>
        <p class="desc">外观即时预览，比赛中生效。</p>
      </div>
    </div>`;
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
      g.toast(`买下 ${BIKES[i].name}！`);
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
    this.on('[data-jacket]', (el) => { s.rider.jacket = Number(el.dataset.jacket); g.persist(); g.previewBike(s.bike); this.garage(); });
    this.on('[data-helmet]', (el) => { s.rider.helmet = Number(el.dataset.helmet); g.persist(); g.previewBike(s.bike); this.garage(); });
  }

  // ---------------------------------------------------------------- 设置

  settings(inRace = false) {
    const st = this.save.settings;
    const html = `
      <header class="panel-head"><h2>设置</h2></header>
      <div class="settings">
        <label class="set-row"><span>音乐音量</span><input type="range" min="0" max="1" step="0.05" value="${st.music}" data-set="music"></label>
        <label class="set-row"><span>音效音量</span><input type="range" min="0" max="1" step="0.05" value="${st.sfx}" data-set="sfx"></label>
        <div class="set-row"><span>画质</span><div class="seg" data-seg="quality">${[['high', '高'], ['medium', '中'], ['low', '低']].map(([v, n]) => `<button class="${st.quality === v ? 'on' : ''}" data-v="${v}">${n}</button>`).join('')}</div></div>
        <div class="set-row"><span>视角 (C 切换)</span><div class="seg" data-seg="camera">${['追尾', '远景', '车手'].map((n, i) => `<button class="${st.camera === i ? 'on' : ''}" data-v="${i}">${n}</button>`).join('')}</div></div>
        <div class="set-row"><span>车手名牌</span><div class="seg" data-seg="names">${[[true, '显示'], [false, '隐藏']].map(([v, n]) => `<button class="${st.names === v ? 'on' : ''}" data-v="${v}">${n}</button>`).join('')}</div></div>
        <div class="set-row"><span>镜头震动</span><div class="seg" data-seg="shake">${[[true, '开'], [false, '关']].map(([v, n]) => `<button class="${st.shake === v ? 'on' : ''}" data-v="${v}">${n}</button>`).join('')}</div></div>
        ${inRace ? '' : '<div class="set-row danger"><span>存档</span><button class="btn danger" data-reset>重置全部进度</button></div>'}
      </div>
      <div class="actions"><button class="btn primary" data-back>${inRace ? '返回暂停菜单' : '返回'}</button></div>`;
    this.panel('panel-settings', html);
    for (const el of this.root.querySelectorAll('[data-set]')) {
      el.addEventListener('input', () => {
        st[el.dataset.set] = Number(el.value);
        this.game.applySettings();
      });
    }
    for (const seg of this.root.querySelectorAll('[data-seg]')) {
      for (const b of seg.querySelectorAll('button')) {
        b.addEventListener('click', () => {
          const key = seg.dataset.seg;
          let v = b.dataset.v;
          if (key === 'camera') v = Number(v);
          if (key === 'names' || key === 'shake') v = v === 'true';
          st[key] = v;
          this.game.applySettings();
          this.settings(inRace);
        });
      }
    }
    this.on('[data-reset]', (el) => {
      if (el.dataset.confirm) {
        this.game.resetProgress();
        return;
      }
      el.dataset.confirm = '1';
      el.textContent = '再点一次确认重置';
    });
    this.on('[data-back]', () => (inRace ? this.game.showPause() : this.game.go('title')));
  }

  // ---------------------------------------------------------------- 战绩

  records() {
    const s = this.save;
    const st = s.stats;
    const ach = ACHIEVEMENTS.map((a) => `<div class="ach${s.ach[a.id] ? ' on' : ''}"><i>${s.ach[a.id] ? '🏅' : '🔒'}</i><b>${a.name}</b><small>${a.desc}</small></div>`).join('');
    this.panel('panel-records', `
      <header class="panel-head"><h2>战绩与成就</h2></header>
      <div class="records-stats">
        ${[['比赛', st.races], ['冠军', st.wins], ['领奖台', st.podiums], ['击倒', st.kos], ['击倒警察', st.copKos], ['被捕', st.busts], ['报废', st.wrecks], ['夺械', st.steals], ['最高连击', st.maxCombo], ['最长飞跃', `${st.maxAir.toFixed(1)}s`], ['险过', st.nearMiss], ['累计奖金', money(st.earned)], ['总里程', `${(st.distance / 1000).toFixed(1)} km`]].map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}
      </div>
      <h3 class="ach-title">成就 ${Object.keys(s.ach).length} / ${ACHIEVEMENTS.length}</h3>
      <div class="ach-grid">${ach}</div>
      <div class="actions"><button class="btn" data-back>返回</button></div>`);
    this.on('[data-back]', () => this.game.go('title'));
  }

  help() {
    this.panel('panel-help', `
      <header class="panel-head"><h2>操作说明</h2></header>
      <div class="help-grid">
        <div><h3>驾驶</h3>
          <p><kbd>W</kbd><kbd>↑</kbd> 油门　<kbd>S</kbd><kbd>↓</kbd> 刹车</p>
          <p><kbd>A</kbd><kbd>D</kbd> / <kbd>←</kbd><kbd>→</kbd> 转向</p>
          <p><kbd>Shift</kbd> 氮气加速</p></div>
        <div><h3>战斗</h3>
          <p><kbd>Space</kbd> / <kbd>J</kbd> 挥拳 / 武器（自动朝最近的人）</p>
          <p>按住蓄力，松开 = <b>重击</b></p>
          <p><kbd>X</kbd> / <kbd>K</kbd> 踢腿（把人踹开）</p></div>
        <div><h3>其他</h3>
          <p><kbd>C</kbd> 切换视角　<kbd>P</kbd>/<kbd>Esc</kbd> 暂停　<kbd>M</kbd> 静音</p>
          <p>手柄：左摇杆转向 · RT 油门 · LT 刹车 · X 攻击 · B 踢 · RB 氮气 · Y 视角</p>
          <p>触屏：屏幕两侧虚拟按键</p></div>
        <div><h3>玩法要点</h3>
          <p>· 每级 5 条赛道全部进前三才能晋级；奖金可买车、改装。</p>
          <p>· 对手蓄力（名牌出现 <b class="warnc">!</b>）时抢先打中 = 反击夺械。</p>
          <p>· 把对手踹进车流/护栏/电线杆 = 环境击倒，奖金 ×1.5。</p>
          <p>· 攒尾流、险过、飞坡回充氮气；连击越高奖金倍率越高。</p>
          <p>· 殴打警察会提升通缉等级，招来更多警察；倒地被警察追上即被捕。</p>
          <p>· 车况会在赛后结算维修费，车况归零直接报废。</p></div>
      </div>
      <div class="actions"><button class="btn primary" data-back>明白了</button></div>`);
    this.on('[data-back]', () => this.game.go('title'));
  }

  pause() {
    this.panel('panel-pause', `
      <header class="panel-head center"><h2>暂停</h2></header>
      <div class="pause-btns">
        <button class="btn primary big" data-resume>继续比赛</button>
        <button class="btn" data-restart>重新开始</button>
        <button class="btn" data-settings>设置</button>
        <button class="btn danger" data-quit>放弃比赛</button>
      </div>`);
    this.on('[data-resume]', () => this.game.togglePause(false));
    this.on('[data-restart]', () => this.game.retry());
    this.on('[data-settings]', () => this.settings(true));
    this.on('[data-quit]', () => this.game.quitRace());
  }
}
