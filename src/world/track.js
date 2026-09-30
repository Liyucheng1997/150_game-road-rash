import * as THREE from 'three';
import { clamp, lerp, smoothstep, mulberry32, noise1, noise2, fbm2 } from '../core/util.js';

// 路面半宽（沥青）与路肩宽度
export const ROAD_HW = 8;
export const CURB = 1.2;
export const EDGE = ROAD_HW + CURB;
export const RAIL_X = EDGE + 0.55;
export const WALL_X = EDGE + 2.6;
export const PLAYER_Z = 12;

export const SAMPLE = 4;
export const D_MIN = -44;
export const D_MAX = 392;
const ROWS = (D_MAX - D_MIN) / SAMPLE + 1;
const S0 = -160; // 数组起点（起跑线后方也要能看到路）

// 路边地形列：距路肩的横向距离
const COLS = [0, 1.4, 3.2, 6, 10, 16, 25, 38, 56, 80, 118];
const NC = COLS.length;

// 侧面类型
export const SIDE = { FLAT: 0, DROP: 1, CLIFF: 2, BEACH: 3, WALK: 4 };
export const BARRIER = { NONE: 0, RAIL: 1, WALL: 2 };

const tmpColor = new THREE.Color();
const tmpColor2 = new THREE.Color();

// 赛道 = 整条路的曲率/朝向/平面坐标/海拔表 + 每帧围绕视点重建的路面、地形、护栏网格。
// 渲染坐标系以视点（玩家）为原点并随其朝向旋转，因此远处物体永远不会有浮点抖动。
export class Track {
  constructor(def, anisotropy = 4) {
    this.def = def;
    this.theme = def.theme;
    this.length = def.length;
    this.seed = def.seed;
    const rnd = mulberry32(def.seed);
    this.rnd = rnd;

    const n = Math.ceil((def.length + D_MAX + 400 - S0) / SAMPLE) + 4;
    this.n = n;
    this.C = new Float32Array(n);
    this.E = new Float32Array(n);
    this.H = new Float32Array(n);
    this.GX = new Float32Array(n);
    this.GZ = new Float32Array(n);
    this.sideL = new Uint8Array(n);
    this.sideR = new Uint8Array(n);
    this.barL = new Uint8Array(n);
    this.barR = new Uint8Array(n);

    this.genCurvature(rnd);
    this.genElevation(rnd);
    this.genSides(rnd);
    this.integrate();

    this.view = { s: 0, h: 0, x: 0, z: 0, e: 0, c: 1, sn: 0 };
    this.buildMeshes(anisotropy);
    this.setView(0);
  }

  // ---------------------------------------------------------------- 生成

  idxOf(s) {
    return (s - S0) / SAMPLE;
  }

  genCurvature(rnd) {
    const { C, n } = this;
    const cv = this.def.curviness;
    let s = 320;
    let prevDir = 0;
    const end = this.length - 380;
    while (s < end) {
      const straight = rnd() < 0.28;
      const len = straight ? 110 + rnd() * 240 : 140 + rnd() * 220;
      let c = 0;
      if (!straight) {
        const dir = prevDir !== 0 && rnd() < 0.62 ? -prevDir : (rnd() < 0.5 ? -1 : 1);
        c = dir * (0.0012 + rnd() * 0.0022) * cv;
        prevDir = dir;
      }
      const i0 = Math.max(0, Math.floor(this.idxOf(s)));
      const i1 = Math.min(n - 1, Math.floor(this.idxOf(Math.min(end, s + len))));
      for (let i = i0; i <= i1; i += 1) C[i] = c;
      s += len;
    }
    // 平滑过渡（缓和曲线）
    for (let pass = 0; pass < 3; pass += 1) {
      const src = C.slice();
      const w = 7;
      for (let i = 0; i < n; i += 1) {
        let sum = 0;
        let cnt = 0;
        for (let j = -w; j <= w; j += 1) {
          const k = i + j;
          if (k >= 0 && k < n) { sum += src[k]; cnt += 1; }
        }
        C[i] = sum / cnt;
      }
    }
    // 安全上限：保证地形列不会在弯内侧翻折
    for (let i = 0; i < n; i += 1) C[i] = clamp(C[i], -0.0058, 0.0058);
  }

  genElevation(rnd) {
    const { E, n } = this;
    const hill = this.def.hilliness;
    const seed = this.seed;
    for (let i = 0; i < n; i += 1) {
      const s = S0 + i * SAMPLE;
      const fade = smoothstep(120, 420, s); // 起跑区平坦
      E[i] = fade * hill * (10 * noise1(s / 560, seed) + 4 * noise1(s / 190, seed + 5) + 1.2 * noise1(s / 70, seed + 9));
    }
    // 飞坡：挑选较直的路段，做一个缓升陡降的坡顶
    this.jumps = [];
    const want = this.def.jumps;
    let tries = 0;
    while (this.jumps.length < want && tries < 400) {
      tries += 1;
      const s = 600 + rnd() * (this.length - 1000);
      if (this.jumps.some((j) => Math.abs(j.s - s) < 380)) continue;
      let maxC = 0;
      for (let d = -120; d <= 90; d += SAMPLE) maxC = Math.max(maxC, Math.abs(this.curvatureAt(s + d)));
      if (maxC > 0.0016) continue;
      const h = 3.2 + rnd() * 1.6;
      this.jumps.push({ s, h });
    }
    this.jumps.sort((a, b) => a.s - b.s);
    for (const j of this.jumps) {
      const rise = 64;
      const drop = 14;
      for (let i = 0; i < n; i += 1) {
        const s = S0 + i * SAMPLE;
        const u = s - (j.s - rise);
        if (u < 0 || u > rise + drop + 40) continue;
        let k;
        if (u <= rise) k = Math.pow(u / rise, 1.6);
        else if (u <= rise + drop) k = 1 - smoothstep(0, 1, (u - rise) / drop) * 1.05;
        else k = -0.05 * (1 - (u - rise - drop) / 40);
        E[i] += j.h * k;
      }
    }
    // 海岸：海平面在整条路最低点之下
    if (this.theme.water) {
      let minE = Infinity;
      for (let i = 0; i < n; i += 1) minE = Math.min(minE, E[i]);
      this.waterLevel = minE + this.theme.water.level;
    }
    let minE = Infinity;
    for (let i = 0; i < n; i += 1) minE = Math.min(minE, E[i]);
    this.minElev = minE;
  }

  genSides(rnd) {
    const { sideL, sideR, barL, barR, n } = this;
    const terrain = this.theme.terrain;
    const seed = this.seed;
    for (let i = 0; i < n; i += 1) {
      const s = S0 + i * SAMPLE;
      let L = SIDE.FLAT;
      let R = SIDE.FLAT;
      if (terrain === 'coast') {
        L = noise1(s / 520, seed + 21) > -0.15 ? SIDE.DROP : SIDE.BEACH;
        R = noise1(s / 430, seed + 33) > 0.1 ? SIDE.CLIFF : SIDE.FLAT;
      } else if (terrain === 'mountain') {
        const side = noise1(s / 700, seed + 44) > 0 ? 1 : -1;
        L = side > 0 ? SIDE.DROP : SIDE.CLIFF;
        R = side > 0 ? SIDE.CLIFF : SIDE.DROP;
      } else if (terrain === 'city') {
        L = SIDE.WALK;
        R = SIDE.WALK;
      }
      if (s < 60) {
        if (L === SIDE.CLIFF) L = SIDE.FLAT;
        if (R === SIDE.CLIFF) R = SIDE.FLAT;
      }
      sideL[i] = L;
      sideR[i] = R;
      barL[i] = L === SIDE.DROP ? BARRIER.RAIL : L === SIDE.CLIFF ? BARRIER.WALL : BARRIER.NONE;
      barR[i] = R === SIDE.DROP ? BARRIER.RAIL : R === SIDE.CLIFF ? BARRIER.WALL : BARRIER.NONE;
    }
    // 起跑线前后不设护栏
    for (let i = 0; i < n; i += 1) {
      const s = S0 + i * SAMPLE;
      if (s < 40) { barL[i] = barL[i] === BARRIER.RAIL ? BARRIER.NONE : barL[i]; barR[i] = barR[i] === BARRIER.RAIL ? BARRIER.NONE : barR[i]; }
    }
  }

  integrate() {
    const { C, H, GX, GZ, n } = this;
    const i0 = Math.round(this.idxOf(0));
    H[i0] = 0; GX[i0] = 0; GZ[i0] = 0;
    for (let i = i0; i < n - 1; i += 1) {
      H[i + 1] = H[i] + C[i] * SAMPLE;
      const hm = (H[i] + H[i + 1]) * 0.5;
      GX[i + 1] = GX[i] + Math.sin(hm) * SAMPLE;
      GZ[i + 1] = GZ[i] - Math.cos(hm) * SAMPLE;
    }
    for (let i = i0; i > 0; i -= 1) {
      H[i - 1] = H[i] - C[i - 1] * SAMPLE;
      const hm = (H[i] + H[i - 1]) * 0.5;
      GX[i - 1] = GX[i] - Math.sin(hm) * SAMPLE;
      GZ[i - 1] = GZ[i] + Math.cos(hm) * SAMPLE;
    }
    // 小地图折线
    this.mapPts = [];
    for (let s = 0; s <= this.length; s += 30) {
      const k = this.at(s);
      this.mapPts.push([k.x, k.z]);
    }
  }

  // ---------------------------------------------------------------- 查询

  // 插值取样：返回 {x, z, h, e}（全局平面坐标、朝向、海拔）
  at(s, out = {}) {
    let f = this.idxOf(s);
    f = clamp(f, 0, this.n - 1.001);
    const i = Math.floor(f);
    const t = f - i;
    out.x = this.GX[i] + (this.GX[i + 1] - this.GX[i]) * t;
    out.z = this.GZ[i] + (this.GZ[i + 1] - this.GZ[i]) * t;
    out.h = this.H[i] + (this.H[i + 1] - this.H[i]) * t;
    out.e = this.E[i] + (this.E[i + 1] - this.E[i]) * t;
    return out;
  }

  curvatureAt(s) {
    const f = clamp(this.idxOf(s), 0, this.n - 1.001);
    const i = Math.floor(f);
    return this.C[i] + (this.C[i + 1] - this.C[i]) * (f - i);
  }

  elevationAt(s) {
    const f = clamp(this.idxOf(s), 0, this.n - 1.001);
    const i = Math.floor(f);
    return this.E[i] + (this.E[i + 1] - this.E[i]) * (f - i);
  }

  slopeAt(s) {
    return (this.elevationAt(s + 2) - this.elevationAt(s - 2)) / 4;
  }

  headingAt(s) {
    const f = clamp(this.idxOf(s), 0, this.n - 1.001);
    const i = Math.floor(f);
    return this.H[i] + (this.H[i + 1] - this.H[i]) * (f - i);
  }

  sideAt(s, side) {
    const i = clamp(Math.round(this.idxOf(s)), 0, this.n - 1);
    return side < 0 ? this.sideL[i] : this.sideR[i];
  }

  barrierAt(s, side) {
    const i = clamp(Math.round(this.idxOf(s)), 0, this.n - 1);
    return side < 0 ? this.barL[i] : this.barR[i];
  }

  // 该侧可活动的横向极限（护栏 / 峭壁 / 开阔草地）
  limitAt(s, side) {
    const b = this.barrierAt(s, side);
    if (b === BARRIER.RAIL) return RAIL_X - 0.45;
    if (b === BARRIER.WALL) return WALL_X - 0.5;
    return 15;
  }

  // 路边地形相对路面的高度
  sideHeight(s, dist, side, roadE, type) {
    const seed = this.seed + (side < 0 ? 0 : 101);
    const terrain = this.theme.terrain;
    if (dist <= 0) return 0;
    switch (terrain) {
      case 'rolling': {
        const ditch = -0.55 * Math.exp(-(((dist - 2.6) / 1.1) ** 2));
        const n1 = fbm2(s / 90, dist / 38, seed, 3);
        const n2 = noise2(s / 320, dist / 90, seed + 7);
        return ditch + smoothstep(5, 42, dist) * (3.5 + 5 * n1) + smoothstep(40, 118, dist) * (9 + 14 * n2);
      }
      case 'dunes': {
        const n1 = fbm2(s / 70, dist / 30, seed, 3);
        const n2 = noise2(s / 260, dist / 80, seed + 3);
        return smoothstep(6, 46, dist) * (2 + 3.2 * n1) + smoothstep(46, 118, dist) * (5 + 9 * n2);
      }
      case 'city': {
        return dist < 0.3 ? smoothstep(0, 0.3, dist) * 0.22 : 0.22;
      }
      case 'coast': {
        if (type === SIDE.DROP) {
          const target = this.waterLevel - 4 - roadE;
          const rough = fbm2(s / 40, dist / 12, seed, 3) * 1.8 * smoothstep(4, 20, dist);
          return smoothstep(2.2, 20, dist) * target + rough;
        }
        if (type === SIDE.BEACH) {
          const target = this.waterLevel - 2.5 - roadE;
          return smoothstep(4, 70, dist) * target + noise2(s / 50, dist / 20, seed) * 0.5 * smoothstep(3, 10, dist);
        }
        if (type === SIDE.CLIFF) {
          const n1 = fbm2(s / 50, dist / 16, seed, 3);
          return smoothstep(2.6, 16, dist) * (11 + 7 * n1) + smoothstep(16, 90, dist) * (14 + 12 * noise2(s / 200, 1, seed));
        }
        const n1 = fbm2(s / 90, dist / 38, seed, 3);
        return smoothstep(5, 42, dist) * (3 + 4 * n1) + smoothstep(40, 118, dist) * (8 + 8 * n1);
      }
      case 'mountain': {
        if (type === SIDE.CLIFF) {
          const n1 = fbm2(s / 45, dist / 14, seed, 4);
          return smoothstep(2.6, 11, dist) * (11 + 7 * n1) + smoothstep(8, 118, dist) * (26 + 22 * noise2(s / 260, 3, seed));
        }
        const n1 = fbm2(s / 60, dist / 20, seed, 3);
        return -smoothstep(3.4, 32, dist) * (20 + 12 * n1) - smoothstep(30, 118, dist) * (26 + 16 * noise2(s / 300, 2, seed));
      }
      default:
        return 0;
    }
  }

  // ---------------------------------------------------------------- 视点投影

  setView(s) {
    const v = this.view;
    const k = this.at(s, v);
    v.s = s;
    v.c = Math.cos(k.h);
    v.sn = Math.sin(k.h);
  }

  // 赛道坐标 (s, x) → 渲染坐标；返回该处道路相对朝向（mesh.rotation.y = -yaw）
  project(s, x, out, y = 0) {
    const k = this.at(s, tmpAt);
    const px = k.x + x * Math.cos(k.h) - this.view.x;
    const pz = k.z + x * Math.sin(k.h) - this.view.z;
    const v = this.view;
    out.x = px * v.c + pz * v.sn;
    out.z = -px * v.sn + pz * v.c + PLAYER_Z;
    out.y = k.e - v.e + y;
    return k.h - v.h;
  }

  // 同 project，但物体落在路边地形上
  projectGround(s, x, out, y = 0) {
    const yaw = this.project(s, x, out, y);
    const ax = Math.abs(x);
    if (ax > EDGE) {
      const side = x < 0 ? -1 : 1;
      out.y += this.sideHeight(s, ax - EDGE, side, tmpAt.e, this.sideAt(s, side));
    }
    return yaw;
  }

  // ---------------------------------------------------------------- 网格

  buildMeshes(anisotropy) {
    this.group = new THREE.Group();

    // 路面
    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ROWS * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    roadGeo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ROWS * 2 * 2), 2).setUsage(THREE.DynamicDrawUsage));
    const normals = new Float32Array(ROWS * 2 * 3);
    for (let i = 0; i < ROWS * 2; i += 1) normals[i * 3 + 1] = 1;
    roadGeo.setAttribute('normal', new THREE.BufferAttribute(normals, 3).setUsage(THREE.DynamicDrawUsage));
    const roadIdx = [];
    for (let r = 0; r < ROWS - 1; r += 1) {
      const a = r * 2;
      roadIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    roadGeo.setIndex(roadIdx);
    this.roadTex = makeRoadTexture(this.theme);
    this.roadTex.anisotropy = anisotropy;
    const wet = this.theme.weather === 'rain';
    this.roadMat = new THREE.MeshStandardMaterial({ map: this.roadTex, roughness: wet ? 0.32 : 0.9, metalness: 0.0, envMapIntensity: wet ? 1.2 : 0.35 });
    this.road = new THREE.Mesh(roadGeo, this.roadMat);
    this.road.receiveShadow = true;
    this.road.frustumCulled = false;
    this.group.add(this.road);

    // 地形（左右两块网格）
    const tverts = ROWS * NC * 2;
    const tGeo = new THREE.BufferGeometry();
    tGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tverts * 3), 3).setUsage(THREE.DynamicDrawUsage));
    tGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(tverts * 3), 3).setUsage(THREE.DynamicDrawUsage));
    tGeo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(tverts * 3), 3).setUsage(THREE.DynamicDrawUsage));
    const tIdx = [];
    for (let side = 0; side < 2; side += 1) {
      const off = side * ROWS * NC;
      for (let r = 0; r < ROWS - 1; r += 1) {
        for (let c = 0; c < NC - 1; c += 1) {
          const a = off + r * NC + c;
          const b = a + 1;
          const cc = a + NC;
          const d = cc + 1;
          if (side === 0) tIdx.push(a, cc, b, b, cc, d);
          else tIdx.push(a, b, cc, b, d, cc);
        }
      }
    }
    tGeo.setIndex(tIdx);
    this.terrainMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
    this.terrain = new THREE.Mesh(tGeo, this.terrainMat);
    this.terrain.receiveShadow = true;
    this.terrain.frustumCulled = false;
    this.group.add(this.terrain);

    // 护栏（带立柱的 alpha 贴图条带）
    this.railTex = makeRailTexture();
    this.railTex.anisotropy = anisotropy;
    const railMat = new THREE.MeshStandardMaterial({ map: this.railTex, alphaTest: 0.5, side: THREE.DoubleSide, metalness: 0.55, roughness: 0.42 });
    this.rails = [];
    for (let side = 0; side < 2; side += 1) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ROWS * 2 * 3), 3).setUsage(THREE.DynamicDrawUsage));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(ROWS * 2 * 2), 2).setUsage(THREE.DynamicDrawUsage));
      const nn = new Float32Array(ROWS * 2 * 3);
      g.setAttribute('normal', new THREE.BufferAttribute(nn, 3).setUsage(THREE.DynamicDrawUsage));
      const idx = [];
      for (let r = 0; r < ROWS - 1; r += 1) {
        const a = r * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
      g.setIndex(idx);
      const m = new THREE.Mesh(g, railMat);
      m.castShadow = true;
      m.receiveShadow = true;
      m.frustumCulled = false;
      this.rails.push(m);
      this.group.add(m);
    }

    // 地形调色板
    const g = this.theme.ground;
    this.pal = {
      base: g.base.map((c) => new THREE.Color(c)),
      rock: new THREE.Color(g.rock),
      dirt: new THREE.Color(g.dirt),
      far: new THREE.Color(g.far),
      sand: new THREE.Color(g.sand || g.dirt),
      snow: new THREE.Color(0xf4f7fa),
      walk: new THREE.Color(0x8e9096),
      grass: new THREE.Color(g.grass || g.base[0]),
    };
  }

  // 每帧：以当前视点重建所有网格顶点
  updateMeshes() {
    const v = this.view;
    const base = Math.floor(v.s / SAMPLE) * SAMPLE;
    const rp = this.road.geometry.attributes.position.array;
    const ruv = this.road.geometry.attributes.uv.array;
    const tp = this.terrain.geometry.attributes.position.array;
    const tc = this.terrain.geometry.attributes.color.array;
    const theme = this.theme.terrain;
    const pal = this.pal;
    const seed = this.seed;

    for (let r = 0; r < ROWS; r += 1) {
      const s = base + D_MIN + r * SAMPLE;
      const i = clamp(Math.round(this.idxOf(s)), 0, this.n - 1);
      const gx = this.GX[i];
      const gz = this.GZ[i];
      const h = this.H[i];
      const e = this.E[i];
      const ch = Math.cos(h);
      const sh = Math.sin(h);
      const ey = e - v.e;
      // 行中心在渲染坐标中的位置
      const px = gx - v.x;
      const pz = gz - v.z;
      const cx = px * v.c + pz * v.sn;
      const cz = -px * v.sn + pz * v.c + PLAYER_Z;
      // 右方向（渲染坐标）
      const rh = h - v.h;
      const rx = Math.cos(rh);
      const rz = Math.sin(rh);

      // 路面两端
      const ri = r * 6;
      rp[ri] = cx - rx * EDGE; rp[ri + 1] = ey; rp[ri + 2] = cz - rz * EDGE;
      rp[ri + 3] = cx + rx * EDGE; rp[ri + 4] = ey; rp[ri + 5] = cz + rz * EDGE;
      const vv = s / 16;
      ruv[r * 4] = 0; ruv[r * 4 + 1] = vv;
      ruv[r * 4 + 2] = 1; ruv[r * 4 + 3] = vv;

      // 地形
      for (let side = 0; side < 2; side += 1) {
        const sg = side === 0 ? -1 : 1;
        const type = side === 0 ? this.sideL[i] : this.sideR[i];
        const off = side * ROWS * NC;
        let prevH = 0;
        for (let c = 0; c < NC; c += 1) {
          const dist = COLS[c];
          const lx = sg * (EDGE + dist);
          const hh = this.sideHeight(s, dist, sg, e, type);
          const vi = (off + r * NC + c) * 3;
          tp[vi] = cx + rx * lx;
          tp[vi + 1] = ey + hh;
          tp[vi + 2] = cz + rz * lx;
          // 颜色：按坡度/高度/主题着色
          const steep = c > 0 ? Math.abs(hh - prevH) / (COLS[c] - COLS[c - 1]) : 0;
          prevH = hh;
          const nz = noise2(s / 23, dist / 9 + sg * 13, seed);
          const pick = pal.base[Math.floor((noise2(s / 61, dist / 17, seed + 3) * 0.5 + 0.5) * 3.99)];
          tmpColor.copy(pick);
          if (theme === 'city') {
            if (dist < 5.5) tmpColor.copy(pal.walk).multiplyScalar(dist < 0.35 ? 1.25 : 1);
            else if (nz > 0.35) tmpColor.copy(pal.grass);
          } else if (theme === 'coast' && (type === SIDE.BEACH || type === SIDE.DROP) && ey + hh < this.waterLevel - v.e + 2.5) {
            tmpColor.copy(pal.sand);
          } else if (theme === 'mountain') {
            if (steep > 0.75) tmpColor.copy(pal.rock).lerp(pal.snow, clamp(nz * 0.4 + 0.1, 0, 0.5));
          }
          if (theme !== 'mountain' && theme !== 'city' && steep > 0.85) tmpColor.lerp(pal.rock, clamp((steep - 0.85) * 2, 0, 1));
          if (c === 0 && theme !== 'city') tmpColor.lerp(pal.dirt, 0.55);
          if (c >= NC - 3) tmpColor.lerp(pal.far, (c - (NC - 4)) / 3.5);
          tmpColor2.copy(tmpColor).multiplyScalar(1 + nz * 0.07);
          tc[vi] = tmpColor2.r; tc[vi + 1] = tmpColor2.g; tc[vi + 2] = tmpColor2.b;
        }
      }

      // 护栏
      for (let side = 0; side < 2; side += 1) {
        const sg = side === 0 ? -1 : 1;
        const on = (side === 0 ? this.barL[i] : this.barR[i]) === BARRIER.RAIL;
        const a = this.rails[side].geometry.attributes.position.array;
        const uv = this.rails[side].geometry.attributes.uv.array;
        const nn = this.rails[side].geometry.attributes.normal.array;
        const lx = sg * RAIL_X;
        const bx = cx + rx * lx;
        const bz = cz + rz * lx;
        const y0 = on ? ey : ey - 1.6;
        const y1 = on ? ey + 0.95 : ey - 1.6;
        const k = r * 6;
        a[k] = bx; a[k + 1] = y0; a[k + 2] = bz;
        a[k + 3] = bx; a[k + 4] = y1; a[k + 5] = bz;
        uv[r * 4] = s / 4; uv[r * 4 + 1] = 0;
        uv[r * 4 + 2] = s / 4; uv[r * 4 + 3] = 1;
        nn[k] = -sg * rx; nn[k + 1] = 0; nn[k + 2] = -sg * rz;
        nn[k + 3] = -sg * rx; nn[k + 4] = 0; nn[k + 5] = -sg * rz;
      }
    }

    const rg = this.road.geometry;
    rg.attributes.position.needsUpdate = true;
    rg.attributes.uv.needsUpdate = true;
    const tg = this.terrain.geometry;
    tg.attributes.position.needsUpdate = true;
    tg.attributes.color.needsUpdate = true;
    tg.computeVertexNormals();
    for (const m of this.rails) {
      m.geometry.attributes.position.needsUpdate = true;
      m.geometry.attributes.uv.needsUpdate = true;
      m.geometry.attributes.normal.needsUpdate = true;
    }
  }

  dispose() {
    this.road.geometry.dispose();
    this.terrain.geometry.dispose();
    for (const m of this.rails) m.geometry.dispose();
    this.roadTex.dispose();
    this.railTex.dispose();
    this.roadMat.dispose();
    this.terrainMat.dispose();
  }
}

const tmpAt = { x: 0, z: 0, h: 0, e: 0 };

// ---------------------------------------------------------------- 贴图

function makeRoadTexture(theme) {
  const W = 512;
  const Hh = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = Hh;
  const ctx = canvas.getContext('2d');
  const cfg = theme.road;
  const px = (x) => ((x + EDGE) / (EDGE * 2)) * W;
  const pm = Hh / 16; // 每米像素（纵向）

  ctx.fillStyle = cfg.base;
  ctx.fillRect(0, 0, W, Hh);
  // 沥青颗粒
  const rnd = mulberry32(99);
  for (let i = 0; i < 26000; i += 1) {
    const l = rnd();
    ctx.fillStyle = l < 0.5 ? `rgba(0,0,0,${0.05 + rnd() * 0.12})` : `rgba(255,255,255,${0.03 + rnd() * 0.06})`;
    ctx.fillRect(rnd() * W, rnd() * Hh, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  // 补丁 / 裂缝
  for (let i = 0; i < 7; i += 1) {
    ctx.fillStyle = `rgba(0,0,0,${0.06 + rnd() * 0.08})`;
    const w = 20 + rnd() * 70;
    const h = 30 + rnd() * 140;
    ctx.fillRect(px(-7 + rnd() * 14), rnd() * Hh, w, h);
  }
  ctx.strokeStyle = 'rgba(10,10,10,0.35)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 10; i += 1) {
    ctx.beginPath();
    let x = px(-7 + rnd() * 14);
    let y = rnd() * Hh;
    ctx.moveTo(x, y);
    for (let k = 0; k < 6; k += 1) {
      x += (rnd() - 0.5) * 24;
      y += 8 + rnd() * 18;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  // 车辙
  for (const lane of [-6, -2, 2, 6]) {
    for (const o of [-0.7, 0.7]) {
      const grd = ctx.createLinearGradient(px(lane + o - 0.35), 0, px(lane + o + 0.35), 0);
      grd.addColorStop(0, 'rgba(0,0,0,0)');
      grd.addColorStop(0.5, 'rgba(0,0,0,0.13)');
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grd;
      ctx.fillRect(px(lane + o - 0.35), 0, px(0.7) - px(0), Hh);
    }
  }
  // 路缘石：红白相间
  const curbW = px(-ROAD_HW) - px(-EDGE);
  for (let k = 0; k < 8; k += 1) {
    const city = theme.terrain === 'city';
    ctx.fillStyle = city ? (k % 2 ? '#9a9ca2' : '#b4b6bb') : (k % 2 ? '#c8372d' : '#ece8de');
    ctx.fillRect(0, k * 2 * pm, curbW, 2 * pm);
    ctx.fillRect(W - curbW, k * 2 * pm, curbW, 2 * pm);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(curbW - 2, 0, 2, Hh);
  ctx.fillRect(W - curbW, 0, 2, Hh);
  // 边线
  ctx.fillStyle = cfg.line;
  ctx.fillRect(px(-7.75), 0, px(0.16) - px(0), Hh);
  ctx.fillRect(px(7.59), 0, px(0.16) - px(0), Hh);
  // 车道虚线
  for (const lx of [-4, 4]) {
    for (const y0 of [0, 8]) {
      ctx.fillRect(px(lx - 0.07), y0 * pm, px(0.14) - px(0), 3.2 * pm);
    }
  }
  // 中央双黄线
  ctx.fillStyle = cfg.center;
  ctx.fillRect(px(-0.2), 0, px(0.11) - px(0), Hh);
  ctx.fillRect(px(0.09), 0, px(0.11) - px(0), Hh);
  // 标线磨损
  for (let i = 0; i < 3000; i += 1) {
    ctx.fillStyle = `rgba(60,60,60,${rnd() * 0.35})`;
    ctx.fillRect(rnd() * W, rnd() * Hh, 2, 2);
  }
  // 路肩沙土 / 积雪
  if (cfg.edgeDirt) {
    for (const [x0, dir] of [[0, 1], [W, -1]]) {
      const grd = ctx.createLinearGradient(x0, 0, x0 + dir * curbW * 2.4, 0);
      grd.addColorStop(0, cfg.edgeDirt);
      grd.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grd;
      ctx.fillRect(Math.min(x0, x0 + dir * curbW * 2.4), 0, curbW * 2.4, Hh);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

function makeRailTexture() {
  const W = 256;
  const Hh = 64;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = Hh;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, W, Hh);
  // 立柱（每 2 米一根：贴图横向 4 米）
  for (const x of [30, 158]) {
    ctx.fillStyle = '#5d6168';
    ctx.fillRect(x, 0, 14, Hh);
    ctx.fillStyle = '#7b8088';
    ctx.fillRect(x, 0, 5, Hh);
  }
  // W 型波形梁
  const grd = ctx.createLinearGradient(0, 4, 0, 30);
  grd.addColorStop(0, '#dfe3e8');
  grd.addColorStop(0.3, '#9aa1aa');
  grd.addColorStop(0.5, '#e6e9ee');
  grd.addColorStop(0.75, '#8d949d');
  grd.addColorStop(1, '#c9ced5');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 4, W, 26);
  // 反光片
  ctx.fillStyle = '#ffb020';
  ctx.fillRect(34, 12, 6, 8);
  ctx.fillRect(162, 12, 6, 8);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.flipY = true;
  return tex;
}

// 两点间一维插值（供其他模块）
export { lerp };
