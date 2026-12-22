import * as THREE from 'three';
import { Rider } from '../models/rider.js';
import { BikeModel } from '../models/bike.js';
import { riderOf, LOOKS } from '../cast.js';
import { NAMES } from '../story.js';
import { BIKES, riderDef } from '../data.js';
import { damp } from '../core/util.js';

// 过场演出：角色在当前主题的路边实景站位，镜头按说话人切换特写 / 过肩 / 全景，配景深、呼吸晃动与逐字对白。

const VOICE = { YE: 1.05, NAN: 0.9, ZHOU: 0.72, NATASHA: 1.55, BIFF: 0.6, VIPER: 1.15, 'RUDE BOY': 1.2, SLATER: 1, LUCKY: 1.08, IKIRA: 1.45, ROXY: 1.8, KAIA: 1.6, AXEL: 0.66, COP: 0.78, KING: 0.84, NULL: 0.5 };
const v = new THREE.Vector3();
const w = new THREE.Vector3();

export class Cutscene {
  constructor(game, root) {
    this.game = game;
    this.root = root;
    this.active = false;
    this.group = new THREE.Group();
    game.scene.add(this.group);
    this.fill = new THREE.PointLight(0xffe2c4, 0, 9, 1.6);
    this.rim = new THREE.PointLight(0x5aa8ff, 0, 9, 1.6);
    this.fill.visible = false;
    this.rim.visible = false;
    game.scene.add(this.fill, this.rim);
    this.actors = new Map();
    root.innerHTML = `<div class="cs-bar top"></div><div class="cs-bar bot"></div>
      <button class="cs-skip" data-skip>跳过 <kbd>Esc</kbd></button>
      <div class="cs-cap" data-cap></div>
      <div class="cs-box" data-box><b class="cs-name" data-name></b><p data-text></p><i class="cs-next"></i></div>
      <div class="cs-ask" data-ask></div>`;
    this.el = { cap: root.querySelector('[data-cap]'), box: root.querySelector('[data-box]'), name: root.querySelector('[data-name]'), text: root.querySelector('[data-text]'), ask: root.querySelector('[data-ask]') };
    root.addEventListener('click', (e) => { if (e.target.closest('[data-skip]')) this.finish(); else if (!e.target.closest('[data-ask]')) this.next(); });
  }

  // lines 见 story.js；world: { theme, variant }
  play(lines, world, done) {
    const g = this.game;
    this.lines = lines;
    this.done = done;
    this.i = -1;
    this.active = true;
    this.time = 0;
    this.root.hidden = false;
    g.hud.show(false);
    g.menus.hide();
    g.showroom.show(true);
    g.showroom.setTheme(world.theme, world.variant || null);
    if (g.showroom.model) g.showroom.model.group.visible = false;
    g.showroom.hideModel = true;
    this.clear();
    // 按太阳方位决定人物朝向：四分之三侧光
    const sun = g.env.sunLocal;
    const night = g.env.theme.night;
    this.face = Math.atan2(-sun.x, -sun.z) + (night ? 0.2 : 0.72);
    const who = [...new Set(lines.filter((l) => l.w && LOOKS[l.w]).map((l) => l.w))];
    if (lines[0].cast) who.unshift(...lines[0].cast);
    else if (!who.includes('YE') && who.length < 2) who.unshift('YE');
    const track = g.showroom.track;
    track.project(74, 5.6, v, 0);
    this.origin = v.clone();
    const right = new THREE.Vector3(Math.cos(this.face), 0, -Math.sin(this.face));
    const fwd = new THREE.Vector3(-Math.sin(this.face), 0, -Math.cos(this.face));
    this.right = right;
    this.fwd = fwd;
    who.forEach((n, i) => {
      const r = new Rider(riderOf(n, { hi: true }));
      const k = i - (who.length - 1) / 2;
      r.root.position.copy(this.origin).addScaledVector(right, k * 0.95).addScaledVector(fwd, -Math.abs(k) * 0.25);
      r.root.position.y += 0.965;
      r.root.rotation.y = this.face + k * 0.24;
      const L = lines.find((l) => l.w === n);
      if (L && L.p === 'weapon') r.setWeapon({ BIFF: 3, NATASHA: 2, VIPER: 4, COP: 5, IKIRA: 8 }[n] || 0);
      this.group.add(r.root);
      this.actors.set(n, { r, pose: 'idle', talk: 0 });
    });
    // 身后停两辆车做前后层次
    const s = g.save;
    const bk = (style, color, livery, x, back, rot, cop) => {
      const m = new BikeModel({ style, color, accent: 0x16181c, noRider: true, livery: livery || {}, cop });
      m.group.position.copy(this.origin).addScaledVector(right, x).addScaledVector(fwd, -back);
      m.group.rotation.set(0, this.face + rot, 0.11);
      this.group.add(m.group);
      this.bikes.push(m);
    };
    this.bikes = [];
    const b = BIKES[s.bike];
    bk(b.style, b.color, b.livery, -1.7, 1.5, 0.9);
    const foe = who.find((n) => n !== 'YE' && riderDef(n));
    if (foe) { const d = riderDef(foe); bk(d.style, d.color, { name: NAMES[foe], matte: d.matte }, 1.9, 1.7, -0.8, d.cop); }
    this.fill.visible = true;
    this.rim.visible = true;
    this.fill.intensity = night ? 7 : 1.6;
    const neon = g.env.theme.id === 'city';
    this.rim.intensity = neon ? 14 : night ? 6 : 2;
    this.rim.color.set(neon ? 0xff3d9a : 0x9cc8ff);
    this.next();
  }

  clear() {
    for (const a of this.actors.values()) { this.group.remove(a.r.root); a.r.dispose(); }
    this.actors.clear();
    for (const b of this.bikes || []) { this.group.remove(b.group); b.dispose(); }
    this.bikes = [];
  }

  next() {
    if (!this.active) return;
    const L = this.lines[this.i];
    if (L && L.ask) return;
    if (L && this.shown < (L.t || L.cap || '').length) { this.shown = 999; this.typeText(); return; }
    this.i += 1;
    const N = this.lines[this.i];
    if (!N) { this.finish(); return; }
    if (N.ending) { this.i += 1; this.finish('ending'); return; }
    this.shown = 0;
    this.time = 0;
    this.el.cap.classList.toggle('on', !!N.cap);
    this.el.box.classList.toggle('on', !!N.w);
    this.el.ask.innerHTML = '';
    if (N.ask) {
      this.el.ask.innerHTML = N.ask.map((o, i) => `<button class="cs-opt" data-o="${i}">${o.t}</button>`).join('');
      this.el.ask.querySelectorAll('button').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); if (N.key === 'finale') { this.game.save.story.finale = N.ask[Number(b.dataset.o)].v; this.game.persist(); } this.game.audio.play('slam'); this.lines[this.i] = {}; this.next(); }));
    }
    if (N.w) {
      this.el.name.textContent = NAMES[N.w] || N.w;
      this.el.box.style.setProperty('--c', `#${(LOOKS[N.w]?.c.stripe ?? 0xffd21f).toString(16).padStart(6, '0')}`);
      this.el.box.classList.toggle('left', N.w === 'YE');
      const a = this.actors.get(N.w);
      if (a && N.p) a.pose = N.p;
      for (const [k, x] of this.actors) x.talk = k === N.w ? 1 : 0;
    }
    this.frame(N, true);
    if (this.i > 0) this.game.audio.play('whoosh', { vol: 0.25 });
    this.typeText();
  }

  typeText() {
    const L = this.lines[this.i];
    if (!L) return;
    const full = L.t || L.cap || '';
    (L.cap ? this.el.cap : this.el.text).textContent = full.slice(0, Math.floor(this.shown));
    this.el.box.classList.toggle('full', this.shown >= full.length);
  }

  // 机位
  frame(L, cut) {
    const cam = this.game.camera;
    const t = this.time;
    const o = this.origin;
    let fov = 30;
    let dof = 1;
    if (L.w && this.actors.has(L.w)) {
      const a = this.actors.get(L.w);
      const n = this.i;
      const p = a.r.root.position;
      const gear = LOOKS[L.w];
      const wide = n % 4 === 3 && this.actors.size > 1;
      const side = n % 2 ? 0.42 : -0.34;
      const ang = a.r.root.rotation.y + side;
      const dist = wide ? 3.7 : 1.62 - Math.min(0.2, t * 0.02);
      w.set(p.x - Math.sin(ang) * dist, o.y + (wide ? 1.35 : 1.6) + (n % 3 === 1 ? -0.22 : 0.02), p.z - Math.cos(ang) * dist);
      cam.position.copy(w);
      const hy = gear.build === 'heavy' ? 1.6 : 1.6;
      // 把人物放在画面一侧，给对白框留白
      const off = wide ? 0 : 0.13 * (n % 2 ? 1 : -1);
      v.set(p.x + Math.cos(ang) * off, o.y + (wide ? 1.02 : hy - 0.05), p.z - Math.sin(ang) * off);
      cam.lookAt(v);
      fov = wide ? 34 : 29;
      this.game.renderer.fx.focus = dist;
      dof = wide ? 0.5 : 1;
    } else {
      const s = L.shot || 'wide';
      const k = { wide: [6.4, 1.5, 0.7, 36], low: [3.2, 0.35, -0.8, 40], high: [9, 5.2, 0.4, 40], close: [2.1, 0.85, 1.0, 30] }[s];
      const ang = this.face + k[2] + t * 0.035;
      cam.position.set(o.x - Math.sin(ang) * k[0], o.y + k[1], o.z - Math.cos(ang) * k[0]);
      v.set(o.x, o.y + (s === 'high' ? 0.4 : 0.95), o.z);
      if (s === 'close') v.addScaledVector(this.right, -1.6).addScaledVector(this.fwd, -1.3).setY(o.y + 0.75);
      cam.lookAt(v);
      fov = k[3];
      this.game.renderer.fx.focus = cam.position.distanceTo(v);
      dof = 0.6;
    }
    // 手持晃动
    cam.position.x += Math.sin(this.time * 0.9) * 0.006;
    cam.position.y += Math.sin(this.time * 1.3 + 1) * 0.005;
    cam.fov = fov;
    cam.updateProjectionMatrix();
    this.game.renderer.fx.dof = dof;
    this.fill.position.copy(cam.position).addScaledVector(this.right, 0.9).setY(cam.position.y + 0.5);
    this.rim.position.copy(o).addScaledVector(this.fwd, -1.6).addScaledVector(this.right, -1.5).setY(o.y + 2.3);
    void cut;
  }

  update(dt) {
    if (!this.active) return;
    const g = this.game;
    const L = this.lines[this.i] || {};
    this.time += dt;
    const full = L.t || L.cap || '';
    if (this.shown < full.length) {
      const before = Math.floor(this.shown);
      this.shown += dt * (L.cap ? 24 : 34);
      const now = Math.floor(this.shown);
      if (now !== before) {
        this.typeText();
        if (L.w && now % 2 === 0 && !'，。！？…—、'.includes(full[now - 1] || '，')) g.audio.play('talk', { pitch: VOICE[L.w] || 1, vol: 0.8 });
      }
    }
    for (const a of this.actors.values()) {
      const talking = a.talk && this.shown < full.length;
      a.r.updateFree(dt, a.pose);
      a.nod = damp(a.nod || 0, talking ? Math.sin(this.time * 11) * 0.05 + Math.sin(this.time * 4.3) * 0.05 : 0, 14, dt);
      a.r.head.rotation.x -= a.nod;
      a.r.head.rotation.y += (a.talk ? 0 : 0.22) * Math.sign(a.r.root.rotation.y - this.face || 1);
    }
    const sr = g.showroom;
    sr.track.setView(60);
    sr.scenery.update(performance.now() / 1000);
    g.env.update(dt, performance.now() / 1000, 0, sr.scenery.lamps);
    this.frame(L);
  }

  finish(tag) {
    if (!this.active) return;
    this.active = false;
    this.root.hidden = true;
    this.fill.visible = false;
    this.rim.visible = false;
    this.game.renderer.fx.dof = 0;
    this.game.showroom.hideModel = false;
    this.clear();
    const hasEnd = tag === 'ending' || this.lines.some((l) => l && l.ending);
    // 跳过时如有未作答的抉择，给默认值
    if (this.lines.some((l) => l && l.ask) && !this.game.save.story.finale) this.game.save.story.finale = 'brother';
    const d = this.done;
    this.done = null;
    if (d) d(hasEnd ? 'ending' : null);
  }
}
