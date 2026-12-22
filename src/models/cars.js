import * as THREE from 'three';
import { MAT, tailGlow } from './materials.js';
import { TIRE } from './paint.js';
import { M } from './bikeMats.js';
import { patch, replaceChunk } from '../gfx/atmosphere.js';
import { TEX } from '../gfx/bake.js';
import { loft, tubeVar, rbox, latheX, Kit, setDetail } from '../gfx/shape.js';
import { canvasTexture } from './parts.js';

// 交通车辆：放样车身 + 逐像素绘制的车灯/格栅/门缝/轮拱镂空，玻璃座舱、立柱、轮毂、保险杠独立建模。
// 车辆原点在地面中心，-z 为车头。

const COLORS = [0xc9ccd0, 0x9c1c22, 0x1f4a9a, 0x23603a, 0xb8861c, 0x4c5158, 0x14161a, 0xe9e7e0, 0x2c7a96, 0x6b2f1c];
const DARKG = new THREE.MeshPhysicalMaterial({ color: 0x0a0f14, roughness: 0.04, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.02 });

function carPaint(color, o) {
  const mat = new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.04, side: THREE.DoubleSide });
  const brake = { value: 0 };
  mat.userData.brake = brake;
  return patch(mat, `car-${o.kind}`, (sh) => {
    Object.assign(sh.uniforms, { tN: { value: TEX.noise() }, uB: brake, uW: { value: new THREE.Vector4(o.wf, o.wr, o.r, o.wy ?? o.r) }, uL: { value: new THREE.Vector4(o.hl, o.hw, o.fy ?? 0.66, o.ry ?? 0.74) }, uH: { value: o.night ? 1 : 0.35 } });
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vP,vNl; void main() { vP=position; vNl=normal;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vP,vNl; uniform sampler2D tN; uniform float uB,uH; uniform vec4 uW,uL; vec3 E; float R; float Mm;
      float S(float a,float b){ float d=b-a; float w=fwidth(d)+1e-5; return smoothstep(-w*.6,w*.6,d); } float ln(float d,float w){ return S(abs(d),w); }
      void main() { E=vec3(0.); R=.3; Mm=.4;
        vec2 wf=vec2(vP.z-uW.x,vP.y-uW.w), wr=vec2(vP.z-uW.y,vP.y-uW.w); float rd=min(length(wf),length(wr)); if(rd<uW.z*1.17&&abs(vP.x)>uL.y*.45) discard;`);
    const D = {
      sedan: `float ds=ln(p.z+.95,.006)+ln(p.z-.12,.006)+ln(p.z-1.12,.006); ds*=side*S(.34,p.y); seam=max(seam,ds); seam=max(seam,ln(p.y-.36,.006)*side*S(abs(p.z),1.2)); float hd=side*S(abs(p.y-.76),.013)*(S(abs(p.z+.03),.075)+S(abs(p.z-1.0),.075)); c=mix(c,vec3(.75),hd); Mm=mix(Mm,1.,hd);`,
      box: `{ float bw=S(uL.x-.25,p.z)*S(abs(p.y-1.62),.3)*S(abs(ax-.45),.36); c=mix(c,vec3(.012,.016,.022),bw); R=mix(R,.05,bw); seam=max(seam,S(uL.x-.25,p.z)*ln(ax,.006)); } seam=max(seam,ln(fract(p.z*.9)-.5,.006)*side*S(.6,p.y)*.6);`,
      police: `float dr=side*S(abs(p.z-.1),1.05)*S(.38,p.y); c=mix(c,vec3(.88),dr); float ds=ln(p.z+.95,.006)+ln(p.z-.12,.006)+ln(p.z-1.12,.006); seam=max(seam,ds*side*S(.34,p.y));`,
      bus: `{ float bw=S(uL.x-.25,p.z)*S(abs(p.y-2.2),.42)*S(ax,.95); c=mix(c,vec3(.012,.016,.022),bw); R=mix(R,.05,bw); float gv=S(uL.x-.25,p.z)*S(abs(p.y-1.35),.2)*S(ax,.7)*step(.5,fract(p.y*16.)); c=mix(c,vec3(.02),gv); } c=mix(c,vec3(.03),side*S(abs(p.y-.82),.05)); c=mix(c,vec3(.03),side*S(abs(p.y-.62),.018)); vec2 wq=vec2(fract((p.z+4.2)/1.12),p.y); float win=side*S(abs(p.y-2.12),.42)*S(.05,wq.x)*S(wq.x,.95)*S(abs(p.z),4.1); float fw=S(p.z,-uL.x+.3)*S(1.15,p.y)*S(p.y,2.7)*S(abs(p.x),1.02); win=max(win,fw); c=mix(c,vec3(.01,.014,.02),win); R=mix(R,.05,win); E+=vec3(1.,.8,.5)*win*uH*.22*step(.8,uH)*side;`,
    }[o.kind];
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', `
      vec3 p=vP; vec3 c=diffuseColor.rgb; float side=smoothstep(.6,.85,abs(vNl.x)); float seam=0.; float ax=abs(p.x);
      ${D}
      float fr=S(p.z,-uL.x+.32), bk=S(uL.x-.3,p.z);
      // 前脸：灯腔 + 日行灯 + 格栅
      float hy=p.y-uL.z-.04*(ax/uL.y); float cav=fr*S(uL.y*.42,ax)*S(abs(hy),.068)*S(ax,uL.y*.95); c=mix(c,vec3(.012),cav); R=mix(R,.05,cav); float dl=fr*S(uL.y*.44,ax)*S(ax,uL.y*.92)*S(abs(hy-.044),.0085); E+=vec3(5.,5.2,5.6)*dl*(.4+.6*uH); float pj=fr*(S(length(vec2(ax-uL.y*.6,hy+.008)),.034)+S(length(vec2(ax-uL.y*.8,hy+.004)),.03)); E+=vec3(7.,6.4,5.2)*pj*uH; c=mix(c,vec3(.7),pj);
      float gr=fr*S(ax,uL.y*.4)*S(abs(p.y-uL.z+.05),.085); c=mix(c,vec3(.02)+.1*step(.5,fract(p.y*42.)),gr); float lg=fr*S(ax,uL.y*.75)*S(abs(p.y-.38),.06); c=mix(c,vec3(.02),lg); R=mix(R,.7,max(gr,lg));
      // 尾灯贯穿
      float ty=p.y-uL.w; float tl=bk*S(abs(ty),.052)*S(uL.y*.3,ax); c=mix(c,vec3(.22,.005,.008),tl); R=mix(R,.08,tl); E+=vec3(1.,.035,.02)*(bk*S(abs(ty-.012),.014)*S(ax,uL.y*.95)*(.9+uB*3.)+tl*(uB*6.+.35*uH)*S(uL.y*.45,ax));
      float skirt=S(p.y,.33); c=mix(c,vec3(.02),skirt); R=mix(R,.75,skirt);
      c*=1.-.8*clamp(seam,0.,1.); float n=texture2D(tN,p.zy*.6+p.x*.3).r; float dt=smoothstep(.85,.25,p.y)*smoothstep(.4,.7,n); c=mix(c,vec3(.13,.11,.09),dt*.45); R+=dt*.4;
      if(!gl_FrontFacing){ c=vec3(.006); R=1.; E=vec3(0.); Mm=0.; }
      diffuseColor.rgb=c;`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'roughnessmap_fragment', 'float roughnessFactor=clamp(R,.04,1.);');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'metalnessmap_fragment', 'float metalnessFactor=Mm;');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'emissivemap_fragment', 'totalEmissiveRadiance+=E;');
  });
}

function wheel(K, r, w, x, z) {
  const s = Math.sign(x);
  K.add(TIRE, latheX([[r * 0.66, -w / 2], [r * 0.93, -w / 2], [r, -w * 0.36], [r, w * 0.36], [r * 0.93, w / 2], [r * 0.66, w / 2]], 30, x, r, z));
  const rim = latheX([[r * 0.67, w * 0.5], [r * 0.62, w * 0.44], [r * 0.6, w * 0.2], [r * 0.12, w * 0.3], [0.001, w * 0.34]], 24);
  if (s < 0) rim.rotateY(Math.PI);
  rim.translate(x, r, z);
  K.add(M.black, rim);
  for (let i = 0; i < 6; i += 1) {
    const g = rbox(0.03, r * 0.56, r * 0.13, 0.008, s * w * 0.36, r * 0.36, 0);
    g.rotateX((i / 6) * Math.PI * 2);
    g.translate(x, r, z);
    K.add(M.alu, g);
  }
}

const glassHouse = (K, paint, S, roof, pil) => {
  K.add(DARKG, loft(S, { seg: 6, around: 36 }));
  K.add(paint, loft(roof, { seg: 5, around: 28 }));
  for (const p of pil) K.both(M.black, tubeVar(p, { seg: 5, radial: 8 }));
};

const T = {
  sedan(K, P) {
    K.add(P, loft([[-2.34, 0.5, 0.62, 0.1, 0.12, 4], [-2.26, 0.51, 0.84, 0.17, 0.2, 4], [-1.9, 0.53, 0.91, 0.24, 0.25, 4.6, 0.08], [-1.05, 0.55, 0.93, 0.34, 0.27, 5, 0.1], [0, 0.56, 0.935, 0.37, 0.28, 5.4, 0.08], [1.4, 0.56, 0.925, 0.385, 0.28, 5, 0.08], [2.05, 0.56, 0.89, 0.37, 0.26, 4.6, 0.08], [2.28, 0.55, 0.8, 0.3, 0.22, 4], [2.34, 0.55, 0.62, 0.2, 0.16, 4]], { seg: 8, around: 64 }));
    glassHouse(K, P, [[-1.12, 0.9, 0.7, 0.01, 0.05, 5], [-0.4, 0.92, 0.79, 0.46, 0.07, 5, 0.22], [0.4, 0.92, 0.8, 0.5, 0.07, 5, 0.22], [1.0, 0.92, 0.77, 0.42, 0.07, 5, 0.22], [1.72, 0.92, 0.68, 0.02, 0.05, 5]], [[-0.42, 1.365, 0.52, 0.02, 0.03, 5], [-0.1, 1.41, 0.6, 0.025, 0.04, 5], [0.55, 1.42, 0.605, 0.025, 0.04, 5], [1.05, 1.335, 0.53, 0.02, 0.03, 5]], [[[0.76, 0.9, -1.05, 0.03], [0.66, 1.2, -0.62, 0.028], [0.58, 1.38, -0.34, 0.026]], [[0.8, 0.9, 0.18, 0.03], [0.62, 1.42, 0.14, 0.026]], [[0.76, 0.92, 1.56, 0.035], [0.58, 1.35, 1.0, 0.03]]]);
    for (const s of [-1, 1]) K.add(P, loft([[-0.93, 1.0, 0.02, 0.02, 0.02], [-0.88, 1.0, 0.075, 0.055, 0.05, 3], [-0.8, 1.0, 0.07, 0.05, 0.05, 3]], { x: s * 1.0, seg: 3, around: 14 }));
    return { hw: 0.95, hl: 2.32, wf: -1.42, wr: 1.42, r: 0.34, w: 0.24, wx: 0.8 };
  },
  hatch(K, P) {
    K.add(P, loft([[-1.96, 0.52, 0.6, 0.1, 0.13, 4], [-1.88, 0.53, 0.8, 0.19, 0.21, 4], [-1.5, 0.56, 0.86, 0.29, 0.27, 4.6, 0.08], [-0.8, 0.57, 0.88, 0.37, 0.29, 5, 0.1], [0.6, 0.58, 0.885, 0.4, 0.3, 5, 0.08], [1.5, 0.58, 0.87, 0.41, 0.29, 5, 0.06], [1.88, 0.57, 0.8, 0.38, 0.25, 4], [1.95, 0.57, 0.6, 0.25, 0.16, 4]], { seg: 8, around: 60 }));
    glassHouse(K, P, [[-0.95, 0.93, 0.66, 0.01, 0.05, 5], [-0.3, 0.95, 0.75, 0.5, 0.07, 5, 0.2], [0.9, 0.95, 0.76, 0.53, 0.07, 5, 0.2], [1.5, 0.95, 0.72, 0.45, 0.07, 5, 0.18], [1.86, 0.95, 0.64, 0.02, 0.05, 5]], [[-0.3, 1.43, 0.5, 0.02, 0.03, 5], [0.1, 1.48, 0.575, 0.025, 0.04, 5], [1.1, 1.485, 0.58, 0.025, 0.04, 5], [1.62, 1.4, 0.54, 0.02, 0.04, 5]], [[[0.72, 0.94, -0.88, 0.03], [0.55, 1.44, -0.22, 0.026]], [[0.76, 0.94, 0.32, 0.03], [0.6, 1.48, 0.3, 0.026]], [[0.74, 0.95, 1.72, 0.05], [0.58, 1.42, 1.45, 0.045]]]);
    return { hw: 0.9, hl: 1.95, wf: -1.18, wr: 1.2, r: 0.32, w: 0.22, wx: 0.77 };
  },
  sports(K, P) {
    K.add(P, loft([[-2.34, 0.4, 0.5, 0.05, 0.1, 4], [-2.24, 0.42, 0.82, 0.12, 0.17, 4], [-1.7, 0.46, 0.96, 0.22, 0.24, 4, 0.12], [-0.9, 0.47, 0.95, 0.25, 0.25, 4.4, 0.12], [0.2, 0.48, 0.93, 0.31, 0.26, 4.6, 0.1], [1.2, 0.5, 0.98, 0.35, 0.27, 4.2, 0.14], [1.95, 0.52, 0.95, 0.33, 0.24, 4.2, 0.12], [2.26, 0.54, 0.84, 0.25, 0.2, 4], [2.34, 0.55, 0.6, 0.14, 0.12, 4]], { seg: 9, around: 68 }));
    glassHouse(K, P, [[-1.0, 0.7, 0.66, 0.01, 0.05, 5], [-0.2, 0.73, 0.76, 0.38, 0.06, 4.6, 0.26], [0.5, 0.75, 0.76, 0.4, 0.06, 4.6, 0.26], [1.6, 0.82, 0.62, 0.05, 0.05, 5]], [[-0.18, 1.1, 0.46, 0.015, 0.03, 5], [0.15, 1.135, 0.54, 0.02, 0.035, 5], [0.6, 1.125, 0.52, 0.02, 0.035, 5], [0.95, 1.05, 0.42, 0.015, 0.03, 5]], [[[0.7, 0.72, -0.9, 0.026], [0.52, 1.1, -0.12, 0.022]]]);
    K.add(M.black, rbox(1.62, 0.022, 0.24, 0.01, 0, 1.06, 2.1));
    K.both(M.black, rbox(0.03, 0.2, 0.12, 0.01, 0.6, 0.95, 2.1));
    return { hw: 0.98, hl: 2.33, wf: -1.42, wr: 1.38, r: 0.345, w: 0.29, wx: 0.84, fy: 0.55, ry: 0.68 };
  },
  pickup(K, P) {
    K.add(P, loft([[-2.68, 0.72, 0.7, 0.2, 0.2, 5], [-2.6, 0.74, 0.92, 0.28, 0.28, 5], [-2.0, 0.76, 0.99, 0.36, 0.32, 6, 0.05], [-1.1, 0.77, 1.0, 0.38, 0.32, 6, 0.04], [0.5, 0.77, 1.0, 0.38, 0.32, 7], [2.5, 0.77, 0.99, 0.37, 0.3, 7], [2.66, 0.77, 0.96, 0.36, 0.26, 6]], { seg: 6, around: 60 }));
    glassHouse(K, P, [[-1.25, 1.14, 0.78, 0.01, 0.05, 5], [-0.75, 1.15, 0.86, 0.6, 0.06, 6, 0.14], [0.35, 1.15, 0.87, 0.64, 0.06, 6, 0.14], [0.62, 1.15, 0.84, 0.5, 0.05, 6, 0.1]], [[-0.78, 1.74, 0.66, 0.02, 0.04, 5], [-0.4, 1.79, 0.73, 0.03, 0.05, 5], [0.4, 1.79, 0.73, 0.03, 0.05, 5], [0.62, 1.7, 0.7, 0.02, 0.05, 5]], [[[0.84, 1.14, -1.2, 0.04], [0.68, 1.76, -0.7, 0.036]], [[0.87, 1.14, -0.1, 0.035], [0.72, 1.78, -0.12, 0.03]], [[0.86, 1.14, 0.56, 0.06], [0.71, 1.72, 0.5, 0.055]]]);
    K.add(M.hose, rbox(1.72, 0.04, 1.86, 0.01, 0, 1.13, 1.66));
    K.both(P, rbox(0.1, 0.26, 1.96, 0.03, 0.94, 1.24, 1.68));
    K.add(P, rbox(1.94, 0.26, 0.08, 0.03, 0, 1.24, 2.62), rbox(1.94, 0.3, 0.07, 0.03, 0, 1.26, 0.72));
    K.add(M.chrome, rbox(1.9, 0.2, 0.16, 0.05, 0, 0.55, -2.7), rbox(1.9, 0.16, 0.14, 0.05, 0, 0.55, 2.7));
    // 车斗里的货
    K.add(MAT.wood, rbox(0.8, 0.5, 0.7, 0.02, -0.35, 1.42, 1.3));
    K.add(TIRE, latheX([[0.2, -0.11], [0.34, -0.11], [0.36, 0], [0.34, 0.11], [0.2, 0.11]], 24, 0, 0, 0).rotateZ(Math.PI / 2).translate(0.42, 1.28, 2.0));
    return { hw: 1.02, hl: 2.68, wf: -1.72, wr: 1.72, r: 0.42, w: 0.29, wx: 0.86, fy: 0.93, ry: 0.93 };
  },
  van(K, P) {
    K.add(P, loft([[-2.56, 0.7, 0.75, 0.2, 0.3, 5], [-2.46, 0.75, 0.94, 0.36, 0.4, 5], [-2.1, 0.8, 1.0, 0.56, 0.46, 6, 0.04], [-1.6, 1.1, 1.01, 1.0, 0.76, 7, 0.07], [-0.9, 1.2, 1.01, 1.1, 0.86, 8, 0.06], [2.3, 1.2, 1.01, 1.1, 0.86, 8, 0.05], [2.52, 1.2, 0.97, 1.05, 0.8, 6, 0.05]], { seg: 6, around: 64 }));
    K.add(DARKG, loft([[-2.22, 1.36, 0.8, 0.02, 0.06, 6], [-1.86, 1.42, 0.9, 0.42, 0.12, 7, 0.08], [-1.5, 1.45, 0.985, 0.55, 0.14, 8, 0.1], [-0.7, 1.45, 1.018, 0.54, 0.14, 9, 0.08], [-0.64, 1.45, 0.99, 0.5, 0.12, 8, 0.08]], { seg: 4, around: 40 }));
    return { hw: 1.03, hl: 2.55, wf: -1.7, wr: 1.62, r: 0.36, w: 0.26, wx: 0.87, fy: 0.92, ry: 1.05 };
  },
};

function cargoTexture(i) {
  const D = [['暴走快运', '#c42a20', '#ffffff'], ['NITRO COLA', '#1a4fb0', '#ffd23d'], ['冷链生鲜', '#1f8a5a', '#ffffff'], ['KING CORP', '#14151a', '#d8a93c']][i % 4];
  return canvasTexture(1024, 512, (c, w, h) => {
    c.fillStyle = '#d8dadc'; c.fillRect(0, 0, w, h);
    c.fillStyle = D[1]; c.beginPath(); c.moveTo(0, h); c.lineTo(0, h * 0.55); c.quadraticCurveTo(w * 0.5, h * 0.95, w, h * 0.2); c.lineTo(w, h); c.fill();
    c.font = 'italic 900 150px Impact, "Microsoft YaHei", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 16; c.strokeStyle = D[1]; c.strokeText(D[0], w / 2, h * 0.42, w * 0.86); c.fillStyle = D[2]; c.fillText(D[0], w / 2, h * 0.42, w * 0.86);
    c.fillStyle = 'rgba(0,0,0,.16)'; for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 3, h);
    for (let k = 0; k < 90; k += 1) { c.fillStyle = `rgba(60,46,32,${Math.random() * 0.12})`; c.fillRect(Math.random() * w, h * (0.5 + Math.random() * 0.5), Math.random() * 80, 60); }
  });
}
const cargoM = [];
const cargoMat = (i) => { if (!cargoM[i]) cargoM[i] = new THREE.MeshStandardMaterial({ map: cargoTexture(i), roughness: 0.55, metalness: 0.2 }); return cargoM[i]; };

// 大型车：货车 / 公交
function big(K, P, type, idx) {
  if (type === 'bus') {
    K.add(P, loft([[-4.66, 1.5, 1.0, 1.2, 1.0, 6], [-4.6, 1.6, 1.2, 1.38, 1.16, 8], [-4.3, 1.62, 1.25, 1.46, 1.2, 9, 0.03], [4.35, 1.62, 1.25, 1.46, 1.2, 9, 0.03], [4.6, 1.6, 1.2, 1.38, 1.14, 8]], { seg: 3, around: 64 }));
    K.add(M.black, rbox(1.7, 0.24, 1.6, 0.06, 0, 3.16, 1.4), rbox(1.7, 0.2, 1.2, 0.06, 0, 3.14, -1.8));
    K.both(M.black, tubeVar([[1.05, 2.7, -4.6, 0.02], [1.35, 2.75, -4.85, 0.02], [1.38, 2.35, -4.85, 0.06]], { seg: 6, radial: 8 }));
    for (const z of [-3.1, 2.9]) for (const x of [-1.05, 1.05]) wheel(K, 0.48, 0.3, x, z);
    return { hw: 1.27, hl: 4.65, wf: -3.1, wr: 2.9, r: 0.48, fy: 0.95, ry: 1.0 };
  }
  // 平头货车
  K.add(P, loft([[-3.98, 1.0, 0.95, 0.5, 0.42, 6], [-3.92, 1.25, 1.12, 1.1, 0.72, 7], [-3.6, 1.35, 1.16, 1.38, 0.82, 8, 0.05], [-2.4, 1.35, 1.16, 1.42, 0.82, 9, 0.04], [-2.3, 1.35, 1.12, 1.36, 0.78, 8]], { seg: 4, around: 56 }));
  K.add(DARKG, loft([[-3.98, 1.95, 0.88, 0.3, 0.26, 7], [-3.9, 1.95, 1.0, 0.42, 0.3, 8], [-3.5, 1.95, 1.165, 0.44, 0.3, 9, 0.03], [-2.8, 1.95, 1.17, 0.42, 0.3, 9, 0.03], [-2.76, 1.95, 1.1, 0.36, 0.26, 8]], { seg: 3, around: 40 }));
  const box = new THREE.BoxGeometry(2.42, 2.75, 5.9);
  box.translate(0, 2.3, 0.95);
  K.addMapped(box, cargoMat(idx % 4));
  for (const [y, h] of [[0.93, 0.1], [3.69, 0.08]]) K.add(M.alu, rbox(2.48, h, 5.96, 0.02, 0, y, 0.95));
  for (const x of [-1.2, 1.2]) for (const z of [-1.98, 3.88]) K.add(M.alu, rbox(0.1, 2.8, 0.1, 0.02, x, 2.3, z));
  K.add(M.black, rbox(0.9, 0.24, 6.2, 0.03, 0, 0.72, 0.8));
  for (const x of [-0.62, 0.62]) { K.add(M.steel, rbox(0.03, 2.5, 0.04, 0.01, x * 0.2, 2.3, 3.93)); K.add(M.steel, rbox(0.2, 0.05, 0.05, 0.01, x * 0.2, 1.7, 3.95)); }
  K.both(M.chrome, tubeVar([[1.05, 1.0, -2.16, 0.07], [1.05, 3.5, -2.16, 0.07]], { seg: 2, radial: 12 }));
  K.both(M.steel, rbox(0.4, 0.42, 1.0, 0.1, 0.95, 0.72, -0.9));
  K.add(M.chrome, rbox(2.2, 0.26, 0.16, 0.05, 0, 0.6, -3.98));
  K.both(M.black, tubeVar([[1.1, 2.4, -3.85, 0.02], [1.42, 2.42, -3.95, 0.02], [1.42, 1.9, -3.95, 0.075]], { seg: 6, radial: 8 }));
  for (const z of [-3.05, 1.55, 2.75]) for (const x of [-0.98, 0.98]) wheel(K, 0.48, z > 0 ? 0.42 : 0.3, x, z);
  return { hw: 1.24, hl: 3.95, wf: -3.05, wr: -3.05, r: 0.48, fy: 1.0, ry: 99, noTail: true };
}

let night = false;
export function setCarNight(v) { night = v; }

export function createVehicle(type, colorHex = null) {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  setDetail(0.62);
  const police = type === 'police';
  const taxi = type === 'taxi';
  const base = police || taxi ? 'sedan' : type;
  const color = police ? 0x0d0f13 : taxi ? 0xe0a010 : type === 'bus' ? 0xb8351f : colorHex ?? COLORS[Math.floor(Math.random() * COLORS.length)];
  const K = new Kit();
  // 先用占位材质建几何，尺寸确定后再换成带镂空的车漆
  const slot = new THREE.MeshBasicMaterial();
  const isBig = type === 'bus' || type === 'truck';
  const d = isBig ? big(K, slot, type, Math.floor(Math.random() * 4)) : T[base](K, slot);
  if (!isBig) for (const z of [d.wf, d.wr]) for (const x of [-d.wx, d.wx]) wheel(K, d.r, d.w, x, z);
  if (!isBig) { const pl = new THREE.PlaneGeometry(0.44, 0.13); pl.translate(0, (d.ry ?? 0.74) - 0.2, d.hl + 0.012); K.add(MAT.plate, pl); }
  const paint = carPaint(color, { ...d, kind: police ? 'police' : type === 'bus' ? 'bus' : isBig || type === 'van' ? 'box' : 'sedan', night });
  K.m.set(paint, K.m.get(slot));
  K.m.delete(slot);
  if (police) K.add(M.black, rbox(1.16, 0.05, 0.3, 0.02, 0, 1.46, 0.2));
  if (taxi) { K.add(MAT.amberGlow, rbox(0.42, 0.13, 0.16, 0.03, 0, 1.52, 0.2)); }
  const body = K.group();
  g.add(body);
  setDetail(1);
  const tail = tailGlow();
  if (d.noTail) for (const s of [-1, 1]) { const t = new THREE.Mesh(rbox(0.3, 0.1, 0.05, 0.02), tail); t.position.set(s * 0.9, 0.78, d.hl); g.add(t); }
  g.userData = { hw: d.hw, hl: d.hl, tail, type, paint };
  if (police) {
    const red = new THREE.MeshBasicMaterial({ color: new THREE.Color(10, 0.4, 0.25) });
    const blue = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.2, 12) });
    const off = new THREE.MeshStandardMaterial({ color: 0x1c2028, roughness: 0.2 });
    g.userData.copLights = [];
    for (const [x, m] of [[-0.32, red], [0.32, blue]]) {
      const l = new THREE.Mesh(rbox(0.46, 0.11, 0.2, 0.04), m);
      l.position.set(x, 1.53, 0.2);
      g.add(l);
      g.userData.copLights.push({ m: l, on: m, off });
    }
  }
  g.traverse((o) => { if (o.isMesh) { o.castShadow = !o.material.isMeshBasicMaterial; o.receiveShadow = true; } });
  return g;
}

