import * as THREE from 'three';
import { mergeVertices } from './vendor/addons/utils/BufferGeometryUtils.js';

export const sharedUniforms = {
  uKeyDir: { value: new THREE.Vector3(-0.42, 0.78, 0.46).normalize() },
  uKeyColor: { value: new THREE.Color('#FFF1DC') },
  uCoolColor: { value: new THREE.Color('#9FB4D6') },
  uShadowTint: { value: new THREE.Color('#B8C6E4') },
  uRimDir: { value: new THREE.Vector3(0, 0.35, -1).normalize() },
  uRimColor: { value: new THREE.Color('#FFE9D0').multiplyScalar(0.6) }
};

const vertexShader = `
#include <common>
#include <color_pars_vertex>
#include <fog_pars_vertex>
#include <shadowmap_pars_vertex>
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vWorldPosition;
varying vec3 vMask;
void main() {
  #include <beginnormal_vertex>
  #include <defaultnormal_vertex>
  #include <begin_vertex>
  #include <project_vertex>
  #include <color_vertex>
  #include <worldpos_vertex>
  #include <shadowmap_vertex>
  #include <fog_vertex>
  vUv = uv;
  vNormalW = normalize(inverseTransformDirection(normalize(transformedNormal), viewMatrix));
  vec4 wp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
  #endif
  wp = modelMatrix * wp;
  vWorldPosition = wp.xyz;
  vMask = vec3(1.0, 0.0, 0.0);
  #ifdef USE_COLOR_ALPHA
    vMask = color.rgb;
  #elif defined(USE_COLOR)
    vMask = color;
  #endif
  gl_Position = projectionMatrix * mvPosition;
}`;

const fragmentShader = `
#include <common>
#include <packing>
#include <fog_pars_fragment>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
uniform sampler2D map;
uniform vec3 uKeyDir;
uniform vec3 uKeyColor;
uniform vec3 uCoolColor;
uniform vec3 uShadowTint;
uniform vec3 uRimDir;
uniform vec3 uRimColor;
uniform vec3 uEmissive;
uniform float uEmissiveStrength;
varying vec2 vUv;
varying vec3 vNormalW;
varying vec3 vWorldPosition;
varying vec3 vMask;
void main() {
  vec4 texel = texture2D(map, vUv);
  vec3 base = texel.rgb;
  vec3 n = normalize(vNormalW);
  vec3 v = normalize(cameraPosition - vWorldPosition);
  vec3 mask = vMask;
  vec2 cell = floor(vUv * 8.0);
  if (cell.y == 1.0 && cell.x >= 6.0) mask.b = max(mask.b, 1.0);
  if ((cell.y == 0.0 && (cell.x == 3.0 || cell.x == 4.0)) || cell.y == 5.0) mask.g = max(mask.g, 0.75);
  float shadow = getShadowMask();
  float ndl = dot(n, normalize(uKeyDir));
  float lit = smoothstep(0.085, 0.115, ndl * shadow);
  vec3 shadowCol = mix(base * 0.5, base * vec3(0.62, 0.70, 0.92), 0.6) * uShadowTint;
  vec3 litCol = base * uKeyColor + base * uCoolColor * 0.25 * max(0.0, n.y);
  vec3 color = mix(shadowCol, litCol, lit);
  vec3 h = normalize(normalize(uKeyDir) + v);
  float ndh = max(0.0, dot(n, h));
  float metalSpec = step(0.92, pow(ndh, 64.0)) * mask.g;
  float paintSpec = step(0.97, pow(ndh, 24.0)) * (1.0 - mask.g) * 0.25;
  color += uKeyColor * (metalSpec + paintSpec) * lit;
  float fresnel = 1.0 - max(0.0, dot(n, v));
  float rim = smoothstep(0.80, 0.86, fresnel) * max(0.0, dot(n, normalize(uRimDir)));
  color += uRimColor * rim;
  color *= mix(0.35, 1.0, clamp(mask.r, 0.0, 1.0));
  vec3 emission = base * uEmissive * uEmissiveStrength;
  color = mix(color, emission, clamp(mask.b, 0.0, 1.0));
  float luma = dot(color, vec3(0.299, 0.587, 0.114));
  color = mix(vec3(luma), color, 0.88);
  color = (color - 0.5) * 1.08 + 0.5;
  color = mix(color, color * vec3(0.92, 0.98, 1.08), 0.20 * (1.0 - lit));
  gl_FragColor = vec4(color, texel.a);
  #include <fog_fragment>
  #include <colorspace_fragment>
}`;

export function makeToonMaterial(map, opts = {}) {
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.lights,
    THREE.UniformsLib.fog,
    {
      map: { value: null },
      uEmissive: { value: new THREE.Color('#FFD98A') },
      uEmissiveStrength: { value: 1.2 }
    }
  ]);
  uniforms.map.value = map;
  for (const k of Object.keys(sharedUniforms)) uniforms[k] = sharedUniforms[k];
  if (opts.emissive) uniforms.uEmissive.value = new THREE.Color(opts.emissive);
  if (opts.emissiveStrength !== undefined) uniforms.uEmissiveStrength.value = opts.emissiveStrength;
  const material = new THREE.ShaderMaterial({
    uniforms, vertexShader, fragmentShader,
    lights: true, fog: true, vertexColors: true
  });
  material.name = opts.name || 'depot-toon';
  material.userData.outlineWidth = opts.outlineWidth ?? 0.012;
  return material;
}

export function addSmoothOutlineNormals(geometry) {
  if (geometry.getAttribute('outlineNormal')) return geometry;
  const posOnly = new THREE.BufferGeometry();
  posOnly.setAttribute('position', geometry.getAttribute('position').clone());
  const merged = mergeVertices(posOnly, 1e-4);
  merged.computeVertexNormals();
  const mp = merged.getAttribute('position'), mn = merged.getAttribute('normal');
  const lookup = new Map();
  const keyOf = (x, y, z) => `${x.toFixed(4)},${y.toFixed(4)},${z.toFixed(4)}`;
  for (let i = 0; i < mp.count; i++) lookup.set(keyOf(mp.getX(i), mp.getY(i), mp.getZ(i)), [mn.getX(i), mn.getY(i), mn.getZ(i)]);
  const p = geometry.getAttribute('position');
  const out = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const n = lookup.get(keyOf(p.getX(i), p.getY(i), p.getZ(i))) || [0, 1, 0];
    out[i * 3] = n[0]; out[i * 3 + 1] = n[1]; out[i * 3 + 2] = n[2];
  }
  geometry.setAttribute('outlineNormal', new THREE.BufferAttribute(out, 3));
  posOnly.dispose();
  return geometry;
}

const outlineVertex = `
#include <common>
#include <fog_pars_vertex>
uniform float uWidth;
attribute vec3 outlineNormal;
varying vec2 vUv;
void main() {
  vec3 objectN = normalize(outlineNormal);
  #ifdef USE_INSTANCING
    objectN = normalize(mat3(instanceMatrix) * objectN);
  #endif
  objectN = normalize(mat3(modelMatrix) * objectN);
  vec4 wp = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp;
  #endif
  wp = modelMatrix * wp;
  float width = uWidth * clamp(distance(cameraPosition, wp.xyz) / 8.0, 0.6, 2.0);
  wp.xyz += objectN * width;
  vec4 mvPosition = viewMatrix * wp;
  vUv = uv;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const outlineFragment = `
#include <common>
#include <fog_pars_fragment>
uniform sampler2D map;
varying vec2 vUv;
void main() {
  vec3 base = texture2D(map, vUv).rgb;
  float lum = dot(base, vec3(0.299, 0.587, 0.114));
  base = max(vec3(0.0), lum + (base - lum) * 1.3) * 0.25;
  gl_FragColor = vec4(base, 1.0);
  #include <fog_fragment>
  #include <colorspace_fragment>
}`;
const outlineCache = new Map();
export function makeOutlineMaterial(map, width = 0.012) {
  const key = `${map?.uuid || 'none'}:${width.toFixed(3)}`;
  if (!outlineCache.has(key)) {
    const uniforms = THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
      map: { value: null }, uWidth: { value: width }
    }]);
    uniforms.map.value = map;
    outlineCache.set(key, new THREE.ShaderMaterial({
      uniforms, vertexShader: outlineVertex, fragmentShader: outlineFragment,
      side: THREE.BackSide, fog: true
    }));
  }
  return outlineCache.get(key);
}
export function addOutline(mesh, width = 0.012) {
  addSmoothOutlineNormals(mesh.geometry);
  const outline = new THREE.Mesh(mesh.geometry, makeOutlineMaterial(mesh.material.uniforms.map.value, width));
  outline.name = `${mesh.name}-outline`;
  outline.castShadow = false;
  outline.receiveShadow = false;
  mesh.parent?.add(outline);
  outline.position.copy(mesh.position);
  outline.rotation.copy(mesh.rotation);
  outline.scale.copy(mesh.scale);
  mesh.userData.outline = outline;
  return outline;
}
