import * as THREE from 'three';
import { patch, replaceChunk } from '../gfx/atmosphere.js';
import { mulberry32, noise2, clamp } from '../core/util.js';
import { EDGE } from './track.js';

// 路边草海：按 12 米一段的实例化草丛，随玩家前进循环回填。风浪、压弯、逆光透亮都在着色器里。
// 类型：0 草叶 / 1 麦穗 / 2 野花

const LEN = 12;
const AHEAD = 9;
const BEHIND = 2;
const NEAR = 3000;

function tuftGeometry() {
  // 每丛 4 片叶，每片 5 顶点；x=左右(-1..1) y=高度 t z=叶片编号
  const p = [];
  const idx = [];
  for (let b = 0; b < 4; b += 1) {
    const o = p.length / 3;
    p.push(-1, 0, b, 1, 0, b, -0.82, 0.5, b, 0.82, 0.5, b, 0, 1, b);
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
  }
  return { p, idx };
}

export class Grass {
  constructor(track, scene, quality = 'high') {
    this.track = track;
    this.scene = scene;
    this.cfg = track.theme.grass;
    this.chunks = [];
    if (!this.cfg || quality === 'low') return;
    const k = quality === 'high' ? 1 : 0.5;
    this.n = Math.round(NEAR * clamp(this.cfg.density, 0.1, 1) * k * (this.cfg.wheat ? 1.35 : 1));
    this.mat = grassMaterial(this.cfg);
    const { p, idx } = tuftGeometry();
    for (let i = 0; i < (AHEAD + BEHIND + 1) * 2; i += 1) {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(p.length).fill(0).map((_, j) => (j % 3 === 1 ? 1 : 0)), 3));
      g.setIndex(idx);
      const a = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 4), 4);
      const b = new THREE.InstancedBufferAttribute(new Float32Array(this.n * 4), 4);
      a.setUsage(THREE.DynamicDrawUsage);
      b.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('iA', a);
      g.setAttribute('iB', b);
      g.instanceCount = 0;
      const m = new THREE.Mesh(g, this.mat);
      m.frustumCulled = false;
      m.receiveShadow = true;
      m.castShadow = false;
      scene.add(m);
      this.chunks.push({ m, a, b, key: null, side: i % 2 ? 1 : -1, count: 0 });
    }
  }

  fill(c, seg) {
    const { track, cfg } = this;
    const s0 = seg * LEN;
    const rnd = mulberry32(seg * 7919 + (c.side > 0 ? 13 : 7) + track.seed);
    const e0 = track.elevationAt(s0 + LEN / 2);
    const A = c.a.array;
    const B = c.b.array;
    let n = 0;
    const th = track.theme;
    for (let i = 0; i < this.n; i += 1) {
      const s = s0 + rnd() * LEN;
      const d = 0.25 + rnd() ** 1.55 * 30;
      const r1 = rnd();
      const r2 = rnd();
      const h = track.heightFast(s, d, c.side);
      if (h.steep > 0.9 || h.rock > 0.5) continue;
      const patchN = noise2(s / 9, d / 5 + c.side * 31, track.seed + 2);
      let type = 0;
      let hh = cfg.h * (0.65 + r1 * 0.7) * (1 + patchN * 0.35);
      const farm = cfg.wheat && d > 5 && noise2(s / 320, 0.5, track.seed + 3) > 0.02;
      if (farm) { type = 1; hh = 0.95 + r1 * 0.25; } else {
        if (patchN < -0.35 + (1 - cfg.density) * 0.35) continue;
        if (d < 1) hh *= 0.45 + d * 0.5;
        if (cfg.flowers && r2 < 0.05 * cfg.flowers && patchN > 0) { type = 2; hh *= 1.15; }
      }
      if (th.water && h.y + track.elevationAt(s) < track.waterLevel + 0.8) continue;
      const o = n * 4;
      A[o] = c.side * (EDGE + d); A[o + 1] = h.y + track.elevationAt(s) - e0; A[o + 2] = -(s - s0 - LEN / 2); A[o + 3] = r2 * 6.283;
      B[o] = hh; B[o + 1] = clamp(r1 * 0.6 + patchN * 0.35 + 0.2, 0, 1); B[o + 2] = type + 0.1; B[o + 3] = rnd();
      n += 1;
    }
    c.count = n;
    c.key = seg;
    c.a.needsUpdate = true;
    c.b.needsUpdate = true;
  }

  update() {
    if (!this.chunks.length) return;
    const { track } = this;
    const vs = track.view.s;
    const s0 = Math.floor(vs / LEN) - BEHIND;
    const N = AHEAD + BEHIND + 1;
    for (const c of this.chunks) {
      const slot = Math.floor(this.chunks.indexOf(c) / 2);
      const seg = s0 + (((slot - s0) % N) + N) % N;
      if (c.key !== seg) this.fill(c, seg);
      const mid = seg * LEN + LEN / 2;
      const yaw = track.project(mid, 0, c.m.position, 0);
      c.m.rotation.y = -yaw;
      const d = Math.max(0, mid - vs - LEN);
      c.m.geometry.instanceCount = Math.round(c.count * clamp(1.12 - d / (AHEAD * LEN), 0.12, 1));
    }
  }

  setVisible(v) {
    for (const c of this.chunks) c.m.visible = v;
  }

  dispose() {
    for (const c of this.chunks) { this.scene.remove(c.m); c.m.geometry.dispose(); }
    if (this.mat) this.mat.dispose();
    this.chunks = [];
  }
}

function grassMaterial(cfg) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
  return patch(m, 'grass', (sh) => {
    Object.assign(sh.uniforms, { cA: { value: new THREE.Color(cfg.colA) }, cB: { value: new THREE.Color(cfg.colB) } });
    sh.vertexShader = sh.vertexShader.replace('void main() {', `attribute vec4 iA,iB; uniform vec3 cA,cB; uniform float uTime; uniform vec4 uWind,uPlayer; varying vec3 vGc; varying float vT;
      void main() { float t=position.y; float ty=floor(iB.z); float bl=position.z; float rr=fract(iB.w*7.31+bl*.37); float ang=iA.w+bl*1.7; vec2 dir=vec2(cos(ang),sin(ang)); float hgt=iB.x*(.72+.4*rr);
        float wid=ty>.5&&ty<1.5?(t>.6?.02:.008):.017+.006*rr; if(ty>1.5) wid=bl<1.?.007:.014;
        vec3 root=vec3(iA.x,iA.y,iA.z)+vec3(sin(ang*3.1),0.,cos(ang*2.3))*(ty>.5&&ty<1.5?.09:.07);
        vec4 wr=modelMatrix*vec4(root,1.); float dc=distance(wr.xyz,cameraPosition); hgt*=smoothstep(112.,82.,dc); wid*=1.+dc*.035;
        float gust=sin(uTime*1.7+wr.x*.22+wr.z*.16)*.5+sin(uTime*2.9+wr.x*.7-wr.z*.4)*.22; float wv=uWind.z*(.35+.65*uWind.w)*(gust+.65);
        vec2 lean=dir*(.18+.3*rr)*(ty>.5&&ty<1.5?.4:1.)+uWind.xy*wv*.75; vec2 pd=wr.xz-uPlayer.xz; float pl=length(pd); lean+=pd/max(pl,.1)*smoothstep(2.4,.5,pl)*(1.+uPlayer.w*.02);
        vec3 gp=root+vec3(dir.y,0.,-dir.x)*position.x*wid*(ty>.5&&ty<1.5&&t>.6?1.6:1.-t*.35); gp.y+=hgt*t*(1.-.22*dot(lean,lean)*t); gp.xz+=lean*hgt*t*t;
        vT=t; vGc=mix(cA,cB,clamp(iB.y+.15*(rr-.5),0.,1.));
        if(ty>.5&&ty<1.5) vGc=mix(vec3(.62,.50,.16),vec3(.86,.62,.22),rr)*(t>.6?1.15:.8);
        if(ty>1.5&&bl<1.&&t>.45){ float q=fract(iB.w*13.); vGc=q<.34?vec3(.95,.85,.1):q<.6?vec3(.93,.9,.95):q<.82?vec3(.85,.16,.13):vec3(.5,.35,.9); gp=root+vec3(lean.x*hgt,hgt*(.98+(t>.9?.04:0.)),lean.y*hgt)+vec3(position.x*.035,0.,t>.9?.04:-.03); }`);
    sh.vertexShader = replaceChunk(sh.vertexShader, 'beginnormal_vertex', 'vec3 objectNormal=normalize(vec3(dir.x*.35+lean.x*.4,1.,dir.y*.35+lean.y*.4));');
    sh.vertexShader = replaceChunk(sh.vertexShader, 'begin_vertex', 'vec3 transformed=gp;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vGc; varying float vT; void main() {');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', 'diffuseColor.rgb=vGc*(.28+.86*vT);');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'normal_fragment_begin', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'opaque_fragment', `
      #if NUM_DIR_LIGHTS > 0
      { vec3 V=normalize(vViewPosition); float tr=pow(clamp(dot(-V,directionalLights[0].direction),0.,1.),3.); outgoingLight+=diffuseColor.rgb*directionalLights[0].color*tr*.42*vT; }
      #endif
      #include <opaque_fragment>`);
  });
}
