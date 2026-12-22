import * as THREE from 'three';
import { ell, sph, cone, box, smin, smax, meshSDF, mergeIndexed } from '../gfx/sdf.js';
import { patch, replaceChunk } from '../gfx/atmosphere.js';
import { TEX } from '../gfx/bake.js';
import { canvasTexture } from './parts.js';

// 车手身体：静止姿态（A 字站姿）用 SDF 雕出肌肉/皮衣体积，按骨段距离算蒙皮权重。
// 服装的分色、缝线、拉链、护具、背标、褶皱都在着色器里按静止坐标逐像素计算，近看也清晰。

export const L_UPPER = 0.3;
export const L_FORE = 0.28;
export const L_THIGH = 0.43;
export const L_SHIN = 0.44;

export const BONES = ['pelvis', 'spine', 'chest', 'neck', 'uarmL', 'farmL', 'handL', 'uarmR', 'farmR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR'];
export const B = Object.fromEntries(BONES.map((n, i) => [n, i]));

const AD = [0.64, -0.7684, 0]; // 右臂静止方向
const add = (p, d, l) => [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l];

export function restJoints() {
  const J = { hipC: [0, 0, 0.03], base: [0, 0.07, 0.02], mid: [0, 0.29, 0.03], chest: [0, 0.53, 0.02], head: [0, 0.74, -0.01], sh: [], el: [], hd: [], hip: [], kn: [], an: [] };
  for (const s of [-1, 1]) {
    const d = [AD[0] * s, AD[1], 0];
    const sh = [0.19 * s, 0.51, 0.02];
    J.sh.push(sh); J.el.push(add(sh, d, L_UPPER)); J.hd.push(add(sh, d, L_UPPER + L_FORE));
    const hip = [0.1 * s, 0, 0.03];
    J.hip.push(hip); J.kn.push([hip[0], -L_THIGH, 0.03]); J.an.push([hip[0], -L_THIGH - L_SHIN, 0.03]);
  }
  return J;
}
export const REST = restJoints();

const BUILDS = {
  normal: { w: 1, limb: 1, belly: 0, bust: 0, hip: 1 },
  heavy: { w: 1.2, limb: 1.24, belly: 0.055, bust: 0, hip: 1.12 },
  fem: { w: 0.86, limb: 0.84, belly: 0, bust: 1, hip: 1.02 },
};

function bodySDF(b) {
  const w = b.w;
  const L = b.limb;
  return (x, y, z) => {
    const ax = Math.abs(x);
    // 躯干
    let d = ell(ax, y, z, 0, 0.4, 0.025, 0.166 * w, 0.19, 0.117 * w);
    d = smin(d, ell(ax, y, z, 0.05, 0.46, 0.055, 0.098 * w, 0.1, 0.062), 0.05);
    d = smin(d, ell(ax, y, z, 0.068, 0.43, -0.05 - 0.012 * b.bust, 0.078 * w, 0.066, 0.05 + 0.014 * b.bust), 0.035);
    d = smin(d, ell(ax, y, z, 0, 0.2, 0.022 - b.belly * 0.5, (0.147 - 0.014 * b.bust) * w, 0.15, 0.106 * w + b.belly), 0.07);
    // 骨盆与臀
    let p = ell(ax, y, z, 0, 0.02, 0.03, 0.15 * b.hip, 0.105, 0.105 * w);
    p = smin(p, ell(ax, y, z, 0.07, -0.035, 0.075, 0.082 * b.hip, 0.09, 0.075), 0.04);
    // 夹克下摆比裤子宽一圈
    const hem = smax(ell(ax, y, z, 0, 0.115, 0.024, 0.168 * w * b.hip, 0.14, 0.128 * w + b.belly * 0.8), 0.062 - y, 0.012);
    // 斜方肌 / 领子
    d = smin(d, cone(ax, y, z, [0, 0.605, 0.03], [0.15 * w, 0.532, 0.028], 0.058, 0.044), 0.055);
    d = Math.min(smin(d, hem, 0.03), d);
    const collar = smax(cone(x, y, z, [0, 0.57, 0.022], [0, 0.638, 0.006], 0.082, 0.07), -cone(x, y, z, [0, 0.59, 0.02], [0, 0.74, 0], 0.06, 0.06), 0.008);
    d = smin(d, collar, 0.018);
    d = Math.min(d, cone(x, y, z, [0, 0.5, 0.02], [0, 0.72, -0.005], 0.055, 0.052));
    // 手臂
    const sx = 0.19;
    const el = [sx + AD[0] * L_UPPER, 0.51 + AD[1] * L_UPPER, 0.02];
    const hd = [sx + AD[0] * (L_UPPER + L_FORE), 0.51 + AD[1] * (L_UPPER + L_FORE), 0.02];
    let a = cone(ax, y, z, [sx - 0.01, 0.495, 0.02], el, 0.068 * L, 0.055 * L);
    a = smin(a, sph(ax, y, z, sx + 0.012, 0.497, 0.02, 0.076 * L), 0.04);
    a = smin(a, ell(ax, y, z, sx + AD[0] * 0.14, 0.51 + AD[1] * 0.14, 0.008, 0.055 * L, 0.066 * L, 0.055 * L), 0.03);
    let fa = cone(ax, y, z, el, hd, 0.055 * L, 0.041 * L);
    fa = smin(fa, sph(ax, y, z, el[0] + AD[0] * 0.07, el[1] + AD[1] * 0.07, 0.015, 0.053 * L), 0.04);
    fa = smin(fa, sph(ax, y, z, el[0] - 0.008, el[1] - 0.004, 0.042, 0.032 * L), 0.025); // 护肘
    const cuff = cone(ax, y, z, add(el, AD, 0.225), add(el, AD, 0.262), 0.0495 * L, 0.05 * L);
    a = smin(smin(a, fa, 0.03), cuff, 0.012);
    d = smin(d, a, 0.042);
    d = smin(d, p, 0.022);
    // 腿
    const hx = 0.1;
    let l = cone(ax, y, z, [hx, -0.02, 0.035], [hx, -L_THIGH, 0.025], 0.09 * b.hip * (0.5 + L * 0.5), 0.06 * L);
    l = smin(l, ell(ax, y, z, hx + 0.004, -0.17, 0.012, 0.079 * L, 0.17, 0.082 * L), 0.04);
    let sh = cone(ax, y, z, [hx, -L_THIGH, 0.025], [hx, -L_THIGH - L_SHIN, 0.035], 0.058 * L, 0.042 * L);
    sh = smin(sh, ell(ax, y, z, hx, -0.56, 0.055, 0.052 * L, 0.115, 0.05 * L), 0.035);
    sh = smin(sh, ell(ax, y, z, hx, -L_THIGH + 0.005, -0.026, 0.046 * L, 0.062, 0.028), 0.022); // 护膝
    l = smin(l, sh, 0.03);
    d = smin(d, l, 0.035);
    // 布料堆褶：肘、腋、腰、膝
    const ta = (ax - 0.19) * AD[0] + (y - 0.51) * AD[1];
    const fe = Math.max(0, 1 - Math.abs(ta - L_UPPER) / 0.13) * (ax > 0.24 ? 1 : 0);
    const fw = Math.max(0, 1 - Math.abs(y - 0.165) / 0.1) * (ax < 0.2 ? 1 : 0);
    const fk = Math.max(0, 1 - Math.abs(y + L_THIGH) / 0.14);
    d += fe * 0.0042 * Math.sin(ta * 150 + z * 40 + Math.sin(z * 60) * 1.2) + fw * 0.0038 * Math.sin(y * 125 + Math.sin(ax * 38 + z * 22) * 1.8) + fk * 0.0032 * Math.sin(y * 140 + z * 50 + x * 30);
    return d;
  };
}

// 靴子（右脚坐标，踝关节为原点，脚尖朝 -z）
function bootSDF(x, y, z) {
  let d = cone(x, y, z, [0, 0.23, 0.012], [0, 0.02, 0.008], 0.062, 0.05);
  d = smin(d, ell(x, y, z, 0, -0.035, -0.02, 0.047, 0.045, 0.085), 0.045);
  d = smin(d, ell(x, y, z, 0, -0.045, -0.13, 0.046, 0.033, 0.07), 0.035);
  d = smin(d, ell(x, y, z, 0, -0.035, 0.04, 0.04, 0.045, 0.045), 0.03);
  d = smax(d, -0.07 - y, 0.008);
  const sole = box(x, y, z, 0, -0.077, -0.05 + 0, 0.046 - 0.012 * Math.max(0, z - 0.02) * 10, 0.013, 0.145, 0.012);
  d = Math.min(d, sole);
  d = Math.min(d, box(x, y, z, 0, -0.09, 0.055, 0.037, 0.014, 0.036, 0.008));
  // 翻口、搭扣
  d = smin(d, smax(Math.abs(cone(x, y, z, [0, 0.2, 0.012], [0, 0.24, 0.012], 0.066, 0.068)) - 0.004, Math.abs(y - 0.225) - 0.012, 0.004), 0.008);
  for (const by of [0.15, 0.08, 0.01]) d = smin(d, smax(cone(x, y, z, [0, 0.23, 0.012], [0, -0.03, 0], 0.067, 0.056 + (by < 0.05 ? 0.008 : 0)), Math.abs(y - by) - 0.009, 0.004), 0.006);
  return d;
}

// 半握拳的手（右手），腕关节为原点：+y 指向指节，+z 掌心，+x 拇指侧
function handSDF(x, y, z) {
  let d = ell(x, y, z, 0, 0.045, -0.004, 0.041, 0.052, 0.019);
  d = smin(d, cone(x, y, z, [0, -0.02, 0], [0, 0.02, 0], 0.034, 0.03), 0.02);
  for (let i = 0; i < 4; i += 1) {
    const fx = -0.031 + i * 0.0205;
    const k = [0.92, 1, 1.03, 0.98][i];
    const r = 0.0118;
    const p0 = [fx, 0.082 * k, -0.008]; const p1 = [fx, 0.112 * k, 0.018]; const p2 = [fx, 0.094 * k, 0.05]; const p3 = [fx, 0.062, 0.052];
    let f = smin(cone(x, y, z, p0, p1, r * 1.12, r * 1.05), cone(x, y, z, p1, p2, r * 1.05, r), 0.006);
    f = smin(f, cone(x, y, z, p2, p3, r, r * 0.9), 0.006);
    d = smin(d, f, 0.0075);
    d = smin(d, sph(x, y, z, fx, 0.085 * k, -0.017, 0.0105), 0.006); // 护指节
  }
  const t = smin(cone(x, y, z, [0.03, 0.022, 0.008], [0.048, 0.05, 0.035], 0.0155, 0.0135), cone(x, y, z, [0.048, 0.05, 0.035], [0.03, 0.078, 0.062], 0.0132, 0.0115), 0.006);
  return smin(d, t, 0.012);
}

const cache = new Map();

export function bodyGeometry(build = 'normal', lod = 0) {
  const key = `${build}-${lod}`;
  if (cache.has(key)) return cache.get(key);
  const b = BUILDS[build];
  const f = bodySDF(b);
  const g = meshSDF(f, [-0.68, -0.86, -0.26, 0.68, 0.7, 0.26], lod ? 0.026 : 0.0135);
  finish(g, 'body');
  const parts = [g];
  for (const s of [-1, 1]) {
    const hand = meshSDF((x, y, z) => handSDF(s > 0 ? x : -x, y, z), [-0.075, -0.05, -0.05, 0.075, 0.145, 0.085], lod ? 0.0105 : 0.0058);
    const boot = meshSDF(bootSDF, [-0.09, -0.12, -0.22, 0.09, 0.26, 0.12], lod ? 0.016 : 0.0092);
    // 放到静止姿态：手的 y 轴沿小臂
    const i = s > 0 ? 1 : 0;
    const m = handRest(s);
    m.setPosition(...REST.hd[i]);
    hand.applyMatrix4(m);
    finish(hand, 'hand', i);
    boot.translate(REST.an[i][0], REST.an[i][1], REST.an[i][2]);
    finish(boot, 'boot', i);
    parts.push(hand, boot);
  }
  const out = mergeIndexed(parts);
  const si = out.attributes.skinIndex;
  out.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(si.array), 4));
  out.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 2);
  cache.set(key, out);
  return out;
}

export function handRest(s) {
  const y = new THREE.Vector3(AD[0] * s, AD[1], 0);
  const z = new THREE.Vector3(0, 0, -1);
  const x = new THREE.Vector3().crossVectors(y, z).normalize();
  return new THREE.Matrix4().makeBasis(x, y, z);
}

const seg = (x, y, z, a, b) => {
  const bx = b[0] - a[0]; const by = b[1] - a[1]; const bz = b[2] - a[2];
  let t = ((x - a[0]) * bx + (y - a[1]) * by + (z - a[2]) * bz) / (bx * bx + by * by + bz * bz);
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(x - a[0] - bx * t, y - a[1] - by * t, z - a[2] - bz * t);
};
const ss = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// 写入蒙皮权重与服装分区坐标 aZ=(臂, 腿, 沿肢体 t, 横向) / aK=材质类(0 衣裤,1 手套,2 靴)
function finish(g, kind, side = 0) {
  const P = g.attributes.position.array;
  const n = P.length / 3;
  const I = new Float32Array(n * 4);
  const W = new Float32Array(n * 4);
  const Z = new Float32Array(n * 4);
  const K = new Float32Array(n);
  const R = new Float32Array(P);
  const J = REST;
  for (let i = 0; i < n; i += 1) {
    const x = P[i * 3]; const y = P[i * 3 + 1]; const z = P[i * 3 + 2];
    const w = [];
    if (kind === 'hand') {
      w.push([side ? B.handR : B.handL, 1]);
      K[i] = 1;
      Z.set([1, 0, 1, 0], i * 4);
    } else if (kind === 'boot') {
      const k = ss(-0.03, 0.05, y - J.an[side][1]);
      w.push([side ? B.shinR : B.shinL, k], [side ? B.footR : B.footL, 1 - k]);
      K[i] = 2;
      Z.set([0, 1, 1, 0], i * 4);
    } else {
      const s = x < 0 ? 0 : 1;
      const sg = s ? 1 : -1;
      const ax = Math.abs(x);
      // 沿手臂
      const ta = (ax - 0.19) * AD[0] + (y - 0.51) * AD[1];
      const da = seg(x, y, z, J.sh[s], J.hd[s]);
      const dt = Math.max(0, seg(x, y, z, [0, 0.05, 0.02], [0, 0.55, 0.02]) - 0.1);
      let arm = ss(-0.055, 0.075, ta) * ss(-0.02, 0.05, dt - da + 0.075);
      if (ax > 0.24 && y < 0.5) arm = 1;
      const leg = ss(0.05, -0.12, y + (Math.abs(ax - 0.1) - 0.05) * 0.3) * (y < 0.06 ? 1 : 0);
      if (arm > 0) {
        const e = ss(L_UPPER - 0.045, L_UPPER + 0.045, ta);
        w.push([s ? B.uarmR : B.uarmL, arm * (1 - e)], [s ? B.farmR : B.farmL, arm * e]);
      }
      if (leg > 0) {
        const kn = ss(-L_THIGH + 0.055, -L_THIGH - 0.055, y);
        // 裆部左右平滑
        const o = ss(-0.045, 0.045, x * sg) ;
        const other = (1 - o) * leg * (1 - kn);
        w.push([s ? B.thighR : B.thighL, leg * (1 - kn) - other], [s ? B.shinR : B.shinL, leg * kn], [s ? B.thighL : B.thighR, other]);
      }
      const t = Math.max(0, 1 - arm - leg);
      if (t > 0) {
        const nk = ss(0.57, 0.66, y) * ss(0.12, 0.07, ax);
        const c = ss(0.2, 0.38, y);
        const sp = ss(0.02, 0.13, y);
        w.push([B.neck, t * nk], [B.chest, t * (1 - nk) * c], [B.spine, t * (1 - nk) * (1 - c) * sp], [B.pelvis, t * (1 - nk) * (1 - c) * (1 - sp)]);
      }
      Z[i * 4] = arm; Z[i * 4 + 1] = leg;
      Z[i * 4 + 2] = arm > 0.5 ? ta / (L_UPPER + L_FORE) : leg > 0.5 ? -y / (L_THIGH + L_SHIN) : 0;
      Z[i * 4 + 3] = arm > 0.5 ? (ax - 0.19) * -AD[1] + (y - 0.51) * AD[0] : ax - 0.1;
    }
    w.sort((a, b) => b[1] - a[1]);
    let sum = 0;
    for (let k = 0; k < 4 && k < w.length; k += 1) sum += w[k][1];
    for (let k = 0; k < 4 && k < w.length; k += 1) { I[i * 4 + k] = w[k][0]; W[i * 4 + k] = w[k][1] / sum; }
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(I, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(W, 4));
  g.setAttribute('aZ', new THREE.BufferAttribute(Z, 4));
  g.setAttribute('aK', new THREE.BufferAttribute(K, 1));
  g.setAttribute('aR', new THREE.BufferAttribute(R, 3));
}

// ---------------------------------------------------------------- 服装材质

// 背标：每个角色一枚
const emblemCache = new Map();
function emblem(text, sub, ink) {
  const key = `${text}|${sub}|${ink}`;
  if (emblemCache.has(key)) return emblemCache.get(key);
  const t = canvasTexture(512, 512, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.fillStyle = ink;
    c.strokeStyle = ink;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineWidth = 12;
    // 翅膀 + 圆环
    for (const s of [-1, 1]) for (let i = 0; i < 6; i += 1) {
      c.beginPath();
      c.moveTo(w / 2 + s * 78, 205 + i * 19);
      c.quadraticCurveTo(w / 2 + s * (170 - i * 8), 130 + i * 26, w / 2 + s * (236 - i * 24), 118 + i * 36);
      c.quadraticCurveTo(w / 2 + s * (170 - i * 10), 178 + i * 26, w / 2 + s * 78, 224 + i * 19);
      c.fill();
    }
    c.beginPath(); c.arc(w / 2, 250, 88, 0, 7); c.stroke();
    c.beginPath(); c.arc(w / 2, 250, 70, 0, 7); c.lineWidth = 4; c.stroke();
    // 骷髅
    c.beginPath(); c.arc(w / 2, 238, 42, 0, 7); c.fill();
    c.fillRect(w / 2 - 25, 266, 50, 34);
    c.globalCompositeOperation = 'destination-out';
    for (const s of [-1, 1]) { c.beginPath(); c.ellipse(w / 2 + s * 17, 242, 12, 14, s * 0.3, 0, 7); c.fill(); }
    c.beginPath(); c.moveTo(w / 2, 254); c.lineTo(w / 2 - 7, 268); c.lineTo(w / 2 + 7, 268); c.fill();
    for (let i = -2; i <= 2; i += 1) c.fillRect(w / 2 + i * 10 - 1.5, 278, 3, 22);
    c.globalCompositeOperation = 'source-over';
    c.font = 'italic 900 84px Impact, "Arial Black", "Microsoft YaHei", sans-serif';
    c.fillText(text, w / 2, 70, 480);
    c.font = '900 50px Impact, "Arial Black", "Microsoft YaHei", sans-serif';
    c.fillText(sub, w / 2, 402, 440);
  });
  emblemCache.set(key, t);
  return t;
}

// style: 0 皮夹克 / 1 连体赛车服 / 2 无袖背心露臂 / 3 警服 / 4 越野服
export function outfitMaterial(o) {
  const col = (h) => new THREE.Color(h);
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.6, metalness: 0 });
  return patch(mat, 'outfit', (sh) => {
    Object.assign(sh.uniforms, {
      tL: { value: TEX.get('leather') }, tN: { value: TEX.noise() }, tE: { value: emblem(o.emblem || 'BLOOD', o.sub || '血路', o.ink || '#f4efe2') },
      uJ: { value: col(o.jacket) }, uA: { value: col(o.stripe) }, uP: { value: col(o.pants) }, uG: { value: col(o.glove ?? 0x17181b) }, uSkin: { value: col(o.skin ?? 0xb97b56) }, uSt: { value: o.style || 0 }, uEm: { value: o.emblem === null ? 0 : 1 },
    });
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute vec4 aZ; attribute float aK; attribute vec3 aR; varying vec4 vZ; varying float vK; varying vec3 vRp,vRn; void main() { vZ=aZ; vK=aK; vRp=aR; vRn=normal;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec4 vZ; varying float vK; varying vec3 vRp,vRn; uniform sampler2D tL,tN,tE; uniform vec3 uJ,uA,uP,uG,uSkin; uniform float uSt,uEm;
      vec3 cN; float cR; float cM;
      vec4 tri(sampler2D t, vec3 p, vec3 n){ vec3 w=pow(abs(n),vec3(4.)); w/=w.x+w.y+w.z; return texture2D(t,p.zy)*w.x+texture2D(t,p.xz)*w.y+texture2D(t,p.xy)*w.z; }
      float ln(float d,float w){ float a=fwidth(d)+1e-5; return smoothstep(w+a,w-a*.5,abs(d)); }
      float st(float e,float x){ float a=fwidth(x)+1e-5; return smoothstep(e-a,e+a,x); }
      void main() { cR=.6; cM=0.;`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', `
      vec3 r=vRp, n=normalize(vRn); float ax=abs(r.x); float arm=st(.5,vZ.x), leg=st(.5,vZ.y), t=vZ.z, ac=vZ.w; float torso=(1.-arm)*(1.-leg);
      vec4 lt=tri(tL,r*3.6,n); float seam=0.; vec3 c; float shine=.52; float cloth=0.;
      // 褶皱：袖弯、腋下、腰、膝窝处更密
      float ty=arm>.5?t*.58:r.y; float fold=0.;
      { vec2 q=arm>.5?vec2(ac*2.2+r.z*2.,ty*9.):vec2((abs(n.z)>.5?r.x:r.z)*2.4,r.y*7.); float f1=texture2D(tN,q*.55+.2).r+texture2D(tN,q*1.3).r*.5; float k=arm>.5?.35+.9*smoothstep(.16,.0,abs(t-.5))+.5*smoothstep(.12,.0,t):leg>.5?.3+.9*smoothstep(.12,.0,abs(t-.5)-.03)+.7*smoothstep(.14,.0,t):.35+.8*smoothstep(.1,.0,abs(r.y-.17)); fold=f1*k; }
      // 夹克主体
      c=uJ; 
      if(uSt<.5){
        // 皮夹克：肩片、胸前双拉链、侧缝、袖条
        float yoke=st(.0,r.y-.455-ax*.12)*torso; c=mix(c,uJ*.72,yoke*.6); seam=max(seam,ln(r.y-.455-ax*.12,.0022)*torso);
        seam=max(seam,ln(abs(r.x)-.105,.002)*torso*step(r.y,.455)*step(.1,r.y));
        float sl=ln(ac-.012,.017)*arm*step(.0,ac)*step(.04,t); float edge=ln(abs(ac-.012)-.0215,.0018)*arm*step(.0,ac); c=mix(c,uA,max(sl,0.)*step(.05,t)); seam=max(seam,edge);
        float cs=torso*ln(r.y-.415+ax*.0,.016)*step(n.z,.35); c=mix(c,uA,cs); 
        float elb=arm*smoothstep(.075,.06,abs(t-.51))*step(.2,n.z); c=mix(c,uJ*.55,elb*.8); seam=max(seam,elb*ln(fract(t*46.)-.5,.12)*.8);
      } else if(uSt<1.5){
        // 赛车服：斜切色块
        float k1=st(.0,r.y-.45+ax*.42)*torso, k2=st(.0,.24-r.y-ax*.35)*torso; c=mix(c,uA,k1*step(r.z,.4)); c=mix(c,uA*.12+uJ*.1,k2);
        c=mix(c,uA,arm*st(.0,ac*2.+.0+t*.0)*step(.12,t)*step(t,.86)); c=mix(c,uJ*.16,arm*smoothstep(.09,.08,abs(t-.5))*step(.0,n.z));
        seam=max(seam,ln(r.y-.45+ax*.42,.003)*torso); seam=max(seam,ln(.24-r.y-ax*.35,.003)*torso);
        float ribs=torso*step(.6,abs(n.x))*step(r.y,.34)*step(.12,r.y); fold+=ribs*(.5+.5*sin(r.y*420.))*.35; shine=.4;
      } else if(uSt<2.5){
        // 牛仔马甲 + 光膀子纹身
        float frz=.006*sin(r.y*400.+r.z*300.); float vest=1.-st(.09+frz,vZ.x*.12+max(t,0.)); float sk=arm*st(.07+frz,t); vec3 skin=uSkin*(.86+.2*lt.b); 
        float tt=texture2D(tN,vec2(ac*1.7+r.z*1.4,t*.85)+uJ.rg).r; float tat=(1.-smoothstep(.012,.02,abs(abs(tt-.5)-.05)))+(1.-smoothstep(.006,.01,abs(tt-.5)))+smoothstep(.035,.03,abs(abs(t-.36)-.012))*0.; tat=clamp(tat+ln(t-.44,.012)+ln(t-.475,.004),0.,1.)*smoothstep(.1,.16,t)*smoothstep(.95,.88,t); skin=mix(skin,vec3(.03,.05,.07),tat*.8);
        c=uJ*(.75+.5*texture2D(tN,r.xy*1.7+r.z).r); c=mix(c,skin,sk); cloth=1.-sk; if(sk>.5){ fold*=.12; shine=.5; }
        seam=max(seam,(ln(ax-.085,.002)*step(n.z,0.)+ln(r.y-.44,.002)+ln(abs(ax-.085)-.028,.0018)*step(abs(r.y-.4),.03)*step(n.z,0.))*torso);
        float pt=torso*step(n.z,-.2)*step(length(vec2(ax-.085,r.y-.385)),.021); c=mix(c,uA,pt);
      } else if(uSt<3.5){
        // 警服
        c=uJ; float ep=torso*step(.52,r.y)*step(.08,ax)*step(.4,n.y); c=mix(c,uA,ep*.0); seam=max(seam,ln(abs(ax-.075)-.034,.0018)*step(abs(r.y-.39),.035)*step(n.z,0.)*torso); seam=max(seam,ln(r.y-.405,.0016)*step(abs(ax-.075),.034)*step(n.z,0.)*torso);
        float bdg=torso*step(n.z,0.)*step(length(vec2(r.x+.075,(r.y-.45)*.85)),.019); c=mix(c,vec3(.95,.72,.22),bdg); cM=max(cM,bdg); 
        float pat=arm*step(length(vec2(r.z-.02,(t-.13)*.6)),.03)*step(.2,ac*8.); c=mix(c,uA,pat); c=mix(c,vec3(.75,.95,.15),torso*smoothstep(.017,.015,abs(r.y-.3))*.95); cloth=1.; shine=.75;
      } else {
        // 越野服：大面积撞色 + 条纹
        float zz=fract((r.y+ax*.8)*9.); c=mix(uJ,uA,st(.52,zz)*st(.0,.44-r.y)*torso); c=mix(c,uA,arm*st(.5,fract(t*5.+ac*4.))); c=mix(c,vec3(.03),torso*st(.0,.17-r.y)); cloth=1.; shine=.72;
      }
      // 裤子
      vec3 pc=uP; bool suit=uSt>.5&&uSt<1.5; 
      { float side=ln(ac-.062,.016)*step(.05,t); if(suit){ pc=mix(uJ,uA,st(.0,ac-.01+(.35-t)*.2)*step(t,.4)); pc=mix(pc,uJ*.16,step(.4,t)*step(t,.6)*step(n.z,.2)); } else { pc=mix(pc,uA,side*(uSt>2.5?1.:.0)); }
        float kn=smoothstep(.085,.075,abs(t-.485))*step(n.z,-.1); pc=mix(pc,pc*.55+vec3(.004),kn); float ks=kn*ln(fract(t*40.)-.5,.1); 
        if(!suit&&uSt<3.5&&uSt!=3.){ float den=texture2D(tN,r.xy*9.).a*.18+texture2D(tN,r.xy*1.3+r.z).r*.5; pc*=.72+den; pc*=1.+.35*smoothstep(.45,.7,texture2D(tN,r.xy*.9).r)*smoothstep(.3,-.6,n.z); }
        seam=mix(seam,max(ln(ac-.075,.0018),ks*.8),leg); c=mix(c,pc,leg); cloth=mix(cloth,suit?0.:1.,leg); shine=mix(shine,suit?.42:.82,leg); }
      // 皮带
      float hipz=(1.-arm)*step(r.y,.075)*step(.03,r.y); if(!suit){ c=mix(c,vec3(.035,.028,.024),hipz); shine=mix(shine,.4,hipz); float bk=hipz*step(ax,.026)*step(n.z,-.3); c=mix(c,vec3(.8,.76,.66),bk); cM=max(cM,bk); shine=mix(shine,.25,bk); }
      else if(r.y<.03&&leg<.5) c=uJ;
      if(r.y<.03&&leg<.5&&!suit){ c=uP*(cloth>.5?.8:1.); shine=.82; cloth=1.; }
      // 拉链 / 领口 / 脖子
      float zip=torso*step(n.z,.0)*step(.08,r.y)*step(r.y,.6)*(uSt>1.5&&uSt<2.5?0.:uSt>3.5?0.:1.); float zp=ln(r.x+(uSt<.5?.018:0.)-(uSt<.5?(r.y-.3)*.12:0.),.0045)*zip; c=mix(c,vec3(.7)*(.4+.6*step(.5,fract(r.y*170.))),zp); cM=max(cM,zp); shine=mix(shine,.3,zp);
      float neck=torso*step(.645,r.y)*step(ax,.085); vec3 nk=uSt<1.5?vec3(.03,.03,.035):uSkin; c=mix(c,nk*(.85+.2*lt.b),neck); fold*=1.-neck; if(neck>.5){ shine=.7; seam=0.; }
      // 背标
      if(uEm>.5&&n.z>.25&&torso>.5){ vec2 eu=vec2(.5-r.x/.27,(r.y-.215)/.27); eu.x=1.-eu.x; if(eu.x>0.&&eu.x<1.&&eu.y>0.&&eu.y<1.){ vec4 e=texture2D(tE,vec2(eu.x,eu.y)); c=mix(c,e.rgb,e.a*.92*smoothstep(.3,.5,n.z)); } }
      // 手套 / 靴子
      if(vK>.5&&vK<1.5){ c=uG*(.75+.5*lt.b); shine=.5; fold=lt.b*.4; seam=0.; cloth=0.; cM=0.; }
      if(vK>1.5){ c=vec3(.022,.02,.02)*(.8+.5*lt.b); shine=.38; fold=texture2D(tN,vec2(r.x*4.,r.y*9.)).r*.5; seam=0.; cloth=0.; cM=0.; if(r.y<-.935){ c=vec3(.03); shine=.9; } if(suit&&r.y>-.9) c=mix(uA*.9,uJ*.3,st(.0,sin(r.y*60.))); }
      c*=(cloth>.5?1.:.72+.42*lt.b); c*=1.-.62*seam; float dirt=texture2D(tN,r.xy*.8+r.z*.7).r; c*=.82+.3*dirt; c=mix(c,vec3(.16,.13,.1),smoothstep(.55,.8,dirt)*smoothstep(-.4,-.95,r.y)*.35);
      diffuseColor.rgb=c; cR=clamp(shine+(lt.a-.6)*.35+(dirt-.5)*.2,.12,1.); 
      vec2 fg=vec2(dFdx(fold),dFdy(fold)); vec3 px=dFdx(-vViewPosition), py=dFdy(-vViewPosition); vec3 N0=normalize(vNormal); vec3 R1=cross(py,N0), R2=cross(N0,px); float det=dot(px,R1); float amp=.0095; vec3 g=sign(det)*(fg.x*R1+fg.y*R2)*amp; float h2=lt.b*.0006*(cloth>.5?.4:1.)-seam*.0012; vec2 hg=vec2(dFdx(h2),dFdy(h2)); g+=sign(det)*(hg.x*R1+hg.y*R2)*smoothstep(9.,2.5,length(vViewPosition)); cN=normalize(abs(det)*N0-g);`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'normal_fragment_maps', 'normal=cN;');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'roughnessmap_fragment', 'float roughnessFactor=cR;');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'metalnessmap_fragment', 'float metalnessFactor=cM;');
    // 布料/皮革边缘的柔光
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'opaque_fragment', 'outgoingLight+=diffuseColor.rgb*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.)*.28*(1.-cM);\n#include <opaque_fragment>');
  });
}

// 直接写骨矩阵的骨架：姿态由 rider.js 的 IK 算出，不走 Object3D 层级
export class DirectSkeleton extends THREE.Skeleton {
  constructor() {
    super(BONES.map(() => new THREE.Bone()));
    this.calculateInversesIdentity();
  }

  calculateInversesIdentity() {
    this.boneInverses = this.bones.map(() => new THREE.Matrix4());
    for (let i = 0; i < this.bones.length; i += 1) new THREE.Matrix4().toArray(this.boneMatrices, i * 16);
  }

  update() {
    if (this.boneTexture !== null) this.boneTexture.needsUpdate = true;
  }
}
