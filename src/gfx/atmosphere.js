import * as THREE from 'three';

// 全局大气：替换 three 内置雾为「指数高度雾 + 向阳散射」，所有内置材质共享同一组 uniform。
// 远处物体会融进天空的地平线颜色，朝太阳方向的雾发亮，低处雾更浓。

export const ATM = {
  uSunW: { value: new THREE.Vector3(0, 1, 0) },     // 世界空间太阳方向（每帧随赛道朝向旋转）
  uSunGlow: { value: new THREE.Color(0, 0, 0) },    // 向阳散射颜色
  uFogA: { value: new THREE.Vector4(0.003, 0.02, 0, 0.98) }, // 密度 / 高度衰减 / 基准高度 / 上限
  uTime: { value: 0 },
  uWind: { value: new THREE.Vector4(1, 0.3, 0.35, 0) },   // 方向 xz / 强度 / 阵风
  uPlayer: { value: new THREE.Vector4(0, 0, 0, 0) },       // 玩家位置 + 速度，用于压弯草
  uWet: { value: 0 },
};

THREE.ShaderChunk.fog_pars_vertex = /* glsl */`
#ifdef USE_FOG
  varying vec3 vFogView;
#endif`;
THREE.ShaderChunk.fog_vertex = /* glsl */`
#ifdef USE_FOG
  vFogView = mvPosition.xyz;
#endif`;
THREE.ShaderChunk.fog_pars_fragment = /* glsl */`
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying vec3 vFogView;
  uniform vec3 uSunW;
  uniform vec3 uSunGlow;
  uniform vec4 uFogA;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
  vec4 atmoFog(vec3 viewPos){
    vec3 P = viewPos * mat3(viewMatrix);
    float d = length(P);
    vec3 dir = P / max(d, 1e-3);
    float k = uFogA.y;
    float y0 = clamp(cameraPosition.y - uFogA.z, -40., 200.);
    float dy = clamp(P.y, -160., 300.) * k;
    float t = abs(dy) < 1e-3 ? 1. : (1. - exp(-dy)) / dy;
    float od = uFogA.x * d * exp(-k * y0) * t;
    float f = min(1. - exp(-od), uFogA.w);
    float s = max(dot(dir, uSunW), 0.);
    vec3 c = fogColor + uSunGlow * (pow(s, 6.) * .55 + pow(s, 48.) * .7);
    return vec4(c, f);
  }
#endif`;
THREE.ShaderChunk.fog_fragment = /* glsl */`
#ifdef USE_FOG
  { vec4 fg = atmoFog(vFogView);
    #ifdef FOG_ADDITIVE
      gl_FragColor.rgb *= 1. - fg.a;
    #else
      gl_FragColor.rgb = mix(gl_FragColor.rgb, fg.rgb, fg.a);
    #endif
  }
#endif`;

export function applyAtmo(shader) {
  Object.assign(shader.uniforms, ATM);
}

// 没有自定义 onBeforeCompile 的内置材质自动接入
THREE.Material.prototype.onBeforeCompile = function atmo(shader) {
  if (this.isShaderMaterial) return;
  Object.assign(shader.uniforms, ATM);
};

// 由任意二维坐标构造切线空间并扰动法线（无需切线属性）
const GLSL_BUMP = `
vec3 bump(vec3 N, vec3 P, vec2 q, vec2 n){ vec3 a=dFdx(P), b=dFdy(P); vec2 c=dFdx(q), d=dFdy(q); float s=c.x*d.y-c.y*d.x; s=s<0.?-1.:1.;
  vec3 T=(a*d.y-b*c.y)*s, B=(b*c.x-a*d.x)*s; float m=inversesqrt(max(max(dot(T,T),dot(B,B)),1e-20)); return normalize(N+(T*n.x+B*n.y)*m); }
`;

// 便捷：给标准材质打补丁。fn 里修改 shader 源码；片元里可直接用 bump(N, P, uv, nxy)。
export function patch(mat, key, fn) {
  mat.onBeforeCompile = (shader) => {
    applyAtmo(shader);
    fn(shader);
    shader.fragmentShader = GLSL_BUMP + shader.fragmentShader;
  };
  mat.customProgramCacheKey = () => key;
  return mat;
}

export const inject = (src, anchor, code, before = false) => src.replace(`#include <${anchor}>`, before ? `${code}\n#include <${anchor}>` : `#include <${anchor}>\n${code}`);
export const replaceChunk = (src, anchor, code) => src.replace(`#include <${anchor}>`, code);
