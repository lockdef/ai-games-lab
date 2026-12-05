// print-shader.js — 藍摺絵のための flat pigment + bokashi + inverted hull + paper finish.
// Methods: MDPI "Making Japanese Ukiyo-e Art 3D in Real-Time" (screen-space bokashi),
// woodblock.com ichimonji-bokashi notes, and the repository's inverted-hull-outline.md.
import * as THREE from 'three';

export const PALETTE = {
  sumi: '#1e1f26',      // 墨
  deep: '#1d3557',      // 濃藍
  ai: '#2f5d8a',        // 藍
  asagi: '#8fb3c9',     // 浅葱・薄藍
  paper: '#efe6d2',     // 胡粉・生成り
  beni: '#b8322a',      // 紅（唯一の暖色）
};
export const hex = n => new THREE.Color(PALETTE[n]);

const BOKASHI_VERT = `
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vClip;
varying vec2 vCenter;
uniform vec3 uCenterWorld;
void main() {
  mat4 im = mat4(1.0);
  #ifdef USE_INSTANCING
    im = instanceMatrix;
  #endif
  vec4 w = modelMatrix * im * vec4(position, 1.0);
  vWorld = w.xyz;
  vNormal = normalize(mat3(modelMatrix * im) * normal);
  vec4 c = projectionMatrix * viewMatrix * w;
  vClip = c;
  vec4 cc = projectionMatrix * viewMatrix * vec4(uCenterWorld, 1.0);
  vCenter = cc.xy / max(0.0001, cc.w);
  gl_Position = c;
}`;

const PRINT_GRAIN = `
float pgHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float pgNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(pgHash(i), pgHash(i + vec2(1, 0)), f.x), mix(pgHash(i + vec2(0, 1)), pgHash(i + vec2(1, 1)), f.x), f.y);
}
vec3 printGrain(vec3 c) {
  vec2 fc = gl_FragCoord.xy;
#ifdef PG_LOW
  float mottle = pgNoise(fc / 110.0);
#else
  float mottle = pgNoise(fc / 110.0) * 0.55 + pgNoise(fc / 28.0 + 7.1) * 0.45;
#endif
  float wood = sin(fc.y * 0.70 + pgNoise(fc * vec2(0.006, 0.05)) * 9.0) * smoothstep(0.40, 0.72, mottle);
  float ink = 1.0 - clamp(dot(c, vec3(0.2126, 0.7152, 0.0722)) * 1.6, 0.0, 0.85);
  return c * (1.0 + ((mottle - 0.5) * 0.30 + wood * 0.05) * ink);
}
`;

const BOKASHI_FRAG = `
precision highp float;
varying vec3 vWorld;
varying vec3 vNormal;
varying vec4 vClip;
varying vec2 vCenter;
uniform vec3 uPigment;
uniform vec3 uPigmentDark;
uniform vec2 uLightScreen;
uniform float uStrength;
uniform float uNoiseAmp;
uniform float uDusk;
uniform float uNight;
uniform float uNightAmt;
${PRINT_GRAIN}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
void main() {
  vec2 ndc = vClip.xy / max(0.0001, vClip.w);
  vec2 axis = normalize(uLightScreen + vec2(0.0001, 0.0));
  float along = dot((ndc - vCenter) * vec2(1.0, 1.35), axis);
  float uneven = (hash(floor(vWorld.xz * 2.7) + floor(vWorld.yy * 1.3)) - 0.5) * uNoiseAmp;
  float t = smoothstep(-0.42, 0.64, along + uneven);
  // MDPI bokashi: pigment gradation belongs to the object on screen; the key lines carry the detail.
  vec3 col = mix(uPigmentDark, uPigment, clamp(t * uStrength + (1.0 - uStrength) * 0.58, 0.0, 1.0));
  col *= mix(vec3(1.0), vec3(0.82, 0.86, 0.94), uDusk * (1.0 - uNight));
  col = mix(col, col * vec3(0.30, 0.40, 0.62), uNight * uNightAmt);
  col = printGrain(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;
export const printLitMaterials = [];
export function setPrintLight(dusk, night) {
  for (const mat of printLitMaterials) {
    mat.uniforms.uDusk.value = dusk;
    mat.uniforms.uNight.value = night;
  }
}
export function createBokashiMaterial({ pigment = 'ai', dark = 'deep', center = [0, 0, 0], lightScreen = [0.22, 0.8], strength = 0.78, noiseAmp = 0.12, nightAmt = 1, side = THREE.FrontSide, low = false } = {}) {
  const col = typeof pigment === 'string' ? hex(pigment) : new THREE.Color(pigment);
  const dc = typeof dark === 'string' ? hex(dark) : new THREE.Color(dark);
  const mat = new THREE.ShaderMaterial({
    vertexShader: BOKASHI_VERT,
    fragmentShader: BOKASHI_FRAG,
    defines: low ? { PG_LOW: 1 } : {},
    uniforms: {
      uPigment: { value: col }, uPigmentDark: { value: dc },
      uCenterWorld: { value: new THREE.Vector3(...center) },
      uLightScreen: { value: new THREE.Vector2(...lightScreen) },
      uStrength: { value: strength }, uNoiseAmp: { value: noiseAmp },
      uDusk: { value: 0 }, uNight: { value: 0 }, uNightAmt: { value: nightAmt },
    },
    side,
  });
  printLitMaterials.push(mat);
  return mat;
}

const LAND_VERT = `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const LAND_FRAG = `
precision highp float;
varying vec3 vWorld;
uniform vec3 uBottom;
uniform vec3 uTop;
uniform float uY0;
uniform float uY1;
uniform float uNoiseAmp;
uniform float uDusk;
uniform float uNight;
uniform float uNightAmt;
${PRINT_GRAIN}
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  float ragged = (noise(vec2(vWorld.x * 0.23, vWorld.y * 0.7)) - 0.5) * uNoiseAmp;
  float t = smoothstep(uY0, uY1, vWorld.y + ragged);
  vec3 col = mix(uBottom, uTop, t);
  col *= mix(vec3(1.0), vec3(0.82, 0.86, 0.94), uDusk * (1.0 - uNight));
  col = mix(col, col * vec3(0.30, 0.40, 0.62), uNight * uNightAmt);
  col = printGrain(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;
function paletteColor(c) { return typeof c === 'string' ? hex(c) : new THREE.Color(c); }
export function mixPalette(a, b, t) { return paletteColor(a).lerp(paletteColor(b), t); }
export function createVerticalBokashiMaterial({ bottom = 'ai', top = 'asagi', y0 = 0, y1 = 8, noiseAmp = 0.32, low = false } = {}) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: LAND_VERT,
    fragmentShader: LAND_FRAG,
    defines: low ? { PG_LOW: 1 } : {},
    uniforms: {
      uBottom: { value: paletteColor(bottom) }, uTop: { value: paletteColor(top) },
      uY0: { value: y0 }, uY1: { value: y1 }, uNoiseAmp: { value: noiseAmp },
      uDusk: { value: 0 }, uNight: { value: 0 }, uNightAmt: { value: 1 },
    },
  });
  printLitMaterials.push(mat);
  return mat;
}

const OUTLINE_VERT = `
uniform float uWidth;
uniform vec2 uResolution;
uniform float uFlat;
uniform vec3 uFlatCenter;
float hash(vec3 p) { return fract(sin(dot(p, vec3(17.1, 31.7, 11.3))) * 43758.5453); }
void main() {
  mat4 im = mat4(1.0);
  #ifdef USE_INSTANCING
    im = instanceMatrix;
  #endif
  vec4 mv = modelViewMatrix * im * vec4(position, 1.0);
  vec4 clip = projectionMatrix * mv;
  vec2 dir;
  if (uFlat > 0.5) {
    vec4 centerClip = projectionMatrix * modelViewMatrix * im * vec4(uFlatCenter, 1.0);
    vec2 radial = clip.xy / max(0.0001, clip.w) - centerClip.xy / max(0.0001, centerClip.w);
    float radialLen = length(radial);
    dir = radial / max(radialLen, 0.0001);
    dir *= step(0.0001, radialLen);
  } else {
    vec3 n = normalize(mat3(modelViewMatrix * im) * normal);
    vec4 nc = projectionMatrix * vec4(n, 0.0);
    dir = normalize(nc.xy + vec2(0.00001, 0.00002));
  }
  float variation = 0.86 + 0.28 * hash(position); // 手で引いた墨線のわずかな太さ差
  vec2 px = dir * uWidth * variation * 2.0 / uResolution;
  clip.xy += px * clip.w;
  gl_Position = clip;
}`;
const OUTLINE_FRAG = `
precision mediump float;
uniform vec3 uColor;
void main() {
  gl_FragColor = vec4(uColor, 1.0);
  #include <colorspace_fragment>
}
`;
export function createOutlineMaterial(width = 1.7, color = PALETTE.sumi) {
  return new THREE.ShaderMaterial({
    vertexShader: OUTLINE_VERT, fragmentShader: OUTLINE_FRAG,
    uniforms: {
      uWidth: { value: width },
      uResolution: { value: new THREE.Vector2(1280, 720) },
      uColor: { value: new THREE.Color(color) },
      uFlat: { value: 0 },
      uFlatCenter: { value: new THREE.Vector3() },
    },
    side: THREE.BackSide,
  });
}
export function addOutline(mesh, width = 1.7) {
  const mat = createOutlineMaterial(width);
  const hull = new THREE.Mesh(mesh.geometry, mat);
  hull.name = mesh.name + '-sumiline';
  hull.renderOrder = (mesh.renderOrder || 0) - 1;
  mesh.add(hull);
  return hull;
}
export function setOutlineResolution(root, w, h) {
  root.traverse(o => {
    if (o.material && o.material.uniforms && o.material.uniforms.uResolution) o.material.uniforms.uResolution.value.set(w, h);
  });
}

const WATER_VERT = `
varying vec3 vWorld;
varying vec2 vUv;
uniform float uTime;
void main() {
  vec3 p = position;
  float sw = sin(p.x * 0.16 + uTime * 0.7) * 0.11 + sin(p.z * 0.31 - uTime * 0.42) * 0.07;
  p.y += sw;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vWorld = w.xyz; vUv = uv;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const WATER_FRAG = `
precision highp float;
varying vec3 vWorld;
varying vec2 vUv;
uniform vec3 uDeep;
uniform vec3 uAi;
uniform vec3 uAsagi;
uniform vec3 uPaper;
uniform float uTime;
uniform float uNight;
uniform float uLineCount;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
${PRINT_GRAIN}
float printedLine(float coord, float widthPx) {
  float d = abs(fract(coord) - 0.5);
  float fw = max(0.00001, fwidth(coord));
  float w = widthPx * fw;
  return 1.0 - smoothstep(w, w + fw * 0.9, d);
}
void main() {
  // Hiroshige water: an uneven hand-brushed bokashi, dark at the near shore,
  // diluted toward the distance, then closed by a narrow deep band at the horizon.
  float depthT = clamp(vUv.y, 0.0, 1.0);
  float vis = clamp((vUv.y - 0.26) / 0.69, 0.0, 1.0);
  float edgeNoise = noise(vec2(vWorld.x * 0.052, depthT * 8.5) + vec2(uTime * 0.006, 0.0)) - 0.5;
  float fibreNoise = noise(vec2(vWorld.x * 0.31 + 4.0, depthT * 19.0)) - 0.5;
  float t = clamp(depthT + edgeNoise * 0.12 + fibreNoise * 0.028, 0.0, 1.0);
  vec3 nearCol = mix(uDeep, uAi, 0.06);
  vec3 farCol = mix(uAsagi, uPaper, 0.22);
  vec3 col = mix(nearCol, uAi, smoothstep(0.02, 0.43, t));
  col = mix(col, farCol, smoothstep(0.46, 0.86, t));
  float horizon = smoothstep(0.875, 0.925, t) * (1.0 - smoothstep(0.948, 0.988, t));
  col = mix(col, uDeep, horizon * 0.78);
  col = mix(col, uDeep * 0.68, uNight * 0.52);

  // Rhythmic wave contours. Their coordinate is displaced sideways by overlapping
  // low-frequency sines, so each printed line undulates instead of ruling straight
  // across the sea. pow(depthT, 1.24) opens the spacing toward the viewer while the
  // far rows compress into the horizon. Noise clusters break the lines into groups.
  float nearW = mix(2.6, 1.0, smoothstep(0.0, 0.42, vis));
  float rows = pow(vis, 1.24) * 28.0;
  float rowSeed = floor(rows);
  float h0 = hash(vec2(rowSeed, 2.17));
  float freq0 = mix(0.18, 0.32, hash(vec2(rowSeed, 5.3)));
  float phase0 = rowSeed * 1.91 + uTime * (0.075 + h0 * 0.09);
  float amp0 = mix(0.18, 0.42, smoothstep(0.04, 0.90, vis)) * mix(0.78, 1.12, h0);
  float sway0 = sin(vWorld.x * freq0 + phase0) * amp0;
  sway0 += sin(vWorld.x * freq0 * 2.13 + phase0 * 0.71) * amp0 * 0.20;
  float coord0 = rows + sway0;
  float row = floor(coord0);
  float hr = hash(vec2(row, 7.31));
  float rowActive = step(hash(vec2(row, 11.9)), uLineCount);
  float segmentWidth = mix(15.0, 29.0, hr) * mix(0.40, 1.0, smoothstep(0.0, 0.45, pow(max(row, 0.0) / 28.0, 0.806)));
  float sx0 = (vWorld.x + 92.0) / segmentWidth;
  float seg0 = floor(sx0);
  float sf0 = fract(sx0);
  float segOn0 = step(0.30, hash(vec2(row, seg0 + 3.1)));
  float endFade0 = smoothstep(0.0, 0.055, sf0) * (1.0 - smoothstep(0.945, 1.0, sf0));
  float brokenNoise = noise(vec2(vWorld.x * 0.115 - row * 0.17, row * 0.37));
  float cluster = segOn0 * endFade0 * (0.68 + 0.32 * smoothstep(0.18, 0.52, brokenNoise));
  float contour = printedLine(coord0, mix(0.62, 1.58, hr) * (0.45 + 0.55 * sin(3.14159 * sf0)) * nearW) * cluster * rowActive;
  contour *= 1.0 - horizon * 0.72;

  // Thin paper crest lines sit only on the dark near water. They follow a separate,
  // slightly shorter rhythm so the foreground surface does not become a uniform grid.
  float crestRows = pow(vis, 1.18) * 24.0 + 0.37;
  float crestSeed = floor(crestRows);
  float h1 = hash(vec2(crestSeed, 4.73));
  float freq1 = mix(0.22, 0.38, h1);
  float phase1 = crestSeed * 2.23 - uTime * (0.09 + h1 * 0.07);
  float amp1 = mix(0.22, 0.34, h1);
  float sway1 = sin(vWorld.x * freq1 + phase1) * amp1;
  sway1 += sin(vWorld.x * freq1 * 1.73 + phase1 * 1.31) * amp1 * 0.18;
  float coord1 = crestRows + sway1;
  float crestRow = floor(coord1);
  float crestActive = step(hash(vec2(crestRow, 13.7)), uLineCount);
  float crestSegWidth = mix(3.0, 6.5, h1);
  float sx1 = (vWorld.x + 86.0) / crestSegWidth;
  float seg1 = floor(sx1);
  float sf1 = fract(sx1);
  float crestSegOn = step(0.40, hash(vec2(crestRow, seg1 + 8.7)));
  float crestEndFade = smoothstep(0.0, 0.07, sf1) * (1.0 - smoothstep(0.93, 1.0, sf1));
  float crestCluster = crestSegOn * crestEndFade * smoothstep(0.24, 0.56, noise(vec2(vWorld.x * 0.061 - crestRow * 0.13, crestRow * 0.41)));
  float crest = printedLine(coord1, mix(0.65, 1.05, h1) * (0.40 + 0.60 * sin(3.14159 * sf1)) * nearW) * crestCluster * crestActive;
  crest *= (1.0 - smoothstep(0.20, 0.46, vis)) * (1.0 - uNight * 0.48);

  float lightWater = smoothstep(0.30, 0.58, vis) * (1.0 - smoothstep(0.91, 1.0, vis));
  float darkWater = 1.0 - smoothstep(0.34, 0.62, vis);
  float nearInk = (1.0 - lightWater) * darkWater;
  col = mix(col, uDeep, clamp(contour * (lightWater * 0.82 + nearInk * 0.50), 0.0, 0.82));
  col = mix(col, uPaper, clamp(crest * darkWater * 0.70 + contour * (1.0 - lightWater) * (1.0 - darkWater) * 0.16, 0.0, 0.78));
  col = printGrain(col);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;
export function createWaterMaterial(quality = 'high') {
  return new THREE.ShaderMaterial({
    vertexShader: WATER_VERT, fragmentShader: WATER_FRAG,
    defines: quality === 'low' ? { PG_LOW: 1 } : {},
    uniforms: {
      uTime: { value: 0 }, uNight: { value: 0 },
      uDeep: { value: hex('deep') }, uAi: { value: hex('ai') }, uAsagi: { value: hex('asagi') }, uPaper: { value: hex('paper') },
      uLineCount: { value: quality === 'high' ? 0.97 : 0.60 },
    },
  });
}

const SKY_VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const SKY_FRAG = `
precision highp float;
varying vec2 vUv;
uniform vec3 uPaper;
uniform vec3 uDeep;
uniform vec3 uAi;
uniform vec3 uAsagi;
uniform vec3 uBeni;
uniform float uDusk;
uniform float uNight;
uniform float uTime;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
${PRINT_GRAIN}
vec3 toSrgb(vec3 c) { return pow(max(c, vec3(0.0)), vec3(1.0 / 2.2)); }
vec3 toLin(vec3 c) { return pow(max(c, vec3(0.0)), vec3(2.2)); }
float skyCoord(float y) {
  // The camera sees only the lower part of the backing plane. Remap that visible
  // window so the print bands are composed for the picture rather than the plane.
  return clamp((y - 0.10) / 0.24, 0.0, 1.0);
}
float cloudBand(float yc, float thick, float softness, float seed) {
  float ragX = (noise(vec2(vUv.x * 5.0 + seed, yc * 31.0)) - 0.5) * 0.026;
  float y = skyCoord(vUv.y) + ragX;
  float core = 1.0 - smoothstep(thick, thick + softness, abs(y - yc));
  float raggedEnds = smoothstep(0.018, 0.12, vUv.x + ragX) * (1.0 - smoothstep(0.88, 0.985, vUv.x - ragX));
  float broken = smoothstep(0.25, 0.58, noise(vec2(vUv.x * 3.2 + seed * 2.0, seed * 5.0)));
  return core * raggedEnds * (0.30 + broken * 0.70);
}
void main() {
  float ys = skyCoord(vUv.y);
  float rag = (noise(vec2(vUv.x * 6.0 + uTime * 0.012, ys * 8.0)) - 0.5) * 0.075;
  float paleWash = smoothstep(0.08 + rag, 0.70 + rag, ys);
  float topBand = smoothstep(0.70 + rag * 0.9, 0.86 + rag * 0.9, ys);
  vec3 paperS = toSrgb(uPaper), aiS = toSrgb(uAi), asagiS = toSrgb(uAsagi), deepS = toSrgb(uDeep), beniS = toSrgb(uBeni);
  vec3 washS = mix(asagiS, aiS, 0.38);
  vec3 colS = mix(paperS, washS, paleWash * 0.58);
  colS = mix(colS, deepS, topBand * 0.97);

  // Suyari-gasumi: two thin blue haze bands and one paper reserve crossing behind
  // the mountain and headlands. They are broken like separately printed cloud blocks.
  float kasumiLow = cloudBand(0.335, 0.013, 0.005, 1.0) * 0.72;
  float kasumiPaper = cloudBand(0.485, 0.034, 0.004, 2.0) * 0.9;
  float kasumiHigh = cloudBand(0.640, 0.026, 0.004, 3.0) * 0.56;
  colS = mix(colS, asagiS, clamp(kasumiLow + kasumiHigh, 0.0, 0.76) * (1.0 - uNight * 0.72));
  colS = mix(colS, paperS, kasumiPaper * (1.0 - uNight * 0.68));

  // At yūmazume a single beni fukiage band rises from the horizon. Blue is first lifted
  // back toward paper inside the band, keeping the edges red/paper rather than purple.
  float bandCenter = 0.36 + uDusk * 0.05;
  float redD = ys - bandCenter - rag * 0.6;
  float redBand = (1.0 - smoothstep(0.020, 0.032, -redD)) * (1.0 - smoothstep(0.020, 0.090, redD)) * 0.85 * clamp(uDusk / 0.15, 0.0, 1.0);
  redBand = clamp(redBand, 0.0, 1.0);
  colS = mix(colS, paperS, redBand * 0.20);
  colS = mix(colS, beniS, redBand * (1.0 - uNight * 0.45));

  vec3 nightS = toSrgb(uDeep * 0.58);
  colS = mix(colS, nightS, uNight * smoothstep(0.12, 0.42, ys) * 0.92);
  gl_FragColor = vec4(printGrain(toLin(colS)), 1.0);
  #include <colorspace_fragment>
}`;
export function createSkyMaterial(quality = 'high') {
  return new THREE.ShaderMaterial({
    vertexShader: SKY_VERT, fragmentShader: SKY_FRAG,
    defines: quality === 'low' ? { PG_LOW: 1 } : {},
    uniforms: {
      uPaper: { value: hex('paper') }, uDeep: { value: hex('deep') }, uAi: { value: hex('ai') }, uAsagi: { value: hex('asagi') }, uBeni: { value: hex('beni') },
      uDusk: { value: 0 }, uNight: { value: 0 }, uTime: { value: 0 },
    },
    depthWrite: false,
  });
}

const POST_VERT = `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const POST_FRAG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D tDiffuse;
uniform vec2 uResolution;
uniform float uTime;
uniform vec3 uPaper;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
void main() {
  vec2 px = 1.0 / uResolution;
  vec3 col = texture2D(tDiffuse, vUv).rgb;
  // Kentō-zure: colour impression sits a fraction off the key impression. Darker shifted colour is allowed
  // to show only very slightly, like a small registration error at the edge of a printed shape.
  vec3 off = texture2D(tDiffuse, vUv + vec2(px.x * 0.85, px.y * 0.45)).rgb;
  float darker = clamp((col.g - off.g) * 2.2, 0.0, 1.0);
  col = mix(col, off, 0.055 + darker * 0.045);
  // Washi fibre + faint woodgrain multiplied into colour areas.
  float fibre = noise(vUv * uResolution / 7.0) * 0.055 + noise(vec2(vUv.x * 900.0, vUv.y * 24.0)) * 0.025;
  float grain = sin((vUv.y + noise(vec2(vUv.x * 2.0, vUv.y * 3.0)) * 0.015) * uResolution.y * 0.17) * 0.012;
  float paperish = clamp(dot(col, vec3(0.33)), 0.0, 1.0);
  col *= 1.0 - fibre * (0.45 + paperish * 0.4) - grain;
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;
export function createPaperPost(renderer, width, height, quality) {
  const enabled = quality !== 'low';
  const rt = new THREE.WebGLRenderTarget(width, height, {
    minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat, depthBuffer: true, stencilBuffer: false,
    samples: 4, colorSpace: THREE.SRGBColorSpace, resolveDepthBuffer: false, resolveStencilBuffer: false,
  });
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = new THREE.ShaderMaterial({
    vertexShader: POST_VERT, fragmentShader: POST_FRAG,
    uniforms: {
      tDiffuse: { value: rt.texture }, uResolution: { value: new THREE.Vector2(width, height) },
      uTime: { value: 0 }, uPaper: { value: hex('paper') },
    },
    depthTest: false, depthWrite: false,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  scene.add(quad);
  return {
    enabled, rt, scene, camera, mat,
    setSize(w, h) { rt.setSize(w, h); mat.uniforms.uResolution.value.set(w, h); },
    setSamples(n) {
      if (rt.samples === n) return;
      rt.samples = n;
      rt.dispose();
    },
    render(scene3, camera3, time) {
      if (!enabled) { renderer.setRenderTarget(null); renderer.render(scene3, camera3); return; }
      mat.uniforms.uTime.value = time;
      renderer.setRenderTarget(rt); renderer.render(scene3, camera3);
      renderer.setRenderTarget(null); renderer.render(scene, camera);
    },
  };
}
