import * as THREE from 'three';
import { patch, replaceChunk } from '../gfx/atmosphere.js';
import { TEX } from '../gfx/bake.js';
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
export const D_MAX = 560;
const ROWS = (D_MAX - D_MIN) / SAMPLE + 1;
const S0 = -160; // 数组起点（起跑线后方也要能看到路）

// 路边地形列：距路肩的横向距离
const COLS = [0, 0.8, 1.7, 2.8, 4.2, 6, 8.4, 11.6, 16, 22, 30, 41, 56, 76, 104, 146];
const NC = COLS.length;

// 侧面类型
export const SIDE = { FLAT: 0, DROP: 1, CLIFF: 2, BEACH: 3, WALK: 4 };
export const BARRIER = { NONE: 0, RAIL: 1, WALL: 2 };

const tmpColor = new THREE.Color();
const tmpColor2 = new THREE.Color();
const CACHE = 256; // 行缓存（按行号取模）
// 路面横断面控制点
const RX = [-EDGE, -ROAD_HW - 0.12, -ROAD_HW, -4, 0, 4, ROAD_HW, ROAD_HW + 0.12, EDGE];
const RC = RX.length;
// 波形护栏剖面：[朝路面凸出, 高度]
const RAIL_P = [[0, 0.42], [0.075, 0.47], [0.075, 0.53], [0.0, 0.6], [0.0, 0.64], [0.075, 0.71], [0.075, 0.77], [0, 0.82]];
const RP = RAIL_P.length;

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

  buildMeshes() {
    this.group = new THREE.Group();
    const dyn = (n, k) => new THREE.BufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage);

    // 路面
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', dyn(ROWS * RC, 3));
    rg.setAttribute('normal', dyn(ROWS * RC, 3));
    rg.setAttribute('uv', dyn(ROWS * RC, 2));
    const ri = [];
    for (let r = 0; r < ROWS - 1; r += 1) for (let c = 0; c < RC - 1; c += 1) {
      const a = r * RC + c;
      ri.push(a, a + 1, a + RC, a + 1, a + RC + 1, a + RC);
    }
    rg.setIndex(ri);
    this.roadMat = roadMaterial(this.theme);
    this.road = new THREE.Mesh(rg, this.roadMat);
    this.road.receiveShadow = true;
    this.road.frustumCulled = false;
    this.group.add(this.road);

    // 地形（左右两块）
    const tv = ROWS * NC * 2;
    const tg = new THREE.BufferGeometry();
    tg.setAttribute('position', dyn(tv, 3));
    tg.setAttribute('normal', dyn(tv, 3));
    tg.setAttribute('color', dyn(tv, 3));
    tg.setAttribute('aSplat', dyn(tv, 3));
    tg.setAttribute('uv', dyn(tv, 2));
    const ti = [];
    for (let side = 0; side < 2; side += 1) {
      const off = side * ROWS * NC;
      for (let r = 0; r < ROWS - 1; r += 1) for (let c = 0; c < NC - 1; c += 1) {
        const a = off + r * NC + c;
        if (side === 0) ti.push(a, a + NC, a + 1, a + 1, a + NC, a + NC + 1);
        else ti.push(a, a + 1, a + NC, a + 1, a + NC + 1, a + NC);
      }
    }
    tg.setIndex(ti);
    this.terrainMat = terrainMaterial(this.theme);
    this.terrain = new THREE.Mesh(tg, this.terrainMat);
    this.terrain.receiveShadow = true;
    this.terrain.frustumCulled = false;
    this.group.add(this.terrain);

    // 波形护栏 + 立柱
    this.railMat = new THREE.MeshStandardMaterial({ color: 0xb4bac2, metalness: 0.75, roughness: 0.42, side: THREE.DoubleSide });
    this.rails = [];
    if (this.barL.includes(BARRIER.RAIL) || this.barR.includes(BARRIER.RAIL)) {
      for (let side = 0; side < 2; side += 1) {
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', dyn(ROWS * RP, 3));
        g.setAttribute('normal', dyn(ROWS * RP, 3));
        const idx = [];
        for (let r = 0; r < ROWS - 1; r += 1) for (let c = 0; c < RP - 1; c += 1) {
          const a = r * RP + c;
          idx.push(a, a + 1, a + RP, a + 1, a + RP + 1, a + RP);
        }
        g.setIndex(idx);
        const m = new THREE.Mesh(g, this.railMat);
        m.castShadow = true;
        m.receiveShadow = true;
        m.frustumCulled = false;
        this.rails.push(m);
        this.group.add(m);
      }
      const pg = new THREE.BoxGeometry(0.1, 0.95, 0.14);
      pg.translate(0, 0.35, 0);
      this.posts = new THREE.InstancedMesh(pg, new THREE.MeshStandardMaterial({ color: 0x7e858e, metalness: 0.6, roughness: 0.5 }), ROWS * 2);
      this.posts.castShadow = true;
      this.posts.frustumCulled = false;
      this.group.add(this.posts);
    }

    // 轮胎印
    this.skidN = 420;
    this.skids = [];
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', dyn(this.skidN * 4, 3));
    sg.setAttribute('aA', dyn(this.skidN * 4, 1));
    const si = [];
    for (let i = 0; i < this.skidN; i += 1) si.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    sg.setIndex(si);
    this.skidMesh = new THREE.Mesh(sg, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: THREE.DoubleSide, fog: false,
      vertexShader: 'attribute float aA; varying float vA; void main(){ vA=aA; vec4 p=modelViewMatrix*vec4(position,1.); vA*=smoothstep(150.,60.,-p.z); gl_Position=projectionMatrix*p; }',
      fragmentShader: 'varying float vA; void main(){ gl_FragColor=vec4(.012,.012,.014,vA*.62); }',
    }));
    this.skidMesh.frustumCulled = false;
    this.skidMesh.renderOrder = 1;
    this.group.add(this.skidMesh);

    const g = this.theme.ground;
    this.pal = {
      base: g.base.map((c) => new THREE.Color(c)), rock: new THREE.Color(g.rock), dirt: new THREE.Color(g.dirt), far: new THREE.Color(g.far),
      sand: new THREE.Color(g.sand || g.dirt), snow: new THREE.Color(0xf4f7fa), walk: new THREE.Color(0x6a6c72), grass: new THREE.Color(g.grass || g.base[0]), white: new THREE.Color(1, 1, 1),
    };
    this.rowKey = new Int32Array(CACHE).fill(-1e9);
    this.rowH = new Float32Array(CACHE * NC * 2);
    this.rowN = new Float32Array(CACHE * NC * 2 * 2); // (dh/dl, dh/ds)
    this.rowC = new Float32Array(CACHE * NC * 2 * 3);
    this.rowS = new Float32Array(CACHE * NC * 2 * 3);
  }

  addSkid(s0, x0, s1, x1, a = 1) {
    if (this.skids.length >= this.skidN) this.skids.shift();
    this.skids.push([s0, x0, s1, x1, a]);
  }

  // 计算一行地形（高度 / 坡度 / 颜色 / 混合权重），结果缓存
  buildRow(key) {
    const slot = ((key % CACHE) + CACHE) % CACHE;
    if (this.rowKey[slot] === key) return slot;
    this.rowKey[slot] = key;
    const s = key * SAMPLE;
    const i = clamp(Math.round(this.idxOf(s)), 0, this.n - 1);
    const i2 = Math.min(this.n - 1, i + 1);
    const e = this.E[i];
    const theme = this.theme.terrain;
    const pal = this.pal;
    const seed = this.seed;
    for (let side = 0; side < 2; side += 1) {
      const sg = side ? 1 : -1;
      const type = side ? this.sideR[i] : this.sideL[i];
      const type2 = side ? this.sideR[i2] : this.sideL[i2];
      const o = (slot * 2 + side) * NC;
      for (let c = 0; c < NC; c += 1) this.rowH[o + c] = this.sideHeight(s, COLS[c], sg, e, type);
      for (let c = 0; c < NC; c += 1) {
        const dist = COLS[c];
        const h = this.rowH[o + c];
        const ca = Math.max(0, c - 1);
        const cb = Math.min(NC - 1, c + 1);
        const dl = (this.rowH[o + cb] - this.rowH[o + ca]) / (COLS[cb] - COLS[ca]);
        const ds = c === 0 ? 0 : (this.sideHeight(s + SAMPLE, dist, sg, this.E[i2], type2) - h) / SAMPLE;
        this.rowN[(o + c) * 2] = dl * sg;
        this.rowN[(o + c) * 2 + 1] = ds;
        const steep = Math.hypot(dl, ds * 0.7);
        const nz = noise2(s / 19, dist / 9 + sg * 13, seed);
        const n2 = noise2(s / 61, dist / 17 + sg * 5, seed + 3);
        let rock = smoothstep(0.62, 0.95, steep + nz * 0.12);
        let dirt = Math.max(smoothstep(1.6, 0, dist) * 0.95, smoothstep(0.38, 0.62, n2 + nz * 0.3) * 0.5);
        let ex = 0;
        const f = (n2 * 0.5 + 0.5) * 2.99;
        tmpColor.copy(pal.base[Math.floor(f)]).lerp(pal.base[Math.floor(f) + 1], f % 1);
        if (theme === 'city') {
          rock = 0;
          dirt = 0;
          ex = dist < 9 ? 0 : smoothstep(0.1, 0.4, nz);
          tmpColor.copy(ex > 0.5 ? pal.grass : pal.walk);
        } else if (theme === 'coast') {
          if ((type === SIDE.BEACH || type === SIDE.DROP) && e + h < this.waterLevel + 3) { dirt = 1; ex = smoothstep(1.2, -0.4, e + h - this.waterLevel); }
        } else if (theme === 'mountain') {
          dirt = smoothstep(1.2, 0, dist) * 0.6;
          rock = smoothstep(0.5, 0.95, steep + nz * 0.3);
        } else if (theme === 'dunes') dirt *= 0.6;
        if (c >= NC - 3) tmpColor.lerp(pal.far, (c - (NC - 4)) / 4);
        tmpColor2.copy(tmpColor).multiplyScalar(1 + nz * 0.1);
        const k = (o + c) * 3;
        this.rowC[k] = tmpColor2.r; this.rowC[k + 1] = tmpColor2.g; this.rowC[k + 2] = tmpColor2.b;
        this.rowS[k] = rock; this.rowS[k + 1] = dirt; this.rowS[k + 2] = ex;
      }
    }
    return slot;
  }

  // 用行缓存快速取路边高度（草、道具落地）
  heightFast(s, dist, side) {
    const f = s / SAMPLE;
    const k = Math.floor(f);
    const a = this.buildRow(k);
    const b = this.buildRow(k + 1);
    const t = f - k;
    let c = 0;
    while (c < NC - 2 && COLS[c + 1] < dist) c += 1;
    const u = clamp((dist - COLS[c]) / (COLS[c + 1] - COLS[c]), 0, 1);
    const sd = side > 0 ? 1 : 0;
    const oa = (a * 2 + sd) * NC + c;
    const ob = (b * 2 + sd) * NC + c;
    const H = this.rowH;
    tmpHF.y = (H[oa] * (1 - u) + H[oa + 1] * u) * (1 - t) + (H[ob] * (1 - u) + H[ob + 1] * u) * t;
    tmpHF.steep = Math.abs(this.rowN[oa * 2]);
    tmpHF.rock = this.rowS[oa * 3];
    return tmpHF;
  }

  updateMeshes() {
    const v = this.view;
    const key0 = Math.floor((v.s + D_MIN) / SAMPLE);
    const sWrap = Math.floor(v.s / 512) * 512; // 贴图坐标取模，避免大数精度抖动
    const ra = this.road.geometry.attributes;
    const rp = ra.position.array;
    const rn = ra.normal.array;
    const ru = ra.uv.array;
    const ta = this.terrain.geometry.attributes;
    const tp = ta.position.array;
    const tn = ta.normal.array;
    const tc = ta.color.array;
    const ts = ta.aSplat.array;
    const tu = ta.uv.array;
    const city = this.theme.terrain === 'city';
    let posts = 0;

    for (let r = 0; r < ROWS; r += 1) {
      const key = key0 + r;
      const s = key * SAMPLE;
      const slot = this.buildRow(key);
      const i = clamp(Math.round(this.idxOf(s)), 0, this.n - 1);
      const ey = this.E[i] - v.e;
      const slope = (this.E[Math.min(this.n - 1, i + 1)] - this.E[Math.max(0, i - 1)]) / (SAMPLE * 2);
      const px = this.GX[i] - v.x;
      const pz = this.GZ[i] - v.z;
      const cx = px * v.c + pz * v.sn;
      const cz = -px * v.sn + pz * v.c + PLAYER_Z;
      const rh = this.H[i] - v.h;
      const rx = Math.cos(rh);
      const rz = Math.sin(rh);
      const fx = Math.sin(rh);
      const fz = -Math.cos(rh);
      const uvS = s - sWrap;
      const il = 1 / Math.hypot(1, slope);

      for (let c = 0; c < RC; c += 1) {
        const k = (r * RC + c) * 3;
        const x = RX[c];
        rp[k] = cx + rx * x;
        rp[k + 1] = ey + (city && (c < 2 || c > RC - 3) ? 0.14 : 0);
        rp[k + 2] = cz + rz * x;
        rn[k] = -fx * slope * il; rn[k + 1] = il; rn[k + 2] = -fz * slope * il;
        const q = (r * RC + c) * 2;
        ru[q] = x; ru[q + 1] = uvS;
      }
      for (let side = 0; side < 2; side += 1) {
        const sg = side ? 1 : -1;
        const off = (side * ROWS + r) * NC;
        const o = (slot * 2 + side) * NC;
        for (let c = 0; c < NC; c += 1) {
          const lx = sg * (EDGE + COLS[c]);
          const k = (off + c) * 3;
          const m = (o + c) * 3;
          tp[k] = cx + rx * lx;
          tp[k + 1] = ey + this.rowH[o + c] + (city && c === 0 ? 0.14 : 0);
          tp[k + 2] = cz + rz * lx;
          const a = this.rowN[(o + c) * 2];
          const b = slope + this.rowN[(o + c) * 2 + 1];
          const nx = -rx * a - fx * b;
          const nz = -rz * a - fz * b;
          const l = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
          tn[k] = nx * l; tn[k + 1] = l; tn[k + 2] = nz * l;
          tc[k] = this.rowC[m]; tc[k + 1] = this.rowC[m + 1]; tc[k + 2] = this.rowC[m + 2];
          ts[k] = this.rowS[m]; ts[k + 1] = this.rowS[m + 1]; ts[k + 2] = this.rowS[m + 2];
          tu[(off + c) * 2] = lx; tu[(off + c) * 2 + 1] = uvS;
        }
      }
      for (let side = 0; side < this.rails.length; side += 1) {
        const sg = side ? 1 : -1;
        const on = (side ? this.barR[i] : this.barL[i]) === BARRIER.RAIL;
        const a = this.rails[side].geometry.attributes.position.array;
        const n = this.rails[side].geometry.attributes.normal.array;
        for (let c = 0; c < RP; c += 1) {
          const lx = sg * (RAIL_X - RAIL_P[c][0]);
          const k = (r * RP + c) * 3;
          a[k] = cx + rx * lx; a[k + 1] = ey + (on ? RAIL_P[c][1] : -1.4); a[k + 2] = cz + rz * lx;
          const c0 = RAIL_P[Math.max(0, c - 1)];
          const c1 = RAIL_P[Math.min(RP - 1, c + 1)];
          const hy = c1[1] - c0[1];
          const hx = c1[0] - c0[0];
          const q = 1 / Math.hypot(hy, hx);
          n[k] = -sg * rx * hy * q; n[k + 1] = -hx * q; n[k + 2] = -sg * rz * hy * q;
        }
        if (on) {
          tmpM.makeRotationY(-rh);
          tmpM.setPosition(cx + rx * sg * (RAIL_X + 0.09), ey, cz + rz * sg * (RAIL_X + 0.09));
          this.posts.setMatrixAt(posts, tmpM);
          posts += 1;
        }
      }
    }
    for (const m of [this.road, this.terrain, ...this.rails]) for (const at of Object.values(m.geometry.attributes)) at.needsUpdate = true;
    if (this.posts) {
      this.posts.count = posts;
      this.posts.instanceMatrix.needsUpdate = true;
    }
    this.updateSkids();
  }

  updateSkids() {
    const at = this.skidMesh.geometry.attributes;
    const p = at.position.array;
    const a = at.aA.array;
    while (this.skids.length && this.skids[0][0] < this.view.s - 40) this.skids.shift();
    const n = this.skids.length;
    this.skidMesh.visible = n > 0;
    if (!n) return;
    for (let i = 0; i < n; i += 1) {
      const [s0, x0, s1, x1, al] = this.skids[i];
      for (let e = 0; e < 2; e += 1) {
        const s = e ? s1 : s0;
        const x = e ? x1 : x0;
        for (let w = 0; w < 2; w += 1) {
          this.project(s, x + (w ? 0.075 : -0.075), tmpV, 0.012);
          const k = (i * 4 + e * 2 + w) * 3;
          p[k] = tmpV.x; p[k + 1] = tmpV.y; p[k + 2] = tmpV.z;
          a[i * 4 + e * 2 + w] = al;
        }
      }
    }
    this.skidMesh.geometry.setDrawRange(0, n * 6);
    at.position.needsUpdate = true;
    at.aA.needsUpdate = true;
  }

  dispose() {
    this.group.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
    });
  }
}

const tmpAt = { x: 0, z: 0, h: 0, e: 0 };
const tmpHF = { y: 0, steep: 0, rock: 0 };
const tmpM = new THREE.Matrix4();
const tmpV = new THREE.Vector3();

// ---------------------------------------------------------------- 材质

// 平面反射（雨夜湿路面）由 gfx/reflection.js 写入
export const REFL = { tRefl: { value: null }, uReflOn: { value: 0 }, uReflM: { value: new THREE.Matrix4() } };

function roadMaterial(theme) {
  const cfg = theme.road;
  const mat = new THREE.MeshStandardMaterial({ color: cfg.base, roughness: 0.9, metalness: 0 });
  return patch(mat, `road-${theme.terrain === 'city' ? 1 : 0}`, (sh) => {
    Object.assign(sh.uniforms, REFL, {
      tA: { value: TEX.get('asphalt') }, tN: { value: TEX.noise() }, tG: { value: TEX.get(theme.ground.dirtTex || 'dirt') }, uLine: { value: new THREE.Color(cfg.line) }, uMid: { value: new THREE.Color(cfg.center) },
      uDrift: { value: new THREE.Color(cfg.drift || theme.ground.dirt) }, uDriftK: { value: cfg.driftK ?? 0.25 }, uSh: { value: new THREE.Color(theme.ground.dirt) },
    });
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec2 vR; varying vec4 vRf; uniform mat4 uReflM; void main() { vR=uv; vRf=uReflM*vec4(position.x,0.,position.z,1.);');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec2 vR; uniform sampler2D tA,tN,tG,tRefl; uniform vec3 uLine,uMid,uDrift,uSh; uniform float uDriftK,uWet,uTime,uReflOn; varying vec4 vRf;
      float band(float d,float w){ float a=fwidth(d)*.75+.004; return smoothstep(w+a,w-a,abs(d)); }
      float hh(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      vec2 rnm; float rRough; float rPud;
      void main() {`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', `
      float x=vR.x, s=vR.y, ax=abs(x);
      vec4 A=texture2D(tA,vR*.5), B=texture2D(tA,vR.yx*.0625+.31);
      float big=texture2D(tN,vR*vec2(.03125,.0078125)).r, md=texture2D(tN,vR*.125).r;
      vec3 c=diffuseColor.rgb*(.5+.95*A.b)*(.72+.42*big)*(.86+.3*B.b);
      rnm=(A.xy-.5)*.42+(B.xy-.5)*.2; rRough=.86+.1*A.a;
      float tr=0.; tr+=smoothstep(.5,.05,abs(abs(ax-2.)-.78)); tr+=smoothstep(.5,.05,abs(abs(ax-6.)-.78)); tr*=.6+.6*big;
      c*=1.-.2*tr; rRough-=.12*tr; rnm*=1.-.35*tr;
      // 机油带
      c*=1.-.22*(smoothstep(.55,.0,abs(ax-2.))+smoothstep(.55,.0,abs(ax-6.)))*md;
      // 修补块与沥青缝
      vec2 pc=vec2(floor((x+8.)/4.),floor(s/16.)); float ph=hh(pc+3.7); vec2 pf=vec2(fract((x+8.)/4.)*4.,fract(s/16.)*16.);
      if(ph>.86&&ax<7.4){ vec2 q0=vec2(.5+ph*.6,1.+ph*3.), q1=vec2(3.6-ph*.7,9.+4.*fract(ph*71.)); vec2 dd=min(pf-q0,q1-pf); float e=min(dd.x,dd.y); float in1=smoothstep(-.02,.02,e); c=mix(c,c*.62+.004,in1); rRough-=.06*in1; c*=1.-.6*smoothstep(.07,.02,abs(e)); }
      float ck=texture2D(tN,vR*.0625+B.xy*.02).g; float crk=smoothstep(.018,.0,abs(ck-.62))*smoothstep(.45,.6,big)*smoothstep(.35,.1,fwidth(s)*2.); c*=1.-.65*crk;
      c*=1.-.75*band(fract(s/64.)*64.-32.,.035)*step(ax,8.);
      // 标线
      float wear=smoothstep(.22,.5,A.b*.55+md*.62); float ln=0.;
      ln=max(ln,band(ax-7.55,.075)); ln=max(ln,band(ax-4.,.065)*step(fract(s/8.),.42));
      float mid=band(ax-.15,.06); 
      ${theme.terrain === 'city' ? 'float zb=step(fract(s/256.)*256.,4.2)*step(.0,s)*step(fract((x+8.)/1.15),.52)*step(ax,7.3); ln=max(ln,zb);' : ''}
      vec3 paintC=uLine*(.72+.35*A.b); c=mix(c,paintC,ln*wear*.93); c=mix(c,uMid*(.72+.35*A.b),mid*wear*.95); rRough=mix(rRough,.62,max(ln,mid)*wear); rnm*=1.-.5*max(ln,mid)*wear;
      ${theme.terrain === 'city' ? `
      if(ax>8.02){ float j=fract(s/2.); vec3 con=vec3(.46,.46,.47)*(.6+.75*B.b)*(1.-.5*smoothstep(.03,.0,abs(j-.5))); c=con; rRough=.8; if(ax<8.14) c*=.75; }` : `
      // 碎石路肩
      vec4 G=texture2D(tG,vR*.25); float edge=smoothstep(7.95,8.75,ax+(md-.5)*1.1+(G.b-.5)*.8);
      c=mix(c,uSh*(.45+1.1*G.b),edge); rnm=mix(rnm,(G.xy-.5)*1.8,edge); rRough=mix(rRough,.96,edge);`}
      // 吹到路上的沙/雪
      float dr=texture2D(tN,vR*vec2(.0625,.0156)+.4).r*.7+md*.4; float dk=smoothstep(1.02-uDriftK*.75,1.25-uDriftK*.6,dr+smoothstep(5.,9.,ax)*.55-tr*.28);
      c=mix(c,uDrift*(.75+.35*A.b),dk*.9); rRough=mix(rRough,.95,dk); rnm=mix(rnm,(B.xy-.5)*.8,dk*.8);
      // 湿滑积水
      rPud=0.;
      if(uWet>0.){ float pd=texture2D(tN,vR*vec2(.0469,.0234)+.15).r*.75+texture2D(tN,vR*.1875).r*.25; rPud=smoothstep(.5,.6,pd+tr*.05)*uWet*step(ax,8.05); 
        c*=mix(1.,.5,uWet); rRough=mix(mix(rRough,.34,uWet),.03,rPud); rnm*=mix(1.-.35*uWet,.04,rPud);
        vec2 g=vR*2.2; vec2 gi=floor(g); vec2 gf=fract(g)-.5; float rt=fract(uTime*1.4+hh(gi)*7.); vec2 of=(vec2(hh(gi+9.1),hh(gi+4.7))-.5)*.5; vec2 q=gf-of; float ql=length(q); float rg=sin((ql-rt*.42)*42.)*smoothstep(.09,.0,abs(ql-rt*.42))*(1.-rt); rnm+=q/max(ql,.01)*rg*.35*uWet*smoothstep(40.,8.,length(vViewPosition)); }
      diffuseColor.rgb=c;`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'roughnessmap_fragment', 'float roughnessFactor=clamp(rRough,.03,1.);');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'normal_fragment_maps', `
normal=bump(normal,-vViewPosition,vR,rnm*smoothstep(140.,12.,length(vViewPosition)));`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'opaque_fragment', `
      if(uReflOn>.5){ vec2 su=vRf.xy/max(vRf.w,.01); float fr=.05+.95*pow(1.-clamp(dot(normalize(vViewPosition),normal),0.,1.),4.); vec2 ds=rnm*vec2(.05,.16)*(1.-.7*rPud);
        vec3 rc=texture2D(tRefl,su+ds).rgb; if(rPud<.98){ rc=rc*.4; for(int i=1;i<=4;i++){ float o=float(i)*.014; rc+=(texture2D(tRefl,su+ds+vec2(0.,o)).rgb+texture2D(tRefl,su+ds-vec2(0.,o)).rgb)*.075; } }
        outgoingLight+=min(rc,vec3(3.2))*mix(.30,.95,rPud)*clamp(fr*1.7,.06,1.)*step(ax,8.05)*uWet; }
      #include <opaque_fragment>`);
  });
}

function terrainMaterial(theme) {
  const g = theme.ground;
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, side: THREE.DoubleSide });
  const ex = { city: 1, coast: 2, mountain: 3 }[theme.terrain] || 0;
  return patch(mat, `terrain-${ex}`, (sh) => {
    Object.assign(sh.uniforms, { tB: { value: TEX.get(g.tex) }, tK: { value: TEX.get('rock') }, tD: { value: TEX.get(g.dirtTex || 'dirt') }, tN: { value: TEX.noise() }, uRock: { value: new THREE.Color(g.rock) }, uDirt: { value: new THREE.Color(g.sand || g.dirt) } });
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute vec3 aSplat; varying vec3 vSp; varying vec3 vT; void main() { vSp=aSplat; vT=vec3(uv,position.y);');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `varying vec3 vSp; varying vec3 vT; uniform sampler2D tB,tK,tD,tN; uniform vec3 uRock,uDirt; uniform float uWet; vec2 tnm; float tRo;
      void main() {`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'color_fragment', `
      float dcam=length(vViewPosition);
      vec4 b1=texture2D(tB,vT.xy*.25), b2=texture2D(tB,vT.yx*.0625+.37); float mac=texture2D(tN,vT.xy*.0078125).r, mac2=texture2D(tN,vT.yx*.03125+.6).r;
      vec4 bb=mix(b1,b2,.35+.4*smoothstep(15.,70.,dcam));
      vec4 k1=texture2D(tK,vec2(vT.y*.09375,vT.z*.1+vT.x*.03)), k2=texture2D(tK,vec2(vT.y*.03125,vT.z*.035+vT.x*.01)); vec4 kk=mix(k1,k2,.45);
      vec4 dd=mix(texture2D(tD,vT.xy*.25),texture2D(tD,vT.yx*.0625),.35);
      vec3 cb=vColor*(.42+1.25*bb.b)*(.74+.52*mac)*(.85+.3*mac2);
      float wr=smoothstep(.35,.65,vSp.x+(kk.b-.4)*.5), wd=smoothstep(.3,.7,vSp.y+(dd.b-.4)*.7+(mac2-.5)*.5);
      vec3 cd=uDirt*(.4+1.25*dd.b)*(.8+.4*mac), ck=uRock*(.25+1.7*kk.b)*(.75+.5*mac2);
      ${ex === 1 ? 'vec2 tl=abs(fract(vT.xy*.5)-.5); cb*=mix(1.,.72,smoothstep(.485,.497,max(tl.x,tl.y)))*step(vSp.z,.5)+step(.5,vSp.z);' : ''}
      ${ex === 2 ? 'cd*=mix(1.,.55,vSp.z);' : ''}
      ${ex === 3 ? 'float snw=smoothstep(.4,.62,k1.b+k1.y*.35); ck=mix(ck,vec3(.9,.94,1.),snw*.42); cb+=pow(texture2D(tN,vT.xy*2.).a,60.)*.6*smoothstep(25.,4.,dcam);' : ''}
      vec3 tc=mix(cb,cd,wd); tc=mix(tc,ck,wr); diffuseColor.rgb=tc;
      tnm=mix(mix((bb.xy-.5)*1.3,(dd.xy-.5)*1.7,wd),(kk.xy-.5)*3.2,wr); tRo=mix(bb.a,.86,wr);
      ${ex === 2 ? 'tRo=mix(tRo,.28,vSp.z*wd);' : ''} tRo=mix(tRo,tRo*.6,uWet);`);
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'roughnessmap_fragment', 'float roughnessFactor=clamp(tRo,.05,1.);');
    sh.fragmentShader = replaceChunk(sh.fragmentShader, 'normal_fragment_maps', `
normal=bump(normal,-vViewPosition,vT.xy,tnm*smoothstep(220.,20.,dcam));`);
  });
}

// 两点间一维插值（供其他模块）
export { lerp };
