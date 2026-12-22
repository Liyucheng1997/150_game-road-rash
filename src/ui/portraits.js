import * as THREE from 'three';
import { Rider } from '../models/rider.js';
import { riderOf, LOOKS } from '../cast.js';

// 角色立绘：把 3D 角色半身像渲染成墨线 + 网点的漫画头像，生成一次后缓存为图片。

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';
const FRAG = /* glsl */`
varying vec2 vUv; uniform sampler2D tC,tD; uniform vec2 uR; uniform vec3 uBg,uBg2;
float dz(vec2 o){ float z=texture2D(tD,vUv+o/uR).x; return .4*8./(8.-z*7.6); }
float lum(vec2 o){ return dot(texture2D(tC,vUv+o/uR).rgb,vec3(.3,.59,.11)); }
void main(){
  vec4 s=texture2D(tC,vUv); float a=texture2D(tD,vUv).x<.9999?1.:0.;
  vec3 c=s.rgb*1.25; c=c*(2.51*c+.03)/(c*(2.43*c+.59)+.14); c=pow(clamp(c,0.,1.),vec3(1./2.2));
  float l=dot(c,vec3(.3,.59,.11)); float q=floor(l*5.+.5)/5.; c*=mix(1.,q/max(l,.02),.55); c=mix(vec3(l),c,1.25);
  vec2 g=mat2(.707,-.707,.707,.707)*gl_FragCoord.xy/4.2; float dt=length(fract(g)-.5); float sh=smoothstep(.42,.12,l); c*=1.-.55*step(dt,sh*.62)*a;
  float e=0.; for(int i=0;i<8;i++){ float t=float(i)*.785; vec2 o=vec2(cos(t),sin(t))*1.6; e=max(e,abs(dz(o)-dz(vec2(0.)))*9.); e=max(e,(abs(lum(o)-lum(vec2(0.)))-.16)*2.4*a); }
  c=mix(c,vec3(.03,.02,.03),clamp(e,0.,1.));
  vec2 p=vUv-vec2(.5,.42); float an=atan(p.y,p.x); float ray=step(.5,fract(an*3.8197)); vec3 bg=mix(uBg,uBg2,ray*.8); bg*=1.-.35*step(length(fract(gl_FragCoord.xy/9.)-.5),.42*smoothstep(.2,.8,length(p)));
  gl_FragColor=vec4(mix(bg,c,a),1.);
}`;

export class Portraits {
  constructor(renderer, env) {
    this.r = renderer.renderer;
    this.env = env;
    this.cache = new Map();
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(24, 0.8, 0.4, 8);
    const key = new THREE.DirectionalLight(0xfff0dc, 3.4);
    key.position.set(-2, 2.2, -2.4);
    const rim = new THREE.DirectionalLight(0x9ec4ff, 3);
    rim.position.set(2.4, 1.4, 1.6);
    this.scene.add(key, rim, new THREE.HemisphereLight(0xbccbe8, 0x4a3c34, 1.1));
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, depthTest: false, depthWrite: false,
      uniforms: { tC: { value: null }, tD: { value: null }, uR: { value: new THREE.Vector2() }, uBg: { value: new THREE.Color() }, uBg2: { value: new THREE.Color() } },
    }));
    this.fs = new THREE.Scene();
    this.fs.add(this.quad);
    this.fc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  // 返回 dataURL
  get(name) {
    const key = LOOKS[name] ? name : 'COP';
    if (this.cache.has(key)) return this.cache.get(key);
    const W = 256;
    const H = 320;
    const L = LOOKS[key];
    const rider = new Rider(riderOf(key, { hi: true }));
    rider.anim.t = 1.2;
    rider.updateFree(0.016, 'stand');
    rider.root.rotation.y = 0.42;
    this.scene.add(rider.root);
    this.scene.environment = this.env.scene.environment;
    this.scene.environmentIntensity = 0.5;
    const tall = L.horns || L.spikes || (L.face && L.face.hair === 'mohawk' && L.gear === 'none');
    this.cam.position.set(0, 0.76, tall ? -1.75 : -1.42);
    this.cam.lookAt(0, tall ? 0.76 : 0.7, 0);
    const rt = new THREE.WebGLRenderTarget(W * 2, H * 2, { type: THREE.HalfFloatType, depthTexture: new THREE.DepthTexture(W * 2, H * 2, THREE.UnsignedIntType) });
    const out = new THREE.WebGLRenderTarget(W * 2, H * 2);
    const prev = this.r.getRenderTarget();
    this.r.setRenderTarget(rt);
    this.r.clear();
    this.r.render(this.scene, this.cam);
    const u = this.quad.material.uniforms;
    u.tC.value = rt.texture;
    u.tD.value = rt.depthTexture;
    u.uR.value.set(W * 2, H * 2);
    // 背景用未做色彩转换的显示色
    const c = new THREE.Color(L.c.stripe === 0xffffff || L.c.stripe === 0x1a1a1e ? 0xc8281e : L.c.stripe).convertLinearToSRGB();
    u.uBg.value.copy(c).multiplyScalar(0.8);
    u.uBg2.value.copy(c).multiplyScalar(0.55);
    this.r.setRenderTarget(out);
    this.r.render(this.fs, this.fc);
    const buf = new Uint8Array(W * 2 * H * 2 * 4);
    this.r.readRenderTargetPixels(out, 0, 0, W * 2, H * 2, buf);
    this.r.setRenderTarget(prev);
    const big = document.createElement('canvas');
    big.width = W * 2;
    big.height = H * 2;
    const bx = big.getContext('2d');
    const img = bx.createImageData(W * 2, H * 2);
    for (let y = 0; y < H * 2; y += 1) img.data.set(buf.subarray((H * 2 - 1 - y) * W * 8, (H * 2 - y) * W * 8), y * W * 8);
    bx.putImageData(img, 0, 0);
    const cv = document.createElement('canvas');
    cv.width = W;
    cv.height = H;
    const cx = cv.getContext('2d');
    cx.imageSmoothingQuality = 'high';
    cx.drawImage(big, 0, 0, W, H);
    this.scene.remove(rider.root);
    rider.dispose();
    rt.depthTexture.dispose();
    rt.dispose();
    out.dispose();
    const url = cv.toDataURL('image/jpeg', 0.9);
    this.cache.set(key, url);
    return url;
  }
}
