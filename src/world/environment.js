import * as THREE from 'three';
import { mulberry32, noise1, noise2, fbm2, clamp, smoothstep } from '../core/util.js';
import { PLAYER_Z } from './track.js';
import { ATM, patch, replaceChunk } from '../gfx/atmosphere.js';
import { TEX } from '../gfx/bake.js';
import { buildingMaterial } from '../gfx/building.js';

// 天空（光线步进体积云）、光照、大气、远山/天际线、水面、GPU 天气粒子与夜间灯光池。
// 远景整体随赛道朝向旋转，转弯时山脉与太阳会真实地"转动"。

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  gl_Position.z = gl_Position.w * 0.999999;
}`;

const SKY_FRAG = /* glsl */`
precision highp float;
uniform vec3 top, horizon, bottom, sunColor, sunDir, cloudLit, cloudDark, uGlow;
uniform float sunSize, glow, cover, cloudAlpha, uTime, stars, flash, aurora;
uniform sampler2D tNoise;
varying vec3 vDir;
float dens(vec2 p, float h){
  float a = texture2D(tNoise, p*.055 + uTime*.0011).r;
  float b = texture2D(tNoise, p*.21 - uTime*.0022 + h*.13).r;
  float c = texture2D(tNoise, p*.83 + h*.31).g;
  float shape = a*.68 + b*.27 + (c-.5)*.13;
  float prof = smoothstep(0.,.18,h)*smoothstep(1.,.35,h);
  return clamp((shape - mix(.72,.34,cover) - (1.-prof)*.13)*4.6, 0., 1.);
}
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 s = normalize(sunDir);
  float sd = max(dot(d, s), 0.0);
  float hz = exp(-max(h,0.)*5.5);
  vec3 col = h > 0.0 ? mix(top, horizon, pow(1.-clamp(h,0.,1.), 3.2)*.55 + hz*.45) : mix(horizon, bottom, smoothstep(0.0, 0.2, -h));
  col += uGlow * (pow(sd, 6.) * .55 * (.35+.65*hz) + pow(sd, 48.) * .7);
  // 星空
  if (stars > 0. && h > 0.) {
    vec2 q = d.xz/(1.+h)*170.; vec2 id = floor(q); vec2 f = fract(q)-.5;
    vec4 n = texture2D(tNoise, (id+.5)/512.);
    float r = n.a; float st = step(.965, r) * smoothstep(.22,.0,length(f+ (n.rg-.5)*.5));
    col += st * stars * (1.2+2.*fract(r*97.)) * (.7+.3*sin(uTime*2.+r*600.)) * smoothstep(0.,.25,h);
    float mw = smoothstep(.35,0.,abs(dot(d,normalize(vec3(.6,.35,-.7)))))*texture2D(tNoise,d.xz*.8).r;
    col += vec3(.09,.10,.17)*mw*stars;
  }
  if (aurora > 0. && h > 0.02) {
    vec2 q = d.xz/(h+.25);
    float a = 0.; for(int i=0;i<5;i++){ float k=float(i)*.035; float w = texture2D(tNoise, vec2(q.x*.12+k*.2, q.y*.05+uTime*.004+k)).r; a += smoothstep(.06,.0,abs(w-.5-k*.3))*(1.-float(i)*.17); }
    col += aurora * a * mix(vec3(.05,.9,.45), vec3(.5,.15,.9), smoothstep(.15,.6,h)) * smoothstep(.02,.2,h) * .5;
  }
  float disc = smoothstep(1.-.00022*sunSize*sunSize, 1.-.00012*sunSize*sunSize, dot(d,s));
  vec3 sun = sunColor * (disc * 26. * step(.01,glow) + pow(sd, 900./sunSize) * 3. + pow(sd, 90.) * .35 * glow);
  // 体积云
  float ca = 0.; vec3 cc = vec3(0.);
  if (h > .015 && cloudAlpha > 0.) {
    float T = 1.;
    float inv = 1./(h+.06);
    float jit = .38+.24*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    for (int i=0;i<STEPS;i++){
      float k = (float(i)+jit)/float(STEPS);
      vec2 p = d.xz*inv*(1.+k*.34);
      float r = dens(p, k);
      if (r > .01) {
        vec2 ls = s.xz*.11/(abs(s.y)+.35);
        float l = dens(p+ls, min(k+.18,1.)) + dens(p+ls*2.4, min(k+.4,1.))*.8;
        float lit = exp(-l*1.5);
        float silver = pow(sd, 14.)*1.3;
        vec3 c = mix(cloudDark, cloudLit*(1.+silver), lit*(.55+.45*k)) + flash*vec3(1.2,1.4,2.)*(1.-k)*.7;
        float a = 1.-exp(-r*2.6*(10./float(STEPS)));
        cc += T*a*c; T *= 1.-a;
        if (T < .03) break;
      }
    }
    ca = (1.-T)*cloudAlpha*smoothstep(.015,.12,h);
    cc /= max(1.-T,1e-3);
    cc = mix(horizon+uGlow*pow(sd,6.)*.5, cc, smoothstep(.0,.3,h));
  }
  col = mix(col + sun*(1.-ca*.97), cc, ca);
  gl_FragColor = vec4(col, 1.0);
}`;

const lin = (hex) => new THREE.Color(hex);

export class Environment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer.renderer);

    this.skyGroup = new THREE.Group();
    scene.add(this.skyGroup);
    const U = (v) => ({ value: v });
    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        top: U(new THREE.Color()), horizon: U(new THREE.Color()), bottom: U(new THREE.Color()), sunColor: U(new THREE.Color()),
        cloudLit: U(new THREE.Color()), cloudDark: U(new THREE.Color()), uGlow: ATM.uSunGlow, sunDir: U(new THREE.Vector3(0, 1, 0)),
        sunSize: U(1), glow: U(1), cover: U(0.5), cloudAlpha: U(1), stars: U(0), flash: U(0), aurora: U(0), uTime: ATM.uTime, tNoise: U(TEX.noise()),
      },
      defines: { STEPS: 20 },
      vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 48, 24), this.skyMat);
    this.sky.frustumCulled = false;
    this.sky.renderOrder = 10; // 最后画，利用深度剔除
    this.skyGroup.add(this.sky);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(4096, 4096);
    const sc = this.sun.shadow.camera;
    sc.left = -46; sc.right = 46; sc.top = 66; sc.bottom = -66; sc.near = 1; sc.far = 300;
    this.sun.shadow.bias = -0.0003;
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.radius = 2.2;
    scene.add(this.sun, this.sun.target);
    this.sunLocal = new THREE.Vector3();

    this.lampLights = [];
    for (let i = 0; i < 6; i += 1) {
      const l = new THREE.PointLight(0xffd9a0, 0, 34, 1.4);
      l.visible = false;
      scene.add(l);
      this.lampLights.push(l);
    }
    this.headlight = new THREE.SpotLight(0xfff1d8, 0, 110, 0.4, 0.6, 1.15);
    this.headlight.visible = false;
    scene.add(this.headlight, this.headlight.target);

    this.bgGroup = null;
    this.water = null;
    this.filler = null;
    this.weather = null;
    this.theme = null;
    this.flashT = 0;
    this.nextFlash = 6;
  }

  setTheme(theme, track) {
    this.theme = theme;
    this.track = track;
    const rnd = mulberry32(track ? track.seed + 11 : 7);
    const u = this.skyMat.uniforms;
    const sky = theme.sky;
    u.top.value.set(sky.top);
    u.horizon.value.set(sky.horizon);
    u.bottom.value.set(sky.bottom);
    u.sunColor.value.set(sky.sunColor);
    u.sunSize.value = sky.sunSize;
    u.glow.value = theme.night ? 0.25 : 1;
    const c = theme.clouds;
    u.cover.value = c.cover;
    u.cloudAlpha.value = c.alpha ?? 1;
    u.cloudLit.value.set(c.lit).multiplyScalar(c.gain ?? 1.15);
    u.cloudDark.value.set(c.dark);
    u.stars.value = theme.stars ?? (theme.night ? 1 : 0);
    u.aurora.value = theme.aurora ?? 0;
    ATM.uSunGlow.value.set(theme.fog.glow ?? sky.sunColor).multiplyScalar(theme.fog.glowK ?? 0.5);
    ATM.uFogA.value.set(theme.fog.density, theme.fog.fall ?? 0.012, 0, theme.fog.max ?? 0.985);
    ATM.uWind.value.set(1, 0.35, theme.wind ?? 0.35, 0);
    ATM.uWet.value = theme.wet ?? 0;

    const el = THREE.MathUtils.degToRad(theme.sun.elev);
    const az = THREE.MathUtils.degToRad(theme.sun.azim);
    this.sunLocal.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    u.sunDir.value.copy(this.sunLocal);

    this.sun.color.set(theme.sun.color);
    this.sun.intensity = theme.sun.intensity;
    this.hemi.color.set(theme.hemi.sky);
    this.hemi.groundColor.set(theme.hemi.ground);
    this.hemi.intensity = theme.hemi.intensity;
    this.scene.fog = new THREE.Fog(theme.fog.color, 1, 1000);
    this.scene.background = null;
    this.renderer.setLook(theme);

    // 环境反射贴图：用天空本身烘焙，下半球为地面反光
    const envScene = new THREE.Scene();
    const envSky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.skyMat);
    envScene.add(envSky);
    if (theme.night) {
      // 夜景：给反射里放几排灯，车漆和湿路面才有高光
      for (let i = 0; i < 14; i += 1) {
        const a = (i / 14) * Math.PI * 2;
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, i % 3 ? 0.25 : 1.6, 0.5), new THREE.MeshBasicMaterial({ color: lin([0xffc890, 0xff4d9a, 0x37c8ff][i % 3]).multiplyScalar(i % 3 ? 9 : 5), fog: false }));
        m.position.set(Math.sin(a) * 7, i % 3 ? 3.4 : 1.4, Math.cos(a) * 7);
        envScene.add(m);
      }
    }
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromScene(envScene, 0.01, 0.1, 100);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = theme.envK ?? (theme.night ? 0.5 : 0.75);
    envScene.traverse((o) => { if (o.geometry) o.geometry.dispose(); });

    this.buildBackground(theme, rnd);
    this.buildWater(theme);
    this.buildFiller(theme);
    this.buildWeather(theme);

    const lampsOn = !!theme.night;
    for (const l of this.lampLights) {
      l.visible = lampsOn;
      l.intensity = 0;
    }
    this.headlight.visible = !!(theme.night || theme.headlight);
    this.headlight.intensity = this.headlight.visible ? (theme.night ? 260 : 90) : 0;
  }

  // ---------------------------------------------------------------- 远景

  buildBackground(theme, rnd) {
    if (this.bgGroup) {
      this.skyGroup.remove(this.bgGroup);
      this.bgGroup.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material && !o.material.userData.shared) o.material.dispose();
      });
    }
    const g = new THREE.Group();
    this.bgGroup = g;
    this.skyGroup.add(g);
    const seed = Math.floor(rnd() * 1000);
    const kind = theme.background;
    if (kind === 'skyline') {
      this.buildSkyline(g, rnd, theme);
      return;
    }
    // 极坐标网格做真实起伏的远山
    const A = 420;
    const R = 26;
    const r0 = 620;
    const r1 = 1340;
    const pos = new Float32Array((A + 1) * (R + 1) * 3);
    const hgt = (a, r) => {
      const x = Math.sin(a) * r;
      const z = -Math.cos(a) * r;
      const k = smoothstep(r0, r0 + 320, r);
      const n = fbm2(x / 260, z / 260, seed, 5);
      if (kind === 'hills') return -30 + k * (62 + 86 * n + 26 * noise2(x / 90, z / 90, seed + 4));
      if (kind === 'islands') {
        const sea = smoothstep(0.1, -0.25, Math.sin(a));
        const land = -14 + k * (90 + 130 * n);
        const isle = -60 + 150 * smoothstep(0.32, 0.7, noise2(x / 210, z / 210, seed + 9)) * (0.6 + 0.6 * n);
        return land * (1 - sea) + isle * sea;
      }
      if (kind === 'mesas') {
        const m = noise2(x / 190, z / 190, seed + 2) + 0.25 * noise2(x / 60, z / 60, seed);
        const t = smoothstep(0.02, 0.13, m) * 0.62 + smoothstep(0.3, 0.38, m) * 0.38;
        return -26 + k * (18 + t * (118 + 30 * noise2(x / 400, z / 400, seed + 6)) + 9 * n);
      }
      const ridge = 1 - Math.abs(fbm2(x / 330, z / 330, seed, 5)) * 1.6;
      return -80 + k * (70 + 330 * Math.max(0, ridge) ** 2.6 * (0.7 + 0.5 * noise2(x / 500, z / 500, seed + 8)) + 40 * n);
    };
    let p = 0;
    for (let i = 0; i <= A; i += 1) {
      const a = (i / A) * Math.PI * 2;
      for (let j = 0; j <= R; j += 1) {
        const r = r0 + (r1 - r0) * (j / R);
        const aa = i === A ? 0 : a;
        pos[p] = Math.sin(a) * r; pos[p + 1] = hgt(aa, r); pos[p + 2] = -Math.cos(a) * r;
        p += 3;
      }
    }
    const idx = [];
    for (let i = 0; i < A; i += 1) for (let j = 0; j < R; j += 1) {
      const a = i * (R + 1) + j;
      const b = a + R + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const cols = theme.bgColors.map(lin);
    const mat = patch(new THREE.MeshStandardMaterial({ roughness: 1, fog: false, side: THREE.DoubleSide }), 'farmtn', (sh) => {
      Object.assign(sh.uniforms, {
        tRock: { value: TEX.get('rock') }, tN: { value: TEX.noise() }, cA: { value: cols[0] }, cB: { value: cols[1] }, cC: { value: cols[2] },
        uHaze: { value: lin(theme.fog.color) }, uSnow: { value: theme.bgSnow ?? 9999 }, uHazeK: { value: theme.bgHaze ?? 0.6 },
      });
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vLP; varying vec3 vLN; varying vec3 vVP; void main() { vLP = position; vLN = normal; vVP=(modelViewMatrix*vec4(position,1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vLP; varying vec3 vLN; varying vec3 vVP; uniform sampler2D tRock,tN; uniform vec3 cA,cB,cC,uHaze,uSunW,uSunGlow; uniform float uSnow,uHazeK;
        void main() {`);
      sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', `
        vec3 ln=normalize(vLN); if(!gl_FrontFacing) ln=ln;
        float slope=1.-abs(ln.y);
        vec4 rk=texture2D(tRock, vec2(atan(vLP.x,vLP.z)*9., vLP.y*.012)); vec4 rk2=texture2D(tRock, vLP.xz*.006);
        float n=texture2D(tN, vLP.xz*.004).r;
        vec3 veg=mix(cA,cB,smoothstep(.35,.65,n+rk2.b*.3-.15));
        vec3 cc=mix(veg, cC*(.55+rk.b*1.1), smoothstep(.28,.5,slope+(rk.b-.5)*.35));
        float sn=smoothstep(uSnow-30.,uSnow+45.,vLP.y+(n-.5)*120.-slope*70.);
        cc=mix(cc, vec3(.92,.95,1.), sn*smoothstep(.72,.42,slope));
        diffuseColor.rgb=cc;`);
      sh.fragmentShader = replaceChunk(sh.fragmentShader, 'fog_fragment', `
        vec3 wd=normalize(vVP*mat3(viewMatrix)); float sd=max(dot(wd,uSunW),0.);
        vec3 hz=uHaze+uSunGlow*(pow(sd,6.)*.55+pow(sd,48.)*.7);
        float hk=clamp(uHazeK+(length(vVP)-900.)*.0004+smoothstep(70.,-20.,vLP.y)*.4,0.,1.);
        gl_FragColor.rgb=mix(gl_FragColor.rgb,hz,hk);`);
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    g.add(mesh);
    if (theme.night) this.addMoon(g);
  }

  addMoon(g) {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, uniforms: { tN: { value: TEX.noise() } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv=uv*2.-1.; gl_Position=projectionMatrix*(modelViewMatrix*vec4(0.,0.,0.,1.)+vec4(position.xy,0.,0.)); }',
      fragmentShader: 'varying vec2 vUv; uniform sampler2D tN; void main(){ float r=length(vUv); float d=smoothstep(.36,.345,r); float n=texture2D(tN,vUv*.35+.2).r; vec3 c=vec3(1.15,1.2,1.35)*(.62+.6*n)*1.7*d; float gl=exp(-r*5.5)*.55*(1.-d); gl_FragColor=vec4(c+vec3(.55,.65,1.)*gl, max(d,gl)); }',
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(190, 190), mat);
    m.position.copy(this.sunLocal).multiplyScalar(1250);
    m.renderOrder = 11;
    m.frustumCulled = false;
    g.add(m);
  }

  // 城市天际线：几百栋真实体量的高楼
  buildSkyline(g, rnd, theme) {
    const N = 460;
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    const mat = buildingMaterial({ far: true, night: theme.night, haze: lin(theme.fog.color) });
    const m = new THREE.InstancedMesh(geo, mat, N);
    const seeds = new Float32Array(N * 4);
    const M = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < N; i += 1) {
      const a = rnd() * Math.PI * 2;
      const r = 480 + rnd() * 760;
      const core = 0.5 + 0.5 * noise1(a * 2.2, 5);
      const w = 22 + rnd() * 34;
      const h = 30 + (rnd() ** 2) * 170 * (0.35 + core) + r * 0.03;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a);
      M.compose(new THREE.Vector3(Math.sin(a) * r, -20, -Math.cos(a) * r), q, new THREE.Vector3(w, h, 22 + rnd() * 26));
      m.setMatrixAt(i, M);
      seeds.set([rnd(), rnd(), rnd(), rnd()], i * 4);
    }
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4));
    m.frustumCulled = false;
    g.add(m);
    this.addMoon(g);
  }

  buildWater(theme) {
    if (this.water) {
      this.scene.remove(this.water);
      this.water.geometry.dispose();
      this.water.material.dispose();
      this.water = null;
    }
    if (!theme.water) return;
    this.waterOff = { value: new THREE.Vector4() };
    const mat = patch(new THREE.MeshStandardMaterial({ color: theme.water.color, roughness: 0.12, metalness: 0, envMapIntensity: 1.6 }), 'sea', (sh) => {
      Object.assign(sh.uniforms, { tN: { value: TEX.noise() }, uOff: this.waterOff, uDeep: { value: lin(theme.water.deep) } });
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vWP; void main() { vWP=(modelMatrix*vec4(position,1.)).xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vWP; uniform sampler2D tN; uniform vec4 uOff; uniform vec3 uDeep; uniform float uTime;
        vec2 wp; float wh(vec2 p){ return texture2D(tN,p*.011+uTime*vec2(.0042,.003)).r*1.1+texture2D(tN,p*.037-uTime*vec2(.008,.005)).r*.5+texture2D(tN,p*.13+uTime*vec2(.012,-.017)).r*.18; }
        void main() { vec2 rp=vWP.xz-vec2(0.,${PLAYER_Z.toFixed(1)}); wp=vec2(rp.x*uOff.z-rp.y*uOff.w, rp.x*uOff.w+rp.y*uOff.z)+uOff.xy;`);
      sh.fragmentShader = replaceChunk(sh.fragmentShader, 'normal_fragment_maps', `
        float wd=length(vViewPosition); float e=.35+wd*.004; float h0=wh(wp);
        vec2 gr=vec2(wh(wp+vec2(e,0.))-h0, wh(wp+vec2(0.,e))-h0)/e*1.25*smoothstep(900.,60.,wd);
        vec3 wn=normalize(vec3(-(gr.x*uOff.z+gr.y*uOff.w),1.,-(-gr.x*uOff.w+gr.y*uOff.z)));
        normal=normalize((viewMatrix*vec4(wn,0.)).xyz);
        float fr=pow(1.-max(dot(normal,normalize(vViewPosition)),0.),4.);
        diffuseColor.rgb=mix(diffuseColor.rgb,uDeep,.35+.5*fr);
        float foam=smoothstep(1.02,1.2,h0+texture2D(tN,wp*.4).g*.16); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.95),foam*.8); roughnessFactor=mix(roughnessFactor,.8,foam);`);
    });
    this.water = new THREE.Mesh(new THREE.CircleGeometry(1500, 48), mat);
    this.water.rotation.x = -Math.PI / 2;
    this.water.frustumCulled = false;
    this.scene.add(this.water);
  }

  buildFiller(theme) {
    if (this.filler) {
      this.scene.remove(this.filler);
      this.filler.geometry.dispose();
      this.filler.material.dispose();
      this.filler = null;
    }
    if (theme.water) return;
    this.filler = new THREE.Mesh(new THREE.CircleGeometry(1400, 48), new THREE.MeshStandardMaterial({ color: theme.ground.far, roughness: 1 }));
    this.filler.rotation.x = -Math.PI / 2;
    this.filler.frustumCulled = false;
    this.scene.add(this.filler);
  }

  // 天气粒子：位置全部在顶点着色器里循环，CPU 只推进一个偏移量
  buildWeather(theme) {
    if (this.weather) {
      this.scene.remove(this.weather.obj);
      this.weather.obj.geometry.dispose();
      this.weather.obj.material.dispose();
      this.weather = null;
    }
    const W = {
      snow: { n: 5200, box: [80, 34, 100], fall: 2.6, size: [0.05, 0.05], color: 0xffffff, alpha: 0.95, sway: 1.2, stretch: 0.012 },
      blizzard: { n: 9000, box: [70, 30, 90], fall: 5, size: [0.045, 0.05], color: 0xffffff, alpha: 0.9, sway: 2.2, stretch: 0.03, side: 16 },
      rain: { n: 7000, box: [60, 30, 80], fall: 30, size: [0.012, 0.85], color: 0xb8c8e0, alpha: 0.42, sway: 0, stretch: 0.02 },
      pollen: { n: 900, box: [60, 9, 80], fall: -0.12, size: [0.022, 0.022], color: 0xfff2b8, alpha: 0.75, sway: 1.6, stretch: 0.004 },
      sand: { n: 3200, box: [70, 7, 80], fall: 0.2, size: [0.02, 0.03], color: 0xe9c48a, alpha: 0.5, sway: 1.0, stretch: 0.05, side: 9 },
      sandstorm: { n: 9000, box: [70, 22, 80], fall: 0.4, size: [0.03, 0.05], color: 0xd9a868, alpha: 0.6, sway: 1.5, stretch: 0.06, side: 24 },
    }[theme.weather];
    if (!W) return;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const s = new Float32Array(W.n * 4);
    for (let i = 0; i < s.length; i += 1) s[i] = Math.random();
    geo.setAttribute('aS', new THREE.InstancedBufferAttribute(s, 4));
    geo.instanceCount = W.n;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false,
      uniforms: {
        uOff: { value: new THREE.Vector3() }, uBox: { value: new THREE.Vector3(...W.box) }, uSize: { value: new THREE.Vector2(...W.size) }, uVel: { value: new THREE.Vector3() },
        uCol: { value: lin(W.color).multiplyScalar(theme.night ? 0.55 : 1) }, uA: { value: W.alpha }, uSway: { value: W.sway }, uStretch: { value: W.stretch }, uTime: ATM.uTime, uLamp: { value: theme.night ? 1 : 0 },
      },
      vertexShader: `attribute vec4 aS; uniform vec3 uOff,uBox,uVel; uniform vec2 uSize; uniform float uSway,uStretch,uTime; varying vec2 vU; varying float vA;
        void main(){ vec3 p=mod(aS.xyz*uBox+uOff,uBox)-uBox*vec3(.5,.06,.84); p.z+=cameraPosition.z+4.; p.x+=cameraPosition.x*.6; p.y+=max(0.,cameraPosition.y-6.);
          p.xz+=uSway*vec2(sin(uTime*1.3+aS.w*40.),cos(uTime*1.1+aS.w*60.))*.6;
          vec4 mv=viewMatrix*vec4(p,1.); vec3 v=(viewMatrix*vec4(uVel,0.)).xyz;
          vec2 dir=v.xy-mv.xy*(v.z/min(mv.z,-.5)); float L=length(dir); dir=L>.001?dir/L:vec2(0.,1.); vec2 nr=vec2(-dir.y,dir.x);
          float len=uSize.y+min(L*uStretch,1.6);
          mv.xy+=nr*position.x*uSize.x*(.6+aS.w)+dir*position.y*len; vU=position.xy; vA=smoothstep(.6,3.,-mv.z)*smoothstep(uBox.z*.8,uBox.z*.4,-mv.z);
          gl_Position=projectionMatrix*mv; }`,
      fragmentShader: `uniform vec3 uCol; uniform float uA; varying vec2 vU; varying float vA; void main(){ float d=1.-dot(vU,vU)*.98; if(d<=0.)discard; gl_FragColor=vec4(uCol,d*vA*uA); }`,
    });
    const obj = new THREE.Mesh(geo, mat);
    obj.frustumCulled = false;
    obj.renderOrder = 20;
    this.scene.add(obj);
    this.weather = { ...W, obj, mat };
  }

  // ---------------------------------------------------------------- 每帧

  update(dt, time, speed, lamps) {
    const track = this.track;
    const view = track.view;
    ATM.uTime.value = time;
    ATM.uWind.value.w = 0.5 + 0.5 * Math.sin(time * 0.7) * Math.sin(time * 0.31 + 1);
    this.skyGroup.rotation.y = view.h;
    this.skyGroup.position.set(0, 0, PLAYER_Z);

    const c = Math.cos(view.h);
    const s = Math.sin(view.h);
    const lx = this.sunLocal.x * c + this.sunLocal.z * s;
    const lz = -this.sunLocal.x * s + this.sunLocal.z * c;
    ATM.uSunW.value.set(lx, this.sunLocal.y, lz);
    // 阴影相机对齐纹素，避免行进时阴影边缘闪烁
    this.sun.target.position.set(0, 0, PLAYER_Z - 34);
    this.sun.position.set(lx * 130, Math.max(this.sunLocal.y, 0.2) * 130, PLAYER_Z - 34 + lz * 130);

    if (this.water) {
      this.water.position.set(0, track.waterLevel - view.e, PLAYER_Z);
      this.waterOff.value.set(view.x % 2000, view.z % 2000, c, s);
    }
    if (this.filler) {
      const low = this.theme.terrain === 'mountain' ? 75 : this.theme.terrain === 'city' ? 0.6 : 14;
      this.filler.position.set(0, track.minElev - low - view.e, PLAYER_Z);
    }
    const w = this.weather;
    if (w) {
      const o = w.mat.uniforms.uOff.value;
      const side = w.side || 0;
      o.x = (o.x + side * dt) % w.box[0];
      o.y = (o.y - w.fall * dt) % w.box[1];
      o.z = (o.z + speed * dt) % w.box[2];
      w.mat.uniforms.uVel.value.set(side, -w.fall, speed);
    }
    // 闪电
    if (this.theme.lightning) {
      this.nextFlash -= dt;
      if (this.nextFlash <= 0) {
        this.nextFlash = 5 + Math.random() * 11;
        this.flashT = 1;
        if (this.onThunder) this.onThunder();
      }
      this.flashT = Math.max(0, this.flashT - dt * 2.6);
      const f = this.flashT > 0 ? this.flashT * (0.55 + 0.45 * Math.sin(this.flashT * 40)) : 0;
      this.skyMat.uniforms.flash.value = f * 2.2;
      this.hemi.intensity = this.theme.hemi.intensity + f * 2.4;
    } else this.skyMat.uniforms.flash.value = 0;

    if (this.theme.night) {
      lamps.sort((a, b) => a.d - b.d);
      for (let i = 0; i < this.lampLights.length; i += 1) {
        const l = this.lampLights[i];
        const lamp = lamps[i];
        if (lamp) {
          l.position.set(lamp.x, lamp.y - 0.3, lamp.z);
          l.intensity = 120 * smoothstep(170, 120, lamp.d) * smoothstep(-8, 0, lamp.d);
        } else l.intensity = 0;
      }
    }
  }

  setShadowQuality(q) {
    const size = q === 'high' ? 4096 : q === 'medium' ? 2048 : 1024;
    const steps = q === 'high' ? 20 : q === 'medium' ? 11 : 6;
    if (this.skyMat.defines.STEPS !== steps) {
      this.skyMat.defines.STEPS = steps;
      this.skyMat.needsUpdate = true;
    }
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }
  }
}

export { clamp };
