import * as THREE from 'three';
import { TextureBaker, TEX } from '../gfx/bake.js';
import { ATM } from '../gfx/atmosphere.js';
import { WetReflection } from '../gfx/reflection.js';

// 自研渲染管线：
//   场景(HDR+MSAA+深度) → 半分辨率 AO → 泛光 → 光轴 → 合成（深度重投影运动模糊 / 景深 / AO / 色差 / 调色 / 暗角 / 颗粒 / 镜头雨滴）

const FS_VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

const DEPTH_FN = /* glsl */`
uniform sampler2D tDepth; uniform mat4 uInvP; uniform vec2 uNF;
vec3 vpos(vec2 uv){ float z=texture2D(tDepth,uv).x; vec4 p=uInvP*vec4(vec3(uv,z)*2.-1.,1.); return p.xyz/p.w; }
float linz(vec2 uv){ float z=texture2D(tDepth,uv).x; return uNF.x*uNF.y/(uNF.y-z*(uNF.y-uNF.x)); }
`;

const AO_FRAG = /* glsl */`
varying vec2 vUv; uniform vec2 uRes; uniform float uProjY; ${DEPTH_FN}
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
void main(){
  float z=linz(vUv); if(z>140.){ gl_FragColor=vec4(1.,1.,1.,1.); return; }
  vec3 P=vpos(vUv); vec2 px=1./uRes;
  vec3 r=vpos(vUv+vec2(px.x,0.))-P, l=P-vpos(vUv-vec2(px.x,0.)), u=vpos(vUv+vec2(0.,px.y))-P, d=P-vpos(vUv-vec2(0.,px.y));
  vec3 N=normalize(cross(abs(r.z)<abs(l.z)?r:l, abs(u.z)<abs(d.z)?u:d));
  float R=.85+z*.018; float rs=clamp(R*uProjY/z*.5, 3.*px.y, .22); float a0=ign(gl_FragCoord.xy)*6.2831; float s=0.;
  for(int i=0;i<SAMPLES;i++){ float t=(float(i)+.5)/float(SAMPLES); float a=a0+float(i)*2.39996; float rr=rs*pow(t,.75);
    vec2 o=vec2(cos(a)*uRes.y/uRes.x,sin(a))*rr; vec3 v=vpos(vUv+o)-P; float dd=dot(v,v); float nv=dot(N,v)/sqrt(dd+1e-5);
    s+=max(nv-.06-.002*z,0.)*smoothstep(R*R*1.6,0.,dd); }
  float ao=clamp(1.-s*2.1/float(SAMPLES)*UAO,0.,1.);
  gl_FragColor=vec4(mix(ao,1.,smoothstep(80.,140.,z)),z/300.,0.,1.);
}`;

const RAY_FRAG = /* glsl */`
varying vec2 vUv; uniform sampler2D tC,tDepth; uniform vec2 uSun; uniform float uAsp;
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
void main(){ vec2 d=(uSun-vUv)*.92/34.; vec2 p=vUv+d*ign(gl_FragCoord.xy); vec3 s=vec3(0.); float w=1.;
  for(int i=0;i<34;i++){ if(texture2D(tDepth,p).x>.99999){ vec2 q=(p-uSun)*vec2(uAsp,1.); vec3 c=min(texture2D(tC,p).rgb,vec3(5.)); s+=c*w*exp(-dot(q,q)*9.); } w*=.965; p+=d; }
  gl_FragColor=vec4(s/34.,1.); }`;

const DOWN_FRAG = /* glsl */`
varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; uniform float uTh;
vec3 S(vec2 o){ vec3 c=min(texture2D(tC,vUv+o*uPx).rgb,vec3(40.)); if(uTh>0.){ float b=max(c.r,max(c.g,c.b)); float s=clamp(b-uTh*.7,0.,uTh*.6); s=s*s/(1.2*uTh); c*=max(s,b-uTh)/max(b,1e-4); } return c; }
void main(){ vec3 a=S(vec2(-1.,-1.))+S(vec2(1.,-1.))+S(vec2(-1.,1.))+S(vec2(1.,1.)); vec3 b=S(vec2(-2.,0.))+S(vec2(2.,0.))+S(vec2(0.,2.))+S(vec2(0.,-2.)); vec3 d=S(vec2(-2.,-2.))+S(vec2(2.,-2.))+S(vec2(-2.,2.))+S(vec2(2.,2.));
  gl_FragColor=vec4(a*.125+S(vec2(0.))*.125+b*.0625+d*.03125,1.); }`;

const UP_FRAG = /* glsl */`
varying vec2 vUv; uniform sampler2D tC; uniform vec2 uPx; uniform float uK;
void main(){ vec3 c=texture2D(tC,vUv).rgb*4.; for(int i=0;i<4;i++){ vec2 o=i==0?vec2(1.,0.):i==1?vec2(-1.,0.):i==2?vec2(0.,1.):vec2(0.,-1.); c+=texture2D(tC,vUv+o*uPx).rgb*2.; vec2 q=i==0?vec2(1.,1.):i==1?vec2(-1.,1.):i==2?vec2(1.,-1.):vec2(-1.,-1.); c+=texture2D(tC,vUv+q*uPx).rgb; } gl_FragColor=vec4(c/16.*uK,1.); }`;

const FINAL_FRAG = /* glsl */`
varying vec2 vUv;
uniform sampler2D tC,tAO,tRay,tN,tBloom; uniform float uBloom; uniform vec2 uRes; uniform mat4 uP,uInvV; uniform vec3 uCam;
uniform vec3 uVel; uniform vec2 uTurn; uniform vec4 uMask[9]; uniform float uMB,uAO,uExp,uSat,uCon,uTemp,uRage,uHurt,uGrain,uVig,uCA,uTime,uWetLens,uFade,uRayK,uBW,uFocus,uDof,uWarp;
uniform vec3 uLift,uGain; ${DEPTH_FN}
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec3 aces(vec3 c){ c*=uExp/.6;
  c=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777)*c;
  vec3 a=c*(c+.0245786)-.000090537, b=c*(.983729*c+.4329510)+.238081; c=a/b;
  return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*c,0.,1.); }
float aoS(vec2 uv){ float z=linz(uv); vec2 px=2./uRes; float s=0.,w=0.;
  for(int y=-2;y<=1;y++)for(int x=-2;x<=1;x++){ vec4 a=texture2D(tAO,uv+(vec2(x,y)+.5)*px); float k=exp(-abs(a.g*300.-z)*2.2/(1.+z*.08)); s+=a.r*k; w+=k; } return w>.01?s/w:1.; }
void main(){
  vec2 uv=vUv; vec2 cc=uv-.5; float r2=dot(cc,cc);
  if(uWarp>0.) uv=.5+cc*(1.-uWarp*(.25-r2)*.5);
  // 镜头雨滴
  if(uWetLens>0.){ vec2 g=uv*vec2(uRes.x/uRes.y,1.)*7.; g.y+=uTime*.12; vec2 id=floor(g); vec4 n=texture2D(tN,(id+.5)/64.); vec2 f=fract(g)-.5-(n.rg-.5)*.7; float rd=.09+.16*n.a; float dl=length(f*vec2(1.,.8)); float on=step(.72,fract(n.a*9.+floor(uTime*.4+n.r*9.)*.37)); uv+=f*smoothstep(rd,rd*.3,dl)*on*.09*uWetLens; }
  float zc=texture2D(tDepth,uv).x; vec3 P=vpos(uv);
  vec3 c; float jit=ign(gl_FragCoord.xy);
  // 运动模糊：由深度还原世界坐标，再按车速/转向反推上一刻的屏幕位置
  vec2 vel=vec2(0.);
  if(uMB>0.){ vec3 W=(uInvV*vec4(P,1.)).xyz; float keep=1.;
    for(int i=0;i<9;i++){ if(uMask[i].w>0.){ vec3 q=(W-uMask[i].xyz)*vec3(1.,.72,.78); keep=min(keep,smoothstep(uMask[i].w*.8,uMask[i].w*1.25,length(q))); } }
    vec3 rel=W-uCam; vec3 Q=W-uVel*uMB; Q.x+=rel.z*uTurn.x*uMB; Q.z-=rel.x*uTurn.x*uMB;
    vec4 q=uP*(viewMatrix*vec4(Q,1.)); vec2 pv=q.xy/q.w*.5+.5; vel=(q.w>.05?(uv-pv):vec2(0.))*keep; float L=length(vel); vel*=min(1.,.075/max(L,1e-5)); }
  if(uDof>0.){ float z=-P.z; float coc=clamp(abs(z-uFocus)/z*uDof,0.,1.)*.016; c=vec3(0.); float w=0.;
    for(int i=0;i<30;i++){ float a=float(i)*2.39996+jit*6.28; float rr=sqrt((float(i)+.5)/30.)*coc; vec2 o=vec2(cos(a)*uRes.y/uRes.x,sin(a))*rr; vec3 s=min(texture2D(tC,uv+o).rgb,vec3(12.)); float k=1.+dot(s,vec3(.33))*.6; c+=s*k; w+=k; } c/=w; }
  else if(dot(vel,vel)*uRes.x*uRes.x>1.5){ c=vec3(0.); float z0=-P.z, wt=0.; for(int i=0;i<MBS;i++){ float t=(float(i)+jit)/float(MBS)-.5; vec2 q=uv+vel*t; float k=linz(q)<z0*.86-.25?.0:1.; c+=texture2D(tC,q).rgb*k; wt+=k; } c=wt>0.?c/wt:texture2D(tC,uv).rgb; }
  else if(uCA>0.){ vec2 o=cc*r2*uCA; c=vec3(texture2D(tC,uv+o).r,texture2D(tC,uv).g,texture2D(tC,uv-o).b); }
  else c=texture2D(tC,uv).rgb;
  if(uAO>0.&&zc<.99999){ float ao=aoS(uv); float lum=dot(c,vec3(.2126,.7152,.0722)); c*=mix(vec3(1.),mix(vec3(ao),vec3(1.),vec3(.12,.09,.05)*(1.-ao)),uAO*smoothstep(2.6,.6,lum)); }
  c+=texture2D(tRay,uv).rgb*uRayK+texture2D(tBloom,uv).rgb*uBloom;
  c=aces(c);
  c=pow(c,vec3(1./2.2));
  // 调色
  c=c*uGain+uLift*(1.-c); float l=dot(c,vec3(.2126,.7152,.0722));
  c=mix(vec3(l),c,uSat); c=(c-.5)*uCon+.5; c.r+=uTemp*.035; c.b-=uTemp*.035;
  // 暴走：血红高反差；受伤：四周泛红；慢放：褪色
  if(uRage>0.){ float g=dot(c,vec3(.3,.59,.11)); vec3 q=mix(vec3(g*.62,g*.16,g*.14),vec3(1.,.86,.62),smoothstep(.45,.95,g)); float redness=clamp((c.r-max(c.g,c.b))*3.,0.,1.); c=mix(c,mix(q,c*vec3(1.35,.8,.7),redness),uRage*.72); }
  if(uBW>0.){ float g=dot(c,vec3(.3,.59,.11)); c=mix(c,vec3(smoothstep(.12,.82,g))*vec3(1.02,.98,.9),uBW); }
  float vg=smoothstep(.15,.62,r2*1.15); c*=1.-uVig*vg; c=mix(c,vec3(.55,.0,.02),uHurt*vg*.8);
  c+=(jit-.5)*uGrain*(1.-l*.6);
  c*=1.-uFade;
  gl_FragColor=vec4(c,1.);
}`;

const U = (v) => ({ value: v });

export class Renderer {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    const r = this.renderer;
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NoToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.info.autoReset = false;
    TEX.baker = new TextureBaker(r);
    this.wet = new WetReflection(r);
    this.reflectHide = null; // 有值时启用平面反射：[需要隐藏的物体]
    this.quality = 'high';
    this.scale = 1;
    this.width = 1;
    this.height = 1;
    // 动态效果，由游戏每帧写入
    this.fx = { vel: 0, turn: 0, rage: 0, hurt: 0, fade: 0, bw: 0, dof: 0, focus: 6, warp: 0, mbScale: 1 };
    this.masks = Array.from({ length: 9 }, () => new THREE.Vector4());
    this.look = { exposure: 1, bloom: 0.3, sat: 1, con: 1, temp: 0, lift: [0, 0, 0], gain: [1, 1, 1], rays: 0, wetLens: 0 };
  }

  // 首次运行时按显卡给个合适的默认画质
  suggestQuality() {
    const gl = this.renderer.getContext();
    const e = gl.getExtension('WEBGL_debug_renderer_info');
    const n = e ? String(gl.getParameter(e.UNMASKED_RENDERER_WEBGL)) : '';
    if (/SwiftShader|Basic Render|llvmpipe/i.test(n)) return 'low';
    if (/Intel|UHD|Iris|Mali|Adreno|PowerVR|Radeon\(TM\) Graphics|Vega/i.test(n) || navigator.maxTouchPoints > 2) return 'medium';
    return 'high';
  }

  get maxAnisotropy() {
    return this.renderer.capabilities.getMaxAnisotropy();
  }

  setup(scene, camera) {
    this.scene = scene;
    this.camera = camera;
    this.fsScene = new THREE.Scene();
    this.fsCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.fsScene.add(this.quad);
    const depth = { tDepth: U(null), uInvP: U(new THREE.Matrix4()), uNF: U(new THREE.Vector2()) };
    this.aoMat = new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: AO_FRAG, defines: { SAMPLES: 14, UAO: '1.35' }, uniforms: { ...depth, uRes: U(new THREE.Vector2()), uProjY: U(1) }, depthTest: false, depthWrite: false });
    this.rayMat = new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: RAY_FRAG, uniforms: { tC: U(null), tDepth: depth.tDepth, uSun: U(new THREE.Vector2()), uAsp: U(1) }, depthTest: false, depthWrite: false });
    this.black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.black.needsUpdate = true;
    this.finalMat = new THREE.ShaderMaterial({
      vertexShader: FS_VERT, fragmentShader: FINAL_FRAG, defines: { MBS: 14 }, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: {
        ...depth, tC: U(null), tAO: U(null), tRay: U(this.black), tBloom: U(null), uBloom: U(0), tN: U(TEX.noise()), uRes: U(new THREE.Vector2()), uP: U(new THREE.Matrix4()), uInvV: U(new THREE.Matrix4()), uCam: U(new THREE.Vector3()),
        uVel: U(new THREE.Vector3()), uTurn: U(new THREE.Vector2()), uMask: U(this.masks), uMB: U(0), uAO: U(1), uExp: U(1), uSat: U(1), uCon: U(1), uTemp: U(0), uRage: U(0), uHurt: U(0), uGrain: U(0.028), uVig: U(0.34), uCA: U(0.006), uTime: ATM.uTime,
        uWetLens: U(0), uFade: U(0), uRayK: U(0), uBW: U(0), uFocus: U(6), uDof: U(0), uWarp: U(0), uLift: U(new THREE.Vector3()), uGain: U(new THREE.Vector3(1, 1, 1)),
      },
    });
    // 最终着色器需要场景相机的 viewMatrix（ShaderMaterial 默认取全屏相机），改用独立 uniform
    this.finalMat.fragmentShader = this.finalMat.fragmentShader.replace('viewMatrix*vec4(Q,1.)', 'uV*vec4(Q,1.)').replace('uniform vec3 uVel;', 'uniform vec3 uVel; uniform mat4 uV;');
    this.finalMat.uniforms.uV = U(new THREE.Matrix4());
    this.downMat = new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: DOWN_FRAG, uniforms: { tC: U(null), uPx: U(new THREE.Vector2()), uTh: U(1) }, depthTest: false, depthWrite: false });
    this.upMat = new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader: UP_FRAG, uniforms: { tC: U(null), uPx: U(new THREE.Vector2()), uK: U(1) }, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, transparent: true });
    // 后视镜：小分辨率向后渲染一遍，水平镜像后贴到画面上方
    this.mirrorCam = new THREE.PerspectiveCamera(46, 4.4, 0.4, 900);
    this.mirrorRT = new THREE.WebGLRenderTarget(704, 160, { type: THREE.HalfFloatType });
    this.mirrorMat = new THREE.ShaderMaterial({
      vertexShader: FS_VERT, depthTest: false, depthWrite: false, toneMapped: false, uniforms: { tC: U(this.mirrorRT.texture), uExp: U(1) },
      fragmentShader: 'varying vec2 vUv; uniform sampler2D tC; uniform float uExp; void main(){ vec2 u=vec2(1.-vUv.x,vUv.y); vec3 c=texture2D(tC,u).rgb*uExp*1.1; c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14); c=pow(clamp(c,0.,1.),vec3(1./2.2)); vec2 e=min(vUv,1.-vUv)*vec2(4.4,1.); float b=step(min(e.x,e.y),.035); c=mix(c,vec3(.05),b); gl_FragColor=vec4(c,1.); }',
    });
    this.mirrorOn = false;
    this.buildTargets();
  }

  drawMirror() {
    const r = this.renderer;
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    r.setRenderTarget(this.mirrorRT);
    r.clear();
    r.render(this.scene, this.mirrorCam);
    r.shadowMap.autoUpdate = auto;
    this.mirrorMat.uniforms.uExp.value = this.look.exposure;
    const w = Math.min(this.width * 0.4, 520);
    const h = w / 4.4;
    r.setRenderTarget(null);
    r.setViewport((this.width - w) / 2, this.height - 122 - h, w, h);
    r.autoClear = false;
    this.quad.material = this.mirrorMat;
    r.render(this.fsScene, this.fsCam);
    r.autoClear = true;
    r.setViewport(0, 0, this.width, this.height);
  }

  buildTargets() {
    const pr = this.renderer.getPixelRatio();
    const w = Math.max(2, Math.round(this.width * pr));
    const h = Math.max(2, Math.round(this.height * pr));
    for (const k of ['rt', 'aoRT', 'rayRT']) if (this[k]) { if (this[k].depthTexture) this[k].depthTexture.dispose(); this[k].dispose(); }
    const msaa = this.quality === 'high' ? 4 : this.quality === 'medium' ? 2 : 0;
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: msaa, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    this.wet.setSize(w >> (this.quality === 'high' ? 1 : 2), h >> (this.quality === 'high' ? 1 : 2));
    this.aoRT = new THREE.WebGLRenderTarget(w >> 1, h >> 1, { depthBuffer: false });
    this.rayRT = new THREE.WebGLRenderTarget(w >> 2, h >> 2, { type: THREE.HalfFloatType, depthBuffer: false });
    for (const m of this.mips || []) m.dispose();
    this.mips = [];
    for (let i = 1; i <= 6; i += 1) this.mips.push(new THREE.WebGLRenderTarget(Math.max(2, w >> i), Math.max(2, h >> i), { type: THREE.HalfFloatType, depthBuffer: false }));
    this.finalMat.uniforms.tBloom.value = this.mips[0].texture;
    const u = this.finalMat.uniforms;
    u.uRes.value.set(w, h);
    u.tDepth.value = this.rt.depthTexture;
    this.aoMat.uniforms.uRes.value.set(w >> 1, h >> 1);
    this.rayMat.uniforms.uAsp.value = w / h;
  }

  setQuality(q) {
    this.quality = q;
    this.aoMat.defines.SAMPLES = q === 'high' ? 14 : 8;
    this.aoMat.needsUpdate = true;
    this.finalMat.defines.MBS = q === 'high' ? 14 : q === 'medium' ? 9 : 6;
    this.finalMat.needsUpdate = true;
    this.resize(this.width, this.height);
  }

  // 主题的整体观感
  setLook(t) {
    const g = t.grade || {};
    this.look = { exposure: t.exposure ?? 1, bloom: g.bloom ?? (t.night ? 0.5 : 0.26), sat: g.sat ?? 1.08, con: g.con ?? 1.06, temp: g.temp ?? 0, lift: g.lift || [0, 0, 0], gain: g.gain || [1, 1, 1], rays: g.rays ?? 0, wetLens: t.weather === 'rain' ? 1 : 0 };
  }

  // 帧率不足时逐级降低渲染分辨率。若降了也不见快（显示器或浏览器锁帧、CPU 瓶颈），立刻恢复原画质并不再尝试
  adapt(dt) {
    if (dt > 0.2 || this.capped) return;
    this.ema = (this.ema ?? dt) * 0.97 + dt * 0.03;
    this.adaptT = (this.adaptT || 0) + dt;
    if (this.adaptT < 4) return;
    const set = (k) => { this.scale = k; this.adaptT = 0; this.ema = null; this.resize(this.width, this.height); };
    if (this.before && this.ema > this.before * 0.9) { this.capped = true; set(1); return; }
    if (this.ema > 0.0245 && this.scale > 0.6) { this.before = this.ema; set(this.scale - 0.15); } else this.before = null;
  }

  resize(w, h) {
    this.width = Math.max(1, w);
    this.height = Math.max(1, h);
    const dpr = window.devicePixelRatio || 1;
    const q = this.quality;
    this.renderer.setPixelRatio((q === 'high' ? Math.min(dpr, 1.6) : q === 'medium' ? Math.min(dpr, 1.1) : 0.8) * this.scale);
    this.renderer.setSize(this.width, this.height, false);
    if (this.finalMat) this.buildTargets();
  }

  pass(mat, target) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.fsCam);
  }

  render(dt = 1 / 60) {
    const r = this.renderer;
    const cam = this.camera;
    const L = this.look;
    const fx = this.fx;
    const u = this.finalMat.uniforms;
    r.info.reset();
    if (this.reflectHide && ATM.uWet.value > 0 && this.quality !== 'low') this.wet.render(this.scene, cam, this.reflectHide);
    else this.wet.off();
    r.setRenderTarget(this.rt);
    r.render(this.scene, cam);

    u.uInvP.value.copy(cam.projectionMatrixInverse);
    u.uNF.value.set(cam.near, cam.far);
    const lo = this.quality === 'low';
    if (!lo) {
      this.aoMat.uniforms.uProjY.value = cam.projectionMatrix.elements[5];
      this.pass(this.aoMat, this.aoRT);
    }
    // 光轴：太阳在画面前方时
    let rays = 0;
    if (L.rays > 0 && !lo) {
      const v = tmpV.copy(ATM.uSunW.value).transformDirection(cam.matrixWorldInverse);
      if (v.z < -0.1) {
        tmpV2.copy(cam.position).addScaledVector(ATM.uSunW.value, 1000).project(cam);
        this.rayMat.uniforms.uSun.value.set(tmpV2.x * 0.5 + 0.5, tmpV2.y * 0.5 + 0.5);
        rays = L.rays * Math.min(1, (-v.z - 0.1) * 2.5) * Math.max(0, 1 - Math.max(0, Math.hypot(tmpV2.x, tmpV2.y) - 1.1));
        if (rays > 0.01) {
          this.rayMat.uniforms.tC.value = this.rt.texture;
          this.pass(this.rayMat, this.rayRT);
        }
      }
    }
    let src = this.rt;
    this.downMat.uniforms.uTh.value = 1.05;
    for (const m of this.mips) {
      this.downMat.uniforms.tC.value = src.texture;
      this.downMat.uniforms.uPx.value.set(1 / src.width, 1 / src.height);
      this.pass(this.downMat, m);
      this.downMat.uniforms.uTh.value = 0;
      src = m;
    }
    r.autoClear = false;
    for (let i = this.mips.length - 1; i > 0; i -= 1) {
      this.upMat.uniforms.tC.value = this.mips[i].texture;
      this.upMat.uniforms.uPx.value.set(1 / this.mips[i].width, 1 / this.mips[i].height);
      this.upMat.uniforms.uK.value = 0.85;
      this.pass(this.upMat, this.mips[i - 1]);
    }
    r.autoClear = true;
    u.uBloom.value = L.bloom * 0.5 + fx.rage * 0.06;

    u.tC.value = this.rt.texture;
    u.tAO.value = this.aoRT.texture;
    u.tRay.value = rays > 0.01 ? this.rayRT.texture : this.black;
    u.uRayK.value = rays;
    u.uAO.value = lo ? 0 : 0.95;
    u.uP.value.copy(cam.projectionMatrix);
    u.uV.value.copy(cam.matrixWorldInverse);
    u.uInvV.value.copy(cam.matrixWorld);
    u.uCam.value.copy(cam.position);
    u.uVel.value.set(0, 0, fx.vel);
    u.uTurn.value.set(fx.turn, 0);
    u.uMB.value = Math.abs(fx.vel) > 3 ? (1 / 60) * 0.85 * fx.mbScale : 0;
    u.uExp.value = L.exposure;
    u.uSat.value = L.sat;
    u.uCon.value = L.con;
    u.uTemp.value = L.temp;
    u.uLift.value.fromArray(L.lift);
    u.uGain.value.fromArray(L.gain);
    u.uWetLens.value = L.wetLens;
    u.uRage.value = fx.rage;
    u.uHurt.value = fx.hurt;
    u.uFade.value = fx.fade;
    u.uBW.value = fx.bw;
    u.uDof.value = fx.dof;
    u.uFocus.value = fx.focus;
    u.uWarp.value = fx.warp;
    this.pass(this.finalMat, null);
    if (this.mirrorOn && !lo) this.drawMirror();
  }
}

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
