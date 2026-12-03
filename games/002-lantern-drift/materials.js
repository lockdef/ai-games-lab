import * as THREE from 'three';
import { rgb01 } from './palette.js';

const MAX_POOLS = 8;

function vec3(hex) {
  const [r, g, b] = rgb01(hex);
  return new THREE.Vector3(r, g, b);
}

function padRamp(ramp) {
  const out = ramp.map(vec3);
  while (out.length < 5) out.push(out[out.length - 1].clone());
  return out;
}

export function createToonMaterial(ramp, options = {}) {
  const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.lights, {}]);
  uniforms.uRamp = { value: padRamp(ramp) };
  uniforms.uRampCount = { value: ramp.length };
  uniforms.uSunDir = { value: new THREE.Vector3(-0.48, 0.78, 0.39).normalize() };
  uniforms.uTime = { value: 0 };
  uniforms.uNight = { value: 0 };
  uniforms.uEmissive = { value: options.emissive ?? 0 };
  uniforms.uLanternWarm = { value: vec3(options.warmColor ?? '#f9c22b') };
  uniforms.uLanternCount = { value: 0 };
  uniforms.uLanterns = { value: Array.from({ length: MAX_POOLS }, () => new THREE.Vector4()) };
  uniforms.uClouds = { value: options.clouds === false ? 0 : 1 };

  const vertexShader = `
#include <common>
#include <shadowmap_pars_vertex>
varying vec3 vNormal;
varying vec3 vWorldPos;
void main() {
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  vNormal = normalize(transformedNormal);
  #include <begin_vertex>
  #include <project_vertex>
  #include <worldpos_vertex>
  vWorldPos = worldPosition.xyz;
  #include <shadowmap_vertex>
}`;

  const fragmentShader = `
#include <common>
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
uniform vec3 uRamp[5];
uniform float uRampCount;
uniform vec3 uSunDir;
uniform float uTime;
uniform float uNight;
uniform float uEmissive;
uniform float uClouds;
uniform vec3 uLanternWarm;
uniform float uLanternCount;
uniform vec4 uLanterns[${MAX_POOLS}];
varying vec3 vNormal;
varying vec3 vWorldPos;

float hash12(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = hash12(i), b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0)), d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
vec3 rampAt(float idx) {
  if (idx < 0.5) return uRamp[0];
  if (idx < 1.5) return uRamp[1];
  if (idx < 2.5) return uRamp[2];
  if (idx < 3.5) return uRamp[3];
  return uRamp[4];
}
void main() {
  vec3 n = normalize(vNormal);
  float hl = dot(n, normalize(uSunDir)) * 0.5 + 0.5;
  float shadow = getShadowMask();
  float t = hl * mix(0.42, 1.0, shadow);
  t = clamp(t - uNight * 0.48, 0.0, 1.0);
  t = max(t, uEmissive);

  float pool = 0.0;
  for (int i = 0; i < ${MAX_POOLS}; i++) {
    if (float(i) < uLanternCount) {
      vec4 lp = uLanterns[i];
      float d = distance(vWorldPos.xz, lp.xy);
      pool = max(pool, max(0.0, 1.0 - d / max(lp.z, 0.01)) * lp.w);
    }
  }
  pool = floor(clamp(pool, 0.0, 1.0) * 3.0) / 3.0;
  t = clamp(t + pool * 0.24, 0.0, 1.0);

  float idx = floor(clamp(t, 0.0, 0.999) * uRampCount);
  float cn = noise2(vWorldPos.xz * 0.075 + vec2(uTime * 0.018, uTime * 0.006)) * 0.64
           + noise2(vWorldPos.xz * 0.16 + vec2(-uTime * 0.026, uTime * 0.011)) * 0.36;
  float cloud = uClouds * step(0.74, cn);
  idx = max(0.0, idx - cloud);
  vec3 col = rampAt(idx);
  if (pool > 0.62) col = mix(col, uLanternWarm, 0.42);
  else if (pool > 0.30) col = mix(col, uLanternWarm, 0.20);
  gl_FragColor = vec4(col, 1.0);
}`;

  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    lights: true,
    fog: false
  });
  material.userData.isToon = true;
  return material;
}

export function collectLanternPools(rootScene, materials, lanternPositions) {
  for (const mat of materials) {
    mat.uniforms.uLanternCount.value = Math.min(MAX_POOLS, lanternPositions.length);
    for (let i = 0; i < MAX_POOLS; i++) {
      const target = mat.uniforms.uLanterns.value[i];
      const p = lanternPositions[i];
      if (p) target.set(p.x, p.z, p.radius ?? 4.2, p.power ?? 1);
      else target.set(0, 0, 0, 0);
    }
  }
}

export function updateMaterialTime(materials, time, night = 0) {
  for (const mat of materials) {
    mat.uniforms.uTime.value = time;
    mat.uniforms.uNight.value = night;
  }
}
