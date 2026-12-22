import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Parts, canvasTexture } from './parts.js';
import { patch, replaceChunk } from '../gfx/atmosphere.js';
import { TEX } from '../gfx/bake.js';
import { noise2, fbm2 } from '../core/util.js';
import { tubeVar } from '../gfx/shape.js';

// 新一代路边物件：凿面岩石、层状台地、棱纹仙人掌、霓虹招牌、全息广告等。

const rockMats = new Map();
export function rockMaterial(kind) {
  if (rockMats.has(kind)) return rockMats.get(kind);
  const strata = kind === 'red';
  const m = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }), `rock-${kind}`, (sh) => {
    sh.uniforms.tK = { value: TEX.get('rock') };
    sh.uniforms.tN = { value: TEX.noise() };
    sh.vertexShader = sh.vertexShader.replace('void main() {', `varying vec3 vP,vNl; void main() { vP=position; vNl=normal;
      #ifdef USE_INSTANCING
        vP=position*length(instanceMatrix[0].xyz)+instanceMatrix[3].y*0.;
      #endif`);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vP,vNl; uniform sampler2D tK,tN; vec2 kn; vec2 ku; void main() {');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', `#include <color_fragment>
      vec3 w=pow(abs(normalize(vNl)),vec3(5.)); w/=w.x+w.y+w.z; vec4 a=texture2D(tK,vP.zy*.22), b=texture2D(tK,vP.xz*.22), c=texture2D(tK,vP.xy*.22); vec4 k=a*w.x+b*w.y+c*w.z; kn=(k.xy-.5)*2.8; ku=w.x>.5?vP.zy:w.y>.5?vP.xz:vP.xy;
      diffuseColor.rgb*=.3+1.5*k.b; float n=texture2D(tN,vP.xy*.05+vP.z*.03).r; diffuseColor.rgb*=.8+.4*n;
      ${strata ? 'float s=vP.y+n*2.2; float bd=texture2D(tN,vec2(.3,s*.035)).r; diffuseColor.rgb*=mix(vec3(.78,.66,.62),vec3(1.22,1.1,.96),smoothstep(.35,.65,bd));' : ''}
      ${kind === 'snow' ? 'float sn=smoothstep(.35,.68,normalize(vNl).y+(k.b-.4)*.5); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.9,.94,1.),sn);' : ''}
      ${kind === 'gray' ? 'float ms=smoothstep(.5,.8,normalize(vNl).y*.6+n*.7); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.16,.2,.07)*(.6+k.b),ms*.7);' : ''}`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'normal_fragment_maps', 'normal=bump(normal,-vViewPosition,ku,kn);');
  });
  rockMats.set(kind, m);
  return m;
}

function chisel(rnd, detail, planes, rough) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position;
  const P = [];
  for (let i = 0; i < planes; i += 1) { const n = new THREE.Vector3(rnd() - 0.5, (rnd() - 0.5) * 0.9, rnd() - 0.5).normalize(); P.push([n, 0.55 + rnd() * 0.35]); }
  const v = new THREE.Vector3();
  const sd = rnd() * 50;
  for (let i = 0; i < p.count; i += 1) {
    v.fromBufferAttribute(p, i);
    for (const [n, d] of P) { const k = v.dot(n) - d; if (k > 0) v.addScaledVector(n, -k * 0.94); }
    const f = noise2(v.x * 2.4 + sd, v.y * 2.4 + v.z * 1.7, 3) * 0.6 + noise2(v.x * 6 + v.z * 4, v.y * 6 + sd, 5) * 0.3;
    v.multiplyScalar(1 + f * rough);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

function finish(g, color) {
  g.deleteAttribute('uv');
  // 合并重复顶点求平滑法线，再保留一些硬边感
  const p = g.attributes.position;
  const map = new Map();
  g.computeVertexNormals();
  const n = g.attributes.normal;
  const key = (i) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  for (let i = 0; i < p.count; i += 1) { const k = key(i); const a = map.get(k) || [0, 0, 0]; a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i); map.set(k, a); }
  for (let i = 0; i < p.count; i += 1) { const a = map.get(key(i)); const l = Math.hypot(...a) || 1; n.setXYZ(i, n.getX(i) * 0.35 + (a[0] / l) * 0.65, n.getY(i) * 0.35 + (a[1] / l) * 0.65, n.getZ(i) * 0.35 + (a[2] / l) * 0.65); }
  const c = new THREE.Color(color);
  const A = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i += 1) { A[i * 3] = c.r; A[i * 3 + 1] = c.g; A[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(A, 3));
  return g;
}

export function rocks(rnd, v, color, kind) {
  const list = [];
  const n = 1 + Math.floor(rnd() * 3);
  for (let i = 0; i < n; i += 1) {
    const r = (i === 0 ? 1.25 : 0.55) + rnd() * 0.75;
    const g = chisel(rnd, 3, 11, 0.16);
    g.scale(r * (1 + rnd() * 0.5), r * (0.65 + rnd() * 0.5), r * (1 + rnd() * 0.4));
    g.rotateY(rnd() * 6);
    g.translate(i ? (rnd() - 0.5) * 3 : 0, r * 0.3, i ? (rnd() - 0.5) * 3 : 0);
    list.push(finish(g, color));
  }
  return [{ geo: mergeGeometries(list), mat: rockMaterial(kind) }];
}

// 台地：带崖壁与坡积扇
export function mesaRock(rnd, v) {
  const R = 13 + rnd() * 15;
  const H = 20 + rnd() * 26;
  const g = new THREE.CylinderGeometry(1, 1, 1, 56, 22, false);
  g.translate(0, 0.5, 0);
  const q = g.toNonIndexed();
  const p = q.attributes.position;
  const sd = rnd() * 90;
  for (let i = 0; i < p.count; i += 1) {
    const x = p.getX(i); const y = p.getY(i); const z = p.getZ(i);
    const l = Math.hypot(x, z);
    const a = Math.atan2(z, x);
    const talus = y < 0.38 ? 1.75 - (y / 0.38) * 0.62 : 1.13 - Math.min(1, (y - 0.38) / 0.05) * 0.1 - (y - 0.38) * 0.06;
    const col = 1 + 0.16 * noise2(Math.cos(a) * 3 + sd, Math.sin(a) * 3, 4) + 0.07 * Math.abs(noise2(Math.cos(a) * 11 + sd, Math.sin(a) * 11 + y * 2, 5));
    const r = l * R * talus * col;
    const step = y > 0.38 ? 0.35 * Math.sin(y * 42) * l : 0;
    p.setXYZ(i, Math.cos(a) * (r + step), y * H * (l > 0.02 ? 1 : 1) + (y > 0.98 ? fbm2(x * 3 + sd, z * 3, 2, 3) * 1.8 : 0), Math.sin(a) * (r + step));
  }
  return [{ geo: finish(q, [0xa8552f, 0xb5623a, 0x9c4c2c][v % 3]), mat: rockMaterial('red') }];
}

let cactusM = null;
function cactusMaterial() {
  if (cactusM) return cactusM;
  cactusM = patch(new THREE.MeshStandardMaterial({ roughness: 0.72 }), 'cactus', (sh) => {
    sh.uniforms.tN = { value: TEX.noise() };
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute vec3 aC; varying vec3 vC; varying vec3 vP; void main() { vC=aC; vP=position;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vC; varying vec3 vP; uniform sampler2D tN; void main() {');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', 'float n=texture2D(tN,vP.xy*.2).r; float sp=smoothstep(.72,.9,vC.x)*step(.55,fract(vC.y*9.)); diffuseColor.rgb=mix(vec3(.10,.17,.055),vec3(.26,.36,.13),vC.x)*(.7+.6*n)+sp*vec3(.35,.3,.18); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.3,.24,.14),smoothstep(.9,.0,vP.y)*.6);');
  });
  return cactusM;
}
export function saguaroPlant(rnd, v) {
  const list = [];
  const ribs = 14;
  const add = (pts) => {
    const seg = 26; const rad = ribs * 4;
    const g = tubeVar(pts, { seg, radial: rad, cap: false });
    const p = g.attributes.position;
    const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(q[0], q[1], q[2])));
    const C = new Float32Array(p.count * 3);
    for (let i = 0; i <= seg; i += 1) { const c = curve.getPointAt(i / seg); for (let k = 0; k <= rad; k += 1) { const j = i * (rad + 1) + k; const rb = Math.cos((k / rad) * Math.PI * 2 * ribs); const f = 1 + rb * 0.11; p.setXYZ(j, c.x + (p.getX(j) - c.x) * f, c.y + (p.getY(j) - c.y) * f, c.z + (p.getZ(j) - c.z) * f); C[j * 3] = rb * 0.5 + 0.5; C[j * 3 + 1] = (i / seg) * 5; } }
    g.setAttribute('aC', new THREE.BufferAttribute(C, 3));
    g.computeVertexNormals();
    g.deleteAttribute('uv');
    list.push(g);
  };
  const H = 3.6 + rnd() * 2.8;
  add([[0, -0.2, 0, 0.27], [0, H * 0.3, 0, 0.33], [0, H * 0.75, 0, 0.32], [0, H * 0.95, 0, 0.25], [0, H, 0, 0.03]]);
  const arms = [2, 1, 3][v % 3];
  for (let i = 0; i < arms; i += 1) {
    const a = i * 2.3 + v;
    const y = H * (0.32 + rnd() * 0.28);
    const o = 0.75 + rnd() * 0.3;
    const u = 1 + rnd() * 1.4;
    const X = Math.cos(a); const Z = Math.sin(a);
    add([[X * 0.15, y, Z * 0.15, 0.17], [X * o * 0.7, y + 0.05, Z * o * 0.7, 0.2], [X * o, y + 0.4, Z * o, 0.21], [X * o * 1.02, y + u, Z * o * 1.02, 0.19], [X * o * 1.02, y + u + 0.28, Z * o * 1.02, 0.02]]);
  }
  return [{ geo: mergeGeometries(list), mat: cactusMaterial() }];
}

// ---------------------------------------------------------------- 霓虹

const NEON = [
  ['拉面', '#ff3b30', '#ffd76a'], ['酒吧', '#ff2d95', '#7af0ff'], ['电玩', '#2de2ff', '#ff5ad0'], ['旅馆', '#ff9a2d', '#fff0c0'], ['网吧', '#5cff8a', '#ffffff'], ['KTV', '#b26bff', '#ffd1ff'],
  ['当铺', '#ff3b30', '#ffe08a'], ['麻辣烫', '#ff5a1f', '#ffe08a'], ['桌球', '#38b6ff', '#d8ffff'], ['修车', '#ffd23d', '#ffffff'], ['24H', '#ff2d55', '#ffffff'], ['暴走', '#ff3b30', '#ffd23d'],
];
export const NEON_N = NEON.length;
const neonCache = new Map();
function neonMat(i, vertical) {
  const key = `${i}-${vertical}`;
  if (neonCache.has(key)) return neonCache.get(key);
  const [t, a, b] = NEON[i % NEON.length];
  const chars = [...t];
  const S = 150;
  const n = vertical && chars.length <= 3 ? chars.length : 1;
  const W = vertical ? 220 : 90 + S * t.length * 0.95;
  const H = vertical ? 80 + S * (n === 1 ? 1 : n) : 220;
  const tex = canvasTexture(W, H, (c) => {
    c.fillStyle = '#0a0a12'; c.fillRect(0, 0, W, H);
    c.lineJoin = 'round';
    c.shadowColor = a; c.shadowBlur = 26;
    c.strokeStyle = a; c.lineWidth = 9; c.strokeRect(16, 16, W - 32, H - 32);
    c.shadowBlur = 8; c.strokeStyle = b; c.lineWidth = 3; c.strokeRect(29, 29, W - 58, H - 58);
    c.font = `900 ${vertical ? 140 : 150}px "Microsoft YaHei", "Arial Black", sans-serif`;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    const put = (s, x, y, mw) => { c.shadowColor = a; c.shadowBlur = 34; c.strokeStyle = a; c.lineWidth = 12; c.strokeText(s, x, y, mw); c.shadowBlur = 12; c.fillStyle = b; c.fillText(s, x, y, mw); };
    if (vertical && n > 1) chars.forEach((s, k) => put(s, W / 2, 40 + S * (k + 0.54), 150)); else put(t, W / 2, H / 2 + 6, W - 70);
  });
  const m = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.7, 1.7, 1.7) });
  neonCache.set(key, [m, W, H]);
  return neonCache.get(key);
}

// 竖招牌：垂直于墙面伸向马路，正反两面
export function neonSign(rnd, v, night) {
  const P = new Parts();
  const [mat, W, H] = neonMat(v, true);
  const h = 3.4 + (v % 3) * 0.8;
  const w = (h * W) / H;
  P.box(w + 0.12, h + 0.12, 0.26, 0x15161c, w / 2 + 0.5, h / 2, 0, { metal: true });
  for (const y of [0.3, h - 0.3]) P.box(0.6, 0.08, 0.08, 0x2a2c34, 0.22, y, 0, { metal: true });
  P.layer(new THREE.PlaneGeometry(w, h), mat, { p: [w / 2 + 0.5, h / 2, 0.14] });
  P.layer(new THREE.PlaneGeometry(w, h), mat, { p: [w / 2 + 0.5, h / 2, -0.14], r: [0, Math.PI, 0] });
  return P;
}
// 楼面横招牌
export function neonWide(rnd, v) {
  const P = new Parts();
  const [mat, W, H] = neonMat(v, false);
  const h = 1.9 + (v % 3) * 0.5;
  const w = (h * W) / H;
  P.box(w + 0.14, h + 0.14, 0.24, 0x15161c, 0, h / 2, 0, { metal: true });
  P.layer(new THREE.PlaneGeometry(w, h), mat, { p: [0, h / 2, 0.13] });
  return P;
}

// 全息女郎广告屏（动态扫描线）
let holoM = null;
export function holoAd(rnd, v) {
  if (!holoM) {
    holoM = [0, 1, 2].map((k) => {
      const tex = canvasTexture(512, 1024, (c, w, h) => {
        const g = c.createLinearGradient(0, 0, 0, h);
        const cs = [['#12043a', '#ff2d95', '#2de2ff'], ['#021c2c', '#20ffd0', '#ffe24a'], ['#2c0410', '#ff5a1f', '#ffd23d']][k];
        g.addColorStop(0, cs[0]); g.addColorStop(0.55, cs[1]); g.addColorStop(1, cs[0]);
        c.fillStyle = g; c.fillRect(0, 0, w, h);
        c.globalAlpha = 0.5;
        for (let i = 0; i < 26; i += 1) { c.strokeStyle = cs[2]; c.lineWidth = 2; c.beginPath(); c.arc(w / 2, h * 0.42, 40 + i * 24, 0, 7); c.stroke(); }
        c.globalAlpha = 1;
        c.fillStyle = '#0a0410';
        // 骑手剪影
        c.save(); c.translate(w / 2, h * 0.5); c.scale(1.25, 1.25);
        c.beginPath(); c.arc(-86, 92, 52, 0, 7); c.arc(98, 92, 54, 0, 7); c.fill();
        c.beginPath(); c.moveTo(-120, 40); c.lineTo(-70, -8); c.lineTo(20, -18); c.lineTo(80, 10); c.lineTo(150, -22); c.lineTo(110, 60); c.lineTo(-60, 88); c.fill();
        c.beginPath(); c.moveTo(-52, 0); c.quadraticCurveTo(-28, -88, 44, -58); c.lineTo(86, 10); c.lineTo(20, 40); c.fill();
        c.beginPath(); c.ellipse(-46, -72, 34, 30, 0.3, 0, 7); c.fill(); c.restore();
        c.fillStyle = '#ffffff'; c.textAlign = 'center'; c.shadowColor = cs[2]; c.shadowBlur = 30;
        c.font = 'italic 900 118px Impact, "Microsoft YaHei", sans-serif';
        c.fillText([['血路杯'], ['幻影 EV'], ['NITRO']][k][0], w / 2, h * 0.17, 470);
        c.font = '900 54px "Microsoft YaHei", sans-serif';
        c.fillText(['今夜 · 生死由速', '零排放 · 零怜悯', '喝了就能飞'][k], w / 2, h * 0.88, 470);
      });
      const m = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.35, 1.35, 1.35) });
      patch(m, 'holo', (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float uTime; void main() {');
        sh.fragmentShader = replaceChunk(sh.fragmentShader, 'map_fragment', 'vec2 u=vMapUv; float gl=step(.985,fract(sin(floor(uTime*9.)*12.9)*437.)); u.x+=gl*.05*sin(u.y*60.); vec3 c=vec3(texture2D(map,u+vec2(.004,0.)).r,texture2D(map,u).g,texture2D(map,u-vec2(.004,0.)).b); c*=.78+.22*sin(u.y*700.); c*=1.+.6*smoothstep(.04,.0,abs(fract(u.y-uTime*.18)-.5)); diffuseColor.rgb*=c;');
      });
      return m;
    });
  }
  const P = new Parts();
  P.box(6.3, 12.3, 0.3, 0x0e0f14, 0, 6.15, 0, { metal: true });
  P.layer(new THREE.PlaneGeometry(6, 12), holoM[v % 3], { p: [0, 6.15, 0.17] });
  return P;
}

// 楼顶杂物：水塔、空调、天线、航标灯
export function roofJunk(rnd, v) {
  const P = new Parts();
  P.box(3.4, 1.7, 3, 0x4a4c52, 0, 0.85, 0, { shade: 0.04 });
  for (let i = 0; i < 4; i += 1) P.box(1.1, 0.8, 0.9, 0x8a8d92, -3 + i * 1.5, 0.4, 2.6);
  if (v % 2) { P.cyl(1.2, 1.2, 2.3, 14, 0x5a4634, 3.6, 2.4, -1); P.cone(1.3, 0.9, 14, 0x3c3028, 3.6, 4, -1); for (const [x, z] of [[2.9, -1.7], [4.3, -1.7], [2.9, -0.3], [4.3, -0.3]]) P.box(0.12, 1.3, 0.12, 0x3a3c42, x, 0.65, z); }
  P.box(0.09, 7, 0.09, 0x6a6e76, -1.2, 3.5, -1);
  for (let y = 2; y < 7; y += 1.2) P.box(0.9, 0.04, 0.04, 0x6a6e76, -1.2, y, -1);
  P.sphere(0.16, 8, 6, 0xff1010, -1.2, 7.1, -1, { glow: true });
  return P;
}
