import * as THREE from 'three';
import { ell, sph, cone, box, smin, smax, meshSDF, len3 } from '../gfx/sdf.js';
import { patch, replaceChunk } from '../gfx/atmosphere.js';
import { TEX } from '../gfx/bake.js';

// 头部：五官、发型、胡须与 4 类头盔全部 SDF 雕刻。坐标以头心为原点，-z 为面朝方向。

const cache = new Map();
const cached = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
const wob = (x, y, z, f, a) => Math.sin(x * f + 1.3) * Math.sin(y * f * 1.1 + 0.7) * Math.sin(z * f * 0.9 + 2.1) * a;

// ---------------------------------------------------------------- 脸

function faceSDF(o = {}) {
  const jw = o.jaw ?? 1;
  const fem = o.fem ? 1 : 0;
  const nose = o.nose ?? 1;
  const fat = o.fat ?? 0;
  const brow = (o.brow ?? 1) * (fem ? 0.55 : 1);
  return (x, y, z) => {
    const ax = Math.abs(x);
    let d = ell(ax, y, z, 0, 0.034, 0.014, 0.0755, 0.09, 0.094);
    d = smin(d, ell(ax, y, z, 0, 0.03, -0.045, 0.062, 0.068, 0.046), 0.03); // 前额
    d = smin(d, ell(ax, y, z, 0, -0.04, -0.03, (0.055 - fem * 0.004) * jw + fat * 0.012, 0.06, 0.058), 0.035);
    d = smin(d, ell(ax, y, z, 0.042 * jw + fat * 0.008, -0.062 - fem * -0.006, -0.012, 0.018 + fat * 0.012, 0.026, 0.034), 0.03 - fem * 0.008); // 下颌角
    d = smin(d, ell(ax, y, z, 0.007 * jw, -0.096 + fem * 0.004, -0.066, 0.0175 * jw - fem * 0.003, 0.0145, 0.017), 0.028); // 下巴
    d = smin(d, sph(ax, y, z, 0.043, -0.016, -0.06, 0.0195), 0.028); // 颧骨
    d = smin(d, cone(ax, y, z, [0.012, 0.026 + fem * 0.004, -0.0835], [0.044, 0.028 + fem * 0.005, -0.068], 0.0092 * brow, 0.008 * brow), 0.018); // 眉弓
    // 眼窝
    d = smax(d, -ell(ax, y, z, 0.0305, 0.0045, -0.1005, 0.0195, 0.0135, 0.021), 0.014);
    // 眼睑包住眼球
    const lid = smax(sph(ax, y, z, 0.0305, 0.003, -0.0715, 0.0148), -ell(ax, y, z, 0.0305, 0.0022, -0.09, 0.0146, 0.0058 + fem * 0.0012, 0.02), 0.0022);
    d = smin(d, lid, 0.0045);
    // 鼻
    let n = cone(ax, y, z, [0, 0.013, -0.0865], [0, -0.022, -0.1075 - 0.003 * nose], 0.0066, 0.0088 * nose);
    n = smin(n, sph(ax, y, z, 0, -0.0265, -0.1055 - 0.003 * nose, 0.0098 * nose), 0.007);
    n = smin(n, sph(ax, y, z, 0.0105 * nose, -0.0285, -0.0965, 0.0072 * nose), 0.007);
    n = smax(n, -sph(ax, y, z, 0.0062 * nose, -0.0345, -0.1015, 0.0034), 0.003);
    d = smin(d, n, 0.0105);
    // 嘴
    d = smin(d, ell(ax, y, z, 0, -0.056, -0.072, 0.03, 0.022, 0.02), 0.018);
    const ly = -0.0555 + ax * ax * (o.smile ?? -4);
    let lip = ell(ax, y, z, 0.0055, ly + 0.0042, -0.0888, 0.0175 + fem * 0.001, 0.0046 + fem * 0.0012, 0.0065);
    lip = smin(lip, ell(ax, y, z, 0, ly - 0.0062, -0.0872, 0.0165, 0.0056 + fem * 0.0014, 0.0068), 0.002);
    d = smin(d, lip, 0.0055);
    d = smax(d, -ell(ax, y, z, 0, ly - 0.0006, -0.0955, 0.0235, 0.0012, 0.009), 0.0022);
    d = smax(d, -cone(ax, y, z, [0.018, -0.03, -0.0985], [0.0275, -0.05, -0.0905], 0.0018, 0.0024), 0.009); // 法令纹
    // 耳
    const ear = smax(ell(ax, y, z, 0.0775, 0.0, 0.012, 0.0095, 0.0285, 0.0175), -ell(ax, y, z, 0.086, 0.001, 0.009, 0.0065, 0.019, 0.0105), 0.004);
    d = smin(d, ear, 0.007);
    // 脖子
    d = smin(d, cone(x, y, z, [0, -0.05, 0.018], [0, -0.2, 0.028], 0.05 - fem * 0.008 + fat * 0.012, 0.055 - fem * 0.008 + fat * 0.012), 0.025);
    return d;
  };
}

const HAIR = {
  short: (x, y, z) => smax(ell(x, y, z, 0, 0.042, 0.018, 0.083, 0.094, 0.1) + wob(x, y, z, 210, 0.0025), -(y - 0.054 + Math.max(-0.022, z + 0.05) * 1.2), 0.01),
  slick: (x, y, z) => {
    let d = smax(ell(x, y, z, 0, 0.048, 0.022, 0.0825, 0.094, 0.105) + Math.sin(x * 420) * 0.0011, -(y - 0.05 + (z + 0.04) * 0.75), 0.008);
    d = smin(d, ell(x, y, z, 0.012, 0.118, -0.05, 0.05, 0.022, 0.042) + Math.sin(x * 380 + z * 120) * 0.0012, 0.02);
    return d;
  },
  mohawk: (x, y, z) => {
    let d = smax(ell(x, y, z, 0, 0.036, 0.016, 0.0785, 0.092, 0.097), -(y - 0.05 + (z + 0.03) * 0.8), 0.006);
    for (let i = 0; i < 8; i += 1) {
      const a = -0.95 + i * 0.36;
      const r0 = [0, 0.034 + Math.cos(a) * 0.078, 0.014 + Math.sin(a) * 0.082];
      const l = 0.085 - Math.abs(i - 2.4) * 0.006;
      d = smin(d, cone(x * 1.7, y, z, r0, [0, r0[1] + Math.cos(a - 0.1) * l, r0[2] + Math.sin(a - 0.05) * l], 0.02, 0.0035), 0.012);
    }
    return d;
  },
  long: (x, y, z) => {
    const ax = Math.abs(x);
    let d = smax(ell(x, y, z, 0, 0.044, 0.018, 0.0855, 0.096, 0.103), -(y - 0.046 + (z + 0.045) * 0.95), 0.01);
    d = smin(d, cone(ax, y, z, [0.062, 0.05, -0.028], [0.086, -0.1, 0.012], 0.022, 0.02), 0.02);
    d = smin(d, cone(ax, y, z, [0.05, 0.03, 0.07], [0.055, -0.2, 0.06], 0.045, 0.034), 0.035);
    return d + Math.sin(x * 330 + y * 60) * 0.0016;
  },
  bob: (x, y, z) => {
    const ax = Math.abs(x);
    let d = smax(ell(x, y, z, 0, 0.043, 0.018, 0.087, 0.097, 0.104), smin(-(y - 0.028 + (z + 0.06) * 1.6), z + 0.055, 0.01), 0.01);
    d = smin(d, cone(ax, y, z, [0.07, 0.03, -0.03], [0.08, -0.07, -0.032], 0.02, 0.016), 0.02);
    d = smin(d, ell(ax, y, z, 0, -0.03, 0.055, 0.078, 0.065, 0.05), 0.03);
    return d + Math.sin(x * 330 + y * 40) * 0.0014;
  },
  tied: (x, y, z) => {
    let d = smax(ell(x, y, z, 0, 0.041, 0.018, 0.081, 0.094, 0.1) + Math.sin(x * 400) * 0.0009, -(y - 0.05 + (z + 0.05) * 0.85), 0.008);
    d = smin(d, ell(x, y, z, 0, 0.09, 0.108, 0.026, 0.026, 0.024), 0.012);
    return d;
  },
};

const BEARD = {
  full: (f) => (x, y, z) => {
    const ax = Math.abs(x);
    let d = f(x, y, z) - 0.012 - wob(x, y, z, 260, 0.003);
    d = smax(d, y + 0.034 - Math.max(0, ax - 0.03) * 0.75, 0.006);
    d = smax(d, -(y + 0.125), 0.02);
    d = smax(d, z - 0.0, 0.01);
    d = smax(d, -ell(ax, y, z, 0, -0.058, -0.095, 0.019, 0.0105, 0.03), 0.004);
    return smin(d, ell(ax, y, z, 0, -0.118, -0.055, 0.036, 0.034, 0.028) - wob(x, y, z, 220, 0.0035), 0.02);
  },
  viking: (f) => (x, y, z) => {
    const ax = Math.abs(x);
    let d = BEARD.full(f)(x, y, z);
    d = smin(d, cone(ax, y, z, [0.012, -0.12, -0.066], [0.006, -0.235, -0.052], 0.03, 0.013) - Math.sin(y * 190) * 0.004, 0.02);
    return d;
  },
  mustache: (f) => (x, y, z) => {
    const ax = Math.abs(x);
    return cone(ax, y, z, [0.004, -0.043, -0.1], [0.03, -0.053, -0.083], 0.0072, 0.0035) - wob(x, y, z, 300, 0.0015);
  },
  goatee: (f) => (x, y, z) => {
    const ax = Math.abs(x);
    let d = smax(f(x, y, z) - 0.0055, smax(ax - 0.021, y + 0.071, 0.004), 0.005);
    d = smin(d, cone(ax, y, z, [0.004, -0.044, -0.0985], [0.0245, -0.056, -0.086], 0.004, 0.003), 0.003);
    return d;
  },
};

const hairMat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.55, metalness: 0.05 });

function skinMaterial(o) {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.52 });
  return patch(mat, 'skin', (sh) => {
    Object.assign(sh.uniforms, {
      uS: { value: new THREE.Color(o.skin ?? 0xc48a66) }, uH: { value: new THREE.Color(o.hairColor ?? 0x1a1310) }, uLip: { value: new THREE.Color(o.lip ?? 0x9c4f44) },
      uO: { value: new THREE.Vector4(o.fem ? 1 : 0, o.stubble ?? 0.4, o.scar ? 1 : 0, o.paint ? 1 : 0) }, uPaint: { value: new THREE.Color(o.paint || 0) }, tN: { value: TEX.noise() }, tL: { value: TEX.get('leather') },
    });
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vP; void main() { vP=position;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vP; uniform vec3 uS,uH,uLip,uPaint; uniform vec4 uO; uniform sampler2D tN,tL; float sR; void main() {');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', `
      vec3 p=vP; float ax=abs(p.x); float fr=smoothstep(-.02,-.06,p.z); vec3 c=uS; float n=texture2D(tN,p.xy*5.).r;
      c*=.86+.28*n; float warm=smoothstep(.034,.0,length(vec2(ax-.044,(p.y+.022)*1.1)))*fr+smoothstep(.018,.004,length(vec2(ax,p.y+.026)))*fr*.8+smoothstep(.02,.0,ax-.07)*0.; c=mix(c,c*vec3(1.12,.72,.66),warm*.55);
      c=mix(c,c*vec3(.72,.62,.6),smoothstep(.022,.008,length(vec2(ax-.0305,(p.y-.003)*1.35)))*fr*.6);
      float brow=smoothstep(.0052,.0028,abs(p.y-(.0265+.004*uO.x)-(.03-abs(ax-.03))*.12+max(ax-.036,0.)*.45))*smoothstep(.009,.013,ax)*smoothstep(.052,.046,ax)*fr; brow*=.55+.6*texture2D(tN,vec2(p.x*22.,p.y*5.)).a; c=mix(c,uH*.8,clamp(brow*1.3,0.,.95));
      float ly=-.0555+ax*ax*-4.; float lip=smoothstep(.0215,.017,ax)*smoothstep(.0098,.0078,abs(p.y-ly+.001-.0015*uO.x))*smoothstep(-.078,-.084,p.z); c=mix(c,uLip*(.8+.4*n),lip*(.55+.4*uO.x)); c*=1.-.75*smoothstep(.0013,.0004,abs(p.y-ly))*smoothstep(.025,.02,ax)*step(p.z,-.075);
      float st=smoothstep(-.028,-.05,p.y+max(ax-.03,0.)*-.7)*smoothstep(-.12,-.1,p.y)*step(p.z,.0)*(1.-lip); st*=.6+.6*texture2D(tN,p.xy*24.+p.z*9.).a; c=mix(c,mix(c,uH,.6),st*uO.y*(1.-uO.x));
      float lash=smoothstep(.0028,.0008,abs(length(vec2((ax-.0305)*.42,p.y-.0022))-.0062-.0008*uO.x))*fr*step(p.z,-.07); c=mix(c,uH*.35,lash*(.5+.45*uO.x));
      if(uO.z>.5){ float s=smoothstep(.0022,.0008,abs(p.x-.034-(p.y)*.28))*smoothstep(-.045,-.035,p.y)*smoothstep(.06,.05,p.y)*fr; c=mix(c,vec3(.62,.25,.22),s); }
      if(uO.w>.5){ float s=fr*smoothstep(.012,.01,abs(p.y+.012-ax*.1))*step(.012,ax)*step(ax,.062)+fr*smoothstep(.0045,.003,abs(ax-.03))*step(p.y,-.02)*step(-.052,p.y); c=mix(c,uPaint,clamp(s,0.,1.)*.92); }
      diffuseColor.rgb=c; sR=mix(.56,.3,lip)-.1*smoothstep(.012,.0,ax)*fr+.1*st;`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'roughnessmap_fragment', 'float roughnessFactor=sR;');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'opaque_fragment', 'outgoingLight+=diffuseColor.rgb*vec3(1.,.35,.22)*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),2.5)*.3;\n#include <opaque_fragment>');
  });
}

function eyeMaterial(color) {
  return patch(new THREE.MeshStandardMaterial({ roughness: 0.08 }), 'eye', (sh) => {
    sh.uniforms.uI = { value: new THREE.Color(color) };
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vP; void main() { vP=normalize(position);');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vP; uniform vec3 uI; void main() {');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', 'float r=length(vP.xy-vec2(0.,.03)); vec3 c=mix(vec3(.82,.79,.76),uI*(.5+.9*smoothstep(.2,.42,r)),smoothstep(.45,.42,r)); c=mix(c,vec3(.005),smoothstep(.2,.18,r)); c=mix(c,uI*.12,smoothstep(.04,.0,abs(r-.43))); c*=.5+.5*smoothstep(.75,.0,vP.y); diffuseColor.rgb=c;');
  });
}

// ---------------------------------------------------------------- 头盔

const shell = (ax, y, z) => {
  let d = ell(ax, y, z, 0, 0.022, 0.012, 0.124, 0.134, 0.15);
  d = smin(d, ell(ax, y, z, 0.045, -0.06, 0.0, 0.07, 0.068, 0.098), 0.05);
  return smin(d, ell(ax, y, z, 0, -0.072, -0.066, 0.086, 0.052, 0.092), 0.05);
};
const port = (ax, y, z) => box(ax, y, z, 0, 0.012 + ax * 0.06, -0.12, 0.116, 0.0435, 0.115, 0.034);
const neckHole = (d, x, y, z) => smax(smax(d, -(y + 0.12 + z * 0.12), 0.012), -cone(x, y, z, [0, -0.25, 0.014], [0, -0.05, 0.014], 0.086, 0.082), 0.01);

const HELM = {
  full: (x, y, z) => {
    const ax = Math.abs(x);
    const d0 = shell(ax, y, z);
    let d = smax(d0, -Math.max(port(ax, y, z), -(d0 + 0.016)), 0.004);
    d = smin(d, ell(ax, y, z, 0, 0.066, 0.132, 0.066, 0.02, 0.04), 0.035);
    d = smin(d, cone(ax, y, z, [0.036, 0.137, -0.05], [0.044, 0.143, 0.04], 0.0095, 0.007), 0.016);
    d = smax(d, -cone(ax, y, z, [0.034, 0.156, -0.07], [0.036, 0.16, -0.045], 0.006, 0.007), 0.003);
    for (const vx of [0.018, 0.05]) d = smax(d, -box(ax, y, z, vx, -0.077, -0.158 + vx * 0.4, 0.012, 0.0065, 0.022, 0.005), 0.003);
    d = smin(d, sph(ax, y, z, 0.121, 0.012, -0.012, 0.018), 0.006); // 镜片铰链
    return neckHole(d, x, y, z);
  },
  mx: (x, y, z) => {
    const ax = Math.abs(x);
    let d0 = ell(ax, y, z, 0, 0.022, 0.012, 0.122, 0.132, 0.148);
    d0 = smin(d0, ell(ax, y, z, 0.045, -0.06, 0.0, 0.07, 0.068, 0.098), 0.05);
    d0 = smin(d0, ell(ax, y, z, 0, -0.082, -0.1, 0.058, 0.036, 0.1), 0.04);
    let d = smax(d0, -box(ax, y, z, 0, 0.004, -0.15, 0.1, 0.056, 0.15, 0.03), 0.008);
    const py = y - (0.128 + (-z - 0.08) * 0.3 - ax * ax * 2.4);
    const peak = box(ax, py, z, 0, 0, -0.17, 0.088 - (-z - 0.08) * 0.16, 0.0055, 0.11, 0.005);
    d = smin(d, peak, 0.012);
    for (const vx of [0.016, 0.04]) d = smax(d, -box(ax, y, z, vx, -0.08, -0.19 + vx * 0.5, 0.0085, 0.012, 0.02, 0.004), 0.003);
    return neckHole(d, x, y, z);
  },
  half: (x, y, z) => {
    const ax = Math.abs(x);
    let d = ell(ax, y, z, 0, 0.048, 0.016, 0.1, 0.098, 0.118);
    d = smax(d, -(y - 0.048 + z * 0.22), 0.005);
    d = smin(d, smax(Math.abs(ell(ax, y, z, 0, 0.048, 0.016, 0.103, 0.1, 0.121)) - 0.003, Math.abs(y - 0.054 + z * 0.22) - 0.007, 0.003), 0.004);
    return d;
  },
  open: (x, y, z) => {
    const ax = Math.abs(x);
    let d = ell(ax, y, z, 0, 0.026, 0.014, 0.115, 0.124, 0.135);
    d = smin(d, ell(ax, y, z, 0.05, -0.05, 0.012, 0.058, 0.066, 0.08), 0.045);
    d = smax(d, -box(ax, y, z, 0, -0.045, -0.14, 0.078, 0.098, 0.13, 0.035), 0.008);
    return neckHole(d, x, y, z);
  },
};

function helmetGeo(type) {
  return cached(`h-${type}`, () => meshSDF(HELM[type], [-0.15, -0.16, type === 'mx' ? -0.31 : -0.2, 0.15, 0.19, 0.21], 0.0066));
}
function visorGeo() {
  return cached('visor', () => meshSDF((x, y, z) => { const ax = Math.abs(x); return smax(shell(ax, y, z) - 0.0035, port(ax, y, z) + 0.0018, 0.004); }, [-0.14, -0.06, -0.2, 0.14, 0.09, 0.02], 0.0055));
}
function goggleGeo(part) {
  return cached(`gog-${part}`, () => meshSDF((x, y, z) => {
    const ax = Math.abs(x);
    const f = box(ax, y + ax * ax * 1.4, z - ax * ax * 5.2, 0, 0.004, -0.108, 0.078, 0.034, 0.02, 0.018);
    const hole = box(ax, y + ax * ax * 1.4, z - ax * ax * 5.2, 0, 0.004, -0.13, 0.066, 0.0235, 0.03, 0.014);
    if (part === 'lens') return smax(f + 0.004, hole + 0.0005, 0.002);
    let d = smax(f, -hole, 0.004);
    const strap = smax(Math.abs(ell(ax, y, z, 0, 0.03, 0.014, 0.1, 0.12, 0.122)) - 0.003, Math.max(Math.abs(y - 0.008 - (z + 0.05) * 0.12) - 0.012, -(z + 0.06)), 0.003);
    return Math.min(d, strap);
  }, [-0.13, -0.05, -0.14, 0.13, 0.06, 0.15], 0.0052));
}

// 头盔涂装：pattern 0 中线 / 1 火焰 / 2 斜切 / 3 纯色哑光 / 4 蛇鳞 / 5 星条
export function helmetMaterial(o) {
  const mat = new THREE.MeshPhysicalMaterial({ roughness: o.pattern === 3 ? 0.55 : 0.24, metalness: 0.15, clearcoat: o.pattern === 3 ? 0.15 : 1, clearcoatRoughness: 0.05 });
  return patch(mat, 'helm', (sh) => {
    Object.assign(sh.uniforms, { uA: { value: new THREE.Color(o.helmet) }, uB: { value: new THREE.Color(o.helmetStripe) }, uPt: { value: o.pattern ?? 0 }, tN: { value: TEX.noise() } });
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vP; void main() { vP=position;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vP; uniform vec3 uA,uB; uniform float uPt; uniform sampler2D tN; float hR; float sx(float e,float x){ float a=fwidth(x); return smoothstep(e-a,e+a,x);} void main() {');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', `
      vec3 p=vP; float ax=abs(p.x); vec3 c=uA; float b=0.; float ang=atan(p.x,-p.z);
      if(uPt<.5){ b=(1.-sx(.017,abs(ax-.022)))*step(.02,p.y+p.z*.3)+ (1.-sx(.007,abs(p.y+.052+p.z*.12)))*step(-.12,p.z); }
      else if(uPt<1.5){ float f=texture2D(tN,vec2(p.z*3.2,p.y*2.)+.1).r+texture2D(tN,vec2(p.z*7.,p.y*4.)).r*.4; b=sx(.0,(f-.7)*.18-p.z*.55-p.y*.25-.012); float b2=sx(.0,(f-.7)*.18-p.z*.55-p.y*.25-.035); c=mix(uA,uB,b); c=mix(c,vec3(1.,.85,.35),b2); b=0.; }
      else if(uPt<2.5){ b=sx(.0,sin(p.z*46.+p.y*30.)-.15)*sx(-.02,p.z)+(1.-sx(.0,p.y+.045-p.z*.45)); b=clamp(b,0.,1.); }
      else if(uPt<3.5){ b=(1.-sx(.0035,abs(p.y+.047+p.z*.12)))*step(p.z,.1); }
      else if(uPt<4.5){ vec2 q=vec2(ang*7.,p.y*52.); q.x+=.5*mod(floor(q.y),2.); vec2 f=fract(q)-vec2(.5,.1); float s=length(f*vec2(1.,.8)); c=uA*(.45+.75*smoothstep(.65,.2,s)); b=(1.-sx(.02,abs(ax)))*step(.02,p.y); }
      else { b=sx(.5,fract(p.y*17.+.2))*sx(.0,p.x); vec2 q=vec2(ang*4.,p.y*24.); vec2 f=fract(q)-.5; float a=atan(f.x,f.y); float s=length(f)*(1.3+.45*cos(a*5.)); c=mix(c,vec3(.95),(1.-sx(.42,s))*(1.-sx(.0,p.x))); }
      c=mix(c,uB,clamp(b,0.,1.));
      float trim=step(p.y,-.108-p.z*.12); c=mix(c,vec3(.02),trim); hR=mix(1.,3.,trim);
      float scr=texture2D(tN,p.xy*3.+p.z*2.).g; c*=.9+.14*scr; diffuseColor.rgb=c;`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'roughnessmap_fragment', 'float roughnessFactor=min(1.,roughness*hR);');
  });
}

const visorMats = new Map();
function visorMaterial(tint) {
  if (!visorMats.has(tint)) {
    const m = tint === 'null'
      ? new THREE.MeshStandardMaterial({ color: 0x050506, roughness: 0.1, metalness: 0.9, emissive: 0xff1408, emissiveIntensity: 0 })
      : new THREE.MeshPhysicalMaterial({ color: tint, roughness: 0.045, metalness: 0.92, clearcoat: 1, clearcoatRoughness: 0.02 });
    if (tint === 'null') {
      patch(m, 'nullvisor', (sh) => {
        sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vP; void main() { vP=position;');
        sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vP; uniform float uTime; void main() {');
        sh.fragmentShader = replaceChunk(sh.fragmentShader, 'emissivemap_fragment', 'float l=smoothstep(.0032,.0012,abs(vP.y-.012))*smoothstep(.1,.07,abs(vP.x)); totalEmissiveRadiance+=vec3(1.,.05,.02)*l*(3.4+1.4*sin(uTime*3.)); totalEmissiveRadiance+=vec3(.6,.02,.0)*smoothstep(.02,.0,abs(vP.y-.012))*.22;');
      });
    }
    visorMats.set(tint, m);
  }
  return visorMats.get(tint);
}

const DARK = new THREE.MeshStandardMaterial({ color: 0x101114, roughness: 0.6 });
const GLASS = new THREE.MeshPhysicalMaterial({ color: 0x0a0a0c, roughness: 0.04, metalness: 0.7, clearcoat: 1 });
const GOLD = new THREE.MeshStandardMaterial({ color: 0xd8a93c, roughness: 0.25, metalness: 1 });

// 太阳镜
function glassesGeo(part) {
  return cached(`gl-${part}`, () => meshSDF((x, y, z) => {
    const ax = Math.abs(x);
    const zz = z - ax * ax * 5.5;
    const lens = box(ax, y + Math.max(0, 0.034 - ax) * 0.12, zz, 0.031, 0.002, -0.101, 0.0265, 0.0175, 0.0022, 0.0021);
    if (part === 'lens') return lens;
    let d = smax(box(ax, y + Math.max(0, 0.034 - ax) * 0.12, zz, 0.031, 0.002, -0.1005, 0.029, 0.02, 0.0035, 0.003), -(lens - 0.0008), 0.001);
    d = Math.min(d, cone(ax, y, z, [0.0, 0.009, -0.104], [0.008, 0.01, -0.102], 0.0028, 0.0028));
    return Math.min(d, cone(ax, y, z, [0.059, 0.008, -0.081], [0.08, 0.008, 0.012], 0.0034, 0.0028));
  }, [-0.095, -0.03, -0.115, 0.095, 0.035, 0.03], 0.0036));
}

const bandanaGeo = () => cached('bandana', () => {
  const f = faceSDF({});
  return meshSDF((x, y, z) => {
    let d = f(x, y, z) - 0.0065 - Math.abs(Math.sin(x * 90 + y * 40)) * 0.0022;
    d = smax(d, y + 0.018 + Math.abs(x) * -0.12, 0.004);
    d = smax(d, -(y + 0.15 + z * 0.5), 0.01);
    return smax(d, z - 0.05, 0.01);
  }, [-0.11, -0.17, -0.14, 0.11, 0.02, 0.08], 0.0052);
});

// spec: { gear:'full|mx|half|open|none', helmet, helmetStripe, pattern, visor, face:{...}, horns, ears, spikes }
export function buildHead(spec, hi = false) {
  const g = new THREE.Group();
  const mk = (geo, mat, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; g.add(m); return m; };
  const gear = spec.gear || 'full';
  const face = spec.face || {};
  const helm = gear !== 'none' ? helmetMaterial({ helmet: spec.helmet, helmetStripe: spec.helmetStripe, pattern: spec.pattern }) : null;
  if (helm) mk(helmetGeo(gear), helm);
  if (gear === 'full') mk(visorGeo(), visorMaterial(spec.visor ?? 0x1a2230));
  if (gear !== 'full') {
    const key = JSON.stringify([face.jaw, face.fem, face.nose, face.fat, face.brow, face.smile]);
    const f = faceSDF(face);
    mk(cached(`f-${key}-${hi}`, () => meshSDF(f, [-0.1, -0.2, -0.13, 0.1, 0.14, 0.12], hi ? 0.0033 : 0.0062)), skinMaterial(face));
    if (gear !== 'mx' && !face.glasses && !spec.goggles) {
      const em = eyeMaterial(face.eye ?? 0x4a3420);
      for (const s of [-1, 1]) {
        const e = mk(cached('eye', () => new THREE.SphereGeometry(0.0128, 18, 14)), em, false);
        e.position.set(s * 0.0305, 0.003, -0.0716);
        e.rotation.y = s * -0.03;
      }
    }
    if (face.beard && BEARD[face.beard]) mk(cached(`b-${face.beard}-${key}-${hi}`, () => meshSDF(BEARD[face.beard](f), [-0.1, -0.26, -0.14, 0.1, 0.03, 0.04], hi ? 0.0042 : 0.0072)), hairMat(face.hairColor ?? 0x2a1c12));
    if (face.hair && HAIR[face.hair] && (gear === 'none' || gear === 'open' || gear === 'half')) {
      if (gear === 'none') mk(cached(`hair-${face.hair}-${hi}`, () => meshSDF(HAIR[face.hair], [-0.13, -0.26, -0.13, 0.13, 0.24, 0.2], hi ? 0.0046 : 0.0076)), hairMat(face.hairColor ?? 0x1a1310));
      else if (face.hair === 'long' || face.hair === 'tied') {
        const tail = new THREE.Group();
        tail.position.set(0, -0.07, 0.09);
        const m = new THREE.Mesh(cached('ptail', () => meshSDF((x, y, z) => {
          let d = cone(x, y, z, [0, 0.01, 0], [0, -0.16, 0.05], 0.036, 0.04);
          d = smin(d, cone(x, y, z, [0, -0.16, 0.05], [0, -0.34, 0.06], 0.04, 0.01), 0.03);
          return d + Math.sin(x * 300 + y * 30) * 0.002;
        }, [-0.07, -0.37, -0.06, 0.07, 0.06, 0.12], 0.0085)), hairMat(face.hairColor ?? 0x1a1310));
        m.castShadow = true;
        tail.add(m);
        g.add(tail);
        g.userData.tail = tail;
      }
    }
    if (gear === 'mx' || spec.goggles) {
      mk(goggleGeo('frame'), new THREE.MeshStandardMaterial({ color: spec.helmetStripe ?? 0x222222, roughness: 0.6 }));
      mk(goggleGeo('lens'), visorMaterial(spec.visor ?? 0xd07a1c), false);
    }
    if (face.glasses) { mk(glassesGeo('frame'), DARK, false); mk(glassesGeo('lens'), face.glasses === 'gold' ? visorMaterial(0xd0902c) : GLASS, false); }
    if (face.bandana) mk(bandanaGeo(), new THREE.MeshStandardMaterial({ color: face.bandana, roughness: 0.85 }));
    if (face.earring) for (const s of [-1, 1]) { const e = mk(cached('ering', () => new THREE.TorusGeometry(0.009, 0.0018, 8, 18)), GOLD, false); e.position.set(s * 0.082, -0.034, 0.008); e.rotation.y = 1.2; }
    if (face.cigar) {
      const c = mk(cached('cig', () => new THREE.CylinderGeometry(0.0045, 0.0045, 0.055, 10)), new THREE.MeshStandardMaterial({ color: 0x6a4426, roughness: 0.8 }), false);
      c.position.set(0.016, -0.062, -0.115); c.rotation.set(Math.PI / 2 - 0.15, 0, -0.35);
      const t = mk(cached('cigt', () => new THREE.SphereGeometry(0.005, 8, 6)), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 1.2, 0.2) }), false);
      t.position.set(0.0255, -0.066, -0.142);
    }
    if (face.patch) {
      const p = mk(cached('epatch', () => meshSDF((x, y, z) => { const d = f(x, y, z) - 0.004; return Math.min(smax(ell(x, y, z, 0.031, 0.002, -0.088, 0.021, 0.018, 0.013), -(d + 0.001), 0.002), smax(d, Math.abs(y - 0.02 - x * 0.45) - 0.003, 0.002)); }, [-0.1, -0.04, -0.12, 0.1, 0.09, 0.12], 0.0042)), DARK);
      p.castShadow = false;
    }
  }
  if (spec.horns) {
    const hm = new THREE.MeshStandardMaterial({ color: 0xd9cba8, roughness: 0.5 });
    for (const s of [-1, 1]) {
      const m = mk(cached(`horn${s}`, () => {
        const c = new THREE.CatmullRomCurve3([[0.09, 0.07, 0.01], [0.15, 0.085, 0.005], [0.19, 0.13, -0.01], [0.195, 0.2, -0.03]].map(([x, y, z]) => new THREE.Vector3(x * s, y, z)));
        const t = new THREE.TubeGeometry(c, 20, 1, 10, false);
        const p = t.attributes.position; const n = t.attributes.normal;
        for (let i = 0; i <= 20; i += 1) { const q = c.getPointAt(i / 20); const r = 0.024 * (1 - (i / 20) ** 1.4) + 0.001; for (let k = 0; k <= 10; k += 1) { const j = i * 11 + k; p.setXYZ(j, q.x + n.getX(j) * r, q.y + n.getY(j) * r, q.z + n.getZ(j) * r); } }
        return t;
      }), hm);
      m.castShadow = true;
    }
  }
  if (spec.ears) for (const s of [-1, 1]) { const e = mk(cached('cear', () => { const c = new THREE.ConeGeometry(0.034, 0.075, 4); c.scale(1, 1, 0.45); return c; }), helm); e.position.set(s * 0.072, 0.155, 0.0); e.rotation.z = -s * 0.32; }
  if (spec.spikes) for (let i = 0; i < 7; i += 1) { const a = -0.8 + i * 0.36; const e = mk(cached('spk', () => { const c = new THREE.ConeGeometry(0.016, 0.075, 8); c.translate(0, 0.03, 0); return c; }), new THREE.MeshStandardMaterial({ color: spec.helmetStripe, roughness: 0.4, metalness: 0.4 })); e.position.set(0, 0.022 + Math.cos(a) * 0.132, 0.012 + Math.sin(a) * 0.148); e.rotation.x = a; }
  if (spec.crown) for (let i = 0; i < 9; i += 1) { const a = (i / 9) * Math.PI * 2; const e = mk(cached('crn', () => new THREE.ConeGeometry(0.02, 0.06, 4)), GOLD); e.position.set(Math.sin(a) * 0.1, 0.15, 0.012 + Math.cos(a) * 0.12); }
  return g;
}

export { len3 };
