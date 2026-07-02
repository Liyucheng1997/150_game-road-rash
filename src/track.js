import * as THREE from 'three';

export const ROAD_WIDTH = 16;
export const PLAYER_Z = 12;

const SAMPLE = 4;
const D_MIN = -28;
const D_MAX = 300;
const ROWS = (D_MAX - D_MIN) / SAMPLE + 1;
const ORIGIN_ROW = -D_MIN / SAMPLE;

const HW = ROAD_WIDTH / 2;

// 横截面：成对顶点保证每条色带颜色分明（草地 | 红白路肩 | 沥青 | 中线 | 沥青 | 路肩 | 草地）
const CROSS = [
  [-120, 'grass'], [-HW - 1.6, 'grass'],
  [-HW - 1.6, 'rumble'], [-HW, 'rumble'],
  [-HW, 'road'], [-0.22, 'road'],
  [-0.22, 'line'], [0.22, 'line'],
  [0.22, 'road'], [HW, 'road'],
  [HW, 'rumble'], [HW + 1.6, 'rumble'],
  [HW + 1.6, 'grass'], [120, 'grass'],
];
const VERTS_PER_ROW = CROSS.length;

const COL = {
  grassA: new THREE.Color(0x69a24f),
  grassB: new THREE.Color(0x5f974a),
  roadA: new THREE.Color(0x3d4349),
  roadB: new THREE.Color(0x41474e),
  rumbleA: new THREE.Color(0xc84a3e),
  rumbleB: new THREE.Color(0xeae6de),
  line: new THREE.Color(0xf4f1e2),
};

export class Track {
  constructor(length, curviness, hilliness) {
    this.length = length;
    this.trackPos = 0;

    // 整条赛道的曲率表（分段生成直道/弯道，再平滑过渡）
    const n = Math.ceil((length + D_MAX) / SAMPLE) + 8;
    this.curv = new Float32Array(n);
    let s = 260;
    let prevDir = 0;
    while (s < length - 500) {
      const straight = Math.random() < 0.32;
      const len = 130 + Math.random() * (straight ? 260 : 200);
      let c = 0;
      if (!straight) {
        const dir = prevDir !== 0 && Math.random() < 0.6 ? -prevDir : (Math.random() < 0.5 ? -1 : 1);
        c = dir * (0.0013 + Math.random() * 0.0021) * curviness;
        prevDir = dir;
      }
      const i0 = Math.floor(s / SAMPLE);
      const i1 = Math.min(n - 1, Math.floor((s + len) / SAMPLE));
      for (let i = i0; i <= i1; i += 1) this.curv[i] = c;
      s += len;
    }
    for (let pass = 0; pass < 2; pass += 1) {
      const src = this.curv.slice();
      const w = 10;
      for (let i = 0; i < n; i += 1) {
        let sum = 0;
        let cnt = 0;
        for (let j = -w; j <= w; j += 1) {
          const k = i + j;
          if (k >= 0 && k < n) { sum += src[k]; cnt += 1; }
        }
        this.curv[i] = sum / cnt;
      }
    }

    this.hillA = 3.5 * hilliness;
    this.hillB = 8 * hilliness;
    this.hillF1 = 0.008;
    this.hillF2 = 0.0019;
    this.p1 = Math.random() * 10;
    this.p2 = Math.random() * 10;

    this.offset = new Float32Array(ROWS);
    this.yaw = new Float32Array(ROWS);
    this.height = new Float32Array(ROWS);

    this.buildRibbon();
  }

  curvatureAt(s) {
    if (s < 0) return 0;
    const f = s / SAMPLE;
    const i = Math.floor(f);
    if (i >= this.curv.length - 1) return 0;
    return this.curv[i] + (this.curv[i + 1] - this.curv[i]) * (f - i);
  }

  elevationAt(s) {
    return this.hillA * Math.sin(s * this.hillF1 + this.p1) + this.hillB * Math.sin(s * this.hillF2 + this.p2);
  }

  slopeAt(s) {
    return this.hillA * this.hillF1 * Math.cos(s * this.hillF1 + this.p1)
      + this.hillB * this.hillF2 * Math.cos(s * this.hillF2 + this.p2);
  }

  // 每帧根据玩家位置重建前后视野的横向偏移/朝向/高度查找表
  updateProjection(trackPos) {
    this.trackPos = trackPos;
    const e0 = this.elevationAt(trackPos);
    const slope = this.slopeAt(trackPos);

    this.offset[ORIGIN_ROW] = 0;
    this.yaw[ORIGIN_ROW] = 0;
    this.height[ORIGIN_ROW] = 0;

    let heading = 0;
    let xo = 0;
    for (let i = ORIGIN_ROW + 1; i < ROWS; i += 1) {
      const d = D_MIN + i * SAMPLE;
      heading += this.curvatureAt(trackPos + d) * SAMPLE;
      xo += Math.sin(heading) * SAMPLE;
      this.offset[i] = xo;
      this.yaw[i] = heading;
      this.height[i] = this.elevationAt(trackPos + d) - e0 - slope * d;
    }
    heading = 0;
    xo = 0;
    for (let i = ORIGIN_ROW - 1; i >= 0; i -= 1) {
      const d = D_MIN + i * SAMPLE;
      heading -= this.curvatureAt(trackPos + d) * SAMPLE;
      xo -= Math.sin(heading) * SAMPLE;
      this.offset[i] = xo;
      this.yaw[i] = heading;
      this.height[i] = this.elevationAt(trackPos + d) - e0 - slope * d;
    }
  }

  sampleAtD(d, out = {}) {
    const clamped = THREE.MathUtils.clamp(d, D_MIN, D_MAX - 0.001);
    const f = (clamped - D_MIN) / SAMPLE;
    const i = Math.floor(f);
    const t = f - i;
    out.offset = this.offset[i] + (this.offset[i + 1] - this.offset[i]) * t;
    out.yaw = this.yaw[i] + (this.yaw[i + 1] - this.yaw[i]) * t;
    out.height = this.height[i] + (this.height[i + 1] - this.height[i]) * t;
    return out;
  }

  // 把赛道坐标 (s, 横向 x) 投影为世界坐标，返回该处道路朝向角
  project(s, x, out) {
    const d = s - this.trackPos;
    this.sampleAtD(d, projSample);
    const yw = projSample.yaw;
    out.set(
      projSample.offset + x * Math.cos(yw),
      projSample.height,
      PLAYER_Z - d + x * Math.sin(yw),
    );
    return yw;
  }

  buildRibbon() {
    const geo = new THREE.BufferGeometry();
    const vertCount = ROWS * VERTS_PER_ROW;
    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const normals = new Float32Array(vertCount * 3);
    for (let i = 0; i < vertCount; i += 1) normals[i * 3 + 1] = 1;

    const indices = [];
    for (let r = 0; r < ROWS - 1; r += 1) {
      for (let k = 0; k < VERTS_PER_ROW; k += 2) {
        const a = r * VERTS_PER_ROW + k;
        const b = a + 1;
        const c = (r + 1) * VERTS_PER_ROW + k;
        const d = c + 1;
        indices.push(a, b, c, b, d, c);
      }
    }

    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
    geo.setIndex(indices);

    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    this.ribbon = new THREE.Mesh(geo, mat);
    this.ribbon.receiveShadow = true;
    this.ribbon.frustumCulled = false;
  }

  updateRibbon() {
    const pos = this.ribbon.geometry.attributes.position;
    const col = this.ribbon.geometry.attributes.color;
    const base = Math.floor(this.trackPos / SAMPLE) * SAMPLE;

    for (let r = 0; r < ROWS; r += 1) {
      const worldS = base + D_MIN + r * SAMPLE;
      const d = worldS - this.trackPos;
      this.sampleAtD(d, projSample);
      const yw = projSample.yaw;
      const cosY = Math.cos(yw);
      const sinY = Math.sin(yw);
      const band = ((Math.floor(worldS / 8) % 2) + 2) % 2;
      const dash = ((Math.floor(worldS / 10) % 2) + 2) % 2;
      const grass = band ? COL.grassA : COL.grassB;
      const road = band ? COL.roadA : COL.roadB;
      const rumble = band ? COL.rumbleA : COL.rumbleB;
      const line = dash ? COL.line : road;

      for (let k = 0; k < VERTS_PER_ROW; k += 1) {
        const [cx, cls] = CROSS[k];
        const vi = (r * VERTS_PER_ROW + k) * 3;
        pos.array[vi] = projSample.offset + cx * cosY;
        pos.array[vi + 1] = projSample.height;
        pos.array[vi + 2] = PLAYER_Z - d + cx * sinY;
        const c = cls === 'grass' ? grass : cls === 'road' ? road : cls === 'rumble' ? rumble : line;
        col.array[vi] = c.r;
        col.array[vi + 1] = c.g;
        col.array[vi + 2] = c.b;
      }
    }
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }
}

const projSample = { offset: 0, yaw: 0, height: 0 };
