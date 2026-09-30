import * as THREE from 'three';
import { Track } from '../world/track.js';
import { Scenery } from '../world/scenery.js';
import { BikeModel } from '../models/bike.js';
import { THEMES, trackDef, BIKES, JACKET_COLORS, HELMET_COLORS } from '../data.js';

// 菜单背景：主题场景里停着一辆摩托，镜头缓缓环绕；车库里可切换车型预览

const tmp = new THREE.Vector3();

export class Showroom {
  constructor(ctx) {
    this.ctx = ctx;
    this.themeIndex = -1;
    this.bikeKey = '';
    this.close = false;
    this.spin = 0;
    this.spinSpeed = 0.35;
  }

  setTheme(i) {
    if (this.themeIndex === i && this.track) return;
    this.disposeWorld();
    this.themeIndex = i;
    const def = trackDef(1, i);
    def.length = 1200;
    def.jumps = 0;
    this.track = new Track(def, this.ctx.renderer.maxAnisotropy);
    this.ctx.scene.add(this.track.group);
    this.ctx.env.setTheme(THEMES[i], this.track);
    this.scenery = new Scenery(this.track, this.ctx.scene);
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
      style: b.style, color: b.color, accent: b.accent,
      rider: { jacket: JACKET_COLORS[rider.jacket] ?? JACKET_COLORS[0], helmet: HELMET_COLORS[rider.helmet] ?? HELMET_COLORS[0], helmetStripe: 0x16181c, stripe: 0xf2f2f0 },
    });
    this.ctx.scene.add(this.model.group);
  }

  show(on) {
    if (this.track) this.track.group.visible = on;
    if (this.scenery) for (const inst of this.scenery.instances.values()) for (const m of inst.meshes) m.visible = on;
    if (this.model) this.model.group.visible = on;
    this.active = on;
  }

  update(dt) {
    if (!this.active || !this.track) return;
    const t = performance.now() / 1000;
    this.track.setView(60);
    this.scenery.update(t);
    const s = 72;
    const x = this.close ? 0 : 3.2;
    const yaw = this.track.project(s, x, tmp, 0);
    if (this.model) {
      this.model.group.position.copy(tmp);
      this.spin += dt * (this.close ? this.spinSpeed : 0);
      this.model.group.rotation.set(0, -yaw + (this.close ? this.spin : -0.5), this.close ? 0 : 0.0);
      this.model.animate(dt, 0, t, {});
      this.model.updateRider(dt, 0, {});
    }
    this.ctx.env.update(dt, t, 0, this.scenery.lamps);
    if (this.ctx.env.headlight.visible && this.model) {
      this.model.headlightWorld(tmp);
      this.ctx.env.headlight.position.copy(tmp);
      this.ctx.env.headlight.target.position.set(tmp.x, 0, tmp.z - 20);
    }
    this.track.project(s, x, tmp, 0);
    if (this.close) this.ctx.cam.updateMenu(dt, tmp, 4.2, 1.1, 0);
    else this.ctx.cam.updateMenu(dt, tmp, 8.5, 2.2, 0.08);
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
