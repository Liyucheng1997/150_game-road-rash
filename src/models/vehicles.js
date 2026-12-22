import * as THREE from 'three';
import { MAT, paint, cylBetween, mesh } from './materials.js';
import { canvasTexture } from './parts.js';

// 交通车辆、动物、道具与起终点拱门。车辆原点在地面中心，-z 为车头。

export { createVehicle, setCarNight } from './cars.js';

export function disposeVehicle(g) {
  g.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
  if (g.userData.tail) g.userData.tail.dispose();
  if (g.userData.paint) g.userData.paint.dispose();
}

// ---------------------------------------------------------------- 动物

export function createAnimal(kind) {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  const legs = [];
  if (kind === 'cow') {
    const white = new THREE.MeshStandardMaterial({ color: 0xf2efe8, roughness: 0.8 });
    const black = new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.8 });
    const pink = new THREE.MeshStandardMaterial({ color: 0xe8a0a0, roughness: 0.7 });
    g.add(mesh(new THREE.BoxGeometry(0.85, 0.8, 1.7), white, 0, 1.15, 0));
    g.add(mesh(new THREE.BoxGeometry(0.02, 0.45, 0.6), black, 0.43, 1.2, 0.2));
    g.add(mesh(new THREE.BoxGeometry(0.02, 0.4, 0.5), black, -0.43, 1.1, -0.35));
    g.add(mesh(new THREE.BoxGeometry(0.5, 0.02, 0.4), black, 0.1, 1.56, -0.2));
    g.add(mesh(new THREE.BoxGeometry(0.46, 0.46, 0.6), black, 0, 1.45, -1.05));
    g.add(mesh(new THREE.BoxGeometry(0.36, 0.22, 0.2), pink, 0, 1.3, -1.38));
    for (const s of [-1, 1]) g.add(mesh(new THREE.BoxGeometry(0.06, 0.2, 0.06), white, s * 0.2, 1.75, -1.0));
    for (const [x, z] of [[-0.3, -0.6], [0.3, -0.6], [-0.3, 0.6], [0.3, 0.6]]) {
      const leg = new THREE.Group();
      leg.position.set(x, 0.8, z);
      leg.add(mesh(new THREE.BoxGeometry(0.16, 0.8, 0.16), white, 0, -0.4, 0));
      leg.add(mesh(new THREE.BoxGeometry(0.17, 0.12, 0.17), black, 0, -0.76, 0));
      g.add(leg);
      legs.push(leg);
    }
    g.userData = { hw: 0.9, hl: 1.1, legs, label: '奶牛' };
  } else if (kind === 'deer') {
    const brown = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.8 });
    const light = new THREE.MeshStandardMaterial({ color: 0xd8c0a0, roughness: 0.8 });
    const horn = new THREE.MeshStandardMaterial({ color: 0x6a5a48, roughness: 0.7 });
    g.add(mesh(new THREE.BoxGeometry(0.5, 0.55, 1.3), brown, 0, 1.25, 0));
    const neck = mesh(new THREE.BoxGeometry(0.22, 0.6, 0.24), brown, 0, 1.6, -0.62);
    neck.rotation.x = 0.4;
    g.add(neck);
    g.add(mesh(new THREE.BoxGeometry(0.26, 0.26, 0.42), brown, 0, 1.9, -0.8));
    g.add(mesh(new THREE.BoxGeometry(0.2, 0.2, 0.1), light, 0, 1.2, 0.66));
    for (const s of [-1, 1]) {
      g.add(cylBetween([s * 0.08, 2.0, -0.78], [s * 0.3, 2.45, -0.7], 0.02, 0.02, 4, horn));
      g.add(cylBetween([s * 0.22, 2.3, -0.72], [s * 0.36, 2.35, -0.95], 0.015, 0.015, 4, horn));
    }
    for (const [x, z] of [[-0.18, -0.5], [0.18, -0.5], [-0.18, 0.5], [0.18, 0.5]]) {
      const leg = new THREE.Group();
      leg.position.set(x, 1.0, z);
      leg.add(mesh(new THREE.BoxGeometry(0.09, 1.0, 0.09), brown, 0, -0.5, 0));
      g.add(leg);
      legs.push(leg);
    }
    g.userData = { hw: 0.6, hl: 0.9, legs, label: '野鹿' };
  } else {
    // 风滚草：线框感的枯草球
    const mat = new THREE.MeshStandardMaterial({ color: 0x9a7a4a, roughness: 1, wireframe: true });
    const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7, 1), mat);
    const ball2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 1), mat);
    ball2.rotation.set(0.5, 0.7, 0.2);
    const roll = new THREE.Group();
    roll.position.y = 0.7;
    roll.add(ball, ball2);
    g.add(roll);
    g.userData = { hw: 0.6, hl: 0.6, legs, roll, label: '风滚草', harmless: true };
  }
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// ---------------------------------------------------------------- 道具

export const PICKUPS = {
  nitro: { label: '氮气罐', color: 0x2fb6ff },
  repair: { label: '维修扳手', color: 0x3fdc6a },
  cash: { label: '现金', color: 0xffd23d },
  arms: { label: '武器箱', color: 0xff5a30 },
};

let cashMat = null;

export function createPickup(type) {
  const g = new THREE.Group();
  const inner = new THREE.Group();
  g.add(inner);
  const glowCol = new THREE.Color(PICKUPS[type].color).multiplyScalar(2.2);
  const glow = new THREE.MeshBasicMaterial({ color: glowCol, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false });
  if (type === 'arms') {
    inner.add(mesh(new THREE.BoxGeometry(0.72, 0.42, 0.46), MAT.wood, 0, 0, 0));
    for (const x of [-0.3, 0.3]) inner.add(mesh(new THREE.BoxGeometry(0.07, 0.45, 0.49), MAT.darkMetal, x, 0, 0));
    const bt = mesh(new THREE.CylinderGeometry(0.045, 0.028, 0.95, 12), MAT.wood, 0.02, 0.3, 0);
    bt.rotation.z = 0.9;
    const pp = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.95, 10), MAT.steel, -0.02, 0.3, 0.04);
    pp.rotation.z = -0.9;
    inner.add(bt, pp);
  } else if (type === 'nitro') {
    const body = paint(0x1e8ee0);
    inner.add(mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.8, 16), body, 0, 0, 0));
    inner.add(mesh(new THREE.SphereGeometry(0.22, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), body, 0, 0.4, 0));
    inner.add(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 10), MAT.chrome, 0, 0.66, 0));
    inner.add(mesh(new THREE.CylinderGeometry(0.225, 0.225, 0.12, 16), MAT.white, 0, 0.05, 0));
  } else if (type === 'repair') {
    const m = MAT.steel;
    inner.add(mesh(new THREE.BoxGeometry(0.14, 0.8, 0.06), m, 0, 0, 0));
    const head = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.06, 6, 12, Math.PI * 1.5), m);
    head.position.y = 0.48;
    head.rotation.z = Math.PI * 0.75;
    inner.add(head);
    inner.add(mesh(new THREE.BoxGeometry(0.3, 0.3, 0.04), paint(0x2fbf5a), 0, -0.2, 0.06));
  } else {
    const bag = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10), new THREE.MeshStandardMaterial({ color: 0x6a8a3a, roughness: 0.8 }));
    bag.scale.y = 1.1;
    inner.add(bag);
    inner.add(mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.18, 10), new THREE.MeshStandardMaterial({ color: 0x5a7a30 }), 0, 0.38, 0));
    if (!cashMat) {
      const tex = canvasTexture(64, 64, (ctx) => {
        ctx.fillStyle = '#ffd23d';
        ctx.font = 'bold 56px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('$', 32, 34);
      });
      cashMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true });
    }
    const label = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), cashMat);
    label.position.set(0, 0, 0.345);
    inner.add(label);
  }
  inner.position.y = 1.1;
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.75, 16, 10), glow);
  halo.position.y = 1.1;
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.03, 6, 32), new THREE.MeshBasicMaterial({ color: glowCol }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.08;
  g.add(halo, ring);
  g.userData = { inner, halo, ring, type };
  g.traverse((o) => { if (o.isMesh && !o.material.isMeshBasicMaterial) o.castShadow = true; });
  return g;
}

// ---------------------------------------------------------------- 起终点拱门

export function createGate(text, night) {
  const g = new THREE.Group();
  const truss = MAT.steel;
  for (const x of [-10.2, 10.2]) {
    for (const [dx, dz] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) g.add(mesh(new THREE.BoxGeometry(0.08, 7, 0.08), truss, x + dx, 3.5, dz));
    for (let y = 0.5; y < 7; y += 0.9) {
      g.add(mesh(new THREE.BoxGeometry(0.6, 0.05, 0.05), truss, x, y, -0.3));
      g.add(mesh(new THREE.BoxGeometry(0.6, 0.05, 0.05), truss, x, y, 0.3));
    }
  }
  const tex = canvasTexture(1024, 160, (ctx, w, h) => {
    ctx.fillStyle = '#16181c';
    ctx.fillRect(0, 0, w, h);
    const cell = 20;
    for (let y = 0; y < h; y += cell) for (let x = 0; x < w; x += cell) {
      if ((x / cell + y / cell) % 2 === 0) { ctx.fillStyle = '#f2efe6'; ctx.fillRect(x, y, cell, cell); }
    }
    ctx.fillStyle = 'rgba(12,14,18,0.82)';
    ctx.fillRect(w * 0.2, 14, w * 0.6, h - 28);
    ctx.fillStyle = '#ffd23d';
    ctx.font = 'italic 900 100px Impact, "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, h / 2 + 4);
  });
  const mat = night ? new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, color: new THREE.Color(1.4, 1.4, 1.4) }) : new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.6 });
  const banner = mesh(new THREE.PlaneGeometry(20.8, 3.2), mat, 0, 6.6, 0);
  g.add(banner);
  g.add(mesh(new THREE.BoxGeometry(21, 0.2, 0.7), truss, 0, 8.3, 0));
  g.add(mesh(new THREE.BoxGeometry(21, 0.2, 0.7), truss, 0, 4.9, 0));
  // 起终点线（地面棋盘格）
  const lineTex = canvasTexture(512, 32, (ctx, w, h) => {
    const c = 16;
    for (let y = 0; y < h; y += c) for (let x = 0; x < w; x += c) {
      ctx.fillStyle = (x / c + y / c) % 2 === 0 ? '#f2efe6' : '#16181c';
      ctx.fillRect(x, y, c, c);
    }
  });
  const line = mesh(new THREE.PlaneGeometry(16, 1.0), new THREE.MeshStandardMaterial({ map: lineTex, roughness: 0.8 }), 0, 0.03, 0);
  line.rotation.x = -Math.PI / 2;
  line.receiveShadow = true;
  g.add(line);
  g.traverse((o) => { if (o.isMesh && o !== line) o.castShadow = true; });
  return g;
}
