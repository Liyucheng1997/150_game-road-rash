import * as THREE from 'three';
import { REFL } from '../world/track.js';

// 湿滑路面的平面反射：以车轮下的水平面为镜面，把整条街倒着再画一遍（半分辨率、不重绘阴影）。

const plane = new THREE.Plane();
const n = new THREE.Vector3(0, 1, 0);
const v = new THREE.Vector3();
const look = new THREE.Vector3();
const q = new THREE.Vector4();
const cp = new THREE.Vector4();

export class WetReflection {
  constructor(renderer) {
    this.r = renderer;
    this.cam = new THREE.PerspectiveCamera();
    this.rt = null;
    this.on = false;
  }

  setSize(w, h) {
    if (this.rt && this.rt.width === w && this.rt.height === h) return;
    if (this.rt) this.rt.dispose();
    this.rt = new THREE.WebGLRenderTarget(Math.max(2, w), Math.max(2, h), { type: THREE.HalfFloatType });
    REFL.tRefl.value = this.rt.texture;
  }

  render(scene, camera, hide, planeY = 0) {
    const c = this.cam;
    c.fov = camera.fov;
    c.aspect = camera.aspect;
    c.near = camera.near;
    c.far = camera.far;
    c.position.copy(camera.position);
    c.position.y = 2 * planeY - camera.position.y;
    camera.getWorldDirection(look);
    look.y = -look.y;
    v.set(0, 1, 0).transformDirection(camera.matrixWorld);
    v.y = -v.y;
    c.up.copy(v).negate();
    c.lookAt(look.add(c.position));
    c.updateMatrixWorld();
    c.projectionMatrix.copy(camera.projectionMatrix);
    // 投影贴图矩阵
    REFL.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    // 斜近裁剪面，去掉水面以下的东西
    plane.setFromNormalAndCoplanarPoint(n, v.set(0, planeY + 0.02, 0)).applyMatrix4(c.matrixWorldInverse);
    cp.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = c.projectionMatrix;
    const e = p.elements;
    q.set((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    cp.multiplyScalar(2 / cp.dot(q));
    e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w;
    c.projectionMatrixInverse.copy(p).invert();

    const vis = hide.map((o) => o.visible);
    for (const o of hide) o.visible = false;
    const auto = this.r.shadowMap.autoUpdate;
    this.r.shadowMap.autoUpdate = false;
    REFL.uReflOn.value = 0;
    this.r.setRenderTarget(this.rt);
    this.r.clear();
    this.r.render(scene, c);
    this.r.shadowMap.autoUpdate = auto;
    hide.forEach((o, i) => { o.visible = vis[i]; });
    REFL.uReflOn.value = 1;
  }

  off() {
    REFL.uReflOn.value = 0;
  }
}
