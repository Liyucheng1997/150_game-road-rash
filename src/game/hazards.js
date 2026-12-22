import * as THREE from 'three';
import { MAT } from '../models/materials.js';
import { M } from '../models/bikeMats.js';
import { liveryPaint } from '../models/paint.js';
import { loft, tubeVar, rbox, latheX, Kit, setDetail } from '../gfx/shape.js';
import { TEX } from '../gfx/bake.js';
import { ATM } from '../gfx/atmosphere.js';
import { rb, clamp, smoothstep } from '../core/util.js';
import { EDGE } from '../world/track.js';

// 任务专用的场上物件：油渍、钉刺带、油桶、检查点光门、警用直升机、追在身后的雪崩/沙暴墙。

const tmp = new THREE.Vector3();

let spikeGeo = null;
function spikes() {
  const g = new THREE.Group();
  if (!spikeGeo) {
    const K = new Kit();
    K.add(M.black, rbox(3.4, 0.03, 0.34, 0.01, 0, 0.015, 0));
    for (let i = 0; i < 40; i += 1) { const c = new THREE.ConeGeometry(0.02, 0.09, 5); c.translate(-1.65 + (i % 20) * 0.174, 0.07, i < 20 ? -0.08 : 0.08); K.add(M.steel, c); }
    spikeGeo = K;
    spikeGeo.proto = K.group();
  }
  g.add(spikeGeo.proto.clone());
  return g;
}

const oilMat = () => new THREE.MeshStandardMaterial({ color: 0x050507, roughness: 0.03, metalness: 0.4, transparent: true, opacity: 0.88, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
function oil() {
  const s = new THREE.Shape();
  const n = 26;
  const sd = Math.random() * 9;
  for (let i = 0; i <= n; i += 1) { const a = (i / n) * Math.PI * 2; const r = 1.25 + 0.35 * Math.sin(a * 3 + sd) + 0.18 * Math.sin(a * 7 + sd * 2); const x = Math.cos(a) * r; const y = Math.sin(a) * r * 1.35; if (i) s.lineTo(x, y); else s.moveTo(x, y); }
  const m = new THREE.Mesh(new THREE.ShapeGeometry(s), oilMat());
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.02;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

let barrelMat = null;
function barrel() {
  if (!barrelMat) barrelMat = [new THREE.MeshStandardMaterial({ color: 0xb0201a, roughness: 0.45, metalness: 0.4 }), new THREE.MeshStandardMaterial({ color: 0xe0b020, roughness: 0.5, metalness: 0.3 })];
  const g = new THREE.Group();
  const r = 0.36;
  const p = [[0.001, -0.5], [r * 0.94, -0.5], [r, -0.47], [r, -0.2], [r * 1.04, -0.18], [r * 1.04, -0.15], [r, -0.13], [r, 0.13], [r * 1.04, 0.15], [r * 1.04, 0.18], [r, 0.2], [r, 0.47], [r * 0.94, 0.5], [0.001, 0.5]];
  const roll = new THREE.Group();
  const a = new THREE.Mesh(latheX(p, 26), barrelMat[0]);
  const b = new THREE.Mesh(latheX([[r * 1.002, -0.1], [r * 1.004, 0], [r * 1.002, 0.1]], 26), barrelMat[1]);
  a.castShadow = true;
  roll.add(a, b);
  roll.position.y = r;
  g.add(roll);
  g.userData.roll = roll;
  return g;
}

const gateMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
  uniforms: { uTime: ATM.uTime, uC: { value: new THREE.Color(0.2, 1.4, 1.1) } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'varying vec2 vUv; uniform float uTime; uniform vec3 uC; void main(){ float s=.5+.5*sin(vUv.y*60.-uTime*9.); float e=pow(abs(vUv.x-.5)*2.,8.)+pow(1.-vUv.y,6.)*.6; float ch=smoothstep(.12,.0,abs(fract(vUv.y*3.+abs(vUv.x-.5)*1.6-uTime*.8)-.5)-.06); gl_FragColor=vec4(uC*(e*2.+s*.05+ch*.22),1.); }',
});
export function checkGate() {
  const g = new THREE.Group();
  const p = new THREE.Mesh(new THREE.PlaneGeometry(18.4, 5.6), gateMat);
  p.position.y = 2.8;
  g.add(p);
  for (const x of [-9.4, 9.4]) {
    const c = new THREE.Mesh(rbox(0.35, 5.9, 0.35, 0.08), M.black);
    c.position.set(x, 2.95, 0);
    const l = new THREE.Mesh(rbox(0.08, 5.6, 0.38, 0.03), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 4, 3.2) }));
    l.position.set(x - Math.sign(x) * 0.15, 2.95, 0);
    g.add(c, l);
  }
  return g;
}

export function helicopter() {
  setDetail(0.8);
  const K = new Kit();
  const P = liveryPaint({ color: 0x16203a, accent: 0xf2f3f5, pattern: 'plain' });
  K.add(P, loft([[-2.9, 0, 0.1, 0.1, 0.1], [-2.5, -0.05, 0.62, 0.5, 0.55, 2.4], [-1.6, 0.05, 0.92, 0.9, 0.85, 2.6], [-0.2, 0.15, 1.0, 1.05, 0.95, 2.8], [1.1, 0.3, 0.86, 0.9, 0.8, 2.6], [2.2, 0.62, 0.36, 0.4, 0.36, 2.4], [4.2, 0.85, 0.2, 0.2, 0.2, 2.2], [6.1, 1.05, 0.13, 0.14, 0.14, 2.2]], { seg: 6, around: 36 }));
  K.add(M.glass, loft([[-2.86, 0.02, 0.12, 0.12, 0.12], [-2.45, 0.12, 0.65, 0.5, 0.35, 2.4], [-1.7, 0.32, 0.95, 0.72, 0.4, 2.6], [-0.95, 0.42, 1.01, 0.78, 0.32, 2.7]], { seg: 6, around: 36 }));
  K.add(P, rbox(0.08, 1.5, 0.7, 0.03, 0, 1.6, 6.0), rbox(1.7, 0.06, 0.4, 0.02, 0, 1.0, 5.4), rbox(0.7, 0.5, 1.6, 0.15, 0, 1.35, 0.1));
  K.add(M.steel, tubeVar([[0, 1.5, 0.1, 0.07], [0, 2.05, 0.1, 0.07]], { seg: 1, radial: 10 }));
  K.both(M.black, tubeVar([[0.95, -1.35, -2.1, 0.05], [1.0, -1.5, -1.4, 0.05], [1.0, -1.5, 1.3, 0.05]], { seg: 10, radial: 8 }));
  for (const z of [-0.9, 0.7]) K.both(M.black, tubeVar([[0.6, -0.6, z, 0.045], [1.0, -1.5, z, 0.045]], { seg: 1, radial: 8 }));
  const g = new THREE.Group();
  g.add(K.group());
  const rot = new THREE.Group();
  rot.position.set(0, 2.05, 0.1);
  for (let i = 0; i < 4; i += 1) { const b = new THREE.Mesh(rbox(5.4, 0.025, 0.24, 0.01, 2.75, 0, 0), M.black); b.rotation.y = (i * Math.PI) / 2; rot.add(b); }
  const disc = new THREE.Mesh(new THREE.CircleGeometry(5.4, 40), new THREE.MeshBasicMaterial({ color: 0x111418, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
  disc.rotation.x = -Math.PI / 2;
  rot.add(disc);
  g.add(rot);
  const tr = new THREE.Group();
  tr.position.set(0.14, 1.75, 6.0);
  for (let i = 0; i < 3; i += 1) { const b = new THREE.Mesh(rbox(0.02, 0.85, 0.09, 0.005, 0, 0.42, 0), M.black); b.rotation.x = (i * Math.PI * 2) / 3; tr.add(b); }
  g.add(tr);
  const red = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 0.3, 0.2) }));
  red.position.set(0, -0.98, 0.2);
  g.add(red);
  g.userData = { rot, tr, red };
  g.traverse((o) => { if (o.isMesh && !o.material.transparent) o.castShadow = true; });
  setDetail(1);
  return g;
}

// ---------------------------------------------------------------- 场上物件管理

export class Hazards {
  constructor(race) {
    this.race = race;
    this.items = [];
    this.group = new THREE.Group();
    race.scene.add(this.group);
  }

  add(kind, s, x, o = {}) {
    const mesh = kind === 'spikes' ? spikes() : kind === 'oil' ? oil() : barrel();
    this.group.add(mesh);
    const e = { kind, s, x, v: o.v || 0, vx: o.vx || 0, h: o.h || 0, vh: o.vh || 0, mesh, owner: o.owner || null, t: 0, done: false };
    this.items.push(e);
    return e;
  }

  update(dt) {
    const race = this.race;
    const vs = race.track.view.s;
    for (let i = this.items.length - 1; i >= 0; i -= 1) {
      const e = this.items[i];
      e.t += dt;
      e.s += e.v * dt;
      e.x += e.vx * dt;
      if (e.kind === 'barrel') {
        e.v *= 1 - 0.25 * dt;
        e.vh -= 12 * dt;
        e.h = Math.max(0, e.h + e.vh * dt);
        if (e.h === 0 && e.vh < -1) e.vh *= -0.45;
        if (Math.abs(e.x) > EDGE - 0.5) e.vx *= -1;
        e.mesh.userData.roll.rotation.x -= (e.v * dt) / 0.36;
      }
      if (e.s < vs - 45 || e.done) {
        this.group.remove(e.mesh);
        this.items.splice(i, 1);
        continue;
      }
      const yaw = race.track.project(e.s, e.x, tmp, e.h);
      e.mesh.position.copy(tmp);
      e.mesh.rotation.y = -yaw;
      e.mesh.visible = e.s - vs < 420;
      for (const r of race.racers) {
        if (!r.riding || r === e.owner || r.air || r.invuln > 0) continue;
        const ds = Math.abs(r.s - e.s);
        const dx = Math.abs(r.x - e.x);
        if (e.kind === 'spikes' && ds < 0.9 && dx < 1.9) {
          if (e.hit === r) continue;
          e.hit = r;
          r.wobble = 1.1;
          r.v *= 0.72;
          if (r.isPlayer) { race.damagePlayer(14, 9, '压上钉刺带！'); race.cam.addShake(0.8); race.audio.play('burst'); }
        } else if (e.kind === 'oil' && ds < 1.5 && dx < 1.4) {
          if (e.hit === r) continue;
          e.hit = r;
          r.wobble = 1.3;
          r.latV += (Math.random() < 0.5 ? -1 : 1) * 7;
          if (r.isPlayer) { race.hud.feed('打滑！', 'bad'); race.audio.play('skid'); }
        } else if (e.kind === 'barrel' && e.h < 1 && ds < 0.95 && dx < 0.95) {
          e.done = true;
          race.particles.explosion(tmp);
          race.audio.play('explode', race.srcOpts(e));
          race.crashRacer(r, '撞上油桶！', 20, 1.3);
        }
      }
    }
  }

  dispose() {
    this.race.scene.remove(this.group);
    this.items = [];
  }
}

// ---------------------------------------------------------------- 天灾之墙：层叠翻滚的体积云团

export class DisasterWall {
  constructor(race, kind) {
    this.race = race;
    this.kind = kind;
    const N = 260;
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = new Float32Array(N * 4);
    const b = new Float32Array(N * 4);
    for (let i = 0; i < N; i += 1) {
      const u = Math.random();
      const y = Math.random() ** 1.5;
      a.set([(Math.random() - 0.5) * 150, y * 34, u * 34 + y * 10, 7 + Math.random() * 9 + y * 5], i * 4);
      b.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    }
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4));
    g.setAttribute('iB', new THREE.InstancedBufferAttribute(b, 4));
    g.instanceCount = N;
    const snow = kind === 'snow';
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: { uTime: ATM.uTime, tN: { value: TEX.noise() }, uSunW: ATM.uSunW, uLit: { value: new THREE.Color(snow ? 0xffffff : 0xe0a468).multiplyScalar(snow ? 1.15 : 1) }, uDark: { value: new THREE.Color(snow ? 0x7488a4 : 0x5c3418) }, uK: { value: 1 } },
      vertexShader: `attribute vec4 iA,iB; uniform float uTime; varying vec2 vU; varying float vY; varying vec4 vB; varying float vA;
        void main(){ vec3 p=iA.xyz; float t=uTime*(1.1+iB.x*.9)+iB.y*6.28; p.y+=sin(t)*2.2; p.z+=cos(t)*2.6; p.x+=sin(t*.7+iB.z*9.)*1.6; float s=iA.w*(.85+.2*sin(t*1.3));
          vec4 mv=modelViewMatrix*vec4(p,1.); float r=t*.5*(iB.w-.5)*3.; mat2 R=mat2(cos(r),-sin(r),sin(r),cos(r)); vU=position.xy; mv.xy+=R*position.xy*s; vY=clamp((p.y+position.y*s*.6)/30.,0.,1.); vB=iB; vA=smoothstep(3.,12.,-mv.z); gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `varying vec2 vU; varying float vY; varying vec4 vB; varying float vA; uniform sampler2D tN; uniform vec3 uLit,uDark; uniform float uTime,uK;
        void main(){ float d=length(vU); float n=texture2D(tN,vU*.22+vB.xy+uTime*.02).r*.7+texture2D(tN,vU*.6+vB.zw-uTime*.03).g*.4; float a=smoothstep(1.,.25,d+(n-.55)*.9); if(a<.01) discard; float l=clamp(vY*.75+vU.y*.28+(n-.5)*.9+.2,0.,1.); gl_FragColor=vec4(mix(uDark,uLit,l),a*.62*vA*uK); }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 15;
    race.scene.add(this.mesh);
    this.s = -125;
    this.v = 0;
  }

  // 追击节奏：离得远就加速逼近，贴身时略慢，始终给人"差一点点"的压迫感
  update(dt) {
    const race = this.race;
    const p = race.player;
    this.gap = p.riderS - this.s;
    const base = p.stats.maxSpeed;
    let v = base * (0.93 + 0.09 * clamp(p.riderS / race.track.length, 0, 1));
    // 摔倒时给一口气的时间爬起来
    if (!p.riding) v = this.gap > 65 ? 22 : 6;
    else if (this.gap > 120) v = Math.max(v, p.v + 9);
    else if (this.gap < 32) v = Math.min(v * 0.9, Math.max(p.v * (this.gap < 14 ? 0.93 : 0.98), base * 0.52));
    // 玩家刚爬起来、车速还没上来时，墙也跟着放慢
    if (p.riding && p.v < base * 0.6) v = Math.min(v, p.v + (this.gap > 60 ? 16 : 1));
    if (race.state === 'countdown') v = 0;
    if (race.state === 'finished') v = Math.min(v, 12);
    this.v += clamp(v - this.v, -26 * dt, 20 * dt);
    this.s += this.v * dt;
    const yaw = race.track.project(this.s - 6, 0, tmp, -3);
    this.mesh.position.copy(tmp);
    this.mesh.rotation.y = -yaw;
    const near = smoothstep(75, 12, this.gap);
    if (near > 0) {
      race.cam.addShake(near * 0.34);
      if (Math.random() < near * 1.6) {
        race.track.project(p.riderS - 4 - Math.random() * 8, rb(-12, 12), tmp, rb(0.3, 5));
        race.particles.rush(tmp, this.kind === 'snow' ? 0xeef4fb : 0xc58a50, this.v - p.v + 26);
      }
    }
    return near;
  }

  dispose() {
    this.race.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    this.mat.dispose();
  }
}

export { MAT };
