import * as THREE from 'three';

// 有向距离场建模：用平滑并集"捏"出有机形体，再用 Surface Nets 提取光滑网格。
// 顶点会沿梯度投影回真实表面，法线直接取梯度，因此低网格密度也很圆润。

export const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);
export const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
export const smax = (a, b, k) => -smin(-a, -b, k);

export function ell(x, y, z, cx, cy, cz, rx, ry, rz) {
  x -= cx; y -= cy; z -= cz;
  const k0 = len3(x / rx, y / ry, z / rz);
  const k1 = len3(x / (rx * rx), y / (ry * ry), z / (rz * rz));
  return k1 < 1e-9 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}
export const sph = (x, y, z, cx, cy, cz, r) => len3(x - cx, y - cy, z - cz) - r;

// 两端半径不同的胶囊
export function cone(x, y, z, a, b, r0, r1) {
  const bx = b[0] - a[0]; const by = b[1] - a[1]; const bz = b[2] - a[2];
  const px = x - a[0]; const py = y - a[1]; const pz = z - a[2];
  let t = (px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz);
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return len3(px - bx * t, py - by * t, pz - bz * t) - (r0 + (r1 - r0) * t);
}
export function box(x, y, z, cx, cy, cz, hx, hy, hz, r) {
  const qx = Math.abs(x - cx) - hx + r; const qy = Math.abs(y - cy) - hy + r; const qz = Math.abs(z - cz) - hz + r;
  return len3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
}

// f(x,y,z) → 距离；bounds [x0,y0,z0,x1,y1,z1]；h 网格步长
export function meshSDF(f, bounds, h, { project = 2 } = {}) {
  const [x0, y0, z0, x1, y1, z1] = bounds;
  const nx = Math.ceil((x1 - x0) / h) + 1;
  const ny = Math.ceil((y1 - y0) / h) + 1;
  const nz = Math.ceil((z1 - z0) / h) + 1;
  const V = new Float32Array(nx * ny * nz).fill(1);
  const at = (i, j, k) => i + nx * (j + ny * k);
  // 先粗采样，远离表面的块整体跳过
  const B = 5;
  const diag = B * h * 0.5 * 1.7321 * 1.25;
  for (let kb = 0; kb < nz; kb += B) for (let jb = 0; jb < ny; jb += B) for (let ib = 0; ib < nx; ib += B) {
    const c = (B - 1) / 2;
    const d = f(x0 + (ib + c) * h, y0 + (jb + c) * h, z0 + (kb + c) * h);
    const skip = Math.abs(d) > diag;
    for (let k = kb; k < Math.min(nz, kb + B); k += 1) for (let j = jb; j < Math.min(ny, jb + B); j += 1) for (let i = ib; i < Math.min(nx, ib + B); i += 1) {
      V[at(i, j, k)] = skip ? d : f(x0 + i * h, y0 + j * h, z0 + k * h);
    }
  }
  const id = new Int32Array(nx * ny * nz).fill(-1);
  const pos = [];
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  const v = new Float32Array(8);
  for (let k = 0; k < nz - 1; k += 1) for (let j = 0; j < ny - 1; j += 1) for (let i = 0; i < nx - 1; i += 1) {
    let mask = 0;
    for (let c = 0; c < 8; c += 1) {
      v[c] = V[at(i + (c & 1), j + ((c >> 1) & 1), k + (c >> 2))];
      if (v[c] < 0) mask |= 1 << c;
    }
    if (mask === 0 || mask === 255) continue;
    let sx = 0; let sy = 0; let sz = 0; let n = 0;
    for (const [a, b] of E) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      sx += (a & 1) + ((b & 1) - (a & 1)) * t;
      sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t;
      sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t;
      n += 1;
    }
    id[at(i, j, k)] = pos.length / 3;
    pos.push(x0 + (i + sx / n) * h, y0 + (j + sy / n) * h, z0 + (k + sz / n) * h);
  }
  const idx = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c); else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k += 1) for (let j = 1; j < ny - 1; j += 1) for (let i = 1; i < nx - 1; i += 1) {
    const s = V[at(i, j, k)] < 0;
    if (s !== V[at(i + 1, j, k)] < 0) quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s);
    if (s !== V[at(i, j + 1, k)] < 0) quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s);
    if (s !== V[at(i, j, k + 1)] < 0) quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s);
  }
  const N = pos.length / 3;
  const nor = new Float32Array(N * 3);
  const e = h * 0.35;
  for (let i = 0; i < N; i += 1) {
    let x = pos[i * 3]; let y = pos[i * 3 + 1]; let z = pos[i * 3 + 2];
    let gx = 0; let gy = 0; let gz = 0;
    for (let it = 0; it <= project; it += 1) {
      gx = f(x + e, y, z) - f(x - e, y, z); gy = f(x, y + e, z) - f(x, y - e, z); gz = f(x, y, z + e) - f(x, y, z - e);
      const l = 1 / Math.max(1e-9, len3(gx, gy, gz));
      gx *= l; gy *= l; gz *= l;
      if (it < project) {
        const d = Math.max(-h * 0.6, Math.min(h * 0.6, f(x, y, z)));
        x -= gx * d; y -= gy * d; z -= gz * d;
      }
    }
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    nor[i * 3] = gx; nor[i * 3 + 1] = gy; nor[i * 3 + 2] = gz;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

// 合并带同名属性的索引几何
export function mergeIndexed(list) {
  const names = Object.keys(list[0].attributes);
  let nv = 0;
  for (const g of list) nv += g.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const n of names) {
    const k = list[0].attributes[n].itemSize;
    const A = new Float32Array(nv * k);
    let o = 0;
    for (const g of list) { A.set(g.attributes[n].array, o); o += g.attributes[n].array.length; }
    out.setAttribute(n, new THREE.BufferAttribute(A, k));
  }
  const idx = [];
  let base = 0;
  for (const g of list) {
    const a = g.index.array;
    for (let i = 0; i < a.length; i += 1) idx.push(a[i] + base);
    base += g.attributes.position.count;
    g.dispose();
  }
  out.setIndex(idx);
  return out;
}
