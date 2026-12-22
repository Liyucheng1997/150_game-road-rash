import * as THREE from 'three';
import { Track } from '../world/track.js';
import { Scenery } from '../world/scenery.js';
import { BikeModel } from '../models/bike.js';
import { trackDef, BIKES, JACKET_COLORS, HELMET_COLORS } from '../data.js';

// 菜单背景：主题场景里停着一辆摩托，镜头缓缓环绕；车库里可切换车型预览

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();

export class Showroom {
  constructor(ctx) {
    this.ctx = ctx;
    this.themeIndex = -1;
    this.bikeKey = '';
    this.close = false;
    this.spin = 0;
    this.spinSpeed = 0.35;
  }

  setTheme(i, variant = null) {
    if (this.themeIndex === i && this.variant === variant && this.track) return;
    this.variant = variant;
    this.disposeWorld();
    this.themeIndex = i;
    const def = trackDef(1, i, variant);
    def.length = 5200;
    def.jumps = 0;
    this.track = new Track(def, this.ctx.renderer.maxAnisotropy);
    this.ctx.scene.add(this.track.group);
    this.ctx.env.setTheme(def.theme, this.track);
    this.s = 72;
    this.shotT = 0;
    this.shot = 0;
    this.scenery = new Scenery(this.track, this.ctx.scene, this.ctx.renderer.quality);
    this.track.setView(60);
    this.track.updateMeshes();
    this.scenery.update(0);
  }

  setBike(index, rider) {
    const key = `${index}-${rider.jacket}-${rider.helmet}`;
    if (key === this.bikeKey && this.model) return;
    this.bikeKey = key;
    if (this.model) {
      this.ctx.scene.remove(this.model.group);
      this.model.dispose();
    }
    const b = BIKES[index];
    this.model = new BikeModel({
      style: b.style, color: b.color, accent: b.accent, livery: b.livery,
      rider: { jacket: JACKET_COLORS[rider.jacket] ?? JACKET_COLORS[0], helmet: HELMET_COLORS[rider.helmet] ?? HELMET_COLORS[0], helmetStripe: 0x16181c, stripe: 0xf2f2f0, look: { emblem: 'BLOOD', sub: '血路', hi: true } },
    });
    this.ctx.scene.add(this.model.group);
  }

  show(on) {
    if (this.track) this.track.group.visible = on;
    if (this.scenery) this.scenery.setVisible(on);
    if (this.model) this.model.group.visible = on;
    this.active = on;
  }

  // 画面整体左右平移，把车让到面板之外（正值 = 画面主体左移）
  setShift(k) {
    this.shift = k;
    const c = this.ctx.cam.camera;
    const { width: w, height: h } = this.ctx.renderer; // setViewOffset 会按传入尺寸改写 aspect，必须给真实画面尺寸
    if (k) c.setViewOffset(w, h, k * w, 0, w, h);
    else c.clearViewOffset();
  }

  // mode：ride 标题画面（边骑边切镜头） / close 车库转台 / park 停在路边
  update(dt) {
    if (!this.active || !this.track) return;
    const t = performance.now() / 1000;
    const g = this.model && this.model.group;
    if (g) g.visible = !this.hideModel;
    const ride = this.mode === 'ride' && this.model;
    this.scrollV = 0;
    if (ride) {
      const v = 38;
      this.s += v * dt;
      if (this.s > this.track.length - 700) this.s = 120;
      this.scrollV = v;
      this.track.setView(this.s);
      this.track.updateMeshes();
      this.scenery.update(t);
      const c = this.track.curvatureAt(this.s);
      const x = 2.4 + Math.sin(this.s * 0.012) * 1.6;
      const yaw = this.track.project(this.s, x, tmp, 0);
      const lean = c * v * v * 0.03 + Math.cos(this.s * 0.012) * 0.06;
      g.position.copy(tmp);
      g.rotation.set(Math.atan(this.track.slopeAt(this.s)), -yaw, -lean);
      this.model.animate(dt, v, t, { steer: lean });
      this.model.updateRider(dt, lean * 1.2, { speed: v });
      this.ctx.env.update(dt, t, v, this.scenery.lamps);
      // 机位轮换
      this.shotT += dt;
      if (this.shotT > 5.5) { this.shotT = 0; this.shot = (this.shot + 1) % 5; }
      const k = this.shotT;
      const cam = this.ctx.cam.camera;
      const S = [
        [2.6 - k * 0.12, 0.75, -3.4 + k * 0.1, 36], [-3.6, 0.32 + k * 0.05, 1.2 - k * 0.5, 34], [1.15, 1.25, 2.9 - k * 0.08, 46], [-1.7 + k * 0.05, 1.75, -2.5, 30], [5.4, 2.3, 3.6 - k * 0.7, 32],
      ][this.shot];
      cam.position.set(tmp.x + S[0], tmp.y + S[1] + Math.sin(t * 23) * 0.006, tmp.z + S[2]);
      // 主体偏右，给左侧标题留位置
      cam.lookAt(tmp.x - 0.75 * Math.sign(S[2]) * -1, tmp.y + 0.82, tmp.z - 0.1);
      cam.fov = S[3];
      cam.updateProjectionMatrix();
      this.updateHead();
      return;
    }
    this.track.setView(60);
    if (this.viewed !== this.track || this.s !== 60) { this.track.updateMeshes(); this.viewed = this.track; this.s = 60; }
    this.scenery.update(t);
    const s = 72;
    const x = this.close ? 0 : 3.2;
    const yaw = this.track.project(s, x, tmp, 0);
    if (this.model) {
      g.position.copy(tmp);
      this.spin += dt * (this.close ? this.spinSpeed : 0);
      g.rotation.set(0, -yaw + (this.close ? this.spin : -0.5), 0);
      this.model.animate(dt, 0, t, {});
      this.model.updateRider(dt, 0, { speed: 0 });
    }
    this.ctx.env.update(dt, t, 0, this.scenery.lamps);
    this.updateHead();
    this.track.project(s, x, tmp, 0);
    if (this.close) {
      this.ctx.cam.updateMenu(dt, tmp, 5.1, 0.75, 0);
    } else this.ctx.cam.updateMenu(dt, tmp, 8.5, 2.2, 0.08);
  }

  updateHead() {
    const e = this.ctx.env;
    if (!e.headlight.visible || !this.model) return;
    this.model.headlightWorld(tmp2);
    e.headlight.position.copy(tmp2);
    e.headlight.target.position.set(tmp2.x, 0, tmp2.z - 20);
  }

  disposeWorld() {
    if (this.scenery) this.scenery.dispose();
    if (this.track) {
      this.ctx.scene.remove(this.track.group);
      this.track.dispose();
    }
    this.scenery = null;
    this.track = null;
  }
}
