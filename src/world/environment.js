import * as THREE from 'three';
import { mulberry32, noise1, clamp, smoothstep } from '../core/util.js';
import { PLAYER_Z } from './track.js';
import { canvasTexture } from '../models/parts.js';

// 天空、光照、雾、远景、水面、天气与夜间灯光池。远景整体随赛道朝向旋转，转弯时山脉与太阳会真实地"转动"。

const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vDir = normalize(position);
  vec4 p = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * p;
  gl_Position.z = gl_Position.w; // 永远在最远处
}`;

const SKY_FRAG = /* glsl */`
uniform vec3 top;
uniform vec3 horizon;
uniform vec3 bottom;
uniform vec3 sunColor;
uniform vec3 sunDir;
uniform float sunSize;
uniform float glow;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = h > 0.0 ? mix(horizon, top, pow(clamp(h, 0.0, 1.0), 0.55)) : mix(horizon, bottom, smoothstep(0.0, 0.18, -h));
  float sd = max(dot(d, normalize(sunDir)), 0.0);
  col += sunColor * (pow(sd, 1400.0 / sunSize) * 18.0 + pow(sd, 90.0) * 0.5 * glow + pow(sd, 8.0) * 0.18 * glow);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const lin = (hex) => new THREE.Color(hex);

export class Environment {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer.renderer);

    this.skyGroup = new THREE.Group();
    this.skyGroup.renderOrder = -10;
    scene.add(this.skyGroup);

    this.skyMat = new THREE.ShaderMaterial({
      uniforms: {
        top: { value: new THREE.Color() },
        horizon: { value: new THREE.Color() },
        bottom: { value: new THREE.Color() },
        sunColor: { value: new THREE.Color() },
        sunDir: { value: new THREE.Vector3(0, 1, 0) },
        sunSize: { value: 1 },
        glow: { value: 1 },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 16), this.skyMat);
    this.sky.frustumCulled = false;
    this.skyGroup.add(this.sky);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = -42; sc.right = 42; sc.top = 62; sc.bottom = -62; sc.near = 1; sc.far = 260;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    scene.add(this.sun, this.sun.target);
    this.sunLocal = new THREE.Vector3();

    // 夜间路灯光池 + 玩家车头灯
    this.lampLights = [];
    for (let i = 0; i < 6; i += 1) {
      const l = new THREE.PointLight(0xffd9a0, 0, 30, 1.5);
      l.visible = false;
      scene.add(l);
      this.lampLights.push(l);
    }
    this.headlight = new THREE.SpotLight(0xfff1d8, 0, 90, 0.42, 0.55, 1.2);
    this.headlight.visible = false;
    scene.add(this.headlight, this.headlight.target);

    this.bgGroup = null;
    this.water = null;
    this.filler = null;
    this.weather = null;
    this.theme = null;
  }

  setTheme(theme, track) {
    this.theme = theme;
    this.track = track;
    const rnd = mulberry32(track ? track.seed + 11 : 7);

    const u = this.skyMat.uniforms;
    u.top.value.set(theme.sky.top);
    u.horizon.value.set(theme.sky.horizon);
    u.bottom.value.set(theme.sky.bottom);
    u.sunColor.value.set(theme.sky.sunColor);
    u.sunSize.value = theme.sky.sunSize;
    u.glow.value = theme.night ? 0.4 : 1;
    const el = THREE.MathUtils.degToRad(theme.sun.elev);
    const az = THREE.MathUtils.degToRad(theme.sun.azim);
    this.sunLocal.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    u.sunDir.value.copy(this.sunLocal);

    this.sun.color.set(theme.sun.color);
    this.sun.intensity = theme.sun.intensity;
    this.hemi.color.set(theme.hemi.sky);
    this.hemi.groundColor.set(theme.hemi.ground);
    this.hemi.intensity = theme.hemi.intensity;
    this.scene.fog = new THREE.Fog(theme.fog.color, theme.fog.near, theme.fog.far);
    this.scene.background = null;
    this.renderer.setExposure(theme.exposure);
    this.renderer.setBloom(theme.night ? 0.55 : 0.25);

    // 环境反射贴图：用天空本身烘焙
    const envScene = new THREE.Scene();
    const envSky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), this.skyMat);
    envScene.add(envSky);
    const hemi = new THREE.HemisphereLight(theme.hemi.sky, theme.hemi.ground, 1);
    envScene.add(hemi);
    if (this.envRT) this.envRT.dispose();
    this.envRT = this.pmrem.fromScene(envScene, 0.02, 1, 100);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = theme.night ? 0.35 : 0.8;
    envSky.geometry.dispose();

    this.buildBackground(theme, rnd);
    this.buildWater(theme);
    this.buildFiller(theme);
    this.buildWeather(theme);

    for (const l of this.lampLights) {
      l.visible = !!theme.night;
      l.intensity = 0;
    }
    this.headlight.visible = !!theme.night;
    this.headlight.intensity = theme.night ? 160 : 0;
  }

  // ---------------------------------------------------------------- 远景

  buildBackground(theme, rnd) {
    if (this.bgGroup) {
      this.skyGroup.remove(this.bgGroup);
      this.bgGroup.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material && o.material !== this.skyMat) {
          if (o.material.map) o.material.map.dispose();
          o.material.dispose();
        }
      });
    }
    const g = new THREE.Group();
    this.bgGroup = g;
    this.skyGroup.add(g);
    const fogC = lin(theme.fog.color);
    const cols = theme.bgColors.map(lin);
    const seed = Math.floor(rnd() * 1000);

    const ring = (radius, heightFn, colorFn, segs = 160) => {
      const rows = [0, 0.45, 0.75, 1];
      const pos = [];
      const col = [];
      const idx = [];
      for (let i = 0; i <= segs; i += 1) {
        const a = (i / segs) * Math.PI * 2;
        const h = heightFn(a);
        for (let r = 0; r < rows.length; r += 1) {
          const y = -70 + (h + 70) * rows[r];
          pos.push(Math.sin(a) * radius, y, -Math.cos(a) * radius);
          const c = colorFn(a, rows[r], h);
          col.push(c.r, c.g, c.b);
        }
      }
      const R = rows.length;
      for (let i = 0; i < segs; i += 1) {
        for (let r = 0; r < R - 1; r += 1) {
          const a0 = i * R + r;
          const b0 = (i + 1) * R + r;
          idx.push(a0, b0, a0 + 1, b0, b0 + 1, a0 + 1);
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
      mesh.frustumCulled = false;
      g.add(mesh);
      return mesh;
    };
    const tmp = new THREE.Color();

    switch (theme.background) {
      case 'hills':
      case 'islands': {
        const layers = theme.background === 'islands' ? 2 : 3;
        for (let L = 0; L < layers; L += 1) {
          const radius = 1150 - L * 170;
          const amp = 38 + L * 16;
          const base = theme.background === 'islands' ? -12 : 4;
          ring(radius, (a) => {
            let h = base + amp * (0.55 + 0.45 * noise1(a * 3.2 + L * 7, seed + L)) + 18 * noise1(a * 9 + L, seed + 3);
            if (theme.background === 'islands') {
              // 海侧（左）只有零星岛屿
              const seaSide = Math.sin(a) < -0.15;
              if (seaSide) h = Math.max(-25, h - 70 + 60 * Math.max(0, noise1(a * 6, seed + 9)));
            }
            return h;
          }, (a, fr) => tmp.copy(cols[L % cols.length]).lerp(fogC, clamp(0.75 - fr * 0.5 - L * 0.12, 0, 1)));
        }
        break;
      }
      case 'mesas': {
        for (let L = 0; L < 2; L += 1) {
          const radius = 1150 - L * 200;
          ring(radius, (a) => {
            const n = noise1(a * 5 + L * 3, seed + L);
            const plateau = n > 0.1 ? 70 + L * 20 + 10 * noise1(a * 40, seed) : n > -0.2 ? 20 + (n + 0.2) * 150 : 6 + 10 * noise1(a * 12, seed + 4);
            return Math.min(plateau, 105);
          }, (a, fr, h) => tmp.copy(cols[L]).lerp(fogC, clamp(0.7 - fr * 0.55 - L * 0.15, 0, 1)).multiplyScalar(fr > 0.9 && h > 60 ? 1.1 : 1), 220);
        }
        break;
      }
      case 'peaks': {
        const snow = lin(0xf6f9fc);
        for (let L = 0; L < 3; L += 1) {
          const radius = 1150 - L * 160;
          ring(radius, (a) => {
            const ridge = 1 - Math.abs(noise1(a * 7 + L * 5, seed + L));
            return 50 + L * 25 + 150 * Math.pow(ridge, 2.2) * (0.6 + 0.4 * noise1(a * 2, seed + 8));
          }, (a, fr, h) => {
            tmp.copy(cols[L % cols.length]);
            if (fr >= 0.75 && h > 110) tmp.lerp(snow, fr === 1 ? 0.95 : 0.4);
            return tmp.lerp(fogC, clamp(0.72 - fr * 0.45 - L * 0.12, 0, 1));
          }, 240);
        }
        break;
      }
      case 'skyline': {
        // 城市天际线：一圈带灯窗的贴图圆柱
        const tex = canvasTexture(2048, 256, (ctx, w, h) => {
          ctx.clearRect(0, 0, w, h);
          const r2 = mulberry32(seed);
          let x = 0;
          while (x < w) {
            const bw = 20 + r2() * 60;
            const bh = 40 + r2() * 190;
            const shade = 18 + Math.floor(r2() * 20);
            ctx.fillStyle = `rgb(${shade},${shade},${shade + 16})`;
            ctx.fillRect(x, h - bh, bw, bh);
            for (let wy = h - bh + 6; wy < h - 6; wy += 7) {
              for (let wx = x + 3; wx < x + bw - 3; wx += 6) {
                if (r2() < 0.33) {
                  ctx.fillStyle = r2() < 0.8 ? 'rgba(255,214,140,0.95)' : 'rgba(170,220,255,0.95)';
                  ctx.fillRect(wx, wy, 3, 3);
                }
              }
            }
            if (r2() < 0.15) {
              ctx.fillStyle = '#ff3030';
              ctx.fillRect(x + bw / 2, h - bh - 8, 2, 8);
            }
            x += bw + r2() * 6;
          }
        });
        tex.wrapS = THREE.RepeatWrapping;
        tex.repeat.set(3, 1);
        const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.05, fog: false, side: THREE.DoubleSide });
        mat.color.setScalar(0.9);
        const cyl = new THREE.Mesh(new THREE.CylinderGeometry(1000, 1000, 240, 64, 1, true), mat);
        cyl.position.y = 70;
        g.add(cyl);
        const glow = new THREE.Mesh(
          new THREE.CylinderGeometry(1010, 1010, 160, 64, 1, true),
          new THREE.MeshBasicMaterial({ color: 0x3a2560, transparent: true, opacity: 0.35, fog: false, side: THREE.BackSide, depthWrite: false }),
        );
        glow.position.y = 20;
        g.add(glow);
        break;
      }
      default:
        break;
    }

    // 云
    if (!theme.night) {
      const cloudTex = makeCloudTexture();
      const count = theme.weather === 'snow' ? 26 : theme.id === 'desert' ? 5 : 14;
      for (let i = 0; i < count; i += 1) {
        const mat = new THREE.SpriteMaterial({ map: cloudTex, fog: false, transparent: true, depthWrite: false, opacity: theme.weather === 'snow' ? 0.85 : 0.92 });
        if (theme.id === 'coast') mat.color.set(0xffd9c0);
        if (theme.weather === 'snow') mat.color.set(0xd8dee6);
        const sp = new THREE.Sprite(mat);
        const a = rnd() * Math.PI * 2;
        const r = 700 + rnd() * 500;
        sp.position.set(Math.sin(a) * r, 150 + rnd() * 190, -Math.cos(a) * r);
        const s = 220 + rnd() * 260;
        sp.scale.set(s, s * 0.42, 1);
        g.add(sp);
      }
    } else {
      // 星星 + 月亮
      const pts = [];
      for (let i = 0; i < 900; i += 1) {
        const a = rnd() * Math.PI * 2;
        const y = 0.08 + rnd() * 0.92;
        const r = Math.sqrt(1 - y * y);
        pts.push(Math.sin(a) * r * 1300, y * 1300, -Math.cos(a) * r * 1300);
      }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.6, sizeAttenuation: false, fog: false }));
      g.add(stars);
      const moonTex = canvasTexture(128, 128, (ctx) => {
        const grd = ctx.createRadialGradient(64, 64, 20, 64, 64, 64);
        grd.addColorStop(0, 'rgba(240,244,255,1)');
        grd.addColorStop(0.45, 'rgba(230,236,255,1)');
        grd.addColorStop(0.5, 'rgba(200,210,255,0.35)');
        grd.addColorStop(1, 'rgba(160,170,255,0)');
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, 128, 128);
      });
      const moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, fog: false, transparent: true, depthWrite: false }));
      moon.material.color.setScalar(2.2);
      moon.position.copy(this.sunLocal).multiplyScalar(1100);
      moon.scale.set(110, 110, 1);
      g.add(moon);
    }
  }

  buildWater(theme) {
    if (this.water) {
      this.scene.remove(this.water);
      this.water.geometry.dispose();
      this.water.material.dispose();
      this.water = null;
    }
    if (!theme.water) return;
    if (!Environment.waterNormal) Environment.waterNormal = makeWaterNormal();
    const tex = Environment.waterNormal;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(40, 40);
    const mat = new THREE.MeshStandardMaterial({
      color: theme.water.color,
      roughness: 0.28,
      metalness: 0.05,
      normalMap: tex,
      normalScale: new THREE.Vector2(0.28, 0.28),
      envMapIntensity: 1.1,
    });
    this.water = new THREE.Mesh(new THREE.CircleGeometry(1500, 48), mat);
    this.water.rotation.x = -Math.PI / 2;
    this.water.receiveShadow = true;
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
    const c = lin(theme.ground.far).lerp(lin(theme.fog.color), 0.35);
    this.filler = new THREE.Mesh(new THREE.CircleGeometry(1500, 48), new THREE.MeshStandardMaterial({ color: c, roughness: 1 }));
    this.filler.rotation.x = -Math.PI / 2;
    this.filler.receiveShadow = false;
    this.scene.add(this.filler);
  }

  buildWeather(theme) {
    if (this.weather) {
      this.scene.remove(this.weather.obj);
      this.weather.obj.geometry.dispose();
      if (this.weather.obj.material.map) this.weather.obj.material.map.dispose();
      this.weather.obj.material.dispose();
      this.weather = null;
    }
    if (theme.weather === 'snow') {
      const N = 1600;
      const pos = new Float32Array(N * 3);
      for (let i = 0; i < N; i += 1) {
        pos[i * 3] = (Math.random() - 0.5) * 90;
        pos[i * 3 + 1] = Math.random() * 36;
        pos[i * 3 + 2] = PLAYER_Z - Math.random() * 110 + 20;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      const tex = canvasTexture(32, 32, (ctx) => {
        const grd = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
        grd.addColorStop(0, 'rgba(255,255,255,1)');
        grd.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = grd;
        ctx.fillRect(0, 0, 32, 32);
      });
      const mat = new THREE.PointsMaterial({ size: 0.28, map: tex, transparent: true, depthWrite: false, color: 0xffffff });
      const obj = new THREE.Points(geo, mat);
      obj.frustumCulled = false;
      this.scene.add(obj);
      this.weather = { type: 'snow', obj, N };
    } else if (theme.weather === 'rain') {
      const N = 1400;
      const pos = new Float32Array(N * 6);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
      const seed = new Float32Array(N * 3);
      for (let i = 0; i < N; i += 1) {
        seed[i * 3] = (Math.random() - 0.5) * 70;
        seed[i * 3 + 1] = Math.random() * 30;
        seed[i * 3 + 2] = PLAYER_Z - Math.random() * 90 + 16;
      }
      const mat = new THREE.LineBasicMaterial({ color: 0xaab8cc, transparent: true, opacity: 0.45 });
      const obj = new THREE.LineSegments(geo, mat);
      obj.frustumCulled = false;
      this.scene.add(obj);
      this.weather = { type: 'rain', obj, N, seed };
    }
  }

  // ---------------------------------------------------------------- 每帧

  update(dt, time, speed, lamps) {
    const track = this.track;
    const view = track.view;
    this.skyGroup.rotation.y = view.h;
    this.skyGroup.position.set(0, 0, PLAYER_Z);

    // 太阳方向随朝向旋转；阴影相机跟随视点
    const c = Math.cos(view.h);
    const s = Math.sin(view.h);
    const lx = this.sunLocal.x * c + this.sunLocal.z * s;
    const lz = -this.sunLocal.x * s + this.sunLocal.z * c;
    this.sun.target.position.set(0, 0, PLAYER_Z - 30);
    this.sun.position.set(lx * 120, this.sunLocal.y * 120, PLAYER_Z - 30 + lz * 120);

    if (this.water) {
      this.water.position.set(0, track.waterLevel - view.e, PLAYER_Z);
      // 水面贴图随世界平移（旋转近似忽略）
      this.water.material.normalMap.offset.set(((view.x / 75) % 1) + time * 0.004, ((-view.z / 75) % 1) + time * 0.006);
      this.water.rotation.z = view.h;
    }
    if (this.filler) {
      const low = this.theme.terrain === 'mountain' ? 75 : this.theme.terrain === 'city' ? 0.3 : 14;
      this.filler.position.set(0, track.minElev - low - view.e, PLAYER_Z);
    }

    if (this.weather) this.updateWeather(dt, speed);

    // 路灯光池：分配给最近的几盏
    if (this.theme.night) {
      lamps.sort((a, b) => a.d - b.d);
      for (let i = 0; i < this.lampLights.length; i += 1) {
        const l = this.lampLights[i];
        const lamp = lamps[i];
        if (lamp) {
          l.position.set(lamp.x, lamp.y - 0.3, lamp.z);
          l.intensity = 90 * smoothstep(170, 120, lamp.d) * smoothstep(-8, 0, lamp.d);
        } else {
          l.intensity = 0;
        }
      }
    }
  }

  updateWeather(dt, speed) {
    const w = this.weather;
    const pos = w.obj.geometry.attributes.position.array;
    if (w.type === 'snow') {
      for (let i = 0; i < w.N; i += 1) {
        const k = i * 3;
        pos[k] += Math.sin(i * 1.7 + performance.now() * 0.0007) * 0.6 * dt;
        pos[k + 1] -= (1.6 + (i % 7) * 0.2) * dt;
        pos[k + 2] += speed * dt;
        if (pos[k + 1] < -1) pos[k + 1] += 36;
        if (pos[k + 2] > PLAYER_Z + 22) pos[k + 2] -= 110;
      }
    } else {
      const sd = w.seed;
      const len = 0.9 + speed * 0.02;
      for (let i = 0; i < w.N; i += 1) {
        const k = i * 3;
        sd[k + 1] -= 24 * dt;
        sd[k + 2] += speed * dt;
        if (sd[k + 1] < -1) sd[k + 1] += 30;
        if (sd[k + 2] > PLAYER_Z + 18) sd[k + 2] -= 90;
        const o = i * 6;
        pos[o] = sd[k]; pos[o + 1] = sd[k + 1]; pos[o + 2] = sd[k + 2];
        pos[o + 3] = sd[k] + 0.05; pos[o + 4] = sd[k + 1] + len; pos[o + 5] = sd[k + 2] - speed * 0.012;
      }
    }
    w.obj.geometry.attributes.position.needsUpdate = true;
  }

  setShadowQuality(q) {
    const size = q === 'high' ? 2048 : 1024;
    if (this.sun.shadow.mapSize.x !== size) {
      this.sun.shadow.mapSize.set(size, size);
      if (this.sun.shadow.map) {
        this.sun.shadow.map.dispose();
        this.sun.shadow.map = null;
      }
    }
  }
}

function makeCloudTexture() {
  return canvasTexture(256, 128, (ctx, w, h) => {
    const rnd = mulberry32(42);
    for (let i = 0; i < 26; i += 1) {
      const x = w * (0.15 + rnd() * 0.7);
      const y = h * (0.4 + rnd() * 0.3);
      const r = 18 + rnd() * 34;
      const grd = ctx.createRadialGradient(x, y, 0, x, y, r);
      grd.addColorStop(0, 'rgba(255,255,255,0.55)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = grd;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  });
}

function makeWaterNormal() {
  const N = 256;
  const canvas = document.createElement('canvas');
  canvas.width = N;
  canvas.height = N;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(N, N);
  const hgt = new Float32Array(N * N);
  for (let y = 0; y < N; y += 1) {
    for (let x = 0; x < N; x += 1) {
      const u = (x / N) * Math.PI * 2;
      const v = (y / N) * Math.PI * 2;
      hgt[y * N + x] = Math.sin(u * 3 + Math.sin(v * 2) * 1.5) * 0.5 + Math.sin(v * 5 + u * 2) * 0.3 + Math.sin(u * 9 - v * 7) * 0.15 + Math.sin(u * 17 + v * 13) * 0.08;
    }
  }
  for (let y = 0; y < N; y += 1) {
    for (let x = 0; x < N; x += 1) {
      const dx = hgt[y * N + ((x + 1) % N)] - hgt[y * N + ((x - 1 + N) % N)];
      const dy = hgt[((y + 1) % N) * N + x] - hgt[((y - 1 + N) % N) * N + x];
      const nx = -dx * 2;
      const ny = -dy * 2;
      const nz = 1;
      const l = Math.hypot(nx, ny, nz);
      const k = (y * N + x) * 4;
      img.data[k] = ((nx / l) * 0.5 + 0.5) * 255;
      img.data[k + 1] = ((ny / l) * 0.5 + 0.5) * 255;
      img.data[k + 2] = ((nz / l) * 0.5 + 0.5) * 255;
      img.data[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}
