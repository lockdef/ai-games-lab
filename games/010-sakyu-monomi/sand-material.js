// sand-material.js — Journey diffuse-contrast sand, painted in measured Tottori winter colours.
// Method: John Edwards GDC 2013 as dissected by Alan Zucconi (parts 1-6): compressed Lambert,
// grain normal noise, wind ripples, max-combined rim/specular, and tightly thresholded glitter.
import PALETTE from './palette.js';

export function createSandMaterial(THREE, opts = {}) {
  const mat = new THREE.MeshLambertMaterial({ color: PALETTE.sandMid, fog: true });
  mat.customProgramCacheKey = () => 'sakyu-journey-sand-v11';
  mat.userData.uniforms = {
    uSandSun: { value: new THREE.Color(opts.sun || PALETTE.sandSun) },
    uSandMid: { value: new THREE.Color(opts.mid || PALETTE.sandMid) },
    uSandShade: { value: new THREE.Color(PALETTE.sandShade) },
    uSandDusk: { value: new THREE.Color(PALETTE.sandDusk) }, // k-means of the dusk shade on Tottori slip faces (refs-sheet)
    uSky: { value: new THREE.Color(PALETTE.winterSky) },
    uSnow: { value: 0 }, // 0..1, second winter
    uSnowCol: { value: new THREE.Color(PALETTE.snow) },
    uSunWorld: { value: new THREE.Vector3(-0.52, 0.42, 0.58).normalize() }, // low winter sun from the south-west
    uEdgeHalf: { value: new THREE.Vector2(1e4, 1e4) }, // board half-size for the edge blend; the plain keeps the default
    uEdgeSun: { value: new THREE.Color('#c49c63') },
    uEdgeMid: { value: new THREE.Color('#977049') },
    uWindXZ: { value: new THREE.Vector2(0, 1) }, // direction sand travels; ripple crests are perpendicular
    uRippleStrength: { value: opts.ripple ?? 0.028 },
    uGrainStrength: { value: 0.04 },
    uRimStrength: { value: 0.085 },
    uSpecStrength: { value: 0.075 },
    uGlitter: { value: 1.0 },
    uTime: { value: 0 },
  };
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, mat.userData.uniforms);
    const vhead = `
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
`;
    shader.vertexShader = vhead + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
vec4 swWorld = modelMatrix * vec4(transformed, 1.0);
vWorldPos = swWorld.xyz;
vWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
`);

    shader.fragmentShader = `
uniform vec3 uSandSun;
uniform vec3 uSandMid;
uniform vec3 uSandShade;
uniform vec3 uSandDusk;
uniform vec3 uSky;
uniform float uSnow;
uniform vec3 uSnowCol;
uniform vec3 uSunWorld;
uniform vec2 uWindXZ;
uniform float uRippleStrength;
uniform float uGrainStrength;
uniform float uRimStrength;
uniform float uSpecStrength;
uniform float uGlitter;
uniform float uTime;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
vec3 sakyuPerturbW = vec3(0.0);
float sakyuRippleH = 0.0;
float sakyuEdgeK = 0.0;
uniform vec2 uEdgeHalf;
uniform vec3 uEdgeSun;
uniform vec3 uEdgeMid;
float sakyuShadeT = 0.0;
float sakyuHash(vec2 p) {
  p = fract(p * vec2(123.34, 345.45));
  p += dot(p, p + 34.345);
  return fract(p.x * p.y);
}
float sakyuNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = sakyuHash(i), b = sakyuHash(i + vec2(1.0, 0.0)), c = sakyuHash(i + vec2(0.0, 1.0)), d = sakyuHash(i + vec2(1.0, 1.0));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
` + shader.fragmentShader;

    // Procedural grain and ripples modify the normal before any light is evaluated.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
{
  vec2 wp = vWorldPos.xz;
  vec2 wind = normalize(uWindXZ);
  float slopeFade = smoothstep(0.88, 0.97, normalize(vWorldNormal).y); // ripples fade on slopes steeper than about 25 degrees
  float uneven = sakyuNoise(wp * 0.31 + vec2(uTime * 0.006, 0.0));
  float phase = dot(wp, wind) * 9.0 + uneven * 7.0; // ~0.7-unit ripples: small next to the dune scale
  float aaFade = 1.0 - smoothstep(0.6, 1.6, fwidth(phase)); // fade before the ripples alias into moire
  // r4 S2: ripple fields fade into calmer patches (~13 units wide) instead of one corrugated sheet
  float rAmp = 0.5 + 0.8 * smoothstep(0.25, 0.75, sakyuNoise(wp * 0.075 + 3.7));
  // r4 S3: the board's outer 2.5 units blend into the coastal plain (no ruler-straight tone line)
  sakyuEdgeK = 1.0 - smoothstep(0.0, 2.5, min(uEdgeHalf.x - abs(wp.x), uEdgeHalf.y - abs(wp.y)));
  float ripple = cos(phase) * uRippleStrength * rAmp * mix(1.0, 0.57, sakyuEdgeK) * slopeFade * aaFade;
  sakyuRippleH = -sin(phase) * aaFade; // ripple height, for steep-face ripples and snow drift edges
  float g1 = sakyuNoise(wp * 24.0) - sakyuNoise(wp * 24.0 + vec2(0.31, 0.17));
  float g2 = sakyuNoise(wp * 31.0 + 7.1) - sakyuNoise(wp * 31.0 + vec2(0.13, 0.41));
  vec3 perturbW = vec3(wind.x * ripple + g1 * uGrainStrength, 0.0, wind.y * ripple + g2 * uGrainStrength);
  sakyuPerturbW = perturbW;
  vec3 perturbV = mat3(viewMatrix) * perturbW;
  normal = normalize(normal + perturbV);
}
`);

    // Replace the Lambert BRDF with Journey's compressed diffuse contrast.
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_lambert_pars_fragment>', `varying vec3 vViewPosition;
struct LambertMaterial {
  vec3 diffuseColor;
  float specularStrength;
};
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  vec3 contrastN = vec3(geometryNormal.x, geometryNormal.y * 0.3, geometryNormal.z);
  float dotNL = saturate(4.0 * dot(contrastN, directLight.direction));
  vec3 irradiance = dotNL * directLight.color;
  reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  reflectedLight.indirectDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );
}
#define RE_Direct				RE_Direct_Lambert
#define RE_IndirectDiffuse		RE_IndirectDiffuse_Lambert
`);

    // Journey diffuse contrast in WORLD space (Zucconi part 2: N.y * 0.3, saturate(4 N.L)); on the view-space normal a
    // 36-degree camera pitch saturated every flat facet and clipped the ripples (Opus r0 M4).
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_lambert_fragment>', `LambertMaterial material;
{
  // Opus r1 M2: split the ramp. Grain/ripples only modulate the LIT tier (dcF); the shade tier uses the smooth mesh
  // normal (dcM) and only fires on faces steeper than ~9-16 degrees, so gentle swells never turn into grey blotches.
  vec3 L = normalize(uSunWorld);
  vec3 nM = normalize(vWorldNormal);
  // Opus r2 M1: slope-gate the normal feeding the LIT tier, so single-slab Werner steps (<=8 deg) stop swinging the
  // whole ramp; piles, barchan and slip faces (>=12 deg) keep full Journey contrast. Ripples/grain still ride on top.
  float tiltK = smoothstep(0.006, 0.022, 1.0 - nM.y);
  vec3 nB = normalize(mix(vec3(0.0, 1.0, 0.0), nM, tiltK));
  vec3 nW = normalize(nB + sakyuPerturbW);
  float dcM = saturate(4.0 * dot(vec3(nM.x, nM.y * 0.3, nM.z), L));
  float dcF = saturate(4.0 * dot(vec3(nW.x, nW.y * 0.3, nW.z), L));
  vec3 sand = mix(mix(uSandMid, uEdgeMid, sakyuEdgeK), mix(uSandSun, uEdgeSun, sakyuEdgeK), smoothstep(0.35, 0.80, dcF));
  // Opus r3 S2: ripples also on sunward slopes 6-22 deg (barchan stoss, fence piles), where the lit ramp saturates
  float slopeR = smoothstep(0.0006, 0.0055, 1.0 - nM.y) * smoothstep(0.84, 0.90, nM.y);
  sand *= 1.0 + 0.20 * sakyuRippleH * slopeR; // r4 S1: linear +-20% so it survives sRGB encoding
  float slp = 1.0 - nM.y, aw = fwidth(slp); // Opus r8 S1: narrow gate with pixel-width AA
  sakyuShadeT = smoothstep(0.018 - aw, 0.028 + aw, slp) * (1.0 - smoothstep(0.10, 0.22, dcM));
  sand = mix(sand, mix(uSandShade, uSandDusk, smoothstep(0.0, 0.10, dcM)), sakyuShadeT);
  // Opus r1 M4: second-winter snow painted in the sand shader (irregular sheets, steep faces stay sand,
  // shaded snow takes the winter-sky blue-grey), lit by the same sun instead of flat unlit discs.
  if (uSnow > 0.001) {
    vec2 wp = vWorldPos.xz;
    // Opus r3 M1: broad drifts fixed in world space (no wind-following basis), windward (north-facing) faces, piles and
    // slip faces stay sand, drift edges break along the ripple troughs, 88% cap lets the grain show (r2's stretched
    // noise read as zebra bands).
    vec2 wr = mat2(0.82, -0.57, 0.57, 0.82) * wp;
    float sn = 0.62 * sakyuNoise(wr * vec2(0.085, 0.055) + 2.3) + 0.38 * sakyuNoise(wp * vec2(0.27, 0.19) + 7.9);
    float cover = sn - 2.2 * max(0.0, -nM.z) - 4.0 * (1.0 - nM.y);
    float sheet = smoothstep(0.62, 0.68, cover); // Opus r5 S1: measured 25-35% snow
    float trough = 1.0 - smoothstep(-0.35, 0.35, sakyuRippleH);
    float m = uSnow * 0.88 * mix(sheet * trough, sheet, smoothstep(0.70, 1.0, sheet));
    vec3 snow = mix(uSky, uSnowCol, smoothstep(0.05, 0.70, dcF));
    sand = mix(sand, snow, m);
  }
  material.diffuseColor = sand;
  material.specularStrength = 0.0;
}
`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>');

    // Journey combines rim and the water-like specular with max(), not addition.
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
{
  vec3 viewDir = normalize(vViewPosition);
  vec3 sunView = normalize(mat3(viewMatrix) * uSunWorld);
  float sunlit = saturate(dot(normal, sunView));
  float rim = pow(1.0 - saturate(dot(normal, viewDir)), 3.0) * uRimStrength * (1.0 - sakyuShadeT);
  vec3 halfV = normalize(viewDir + sunView);
  float oceanSpec = pow(saturate(dot(normal, halfV)), 72.0) * uSpecStrength * smoothstep(0.12, 0.55, sunlit);
  float cell = sakyuHash(floor(vWorldPos.xz * 18.0));
  float glintAngle = pow(saturate(dot(normal, halfV)), 240.0);
  float glitter = step(0.9982, cell) * step(0.64, sunlit) * step(0.78, glintAngle) * uGlitter;
  float sheen = max(max(rim, oceanSpec), glitter);
  // painted ramp colour is the lit colour; cast shadows darken it to 70% (no Lambert sum, no grey floor)
  outgoingLight = material.diffuseColor * mix(0.70, 1.0, getShadowMask());
  outgoingLight = min(outgoingLight + uSky * sheen, vec3(0.93));
}
#include <opaque_fragment>`);
  };
  return mat;
}

export function rippleVectorForWind(dir) {
  // Sand travels south (+z in the world) for S, east (+x) for E.
  return dir === 'E' ? [1, 0] : [0, 1];
}
