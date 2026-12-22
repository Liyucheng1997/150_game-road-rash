import * as THREE from 'three';
import { patch, replaceChunk } from '../gfx/atmosphere.js';
import { TEX } from '../gfx/bake.js';

// 车漆：按车身坐标（左右对称投影）逐像素绘制涂装、贴花、车灯和分缝，另有碳纤维、轮胎等专用材质。

const hex = (c) => `#${c.toString(16).padStart(6, '0')}`;
const decalCache = new Map();

// 贴花图：上半幅右侧、下半幅左侧。坐标系为车身 z∈[-1.1,1.1]、y∈[0.2,1.4]
function decalTexture(d) {
  const key = JSON.stringify(d);
  if (decalCache.has(key)) return decalCache.get(key);
  const W = 2048; const H = 1024;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H * 2;
  const c = cv.getContext('2d');
  const S = W / 2.2;
  for (let side = 0; side < 2; side += 1) {
    const X = (z) => (side === 0 ? (1.1 - z) : (z + 1.1)) * S;
    const Y = (y) => side * H + (1.4 - y) * (H / 1.2);
    for (const t of d.items) {
      c.save();
      c.translate(X(t.z), Y(t.y));
      c.rotate((side === 0 ? -1 : 1) * (t.r || 0));
      if (t.skew !== 0) c.transform(1, 0, side === 0 ? -0.22 : 0.22, 1, 0, 0);
      c.font = `${t.italic === false ? '' : 'italic '}900 ${Math.round(t.h * S)}px ${t.font || 'Impact, "Arial Black", "Microsoft YaHei", sans-serif'}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      if (t.plate) { c.fillStyle = t.plate; c.beginPath(); c.ellipse(0, 0, t.h * S * 0.95, t.h * S * 0.68, 0, 0, 7); c.fill(); }
      if (t.stroke) { c.lineWidth = t.h * S * 0.13; c.strokeStyle = t.stroke; c.lineJoin = 'round'; c.strokeText(t.text, 0, 0); }
      c.fillStyle = t.color;
      c.fillText(t.text, 0, 0);
      c.restore();
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  decalCache.set(key, tex);
  return tex;
}

const PATTERNS = {
  // 街车：油箱双线 + 尾段黑
  street: `b=S(.0,.012-abs(p.y-.985-p.z*.05-(ax-.1)*.0)); b=max(b,S(.0,.004-abs(p.y-.958-p.z*.05))); k=S(.0,p.z-.16)*S(p.y,.93);`,
  // 仿赛：大块斜切 + 细边
  race: `float q=p.y-.78-p.z*.42+.05*sin(p.z*7.); b=S(q,.0); float q2=p.y-.62-p.z*.30; k=S(q2,.0); w=S(.0,.006-abs(q))+S(.0,.004-abs(q2-.012)); b=max(b,S(.55,p.z+.0)*S(p.y,1.0+(p.z-.5)*.28));`,
  // 超摩：碳黑下部 + 前鼻条
  hyper: `float q=p.y-.72-p.z*.5; k=S(q,.0+.06*sin(p.z*5.+1.)); b=S(.0,.02-ax)*S(p.z,.1); float s=fract((p.z*1.+p.y*1.6)*7.); b=max(b,S(.55,s)*S(.0,q-.02)*S(q-.02,.10)*S(p.z,.25)); w=S(.0,.0035-abs(q-.06*sin(p.z*5.+1.)));`,
  // 巡航：火焰
  flame: `float f=texture2D(tN,vec2(p.z*1.05+.13,p.y*1.6+.2)).r+.32*texture2D(tN,vec2(p.z*2.6,p.y*4.)).r; float q=(f-.72)*.75-p.z*.95-.32; b=S(.0,q)*step(p.z,.35); float y2=S(.0,q-.13)*step(p.z,.35); c2=mix(c2,vec3(1.,.72,.12),y2); w=S(.0,.006-abs(q))*step(p.z,.35);`,
  // 电摩：渐变 + 电路线
  volt: `k=smoothstep(.1,.75,p.z+.3*(.9-p.y)); float g=abs(fract((p.y*1.+abs(fract(p.z*2.6)-.5)*.35)*13.)-.5); b=S(.46,g)*S(p.z,.7)*.9; w=0.;`,
  // 越野：几何碎片
  mx: `float q=sin(p.z*19.+p.y*23.)+sin(p.z*31.-p.y*13.)*.6; b=S(.35,q); k=S(.95,q); w=S(.0,.07-abs(q-.35));`,
  // 警用：蓝白
  police: `b=S(.0,.05-abs(p.y-.79-p.z*.05)); w=S(.0,.006-abs(abs(p.y-.79-p.z*.05)-.062));`,
  // 重装：哑光铆钉
  titan: `b=S(.0,.008-abs(p.y-.93-p.z*.02))+S(.0,.02-abs(ax-.0))*S(.98,p.y); vec2 rv=fract(vec2(p.z,p.y)*vec2(18.,1.))-.5; k=S(p.y,.6);`,
  plain: '',
};

// lights：在车头用函数画出前灯轮廓（黑色灯腔 + 发光条）
const LIGHTS = {
  none: '',
  sport: `{ float u=ax; float yy=p.y-(.832+.44*u); float front=S(p.z,-.80+u*.30); float cav=S(.018,u)*S(u,.158)*S(abs(yy),.030-.06*max(0.,u-.1))*front; c=mix(c,vec3(.008),cav); R=mix(R,.06,cav); float d=S(.026,u)*S(u,.15)*S(abs(yy-.021+.03*max(0.,u-.1)),.0042)*front; E+=vec3(4.6,5.,5.6)*d; float l=S(length(vec2((u-.072),yy+.003)),.0135)*front; E+=vec3(5.,4.6,3.8)*l*uHead; }`,
  hyper: `{ float u=ax; float yy=p.y-(.80+.62*u); float front=S(p.z,-.79+u*.30); float cav=S(.012,u)*S(u,.165)*S(abs(yy),.034-.12*max(0.,u-.09))*front; c=mix(c,vec3(.006),cav); R=mix(R,.06,cav); float d=S(.02,u)*S(u,.16)*S(abs(yy-.026+.09*max(0.,u-.09)),.0048)*front+S(.02,u)*S(u,.1)*S(abs(yy+.026-.09*max(0.,u-.09)),.003)*front; E+=vec3(6.,4.9,3.9)*d; float l=S(length(vec2((u-.062),yy)),.0115)*front; E+=vec3(5.,4.6,3.8)*l*uHead; float m=S(length(vec2(u*.8,p.y-.79)),.03)*front; c=mix(c,vec3(.01),m); }`,
  volt: `{ float front=S(p.z,-.84); float d=S(abs(p.y-.905-.0*ax),.0055)*S(ax,.17)*front; E+=vec3(2.6,5.6,6.2)*d; float cav=S(abs(p.y-.885),.034)*S(ax,.17)*front*(1.-d); c=mix(c,vec3(.006),cav); R=mix(R,.05,cav); float l=S(abs(ax-.1),.03)*S(abs(p.y-.88),.007)*front; E+=vec3(4.8,5.2,5.4)*l*uHead; }`,
};

export function liveryPaint({ color, accent, pattern = 'plain', lights = 'none', decals = null, third = 0x0d0e10, matte = 0, metal = 0.35 }) {
  const mat = new THREE.MeshPhysicalMaterial({ roughness: matte ? 0.5 : 0.28, metalness: metal, clearcoat: matte ? 0.1 : 1, clearcoatRoughness: 0.035 });
  mat.userData.head = { value: 1 };
  return patch(mat, `livery-${pattern}-${lights}-${decals ? 1 : 0}`, (sh) => {
    Object.assign(sh.uniforms, { c0: { value: new THREE.Color(color) }, c1: { value: new THREE.Color(accent) }, cK: { value: new THREE.Color(third) }, tN: { value: TEX.noise() }, uHead: mat.userData.head, tD: { value: decals ? decalTexture(decals) : null } });
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vP; varying vec3 vBNn; void main() { vP=position; vBNn=normal;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vP; varying vec3 vBNn; uniform vec3 c0,c1,cK; uniform sampler2D tN,tD; uniform float uHead; float R; vec3 E; float Mt;
      float S(float a,float b){ float d=b-a; float w=fwidth(d)+1e-5; return smoothstep(-w*.6,w*.6,d); }
      void main() {`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', `
      vec3 p=vP; float ax=abs(p.x); vec3 c=c0, c2=c1; float b=0.,k=0.,w=0.; R=roughness; E=vec3(0.); Mt=metalness;
      ${PATTERNS[pattern]}
      c=mix(c,c2,clamp(b,0.,1.)); c=mix(c,cK,clamp(k,0.,1.)); R=mix(R,.36,clamp(k,0.,1.)*.5); c=mix(c,vec3(.9),clamp(w,0.,1.));
      ${decals ? 'if(abs(vBNn.x)>.32){ vec2 u=vec2(p.x>0.?(1.1-p.z)/2.2:(p.z+1.1)/2.2,(1.4-p.y)/1.2*.5); if(p.x<0.) u.y+=.5; u.y=1.-u.y; vec4 d=texture2D(tD,u); c=mix(c,d.rgb,d.a*smoothstep(.32,.5,abs(vBNn.x))); }' : ''}
      ${LIGHTS[lights]}
      float ng=texture2D(tN,p.zy*.9+p.x).r; float gr=texture2D(tN,p.zy*3.+p.x*2.).g; float low=smoothstep(.75,.25,p.y); c=mix(c,vec3(.10,.085,.07),smoothstep(.5,.8,ng+low*.25)*low*.4); R+=smoothstep(.6,.8,gr)*.06+low*.12*ng;
      diffuseColor.rgb=c;`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'roughnessmap_fragment', 'float roughnessFactor=clamp(R,.04,1.);');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'metalnessmap_fragment', 'float metalnessFactor=Mt;');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'emissivemap_fragment', 'totalEmissiveRadiance+=E;');
  });
}

// 碳纤维编织
export const CARBON = patch(new THREE.MeshPhysicalMaterial({ color: 0x15161a, roughness: 0.38, metalness: 0.45, clearcoat: 1, clearcoatRoughness: 0.06 }), 'carbon', (sh) => {
  sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vP; void main() { vP=position;');
  sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vP; void main() {');
  sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', `vec2 q=vec2(vP.z+vP.x*.7,vP.y+vP.x*.4)*95.; q=mat2(.707,-.707,.707,.707)*q; vec2 i=floor(q); vec2 f=fract(q); float o=mod(i.x+i.y,2.); float t=o>.5?abs(f.x-.5):abs(f.y-.5); float fd=smoothstep(1.2,.3,max(fwidth(q.x),fwidth(q.y))); diffuseColor.rgb*=mix(1.,(o>.5?1.35:.75)*(1.25-t*1.1),fd);`);
});

// 轮胎：花纹沟 + 胎侧字圈
export const TIRE = patch(new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.88, metalness: 0 }), 'tire', (sh) => {
  sh.uniforms.tN = { value: TEX.noise() };
  sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vP; void main() { vP=position;');
  sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vP; uniform sampler2D tN; float gv; void main() {');
  sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', `float a=atan(vP.y,vP.z); float r=length(vP.yz); float ax=abs(vP.x); float fd=smoothstep(.02,.004,fwidth(a)); 
    float u=a*13./6.2831*1.; float s1=abs(fract(u*2.+ax*9.*sign(vP.x)+.0)-.5); gv=smoothstep(.055,.03,abs(s1-.25))*smoothstep(.012,.02,ax)*smoothstep(.075,.06,ax); gv=max(gv,smoothstep(.003,.0015,ax)); gv*=fd;
    float n=texture2D(tN,vec2(a*3.,vP.x*6.)).r; diffuseColor.rgb*=(.85+.3*n)*(1.-.75*gv); diffuseColor.rgb+=vec3(.022,.019,.016)*smoothstep(.4,.8,n);`);
  sh.fragmentShader = replaceChunk(sh.fragmentShader, 'roughnessmap_fragment', 'float roughnessFactor=roughness*(1.-.1*gv);');
});

// 带细微划痕/油污的金属
export function metal(color, rough, metalness = 1, key = 'metal') {
  return patch(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness }), key, (sh) => {
    sh.uniforms.tN = { value: TEX.noise() };
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vP; void main() { vP=position;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vP; uniform sampler2D tN; float mg; void main() {');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', 'float n1=texture2D(tN,vP.zy*1.7+vP.x*2.3).r, n2=texture2D(tN,vP.zy*6.+vP.x*5.).g; mg=smoothstep(.5,.78,n1*.75+n2*.3); diffuseColor.rgb*=1.-.45*mg;');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'roughnessmap_fragment', 'float roughnessFactor=clamp(roughness+mg*.25+(n2-.5)*.1,.05,1.);');
  });
}

// 仪表屏
export function dashTexture(kind) {
  const cv = document.createElement('canvas');
  cv.width = 512; cv.height = 256;
  const c = cv.getContext('2d');
  c.fillStyle = '#05070c'; c.fillRect(0, 0, 512, 256);
  if (kind === 'round') {
    for (const [x, r] of [[140, 110], [372, 110]]) {
      c.strokeStyle = '#e8e4d8'; c.lineWidth = 5; c.beginPath(); c.arc(x, 128, r - 6, 0, 7); c.stroke();
      for (let i = 0; i <= 10; i += 1) { const a = 2.3 + i * 0.47; c.lineWidth = 5; c.strokeStyle = i > 7 ? '#ff4030' : '#e8e4d8'; c.beginPath(); c.moveTo(x + Math.cos(a) * 78, 128 + Math.sin(a) * 78); c.lineTo(x + Math.cos(a) * 96, 128 + Math.sin(a) * 96); c.stroke(); }
      c.strokeStyle = '#ff5a30'; c.lineWidth = 7; c.beginPath(); c.moveTo(x, 128); c.lineTo(x + 58, 128 - 50); c.stroke();
    }
  } else {
    for (let i = 0; i < 24; i += 1) { c.fillStyle = i > 18 ? '#ff3828' : i > 14 ? '#ffc832' : '#38e0ff'; c.fillRect(24 + i * 19.5, 30 + (23 - i) * 1.2, 14, 44); }
    c.fillStyle = '#ffffff'; c.font = 'italic 900 118px "Segoe UI", sans-serif'; c.textAlign = 'center'; c.fillText('218', 220, 200);
    c.font = 'bold 30px "Segoe UI", sans-serif'; c.fillText('km/h', 350, 198); c.fillStyle = '#ffc832'; c.font = 'italic 900 110px "Segoe UI", sans-serif'; c.fillText('5', 452, 200);
  }
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export { hex };
