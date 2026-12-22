import * as THREE from 'three';
import { MAT } from './materials.js';
import { metal } from './paint.js';

// 摩托机械件共用材质
export const M = {
  black: metal(0x1a1b1e, 0.52, 0.35), cast: metal(0x33363b, 0.5, 0.75), alu: metal(0xa9aeb6, 0.34, 1), steel: metal(0x8c9199, 0.3, 1), chrome: metal(0xe8ebf0, 0.09, 1),
  gold: metal(0xd99b2c, 0.26, 1), ti: metal(0x8b7f8c, 0.3, 1), bronze: metal(0x8a6236, 0.38, 0.9), chainM: metal(0x5a5040, 0.45, 0.9), red: metal(0xb01813, 0.36, 0.6), redTube: metal(0x8f1512, 0.35, 0.55),
  hose: new THREE.MeshStandardMaterial({ color: 0x0d0d0f, roughness: 0.7 }), seat: MAT.seat,
  lens: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.22, clearcoat: 1 }),
  amber: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.85, 0.08) }),
  glass: new THREE.MeshPhysicalMaterial({ color: 0x11161c, roughness: 0.03, metalness: 0.2, transparent: true, opacity: 0.42, side: THREE.DoubleSide, clearcoat: 1 }),
  mirror: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.02, metalness: 1 }),
};

export const FLAME = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
  uniforms: { uT: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: 'varying vec2 vUv; uniform float uT; void main(){ float t=1.-vUv.y; float n=sin(vUv.x*25.+uT*60.)*sin(t*22.-uT*90.)*.5+.5; float dia=pow(abs(sin(t*15.)),4.)*.8; float a=pow(vUv.y,1.4)*(.7+.5*n); vec3 c=mix(vec3(.25,.55,3.2),vec3(3.2,3.6,5.),pow(vUv.y,3.)+dia*vUv.y); gl_FragColor=vec4(c*a*.55,a); }',
});
