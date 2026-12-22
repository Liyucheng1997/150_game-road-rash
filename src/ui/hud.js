import * as THREE from 'three';
import { WEAPONS } from '../data.js';
import { WEAPON_CH, burst } from './glyph.js';
import { clamp, formatTime, hexCss } from '../core/util.js';

// 比赛 HUD：名次、计时、小地图、转速表、体力/车况/氮气、武器、连击、事件流、名牌、后方雷达、通缉星级

const tmp = new THREE.Vector3();

export class Hud {
  constructor(root, camera) {
    this.camera = camera;
    this.root = root;
    root.innerHTML = `
      <div class="hud-vignette" data-vig></div>
      <div class="hud-speedlines" data-lines></div>
      <div class="hud-labels" data-labels></div>
      <div class="hud-top-left">
        <div class="hud-rank"><b data-rank>8</b><sup data-rank-suf>th</sup><small>/ 8</small></div>
        <div class="hud-qual" data-qual></div>
        <div class="hud-obj" data-obj><small></small><b></b><em></em><i class="ob-bar"><u></u></i></div>
      </div>
      <div class="hud-boss" data-boss><b data-boss-n></b><div class="bs-bar"><i data-boss-hp></i></div><span class="bs-pips" data-boss-p></span></div>
      <div class="hud-radio" data-radio><img alt=""><div><b></b><p></p></div></div>
      <div class="hud-pows" data-pows></div>
      <div class="hud-ko" data-ko><b>K.O.</b><small></small></div>
      <div class="hud-rage-in" data-ragein><b>暴走</b></div>
      <div class="hud-rage-frame" data-ragef></div>
      <div class="hud-top-center">
        <div class="hud-time" data-time>0:00.0</div>
        <div class="hud-track" data-track></div>
        <div class="hud-stars" data-stars></div>
      </div>
      <div class="hud-map"><canvas data-map width="170" height="170"></canvas><div class="hud-dist" data-dist></div></div>
      <div class="hud-feed" data-feed></div>
      <div class="hud-combo" data-combo><b data-combo-n>0</b><small>连击</small><em data-combo-x></em></div>
      <div class="hud-banner" data-banner></div>
      <div class="hud-count" data-count></div>
      <div class="hud-lights" data-lights><i></i><i></i><i></i></div>
      <div class="hud-launch" data-launch><div class="launch-bar"><i data-launch-fill></i><span class="launch-zone"></span></div><small>按住油门，GO 时指针在绿区 = 完美起步</small></div>
      <div class="hud-bottom-left">
        <div class="hud-weapon"><span class="w-icon stamp" data-w-icon>拳</span><span class="w-name" data-w-name>拳头</span><span class="charge" data-charge><i></i></span></div>
        <div class="bar-row"><label>体力</label><div class="bar"><i class="st" data-stamina></i></div></div>
        <div class="bar-row"><label>车况</label><div class="bar"><i class="hp" data-hp></i></div></div>
        <div class="bar-row"><label>氮气</label><div class="bar"><i class="nitro" data-nitro></i></div><em class="draft" data-draft>尾流</em></div>
        <div class="bar-row"><label>怒气</label><div class="bar"><i class="rage" data-rage></i></div><em class="ragek" data-ragek>Q 暴走</em></div>
      </div>
      <div class="hud-tach"><canvas data-tach width="220" height="220"></canvas></div>
      <div class="hud-radar left" data-radar-l><span>◀</span><b></b></div>
      <div class="hud-radar right" data-radar-r><b></b><span>▶</span></div>
    `;
    const q = (s) => root.querySelector(s);
    this.el = {
      vig: q('[data-vig]'), lines: q('[data-lines]'), labels: q('[data-labels]'), rank: q('[data-rank]'), rankSuf: q('[data-rank-suf]'), qual: q('[data-qual]'),
      time: q('[data-time]'), track: q('[data-track]'), stars: q('[data-stars]'), map: q('[data-map]'), dist: q('[data-dist]'), feed: q('[data-feed]'),
      combo: q('[data-combo]'), comboN: q('[data-combo-n]'), comboX: q('[data-combo-x]'), banner: q('[data-banner]'), count: q('[data-count]'),
      lights: q('[data-lights]'), launch: q('[data-launch]'), launchFill: q('[data-launch-fill]'),
      wIcon: q('[data-w-icon]'), wName: q('[data-w-name]'), charge: q('[data-charge]'),
      stamina: q('[data-stamina]'), hp: q('[data-hp]'), nitro: q('[data-nitro]'), draft: q('[data-draft]'), tach: q('[data-tach]'),
      obj: q('[data-obj]'), boss: q('[data-boss]'), bossN: q('[data-boss-n]'), bossHp: q('[data-boss-hp]'), bossP: q('[data-boss-p]'), radio: q('[data-radio]'), pows: q('[data-pows]'), ko: q('[data-ko]'), rageIn: q('[data-ragein]'), rageF: q('[data-ragef]'), rage: q('[data-rage]'), rageK: q('[data-ragek]'),
      radarL: q('[data-radar-l]'), radarR: q('[data-radar-r]'),
    };
    this.tachCtx = this.el.tach.getContext('2d');
    this.mapCtx = this.el.map.getContext('2d');
    this.labels = new Map();
    this.lastCombo = 0;
    this.names = true;
  }

  show(on) {
    this.root.hidden = !on;
    if (!on) this.clearLabels();
  }

  // ---------------------------------------------------------------- 比赛开始时

  setup(race) {
    this.race = race;
    const def = race.def;
    this.el.track.textContent = def.mission ? `${def.mission.name} · ${def.theme.name}` : `${def.theme.name} · 第 ${def.level} 级`;
    const plain = !def.mission || def.mission.type === 'race' || def.mission.type === 'duel';
    this.el.rank.parentElement.style.display = plain ? '' : 'none';
    this.el.qual.style.display = def.mission ? 'none' : '';
    this.total = race.rivals.length + 1;
    this.el.rank.parentElement.querySelector('small').textContent = `/ ${this.total}`;
    this.el.boss.classList.remove('on');
    this.el.radio.classList.remove('on');
    for (const k of ['rageF', 'rageIn', 'ko']) this.el[k].classList.remove('on');
    this.el.pows.innerHTML = '';
    this.el.feed.innerHTML = '';
    this.el.banner.className = 'hud-banner';
    this.el.count.className = 'hud-count';
    this.el.lights.className = 'hud-lights on';
    this.el.launch.classList.add('on');
    this.el.lights.querySelectorAll('i').forEach((i) => { i.className = ''; });
    this.el.combo.classList.remove('on');
    this.buildMap(race.track);
    this.clearLabels();
  }

  buildMap(track) {
    const pts = track.mapPts;
    let minX = Infinity; let maxX = -Infinity; let minZ = Infinity; let maxZ = -Infinity;
    for (const [x, z] of pts) {
      minX = Math.min(minX, x); maxX = Math.max(maxX, x);
      minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
    }
    const W = 170;
    const pad = 14;
    const scale = Math.min((W - pad * 2) / (maxX - minX || 1), (W - pad * 2) / (maxZ - minZ || 1));
    const ox = (W - (maxX - minX) * scale) / 2;
    const oz = (W - (maxZ - minZ) * scale) / 2;
    this.mapTf = (x, z) => [ox + (x - minX) * scale, oz + (z - minZ) * scale];
    const off = document.createElement('canvas');
    off.width = W;
    off.height = W;
    const c = off.getContext('2d');
    c.lineJoin = 'round';
    c.lineCap = 'round';
    c.beginPath();
    pts.forEach(([x, z], i) => {
      const [px, pz] = this.mapTf(x, z);
      if (i === 0) c.moveTo(px, pz); else c.lineTo(px, pz);
    });
    c.strokeStyle = 'rgba(0,0,0,0.55)';
    c.lineWidth = 7;
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.lineWidth = 3;
    c.stroke();
    const [sx, sz] = this.mapTf(...pts[0]);
    const [fx, fz] = this.mapTf(...pts[pts.length - 1]);
    c.fillStyle = '#4dff7a';
    c.fillRect(sx - 3, sz - 3, 6, 6);
    c.fillStyle = '#ffffff';
    c.fillRect(fx - 4, fz - 4, 8, 8);
    c.fillStyle = '#16181c';
    c.fillRect(fx - 4, fz - 4, 4, 4);
    c.fillRect(fx, fz, 4, 4);
    for (const j of track.jumps) {
      const k = track.at(j.s);
      const [jx, jz] = this.mapTf(k.x, k.z);
      c.fillStyle = '#ffb020';
      c.beginPath();
      c.arc(jx, jz, 2.5, 0, Math.PI * 2);
      c.fill();
    }
    this.mapBase = off;
  }

  // ---------------------------------------------------------------- 事件

  feed(text, cls = 'info') {
    const d = document.createElement('div');
    d.className = `feed-item ${cls}`;
    d.textContent = text;
    this.el.feed.prepend(d);
    while (this.el.feed.children.length > 5) this.el.feed.lastChild.remove();
    setTimeout(() => d.classList.add('out'), 2300);
    setTimeout(() => d.remove(), 2800);
  }

  banner(text, cls = '') {
    this.el.banner.textContent = text;
    this.el.banner.className = `hud-banner on ${cls}`;
  }

  countdown(n) {
    const lights = this.el.lights.querySelectorAll('i');
    if (n > 0) {
      const idx = 3 - n;
      lights.forEach((l, i) => { l.className = i <= idx ? 'red' : ''; });
      this.el.count.textContent = String(n);
      this.el.count.className = 'hud-count on';
      void this.el.count.offsetWidth;
      this.el.count.className = 'hud-count on pop';
    } else {
      lights.forEach((l) => { l.className = 'green'; });
      this.el.count.textContent = 'GO!';
      this.el.count.className = 'hud-count on go pop';
      this.el.launch.classList.remove('on');
      setTimeout(() => {
        this.el.count.className = 'hud-count';
        this.el.lights.className = 'hud-lights';
      }, 1000);
    }
  }

  // ---------------------------------------------------------------- 漫画演出

  // 命中拟声爆炸框
  pow(pos, weapon, heavy, counter) {
    const words = { '-1': ['嘭！', '踹！'], 0: ['砰！', '啪！', '咚！'], 1: ['铛！', '哐！'], 2: ['哗！', '抽！'], 3: ['咔！', '梆！'], 4: ['滋！', '噼啪！'], 5: ['啪！', '梆！'], 6: ['铛！', '咔！'], 7: ['咣——！', '当！'], 8: ['唰！', '锵！'] }[weapon] || ['砰！'];
    tmp.copy(pos).project(this.camera);
    if (tmp.z > 1) return;
    const d = document.createElement('div');
    d.className = `pow${heavy ? ' heavy' : ''}${counter ? ' counter' : ''}`;
    d.innerHTML = `${burst(heavy ? 14 : 11)}<b>${counter ? '反击！' : words[Math.floor(Math.random() * words.length)]}</b>`;
    d.style.left = `${(tmp.x * 0.5 + 0.5) * 100}%`;
    d.style.top = `${(-tmp.y * 0.5 + 0.5) * 100 - 6}%`;
    d.style.setProperty('--r', `${(Math.random() * 34 - 17).toFixed(0)}deg`);
    this.el.pows.appendChild(d);
    while (this.el.pows.children.length > 5) this.el.pows.firstChild.remove();
    setTimeout(() => d.remove(), 620);
  }

  // 重播一次性动画，结束后摘掉类名，避免 HUD 隐藏再显示时重放
  replay(el, cls = 'on') {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    if (el !== this.el.radio) el.onanimationend = (e) => { if (e.target === el) el.classList.remove(cls); };
  }

  ko(env, r) {
    this.el.ko.querySelector('small').textContent = `${r.name}${env ? ' · 借刀击倒' : ''}`;
    this.replay(this.el.ko);
  }

  rageStart() {
    this.replay(this.el.rageIn);
    this.el.rageF.classList.add('on');
  }

  tele(r, name) {
    const l = this.labelFor(r);
    l.tele.textContent = name;
    this.replay(l.tele);
  }

  bossIntro(name) {
    this.banner(name, 'boss');
    setTimeout(() => { this.el.banner.className = 'hud-banner'; }, 1700);
  }

  radio(id, name, text) {
    const e = this.el.radio;
    e.querySelector('img').src = this.portrait ? this.portrait(id) : '';
    e.querySelector('b').textContent = name;
    e.querySelector('p').textContent = text;
    this.replay(e);
    clearTimeout(this.radioT);
    this.radioT = setTimeout(() => e.classList.remove('on'), 2600 + text.length * 95);
  }

  flash() {
    this.el.vig.classList.remove('hit');
    void this.el.vig.offsetWidth;
    this.el.vig.classList.add('hit');
  }

  say(racer, text) {
    const l = this.labelFor(racer);
    l.bubble.textContent = text;
    l.bubble.classList.add('on');
    clearTimeout(l.bubbleT);
    l.bubbleT = setTimeout(() => l.bubble.classList.remove('on'), 2600);
  }

  labelFor(r) {
    let l = this.labels.get(r);
    if (!l) {
      const el = document.createElement('div');
      el.className = `tag${r.kind === 'cop' ? ' cop' : ''}`;
      el.innerHTML = `<span class="tag-name"></span><span class="tag-warn">!</span><span class="tag-bubble"></span><span class="tag-tele"></span><i class="tag-hp"><b></b></i>`;
      el.querySelector('.tag-name').textContent = r.name;
      el.style.setProperty('--c', hexCss(r.color));
      this.el.labels.appendChild(el);
      l = { el, warn: el.querySelector('.tag-warn'), bubble: el.querySelector('.tag-bubble'), tele: el.querySelector('.tag-tele'), hp: el.querySelector('.tag-hp b') };
      this.labels.set(r, l);
    }
    return l;
  }

  removeLabel(r) {
    const l = this.labels.get(r);
    if (l) {
      l.el.remove();
      this.labels.delete(r);
    }
  }

  clearLabels() {
    for (const l of this.labels.values()) l.el.remove();
    this.labels.clear();
  }

  // ---------------------------------------------------------------- 每帧

  update(race, audio) {
    const p = race.player;
    const e = this.el;
    const rank = race.rank || 8;
    e.rank.textContent = String(rank);
    e.rankSuf.textContent = rank === 1 ? 'st' : rank === 2 ? 'nd' : rank === 3 ? 'rd' : 'th';
    e.rank.parentElement.classList.toggle('podium', rank <= 3);
    e.qual.textContent = rank <= 3 ? '晋级区' : `距第 3 名 ${Math.max(0, Math.round(this.gapToThird(race)))} 米`;
    e.qual.classList.toggle('ok', rank <= 3);
    e.time.textContent = formatTime(Math.max(0, race.state === 'countdown' ? 0 : p.finishTime ?? race.time));
    const left = Math.max(0, race.track.length - p.riderS);
    e.dist.textContent = `${(left / 1000).toFixed(2)} km`;
    e.stars.textContent = race.heat > 0.05 ? '通缉 ' + '★'.repeat(Math.ceil(race.heat)) + '☆'.repeat(3 - Math.ceil(race.heat)) : '';
    e.stars.classList.toggle('on', race.heat > 0.05);

    e.stamina.style.width = `${clamp((p.stamina / p.maxStamina) * 100, 0, 100)}%`;
    e.hp.style.width = `${clamp((p.hp / p.maxHp) * 100, 0, 100)}%`;
    e.hp.classList.toggle('low', p.hp / p.maxHp < 0.3);
    e.nitro.style.width = `${race.nitro}%`;
    e.nitro.classList.toggle('active', p.nitro);
    e.draft.classList.toggle('on', p.draft > 0.3);
    const w = WEAPONS[p.weapon];
    if (this.lastWeapon !== p.weapon) {
      this.lastWeapon = p.weapon;
      e.wIcon.textContent = WEAPON_CH[p.weapon] || '拳';
      e.wName.textContent = w.name;
      e.wIcon.parentElement.classList.remove('pop');
      void e.wIcon.offsetWidth;
      e.wIcon.parentElement.classList.add('pop');
    }
    const ch = race.charging ? clamp(race.chargeT / 0.32, 0, 1) : 0;
    e.charge.style.setProperty('--k', ch);
    e.charge.classList.toggle('on', race.charging && race.chargeT > 0.08);
    e.charge.classList.toggle('full', ch >= 1);

    // 怒气
    e.rage.style.width = `${race.rage}%`;
    const full = race.rage >= 100 && race.rageT <= 0;
    e.rage.classList.toggle('full', full);
    e.rageK.classList.toggle('on', full);
    e.rageF.classList.toggle('on', race.rageT > 0);
    // 任务目标
    const o = race.mission && race.mission.hud();
    e.obj.classList.toggle('on', !!o);
    if (o) {
      e.obj.children[0].textContent = o.t;
      e.obj.children[1].textContent = o.v;
      e.obj.children[2].textContent = o.sub || '';
      e.obj.children[3].style.display = o.bar != null ? '' : 'none';
      if (o.bar != null) e.obj.children[3].firstChild.style.width = `${clamp(o.bar, 0, 1) * 100}%`;
      e.obj.classList.toggle('ok', !!o.ok);
      e.obj.classList.toggle('danger', !!o.danger);
      e.obj.classList.toggle('warn', !!o.warn);
    }
    if (race.boss) {
      const b = race.boss;
      const m = race.mission.def;
      e.boss.classList.toggle('on', race.state !== 'countdown');
      e.bossN.textContent = b.name;
      e.bossHp.style.width = `${clamp(b.stamina / b.maxStamina, 0, 1) * 100}%`;
      const left = m.bossHp - race.mission.phase;
      if (this.bossLeft !== left) { this.bossLeft = left; e.bossP.innerHTML = Array.from({ length: m.bossHp }, (_, i) => `<i class="${i < left ? 'on' : ''}"></i>`).join(''); }
    }

    // 连击
    if (race.combo >= 2) {
      e.combo.classList.add('on');
      e.comboN.textContent = String(race.combo);
      e.comboX.textContent = `×${race.comboMult().toFixed(1)}`;
      e.combo.classList.toggle('hot', race.combo >= 6);
      if (race.combo !== this.lastCombo) {
        e.combo.classList.remove('pop');
        void e.combo.offsetWidth;
        e.combo.classList.add('pop');
      }
    } else e.combo.classList.remove('on');
    this.lastCombo = race.combo;

    // 起步转速条
    if (race.state === 'countdown') e.launchFill.style.width = `${clamp(race.rpmStart, 0, 1) * 100}%`;

    // 加速线 / 受伤暗角
    const sp = p.v / p.stats.maxSpeed;
    e.lines.style.opacity = String(clamp((sp - 0.6) / 0.5, 0, 1) * (p.nitro ? 1 : 0.5));
    e.lines.classList.toggle('nitro', p.nitro);
    e.vig.classList.toggle('low', p.hp / p.maxHp < 0.25 || p.stamina / p.maxStamina < 0.25);

    this.drawTach(p, audio, race);
    this.drawMap(race);
    this.updateLabels(race);
    this.updateRadar(race);
  }

  gapToThird(race) {
    const list = race.racers.filter((r) => r.kind === 'rival').map((r) => r.riderS).sort((a, b) => b - a);
    return list[2] != null ? list[2] - race.player.riderS : 0;
  }

  drawTach(p, audio, race) {
    const c = this.tachCtx;
    const W = 220;
    const cx = 110;
    const cy = 116;
    c.clearRect(0, 0, W, W);
    const a0 = Math.PI * 0.75;
    const a1 = Math.PI * 2.25;
    const rpm = audio && audio.rpm != null ? audio.rpm : clamp(p.v / p.stats.maxSpeed, 0, 1);
    // 底盘
    c.beginPath();
    c.arc(cx, cy, 96, 0, Math.PI * 2);
    c.fillStyle = 'rgba(8,10,16,0.62)';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = 'rgba(255,255,255,0.15)';
    c.stroke();
    // 红区
    c.beginPath();
    c.arc(cx, cy, 82, a0 + (a1 - a0) * 0.85, a1);
    c.strokeStyle = 'rgba(255,60,50,0.8)';
    c.lineWidth = 8;
    c.stroke();
    // 刻度
    for (let i = 0; i <= 12; i += 1) {
      const a = a0 + ((a1 - a0) * i) / 12;
      const r0 = i % 2 === 0 ? 70 : 76;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      c.lineTo(cx + Math.cos(a) * 86, cy + Math.sin(a) * 86);
      c.strokeStyle = i >= 11 ? '#ff5a4a' : 'rgba(255,255,255,0.75)';
      c.lineWidth = i % 2 === 0 ? 3 : 1.5;
      c.stroke();
    }
    // 氮气弧
    c.beginPath();
    c.arc(cx, cy, 94, a0, a0 + (a1 - a0) * (race.nitro / 100));
    c.strokeStyle = p.nitro ? '#9af3ff' : '#2fb6ff';
    c.lineWidth = 5;
    c.stroke();
    // 指针
    const a = a0 + (a1 - a0) * clamp(rpm, 0, 1.05);
    c.beginPath();
    c.moveTo(cx - Math.cos(a) * 12, cy - Math.sin(a) * 12);
    c.lineTo(cx + Math.cos(a) * 80, cy + Math.sin(a) * 80);
    c.strokeStyle = '#ff3b30';
    c.lineWidth = 4;
    c.lineCap = 'round';
    c.stroke();
    c.beginPath();
    c.arc(cx, cy, 8, 0, Math.PI * 2);
    c.fillStyle = '#e6e9ee';
    c.fill();
    // 速度 + 挡位
    c.fillStyle = '#ffffff';
    c.textAlign = 'center';
    c.font = 'italic 900 44px "Segoe UI", Impact, sans-serif';
    c.fillText(String(Math.round(p.v * 3.6)), cx, cy + 52);
    c.font = 'bold 12px "Segoe UI", sans-serif';
    c.fillStyle = 'rgba(255,255,255,0.7)';
    c.fillText('KM/H', cx, cy + 68);
    c.font = 'italic 900 22px "Segoe UI", sans-serif';
    c.fillStyle = p.nitro ? '#9af3ff' : '#ffd23d';
    c.fillText(p.nitro ? 'N₂O' : String(audio && audio.gear ? audio.gear : 1), cx, cy - 30);
  }

  drawMap(race) {
    const c = this.mapCtx;
    c.clearRect(0, 0, 170, 170);
    if (!this.mapBase) return;
    c.drawImage(this.mapBase, 0, 0);
    const k = {};
    for (const r of race.racers) {
      if (r.isPlayer) continue;
      race.track.at(Math.min(r.riderS, race.track.length), k);
      const [x, z] = this.mapTf(k.x, k.z);
      c.beginPath();
      c.arc(x, z, r.kind === 'cop' ? 3.5 : 3, 0, Math.PI * 2);
      c.fillStyle = r.kind === 'cop' ? (Math.floor(race.time * 6) % 2 ? '#ff3030' : '#3060ff') : hexCss(r.color);
      c.fill();
    }
    race.track.at(Math.min(race.player.riderS, race.track.length), k);
    const [px, pz] = this.mapTf(k.x, k.z);
    c.beginPath();
    c.arc(px, pz, 5, 0, Math.PI * 2);
    c.fillStyle = '#ffd23d';
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = '#16181c';
    c.stroke();
  }

  updateLabels(race) {
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    const view = race.track.view.s;
    for (const r of race.racers) {
      if (r.isPlayer) continue;
      const l = this.labelFor(r);
      const ds = r.riderS - view;
      if ((!this.names && !r.isBoss) || race.koCam || ds < -6 || ds > 150 || !r.mesh.visible) {
        l.el.style.display = 'none';
        continue;
      }
      if (r.mode === 'ride') tmp.copy(r.mesh.position).setY(r.mesh.position.y + 2.35);
      else tmp.copy(r.rider.root.position).setY(r.rider.root.position.y + 1.3);
      tmp.project(this.camera);
      if (tmp.z > 1) {
        l.el.style.display = 'none';
        continue;
      }
      l.el.style.display = 'block';
      l.el.style.transform = `translate(${((tmp.x * 0.5 + 0.5) * w).toFixed(1)}px, ${((-tmp.y * 0.5 + 0.5) * h).toFixed(1)}px) translate(-50%, -100%)`;
      l.el.style.opacity = String(clamp(1.35 - ds / 110, 0.25, 1));
      l.warn.classList.toggle('on', r.windup > 0.05 && r.windTarget === race.player);
      l.hp.style.width = `${clamp((r.stamina / r.maxStamina) * 100, 0, 100)}%`;
      l.el.classList.toggle('down', r.mode !== 'ride');
    }
  }

  // 后方来人提示
  updateRadar(race) {
    const p = race.player;
    let L = null;
    let R = null;
    for (const r of race.racers) {
      if (r.isPlayer || !r.riding) continue;
      const ds = r.s - p.s;
      if (ds < -2 && ds > -26) {
        if (r.x < p.x) { if (!L || ds > L.ds) L = { r, ds }; } else if (!R || ds > R.ds) R = { r, ds };
      }
    }
    for (const [el, o] of [[this.el.radarL, L], [this.el.radarR, R]]) {
      if (o && p.riding && race.state === 'racing') {
        el.classList.add('on');
        el.querySelector('b').textContent = `${o.r.name} ${Math.round(-o.ds)}m`;
        el.classList.toggle('cop', o.r.kind === 'cop');
        el.classList.toggle('close', o.ds > -8);
      } else el.classList.remove('on');
    }
  }
}
