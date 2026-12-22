import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patch, replaceChunk } from '../gfx/atmosphere.js';
import { TEX } from '../gfx/bake.js';

// 把许多小几何体烘焙成一个带顶点色的网格：场景物件一次绘制调用即可渲染，适合 InstancedMesh

// 三平面投影的污渍、灰泥颗粒与细微凹凸，让纯色构件不再像积木
export const PROP_MAT = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.86, metalness: 0.04 }), 'prop', (sh) => {
  sh.uniforms.tP = { value: TEX.get('plaster') };
  sh.uniforms.tN = { value: TEX.noise() };
  sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vP,vNl; void main() { vP=position; vNl=normal;');
  sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vP,vNl; uniform sampler2D tP,tN; vec2 pu; vec4 pk; void main() {');
  sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', `#include <color_fragment>
    vec3 an=abs(vNl); pu=an.x>an.y&&an.x>an.z?vP.zy:an.y>an.z?vP.xz:vP.xy; pk=texture2D(tP,pu*.35); float n=texture2D(tN,pu*.06+.3).r, s=texture2D(tN,vec2(pu.x*.5,pu.y*.05)).r;
    diffuseColor.rgb*=(.5+.62*pk.b)*(.78+.42*n); diffuseColor.rgb*=1.-.3*smoothstep(.5,.75,s)*(1.-an.y); diffuseColor.rgb*=mix(.72,1.,smoothstep(0.,.8,vP.y));`);
  sh.fragmentShader = replaceChunk(sh.fragmentShader, 'normal_fragment_maps', 'normal=bump(normal,-vViewPosition,pu,(pk.xy-.5)*1.2);');
});
export const GLOW_MAT = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
GLOW_MAT.color.setScalar(1.25);
export const METAL_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.75 });

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

function hashPos(x, y, z) {
  let h = Math.imul(Math.round(x * 1000), 73856093) ^ Math.imul(Math.round(y * 1000), 19349663) ^ Math.imul(Math.round(z * 1000), 83492791);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h >>> 0) / 4294967296) * 2 - 1;
}

export class Parts {
  constructor() {
    this.base = [];
    this.glow = [];
    this.metal = [];
    this.layers = [];
  }

  // opts: p 位置 / r 旋转 / s 缩放 / glow 自发光 / metal 金属 / jitter 顶点扰动 / shade 每面明暗变化 / flat 平直着色
  add(geo, color, o = {}) {
    let g = geo;
    if (o.jitter) {
      const pos = g.attributes.position;
      for (let i = 0; i < pos.count; i += 1) {
        const x = pos.getX(i);
        const y = pos.getY(i);
        const z = pos.getZ(i);
        pos.setXYZ(
          i,
          x + hashPos(x, y, z) * o.jitter,
          y + hashPos(y, z, x) * o.jitter,
          z + hashPos(z, x, y) * o.jitter,
        );
      }
    }
    if (g.index) {
      const ng = g.toNonIndexed();
      g.dispose();
      g = ng;
    }
    if (g.attributes.uv) g.deleteAttribute('uv');
    if (g.attributes.uv1) g.deleteAttribute('uv1');
    const p = o.p || [0, 0, 0];
    const r = o.r || [0, 0, 0];
    const sc = o.s == null ? [1, 1, 1] : typeof o.s === 'number' ? [o.s, o.s, o.s] : o.s;
    _e.set(r[0], r[1], r[2], o.order || 'XYZ');
    _q.setFromEuler(_e);
    _m.compose(_p.set(p[0], p[1], p[2]), _q, _s.set(sc[0], sc[1], sc[2]));
    g.applyMatrix4(_m);
    if (o.flat !== false) g.computeVertexNormals();
    const count = g.attributes.position.count;
    const col = new Float32Array(count * 3);
    _c.set(color);
    const shade = o.shade || 0;
    for (let i = 0; i < count; i += 3) {
      const k = shade ? 1 + hashPos(i * 0.37, count * 0.11, color % 977) * shade : 1;
      for (let j = 0; j < 3 && i + j < count; j += 1) {
        col[(i + j) * 3] = _c.r * k;
        col[(i + j) * 3 + 1] = _c.g * k;
        col[(i + j) * 3 + 2] = _c.b * k;
      }
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    (o.glow ? this.glow : o.metal ? this.metal : this.base).push(g);
    return this;
  }

  box(w, h, d, color, x = 0, y = 0, z = 0, o = {}) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, { ...o, p: [x, y, z] });
  }

  cyl(rt, rb, h, seg, color, x = 0, y = 0, z = 0, o = {}) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, { flat: false, ...o, p: [x, y, z] });
  }

  cone(r, h, seg, color, x = 0, y = 0, z = 0, o = {}) {
    return this.add(new THREE.ConeGeometry(r, h, seg), color, { ...o, p: [x, y, z] });
  }

  ico(r, detail, color, x = 0, y = 0, z = 0, o = {}) {
    return this.add(new THREE.IcosahedronGeometry(r, detail), color, { ...o, p: [x, y, z] });
  }

  sphere(r, ws, hs, color, x = 0, y = 0, z = 0, o = {}) {
    return this.add(new THREE.SphereGeometry(r, ws, hs), color, { flat: false, ...o, p: [x, y, z] });
  }

  // 平面四边形（窗户等），法线朝 +z
  quad(w, h, color, x = 0, y = 0, z = 0, o = {}) {
    return this.add(new THREE.PlaneGeometry(w, h), color, { ...o, p: [x, y, z] });
  }

  // 自定义材质层（带贴图的广告牌等）
  layer(geo, mat, o = {}) {
    const p = o.p || [0, 0, 0];
    const r = o.r || [0, 0, 0];
    _e.set(r[0], r[1], r[2]);
    _q.setFromEuler(_e);
    _m.compose(_p.set(p[0], p[1], p[2]), _q, _s.set(1, 1, 1));
    geo.applyMatrix4(_m);
    this.layers.push({ geo, mat });
    return this;
  }

  build() {
    const out = [];
    if (this.base.length) out.push({ geo: mergeGeometries(this.base), mat: PROP_MAT });
    if (this.metal.length) out.push({ geo: mergeGeometries(this.metal), mat: METAL_MAT });
    if (this.glow.length) out.push({ geo: mergeGeometries(this.glow), mat: GLOW_MAT, glow: true });
    for (const l of this.layers) out.push(l);
    for (const g of [...this.base, ...this.metal, ...this.glow]) g.dispose();
    return out;
  }

  // 直接生成一个 Group（非实例化场合使用）
  toGroup(shadow = true) {
    const group = new THREE.Group();
    for (const l of this.build()) {
      const mesh = new THREE.Mesh(l.geo, l.mat);
      mesh.castShadow = shadow && !l.glow;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
    return group;
  }
}

// 画布贴图工具
export function canvasTexture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  draw(ctx, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
