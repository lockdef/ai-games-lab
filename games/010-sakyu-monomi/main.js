// main.js — three.js renderer, interaction shell, QA states and deterministic record mode for 「砂丘物見」.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import PALETTE from './palette.js';
import { createSandMaterial, rippleVectorForWind } from './sand-material.js';
import {
  W, H, T, FENCE_LEN, newGame, restore, save, hash, legal, act, startSeason, stepSeason,
  cellsOf, shadowMap, total, idleDamage, ratingFor, scoreFor, step as coreStep, legalActions, observe,
} from './game-core.js';
import { informedPlacements, makePolicy, LEE } from './agents.mjs';
import { DuneAudio, fetchRetry } from './audio.js';
import { DuneFX } from './fx.js';

const qs = new URLSearchParams(location.search);
let seed = Math.max(1, parseInt(qs.get('seed') || '7', 10) || 7);
const REC = Math.max(0, parseInt(qs.get('record') || '0', 10) || 0);
const BOT = qs.get('bot') === '1' || REC > 0;
const canvas = document.getElementById('c');
const errBox = document.getElementById('err');
const ids = ['titleScreen','startBtn','notebookBtn','soundBtn','soundLabel','soundWaves','forecast','seasonName','windName','windArrow','strengthPips','targetLine','cue','toolTray','toolFenceH','toolFenceV','toolPlant','rotateBtn','undoBtn','goBtn','fenceCount','fenceCountV','plantCount','seasonControls','fastBtn','skipBtn','tallyPanel','tallyRows','tallyTotal','reflectLine','resultScreen','stamp','playerCups','idleCups','savedRatio','ruleLines','againBtn','newBtn','notebookScreen','closeNotebook','popLayer'];
const dom = Object.fromEntries(ids.map((id) => [id, document.getElementById(id)]));
function fail(e) { console.error(e); errBox.textContent = '読み込みエラー: ' + (e?.message || e); errBox.classList.remove('hidden'); }
window.addEventListener('error', (e) => fail(e.error || e.message));

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const cellX = (x) => x - W / 2 + 0.5;
const cellZ = (y) => y - H / 2 + 0.5;
const centerX = (A) => A.x + A.w / 2 - W / 2;
const centerZ = (A) => A.y + A.h / 2 - H / 2;
const keyOf = (x, y) => x + ',' + y;
function xorshift(seed0) {
  let s = seed0 >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

async function boot() {
  await Promise.all([
    document.fonts.load('60px KaiseiTokumin-ExtraBold', '砂丘物見優良可'),
    document.fonts.load('20px KleeOne-SemiBold', '風を待つ垣草砂丘ノート'),
    document.fonts.load('20px Fraunces', '0123456789'),
  ]).catch(() => {});

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  // Title sky (Opus r2 S4): deeper winter blue overhead (palette 空上 #6b95bd, Tottori photo k-means) into the hazy
  // horizon; fog stays winterSky so the horizon still melts. Play views look down and never show the sky.
  {
    // Opus r3 M2: anchored to the true horizon (equirect row = 0.5 - elevation/180), so the fogged far sea meets
    // winterSky and melts instead of leaving a seam: winterSky up to 0.5 deg, skyTop from 5.4 deg up.
    const c = document.createElement('canvas'); c.width = 1; c.height = 1024;
    const g2 = c.getContext('2d'), gr = g2.createLinearGradient(0, 0, 0, 1024);
    gr.addColorStop(0, PALETTE.skyTop); gr.addColorStop(0.47, PALETTE.skyTop); gr.addColorStop(0.497, PALETTE.winterSky); gr.addColorStop(1, PALETTE.winterSky);
    g2.fillStyle = gr; g2.fillRect(0, 0, 1, 1024);
    const skyTex = new THREE.CanvasTexture(c); skyTex.colorSpace = THREE.SRGBColorSpace; skyTex.mapping = THREE.EquirectangularReflectionMapping;
    scene.background = skyTex;
  }
  scene.fog = new THREE.Fog(PALETTE.winterSky, 80, 380);
  const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 600);
  scene.add(camera);

  const hemi = new THREE.HemisphereLight(new THREE.Color(PALETTE.paper), new THREE.Color(PALETTE.sandMid), 1.6);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff7f0, 3.4); // physical-units renderer: legacy 1.25 left props ~2.5x dark (Opus r0 M1)
  key.position.set(-26, 21, 29); // same 28-degree SW winter sun as the sand shader's uSunWorld
  key.castShadow = true;
  key.shadow.camera.left = -28; key.shadow.camera.right = 28; key.shadow.camera.top = 28; key.shadow.camera.bottom = -28;
  key.shadow.camera.near = 4; key.shadow.camera.far = 95; key.shadow.normalBias = 0.035; key.shadow.bias = -0.00025; key.shadow.radius = 2;
  scene.add(key, key.target);

  const qParam = (qs.get('q') || 'auto').toLowerCase();
  const quality = { tier: qParam === 'low' ? 'low' : 'high', auto: qParam !== 'high' && qParam !== 'low', frames: 0, acc: 0 };
  function applyQuality() {
    const low = quality.tier === 'low';
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, low ? 1.5 : 2));
    if (typeof hatchMat !== 'undefined') hatchMat.uniforms.uDpr.value = renderer.getPixelRatio();
    key.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
    if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
    if (sandMat?.userData?.uniforms) {
      sandMat.userData.uniforms.uGlitter.value = low ? 0 : 1;
      sandMat.userData.uniforms.uRippleStrength.value = 0.028;
    }
  }

  // --- sand heightfield: lattice-resampled Catmull-Rom surface, about 160 x 128 vertices ---
  const sandMat = createSandMaterial(THREE);
  sandMat.userData.uniforms.uEdgeHalf.value.set(W / 2 - 0.5, H / 2 - 0.5);
  // LOW tier (?q=low) uses a coarser heightfield: 152 x 90 vertices instead of 218 x 128; both include a 7-unit skirt past each side edge.
  const SK = 7; // 盤の外へ伸ばす裾（Opus r6 S3）
  const NX = quality.tier === 'low' && !quality.auto ? 152 : 218, NZ = quality.tier === 'low' && !quality.auto ? 90 : 128;
  const sandGeo = new THREE.BufferGeometry();
  const pos = new Float32Array(NX * NZ * 3), uv = new Float32Array(NX * NZ * 2);
  const indices = [];
  for (let iz = 0; iz < NZ; iz++) for (let ix = 0; ix < NX; ix++) {
    const vi = iz * NX + ix;
    const gx = -SK + ix / (NX - 1) * (W - 1 + 2 * SK), gy = iz / (NZ - 1) * (H - 1);
    pos[vi * 3] = gx - W / 2 + 0.5; pos[vi * 3 + 2] = gy - H / 2 + 0.5;
    uv[vi * 2] = ix / (NX - 1); uv[vi * 2 + 1] = iz / (NZ - 1);
    if (ix < NX - 1 && iz < NZ - 1) {
      const a = vi, b = vi + 1, c = vi + NX, d = vi + NX + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  sandGeo.setIndex(indices);
  sandGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  sandGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const sandMesh = new THREE.Mesh(sandGeo, sandMat);
  sandMesh.receiveShadow = true; sandMesh.castShadow = false; sandMesh.name = 'sand_heightfield';
  scene.add(sandMesh);

  const displaySlabs = new Float32Array(W * H);
  const prevSlabs = new Float32Array(W * H);
  const targetSlabs = new Float32Array(W * H);
  const tallyOverride = new Float32Array(W * H);
  let heightAlpha = 1, heightsDirty = true;
  function catmull(p0, p1, p2, p3, t) {
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
  }
  function sampleLattice(arr, gx, gy) {
    gx = clamp(gx, 0, W - 1.001); gy = clamp(gy, 0, H - 1.001);
    const x1 = Math.floor(gx), y1 = Math.floor(gy), tx = gx - x1, ty = gy - y1;
    const at = (x, y) => arr[clamp(y, 0, H - 1) * W + clamp(x, 0, W - 1)];
    const rows = [];
    for (let yy = y1 - 1; yy <= y1 + 2; yy++) rows.push(catmull(at(x1 - 1, yy), at(x1, yy), at(x1 + 1, yy), at(x1 + 2, yy), tx));
    return catmull(rows[0], rows[1], rows[2], rows[3], ty);
  }
  const rawSlabs = new Float32Array(W * H), blendTmp = new Float32Array(W * H), blendTmp2 = new Float32Array(W * H);
  function prepareDisplayHeights() {
    for (let i = 0; i < W * H; i++) rawSlabs[i] = lerp(prevSlabs[i], targetSlabs[i], heightAlpha);
    // Visual-only bicubic input smoothing: the integer Werner lattice stays authoritative,
    // while single-slab stochastic noise becomes grain-scale undulation rather than black pits.
    // three blend passes (centre 0.40 / 4-neighbour mean 0.60) so single-slab steps read as dune undulation, not dark worms
    let src = rawSlabs;
    for (let pass = 0; pass < 3; pass++) {
      const dst = pass % 2 === 0 ? (pass === 2 ? displaySlabs : blendTmp) : blendTmp2;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        let sum = 0, n = 0;
        for (const [ox, oy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
          const xx = x + ox, yy = y + oy;
          if (xx >= 0 && yy >= 0 && xx < W && yy < H) { sum += src[yy * W + xx]; n++; }
        }
        dst[i] = src[i] * 0.40 + (sum / Math.max(1, n)) * 0.60;
      }
      src = dst;
    }
    for (let i = 0; i < W * H; i++) if (tallyOverride[i] >= 0) displaySlabs[i] = tallyOverride[i];
  }
  function updateSandGeometry() {
    if (!heightsDirty) return;
    prepareDisplayHeights();
    const p = sandGeo.attributes.position.array;
    for (let iz = 0; iz < NZ; iz++) for (let ix = 0; ix < NX; ix++) {
      const vi = iz * NX + ix, gx = -SK + ix / (NX - 1) * (W - 1 + 2 * SK), gy = iz / (NZ - 1) * (H - 1);
      const out = gx < 0 ? -gx : Math.max(0, gx - (W - 1));
      let h = sampleLattice(displaySlabs, gx, gy);
      if (out > 0) { const s = gx < 0 ? 0 : 1, reach = 5 + 1.2 * Math.sin(gy * 0.43 + s * 2.1) + 0.8 * Math.sin(gy * 1.07 + s * 0.7), k = Math.max(0, 1 - out / reach); h *= k * k * (3 - 2 * k); }
      p[vi * 3 + 1] = Math.max(0, h) / 3;
    }
    sandGeo.attributes.position.needsUpdate = true;
    sandGeo.computeVertexNormals();
    heightsDirty = false;
  }
  function heightAtWorld(x, z) {
    // Fast bilinear lookup for props/particles; the terrain mesh itself uses the bicubic sampler.
    const gx = clamp(x + W / 2 - 0.5, 0, W - 1.001), gy = clamp(z + H / 2 - 0.5, 0, H - 1.001);
    const x0 = Math.floor(gx), y0 = Math.floor(gy), tx = gx - x0, ty = gy - y0;
    const x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1);
    const a = displaySlabs[y0 * W + x0], b = displaySlabs[y0 * W + x1], c = displaySlabs[y1 * W + x0], d = displaySlabs[y1 * W + x1];
    return Math.max(0, lerp(lerp(a, b, tx), lerp(c, d, tx), ty)) / 3;
  }

  // --- flat winter sky bands, two-step sea, moving surf lines ---
  // World beyond the board: the sea runs to the fogged horizon and the coastal plain is the same Journey sand (no void, no
  // tabletop edge). Fog follows the camera distance in updateCamera() (Opus r0 M2).
  const seaDeep = new THREE.Mesh(new THREE.PlaneGeometry(420, 223), new THREE.MeshBasicMaterial({ color: PALETTE.seaDeep, fog: true }));
  seaDeep.rotation.x = -Math.PI / 2; seaDeep.position.set(0, -0.09, -128.5); scene.add(seaDeep);
  // Near sea: one plane from the beach edge (z -15.3) to z -19.6 with a vertex-colour fade into the deep sea, no slab edge (Opus r1 M3).
  const seaNearGeo = new THREE.PlaneGeometry(420, 4.3, 1, 1);
  {
    const cS = new THREE.Color(PALETTE.sea), cD = new THREE.Color(PALETTE.seaDeep), pos = seaNearGeo.attributes.position, col = [];
    for (let i = 0; i < pos.count; i++) { const c = pos.getY(i) > 0 ? cD : cS; col.push(c.r, c.g, c.b); }
    seaNearGeo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }
  const seaNear = new THREE.Mesh(seaNearGeo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: true }));
  seaNear.rotation.x = -Math.PI / 2; seaNear.position.set(0, -0.055, -17.45); scene.add(seaNear);
  const plainMat = createSandMaterial(THREE, { sun: '#c49c63', mid: '#977049', ripple: 0.016 });
  const coastalPlain = new THREE.Mesh(new THREE.PlaneGeometry(420, 200.3, 1, 1), plainMat);
  coastalPlain.rotation.x = -Math.PI / 2; coastalPlain.position.set(0, -0.075, 84.85); coastalPlain.receiveShadow = true; scene.add(coastalPlain);

  // Surf (Opus r1 M3): one full-width plane; broken, wavering foam crests roll toward the beach plus one shore-wash line.
  // Replaces 5 ruler-straight bars that ended in open water on the 420-unit sea (-4 draw calls).
  const surfMat = new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uTime: { value: 0 }, uFoam: { value: new THREE.Color(PALETTE.snow) } }]),
    vertexShader: `varying vec2 vW;
#include <fog_pars_vertex>
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xz; vec4 mvPosition = viewMatrix * w; gl_Position = projectionMatrix * mvPosition;
#include <fog_vertex>
}`,
    fragmentShader: `uniform float uTime; uniform vec3 uFoam; varying vec2 vW;
#include <fog_pars_fragment>
float h21(vec2 p){ p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
void main(){
  float ph = (vW.y + 21.4) / 1.2 - uTime * 0.30 + 0.45 * sin(vW.x * 0.19 + uTime * 0.5);
  float k = floor(ph), f = fract(ph);
  float crest = smoothstep(0.0, 0.05, f) * (1.0 - smoothstep(0.07, 0.18, f));
  float broken = smoothstep(0.40, 0.62, vnoise(vec2(vW.x * 0.12 + k * 5.7, k * 1.9)));
  float a = crest * broken * smoothstep(-21.4, -17.5, vW.y) * 0.85;
  a = max(a, 0.75 * (1.0 - smoothstep(0.0, 0.22, abs(vW.y + 15.35 + 0.10 * sin(vW.x * 0.35 + uTime * 0.8)))));
  gl_FragColor = vec4(uFoam, a);
#include <fog_fragment>
}`,
    transparent: true, depthWrite: false, fog: true,
  });
  const surf = new THREE.Mesh(new THREE.PlaneGeometry(420, 6.5), surfMat);
  surf.rotation.x = -Math.PI / 2; surf.position.set(0, 0.02, -18.15); scene.add(surf);

  // --- pooled transients ---
  const fx = new DuneFX(THREE, scene);
  fx.setHeightSampler(heightAtWorld);

  // --- instanced bamboo fences ---
  const maxFencePoles = 6 * FENCE_LEN * 5;
  const poleGeo = new THREE.CylinderGeometry(0.045, 0.05, 1, 5, 1);
  const fenceMat = new THREE.MeshLambertMaterial({ color: PALETTE.bamboo });
  const fenceInst = new THREE.InstancedMesh(poleGeo, fenceMat, maxFencePoles);
  fenceInst.castShadow = true; fenceInst.receiveShadow = true; fenceInst.frustumCulled = false;
  scene.add(fenceInst);
  // ghost poles in ink (Opus r2 S1): bamboo on sun-lit sand vanished and the rail floated above the hatch
  const ghostFenceMat = new THREE.MeshBasicMaterial({ color: PALETTE.ink, transparent: true, opacity: 0.55, depthWrite: false });
  const ghostFenceInst = new THREE.InstancedMesh(poleGeo, ghostFenceMat, FENCE_LEN * 5);
  ghostFenceInst.frustumCulled = false; scene.add(ghostFenceInst);
  // ink top rail on the ghost fence: 0.045-radius poles vanish at 390 px, the rail keeps the fence line readable
  const ghostRail = new THREE.Mesh(new THREE.BoxGeometry(1, 0.14, 0.14), new THREE.MeshBasicMaterial({ color: PALETTE.ink, transparent: true, opacity: 0.8, depthWrite: false }));
  ghostRail.visible = false; ghostRail.frustumCulled = false; scene.add(ghostRail);
  const railGeo = new THREE.BoxGeometry(1, 0.045, 0.045);
  const railInst = new THREE.InstancedMesh(railGeo, fenceMat, 6 * FENCE_LEN * 2);
  railInst.castShadow = true; railInst.receiveShadow = true; railInst.frustumCulled = false;
  scene.add(railInst);

  // --- instanced grass blades, bending downwind in the vertex shader ---
  function bladeGeometry() {
    const g = new THREE.BufferGeometry();
    const verts = new Float32Array([
      -0.025, 0, 0, 0.025, 0, 0, 0, 0.46, 0,
      0, 0, -0.025, 0, 0, 0.025, 0, 0.42, 0,
    ]);
    g.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    g.setIndex([0, 1, 2, 3, 4, 5]); g.computeVertexNormals();
    return g;
  }
  const grassMat = new THREE.MeshLambertMaterial({ color: PALETTE.rakkyo, side: THREE.DoubleSide });
  grassMat.customProgramCacheKey = () => 'sakyu-grass-bend-v1';
  grassMat.userData.uniforms = { uWindGrass: { value: new THREE.Vector2(0, 1) }, uBend: { value: 0.34 } };
  grassMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, grassMat.userData.uniforms);
    shader.vertexShader = 'uniform vec2 uWindGrass;\nuniform float uBend;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
float bendAmt = position.y * position.y * 2.2;
transformed.x += uWindGrass.x * bendAmt * uBend;
transformed.z += uWindGrass.y * bendAmt * uBend;
`);
  };
  const maxGrass = 3 * 2 * 9 * (quality.tier === 'low' ? 4 : 7);
  const grassInst = new THREE.InstancedMesh(bladeGeometry(), grassMat, Math.max(1, maxGrass));
  grassInst.castShadow = true; grassInst.receiveShadow = true; grassInst.frustumCulled = false;
  scene.add(grassInst);
  const ghostGrassMat = new THREE.MeshBasicMaterial({ color: PALETTE.rakkyo, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
  const ghostGrassInst = new THREE.InstancedMesh(bladeGeometry(), ghostGrassMat, 9 * 5);
  ghostGrassInst.frustumCulled = false; scene.add(ghostGrassInst);

  // Ink line groups for lee-shadow hatching and exposed asset-cell marks.
  const inkMat = new THREE.LineBasicMaterial({ color: PALETTE.ink });
  // Lee-shadow patch (Opus r0 M5): draped quads with a screen-space 45-degree ink hatch (9 css-px period) plus a solid
  // ink outline ribbon on the patch boundary, one draw call; reads at 390 px where 1-px GL lines became a grey smudge.
  const hatchMat = new THREE.ShaderMaterial({
    uniforms: { uInk: { value: new THREE.Color(PALETTE.ink) }, uDpr: { value: 1 } },
    vertexShader: 'attribute float aSolid; varying float vSolid; void main(){ vSolid = aSolid; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uInk; uniform float uDpr; varying float vSolid; void main(){ float s = step(0.58, fract((gl_FragCoord.x + gl_FragCoord.y) / (9.0 * uDpr))); float a = mix(0.16 + 0.62 * s, 0.9, vSolid); gl_FragColor = vec4(uInk, a); }',
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const hatchLines = new THREE.Mesh(new THREE.BufferGeometry(), hatchMat);
  hatchLines.frustumCulled = false; hatchLines.renderOrder = 2; scene.add(hatchLines);
  const exposureLines = new THREE.LineSegments(new THREE.BufferGeometry(), inkMat);
  exposureLines.frustumCulled = false; scene.add(exposureLines);

  // Second-winter snow is painted in createSandMaterial (uSnow) on both sand materials (Opus r1 M4).

  // --- props: assets, pine windbreak, watchtower ---
  let assetGroup = null, pineGroup = null, towerGroup = null;
  const propMats = {
    wall: new THREE.MeshLambertMaterial({ color: PALETTE.wall }),
    roof: new THREE.MeshLambertMaterial({ color: PALETTE.roof, side: THREE.DoubleSide }),
    road: new THREE.MeshLambertMaterial({ color: PALETTE.road }),
    snow: new THREE.MeshLambertMaterial({ color: PALETTE.snow }),
    rakkyo: new THREE.MeshLambertMaterial({ color: PALETTE.rakkyo }),
    soil: new THREE.MeshLambertMaterial({ color: PALETTE.sandDusk }),
    pine: new THREE.MeshLambertMaterial({ color: PALETTE.pine }),
    ink: new THREE.MeshLambertMaterial({ color: PALETTE.ink }),
    bamboo: new THREE.MeshLambertMaterial({ color: PALETTE.bamboo }),
    yard: new THREE.MeshLambertMaterial({ color: '#b5a68a' }),
  };
  function box(w, h, d, mat, x, y, z) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; return m;
  }
  function roofGeometry(w, d, h) {
    const hw = w / 2, hd = d / 2;
    const v = [
      -hw, 0, -hd, hw, 0, -hd, hw, 0, hd, -hw, 0, hd,
      0, h, -hd, 0, h, hd,
    ];
    const idx = [0, 4, 1, 2, 5, 3, 3, 0, 4, 3, 4, 5, 1, 4, 2, 2, 4, 5, 0, 3, 1, 1, 3, 2];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(v), 3));
    g.setIndex(idx); const flatG = g.toNonIndexed(); flatG.computeVertexNormals(); return flatG; // unshared eave normals
  }
  function buildAssetProps() {
    if (assetGroup) scene.remove(assetGroup);
    assetGroup = new THREE.Group(); assetGroup.name = 'assets';
    for (const A of game.assets) {
      const cx = centerX(A), cz = centerZ(A);
      if (A.kind === 'field') {
        // Opus r2 S2: green rakkyo ridges on dark sandy soil (was one green plank); 6 ridges in one instanced call
        const base = box(A.w + 0.15, 0.08, A.h + 0.15, propMats.soil, cx, 0.04, cz); base.castShadow = false; assetGroup.add(base);
        const ridges = new THREE.InstancedMesh(new THREE.BoxGeometry(A.w - 0.3, 0.09, 0.24), propMats.rakkyo, 6);
        const rm = new THREE.Matrix4();
        for (let r = 0; r < 6; r++) { rm.makeTranslation(cx, 0.105, cz - A.h / 2 + 0.3 + r * (A.h - 0.6) / 5); ridges.setMatrixAt(r, rm); }
        ridges.castShadow = true; ridges.receiveShadow = true; assetGroup.add(ridges);
        // 畝ごとのらっきょうの葉（Opus r7 S1）: 1 draw call
        const per = Math.round((A.w - 0.6) / 0.32), rr = xorshift(seed + 907);
        const tuftMat = new THREE.MeshLambertMaterial({ color: PALETTE.rakkyo, emissive: new THREE.Color(PALETTE.rakkyo).multiplyScalar(0.3), side: THREE.DoubleSide });
        const tufts = new THREE.InstancedMesh(bladeGeometry(), tuftMat, 6 * per * 3);
        const tq = new THREE.Quaternion(), tv = new THREE.Vector3(), ts = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
        let ti = 0;
        for (let r = 0; r < 6; r++) {
          const rz = cz - A.h / 2 + 0.3 + r * (A.h - 0.6) / 5;
          for (let k = 0; k < per; k++) {
            const tx = cx - (A.w - 0.6) / 2 + k * 0.32 + (rr() - 0.5) * 0.08, tz = rz + (rr() - 0.5) * 0.06;
            for (let b = 0; b < 3; b++) {
              const sc = 0.5 + rr() * 0.25;
              tq.setFromAxisAngle(up, k * 2.1 + b * 2.09); tv.set(tx, 0.15, tz); ts.set(sc * 2.0, sc, sc * 2.0);
              rm.compose(tv, tq, ts); tufts.setMatrixAt(ti++, rm);
            }
          }
        }
        tufts.castShadow = true; tufts.receiveShadow = false; assetGroup.add(tufts);
      } else if (A.kind === 'road') {
        const road = box(A.w + 0.25, 0.07, A.h + 0.1, propMats.road, cx, 0.035, cz); road.castShadow = false; assetGroup.add(road);
        for (const side of [-1, 1]) {
          const line = box(A.w + 0.1, 0.025, 0.09, propMats.snow, cx, 0.085, cz + side * (A.h / 2 - 0.23));
          line.castShadow = false; assetGroup.add(line);
        }
        const nd = Math.max(3, Math.round(A.w / 1.2)), dash = new THREE.InstancedMesh(new THREE.BoxGeometry(0.5, 0.025, 0.08), propMats.snow, nd), dm = new THREE.Matrix4();
        for (let k = 0; k < nd; k++) { dm.makeTranslation(cx - (A.w - 1) / 2 + k * (A.w - 1) / (nd - 1), 0.085, cz); dash.setMatrixAt(k, dm); }
        assetGroup.add(dash);
      } else {
        const plate = box(A.w + 0.15, 0.06, A.h + 0.15, propMats.yard, cx, 0.03, cz); plate.castShadow = false; assetGroup.add(plate);
        const n = Math.max(2, Math.floor(A.w / 2.2));
        for (let k = 0; k < n; k++) {
          const x = cx - A.w / 2 + 0.85 + k * ((A.w - 1.7) / Math.max(1, n - 1));
          const z = cz + (k % 2 ? 0.38 : -0.34);
          const wall = box(1.28, 0.72, 0.92, propMats.wall, x, 0.38, z); assetGroup.add(wall);
          const roof = new THREE.Mesh(roofGeometry(1.55, 1.14, 0.52), propMats.roof);
          roof.position.set(x, 0.74, z); roof.castShadow = true; roof.receiveShadow = true; assetGroup.add(roof);
        }
      }
    }
    scene.add(assetGroup);
  }
  function buildPines() {
    if (pineGroup) scene.remove(pineGroup);
    pineGroup = new THREE.Group(); pineGroup.name = 'pine_windbreak';
    // Opus r0 S3: two offset, squashed icosahedron crowns per tree, 18 trees with jitter instead of 12 identical cones.
    // Opus r3 S3: Japanese black pines (クロマツ) - visible trunks, flat umbrella crown tiers leaning landward
    const trunkG = new THREE.CylinderGeometry(0.06, 0.1, 1.2, 5);
    const crownG = new THREE.IcosahedronGeometry(0.62, 0); crownG.scale(1.6, 0.3, 1.25);
    const N = 18;
    const trunkI = new THREE.InstancedMesh(trunkG, propMats.ink, N);
    const crownI = new THREE.InstancedMesh(crownG, propMats.pine, N * 2);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    const r = xorshift(seed + 551);
    for (let i = 0; i < N; i++) {
      const x = -18.7 + i * 2.2 + (r() - 0.5) * 0.8, z = 16.6 + (r() - 0.5) * 0.5, sc = 0.62 + r() * 0.3;
      s.set(sc, sc, sc);
      m.compose(new THREE.Vector3(x, 0.6 * sc, z), q, s); trunkI.setMatrixAt(i, m);
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * 3.1);
      m.compose(new THREE.Vector3(x, 1.15 * sc, z), q, s); crownI.setMatrixAt(i * 2, m);
      m.compose(new THREE.Vector3(x + 0.3 * sc, 1.42 * sc, z + 0.2 * sc), q, s.clone().multiplyScalar(0.7)); crownI.setMatrixAt(i * 2 + 1, m);
      q.identity();
    }
    trunkI.castShadow = crownI.castShadow = true; trunkI.receiveShadow = crownI.receiveShadow = true;
    pineGroup.add(trunkI, crownI); scene.add(pineGroup);
  }
  async function loadTower() {
    try {
      const loader = new GLTFLoader();
      const loadOne = async (path) => {
        const buf = await (await fetchRetry(path, 3)).arrayBuffer();
        return new Promise((res, rej) => loader.parse(buf, '', res, rej));
      };
      const [baseG, frameG] = await Promise.all([loadOne('models/base.glb'), loadOne('models/frame.glb')]);
      towerGroup = new THREE.Group(); towerGroup.name = 'watchtower';
      const colorFor = (n) => n.includes('stone') ? PALETTE.road : n.includes('iron') ? PALETTE.ink : n.includes('wood') || n.includes('plank') ? PALETTE.bamboo : PALETTE.wall;
      for (const src of [baseG.scene, frameG.scene]) {
        src.traverse((o) => {
          if (!o.isMesh) return;
          const mesh = new THREE.Mesh(o.geometry, new THREE.MeshLambertMaterial({ color: colorFor(o.material?.name || o.name) }));
          mesh.position.copy(o.position); mesh.quaternion.copy(o.quaternion); mesh.scale.copy(o.scale);
          mesh.castShadow = mesh.receiveShadow = true; towerGroup.add(mesh);
        });
      }
      // Frame sits on the plinth; a small ink cap makes the watch silhouette readable.
      // Opus r1 S1: read as a 櫓 (sea watch post), not a crate on a pedestal: low stone base, braced frame stretched
      // into open legs, a hipped roof on top. Sits on the board's NE sea rows (not placeable) so it stays in frame.
      const bambooHex = new THREE.Color(PALETTE.bamboo).getHexString();
      const frames = towerGroup.children.filter((o) => o.material?.color?.getHexString?.() === bambooHex);
      const bases = towerGroup.children.filter((o) => !frames.includes(o));
      const bb = new THREE.Box3(); bases.forEach((o) => bb.expandByObject(o));
      const baseY0 = isFinite(bb.min.y) ? bb.min.y : 0;
      bases.forEach((o) => { o.position.y = baseY0 + (o.position.y - baseY0) * 0.4; o.scale.y *= 0.4; });
      const bb2 = new THREE.Box3(); bases.forEach((o) => { o.updateMatrix(); bb2.expandByObject(o); });
      const topOfBase = isFinite(bb2.max.y) ? bb2.max.y : 0.35;
      const fb = new THREE.Box3(); frames.forEach((o) => fb.expandByObject(o));
      const fy0 = isFinite(fb.min.y) ? fb.min.y : 0;
      frames.forEach((o) => { o.position.y = topOfBase + (o.position.y - fy0) * 2.3; o.scale.y *= 2.3; o.updateMatrix(); });
      const fb2 = new THREE.Box3(); frames.forEach((o) => fb2.expandByObject(o));
      if (isFinite(fb2.max.y)) {
        const fw = fb2.max.x - fb2.min.x, fd = fb2.max.z - fb2.min.z;
        const roof = new THREE.Mesh(roofGeometry(fw * 1.3, fd * 1.3, fw * 0.45), propMats.roof);
        roof.position.set((fb2.min.x + fb2.max.x) / 2, fb2.max.y, (fb2.min.z + fb2.max.z) / 2);
        roof.castShadow = roof.receiveShadow = true; towerGroup.add(roof);
      }
      towerGroup.scale.setScalar(1.15);
      towerGroup.position.set(16.8, 0.0, -14.7);
      towerGroup.rotation.y = 0.25;
      scene.add(towerGroup);
    } catch (e) { console.warn('watchtower unavailable', e); }
  }

  // --- core/game state and visual state ---
  const audio = new DuneAudio(seed);
  let game = null, baselineDamage = 1, uiPhase = 'title', stateTime = 0;
  let selectedTool = 'fenceH', hoverCell = null, hoverAction = null, undoStack = [];
  let seasonTime = 0, seasonDuration = 5, fastForward = false, currentFlux = 0;
  let tally = null, resultData = null, pausedForShot = false;
  const fenceBase = new Map(), plantBirth = new Map(), fenceBirth = new Map();
  let visualClock = 0;
  let snowLevel = 0;
  function setSnow(v) { snowLevel = v; sandMat.userData.uniforms.uSnow.value = v; plainMat.userData.uniforms.uSnow.value = v; }

  function refreshTargetFromCore() {
    prevSlabs.set(targetSlabs);
    for (let i = 0; i < W * H; i++) targetSlabs[i] = game.h[i];
    heightAlpha = 0; heightsDirty = true;
  }
  function hardSetHeights() {
    for (let i = 0; i < W * H; i++) targetSlabs[i] = prevSlabs[i] = game.h[i];
    heightAlpha = 1; tallyOverride.fill(-1); heightsDirty = true;
  }
  function placementList() {
    const fences = [], plants = [];
    for (const p of game.placed) {
      if (p.type === 'plant') for (const c of cellsOf(p)) plants.push({ x: c[0], y: c[1], birth: plantBirth.get(keyOf(c[0], c[1])) || 0 });
      else for (const c of cellsOf(p)) fences.push({ x: c[0], y: c[1], type: p.type, birth: fenceBirth.get(keyOf(c[0], c[1])) || 0 });
    }
    return { fences, plants };
  }
  function updateInstancedProps() {
    const { fences, plants } = placementList();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    let pi = 0;
    for (const f of fences) {
      const key = keyOf(f.x, f.y);
      if (!fenceBase.has(key)) fenceBase.set(key, heightAtWorld(cellX(f.x), cellZ(f.y)));
      const base = fenceBase.get(key), surface = heightAtWorld(cellX(f.x), cellZ(f.y));
      const top = base + 1.08, len = clamp(top - surface, 0.10, 1.12);
      const age = visualClock - f.birth, pop = age < 0.12 ? 1 + Math.sin((age / 0.12) * Math.PI) * 0.22 : 1;
      for (let k = 0; k < 5 && pi < maxFencePoles; k++) {
        const off = -0.38 + k * 0.19;
        const x = cellX(f.x) + (f.type === 'fenceH' ? off : 0), z = cellZ(f.y) + (f.type === 'fenceV' ? off : 0);
        sc.set(pop, len * pop, pop);
        m.compose(new THREE.Vector3(x, surface + len / 2, z), q, sc);
        fenceInst.setMatrixAt(pi++, m);
      }
    }
    fenceInst.count = pi; fenceInst.instanceMatrix.needsUpdate = true;
    let ri = 0;
    const qv = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    for (const f of fences) {
      const surface = heightAtWorld(cellX(f.x), cellZ(f.y));
      const base = fenceBase.get(keyOf(f.x, f.y)) ?? surface;
      const len = clamp(base + 1.08 - surface, 0.10, 1.12);
      for (const frac of [0.38, 0.78]) {
        if (len < frac || ri >= 6 * FENCE_LEN * 2) continue;
        const qq = f.type === 'fenceV' ? qv : q;
        sc.set(0.92, 1, 1);
        m.compose(new THREE.Vector3(cellX(f.x), surface + len * frac, cellZ(f.y)), qq, sc);
        railInst.setMatrixAt(ri++, m);
      }
    }
    railInst.count = ri; railInst.instanceMatrix.needsUpdate = true;

    const perCell = quality.tier === 'low' ? 4 : 7;
    let gi = 0;
    for (const p of plants) {
      const rr = xorshift(seed * 31 + p.x * 101 + p.y * 17);
      for (let k = 0; k < perCell && gi < grassInst.instanceMatrix.count; k++) {
        const ox = (rr() - 0.5) * 0.62, oz = (rr() - 0.5) * 0.62;
        const x = cellX(p.x) + ox, z = cellZ(p.y) + oz;
        const surface = heightAtWorld(x, z), scale = 0.75 + rr() * 0.55;
        sc.set(scale, scale, scale);
        m.compose(new THREE.Vector3(x, surface, z), q, sc);
        grassInst.setMatrixAt(gi++, m);
      }
    }
    grassInst.count = gi; grassInst.instanceMatrix.needsUpdate = true;
  }
  function noteBirths(action) {
    for (const [x, y] of cellsOf(action)) {
      if (action.type === 'plant') plantBirth.set(keyOf(x, y), visualClock);
      else { fenceBirth.set(keyOf(x, y), visualClock); if (!fenceBase.has(keyOf(x, y))) fenceBase.set(keyOf(x, y), heightAtWorld(cellX(x), cellZ(y))); }
    }
  }

  function lineGeometryForCells(cells, mode) {
    if (mode === 'hatch') return hatchGeometryForCells(cells);
    const verts = [];
    const push = (a, b) => verts.push(a.x, a.y, a.z, b.x, b.y, b.z);
    for (const [x, y] of cells) {
      const cx = cellX(x), cz = cellZ(y);
      const pt = (ox, oz) => new THREE.Vector3(cx + ox, heightAtWorld(cx + ox, cz + oz) + 0.16, cz + oz);
      const a = pt(0, -0.13), b = pt(0.13, 0), c = pt(0, 0.13), d = pt(-0.13, 0);
      push(a, b); push(b, c); push(c, d); push(d, a);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(verts), 3));
    return g;
  }
  function hatchGeometryForCells(cells) {
    const pos = [], solid = [], set = new Set(cells.map(([x, y]) => keyOf(x, y)));
    const hp = (wx, wz) => [wx, heightAtWorld(wx, wz) + 0.05, wz];
    const quad = (a, b, c, d, sv) => { for (const v of [a, b, c, a, c, d]) { pos.push(...v); solid.push(sv); } };
    for (const [x, y] of cells) {
      const x0 = cellX(x) - 0.5, z0 = cellZ(y) - 0.5;
      for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) { // 2x2 per cell so the patch drapes over the dune
        const ax = x0 + i * 0.5, az = z0 + j * 0.5;
        quad(hp(ax, az), hp(ax, az + 0.5), hp(ax + 0.5, az + 0.5), hp(ax + 0.5, az), 0);
      }
      const r = 0.07, edges = [[0, -1], [0, 1], [-1, 0], [1, 0]];
      for (const [ex, ey] of edges) {
        if (set.has(keyOf(x + ex, y + ey))) continue;
        if (ey !== 0) { const z = ey < 0 ? z0 : z0 + 1, zi = ey < 0 ? z + r : z - r; quad(hp(x0, z), hp(x0, zi), hp(x0 + 1, zi), hp(x0 + 1, z), 1); }
        else { const xx = ex < 0 ? x0 : x0 + 1, xi = ex < 0 ? xx + r : xx - r; quad(hp(xx, z0), hp(xx, z0 + 1), hp(xi, z0 + 1), hp(xi, z0), 1); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('aSolid', new THREE.BufferAttribute(new Float32Array(solid), 1));
    return g;
  }
  function replaceLines(mesh, cells, mode) {
    mesh.geometry.dispose();
    mesh.geometry = lineGeometryForCells(cells, mode);
    mesh.visible = cells.length > 0;
  }
  function currentShadow(dir = game.seasons[game.season]?.dir || 'S') { return shadowMap(game, dir); }
  function shadowAfterAction(action, dir) {
    const before = currentShadow(dir);
    const changed = [];
    if (action.type !== 'plant') {
      const old = [];
      for (const [x, y] of cellsOf(action)) { const i = y * W + x; old.push([i, game.t[i]]); game.t[i] = T.T_FENCE; }
      const after = shadowMap(game, dir);
      for (const [i, tt] of old) game.t[i] = tt;
      return { before, after };
    }
    return { before, after: before };
  }
  function updateExposure(sh) {
    const exposed = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (game.asset[i] && !sh[i]) exposed.push([x, y]);
    }
    replaceLines(exposureLines, exposed, 'exposure');
    exposureLines.visible = uiPhase === 'plan' && exposed.length > 0;
  }
  function clampAction(type, cx, cy) {
    const a = { type, x: cx, y: cy };
    if (type === 'fenceH') { a.x = clamp(a.x, 0, W - FENCE_LEN); a.y = clamp(a.y, 3, H - 1); }
    if (type === 'fenceV') { a.x = clamp(a.x, 0, W - 1); a.y = clamp(a.y, 3, H - FENCE_LEN); }
    if (type === 'plant') { a.x = clamp(a.x, 1, W - 2); a.y = clamp(a.y, 4, H - 2); }
    return a;
  }
  function updateGhost() {
    ghostFenceInst.count = 0; ghostGrassInst.count = 0; hatchLines.visible = false; ghostRail.visible = false;
    ghostFenceInst.instanceMatrix.needsUpdate = ghostGrassInst.instanceMatrix.needsUpdate = true;
    if (uiPhase !== 'plan' || !hoverCell) { updateExposure(currentShadow()); return; }
    const action = clampAction(selectedTool, hoverCell.x, hoverCell.y);
    hoverAction = action;
    const ok = legal(game, action);
    const dir = game.seasons[game.season]?.dir || 'S';
    if (!ok) { updateExposure(currentShadow(dir)); return; }
    const zero = new THREE.Matrix4().makeScale(0, 0, 0), m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(1, 1, 1);
    if (action.type !== 'plant') {
      let n = 0;
      for (const [x, y] of cellsOf(action)) for (let k = 0; k < 5; k++) {
        const off = -0.38 + k * 0.19;
        const wx = cellX(x) + (action.type === 'fenceH' ? off : 0), wz = cellZ(y) + (action.type === 'fenceV' ? off : 0);
        const len = 1.08, surface = heightAtWorld(wx, wz);
        sc.set(1, len, 1); m.compose(new THREE.Vector3(wx, surface + len / 2, wz), q, sc);
        ghostFenceInst.setMatrixAt(n++, m);
      }
      for (; n < FENCE_LEN * 5; n++) ghostFenceInst.setMatrixAt(n, zero);
      ghostFenceInst.count = FENCE_LEN * 5; ghostFenceInst.instanceMatrix.needsUpdate = true;
      {
        const cs = cellsOf(action), a0 = cs[0], a1 = cs[cs.length - 1];
        const mx = (cellX(a0[0]) + cellX(a1[0])) / 2, mz = (cellZ(a0[1]) + cellZ(a1[1])) / 2;
        const top = Math.max(...cs.map(([x, y]) => heightAtWorld(cellX(x), cellZ(y)))) + 1.08;
        ghostRail.position.set(mx, top, mz);
        ghostRail.scale.set(action.type === 'fenceH' ? FENCE_LEN : 1, 1, action.type === 'fenceV' ? FENCE_LEN : 1);
        ghostRail.visible = true;
      }
      const { before, after } = shadowAfterAction(action, dir);
      const newly = [];
      for (let y = 3; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!before[i] && after[i]) newly.push([x, y]);
      }
      replaceLines(hatchLines, newly, 'hatch');
      updateExposure(after);
    } else {
      let n = 0;
      for (const [x, y] of cellsOf(action)) {
        const rr = xorshift(x * 71 + y * 19);
        for (let k = 0; k < 5; k++) {
          const wx = cellX(x) + (rr() - 0.5) * 0.6, wz = cellZ(y) + (rr() - 0.5) * 0.6;
          sc.set(1, 1, 1); m.compose(new THREE.Vector3(wx, heightAtWorld(wx, wz), wz), q, sc);
          ghostGrassInst.setMatrixAt(n++, m);
        }
      }
      ghostGrassInst.count = n; ghostGrassInst.instanceMatrix.needsUpdate = true;
      updateExposure(currentShadow(dir));
    }
  }

  function seasonLabel(si = game.season) {
    return ['冬 一の風', '春の風', '冬 二の風'][si] || '冬 二の風';
  }
  function windLabel(si = game.season) {
    const s = game.seasons[si]; if (!s) return '';
    return s.dir === 'S' ? '北の季節風 強' : '西風 中';
  }
  function updateHud() {
    if (!game) return;
    // during the tally the forecast card keeps showing the season being counted, not the next one (Opus r0 M3b)
    const si = uiPhase === 'tally' && tally ? tally.detail.season : game.season;
    dom.seasonName.textContent = seasonLabel(si);
    dom.windName.textContent = windLabel(si);
    const s = game.seasons[si];
    const pips = s ? (s.dir === 'S' ? 3 : 2) : 0;
    [...dom.strengthPips.children].forEach((el, i) => el.classList.toggle('off', i >= pips));
    dom.windArrow.style.transform = `rotate(${s?.dir === 'E' ? 90 : 0}deg)`;
    dom.fenceCount.textContent = dom.fenceCountV.textContent = `残り ${game.budget.fence}`;
    dom.plantCount.textContent = `残り ${game.budget.plant}`;
    dom.toolFenceH.classList.toggle('selected', selectedTool === 'fenceH');
    dom.toolFenceV.classList.toggle('selected', selectedTool === 'fenceV');
    dom.toolPlant.classList.toggle('selected', selectedTool === 'plant');
    const target = Math.floor(0.5 * baselineDamage);
    const spent = uiPhase === 'tally' && tally ? total(game) - tally.detail.total + (tally.counted || 0) : total(game);
    dom.targetLine.textContent = `あと${Math.max(0, target - spent)}杯までなら優`;
    dom.fastBtn.classList.toggle('on', fastForward);
    dom.soundLabel.textContent = audio.muted ? '音 なし' : '音 あり';
    dom.soundWaves.style.opacity = audio.muted ? '0.15' : '1';
  }
  function setVisiblePhase() {
    dom.titleScreen.classList.toggle('hidden', uiPhase !== 'title');
    dom.forecast.classList.toggle('hidden', !['plan', 'season', 'tally'].includes(uiPhase));
    dom.toolTray.classList.toggle('hidden', uiPhase !== 'plan');
    dom.seasonControls.classList.toggle('hidden', uiPhase !== 'season');
    dom.tallyPanel.classList.toggle('hidden', uiPhase !== 'tally');
    dom.resultScreen.classList.toggle('hidden', uiPhase !== 'result');
    dom.notebookScreen.classList.toggle('hidden', uiPhase !== 'notebook');
    dom.cue.classList.toggle('hidden', uiPhase !== 'plan');
    if (uiPhase === 'plan') {
      const touch = matchMedia('(pointer: coarse)').matches, verb = touch ? 'タップ' : 'クリック';
      dom.cue.textContent = touch
        ? (selectedTool === 'plant' ? 'タップで下見、もう一度タップで植える' : 'タップで下見、もう一度タップで置く')
        : (selectedTool === 'plant' ? `${verb}で草を植える` : `${verb}で垣を置く`);
      if (game.season === 0 && !touch && selectedTool !== 'plant') dom.cue.textContent += ' / Rで向き';
    }
    updateHud();
  }
  function enterPhase(name) {
    uiPhase = name; stateTime = 0;
    audio.scene(name === 'season' ? 'season' : name === 'tally' ? 'tally' : name === 'result' ? 'result' : name === 'notebook' ? 'notebook' : name === 'title' ? 'title' : 'plan');
    if (name !== 'tally') tallyOverride.fill(-1);
    if (name !== 'plan') { hoverCell = null; updateGhost(); }
    setVisiblePhase();
  }

  function chooseReflection(detail) {
    const placed = game.placed.filter((p) => p.season === detail.season);
    const parallel = placed.some((p) => (detail.dir === 'S' && p.type === 'fenceV') || (detail.dir === 'E' && p.type === 'fenceH'));
    const targetA = game.barchan ? game.assets[game.barchan.target] : null;
    const targetHit = targetA && detail.per[targetA.id]?.amount > 0;
    const st = detail.stats || {};
    if ((st.shadowDeposits || 0) > 18 && (st.fenceTraps || 0) > 2) return '垣のすぐ風下に砂がたまった（風下の影）';
    if (targetHit) return '三日月の角が先に畑へ届いた';
    if ((st.plantTraps || 0) > 8) return '草が風上斜面の砂を止めた';
    if (parallel && detail.total > 0) return '風に平行な垣は役に立たなかった';
    if (detail.total === 0) return '家も畑も道も無事だった';
    return '砂は風上から移ってきた';
  }
  function enterTally() {
    const detail = game.finished;
    tally = { detail, time: 0, duration: 2.7, shovels: 0, popDone: false, reflect: chooseReflection(detail) };
    dom.reflectLine.textContent = '';
    dom.tallyRows.innerHTML = detail.per.map((p, i) => `<div class="tallyRow"><span>${p.kind === 'field' ? 'らっきょう畑' : p.kind === 'house' ? '集落' : '道'}</span><b class="num" data-tally="${i}">0杯</b></div>`).join('');
    dom.tallyTotal.textContent = '0杯';
    enterPhase('tally');
    updateTallyOverrides(0);
  }
  function updateTallyOverrides(progress) {
    tallyOverride.fill(-1);
    if (!tally) return;
    for (const per of tally.detail.per) {
      const left = 1 - progress;
      for (const [x, y, amount] of per.cells) tallyOverride[y * W + x] = amount * left;
    }
    heightsDirty = true;
  }
  function updateTally(dt) {
    if (!tally) return;
    tally.time += dt;
    const u = clamp(tally.time / tally.duration, 0, 1);
    updateTallyOverrides(u);
    let counted = 0;
    tally.detail.per.forEach((p, i) => {
      const n = Math.round(p.amount * u);
      counted += n;
      const el = dom.tallyRows.querySelector(`[data-tally="${i}"]`); if (el) el.textContent = `${n}杯`;
    });
    dom.tallyTotal.textContent = `${counted}杯`;
    if (counted !== tally.counted) { tally.counted = counted; updateHud(); }
    const shovelStep = Math.floor(u * 8);
    if (shovelStep > tally.shovels && u < 1) {
      tally.shovels = shovelStep;
      audio.play('shovel');
      fx.punch(0.025, 0.035, 0.025);
    }
    if (u >= 1 && !tally.popDone) {
      tally.popDone = true;
      const biggest = tally.detail.per.reduce((a, b) => b.amount > a.amount ? b : a, tally.detail.per[0]);
      if (biggest.amount > 0) {
        fx.punch(biggest.amount >= 5 ? 0.16 : 0.04, biggest.amount >= 5 ? 0.08 : 0.04, 0.12);
        const A = game.assets[biggest.kind === 'field' ? 0 : biggest.kind === 'house' ? 1 : 2] || game.assets[0];
        const v = worldToScreen(centerX(A), 0.6, centerZ(A));
        fx.popup(dom.popLayer, `砂かき ${biggest.amount}杯`, v.x / innerWidth, v.y / innerHeight, 'big');
      }
      dom.reflectLine.textContent = tally.reflect;
    }
    if (tally.time > tally.duration + 1.05) {
      const done = game.phase === 'done';
      tally = null; tallyOverride.fill(-1); heightsDirty = true;
      if (done) showResult(); else enterPhase('plan');
    }
  }
  function ruleLines() {
    const lines = [];
    let upwind = 0, downwind = 0, far = 0, near = 0, perp = 0, parallel = 0, plants = game.placed.filter((p) => p.type === 'plant').length;
    for (const p of game.placed.filter((p) => p.type !== 'plant')) {
      const dir = game.seasons[p.season]?.dir || 'S';
      for (const A of game.assets) {
        const cx = p.type === 'fenceH' ? p.x + FENCE_LEN / 2 : p.x, cy = p.type === 'fenceV' ? p.y + FENCE_LEN / 2 : p.y;
        const ax = A.x + A.w / 2, ay = A.y + A.h / 2;
        const isPerp = dir === 'S' ? p.type === 'fenceH' : p.type === 'fenceV';
        if (isPerp) perp++; else parallel++;
        if (dir === 'S' ? cy < ay : cx < ax) upwind++; else downwind++;
        const dist = dir === 'S' ? ay - cy : ax - cx;
        if (isPerp && dist >= LEE + 1) far++; if (isPerp && dist < LEE) near++;
        break;
      }
    }
    lines.push({ used: upwind > downwind, text: '風上から来る' });
    lines.push({ used: far > 0 && near === 0, text: '風下の影' });
    lines.push({ used: perp > parallel, text: '垣は風に直角' });
    lines.push({ used: plants > 0, text: '草が砂を止める' });
    return lines;
  }
  function showResult() {
    const player = total(game), idle = baselineDamage, rating = ratingFor(player, idle);
    const ratio = Math.max(0, Math.round(scoreFor(player, idle) * 10));
    const lost = rating === '可' || rating === '不可';
    resultData = { player, idle, rating, ratio, win: !lost };
    dom.stamp.textContent = rating;
    dom.stamp.classList.toggle('loss', lost); dom.stamp.classList.toggle('two', rating.length > 1);
    dom.playerCups.textContent = `${player}杯`;
    dom.idleCups.textContent = `${idle}杯`;
    dom.savedRatio.textContent = `${ratio}割`;
    dom.ruleLines.innerHTML = ruleLines().map((l) => `<div class="${l.used ? 'used' : ''}">${l.text}</div>`).join('');
    enterPhase('result');
    audio.play(lost ? 'result_bad' : 'result_good');
  }

  function resetRun(newSeed = seed, toTitle = false) {
    seed = Math.max(1, newSeed >>> 0 || 1);
    game = newGame(seed);
    baselineDamage = idleDamage(seed);
    undoStack = []; fenceBase.clear(); plantBirth.clear(); fenceBirth.clear();
    tally = null; resultData = null; currentFlux = 0; fastForward = false;
    audio.rngState = ((seed * 2654435761) >>> 0) || 1;
    fx.reset(seed); hardSetHeights(); updateSandGeometry(); buildAssetProps(); buildPines(); setSnow(0);
    updateInstancedProps(); hoverCell = null; updateGhost();
    enterPhase(toTitle ? 'title' : 'plan');
    return observe(game);
  }

  function placeAction(action, silent = false) {
    if (!legal(game, action)) return false;
    undoStack.push(save(game));
    if (act(game, action)) {
      noteBirths(action); visualClock += 0.001;
      updateInstancedProps(); updateGhost(); updateHud();
      if (!silent) {
        audio.play(action.type === 'plant' ? 'plant' : 'fence');
        if (action.type !== 'plant') audio.play('pencil');
        const cells = cellsOf(action), mid = cells[Math.floor(cells.length / 2)];
        fx.spawnPlacement(cellX(mid[0]), cellZ(mid[1]));
      }
      return true;
    }
    undoStack.pop(); return false;
  }
  function undo() {
    if (uiPhase !== 'plan' || !undoStack.length) return;
    game = restore(undoStack.pop());
    hardSetHeights(); updateSandGeometry(); updateInstancedProps(); updateGhost(); updateHud(); audio.play('pencil');
  }
  function rotateTool() {
    if (uiPhase !== 'plan') return;
    if (selectedTool === 'plant') selectedTool = 'fenceH';
    else selectedTool = selectedTool === 'fenceH' ? 'fenceV' : 'fenceH';
    audio.play('rotate'); updateGhost(); updateHud();
  }
  function beginSeason() {
    if (uiPhase !== 'plan' || game.phase !== 'plan') return false;
    undoStack = [];
    startSeason(game);
    if (game.phase === 'season') { stepSeason(game); refreshTargetFromCore(); heightAlpha = 0; }
    seasonTime = 0; seasonDuration = 5; fastForward = false; currentFlux = 0;
    prevSlabs.set(targetSlabs); heightAlpha = 1;
    enterPhase('season');
    audio.play('clapper'); audio.play('gust');
    return true;
  }
  function simulateSeasonFrame(dt) {
    const S = game.seasons[game.season]; if (!S || game.phase !== 'season') return;
    const speed = fastForward ? 2 : 1;
    seasonTime += dt * speed;
    const progress = clamp(seasonTime / seasonDuration, 0, 1);
    const should = Math.min(S.sweeps, Math.floor(progress * S.sweeps + 1e-6));
    while (game.phase === 'season' && game.sweep < should) {
      const st = stepSeason(game);
      refreshTargetFromCore();
      if (st) {
        currentFlux = clamp(st.eroded / (W * H) * 9, 0, 1);
        const sprays = st.sprays.slice(0, 10);
        for (const [x, y] of sprays) fx.spawnSpray(cellX(x), cellZ(y), st.dir, quality.tier === 'low' ? 1 : 3, game.h[y * W + x] > 4);
        for (const sl of st.slumps.slice(0, 6)) {
          fx.spawnPuff(cellX(sl[2]), cellZ(sl[3]), st.slumpCount > 30);
          if (st.slumpCount > 15) audio.play('slump');
        }
      }
    }
    const sweepSeconds = seasonDuration / Math.max(1, S.sweeps);
    heightAlpha = clamp(heightAlpha + dt * speed / sweepSeconds, 0, 1);
    heightsDirty = true;
    if (game.phase !== 'season') { currentFlux = 0; enterTally(); }
  }
  function skipSeason() {
    if (uiPhase !== 'season') return;
    while (game.phase === 'season') stepSeason(game);
    refreshTargetFromCore(); heightAlpha = 1; fx.clearTransients(); enterTally();
  }

  // Camera, orbit and zoom.
  const cam = { az: 0, zoom: 1, drag: null, pinch: 0 };
  const portrait = () => (camera.aspect || 1) < 0.8;
  function fitDistance() {
    const aspect = camera.aspect || 1;
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    // portrait: fit the board width tightly and look down steeper, so the board fills the phone (Opus r0 M2)
    const need = portrait() ? (W + 1) / (2 * Math.tan(hfov / 2)) * 1.03 : (W + 5) / (2 * Math.tan(hfov / 2)) * 1.16;
    return clamp(Math.max(50, need), 50, 195);
  }
  // Title: a low vista over lit slip faces toward the sea; lerps to the play camera in 0.3 s (Opus r0 S4).
  let vistaW = 1, resultW = 0;
  // Opus r1 S2: ~95 degrees off the SW sun so NE faces read dark and SW faces lit (front-lit vista was a flat plane).
  const VISTA_POS = new THREE.Vector3(24, 9, 22), VISTA_LOOK = new THREE.Vector3(2, 0, -14), VISTA_LOOK_P = new THREE.Vector3(10, 0, -12);
  const _pp = new THREE.Vector3(), _pl = new THREE.Vector3();
  function updateCamera() {
    const d = fitDistance() * cam.zoom;
    const horiz = d * (portrait() ? 0.52 : 0.8), x = Math.sin(cam.az) * horiz, z = Math.cos(cam.az) * horiz;
    const y = d * (portrait() ? 0.86 : 0.60);
    const sv = fx.shakeVertical * fx.shakeVertical, sh = fx.shake * fx.shake;
    const t = visualClock;
    const e = vistaW * vistaW * (3 - 2 * vistaW);
    _pp.set(x, y, z).lerp(VISTA_POS, e); _pl.set(0, 0.05, portrait() ? -1.8 : 0.8).lerp(portrait() ? VISTA_LOOK_P : VISTA_LOOK, e); // desktop: tray no longer covers the near rows (r3 S4)
    _pl.z -= 33 * resultW * resultW * (3 - 2 * resultW); // phone result: tilt up so the board sits under the card (r3 S1)
    camera.position.set(_pp.x + Math.sin(t * 37) * sh * 0.22, _pp.y + Math.sin(t * 47) * sv * 0.24, _pp.z + Math.cos(t * 31) * sh * 0.18);
    camera.lookAt(_pl);
    scene.fog.near = lerp(d * 1.15, 40, e); scene.fog.far = lerp(d * 2.3, 140, e);
  }
  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); updateCamera();
  }
  applyQuality(); resize(); addEventListener('resize', resize);

  function pointerCell(e) {
    const r = canvas.getBoundingClientRect();
    const nx = ((e.clientX - r.left) / r.width) * 2 - 1, ny = -((e.clientY - r.top) / r.height) * 2 + 1;
    const ray = new THREE.Raycaster(); ray.setFromCamera(new THREE.Vector2(nx, ny), camera);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const p = new THREE.Vector3();
    if (!ray.ray.intersectPlane(plane, p)) return null;
    const x = Math.floor(p.x + W / 2), y = Math.floor(p.z + H / 2);
    if (x < 0 || y < 3 || x >= W || y >= H) return null;
    return { x, y };
  }
  const activePointers = new Map();
  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock(); canvas.setPointerCapture?.(e.pointerId);
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY, moved: 0 });
    if (activePointers.size === 2) rotateTool();
  });
  canvas.addEventListener('pointermove', (e) => {
    const rec = activePointers.get(e.pointerId);
    if (rec) {
      const dx = e.movementX || 0, dy = e.movementY || 0;
      rec.moved += Math.abs(dx) + Math.abs(dy);
      if (rec.moved > 8 && activePointers.size === 1) cam.az = clamp(cam.az - dx * 0.0022, -0.18, 0.18);
    } else if (uiPhase === 'plan') {
      hoverCell = pointerCell(e); updateGhost();
    }
  });
  canvas.addEventListener('pointerup', (e) => {
    const rec = activePointers.get(e.pointerId); activePointers.delete(e.pointerId);
    if (uiPhase === 'plan' && rec && rec.moved <= 8 && activePointers.size === 0) {
      // タッチは1回目で下見（風下ハッチ）、同じ場所をもう一度で置く（Opus r7 M1）
      const c = pointerCell(e); if (!c) return;
      const a = clampAction(selectedTool, c.x, c.y);
      const same = hoverCell && hoverAction && hoverAction.type === a.type && hoverAction.x === a.x && hoverAction.y === a.y && legal(game, a);
      if (e.pointerType !== 'mouse' && !same) { hoverCell = c; updateGhost(); audio.play('pencil'); return; }
      hoverCell = c; updateGhost(); placeAction(a);
    }
  });
  canvas.addEventListener('pointercancel', (e) => activePointers.delete(e.pointerId));
  canvas.addEventListener('contextmenu', (e) => { e.preventDefault(); rotateTool(); });
  canvas.addEventListener('wheel', (e) => { e.preventDefault(); cam.zoom = clamp(cam.zoom * (e.deltaY > 0 ? 1.06 : 0.94), 0.82, 1.28); }, { passive: false });

  function bindClick(el, fn) { el.addEventListener('click', (e) => { e.stopPropagation(); audio.unlock(); fn(e); }); }
  bindClick(dom.startBtn, () => { audio.play('pencil'); enterPhase('plan'); });
  bindClick(dom.notebookBtn, () => { audio.play('pencil'); enterPhase('notebook'); });
  bindClick(dom.closeNotebook, () => { audio.play('pencil'); enterPhase(game.phase === 'done' ? 'result' : 'plan'); });
  bindClick(dom.soundBtn, () => { audio.toggleMute(); audio.play('pencil'); updateHud(); });
  bindClick(dom.toolFenceH, () => { selectedTool = 'fenceH'; audio.play('pencil'); updateGhost(); updateHud(); });
  bindClick(dom.toolFenceV, () => { selectedTool = 'fenceV'; audio.play('pencil'); updateGhost(); updateHud(); });
  bindClick(dom.toolPlant, () => { selectedTool = 'plant'; audio.play('pencil'); updateGhost(); updateHud(); });
  bindClick(dom.rotateBtn, rotateTool);
  bindClick(dom.undoBtn, undo);
  bindClick(dom.goBtn, () => { audio.play('pencil'); beginSeason(); });
  bindClick(dom.fastBtn, () => { fastForward = !fastForward; audio.play('pencil'); updateHud(); });
  bindClick(dom.skipBtn, () => { audio.play('pencil'); skipSeason(); });
  bindClick(dom.againBtn, () => { audio.play('pencil'); resetRun(seed, false); });
  bindClick(dom.newBtn, () => { audio.play('pencil'); resetRun((seed * 1664525 + 1013904223) >>> 0, false); });
  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    audio.unlock();
    if (e.code === 'KeyR') {
      if (uiPhase === 'result') resetRun(seed, false); else rotateTool();
    } else if (e.code === 'KeyZ') undo();
    else if (e.code === 'Space' || e.code === 'Enter') {
      if (uiPhase === 'title') enterPhase('plan'); else if (uiPhase === 'plan') beginSeason();
      e.preventDefault();
    } else if (e.code === 'KeyF') fastForward = !fastForward;
    else if (e.code === 'KeyS' && uiPhase === 'season') skipSeason();
    else if (e.code === 'KeyM') { audio.toggleMute(); updateHud(); }
  });

  function worldToScreen(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight };
  }

  // --- deterministic record bot ---
  const recState = { plan: null, hoverUntil: 0, actionIndex: 0, nextAt: 0, goAt: 0 };
  function botActionsForCurrentPlan() {
    const clone = restore(save(game));
    informedPlacements(clone, seed);
    return clone.placed.slice(game.placed.length).map((p) => ({ type: p.type, x: p.x, y: p.y }));
  }
  function prepareBotPlan() {
    recState.plan = botActionsForCurrentPlan();
    recState.actionIndex = 0; recState.nextAt = stateTime + 0.45;
    recState.goAt = stateTime + 0.65 + Math.max(1, recState.plan.length) * 1.2;
  }
  function updateBot() {
    if (!BOT) return;
    if (uiPhase === 'title') return;
    if (uiPhase === 'plan') {
      if (!recState.plan) prepareBotPlan();
      const a = recState.plan[recState.actionIndex];
      if (a && stateTime >= recState.nextAt - 0.6 && stateTime < recState.nextAt) {
        selectedTool = a.type; hoverCell = { x: a.x, y: a.y }; updateGhost(); updateHud();
      }
      if (a && stateTime >= recState.nextAt) {
        placeAction(a, false);
        recState.actionIndex++; recState.nextAt += 1.2;
      }
      if (!recState.plan[recState.actionIndex] && stateTime >= recState.goAt) {
        recState.plan = null; beginSeason();
      }
    }
  }

  function updateWorld(dt) {
    visualClock += dt;
    stateTime += dt;
    vistaW = uiPhase === 'title' ? 1 : Math.max(0, vistaW - dt / 0.3);
    resultW = uiPhase === 'result' && portrait() ? Math.min(1, resultW + dt / 0.3) : Math.max(0, resultW - dt / 0.3);
    updateBot();
    if (uiPhase === 'season') simulateSeasonFrame(dt);
    else if (uiPhase === 'tally') updateTally(dt);
    else currentFlux = 0;
    if (heightAlpha < 1) { heightAlpha = clamp(heightAlpha + dt * 2, 0, 1); heightsDirty = true; }
    updateSandGeometry();
    updateInstancedProps();
    fx.update(dt, camera, game?.seasons?.[game.season]?.dir || 'S');
    const windDir = game?.seasons?.[game.season]?.dir || 'S';
    const [rx, rz] = rippleVectorForWind(windDir);
    sandMat.userData.uniforms.uWindXZ.value.lerp(new THREE.Vector2(rx, rz), Math.min(1, dt * 0.55));
    sandMat.userData.uniforms.uTime.value = visualClock;
    plainMat.userData.uniforms.uWindXZ.value.copy(sandMat.userData.uniforms.uWindXZ.value); plainMat.userData.uniforms.uTime.value = visualClock;
    grassMat.userData.uniforms.uWindGrass.value.lerp(new THREE.Vector2(rx, rz), Math.min(1, dt * 0.8));
    // snow arrives with the 冬 二の風 plan; during a tally the counted season decides (no pop-in during the 春 tally)
    const snowSeason = (uiPhase === 'tally' && tally) ? tally.detail.season : game?.season;
    const snowTarget = snowSeason >= 2 && uiPhase !== 'title' ? 1 : 0; // stays through the result (the last season was winter)
    setSnow(snowLevel + (snowTarget - snowLevel) * Math.min(1, dt * 1.5));
    surfMat.uniforms.uTime.value = visualClock;
    updateCamera();
    audio.drive({ flux: currentFlux, season: uiPhase === 'season' });
  }
  function renderFrame() {
    renderer.info.reset();
    renderer.render(scene, camera);
  }

  // --- boot the first real core state ---
  resetRun(seed, true);
  await loadTower();
  updateSandGeometry(); updateInstancedProps(); renderFrame();

  let pausedLast = performance.now();
  function frame(now) {
    if (!REC) requestAnimationFrame(frame);
    const rawDt = Math.min(0.05, (now - pausedLast) / 1000 || 1 / 60); pausedLast = now;
    if (!pausedForShot) updateWorld(fx.hitstop > 0 ? rawDt * 0.22 : rawDt);
    renderFrame();
    if (quality.auto) {
      quality.acc += rawDt; quality.frames++;
      if (quality.frames >= 90) {
        const avg = quality.acc / quality.frames * 1000;
        if (quality.tier === 'high' && avg > 18.5) { quality.tier = 'low'; applyQuality(); }
        quality.frames = 0; quality.acc = 0;
      }
    }
  }

  // --- QA API: all states come from the real core ---
  function playPolicyToEnd(name) {
    const pol = makePolicy(name, seed);
    let guard = 0;
    while (game.phase === 'plan' && guard++ < 8) pol(game);
    hardSetHeights(); updateSandGeometry(); updateInstancedProps();
  }
  window.__game = { renderer, scene, camera, ready: true, quality, get calls() { return renderer.info.render.calls }, get triangles() { return renderer.info.render.triangles } };
  window.__fx = fx;
  window.__env = {
    reset(s = seed) { resetRun(s, false); return observe(game); },
    legalActions() { return legalActions(game); },
    step(action) { const out = coreStep(game, action); hardSetHeights(); updateSandGeometry(); updateInstancedProps(); if (game.phase === 'done') showResult(); return out; },
    status() { return { phase: game.phase, done: game.phase === 'done', total: total(game), hash: hash(game), rating: game.phase === 'done' ? ratingFor(total(game), baselineDamage) : null }; },
  };
  window.__qa = {
    setSeed(n) { resetRun(n, false); return observe(game); },
    async setState(name) {
      fx.clearTransients();
      if (name === 'title') resetRun(seed, true);
      else if (name === 'notebook') { if (!game || game.phase === 'done') resetRun(seed, false); enterPhase('notebook'); }
      else if (name === 'plan') resetRun(seed, false);
      else if (name === 'plan-ghost') {
        resetRun(seed, false); selectedTool = 'fenceH';
        outer: for (let y = 12; y < 24; y++) for (let x = 2; x < W - FENCE_LEN - 2; x++) {
          if (legal(game, { type: 'fenceH', x, y })) { hoverCell = { x, y }; break outer; }
        }
        updateGhost();
      } else if (name === 'season') {
        resetRun(seed, false); beginSeason();
        const S = game.seasons[0], n = Math.max(1, Math.floor(S.sweeps * 0.45));
        while (game.phase === 'season' && game.sweep < n) stepSeason(game);
        refreshTargetFromCore(); heightAlpha = 0.55; seasonTime = seasonDuration * 0.45; enterPhase('season');
        for (let i = 0; i < 36; i++) updateWorld(1 / 60); // r4 S4: the still carries 0.6 s of live 飛砂
      } else if (name === 'tally') {
        resetRun(seed, false); beginSeason(); while (game.phase === 'season') stepSeason(game);
        refreshTargetFromCore(); heightAlpha = 1; enterTally(); tally.time = tally.duration * 0.55; updateTally(0);
      } else if (name === 'result-win' || name === 'result-loss') {
        resetRun(seed, false); playPolicyToEnd(name === 'result-win' ? 'informed' : 'idle'); showResult();
      }
      vistaW = name === 'title' ? 1 : 0; resultW = name.startsWith('result') && portrait() ? 1 : 0; updateCamera();
      // QA stills jump straight to a state: put the snow where the eased value would be (second winter onward)
      { const ss = (uiPhase === 'tally' && tally) ? tally.detail.season : game?.season; setSnow(ss >= 2 && name !== 'title' ? 1 : 0); }
      updateHud(); updateSandGeometry(); renderFrame();
      return this.snapshot();
    },
    cellScreen(x, y) { const p = worldToScreen(cellX(x), heightAtWorld(cellX(x), cellZ(y)), cellZ(y)); return p; },
    captureDetailed(step = 8) {
      renderFrame();
      const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const p = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p);
      const out = [];
      for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
        const i = (y * w + x) * 4; out.push(p[i], p[i + 1], p[i + 2]);
      }
      return { width: Math.ceil(w / step), height: Math.ceil(h / step), data: out };
    },
    setPausedForScreenshot(v) { pausedForShot = !!v; },
    capturePixels() {
      renderFrame();
      const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const p = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p);
      const stepN = Math.max(4, Math.floor(w * h / 24000));
      let sum = 0, sq = 0, colored = 0, n = 0;
      for (let pi = 0; pi < w * h; pi += stepN) {
        const i = pi * 4, lum = (p[i] + p[i + 1] + p[i + 2]) / 3; n++;
        sum += lum; sq += lum * lum;
        if (Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2]) > 18) colored++;
      }
      const mean = sum / n;
      return { mean, stddev: Math.sqrt(Math.max(0, sq / n - mean * mean)), colored: colored / n, width: w, height: h };
    },
    snapshot() {
      return { phase: uiPhase, corePhase: game.phase, season: game.season, counts: { fence: game.budget.fence, plant: game.budget.plant, placed: game.placed.length },
        damage: [...game.damage], total: total(game), baseline: baselineDamage, muted: audio.muted, transientCount: fx.transientCount(), selectedTool, hoverCell,
        calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, quality: quality.tier, hash: hash(game), result: resultData };
    },
    metrics() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, quality: quality.tier, dpr: renderer.getPixelRatio() }; },
    transientCount() { return fx.transientCount(); },
    hideTextCss() {
      const st = document.createElement('style'); st.id = 'qaHideText';
      st.textContent = '*,*::before,*::after{-webkit-text-fill-color:transparent!important;color:transparent!important}svg text{fill:transparent!important}';
      document.head.appendChild(st); return true;
    },
    unhideTextCss() { document.getElementById('qaHideText')?.remove(); return true; },
  };

  // --- deterministic recorder ---
  if (REC) {
    const dt = 1 / REC, recLog = [];
    let vt = 0, filmed = 0, frameNo = 0, started = false, done = false, resultHold = 0;
    const seams = [], timers = [];
    const realSetTimeout = window.setTimeout.bind(window);
    let skipping = false, cutClock = 0;
    const seamInfo = [];
    // Highlight cut (deterministic-gameplay-video gap 1): at the cut-out frame every transient is cleared, so nothing from
    // before the cut can linger; the sim keeps running through the skipped frames (virtual time), so effects visible after
    // the cut-in are the current wind's own. seamInfo records stale (born before the cut) and live counts as proof.
    function markSeam(kind) {
      if (kind === 'out') { fx.clearTransients(); cutClock = fx.clock; }
      seams.push(filmed);
      seamInfo.push({ kind, at: filmed, simT: +vt.toFixed(4), stale: fx.staleCount(cutClock), live: fx.transientCount() });
    }
    window.__rec = {
      seams, seamInfo,
      get audioLog() { return recLog; },
      get done() { return done; },
      async begin() {
        await audio.loadMix(); // cue gains / scene music come from sound/mix.json; without it the log carries defaults
        window.setTimeout = (fn, ms = 0) => { timers.push({ at: vt + ms / 1000, fn }); return timers.length - 1; };
        window.clearTimeout = () => {};
        audio.now = () => filmed / REC; audio.log = recLog;
        resetRun(seed, true);
        return { ok: true, fps: REC };
      },
      start() { started = true; audio.log = recLog; enterPhase('plan'); },
      // film = whether this sim frame is part of the edit; render = whether the caller wants pixels (segment replays pass false).
      step(render = true) {
        vt += dt; frameNo++;
        let film = true, cutIn = false;
        if (started && !done) {
          if (uiPhase === 'season') {
            const keep = seasonTime < 2.5 || seasonTime > seasonDuration - 1.0;
            if (!keep && !skipping) { skipping = true; markSeam('out'); }
            if (keep && skipping) { skipping = false; cutIn = true; }
            film = keep;
          } else if (skipping) { skipping = false; cutIn = true; }
          audio.log = film ? recLog : null;
          updateWorld(dt);
          if (cutIn) markSeam('in');
          if (uiPhase === 'result') { resultHold += dt; if (resultHold > 4.5) done = true; }
        } else updateWorld(0);
        for (const a of document.getAnimations()) { a.pause(); a.currentTime = (a.currentTime || 0) + 1000 * dt; }
        for (let i = 0; i < timers.length; i++) if (timers[i].at <= vt) { const f = timers.splice(i--, 1)[0].fn; f(); }
        if (film && render) renderFrame();
        if (film) filmed++;
        return { film, filmed, t: +(filmed / REC).toFixed(4), simT: +vt.toFixed(4), phase: uiPhase, state: uiPhase, done, transientCount: fx.transientCount(), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
      },
      _restoreSetTimeout() { window.setTimeout = realSetTimeout; },
    };
  }

  const wanted = qs.get('state');
  if (wanted) await window.__qa.setState(wanted);
  if (!REC) requestAnimationFrame(frame);
}
boot().catch(fail);
