// main.js — rendering, quality tiers, input, camera, juice and HUD for 「ミルフィ・スカイカービング」.
// Rendering (knowledge/visual/high-fidelity-threejs-pbr.md):
//  * PBR world lit by a Poly Haven HDRI (PMREM) + one sun taken from the HDRI's brightest texel; shadow map follows the
//    rider with a tight frustum so 1 texel stays small (three.js LightShadow docs; normalBias for grazing light —
//    Three.js Journey "Realistic render").
//  * pmndrs/postprocessing chain: RenderPass → N8AO (screen-space AO) → EffectPass[SMAA, mipmap Bloom, AgX tone map,
//    small saturation lift because AgX desaturates] (pmndrs docs + N8AO README: "SMAA recommended", halfRes on weaker tiers).
//  * renderer.toneMapping stays NoToneMapping when a composer does the tone mapping (pmndrs wiki).
//  * quality tiers HIGH / MEDIUM / LOW: pixel ratio, shadow map size, AO resolution, SMAA; AUTO starts HIGH and drops a
//    tier when the average frame time stays above 18.5 ms (threejs-performance knowledge note: measure, then scale DPR first).
// Character: Milfy keeps her MToon toon shading on top of the PBR world — the Genshin approach of separate character
// shading over a lit environment (GDC 2021 "Crafting an anime-style open world").
// Feel: speed sold by FOV kick, speed lines, wind pitch, camera lag; drift sparks change colour per tier (MK); hit-stop
// on wall bumps is replaced by a short camera shake (racing keeps control continuous); R = instant retry (Sakurai).
import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, BloomEffect, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode, HueSaturationEffect, BrightnessContrastEffect, VignetteEffect } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { loadHumanoid, applyGameLook } from '../../shared/humanoid.js';
import { createGame, step, drainEvents, botInput, TICK, LAPS, RULES, MEDALS, medalFor, starsFor, sample, toWorld, lapLeft, buildTrack, driftRate, driftCue } from './game-core.js';
import { initLoaders, loadSky, buildWorld, makeBoard, PALETTE } from './world.js';
import { GameAudio } from './audio.js';
import { createRecorder, record, finishRecording, poseAt, timeAt, staffGhost, loadBest, saveBest } from './ghost.js';
import { EdgeBlurEffect, createSpeedStreaks, createBoostTrail } from './speedfx.js';

const Q = new URLSearchParams(location.search);
const $ = id => document.getElementById(id);
const MODEL_WEB = '../../private-assets/milfy/milfy.web.vrm', MODEL_HQ = '../../private-assets/milfy/milfy.full.vrm';
const ANIM_IDLE = '../../private-assets/milfy/anim/idle.vrma';
const showErr = m => { const e = $('err'); e.textContent = m; e.classList.remove('hidden'); };

// ---------------------------------------------------------------- quality tiers
export const TIERS = {
  high:   { name: 'HIGH',   dpr: 2,   shadow: 4096, ao: 'full', smaa: true,  bloomLevels: 8, trees: 180, rocks: 70, terrainSeg: 300, aniso: 8, hq: true },
  medium: { name: 'MEDIUM', dpr: 1.5, shadow: 2048, ao: 'half', smaa: true,  bloomLevels: 6, trees: 120, rocks: 50, terrainSeg: 220, aniso: 4, hq: false },
  low:    { name: 'LOW',    dpr: 1,   shadow: 1024, ao: null,   smaa: false, bloomLevels: 4, trees: 60,  rocks: 30, terrainSeg: 140, aniso: 2, hq: false },
};
const ORDER = ['high', 'medium', 'low'];

const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: true });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.info.autoReset = false;
const glInfo = (() => { try { const gl = renderer.getContext(); const ext = gl.getExtension('WEBGL_debug_renderer_info'); return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); } catch { return ''; } })();
const softwareGL = /swiftshader|llvmpipe|software/i.test(glInfo);
let qualityMode = Q.get('q') || localStorage.getItem('skycarve.q') || 'auto';
let tierKey = qualityMode === 'auto' ? (softwareGL ? 'low' : 'high') : qualityMode;
if (!TIERS[tierKey]) tierKey = 'high';
const buildTier = TIERS[tierKey]; // geometry density is fixed at load; runtime tier changes adjust DPR/shadow/AO/SMAA
const dprCap = () => Math.min(window.devicePixelRatio || 1, Number(Q.get('dpr')) || TIERS[tierKey].dpr);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.15, 3000);
const hemi = new THREE.HemisphereLight('#dceeff', '#9aa77a', 0.35); scene.add(hemi); // MToon reads punctual + hemisphere light
const sun = new THREE.DirectionalLight('#fff3e2', 3.1);
sun.castShadow = true; sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.04;
Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 260 });
scene.add(sun, sun.target);

// ---------------------------------------------------------------- composer
let composer, aoPass, smaaPass, fxPass, edgeBlur = null;
function buildComposer() {
  composer?.dispose();
  const T = TIERS[tierKey];
  renderer.setPixelRatio(dprCap()); renderer.setSize(innerWidth, innerHeight, false);
  composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
  composer.addPass(new RenderPass(scene, camera));
  aoPass = null;
  if (T.ao) {
    aoPass = new N8AOPostPass(scene, camera, innerWidth, innerHeight);
    Object.assign(aoPass.configuration, { aoRadius: 2.2, distanceFalloff: 1.0, intensity: 2.2, color: new THREE.Color('#1c2a3a'), halfRes: T.ao === 'half', gammaCorrection: false });
    aoPass.setQualityMode(T.ao === 'full' ? 'Medium' : 'Low');
    composer.addPass(aoPass);
  }
  const bloom = new BloomEffect({ mipmapBlur: true, intensity: 0.75, luminanceThreshold: 1.0, luminanceSmoothing: 0.25, levels: T.bloomLevels, radius: 0.72 });
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
  // v3 grade: a little more contrast / saturation and a firmer vignette so the centre of the road wedge leads the eye
  // (Forza "Art Direct for 100 MPH": light and contrast carry speed; references are punchier than AgX base)
  const sat = new HueSaturationEffect({ saturation: 0.2 });
  const vig = new VignetteEffect({ offset: 0.3, darkness: 0.44 });
  const con = new BrightnessContrastEffect({ contrast: 0.12 }); // AgX base is a grading starting point: push contrast a little (McCurdy)
  const effects = [bloom, tone, con, sat, vig];
  if (T.smaa) effects.unshift(new SMAAEffect({ preset: SMAAPreset.HIGH }));
  fxPass = new EffectPass(camera, ...effects);
  composer.addPass(fxPass);
  // edge radial blur is a convolution effect → its own pass (SMAA already is one); skipped on LOW
  edgeBlur = T.name === 'LOW' ? null : new EdgeBlurEffect({ samples: T.name === 'HIGH' ? 10 : 6 });
  if (edgeBlur) composer.addPass(new EffectPass(camera, edgeBlur));
  sun.shadow.mapSize.set(T.shadow, T.shadow); sun.shadow.map?.dispose(); sun.shadow.map = null;
  $('qtag').textContent = T.name + (qualityMode === 'auto' ? ' · AUTO' : '');
}
addEventListener('resize', () => { camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); renderer.setPixelRatio(dprCap()); renderer.setSize(innerWidth, innerHeight, false); composer.setSize(innerWidth, innerHeight); });

// ---------------------------------------------------------------- world, player rig
const track = buildTrack();
let world = null, board = null, H = null, rings = null, ready = false;
const rig = new THREE.Group(); rig.rotation.order = 'YXZ'; scene.add(rig);
const tilt = new THREE.Group(); rig.add(tilt);
const slip = new THREE.Group(); tilt.add(slip);
const riderRoot = new THREE.Group(); slip.add(riderRoot);
const STANCE = Math.PI / 2 + 0.3;

// sparks / trail particles (additive points)
const MAXP = 600;
const pGeo = new THREE.BufferGeometry();
const pPos = new Float32Array(MAXP * 3), pCol = new Float32Array(MAXP * 3), pVel = new Float32Array(MAXP * 3), pLife = new Float32Array(MAXP);
pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3)); pGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
const dot = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); const g = x.createRadialGradient(16, 16, 0, 16, 16, 16); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,.75)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 32, 32); return new THREE.CanvasTexture(c); })();
const pMat = new THREE.PointsMaterial({ size: 0.12, map: dot, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
const points = new THREE.Points(pGeo, pMat); points.frustumCulled = false; scene.add(points);
let pNext = 0;
function emitP(pos, vel, color, life = 0.45) {
  const i = pNext; pNext = (pNext + 1) % MAXP;
  pPos.set([pos.x, pos.y, pos.z], i * 3); pVel.set([vel.x, vel.y, vel.z], i * 3); pCol.set([color.r, color.g, color.b], i * 3); pLife[i] = life;
}
function updateP(dt) {
  for (let i = 0; i < MAXP; i++) {
    if (pLife[i] <= 0) continue;
    pLife[i] -= dt; const k = i * 3;
    pPos[k] += pVel[k] * dt; pPos[k + 1] += pVel[k + 1] * dt; pPos[k + 2] += pVel[k + 2] * dt; pVel[k + 1] -= 9 * dt;
    if (pLife[i] <= 0) { pCol[k] = pCol[k + 1] = pCol[k + 2] = 0; } else { const f = Math.min(1, pLife[i] * 3); pCol[k] *= 0.985 + 0.015 * f; pCol[k + 1] *= 0.985; pCol[k + 2] *= 0.985; }
  }
  pGeo.attributes.position.needsUpdate = true; pGeo.attributes.color.needsUpdate = true;
}
// three discrete tiers, same order and hues as Mario Kart's drift sparks (Nintendo JP: blue → orange → pink). Kept near 1.6× so bloom never turns them into neon.
const TIER_COL = [new THREE.Color('#fff1d6'), new THREE.Color('#2f7bff').multiplyScalar(1.7), new THREE.Color('#ff8a1f').multiplyScalar(1.7), new THREE.Color('#ff4f9a').multiplyScalar(1.8)];
// speed FX (speedfx.js): 3D wind streaks + edge blur replace the static CSS ray overlay; boost lays a tier-coloured trail
const streaks = createSpeedStreaks(scene, buildTier.name), boostTrail = createBoostTrail(scene);
const TRAIL_HEX = ['#2f7bff', '#ff8a1f', '#ff4f9a'];

function buildRings() {
  const geo = new THREE.TorusGeometry(RULES.ringRadius, 0.11, 12, 48);
  const mat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.2 });
  const m = new THREE.InstancedMesh(geo, mat, game.rings.length);
  game.rings.forEach((r, i) => m.setColorAt(i, new THREE.Color(r.corner ? PALETTE.accent : PALETTE.gold)));
  m.instanceColor.needsUpdate = true; m.frustumCulled = false;
  // emissive follows instance colour via onBeforeCompile (keeps one draw call)
  mat.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive;\n#ifdef USE_INSTANCING_COLOR\ntotalEmissiveRadiance *= vColor;\n#endif'); };
  scene.add(m); return m;
}
const ringFx = []; // {i, t}
function updateRings(t) {
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), v = new THREE.Vector3(), sc = new THREE.Vector3();
  game.rings.forEach((r, i) => {
    const w = toWorld(track, r.s, r.d);
    const got = i < game.ringIdx && game.phase !== 'countdown';
    const fx = ringFx.find(f => f.i === i);
    let s = got ? 0 : 1 + Math.sin(t * 3 + i) * 0.04;
    if (fx) s = 1 + (0.6 - fx.t) * 1.6;
    e.set(0, w.th - Math.PI / 2, Math.sin(t * 1.5 + i) * 0.15); q.setFromEuler(e);
    m4(i, v.set(w.x, w.y + 1.35, w.z), q, sc.setScalar(Math.max(0, s)));
  });
  rings.instanceMatrix.needsUpdate = true;
  function m4(i, p, qq, s) { rings.setMatrixAt(i, M.compose(p, qq, s)); }
}

// ---------------------------------------------------------------- Milfy
async function fetchBuf(url, onBytes) {
  const res = await fetch(url, { cache: 'force-cache' }); if (!res.ok) throw new Error(res.status + ' ' + url);
  const total = +res.headers.get('content-length') || 0;
  if (!res.body || !onBytes) return res.arrayBuffer();
  const reader = res.body.getReader(); const chunks = []; let got = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onBytes(got, total); }
  const out = new Uint8Array(got); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out.buffer;
}
const blobUrl = b => URL.createObjectURL(new Blob([b]));
const _rq = new THREE.Quaternion(), _re = new THREE.Euler(), _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3();
// Rider stance on NORMALIZED bones (three-vrm migration guide: identity rest = T-pose, same meaning on every model;
// zenn "VRM pose portability": write poses on the normalized side, compose with quaternions only).
// Instead of trusting a hard-coded facing, measure it once: fwd = where the eyes are relative to the head, side = where
// the left shoulder is. Every axis sign below is derived from those two numbers, so the pose survives VRM0/VRM1 facing.
// AgX Base is deliberately flat and desaturated (Don McCurdy, three.js forum "Is AgX implemented correctly?" and PR #27618);
// a toon character authored for no tone mapping goes pale. The whole frame shares one ToneMappingEffect, so instead of
// excluding her we pre-grade her MToon inputs: lit colour slightly darker + more saturated, shade colour pushed down so
// the two-tone light/shadow step survives the shoulder of the curve.
function compensateToonForAgX(root) {
  const hsl = {};
  const grade = (c, sat, val) => { if (!c) return; c.getHSL(hsl); c.setHSL(hsl.h, Math.min(1, hsl.s * sat), hsl.l * val); };
  root.traverse(o => { if (!o.isMesh) return; for (const m of [].concat(o.material)) {
    if (!m || m.userData.agxGraded) continue; m.userData.agxGraded = true;
    grade(m.color, 1.25, 0.86); grade(m.shadeColorFactor, 1.3, 0.72);
  } });
}
function measureAxes(h) {
  const hm = h.vrm.humanoid; h.vrm.scene.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(h.vrm.scene.matrixWorld).invert();
  const loc = (b, v) => { const n = hm.getNormalizedBoneNode(b) || hm.getRawBoneNode(b); return n ? n.getWorldPosition(v).applyMatrix4(inv) : null; };
  const eye = loc('leftEye', _v1)?.clone(), head = loc('head', _v2)?.clone();
  const fwd = eye && head && Math.abs(eye.z - head.z) > 1e-4 ? Math.sign(eye.z - head.z) : 1;
  const ls = loc('leftUpperArm', _v1)?.clone(), rs = loc('rightUpperArm', _v2)?.clone();
  const left = ls && rs ? Math.sign(ls.x - rs.x) : 1;
  // facing in the ROOT's frame too: rotateVRM0 may have turned vrm.scene, so the root yaw must use this one
  const rinv = new THREE.Matrix4().copy(h.root.matrixWorld).invert();
  const e2 = hm.getNormalizedBoneNode('leftEye')?.getWorldPosition(new THREE.Vector3()).applyMatrix4(rinv);
  const h2 = hm.getNormalizedBoneNode('head')?.getWorldPosition(new THREE.Vector3()).applyMatrix4(rinv);
  const rootFwd = e2 && h2 && Math.abs(e2.z - h2.z) > 1e-4 ? Math.sign(e2.z - h2.z) : fwd;
  return { fwd, left, rootFwd };
}
function riderPose(h) {
  const hm = h.vrm.humanoid, ax = h.userData.axes;
  const set = (bone, x, y, z) => { const n = hm.getNormalizedBoneNode(bone); if (n) n.quaternion.setFromEuler(_re.set(x, y, z, 'XYZ')); };
  const F = ax.fwd, Ls = ax.left, c = 0.6 + crouch * 0.4, lean = leanAmt;
  // legs: thigh forward (rotate about X so the down-vector moves toward F), knee back, ankle flat again
  set('leftUpperLeg', -F * 0.7 * c, 0, Ls * 0.32); set('rightUpperLeg', -F * 0.7 * c, 0, -Ls * 0.32);
  set('leftLowerLeg', F * 1.25 * c, 0, 0); set('rightLowerLeg', F * 1.25 * c, 0, 0);
  set('leftFoot', -F * 0.55 * c, 0, -Ls * 0.32); set('rightFoot', -F * 0.55 * c, 0, Ls * 0.32);
  // torso: slight forward bend + lean into the turn (about the forward axis), head turned toward the direction of travel
  set('hips', 0, 0, 0);
  set('spine', F * (0.12 + crouch * 0.12), 0, lean * 0.25); set('chest', F * 0.05, 0, lean * 0.15);
  set('neck', 0, headYaw * 0.4, 0); set('head', -F * 0.05, headYaw * 0.6, 0);
  // arms: lowered ~55° from T-pose and slightly forward, elbows soft — a balance pose
  const down = 1.22 - Math.min(0.3, Math.abs(lean) * 0.4);
  set('leftUpperArm', 0, -F * 0.25, -Ls * down + armSway * 0.12); set('rightUpperArm', 0, F * 0.25, Ls * down + armSway * 0.12);
  set('leftLowerArm', 0, -F * 0.35, 0); set('rightLowerArm', 0, F * 0.35, 0);
}
let leanAmt = 0, headYaw = 0;
let crouch = 0, armSway = 0;
async function loadMilfy(setP) {
  const tryLoad = async (url) => {
    const [vrm, idle] = await Promise.all([fetchBuf(url, (g, t) => setP(0.45 + (t ? 0.4 * g / t : 0.2), 'ミルフィを読み込み中… ' + (g / 1048576).toFixed(1) + 'MB')), fetchBuf(ANIM_IDLE)]);
    const urls = [blobUrl(vrm), blobUrl(idle)];
    try { return await loadHumanoid({ url: urls[0], anims: { idle: urls[1], walk: null }, height: 1.45 }); } finally { urls.forEach(u => URL.revokeObjectURL(u)); }
  };
  const model = Q.get('model');
  try { H = await tryLoad(model || (buildTier.hq ? MODEL_HQ : MODEL_WEB)); }
  catch (e) { if (!model && buildTier.hq) { console.warn('HQ Milfy unavailable, using web model:', e?.message); H = await tryLoad(MODEL_WEB); } else throw e; }
  applyGameLook(H, { toony: 0.88, shift: -0.02, rimColor: '#fff2e6', rimStrength: 0.3, rimPower: 3.6, outlineColor: '#3a2f48' });
  compensateToonForAgX(H.vrm.scene);
  H.vrm.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
  H.root.rotation.y = 0; H.root.updateMatrixWorld(true); H.userData = { axes: measureAxes(H) };
  H.mixer.stopAllAction(); H._applyWeights = () => {}; // the stance replaces every locomotion clip; only the procedural lean moves on top
  H.poseHook = riderPose;
  H.root.rotation.y = STANCE - (H.userData.axes.rootFwd > 0 ? 0 : Math.PI); H.root.position.y = 0.11 - 0.17;
  riderRoot.add(H.root);
}
function standIn() {
  const g = new THREE.Group(); const mat = new THREE.MeshStandardMaterial({ color: '#ffd7e6', roughness: 0.6 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.8, 6, 12), mat); body.position.y = 0.75; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 12), mat); head.position.y = 1.35; g.add(head); g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  riderRoot.add(g);
}

// ---------------------------------------------------------------- game state
const audio = new GameAudio();
let seed = Number(Q.get('seed')) || 1;
let game = createGame(seed, track);
let state = 'title', bot = Q.get('bot') === '1', attract = true;
const keys = new Set(); let touch = { l: false, r: false, d: false };
const inputNow = () => {
  if (bot || attract) return botInput(game);
  const l = keys.has('KeyA') || keys.has('ArrowLeft') || touch.l, r = keys.has('KeyD') || keys.has('ArrowRight') || touch.r;
  return { steer: (l ? 1 : 0) - (r ? 1 : 0), drift: keys.has('Space') || keys.has('ShiftLeft') || keys.has('ShiftRight') || touch.d, brake: keys.has('KeyS') || keys.has('ArrowDown') };
};
// ---------------------------------------------------------------- ghost rival + minimap
// A time attack alone feels empty: Mario Kart / Trackmania put a translucent ghost of the target run on the track and show
// the live gap to it (Game Mechanics Hoard "Ghost data"; Trackmania medal ghosts). First run: staff ghost (AUTO line, gold
// pace). After that: your personal best (stored locally). Minimap: Forza-style thin track line, you = accent dot.
let staff = null, best = loadBest(), ghost = null, rec = createRecorder(), newBest = false, prevBest = null;
const ghostRig = new THREE.Group(); ghostRig.rotation.order = 'YXZ'; ghostRig.visible = false; scene.add(ghostRig);
{
  const m = new THREE.MeshStandardMaterial({ color: '#eaf1fa', roughness: 0.5, transparent: true, opacity: 0.55, depthWrite: false });
  const deck = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.1, 4, 10), m); deck.rotation.z = Math.PI / 2; deck.scale.set(1, 1, 0.22); deck.position.y = -0.32;
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.75, 4, 10), m); body.position.y = 0.45;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), m); head.position.y = 1.15;
  ghostRig.add(deck, body, head); ghostRig.userData.mat = m;
}
const mm = { svg: $('minimap'), me: null, gh: null, map: null };
function buildMinimap() {
  if (!mm.svg) return;
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; const pts = [];
  for (let s = 0; s < track.length; s += 6) { const w = toWorld(track, s, 0); pts.push(w); x0 = Math.min(x0, w.x); x1 = Math.max(x1, w.x); z0 = Math.min(z0, w.z); z1 = Math.max(z1, w.z); }
  const sc = 104 / Math.max(x1 - x0, z1 - z0), ox = 60 - (x0 + x1) / 2 * sc, oz = 60 - (z0 + z1) / 2 * sc;
  mm.map = (x, z) => [ox + x * sc, oz + z * sc];
  const d = pts.map((w, i) => (i ? 'L' : 'M') + mm.map(w.x, w.z).map(v => v.toFixed(1)).join(' ')).join('') + 'Z';
  const a = toWorld(track, 0, -RULES.halfWidth), b = toWorld(track, 0, RULES.halfWidth), [ax, az] = mm.map(a.x, a.z), [bx, bz] = mm.map(b.x, b.z);
  mm.svg.innerHTML = `<path class="road" d="${d}"/><path class="line" d="${d}"/><line class="start" x1="${ax}" y1="${az}" x2="${bx}" y2="${bz}"/><circle class="gh" r="3.2"/><circle class="me" r="4"/>`;
  mm.me = mm.svg.querySelector('.me'); mm.gh = mm.svg.querySelector('.gh');
}
function mmDot(el, s, d) { if (!el || !mm.map) return; const w = toWorld(track, s, d), [x, y] = mm.map(w.x, w.z); el.setAttribute('cx', x.toFixed(1)); el.setAttribute('cy', y.toFixed(1)); }
const ghostLead = Number(Q.get('ghostlead')) || 0; // screenshot aid: show the ghost N s ahead
const ghostLabel = () => ghost?.kind === 'pb' ? '自己ベスト' : 'スタッフゴースト';
function updateGhost(t) {
  const show = ghost && state !== 'title' && !attract && game.phase !== 'countdown' || (ghost && game.phase === 'countdown' && state === 'play');
  const pose = show ? poseAt(ghost, game.phase === 'countdown' ? 0 : game.raceT + ghostLead) : null;
  ghostRig.visible = !!pose && !(pose.done && game.raceT > ghost.time + 1.5);
  if (!pose) { if (mm.gh) mm.gh.style.display = 'none'; return; }
  const w = toWorld(track, pose.s, pose.d), ahead = sample(track, pose.s + 2), here = sample(track, pose.s);
  ghostRig.position.set(w.x, w.y + 0.42 + Math.sin(t * 3.1 + 1) * 0.05, w.z);
  ghostRig.rotation.y = w.th + pose.yaw - Math.PI / 2; ghostRig.rotation.x = Math.atan2(ahead.y - here.y, 2);
  // fade when it overlaps the player so it never hides the line (ghosts are drawn "so they do not block the view")
  const near = ghostRig.position.distanceTo(rig.position); ghostRig.userData.mat.opacity = 0.55 * Math.min(1, Math.max(0.15, (near - 1.2) / 3));
  if (mm.gh) { mm.gh.style.display = ''; mmDot(mm.gh, pose.s, pose.d); }
}

function resetRace(toState) {
  game = createGame(seed, track); ringFx.length = 0;
  rec = createRecorder(); newBest = false; ghost = best || (staff ||= staffGhost(seed, track));
  state = toState; attract = toState === 'title';
  $('result').classList.add('hidden'); $('title').classList.toggle('hidden', toState !== 'title'); $('hud').classList.toggle('hidden', toState === 'title');
  $('count').classList.add('hidden'); $('ringsTot').textContent = '/' + game.ringsTotal;
  if (toState === 'play') showCount(3);
  audio.scene(toState === 'play' ? 'race' : 'title');
  camInit = true;
}
function start() { if (!ready) return; audio.unlock(); audio.play('ui'); resetRace('play'); }

addEventListener('keydown', e => {
  if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'KeyQ') cycleQuality();
  if (e.code === 'KeyR' && state !== 'title') { audio.unlock(); resetRace('play'); }
  if ((e.code === 'Space' || e.code === 'Enter') && state === 'title') start();
  if ((e.code === 'Space' || e.code === 'Enter') && state === 'result') resetRace('play');
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
$('startBtn').onclick = start; $('againBtn').onclick = () => { audio.unlock(); resetRace('play'); };
$('muteBtn').onclick = () => toggleMute();
function toggleMute() { const m = audio.toggleMute(); $('muteBtn').classList.toggle('off', m); }
for (const b of document.querySelectorAll('#qualityRow button')) b.onclick = () => { setQuality(b.dataset.q); audio.play('ui'); };
function setQuality(q) {
  qualityMode = q; localStorage.setItem('skycarve.q', q);
  for (const b of document.querySelectorAll('#qualityRow button')) b.classList.toggle('on', b.dataset.q === q);
  tierKey = q === 'auto' ? (softwareGL ? 'low' : 'high') : q; perfWin.length = 0; buildComposer();
}
function cycleQuality() { const list = ['auto', 'high', 'medium', 'low']; setQuality(list[(list.indexOf(qualityMode) + 1) % list.length]); }
for (const b of document.querySelectorAll('#qualityRow button')) b.classList.toggle('on', b.dataset.q === qualityMode);
if (matchMedia('(pointer: coarse)').matches) {
  $('touch').classList.remove('hidden');
  const bind = (id, k) => { const el = $(id); el.addEventListener('pointerdown', e => { e.preventDefault(); touch[k] = true; audio.unlock(); }); for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) el.addEventListener(ev, () => { touch[k] = false; }); };
  bind('tL', 'l'); bind('tR', 'r'); bind('tD', 'd');
  $('title').addEventListener('pointerdown', e => { if (e.target.closest('button')) return; start(); });
}

// ---------------------------------------------------------------- HUD helpers
const sgn = d => (d <= 0 ? '−' : '+') + Math.abs(d).toFixed(2);
const fmt = t => { const m = Math.floor(t / 60), s = t - m * 60; return m + ':' + (s < 10 ? '0' : '') + s.toFixed(2); };
function pop(text, cls = '') { const d = document.createElement('div'); d.className = 'pop ' + cls; d.textContent = text; d.style.left = (50 + (Math.random() - 0.5) * 8) + '%'; $('pops').appendChild(d); setTimeout(() => d.remove(), 950); }
let bannerT = 0;
function banner(text, sub = '', sec = 1.3) { $('bannerText').textContent = text; $('bannerSub').textContent = sub; $('banner').classList.remove('hidden'); bannerT = sec; }
function showCount(n) { const c = $('count'); c.textContent = n; c.classList.remove('hidden', 'go'); }
function showResult() {
  state = 'result'; audio.scene('result');
  const g = game, medal = medalFor(g.raceT), st = starsFor(g);
  $('resTime').textContent = fmt(g.raceT);
  const md = $('resMedal'); md.className = 'medal ' + (medal || ''); md.textContent = medal ? { gold: '金メダル', silver: '銀メダル', bronze: '銅メダル' }[medal] : `金メダルまで あと${(g.raceT - MEDALS.gold).toFixed(2)}秒`;
  const pb = $('resBest');
  pb.className = 'pb' + (newBest ? ' new' : '');
  pb.textContent = newBest ? (prevBest != null ? `自己ベスト更新!　${sgn(g.raceT - prevBest)}` : '自己ベストを記録しました') : best ? `自己ベスト ${fmt(best.time)}（${sgn(g.raceT - best.time)}）` : `スタッフゴースト ${fmt(ghost.time)}（${sgn(g.raceT - ghost.time)}）`;
  const bl = g.laps.length ? g.laps.indexOf(Math.min(...g.laps)) : -1;
  [...$('stars').children].forEach((li, i) => li.classList.toggle('got', st[i]));
  for (let i = 0; i < 3; i++) { const el = $('rL' + (i + 1)); el.textContent = g.laps[i] != null ? fmt(g.laps[i]) : '-'; el.parentElement.classList.toggle('bestlap', i === bl); }
  $('rRing').textContent = `${g.ringsGot}/${g.ringsTotal}`; $('rCombo').textContent = g.bestCombo; $('rPink').textContent = g.stats.drifts[3];
  $('resTip').textContent = g.stats.drifts[3] < 3 ? 'ヒント：長いカーブでは、火花がピンクになるまでドリフトを続けるとターボが長く伸びます。'
    : g.stats.bumps > 3 ? 'ヒント：壁に当たると、ためたドリフトがリセットされます。ドリフト中は外側の壁に気をつけて。'
    : !g.stats.startBoost ? 'ヒント：「GO!」の直前に SPACE を押すとロケットスタート。' : 'いい走りです。次は金メダルとリング全取りを狙ってみましょう。';
  setTimeout(() => { $('result').classList.remove('hidden'); $('hud').classList.add('hidden'); }, 900);
}

// ---------------------------------------------------------------- events → juice
let shake = 0, fovKick = 0, flash = 0;
function handleEvents(evs) {
  for (const e of evs) {
    if (attract) continue;
    switch (e.type) {
      case 'count': showCount(e.n); audio.play('count'); break;
      case 'go': { audio.play('go'); const c = $('count'); c.textContent = 'GO!'; c.classList.add('go'); setTimeout(() => c.classList.add('hidden'), 650); break; }
      case 'tier': audio.play('tier', { pitch: 0.95 + e.tier * 0.1 }); break;
      case 'boost': audio.play('boost', { gain: 0.6 + e.tier * 0.15, pitch: 0.95 + e.tier * 0.05 }); fovKick = 0.5 + e.tier * 0.25; pop(e.start ? 'ロケットスタート!' : ['', 'ミニターボ', 'スーパーターボ', 'ウルトラターボ'][e.tier], 'b' + e.tier); break;
      case 'ring': audio.play('ring', { pitch: 1 + Math.min(12, e.combo) * 0.045 }); ringFx.push({ i: e.i, t: 0.6 }); if (e.combo >= 3) pop(`リング ×${e.combo}`, 'ring'); break;
      case 'ringMiss': if (e.combo >= 3) pop('コンボ終了', 'bad'); break;
      case 'bump': audio.play('bump', { gain: e.hard ? 1 : 0.55 }); shake = e.hard ? 0.5 : 0.2; if (e.lostCharge) pop('ドリフトリセット', 'bad'); break;
      case 'lap': { audio.play('lap'); const gl = ghost?.laps?.[e.lap - 1]; banner(e.final ? 'FINAL LAP' : `LAP ${e.lap + 1}`, `${e.lap}周目 ${fmt(e.time)}` + (gl != null ? `　${sgn(e.time - gl)}` : '')); break; }
      case 'finish': prevBest = best?.time ?? null; if (!bot && (!best || e.time < best.time)) { best = finishRecording(rec, game, 'pb'); saveBest(best); newBest = true; } audio.play('finish'); banner('ゴール!', fmt(e.time), 1.6); showResult(); break;
    }
  }
}

// ---------------------------------------------------------------- camera
let camInit = true, orbitA = 0; const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), camOff = new THREE.Vector3(), lookOff = new THREE.Vector3();
function updateCamera(dt, t) {
  const p = game.p;
  const fwd = new THREE.Vector3(Math.cos(rig.userData.h), 0, -Math.sin(rig.userData.h));
  const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
  const sp01 = Math.min(1, p.speed / RULES.boostSpeed);
  if (state === 'title') {
    const a = Q.get('view') ? Number(Q.get('view')) : t * 0.12, c = rig.position, r = Q.get('view') ? 3.4 : 9;
    camPos.set(c.x + Math.cos(a) * r, c.y + (Q.get('view') ? 1.3 : 3.2), c.z + Math.sin(a) * r); camLook.copy(c).add(new THREE.Vector3(0, Q.get('view') ? 0.8 : 1, 0));
  } else {
    let want, look;
    if (state === 'result') {
      // finish: slow orbit from beside the rider toward her front, rider held in the right third (clear of the result card)
      orbitA += dt * 0.22;
      const a = 2.0 - orbitA;
      want = rig.position.clone().addScaledVector(fwd, Math.cos(a) * 4.2).addScaledVector(right, Math.sin(a) * 4.2).add(new THREE.Vector3(0, 1.35, 0));
      const toR = rig.position.clone().sub(want).setY(0).normalize(); // aim 2.7 m left of her → ~33° right, outside a centred 620 px card at 16:9
      look = rig.position.clone().add(new THREE.Vector3(toR.z * 2.7, 0.95, -toR.x * 2.7));
    } else if (game.phase === 'countdown') {
      // grid shot: pulled back and up so the gantry with its start lights and both grandstands frame the rider
      want = rig.position.clone().addScaledVector(fwd, -9.5).addScaledVector(right, 1.1).add(new THREE.Vector3(0, 3.0, 0));
      look = rig.position.clone().addScaledVector(fwd, 8).add(new THREE.Vector3(0, 3.0, 0));
    } else {
      want = rig.position.clone().addScaledVector(fwd, -(4.1 + sp01 * 1.1)).addScaledVector(right, 0.75).add(new THREE.Vector3(0, 1.75 + sp01 * 0.2, 0));
      look = rig.position.clone().addScaledVector(fwd, 5 + sp01 * 4).add(new THREE.Vector3(0, 1.2, 0));
    }
    if (state !== 'result') orbitA = 0;
    // smooth the OFFSET from the rider, not the absolute position: no speed-dependent lag (rider stays framed)
    const offW = want.sub(rig.position), offL = look.sub(rig.position);
    if (camInit) { camOff.copy(offW); lookOff.copy(offL); camInit = false; }
    camOff.lerp(offW, 1 - Math.exp(-dt * 5)); lookOff.lerp(offL, 1 - Math.exp(-dt * 8));
    camPos.copy(rig.position).add(camOff); camLook.copy(rig.position).add(lookOff);
  }
  camera.position.copy(camPos);
  if (shake > 0) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake * 0.6; shake = Math.max(0, shake - dt * 1.8); }
  camera.lookAt(camLook);
  if (state !== 'title') camera.rotateZ(-p.drift * 0.05 - (rig.userData.roll || 0) * 0.25);
  fovKick = Math.max(0, fovKick - dt * 0.9);
  const fov = 60 + 13 * sp01 + 7 * Math.min(1, fovKick) + (p.boostT > 0 ? 3 : 0);
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 6); camera.updateProjectionMatrix(); }
  updateSpeedFx(dt, sp01);
}
// speed lines, edge blur and boost trail follow the final camera; also hands the race state to the world (start lights, crowd)
function updateSpeedFx(dt, sp01) {
  const p = game.p, racing = state === 'play' && game.phase === 'race', boost = racing && p.boostT > 0;
  streaks.update(dt, camera, racing ? p.speed : 0, racing ? THREE.MathUtils.smoothstep(sp01, 0.6, 1) + (boost ? 0.45 : 0) : 0, boost ? 1.45 : 1);
  if (edgeBlur) {
    const target = racing ? THREE.MathUtils.smoothstep(sp01, 0.72, 1) * 0.45 + (boost ? 0.4 : 0) + Math.min(1, fovKick) * 0.2 : 0;
    edgeBlur.strength += (target - edgeBlur.strength) * Math.min(1, dt * 5);
  }
  const w = toWorld(track, p.s - 0.75 * Math.cos(p.yaw), p.d - 0.75 * Math.sin(p.yaw)), th = sample(track, p.s).th;
  boostTrail.update(dt, p.boostT > 0 && game.phase === 'race', w.x, w.y + 0.035, w.z, -Math.sin(th), -Math.cos(th), TRAIL_HEX[Math.max(1, p.boostTier) - 1]);
  const r = world.race;
  r.phase = attract ? 'attract' : state === 'result' ? 'result' : game.phase; r.countT = game.countT; r.raceT = game.raceT;
}

// ---------------------------------------------------------------- rig placement
const _fw = new THREE.Vector3();
function updateRig(dt, t) {
  const p = game.p, w = toWorld(track, p.s, p.d);
  const ahead = sample(track, p.s + 2), here = sample(track, p.s);
  const h = w.th + p.yaw; rig.userData.h = h;
  const bob = Math.sin(t * 3.1) * 0.05 + Math.sin(t * 7.3) * 0.015;
  rig.position.set(w.x, w.y + 0.42 + bob, w.z);
  rig.rotation.y = h - Math.PI / 2;
  rig.rotation.x = Math.atan2(ahead.y - here.y, 2) * 1.0;
  const inp = rig.userData.inp || {};
  const turn = p.drift ? driftRate(p, sample(game.track, p.s).k, inp.steer || 0) : (inp.steer || 0) * RULES.steerRate;
  rig.userData.roll = THREE.MathUtils.lerp(rig.userData.roll || 0, turn * 0.16, 1 - Math.exp(-dt * 8));
  tilt.rotation.z = rig.userData.roll;
  slip.rotation.y = THREE.MathUtils.lerp(slip.rotation.y, p.drift * 0.42, 1 - Math.exp(-dt * 9));
  crouch = THREE.MathUtils.lerp(crouch, p.drift ? 1 : p.boostT > 0 ? 0.6 : 0, 1 - Math.exp(-dt * 6));
  armSway = Math.sin(t * 1.7) * 0.3 + (rig.userData.roll || 0) * 2;
  leanAmt = THREE.MathUtils.lerp(leanAmt, -(rig.userData.roll || 0) * 2.2, 1 - Math.exp(-dt * 6));
  headYaw = 1.2 - (rig.userData.roll || 0) * 0.6; // body faces the board's right side; the head turns left toward travel
  if (board) board.userData.glowMat.color.copy(p.boostT > 0 ? TIER_COL[Math.max(1, p.boostTier)] : new THREE.Color(PALETTE.glow).multiplyScalar(1.6));
  // particles: drift sparks from the rear edge, boost trail from the pods
  if (state !== 'title' || attract) {
    _fw.set(Math.cos(h), 0, -Math.sin(h));
    const side = new THREE.Vector3(-_fw.z, 0, _fw.x);
    if (p.drift && p.tier > 0) for (let k = 0; k < 3; k++) {
      const o = rig.position.clone().addScaledVector(_fw, -0.7).addScaledVector(side, (Math.random() - 0.5) * 0.5 - p.drift * 0.35); o.y -= 0.35;
      emitP(o, new THREE.Vector3((Math.random() - 0.5) * 3 - _fw.x * 4, 1.5 + Math.random() * 2.5, (Math.random() - 0.5) * 3 - _fw.z * 4), TIER_COL[p.tier], 0.35);
    }
    if (p.boostT > 0) for (let k = 0; k < 2; k++) {
      const o = rig.position.clone().addScaledVector(_fw, -0.8); o.y -= 0.3;
      emitP(o, new THREE.Vector3(-_fw.x * 8 + (Math.random() - 0.5), Math.random() * 0.6, -_fw.z * 8 + (Math.random() - 0.5)), TIER_COL[Math.max(1, p.boostTier)], 0.3);
    }
  }
  // shadow camera follows the rider
  sun.target.position.copy(rig.position); sun.position.copy(rig.position).addScaledVector(sunDir, 120); sun.target.updateMatrixWorld();
}
let sunDir = new THREE.Vector3(0.4, 0.8, 0.3).normalize();

// ---------------------------------------------------------------- HUD
function updateHud() {
  if (state === 'title') return;
  const g = game, p = g.p;
  $('lap').textContent = Math.min(LAPS, p.lap + 1); $('lapsLeft').textContent = lapLeft(g) === 1 ? 'ファイナルラップ' : `残り${lapLeft(g)}周`;
  $('time').textContent = fmt(g.raceT);
  // gold pace: compare against the medal time scaled by race progress
  const prog = (p.lap * track.length + Math.max(0, p.s - p.lap * track.length)) / (LAPS * track.length);
  const d = ghost ? g.raceT + ghostLead - timeAt(ghost, p.s) : g.raceT - MEDALS.gold * prog, el = $('delta');
  el.textContent = g.phase === 'countdown' ? (ghost ? `${ghostLabel()} ${fmt(ghost.time)}` : `目標 ${fmt(MEDALS.gold)}`) : `${ghost ? ghostLabel() + '比' : '目標比'} ${d <= 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`;
  mmDot(mm.me, p.s, p.d);
  el.className = g.phase === 'countdown' ? '' : d <= 0 ? 'ahead' : 'behind';
  $('rings').textContent = g.ringsGot;
  $('spd').textContent = Math.round(p.speed * 3.6);
  const tag = $('tierTag'), tier = p.drift ? p.tier : 0;
  tag.className = 'tag' + (tier ? ' b' + tier : ''); tag.textContent = tier ? ['', 'ミニターボ', 'スーパーターボ', 'ウルトラターボ'][tier] : (p.boostT > 0 ? 'ターボ中' : '');
  if (!tier && p.boostT > 0) tag.className = 'tag b' + Math.max(1, p.boostTier);
  const T = RULES.tiers, f = p.drift ? Math.min(1, p.driftT / T[2]) : 0, fill = $('driftFill');
  fill.style.width = (f * 100).toFixed(1) + '%'; fill.className = tier >= 3 ? 't3' : tier === 2 ? 't2' : '';
  // v5 cue: a corner is coming and the player hasn't drifted much yet -> say what to press (MK8DX ichikara: hold R and turn)
  const cue = driftCue(g), dl = $('driftLabel');
  const want = cue ? ($('touch').classList.contains('hidden') ? 'SPACEを押しながら曲がろう' : 'ドリフトを押しながら曲がろう') : p.drift && tier === 0 ? '押し続けて火花をためよう' : 'ドリフト';
  if (dl.textContent !== want) { dl.textContent = want; dl.classList.toggle('cue', !!cue || (p.drift && tier === 0)); }
}

// ---------------------------------------------------------------- perf + loop
const perfWin = []; let fps = 0, frameMs = 0, cpuMs = 0, lastDowngrade = 0, calls = 0, tris = 0;
let pixelReq = null;
let acc = 0, last = performance.now(), simT = 0;
// ?record=<fps>: deterministic video capture. The page runs no loop of its own; a capture script calls __rec.step()
// once per output frame (fixed dt), so the video is smooth however slow the renderer is. Timers and CSS animations
// follow the same virtual clock, and sound calls are logged (headless capture has no WebAudio) for an offline mixdown.
const REC = Number(Q.get('record')) || 0; let recSkip = false;
const bench = { on: Q.get('bench') === '1', frames: [], start: 0, result: null, warm: Number(Q.get('warm') || 3000), dur: Number(Q.get('dur') || 8000) };
function frame(now) {
  if (!REC) requestAnimationFrame(frame);
  const dtReal = Math.min(0.1, (now - last) / 1000); last = now;
  if (!ready) return;
  const c0 = performance.now();
  acc += dtReal; let n = 0;
  while (acc >= TICK && n < 6) {
    const inp = inputNow(); rig.userData.inp = inp; step(game, inp); if (!attract) record(rec, game); handleEvents(drainEvents(game)); acc -= TICK; n++;
    if (attract && game.over) game = createGame(seed, track);
  }
  if (n === 6) acc = 0;
  simT += dtReal;
  for (const f of ringFx) f.t -= dtReal; while (ringFx.length && ringFx[0].t <= 0) ringFx.shift();
  if (bannerT > 0 && (bannerT -= dtReal) <= 0) $('banner').classList.add('hidden');
  updateRig(dtReal, simT); updateGhost(simT); updateCamera(dtReal, simT); updateRings(simT); updateP(dtReal);
  world.update(simT);
  if (H) H.update(dtReal);
  audio.drive(Math.min(1, game.p.speed / RULES.boostSpeed), game.p.drift ? game.p.tier : -1, state === 'play' && game.phase === 'race');
  updateHud();
  renderer.info.reset();
  if (!recSkip) composer.render(dtReal);
  calls = renderer.info.render.calls; tris = renderer.info.render.triangles;
  if (pixelReq) { const r = pixelReq; pixelReq = null; r(readPixels()); }
  cpuMs = performance.now() - c0;
  // frame stats
  perfWin.push(dtReal * 1000); if (perfWin.length > 120) perfWin.shift();
  frameMs = perfWin.reduce((a, b) => a + b, 0) / perfWin.length; fps = 1000 / frameMs;
  if (qualityMode === 'auto' && state === 'play' && perfWin.length >= 120 && now - lastDowngrade > 3000 && frameMs > 18.5 && tierKey !== 'low' && !bench.on) {
    tierKey = ORDER[ORDER.indexOf(tierKey) + 1]; lastDowngrade = now; perfWin.length = 0; buildComposer(); pop('画質：' + TIERS[tierKey].name);
  }
  if (bench.on && state === 'play') {
    if (!bench.start) bench.start = now;
    const el = now - bench.start;
    if (el > bench.warm && el < bench.warm + bench.dur) bench.frames.push({ dt: dtReal * 1000, cpu: cpuMs, calls, tris });
    if (el >= bench.warm + bench.dur && !bench.result) {
      const d = bench.frames.map(f => f.dt).sort((a, b) => a - b), avg = d.reduce((a, b) => a + b, 0) / d.length;
      bench.result = { tier: tierKey, dpr: renderer.getPixelRatio(), size: [innerWidth, innerHeight], frames: d.length, avgMs: +avg.toFixed(2), fps: +(1000 / avg).toFixed(1), p95Ms: +d[Math.floor(d.length * 0.95)].toFixed(2), maxMs: +d[d.length - 1].toFixed(2),
        cpuMs: +(bench.frames.reduce((a, f) => a + f.cpu, 0) / bench.frames.length).toFixed(2), calls: Math.round(bench.frames.reduce((a, f) => a + f.calls, 0) / bench.frames.length), tris: Math.round(bench.frames.reduce((a, f) => a + f.tris, 0) / bench.frames.length), gl: glInfo, milfy: !!H?.vrm, hq: buildTier.hq };
    }
  }
}
function readPixels() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 36; const x = c.getContext('2d'); x.drawImage(canvas, 0, 0, 64, 36);
  const d = x.getImageData(0, 0, 64, 36).data; const set = new Set(); let bright = 0;
  for (let i = 0; i < d.length; i += 4) { set.add((d[i] >> 3) << 10 | (d[i + 1] >> 3) << 5 | (d[i + 2] >> 3)); if (d[i] + d[i + 1] + d[i + 2] > 300) bright++; }
  return { unique: set.size, bright };
}

// ---------------------------------------------------------------- boot
window.__game = {
  get ready() { return ready; }, get state() { return state; }, get riderAxes() { return H?.userData?.axes; }, get game() { return game; }, get hasMilfy() { return !!H; }, get ghostInfo() { return { kind: ghost?.kind, visible: ghostRig.visible, opacity: +ghostRig.userData.mat.opacity.toFixed(2), dist: +ghostRig.position.distanceTo(rig.position).toFixed(1) }; },
  get tier() { return tierKey; }, get fps() { return fps; }, get frameMs() { return frameMs; }, get cpuFrameMs() { return cpuMs; }, get calls() { return calls; }, get tris() { return tris; },
  get bench() { return bench.result; }, get gl() { return glInfo; }, programs: () => renderer.info.programs?.length || 0,
  samplePixels: () => new Promise(r => { pixelReq = r; }), start, setQuality,
};
if (REC) {
  let vnow = 0, vt = 0; const timers = [], alog = [];
  window.__rec = {
    begin() {
      vnow = last = performance.now();
      window.setTimeout = (fn, ms = 0) => { timers.push({ at: vt + ms / 1000, fn }); return 0; };
      for (const k of ['play', 'scene', 'drive']) audio[k] = (...a) => { alog.push([+vt.toFixed(4), k, ...a]); };
      alog.push([0, 'scene', state === 'title' ? 'title' : 'race']);
    },
    step(render = true) {
      recSkip = !render; const dt = 1 / REC; vt += dt; vnow += 1000 * dt;
      for (const a of document.getAnimations()) { a.pause(); a.currentTime = (a.currentTime || 0) + 1000 * dt; }
      frame(vnow);
      for (let i = 0; i < timers.length; i++) if (timers[i].at <= vt) { const f = timers.splice(i--, 1)[0].fn; f(); }
      return { t: vt, state, phase: game.phase, over: game.over };
    },
    start: () => start(),
    get audioLog() { return alog; },
  };
}
(async function boot() {
  const bar = $('loadbar').querySelector('i'), txt = $('loadtxt');
  const setP = (f, msg) => { bar.style.width = Math.round(f * 100) + '%'; if (msg) txt.textContent = msg; };
  try {
    buildComposer();
    initLoaders(renderer);
    setP(0.05, '空を読み込み中…');
    const sky = await loadSky(renderer);
    scene.background = sky.hdr; scene.environment = sky.env; scene.backgroundIntensity = 1.0; scene.environmentIntensity = 1.0;
    sunDir = sky.sunDir.clone(); if (sunDir.y < 0.35) { sunDir.y = 0.35; sunDir.normalize(); }
    scene.fog = new THREE.FogExp2(PALETTE.fog, 0.0009);
    setP(0.2, 'コースを読み込み中…');
    world = await buildWorld(scene, track, buildTier);
    board = makeBoard(world.boardMap); slip.add(board);
    rings = buildRings(); buildMinimap();
    setP(0.45, 'ミルフィを読み込み中…');
    try { await loadMilfy(setP); } catch (e) { console.warn('Milfy could not be loaded, using a stand-in:', e?.message || e); standIn(); }
    setP(1, '準備完了');
    ready = true;
    const b = $('startBtn'); b.disabled = false; b.innerHTML = '<span>スタート ▸ SPACE</span>';
    audio.load();
    if (Q.get('hidetitle') === '1') { $('title').classList.add('hidden'); attract = false; game.phase = 'countdown'; }
    if (Q.get('autostart') === '1' || bench.on) { resetRace('play'); if (bot || bench.on) { bot = true; } }
    // debug/screenshot aid: ?warp=<sec> fast-forwards the race with the bot driver (deterministic sim)
    const warp = Number(Q.get('warp')) || 0;
    if (warp && state === 'play') { for (let i = 0; i < warp * 60; i++) { step(game, botInput(game)); record(rec, game); const ev = drainEvents(game); if (ev.some(e => e.type === 'finish')) { handleEvents(ev); break; } } $('count').classList.add('hidden'); camInit = true; }
  } catch (e) { console.error(e); showErr('読み込みに失敗しました: ' + (e?.message || e)); }
})();
if (!REC) requestAnimationFrame(frame);
