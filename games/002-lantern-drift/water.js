import * as THREE from 'three';
import { HEX, rgb01 } from './palette.js';
import { WORLD } from './game-core.js';

function v3(hex) {
  const [r, g, b] = rgb01(hex);
  return `vec3(${r.toFixed(5)},${g.toFixed(5)},${b.toFixed(5)})`;
}

const obstacles = WORLD.islands.concat(WORLD.rocks, WORLD.decorRocks || []);
export function createWater() {
  const uniforms = {
    uTime: { value: 0 },
    uNight: { value: 0 },
    uBoat: { value: new THREE.Vector4(0, 0, 0, 0) },
    uLanternCount: { value: 0 },
    uLanterns: { value: Array.from({ length: 8 }, () => new THREE.Vector4()) },
    uObs: { value: obstacles.map(o => new THREE.Vector4(o.x, o.z, o.r, o.r < 2 ? 0.82 : 2.0)) }
  };

  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
varying vec3 vWorldPos;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    fragmentShader: `
uniform float uTime;
uniform float uNight;
uniform vec4 uBoat;
uniform float uLanternCount;
uniform vec4 uLanterns[8];
uniform vec4 uObs[${obstacles.length}];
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
vec3 dayAt(float idx) {
  if (idx < 0.5) return ${v3(HEX.water[0])};
  if (idx < 1.5) return ${v3(HEX.water[1])};
  if (idx < 2.5) return ${v3(HEX.water[2])};
  if (idx < 3.5) return ${v3(HEX.water[3])};
  return ${v3(HEX.water[4])};
}
vec3 nightAt(float idx) {
  if (idx < 0.5) return ${v3(HEX.nightWater[0])};
  if (idx < 1.5) return ${v3(HEX.nightWater[1])};
  if (idx < 2.5) return ${v3(HEX.nightWater[2])};
  if (idx < 3.5) return ${v3(HEX.nightWater[3])};
  return ${v3(HEX.nightWater[4])};
}
vec3 rampColor(float idx, float night) {
  idx = floor(clamp(idx, 0.0, 4.0));
  return mix(dayAt(idx), nightAt(idx), night);
}
void main() {
  float shore = 999.0;
  float shallow = 0.0;
  for (int i = 0; i < ${obstacles.length}; i++) {
    vec4 o = uObs[i];
    float d = distance(vWorldPos.xz, o.xy) - o.z;
    shore = min(shore, d);
    shallow = max(shallow, 1.0 - clamp(d / o.w, 0.0, 1.0));
  }
  float idx = floor((0.28 + shallow * 0.72) * 4.0);

  vec2 p = vWorldPos.xz;
  vec2 right = vec2(0.7071, -0.7071);
  vec2 across = vec2(0.7071, 0.7071);
  float u = dot(p, right), v = dot(p, across);
  float row = fract(v * 2.2 + sin(u * 0.09) * 0.08);
  float seg = fract((u + uTime * 0.72) * 1.18);
  float choose = hash12(vec2(floor(v * 2.2), floor((u + uTime * 0.72) * 1.18)));
  float dash = (1.0 - step(0.055, abs(row - 0.5))) * (1.0 - step(0.34, seg)) * step(0.78, choose);

  vec2 rel = p - uBoat.xy;
  vec2 fwd = vec2(sin(uBoat.z), cos(uBoat.z));
  float along = dot(rel, fwd);
  float side = abs(dot(rel, vec2(fwd.y, -fwd.x)));
  float hullFoam = (1.0 - step(0.10, abs(length(rel) - 1.02))) * step(0.08, uBoat.w);
  float width = 0.22 + max(0.0, -along) * 0.09;
  float wakeShape = step(along, -0.45) * step(-3.8, along) * step(side, width) * step(0.18, uBoat.w);
  float chopped = step(fract(along * 2.8), 0.58);
  float centre = 1.0 - step(0.72, side / max(width, 0.01));
  float wake = wakeShape * chopped * centre;
  float foam = max(max(1.0 - step(0.11, abs(shore)), hullFoam), wake);

  float pool = 0.0;
  for (int i = 0; i < 8; i++) {
    if (float(i) < uLanternCount) {
      vec4 lp = uLanterns[i];
      pool = max(pool, max(0.0, 1.0 - distance(p, lp.xy) / lp.z) * lp.w);
    }
  }
  pool = floor(clamp(pool, 0.0, 1.0) * 3.0) / 3.0;
  idx = min(4.0, idx + pool * 1.25);

  float cn = noise2(p * 0.032 + vec2(uTime * 0.010, uTime * 0.004)) * 0.76
           + noise2(p * 0.085 + vec2(-uTime * 0.017, uTime * 0.008)) * 0.24;
  idx = max(0.0, idx - step(0.54, cn));
  vec3 col = rampColor(idx, floor(uNight * 4.0 + 0.5) / 4.0);
  if (pool > 0.62) col = ${v3(HEX.lantern[3])};
  else if (pool > 0.30) col = ${v3(HEX.lantern[1])};
  vec3 foamCol = mix(${v3(HEX.water[4])}, ${v3(HEX.nightWater[4])}, uNight);
  col = mix(col, foamCol, clamp(foam + dash * 0.55, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`
  });

  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(180, 150, 1, 1), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = 0;
  mesh.receiveShadow = false;
  mesh.userData.noNormal = true;
  mesh.userData.isWater = true;
  return mesh;
}

export function updateWater(mesh, time, night, boat, lanternPositions) {
  const u = mesh.material.uniforms;
  u.uTime.value = time;
  u.uNight.value = night;
  u.uBoat.value.set(boat.x, boat.z, boat.angle, Math.abs(boat.speed) / 6.6);
  u.uLanternCount.value = Math.min(8, lanternPositions.length);
  for (let i = 0; i < 8; i++) {
    const p = lanternPositions[i];
    u.uLanterns.value[i].set(p?.x ?? 0, p?.z ?? 0, p?.radius ?? 4.5, p ? (p.power ?? 0.9) : 0);
  }
}
