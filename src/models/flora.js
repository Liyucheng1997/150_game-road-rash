import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patch, replaceChunk } from '../gfx/atmosphere.js';
import { TEX } from '../gfx/bake.js';
import { mulberry32 } from '../core/util.js';

// 植物：递归枝干 + 叶簇面片。叶簇法线按树冠球面展开，受光柔和有体积；风在顶点着色器里摆动，背光透亮。

const V3 = THREE.Vector3;

// 叶簇贴图（画布绘制，一次生成）
function leafTexture(kind) {
  const N = 512;
  const cv = document.createElement('canvas');
  cv.width = N; cv.height = N;
  const c = cv.getContext('2d');
  const rnd = mulberry32(kind.length * 77 + 5);
  const leaf = (x, y, a, l, w, col) => {
    c.save(); c.translate(x, y); c.rotate(a);
    c.fillStyle = col; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(w, -l * 0.45, 0, -l); c.quadraticCurveTo(-w, -l * 0.45, 0, 0); c.fill();
    c.strokeStyle = 'rgba(255,255,220,0.22)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -l * 0.92); c.stroke();
    c.restore();
  };
  const g = (a, b) => { const v = a + rnd() * (b - a); return `rgb(${v * 0.96 | 0},${v | 0},${v * 0.9 | 0})`; };
  if (kind === 'broad') {
    for (let i = 0; i < 9; i += 1) { c.strokeStyle = '#5a5448'; c.lineWidth = 4; c.beginPath(); c.moveTo(N / 2, N * 0.98); const a = -Math.PI / 2 + (i - 4) * 0.28; c.quadraticCurveTo(N / 2 + Math.cos(a) * 90, N * 0.7, N / 2 + Math.cos(a) * 220, N * 0.55 + Math.sin(a) * 210); c.stroke(); }
    for (let i = 0; i < 520; i += 1) { const a = rnd() * 7; const r = Math.sqrt(rnd()) * N * 0.43; const k = i / 520; leaf(N / 2 + Math.cos(a) * r, N * 0.5 + Math.sin(a) * r, rnd() * 7, 34 + rnd() * 22, 13 + rnd() * 6, g(95 + k * 70, 165 + k * 90)); }
  } else if (kind === 'needle') {
    // 下垂的针叶枝
    c.lineCap = 'round';
    const branch = (x0, y0, x1, y1, w) => {
      c.strokeStyle = '#4a3c2c'; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke();
      const L = Math.hypot(x1 - x0, y1 - y0); const a = Math.atan2(y1 - y0, x1 - x0);
      for (let i = 0; i < L / 1.6; i += 1) { const t = rnd(); const s = rnd() < 0.5 ? -1 : 1; const l = (17 + rnd() * 12) * (1 - t * 0.45); const b = a + s * (0.6 + rnd() * 0.5); c.strokeStyle = g(90, 210); c.lineWidth = 2.3; const px = x0 + (x1 - x0) * t; const py = y0 + (y1 - y0) * t; c.beginPath(); c.moveTo(px, py); c.lineTo(px + Math.cos(b) * l, py + Math.sin(b) * l); c.stroke(); }
    };
    branch(N / 2, N, N / 2, 26, 9);
    for (let i = 0; i < 15; i += 1) { const y = N * 0.97 - i * 31; const l = 215 * (1 - i / 17); for (const s of [-1, 1]) branch(N / 2, y, N / 2 + s * l, y - l * 0.42 + 14, 4); }
  } else if (kind === 'palm') {
    c.strokeStyle = '#8a9a50'; c.lineWidth = 10; c.beginPath(); c.moveTo(N / 2, N); c.lineTo(N / 2, 8); c.stroke();
    for (let i = 0; i < 64; i += 1) { const y = N - 20 - i * 7.6; const l = 225 * Math.sin(Math.min(1, (i + 7) / 26) * 1.57) * (1 - Math.max(0, i - 44) / 26); for (const s of [-1, 1]) leaf(N / 2, y, s * (1.12 - i * 0.008) , l, 8, g(110, 215)); }
  } else if (kind === 'grass') {
    for (let i = 0; i < 90; i += 1) leaf(N * (0.1 + rnd() * 0.8), N, (rnd() - 0.5) * 0.9, N * (0.4 + rnd() * 0.55), 8 + rnd() * 6, g(120, 235));
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  t.generateMipmaps = true;
  return t;
}
const texCache = new Map();
const leafTex = (k) => { if (!texCache.has(k)) texCache.set(k, leafTexture(k)); return texCache.get(k); };

const WIND_V = `
  #ifdef USE_INSTANCING
    vec3 wo=vec3(instanceMatrix[3].xyz);
  #else
    vec3 wo=vec3(0.);
  #endif
  float wk=uWind.z*(.55+.45*uWind.w); float wh=max(position.y,0.); float ph=dot(wo.xz,vec2(.13,.17));
  transformed.xz+=uWind.xy*wk*(sin(uTime*1.3+ph)*.022*wh*wh*.12+ .02*wh*wh*.05);`;

const mats = new Map();
export function leafMaterial(kind, snow = 0) {
  const key = `${kind}-${snow}`;
  if (mats.has(key)) return mats.get(key);
  const m = new THREE.MeshStandardMaterial({ map: leafTex(kind), vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.78, metalness: 0 });
  m.alphaToCoverage = true;
  patch(m, `leaf-${snow ? 1 : 0}`, (sh) => {
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'uniform float uTime; uniform vec4 uWind; varying float vUp; void main() {');
    sh.vertexShader = replaceChunk(sh.vertexShader, 'begin_vertex', `#include <begin_vertex>\n vUp=normal.y; ${WIND_V}
      transformed+=vec3(sin(uTime*5.1+position.x*3.+ph*3.),sin(uTime*4.3+position.z*4.+ph)*.6,cos(uTime*4.7+position.y*3.))*.035*wk*uv.y;`);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vUp; void main() {');
    // 远处按 mip 补偿 alpha，避免树冠变稀
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'alphatest_fragment', `
      { vec2 ts=vec2(textureSize(map,0)); vec2 dx=dFdx(vMapUv*ts), dy=dFdy(vMapUv*ts); float lod=max(0.,.5*log2(max(dot(dx,dx),dot(dy,dy)))); diffuseColor.a*=1.+lod*.22; diffuseColor.a=(diffuseColor.a-alphaTest)/max(fwidth(diffuseColor.a),.0001)+.5; if(diffuseColor.a<.35) discard; diffuseColor.a=clamp(diffuseColor.a,0.,1.); }
      ${snow ? 'diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.93,.96,1.)*(.7+.5*diffuseColor.g),smoothstep(.12,.6,vUp)*.92);' : ''}`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'normal_fragment_begin', 'float faceDirection=1.; vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal;');
    // 逆光透射
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'opaque_fragment', `
      #if NUM_DIR_LIGHTS > 0
      { vec3 V=normalize(vViewPosition); float tr=pow(clamp(dot(-V,directionalLights[0].direction),0.,1.),3.); outgoingLight+=diffuseColor.rgb*vec3(1.1,1.15,.55)*directionalLights[0].color*tr*.32*${snow ? '.4' : '1.'}; }
      #endif
      #include <opaque_fragment>`);
  });
  mats.set(key, m);
  return m;
}

let barkM = null;
export function barkMaterial() {
  if (barkM) return barkM;
  barkM = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 'bark', (sh) => {
    sh.uniforms.tB = { value: TEX.get('bark') };
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'uniform float uTime; uniform vec4 uWind; varying vec2 vBu; void main() { vBu=uv;');
    sh.vertexShader = replaceChunk(sh.vertexShader, 'begin_vertex', `#include <begin_vertex>\n ${WIND_V}`);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec2 vBu; uniform sampler2D tB; vec4 bk; void main() {');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', '#include <color_fragment>\n bk=texture2D(tB,vBu); diffuseColor.rgb*=.35+1.35*bk.b;');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'normal_fragment_maps', 'normal=bump(normal,-vViewPosition,vBu,(bk.xy-.5)*2.6);');
  });
  return barkM;
}

class Tree {
  constructor() { this.wood = []; this.pos = []; this.nor = []; this.uv = []; this.col = []; }

  limb(a, b, r0, r1, color, seg = 7) {
    const L = a.distanceTo(b);
    const g = new THREE.CylinderGeometry(r1, r0, L, seg, 1, true);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i += 1) uv.setXY(i, uv.getX(i) * Math.max(1, Math.round(r0 * 5)), uv.getY(i) * L * 0.4);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), b.clone().sub(a).normalize()));
    g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const A = new Float32Array(n * 3);
    for (let i = 0; i < n; i += 1) { A[i * 3] = c.r; A[i * 3 + 1] = c.g; A[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(A, 3));
    this.wood.push(g);
  }

  // 叶簇面片：center 为根部，up 为生长方向，side 为宽度方向
  card(o, up, side, h, w, color, center, k = 1) {
    const p = [o.clone().addScaledVector(side, -w / 2), o.clone().addScaledVector(side, w / 2), o.clone().addScaledVector(side, w / 2).addScaledVector(up, h), o.clone().addScaledVector(side, -w / 2).addScaledVector(up, h)];
    const U = [[0, 0], [1, 0], [1, 1], [0, 1]];
    const c = new THREE.Color(color);
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const q = p[i];
      const n = q.clone().sub(center).normalize();
      n.y = n.y * k + (1 - k);
      n.normalize();
      this.pos.push(q.x, q.y, q.z); this.nor.push(n.x, n.y, n.z); this.uv.push(...U[i]);
      const ao = 0.62 + 0.38 * Math.min(1, q.distanceTo(center) / (this.R || 2));
      this.col.push(c.r * ao, c.g * ao, c.b * ao);
    }
  }

  build(kind, snow) {
    const out = [];
    if (this.wood.length) out.push({ geo: mergeGeometries(this.wood), mat: barkMaterial() });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    out.push({ geo: g, mat: leafMaterial(kind, snow) });
    return out;
  }
}

const rv = (rnd, s = 1) => new V3((rnd() - 0.5) * s, (rnd() - 0.5) * s, (rnd() - 0.5) * s);
const vary = (rnd, hex, d = 0.12) => new THREE.Color(hex).multiplyScalar(1 - d + rnd() * d * 2).getHex();

export function broadTree(rnd, v, { tint = [0x5f8a34, 0x769a3c, 0x4c7a34], city = false } = {}) {
  const T = new Tree();
  const H = city ? 2.3 : 2.6 + rnd() * 1.5;
  const R = city ? 1.75 : 2.5 + rnd() * 0.8;
  T.R = R;
  const wood = city ? 0x4c4238 : 0x6a543c;
  const top = new V3((rnd() - 0.5) * 0.5, H, (rnd() - 0.5) * 0.5);
  T.limb(new V3(0, -0.4, 0), new V3(top.x * 0.4, H * 0.5, top.z * 0.4), 0.3, 0.2, wood, 9);
  T.limb(new V3(top.x * 0.4, H * 0.5, top.z * 0.4), top, 0.2, 0.15, wood, 8);
  const C = new V3(top.x, H + R * 0.62, top.z);
  const tips = [];
  for (let i = 0; i < 7; i += 1) {
    const a = (i / 7) * Math.PI * 2 + rnd();
    const e = 0.35 + rnd() * 0.8;
    const b = top.clone().add(new V3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)).multiplyScalar(R * 0.72));
    T.limb(top.clone().add(new V3(0, -rnd() * 0.5, 0)), b, 0.1, 0.035, wood, 5);
    tips.push(b);
  }
  const col = tint[v % tint.length];
  const n = city ? 78 : 120;
  for (let i = 0; i < n; i += 1) {
    // 球壳上的斐波那契分布，加扰动形成团块
    const y = 1 - ((i + 0.5) / n) * 1.72;
    const rr = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * 2.39996;
    const lump = 0.78 + 0.26 * Math.sin(a * 3 + v) * Math.cos(y * 5 + v * 2);
    const d = new V3(Math.cos(a) * rr, y * 0.78, Math.sin(a) * rr);
    const p = C.clone().addScaledVector(d, R * lump * (0.62 + rnd() * 0.34));
    const up = d.clone().add(rv(rnd, 0.9)).add(new V3(0, 0.25, 0)).normalize();
    const side = new V3().crossVectors(up, rv(rnd, 2)).normalize();
    const s = R * (0.52 + rnd() * 0.2);
    T.card(p.clone().addScaledVector(up, -s * 0.5), up, side, s, s, vary(rnd, col, 0.16), C, 0.9);
  }
  return T.build('broad', 0);
}

export function bushPlant(rnd, v, { tint = [0x6a8c38, 0x7f9a40, 0x55803a], dry = false } = {}) {
  const T = new Tree();
  const R = 0.8 + rnd() * 0.4;
  T.R = R;
  const C = new V3(0, 0.15, 0);
  for (let i = 0; i < 26; i += 1) {
    const a = i * 2.39996;
    const e = 0.1 + rnd() * 1.3;
    const d = new V3(Math.cos(a) * Math.cos(e), Math.sin(e) * 0.8, Math.sin(a) * Math.cos(e));
    const p = C.clone().addScaledVector(d, R * (0.25 + rnd() * 0.45));
    const side = new V3().crossVectors(d, rv(rnd, 2)).normalize();
    T.card(p, d.clone().add(new V3(0, 0.3, 0)).normalize(), side, R * 0.75, R * 0.75, vary(rnd, dry ? 0xa89a58 : tint[v % tint.length], 0.18), C, 0.7);
  }
  return T.build(dry ? 'grass' : 'broad', 0);
}

export function pineTree(rnd, v, snow = 0) {
  const T = new Tree();
  const H = 6.5 + rnd() * 3.5;
  const R = H * (0.24 + rnd() * 0.05);
  T.R = R;
  T.limb(new V3(0, -0.5, 0), new V3(0, H * 0.96, 0), 0.24, 0.03, 0x54402e, 7);
  const col = [0x3f6a3c, 0x4a7040, 0x35603c][v % 3];
  const tiers = 17;
  for (let t = 0; t < tiers; t += 1) {
    const k = t / (tiers - 1);
    const y = H * (0.1 + k * 0.84);
    const r = R * (1 - k) ** 0.85 * (0.9 + rnd() * 0.2) + 0.22;
    const n = Math.round(9 - k * 3);
    for (let i = 0; i < n; i += 1) {
      const a = ((i + rnd() * 0.5) / n) * Math.PI * 2 + t * 0.9;
      const droop = -0.32 - rnd() * 0.18 + k * 0.55;
      const up = new V3(Math.cos(a) * Math.cos(droop), Math.sin(droop), Math.sin(a) * Math.cos(droop));
      const side = new V3(-Math.sin(a), 0, Math.cos(a)).applyAxisAngle(up, (i % 2 ? 0.75 : -0.35) + (rnd() - 0.5) * 0.5);
      T.card(new V3(Math.cos(a) * 0.05, y, Math.sin(a) * 0.05), up, side, r * 1.12, r * 1.15, vary(rnd, col, 0.14), new V3(0, y - r * 0.9, 0), 0.65);
    }
  }
  T.card(new V3(0, H * 0.86, 0), new V3(0, 1, 0), new V3(1, 0, 0), H * 0.17, 0.5, col, new V3(0, H * 0.7, 0), 0.6);
  T.card(new V3(0, H * 0.86, 0), new V3(0, 1, 0), new V3(0, 0, 1), H * 0.17, 0.5, col, new V3(0, H * 0.7, 0), 0.6);
  return T.build('needle', snow);
}

export function palmTree(rnd, v) {
  const T = new Tree();
  const H = 6.5 + rnd() * 3;
  const lean = (0.6 + rnd() * 1.4) * (v % 2 ? 1 : -1);
  let p = new V3(0, -0.3, 0);
  const N = 9;
  for (let i = 1; i <= N; i += 1) {
    const k = i / N;
    const q = new V3(lean * k * k, H * k, Math.sin(v + k * 2) * 0.3);
    T.limb(p, q, 0.21 - k * 0.07 + (i === 1 ? 0.1 : 0), 0.2 - k * 0.07, i % 2 ? 0x8a7458 : 0x7a664c, 9);
    p = q;
  }
  T.R = 3;
  const n = 15;
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2 + rnd() * 0.3;
    const e0 = 0.75 - (i % 3) * 0.5;
    const L = 2.7 + rnd() * 0.7;
    const col = vary(rnd, i % 3 === 2 ? 0x9a9a48 : 0x5f9040, 0.14);
    // 每片羽叶分 4 段下垂弯曲
    let o = p.clone();
    const side0 = new V3(-Math.sin(a), 0, Math.cos(a));
    for (let k = 0; k < 4; k += 1) {
      const e = e0 - k * 0.52;
      const up = new V3(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e));
      const st = T.uv.length;
      T.card(o, up, side0, L / 4, 1.35, col, p.clone().add(new V3(0, -2.4, 0)), 0.8);
      for (let u = st + 1; u < T.uv.length; u += 2) T.uv[u] = (k + T.uv[u]) / 4;
      o = o.clone().addScaledVector(up, L / 4);
    }
  }
  for (let i = 0; i < 4; i += 1) { const a = i * 1.7; const g = new THREE.SphereGeometry(0.14, 8, 6); g.translate(p.x + Math.cos(a) * 0.2, p.y - 0.2, p.z + Math.sin(a) * 0.2); const c = new Float32Array(g.attributes.position.count * 3).fill(0.12); g.setAttribute('color', new THREE.BufferAttribute(c, 3)); T.wood.push(g); }
  return T.build('palm', 0);
}

export function deadTree(rnd) {
  const T = new Tree();
  const c = 0x9a8a74;
  const grow = (p, d, l, r, n) => {
    const q = p.clone().addScaledVector(d, l);
    T.limb(p, q, r, r * 0.62, c, 6);
    if (n <= 0) return;
    for (let i = 0; i < (n > 2 ? 3 : 2); i += 1) grow(q, d.clone().add(rv(rnd, 1.7)).add(new V3(0, 0.12, 0)).normalize(), l * (0.6 + rnd() * 0.2), r * 0.6, n - 1);
  };
  grow(new V3(0, -0.3, 0), new V3(0.1, 1, 0).normalize(), 1.5, 0.17, 4);
  return [{ geo: mergeGeometries(T.wood), mat: barkMaterial() }];
}
