import * as THREE from 'three';

// GPU 贴图烘焙：所有材质纹理在启动时由着色器生成一次（可无缝平铺，带 mipmap），不依赖任何图片文件。
// 每张表面贴图的通道约定：RG = 法线 xy，B = 明度，A = 粗糙度/遮蔽。

export const GLSL_NOISE = /* glsl */`
float h12(vec2 p){ vec3 p3=fract(vec3(p.xyx)*.1031); p3+=dot(p3,p3.yzx+33.33); return fract((p3.x+p3.y)*p3.z); }
vec2 h22(vec2 p){ vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); p3+=dot(p3,p3.yzx+33.33); return fract((p3.xx+p3.yz)*p3.zy); }
float vn(vec2 x,float per){ vec2 i=floor(x),f=fract(x); f=f*f*f*(f*(f*6.-15.)+10.);
  float a=h12(mod(i,per)),b=h12(mod(i+vec2(1,0),per)),c=h12(mod(i+vec2(0,1),per)),d=h12(mod(i+vec2(1,1),per));
  return mix(mix(a,b,f.x),mix(c,d,f.x),f.y); }
float fbm(vec2 uv,float per,int oct){ float s=0.,a=.5,n=0.; for(int i=0;i<9;i++){ if(i>=oct)break; s+=a*vn(uv*per+float(i)*17.,per); n+=a; a*=.5; per*=2.; } return s/n; }
float ridge(vec2 uv,float per,int oct){ float s=0.,a=.5,n=0.; for(int i=0;i<9;i++){ if(i>=oct)break; float v=1.-abs(vn(uv*per+float(i)*31.,per)*2.-1.); s+=a*v*v; n+=a; a*=.5; per*=2.; } return s/n; }
vec3 wor(vec2 uv,float per){ vec2 x=uv*per,i=floor(x),f=fract(x); float d1=9.,d2=9.,id=0.;
  for(int y=-1;y<=1;y++)for(int k=-1;k<=1;k++){ vec2 g=vec2(k,y); vec2 c=mod(i+g,per); vec2 o=h22(c+7.3); float d=length(g+o-f); if(d<d1){d2=d1;d1=d;id=h12(c+3.1);} else if(d<d2)d2=d; }
  return vec3(d1,d2,id); }
`;

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }';

// surf(uv) 返回 vec3(高度, 明度, 粗糙度)
const SURFACES = {
  asphalt: { k: 2.2, body: `
    vec3 w=wor(uv,110.); vec3 w2=wor(uv+.37,230.);
    float st=smoothstep(.55,.1,w.x)*.7+smoothstep(.5,.1,w2.x)*.35;
    float big=fbm(uv,6.,4);
    float h=st+fbm(uv,64.,3)*.3;
    float l=.42+(w.z-.5)*.34*smoothstep(.5,.2,w.x)+(w2.z-.5)*.16+(big-.5)*.22;
    return vec3(h*.55,l,.82+.18*st-.2*(big-.5));` },
  grass: { k: 3.0, body: `
    float a=fbm(vec2(uv.x*1.,uv.y*1.)+fbm(uv,8.,3)*.05,40.,4);
    float b=ridge(uv+.13,70.,3); float c=fbm(uv,7.,4);
    float h=a*.6+b*.5; return vec3(h,.28+.5*h*(.7+.6*c),.95);` },
  rock: { k: 5.0, body: `
    vec2 q=uv+.04*vec2(fbm(uv,6.,4),fbm(uv+.5,6.,4));
    vec3 w=wor(q,7.); vec3 w2=wor(q+.2,19.);
    float crack=smoothstep(.0,.12,w.y-w.x)*.65+smoothstep(.0,.16,w2.y-w2.x)*.35;
    float strata=.5+.5*sin((uv.y+fbm(uv,5.,4)*.12)*6.2831*14.);
    float h=crack*.5+ridge(q,10.,6)*.55+strata*.12+w.z*.2;
    return vec3(h,.3+.42*h+.12*(strata-.5)+(w.z-.5)*.12,.88);` },
  sand: { k: 1.4, body: `
    float warp=fbm(uv,5.,4);
    float rip=.5+.5*sin((uv.y*26.+warp*5.+sin(uv.x*6.2831*2.)*.6)*6.2831/1.);
    float g=fbm(uv,180.,2);
    float h=rip*.35*smoothstep(.35,.65,fbm(uv+.3,4.,3))+g*.12+fbm(uv,16.,4)*.4;
    return vec3(h,.55+.2*h+(g-.5)*.16,.95);` },
  snow: { k: 1.2, body: `
    float a=fbm(uv,7.,5); float g=vn(uv*256.,256.);
    float h=a*.7+fbm(uv+.4,34.,3)*.18+g*.03; return vec3(h,.86+.14*a,.62+.3*g);` },
  dirt: { k: 3.0, body: `
    vec3 w=wor(uv,42.); vec3 w2=wor(uv+.6,90.); float a=fbm(uv,9.,6);
    float peb=smoothstep(.38,.12,w.x)*step(.55,w.z)+smoothstep(.36,.1,w2.x)*step(.6,w2.z)*.5;
    float h=a*.6+peb*.5; return vec3(h,.34+.35*a+peb*.18*(w.z),.95);` },
  concrete: { k: 1.6, body: `
    float a=fbm(uv,8.,6); float pit=smoothstep(.16,.05,wor(uv,60.).x);
    vec2 g=fract(uv*4.); float seam=smoothstep(.0,.012,min(min(g.x,1.-g.x),min(g.y,1.-g.y)));
    float h=a*.3-pit*.3+seam*.5; return vec3(h,(.5+.28*(a-.5)-pit*.12)*(.55+.45*seam)*(.9+.2*h12(floor(uv*4.))),.85);` },
  leather: { k: 1.6, body: `
    vec3 w=wor(uv,58.); vec3 w2=wor(uv+.2,120.);
    float h=smoothstep(.0,.3,w.y-w.x)*.6+smoothstep(.0,.3,w2.y-w2.x)*.25+fbm(uv,6.,4)*.8;
    return vec3(h,.72+.28*smoothstep(.0,.3,w.y-w.x),.5+.3*fbm(uv,12.,4));` },
  bark: { k: 4.0, body: `
    vec2 q=vec2(uv.x+.03*fbm(uv,6.,3),uv.y);
    float r=ridge(vec2(q.x,q.y*.25),16.,4); float h=r*.8+fbm(uv,24.,4)*.3;
    return vec3(h,.3+.55*h,.95);` },
  plaster: { k: 1.2, body: `
    float a=fbm(uv,28.,5); float s=fbm(vec2(uv.x,uv.y*.2),10.,4); return vec3(a*.5,.78+.18*(a-.5)-.22*smoothstep(.5,.8,s),.9);` },
};

export class TextureBaker {
  constructor(renderer) {
    this.r = renderer;
    this.scene = new THREE.Scene();
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
    this.cache = new Map();
  }

  run(frag, size, aniso = 8) {
    const rt = new THREE.WebGLRenderTarget(size, size, {
      generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, depthBuffer: false, anisotropy: aniso,
    });
    const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: `precision highp float;varying vec2 vUv;${GLSL_NOISE}${frag}`, depthTest: false, depthWrite: false });
    this.quad.material = m;
    const prev = this.r.getRenderTarget();
    this.r.setRenderTarget(rt);
    this.r.render(this.scene, this.cam);
    this.r.setRenderTarget(prev);
    m.dispose();
    return rt.texture;
  }

  surface(name, size = 1024) {
    if (this.cache.has(name)) return this.cache.get(name);
    const d = SURFACES[name];
    const e = (1 / size).toFixed(6);
    const tex = this.run(`
      vec3 surf(vec2 uv){ ${d.body} }
      void main(){ vec3 s=surf(vUv); float hx=surf(vUv+vec2(${e},0.)).x, hy=surf(vUv+vec2(0.,${e})).x;
        vec3 n=normalize(vec3((s.x-hx)*${(d.k * size / 128).toFixed(2)},(s.x-hy)*${(d.k * size / 128).toFixed(2)},1.));
        gl_FragColor=vec4(n.xy*.5+.5,clamp(s.y,0.,1.),clamp(s.z,0.,1.)); }`, size);
    this.cache.set(name, tex);
    return tex;
  }

  // 通用噪声：R fbm / G 脊状 / B worley / A 白噪声
  noise() {
    if (this.cache.has('noise')) return this.cache.get('noise');
    const tex = this.run('void main(){ vec2 u=vUv; gl_FragColor=vec4(fbm(u,8.,7),ridge(u+.3,6.,6),wor(u,12.).x,h12(floor(u*512.)+.5)); }', 512);
    this.cache.set('noise', tex);
    return tex;
  }
}

// 全局唯一实例，由 Renderer 初始化
export const TEX = { baker: null, get: (n) => TEX.baker.surface(n), noise: () => TEX.baker.noise() };
