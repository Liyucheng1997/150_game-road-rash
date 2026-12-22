import * as THREE from 'three';

// 粒子池：一次绘制调用渲染上千个软粒子。world=true 的粒子随世界一起向后滚动（相对玩家静止的尘土/碎片）。

const VERT = /* glsl */`
attribute float size;
attribute float alpha;
attribute vec3 color;
varying float vAlpha;
varying vec3 vColor;
uniform float scale;
void main() {
  vAlpha = alpha;
  vColor = color;
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = size * scale / max(0.1, -mv.z);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */`
varying float vAlpha;
varying vec3 vColor;
uniform float hard;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float d = length(c) * 2.0;
  if (d > 1.0) discard;
  float a = mix(1.0 - d * d, 1.0 - smoothstep(0.6, 1.0, d), hard) * vAlpha;
  gl_FragColor = vec4(vColor, a);
}`;

class Pool {
  constructor(scene, n, additive) {
    this.n = n;
    this.pos = new Float32Array(n * 3);
    this.col = new Float32Array(n * 3);
    this.size = new Float32Array(n);
    this.alpha = new Float32Array(n);
    this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.max = new Float32Array(n);
    this.s0 = new Float32Array(n);
    this.s1 = new Float32Array(n);
    this.grav = new Float32Array(n);
    this.drag = new Float32Array(n);
    this.world = new Uint8Array(n);
    this.a0 = new Float32Array(n);
    this.cursor = 0;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { scale: { value: 400 }, hard: { value: additive ? 0 : 0.6 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    scene.add(this.points);
  }

  spawn(x, y, z, vx, vy, vz, color, size, life, o = {}) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.col[i * 3] = color.r; this.col[i * 3 + 1] = color.g; this.col[i * 3 + 2] = color.b;
    this.life[i] = life;
    this.max[i] = life;
    this.s0[i] = size;
    this.s1[i] = o.grow != null ? size * o.grow : size * 0.3;
    this.grav[i] = o.gravity ?? 0;
    this.drag[i] = o.drag ?? 0;
    this.world[i] = o.world ? 1 : 0;
    this.a0[i] = o.alpha ?? 1;
  }

  update(dt, scroll) {
    for (let i = 0; i < this.n; i += 1) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = 1 - this.life[i] / this.max[i];
      const d = Math.max(0, 1 - this.drag[i] * dt);
      const j = i * 3;
      this.vel[j] *= d; this.vel[j + 2] *= d;
      this.vel[j + 1] = this.vel[j + 1] * d - this.grav[i] * dt;
      this.pos[j] += this.vel[j] * dt;
      this.pos[j + 1] += this.vel[j + 1] * dt;
      this.pos[j + 2] += this.vel[j + 2] * dt + (this.world[i] ? scroll * dt : 0);
      this.size[i] = this.s0[i] + (this.s1[i] - this.s0[i]) * k;
      this.alpha[i] = this.a0[i] * (1 - k) * Math.min(1, k * 12 + 0.2);
      if (this.life[i] <= 0) this.alpha[i] = 0;
    }
    const a = this.points.geometry.attributes;
    a.position.needsUpdate = true;
    a.color.needsUpdate = true;
    a.size.needsUpdate = true;
    a.alpha.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
    this.alpha.fill(0);
  }
}

const C = new THREE.Color();

export class Particles {
  constructor(scene) {
    this.glow = new Pool(scene, 1400, true);
    this.soft = new Pool(scene, 1600, false);
    this.scroll = 0;
  }

  setViewport(height, fov) {
    const s = height / (2 * Math.tan(THREE.MathUtils.degToRad(fov) / 2));
    this.glow.mat.uniforms.scale.value = s;
    this.soft.mat.uniforms.scale.value = s;
  }

  update(dt, scroll) {
    this.glow.update(dt, scroll);
    this.soft.update(dt, scroll);
  }

  clear() {
    this.glow.clear();
    this.soft.clear();
  }

  // ---- 效果预设
  sparks(p, n = 14, dir = 0, speed = 9) {
    for (let i = 0; i < n; i += 1) {
      C.setRGB(3, 2.2 - Math.random(), 0.6);
      this.glow.spawn(p.x, p.y, p.z, (Math.random() - 0.5) * speed + dir * speed * 0.6, Math.random() * speed * 0.7, (Math.random() - 0.3) * speed, C, 0.045 + Math.random() * 0.05, 0.25 + Math.random() * 0.4, { gravity: 18, world: true, grow: 0.2 });
    }
  }

  hit(p, color = 0xfff0a0, n = 16) {
    C.set(color).multiplyScalar(2.5);
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const b = Math.random() * 2 - 1;
      const s = 4 + Math.random() * 6;
      this.glow.spawn(p.x, p.y, p.z, Math.cos(a) * s, b * s, Math.sin(a) * s, C, 0.06 + Math.random() * 0.07, 0.2 + Math.random() * 0.25, { drag: 3, gravity: 9 });
    }
    C.setRGB(3, 3, 2.6);
    this.glow.spawn(p.x, p.y, p.z, 0, 0, 0, C, 0.7, 0.09, { grow: 0.1 });
  }

  electric(p) {
    C.setRGB(0.8, 2.2, 4);
    for (let i = 0; i < 22; i += 1) {
      this.glow.spawn(p.x + (Math.random() - 0.5) * 0.6, p.y + (Math.random() - 0.5) * 0.8, p.z + (Math.random() - 0.5) * 0.6, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8, C, 0.1 + Math.random() * 0.12, 0.2 + Math.random() * 0.2, { drag: 6 });
    }
  }

  dust(p, color, n = 2, spread = 0.5) {
    for (let i = 0; i < n; i += 1) {
      C.set(color);
      this.soft.spawn(p.x + (Math.random() - 0.5) * spread, p.y + 0.2, p.z + Math.random() * 0.3, (Math.random() - 0.5) * 2, 0.8 + Math.random() * 1.6, 1 + Math.random() * 2, C, 0.5 + Math.random() * 0.4, 0.6 + Math.random() * 0.5, { world: true, grow: 3.2, drag: 1.5, alpha: 0.55 });
    }
  }

  smoke(p, n = 1, dark = 0.6) {
    for (let i = 0; i < n; i += 1) {
      C.setRGB(dark, dark, dark * 1.05);
      this.soft.spawn(p.x + (Math.random() - 0.5) * 0.3, p.y, p.z, (Math.random() - 0.5), 0.6 + Math.random(), 0.5, C, 0.4, 0.8 + Math.random() * 0.5, { world: true, grow: 4, drag: 1, alpha: 0.4 });
    }
  }

  debris(p, color, n = 20) {
    for (let i = 0; i < n; i += 1) {
      C.set(color).multiplyScalar(0.7 + Math.random() * 0.5);
      this.soft.spawn(p.x, p.y + 0.5, p.z, (Math.random() - 0.5) * 10, 2 + Math.random() * 7, (Math.random() - 0.5) * 10, C, 0.14 + Math.random() * 0.12, 0.6 + Math.random() * 0.6, { gravity: 16, world: true, grow: 1, alpha: 1 });
    }
  }

  flame(p, vz, color = null) {
    if (color) C.set(color); else C.setRGB(0.6 + Math.random() * 0.5, 1.4, 3.4);
    this.glow.spawn(p.x + (Math.random() - 0.5) * 0.06, p.y + (Math.random() - 0.5) * 0.06, p.z, (Math.random() - 0.5) * 0.6, (Math.random() - 0.3) * 0.6, vz * 1.6, C, 0.07 + Math.random() * 0.05, 0.12 + Math.random() * 0.1, { grow: 0.2 });
  }

  explosion(p) {
    C.setRGB(4, 1.8, 0.4);
    for (let i = 0; i < 40; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const s = 3 + Math.random() * 7;
      this.glow.spawn(p.x, p.y + 0.6, p.z, Math.cos(a) * s, Math.random() * 7, Math.sin(a) * s, C, 0.6 + Math.random() * 0.5, 0.4 + Math.random() * 0.4, { drag: 2.5, world: true, grow: 2 });
    }
    this.smoke(p, 14, 0.25);
  }

  // 雪崩/沙暴先头：迎面扑来的碎屑
  rush(p, color, vz) {
    C.set(color);
    this.soft.spawn(p.x, p.y, p.z, (Math.random() - 0.5) * 6, Math.random() * 3, -Math.max(8, vz), C, 0.7 + Math.random() * 1.4, 0.7 + Math.random() * 0.5, { world: true, grow: 3, drag: 0.8, alpha: 0.5, gravity: 1 });
  }

  fire(p) {
    C.setRGB(4, 1.3 + Math.random(), 0.25);
    this.glow.spawn(p.x, p.y, p.z, (Math.random() - 0.5) * 1.2, 1.5 + Math.random() * 2, 1, C, 0.3 + Math.random() * 0.3, 0.3 + Math.random() * 0.25, { world: true, grow: 0.3, drag: 1 });
  }

  ring(p, color, r = 4) {
    C.set(color).multiplyScalar(3);
    for (let i = 0; i < 48; i += 1) { const a = (i / 48) * Math.PI * 2; this.glow.spawn(p.x, p.y + 0.4, p.z, Math.cos(a) * r * 4, Math.random() * 0.8, Math.sin(a) * r * 4, C, 0.12, 0.26 + Math.random() * 0.08, { grow: 0.5, drag: 1 }); }
  }

  splash(p) {
    C.setRGB(0.9, 0.95, 1.0);
    for (let i = 0; i < 26; i += 1) {
      this.soft.spawn(p.x + (Math.random() - 0.5), p.y, p.z + (Math.random() - 0.5), (Math.random() - 0.5) * 5, 3 + Math.random() * 6, (Math.random() - 0.5) * 5, C, 0.3, 0.8, { gravity: 12, world: true, grow: 2, alpha: 0.7 });
    }
  }

  confetti(p) {
    const cols = [0xff3b5c, 0xffd23d, 0x3dd6ff, 0x6bff8a, 0xffffff, 0xff7ad9];
    for (let i = 0; i < 90; i += 1) {
      C.set(cols[i % cols.length]).multiplyScalar(1.4);
      this.glow.spawn(p.x + (Math.random() - 0.5) * 16, p.y + 7 + Math.random() * 2, p.z + (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4, C, 0.2, 2 + Math.random() * 1.5, { gravity: 3, drag: 1.2, world: true, grow: 1 });
    }
  }
}
