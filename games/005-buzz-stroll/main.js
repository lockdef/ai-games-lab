// main.js — rendering, input, camera and HUD for 「ミルフィのバズさんぽ」.
// Controller method (sources in README / knowledge/visual/third-person-controller-threejs.md):
//  - camera-relative input: forward = flattened camera forward, right = forward x up (abratabia, shanebrumback)
//  - chase camera smoothed with 1 - exp(-rate*dt) (skills camera-systems/follow-and-framing §1, jolt-ts demo)
//  - ease the camera yaw back behind the character while she walks forward (shanebrumback)
//  - turn the character with a damper toward the move direction, not a snap (orangeduck "New Movement Model")
//  - idle/walk/run blend by speed (shared/humanoid.js), juice from skills game-feel: trauma shake, hit-stop
// v2 (kociden/sakurai-skill + Endfield look, see knowledge/design/sakurai-principles-applied.md):
//  - look-at point leads toward the movement direction (Sakurai: 注視点は操作方向に少しずらす)
//  - hit-stop on every hit, hit mark = drawn star shape with a dark backing, flash alternates dark/light,
//    small events shake vertically only, big ones in all directions (Sakurai effects/specs)
//  - the next rank is always on screen as あと○ (Sakurai: 目の前に吊るす), R = instant retry (遅さは罪)
import * as THREE from 'three';
import { loadHumanoid, applyGameLook } from '../../shared/humanoid.js';
import { createGame, step, drainEvents, TICK, FEEL, RULES, ROUND_TIME, rankFor, botInput, multiplierFor, nextRank, LEVEL } from './game-core.js';
import { buildWorld, shardGeometry, droneGeometry, toonMat, PALETTE } from './world.js';
import { GameAudio } from './audio.js';

const Q = new URLSearchParams(location.search);
const BOT = Q.get('bot') === '1';
const MODEL = Q.get('model') || '../../private-assets/milfy/milfy.web.vrm';
const ANIM = { idle: '../../private-assets/milfy/anim/idle.vrma', walk: '../../private-assets/milfy/anim/walk.vrma' };
const $ = id => document.getElementById(id);

// ---------------------------------------------------------------- renderer / scene
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(PALETTE.horizon, 26, 140); // light haze layering (游戏葡萄): far props fade to the pale horizon
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200);
camera.position.set(0, 2.5, 12);

// high-key, low-contrast daylight (GameRes 916280: 柔和、暗部不死黑): strong cool sky fill, grey-green bounce, one sun
const hemi = new THREE.HemisphereLight('#e2eaf6', '#a3ab96', 1.0);
scene.add(hemi);
const sun = new THREE.DirectionalLight(PALETTE.sun, 1.45);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
const SC = sun.shadow.camera; SC.left = -11; SC.right = 11; SC.top = 11; SC.bottom = -11; SC.near = 1; SC.far = 50;
sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.03;
const SUN_DIR = new THREE.Vector3(0.72, 0.66, 0.32).normalize(); // side-front key: gives the cel edge a readable shape (004 knowledge: warm key from the side)
scene.add(sun, sun.target);

const world = buildWorld(scene);

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
});

// ---------------------------------------------------------------- dynamic objects
const MAX_HEARTS = 64;
// ◆ like-shards: cel-shaded + an inverted-hull dark outline so they read on a bright, high-key floor
// (Sakurai effects: mix dark colours in; inverted hull per knowledge/visual/endfield-toon-look.md)
const heartMat = toonMat({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.28 });
const hearts = new THREE.InstancedMesh(shardGeometry(), heartMat, MAX_HEARTS);
hearts.instanceMatrix.setUsage(THREE.DynamicDrawUsage); hearts.castShadow = true; hearts.frustumCulled = false; hearts.count = 0;
scene.add(hearts);
const outlineMat = new THREE.MeshBasicMaterial({ color: '#17181b', side: THREE.BackSide });
const heartsOL = new THREE.InstancedMesh(shardGeometry().scale(1.22, 1.14, 1.22), outlineMat, MAX_HEARTS);
heartsOL.instanceMatrix = hearts.instanceMatrix; heartsOL.frustumCulled = false; heartsOL.count = 0; scene.add(heartsOL);
const HEART_COL = { low: new THREE.Color('#d6f3ff'), high: new THREE.Color('#b4ff3c'), gold: new THREE.Color('#ffd429'), drop: new THREE.Color('#ff9c5a') };
for (let i = 0; i < MAX_HEARTS; i++) hearts.setColorAt(i, HEART_COL.low);
// drop shadows under floating hearts make their height readable (platformer staple)
const blobs = new THREE.InstancedMesh(new THREE.CircleGeometry(0.28, 16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#2a2d32', transparent: true, opacity: 0.28, depthWrite: false }), MAX_HEARTS);
blobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage); blobs.frustumCulled = false; blobs.count = 0; blobs.renderOrder = 1;
scene.add(blobs);

const MAX_FLAMES = RULES.flameMax;
const flames = new THREE.InstancedMesh(droneGeometry(), toonMat({ vertexColors: true, emissive: '#ff5a1f', emissiveIntensity: 0.12 }), MAX_FLAMES);
flames.instanceMatrix.setUsage(THREE.DynamicDrawUsage); flames.castShadow = true; flames.frustumCulled = false; flames.count = 0;
for (let i = 0; i < MAX_FLAMES; i++) flames.setColorAt(i, new THREE.Color('#ffffff'));
scene.add(flames);
const flamesOL = new THREE.InstancedMesh(droneGeometry().translate(0, -0.62, 0).scale(1.1, 1.1, 1.1).translate(0, 0.62, 0), outlineMat, MAX_FLAMES);
flamesOL.instanceMatrix = flames.instanceMatrix; flamesOL.frustumCulled = false; flamesOL.count = 0; scene.add(flamesOL);
// hit mark: a drawn 8-point star with a dark backing (Sakurai: ヒットマークは形のはっきりしたもの、暗い色を混ぜる)
function starGeo(r0, r1, n = 8) { const sh = new THREE.Shape(); for (let i = 0; i <= n * 2; i++) { const a = i / (n * 2) * Math.PI * 2, r = i % 2 ? r0 : r1; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ShapeGeometry(sh); }
const hitMark = new THREE.Group();
{ const back = new THREE.Mesh(starGeo(0.3, 0.95), new THREE.MeshBasicMaterial({ color: '#17181b', depthTest: false, fog: false }));
  const fore = new THREE.Mesh(starGeo(0.22, 0.75), new THREE.MeshBasicMaterial({ color: '#ffd429', depthTest: false, fog: false })); fore.position.z = 0.01;
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, fog: false })); core.position.z = 0.02;
  hitMark.add(back, fore, core); hitMark.renderOrder = 10; hitMark.children.forEach(c => { c.renderOrder = 10; }); hitMark.visible = false; scene.add(hitMark); }
let hitMarkT = 0;
function showHitMark(x, y, z, col = '#ffd429', size = 1) { hitMark.position.set(x, y, z); hitMark.children[1].material.color.set(col); hitMark.userData.size = size; hitMarkT = 0.16; hitMark.visible = true; }
// post shockwave ring: dark band + yellow edge, expands once (release of tension)
const wave = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd429', transparent: true, depthWrite: false, side: THREE.DoubleSide }));
const waveDark = new THREE.Mesh(new THREE.RingGeometry(0.7, 0.85, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#17181b', transparent: true, depthWrite: false, side: THREE.DoubleSide }));
wave.add(waveDark); wave.visible = false; scene.add(wave); let waveT = 0;

// burst particles (tiny hearts), preallocated pool
const NP = 64;
const parts = new THREE.InstancedMesh(shardGeometry().scale(0.45, 0.45, 0.45), toonMat({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.3 }), NP);
parts.instanceMatrix.setUsage(THREE.DynamicDrawUsage); parts.frustumCulled = false; parts.count = NP;
const P_POS = new Float32Array(NP * 3), P_VEL = new Float32Array(NP * 3), P_LIFE = new Float32Array(NP); let pNext = 0;
for (let i = 0; i < NP; i++) parts.setColorAt(i, HEART_COL.low);
scene.add(parts);

// 映えスポット: progress ring + soft light column + floating phone
const spotGroup = new THREE.Group(); scene.add(spotGroup);
const ringMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { uProg: { value: 1 }, uCol: { value: new THREE.Color(PALETTE.yellow) }, uHurry: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform float uProg, uHurry; uniform vec3 uCol; varying vec2 vUv;
    void main(){ vec2 p = vUv*2.0-1.0; float r = length(p); float a = atan(p.x, p.y)/6.2831853+0.5;
      // HUD-like ring: dark band, yellow progress split into ticks, hairline inner circle (Endfield UI language)
      float band = step(0.8, r)*step(r, 1.0); float hair = step(0.70, r)*step(r, 0.72); float inner = step(r, 0.70)*0.12;
      float tick = step(0.12, fract(a*36.0));
      if (band < 0.5 && hair < 0.5 && inner <= 0.0) discard;
      vec3 c = mix(uCol, vec3(1.0,0.42,0.24), uHurry);
      float on = step(a, uProg) * tick;
      vec3 col = band > 0.5 ? mix(vec3(0.09,0.094,0.106), c, on) : (hair > 0.5 ? vec3(0.09,0.094,0.106) : c);
      gl_FragColor = vec4(col, band > 0.5 || hair > 0.5 ? 1.0 : inner); }`,
});
const ring = new THREE.Mesh(new THREE.PlaneGeometry(2 * RULES.spotRadius + 0.4, 2 * RULES.spotRadius + 0.4).rotateX(-Math.PI / 2), ringMat);
ring.position.y = 0.03; spotGroup.add(ring);
const beam = new THREE.Mesh(new THREE.CylinderGeometry(RULES.spotRadius * 0.9, RULES.spotRadius, 4.5, 32, 1, true),
  new THREE.MeshBasicMaterial({ color: PALETTE.lime, transparent: true, opacity: 0.14, depthWrite: false, side: THREE.DoubleSide, fog: false }));
beam.position.y = 2.25; spotGroup.add(beam);
// floating ◆ uplink marker (yellow with a dark hull) + a lime laser to the relay tower top, like the AIC links
const phone = new THREE.Group();
{
  const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.34).scale(1, 1.4, 1), toonMat({ color: PALETTE.yellow, emissive: PALETTE.yellow, emissiveIntensity: 0.25 }));
  const ol = new THREE.Mesh(new THREE.OctahedronGeometry(0.34).scale(1.2, 1.6, 1.2), outlineMat);
  const frame = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.025, 4, 4), new THREE.MeshBasicMaterial({ color: '#17181b' })); frame.rotation.z = Math.PI / 4;
  phone.add(d, ol, frame); phone.position.y = 2.6; spotGroup.add(phone);
}
const TOWER_TOP = new THREE.Vector3(0, LEVEL.solids[0].h + 7.65, 0);
const uplink = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 1).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ color: PALETTE.lime, transparent: true, opacity: 0.7, depthWrite: false }));
uplink.visible = false; scene.add(uplink);
// guide arrow on the ground around Milfy pointing at the active spot
const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 3).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: PALETTE.yellow }));
arrow.position.y = 0.08; scene.add(arrow);

// ---------------------------------------------------------------- the character
const avatar = new THREE.Group(); scene.add(avatar);
let H = null; // Humanoid
function placeholder() { // only if the private model cannot be fetched (never blocks the game)
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.8, 4, 12), toonMat({ color: PALETTE.ink })); body.position.y = 0.7;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), toonMat({ color: PALETTE.pink })); head.position.y = 1.4;
  for (const x of [-0.2, 0.2]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 8), toonMat({ color: PALETTE.ink })); e.position.set(x, 1.66, 0); g.add(e); }
  g.add(body, head); g.traverse(o => { o.castShadow = true; }); return g;
}

async function fetchWithRetry(url, { tries = 3, timeout = 30000, onBytes } = {}) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), timeout);
    try {
      const res = await fetch(url, { signal: ctl.signal, cache: 'force-cache' });
      if (!res.ok) throw new Error(res.status + ' ' + url);
      const total = +res.headers.get('content-length') || 0;
      if (!res.body || !onBytes) { const b = await res.arrayBuffer(); clearTimeout(to); return b; }
      const reader = res.body.getReader(); const chunks = []; let got = 0;
      for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); got += value.length; onBytes(got, total); }
      clearTimeout(to);
      const out = new Uint8Array(got); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
      return out.buffer;
    } catch (e) { clearTimeout(to); lastErr = e; await new Promise(r => setTimeout(r, 400 * (i + 1))); }
  }
  throw lastErr;
}
const blobUrl = buf => URL.createObjectURL(new Blob([buf]));

// Endfield-style cel pass on Milfy's MToon (sources: techartnomad 735 / Merci endfield-toon-07 / knowledge/visual/endfield-toon-look.md)
//  * hard 2-band edge (toony 0.96) and a COOL, fairly bright shadow colour: base x (0.70, 0.76, 0.93) instead of the
//    model's near-white shade (0.93) — that near-white shade is why v1 looked flat, "not toon".
//  * thin, light-following rim (rimLightingMix 1 ~ Endfield rim x shadow), fresnel power 7 = narrow band.
//  * face: no SDF map exists for this model, so the standard stand-in is used — push the face's shading shift up so
//    N·L never paints blotchy shadows on the face (Merci 07: 面部不能直接用法线光照), keep the cool tint for the edge.
//  * outline: thicker inverted hull, dark warm-plum instead of pure black (darkened, saturated base colour).
function endfieldToon(h) {
  h.vrm.scene.traverse(m => {
    if (!m.isMesh) return;
    for (const mat of (Array.isArray(m.material) ? m.material : [m.material])) {
      if (!mat.isMToonMaterial) continue;
      const face = /face/i.test(mat.name);
      if (!mat.isOutline) {
        mat.shadeColorFactor?.setRGB(0.70, 0.76, 0.93, THREE.SRGBColorSpace);
        if (face) { mat.shadingShiftFactor = 0.55; mat.shadeColorFactor?.setRGB(0.86, 0.84, 0.95, THREE.SRGBColorSpace); }
        if ('rimLightingMixFactor' in mat) mat.rimLightingMixFactor = 1;
        if ('giEqualizationFactor' in mat) mat.giEqualizationFactor = 0.9;
      } else {
        mat.outlineColorFactor?.set('#2f2430');
        if (mat.outlineWidthFactor != null) mat.outlineWidthFactor *= 1.6;
        if ('outlineLightingMixFactor' in mat) mat.outlineLightingMixFactor = 0.4;
      }
      mat.needsUpdate = true;
    }
  });
}

async function loadMilfy() {
  const bar = $('loadbar').querySelector('i'), txt = $('loadtxt');
  const setP = (f, msg) => { bar.style.width = Math.round(f * 100) + '%'; if (msg) txt.textContent = msg; };
  try {
    const [vrm, idle, walk] = await Promise.all([
      fetchWithRetry(MODEL, { onBytes: (g, t) => setP(t ? 0.85 * g / t : 0.4, 'ミルフィを呼んでいます… ' + (g / 1048576).toFixed(1) + 'MB') }),
      fetchWithRetry(ANIM.idle), fetchWithRetry(ANIM.walk),
    ]);
    setP(0.9, 'おめかし中…');
    const urls = [blobUrl(vrm), blobUrl(idle), blobUrl(walk)];
    H = await loadHumanoid({ url: urls[0], anims: { idle: urls[1], walk: urls[2] }, height: 1.6, walkSpeed: 1.3, runSpeed: 3.4 });
    urls.forEach(u => URL.revokeObjectURL(u));
    applyGameLook(H, { toony: 0.96, shift: -0.08, rimColor: '#fff1dc', rimStrength: 0.6, rimPower: 7 });
    endfieldToon(H);
    H.vrm.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
    avatar.add(H.root);
    setP(1, 'じゅんび完了！');
  } catch (e) {
    console.warn('Milfy could not be loaded, using a stand-in:', e?.message || e);
    avatar.add(placeholder());
    setP(1, 'モデルを読めなかったので代役で遊べます');
  }
}

// ---------------------------------------------------------------- input
const keys = new Set();
const input = { mx: 0, mz: 0, jump: false };
let stickX = 0, stickY = 0, touchJump = false, camSpin = 0, dragging = false, lastDragX = 0;
const audio = new GameAudio(); audio.load();
addEventListener('keydown', e => {
  if (e.repeat) { if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); return; }
  keys.add(e.code);
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  audio.unlock();
  if (e.code === 'KeyM') { const m = audio.toggleMute(); $('muteLbl').textContent = m ? 'M 消音中' : 'M 音あり'; }
  if (e.code === 'Space' || e.code === 'Enter') { if (state === 'title' && ready) startGame(); else if (state === 'result' && resultT > 0.6) startGame(); }
  if (e.code === 'KeyR' && ready && (state === 'play' || state === 'result')) startGame(); // instant retry (Sakurai: 遅さは罪)
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
canvas.addEventListener('pointerdown', e => { dragging = true; lastDragX = e.clientX; audio.unlock(); if (e.pointerType !== 'mouse') $('touch').classList.remove('hidden'); });
addEventListener('pointerup', () => { dragging = false; });
addEventListener('pointermove', e => { if (dragging && state === 'play') { camYawTarget -= (e.clientX - lastDragX) * 0.006; lastDragX = e.clientX; } });
$('startBtn').addEventListener('click', () => { audio.unlock(); if (ready) startGame(); });
$('againBtn').addEventListener('click', () => { audio.unlock(); startGame(); });
addEventListener('touchstart', () => $('touch').classList.remove('hidden'), { once: true, passive: true });
{
  const st = $('stick'), knob = st.querySelector('i'); let id = null;
  const upd = e => { const r = st.getBoundingClientRect(); let x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } stickX = x; stickY = -y; knob.style.transform = `translate(${x * 40}px,${y * 40}px)`; };
  st.addEventListener('pointerdown', e => { id = e.pointerId; st.setPointerCapture(id); upd(e); audio.unlock(); e.stopPropagation(); });
  st.addEventListener('pointermove', e => { if (e.pointerId === id) upd(e); });
  st.addEventListener('pointerup', () => { id = null; stickX = stickY = 0; knob.style.transform = ''; });
  const jb = $('jumpBtn');
  jb.addEventListener('pointerdown', e => { touchJump = true; audio.unlock(); if (state !== 'play') { if (state === 'title' && ready) startGame(); else if (state === 'result' && resultT > 1) startGame(); } e.stopPropagation(); });
  jb.addEventListener('pointerup', () => { touchJump = false; });
}
// radial deadzone + rescale (skills input-systems §2)
function deadzone(x, y, dead = 0.18) { const l = Math.hypot(x, y); if (l < dead) return [0, 0]; const k = Math.min(1, (l - dead) / (1 - dead)) / l; return [x * k, y * k]; }

// ---------------------------------------------------------------- state
let state = 'loading', ready = false, game = null, resultT = 0, hitStop = 0, trauma = 0, traumaV = 0, flashT = 0, flashKind = 'light';
let camYaw = Math.PI, camYawTarget = Math.PI, visYaw = Math.PI, squash = 0, stepAcc = 0, lastStock = 0;
const camPos = new THREE.Vector3(0, 3, 12), camLook = new THREE.Vector3(0, 1, 6);
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), lookTgt = new THREE.Vector3(), TMPC = new THREE.Color();
const M4 = new THREE.Matrix4(), QT = new THREE.Quaternion(), SV = new THREE.Vector3(), EU = new THREE.Euler(), PV = new THREE.Vector3();
const showOnly = id => { for (const s of ['title', 'hud', 'result']) $(s).classList.toggle('hidden', s !== id); };

function startGame() {
  game = createGame(Q.get('seed') ? +Q.get('seed') : (Date.now() & 0xffff));
  state = 'play'; showOnly('hud'); hitStop = 0; trauma = 0; acc = 0;
  const P = game.player; visYaw = P.yaw; camYaw = camYawTarget = P.yaw;
  camPos.set(P.x - Math.sin(camYaw) * 6, 3, P.z - Math.cos(camYaw) * 6);
  lastStock = 0; $('toasts').innerHTML = '';
  if (H) { H.clearExpressions(); H.lookAt(null); }
  audio.play('start'); toast('<i>//</i> 配信開始 — ◆を集めて <b>UPLINK</b> へ。炎上くんは踏める', '');
}

function endGame(ev) {
  state = 'result'; resultT = 0; showOnly('result');
  const r = ev.rank;
  $('rankId').textContent = r.id; $('rankTitle').textContent = r.title; $('rankLine').textContent = r.line;
  $('rLikes').textContent = game.likes.toLocaleString('ja-JP'); $('rPosts').textContent = game.posts;
  $('rCombo').textContent = game.maxCombo; $('rBest').textContent = game.bestPost.toLocaleString('ja-JP');
  $('rHearts').textContent = game.collected; $('rHits').textContent = game.hits; $('rStomps').textContent = game.stomps; $('rRisky').textContent = game.riskyPosts;
  audio.play('end'); if ('SAB'.includes(r.id)) setTimeout(() => audio.play('win'), 700);
  if (H) H.emote('SABC'.includes(r.id) ? 'joy' : 'sorrow', 999);
}

// ---------------------------------------------------------------- HUD helpers
function toast(html, cls) {
  const t = document.createElement('div'); t.className = 'toast ' + (cls || ''); t.innerHTML = html;
  const box = $('toasts'); box.prepend(t); while (box.children.length > 4) box.lastChild.remove();
  setTimeout(() => t.remove(), 3100);
}
const POPS = []; for (let i = 0; i < 12; i++) { const d = document.createElement('div'); d.className = 'pop'; d.style.opacity = 0; $('pops').appendChild(d); POPS.push({ el: d, t: 9, x: 0, y: 0, z: 0 }); }
let popNext = 0;
function pop(text, x, y, z, cls = '') { const p = POPS[popNext]; popNext = (popNext + 1) % POPS.length; p.el.textContent = text; p.el.className = 'pop ' + cls; p.t = 0; p.x = x; p.y = y; p.z = z; }
function burst(x, y, z, n, col) {
  for (let k = 0; k < n; k++) {
    const i = pNext; pNext = (pNext + 1) % NP;
    P_POS[i * 3] = x; P_POS[i * 3 + 1] = y; P_POS[i * 3 + 2] = z;
    const a = Math.random() * 6.283, s = 1.5 + Math.random() * 2;
    P_VEL[i * 3] = Math.cos(a) * s; P_VEL[i * 3 + 1] = 2.5 + Math.random() * 2.5; P_VEL[i * 3 + 2] = Math.sin(a) * s;
    P_LIFE[i] = 0.7 + Math.random() * 0.3; parts.setColorAt(i, col);
  }
  parts.instanceColor.needsUpdate = true;
}
const fmtTime = s => { s = Math.ceil(s); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
let hudCache = {};
function setText(id, v) { if (hudCache[id] !== v) { hudCache[id] = v; $(id).textContent = v; } }

// ---------------------------------------------------------------- events -> juice
function handleEvents(evs) {
  for (const e of evs) {
    switch (e.type) {
      case 'pickup': {
        audio.play('pickup', { pitch: e.kind === 'gold' ? 1.25 : e.kind === 'high' ? 1.1 : 1 });
        burst(e.x, e.y, e.z, e.kind === 'gold' ? 10 : 5, HEART_COL[e.kind]);
        pop('+' + e.value, e.x, e.y + 0.4, e.z, e.kind === 'gold' ? 'gold' : '');
        if (e.kind === 'gold') { toast('<i>RARE</i> <b>金の◆</b> +10', 'gold'); traumaV = Math.min(1, traumaV + 0.35); hitStop = 0.04; }
        break;
      }
      case 'jump': audio.play('jump'); squash = -0.12; break;
      case 'djump': audio.play('djump'); squash = -0.16; burst(e.x, e.y + 0.2, e.z, 4, HEART_COL.low); break;
      case 'land': if (e.impact > 4) { audio.play('land', { gain: Math.min(1, e.impact / 9) }); squash = Math.min(0.24, 0.08 + e.impact * 0.018); if (e.impact > 8) traumaV = Math.min(1, traumaV + 0.25); } break;
      case 'stomp': {
        // the drone is the receiver: big pause on it, small on her (one global stop, so keep it short)
        hitStop = 0.085; traumaV = Math.min(1, traumaV + 0.45); squash = 0.22;
        audio.play('stomp', { pitch: 1 + Math.min(0.4, (e.chain - 1) * 0.12) }); audio.duck(0.4);
        showHitMark(e.x, e.y, e.z, '#ff8a3a', 1.1); burst(e.x, e.y, e.z, 8, HEART_COL.drop);
        pop((e.chain > 1 ? e.chain + '連 ' : '') + '踏んだ +' + e.bonus, e.x, e.y + 1.0, e.z, 'gold');
        if (e.chain === 1 && game.stomps === 1) toast('<i>TIP</i> 踏めば ◆+2、空中で続けて踏むと倍々', 'gold');
        else if (e.chain > 1) toast(`<i>CHAIN</i> 連続踏みつけ <b>×${e.chain}</b>`, 'gold');
        if (H) H.emote('fun', 0.8);
        break;
      }
      case 'post': {
        hitStop = 0.14; flashT = 0.22; flashKind = 'light'; trauma = Math.min(1, trauma + 0.3);
        wave.position.set(e.x, 0.06, e.z); wave.visible = true; waveT = 0; // ギュッとしてパッと解消: the release is visible
        audio.play('shutter'); setTimeout(() => audio.play(e.combo >= 3 || e.big ? 'combo' : 'post'), 140); audio.duck(1.2);
        if (H) H.emote('joy', 1.8);
        const big = e.big ? ' まとめ投稿' : '', risky = e.risky ? ' ヒヤヒヤ×1.3' : '';
        toast(`<i>POST</i> ${e.name} <b>♥${e.likes.toLocaleString('ja-JP')}</b> ×${e.mult.toFixed(1)}${big}${risky}`, e.big || e.risky ? 'gold' : '');
        pop('♥' + e.likes.toLocaleString('ja-JP'), e.x, 2.4, e.z, 'gold');
        { const nr = nextRank(game.likes), pr = nextRank(game.likes - e.likes); if (pr && (!nr || nr.at !== pr.at)) setTimeout(() => { toast(`<i>RANK UP</i> <b>${pr.title}</b> 到達！`, 'gold'); audio.play('combo'); }, 600); }
        burst(e.x, 1.2, e.z, 16, HEART_COL.high);
        const el = $('likes'); el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
        break;
      }
      case 'spotExpire': if (e.lostCombo > 0) toast(`<i>LOST</i> 旬が過ぎた… CHAIN ${e.lostCombo} → 0`, 'bad'); audio.play('lose', { gain: 0.6 }); break;
      case 'hit': {
        hitStop = 0.12; trauma = Math.min(1, trauma + 0.6); flashT = 0.2; flashKind = 'dark'; squash = -0.2;
        showHitMark(e.x, e.y + 0.9, e.z, '#ff5a3a', 1.3);
        audio.play('hit'); if (e.lost > 0) setTimeout(() => audio.play('lose'), 120); audio.duck(0.8);
        if (H) H.emote('sorrow', 1.6);
        toast(e.lost > 0 ? `<i>ALERT</i> 炎上！ 下書きの ◆${e.lost} が散らばった — 拾い直せ` : '<i>ALERT</i> 炎上くんに接触', 'bad');
        pop(e.lost > 0 ? '-' + e.lost : '炎上', e.x, e.y + 1.9, e.z, 'bad');
        break;
      }
      case 'flameSpawn': toast('<i>WARNING</i> 炎上くんが増えた', 'bad'); break;
      case 'warn': audio.play('warn'); toast(`<i>TIME</i> のこり ${e.left} 秒`, 'bad'); break;
      case 'end': endGame(e); break;
    }
  }
}

// ---------------------------------------------------------------- per-frame updates
function readInput() {
  let ix = 0, iy = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) iy += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) iy -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
  const [sx, sy] = deadzone(stickX, stickY); ix += sx; iy += sy;
  const l = Math.hypot(ix, iy); if (l > 1) { ix /= l; iy /= l; }
  // camera-relative: forward = flattened camera forward, right = forward x up
  const fx = Math.sin(camYaw), fz = Math.cos(camYaw);
  input.mx = fx * iy - fz * ix; input.mz = fz * iy + fx * ix;
  input.jump = keys.has('Space') || touchJump;
  camSpin = (keys.has('KeyE') ? 1 : 0) - (keys.has('KeyQ') ? 1 : 0);
  return iy;
}
const angDiff = (a, b) => { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);

let acc = 0;
function updatePlay(dt) {
  const fwd = readInput();
  if (BOT) botInput(game, input);
  if (hitStop > 0) hitStop -= dt;
  else {
    acc += Math.min(dt, 0.1);
    let n = 0;
    while (acc >= TICK && n < 6 && !game.over) { step(game, input); acc -= TICK; n++; }
    handleEvents(drainEvents(game));
  }
  if (state !== 'play') return;
  const P = game.player;
  const hs = Math.hypot(P.vx, P.vz);
  // camera yaw: player-controlled, plus gentle auto-align behind her while walking forward
  camYawTarget += camSpin * 2.2 * dt;
  if (hs > 1 && fwd > 0.3 && !dragging && camSpin === 0) camYawTarget += angDiff(camYawTarget, P.yaw) * damp(0.9, dt);
  if (BOT) camYawTarget += angDiff(camYawTarget, P.yaw) * damp(1.2, dt);
  camYaw += angDiff(camYaw, camYawTarget) * damp(10, dt);
  // character facing: exponential damper toward the move direction (half-life ~70 ms)
  visYaw += angDiff(visYaw, P.yaw) * damp(10, dt);
  avatar.position.set(P.x, P.y, P.z);
  avatar.rotation.set(Math.min(0.12, hs / FEEL.topSpeed * 0.1) * (P.grounded ? 1 : 0.3), visYaw, 0);
  squash += (0 - squash) * damp(14, dt);
  avatar.scale.set(1 - squash * 0.5, 1 + squash, 1 - squash * 0.5);
  avatar.visible = !(P.invuln > 0 && Math.floor(P.invuln * 14) % 2 === 0);
  if (H) {
    H.setSpeed(P.grounded ? hs : hs * 0.35);
    // she glances at the nearest heart within 4 m
    let best = null, bd = 16;
    for (const h of game.hearts) { const d = (h.x - P.x) ** 2 + (h.z - P.z) ** 2; if (d < bd) { bd = d; best = h; } }
    if (best) { lookTgt.set(best.x, best.y, best.z); H.lookAt(lookTgt); } else H.lookAt(null);
  }
  // footsteps follow cadence
  if (P.grounded && hs > 0.8) { stepAcc += dt * (1.6 + hs * 0.55); if (stepAcc > 1) { stepAcc = 0; audio.play('step'); } } else stepAcc = 0.6;

  // chase camera
  const dist = 5.2, height = 2.45;
  tmpV.set(P.x - Math.sin(camYaw) * dist, P.y * 0.6 + height, P.z - Math.cos(camYaw) * dist);
  camPos.lerp(tmpV, damp(9, dt));
  // look-at leads toward where she is heading (Sakurai: 注視点はキャラに固定せず、操作方向に少しずらす)
  tmpV2.set(P.x + Math.sin(camYaw) * 1.2 + P.vx * 0.28, P.y * 0.7 + 1.15, P.z + Math.cos(camYaw) * 1.2 + P.vz * 0.28);
  camLook.lerp(tmpV2, damp(12, dt));

  // HUD
  setText('likes', game.likes.toLocaleString('ja-JP'));
  { const nr = nextRank(game.likes);
    setText('nextRank', nr ? `NEXT ▸ ${nr.title}` : 'MAX ▸ 神バズ');
    setText('nextNeed', nr ? 'あと ' + nr.need.toLocaleString('ja-JP') : '達成');
    const prev = [0, 800, 2000, 3800, 6000].filter(v => v <= game.likes).pop();
    const f = nr ? (game.likes - prev) / (nr.at - prev) : 1; const bw = Math.round(f * 100) + '%';
    if (hudCache.bar !== bw) { hudCache.bar = bw; $('rankBar').style.width = bw; } }
  setText('time', fmtTime(game.timeLeft));
  $('hud').querySelector('.timer').classList.toggle('low', game.timeLeft <= 30);
  setText('stock', String(P.stock));
  const m = multiplierFor(game.combo, P.stock);
  setText('mult', '×' + m.toFixed(1) + (P.stock >= RULES.bigStock ? ' まとめ' : ''));
  setText('combo', 'CHAIN ' + game.combo);
  $('combo').classList.toggle('off', game.combo === 0);
  $('hud').querySelector('.draft').classList.toggle('big', P.stock >= RULES.bigStock);
  if (P.stock > lastStock && P.stock >= RULES.chaseStock && lastStock < RULES.chaseStock) toast('<i>CAUTION</i> ◆8以上 — 炎上くんが寄ってくる（近くで投稿すると×1.3）', 'bad');
  lastStock = P.stock;
}

function updateWorldVisuals(t, dt) {
  if (!game) { spotGroup.visible = false; arrow.visible = false; return; }
  const P = game.player;
  // hearts
  let n = 0;
  for (const h of game.hearts) {
    if (n >= MAX_HEARTS) break;
    const age = h.life === Infinity ? 9 : RULES.dropLife - h.life;
    let s = Math.min(1, age * 5) * (h.kind === 'gold' ? 1.25 : h.kind === 'drop' ? 0.8 : 1);
    if (h.life < 1.5) s *= (Math.floor(h.life * 10) % 2) ? 1 : 0.4;
    const y = h.y + Math.sin(t * 2.4 + h.phase) * 0.12;
    QT.setFromEuler(EU.set(0, t * 1.8 + h.phase, 0));
    M4.compose(PV.set(h.x, y, h.z), QT, SV.set(s, s, s)); hearts.setMatrixAt(n, M4);
    hearts.setColorAt(n, HEART_COL[h.kind]);
    const gy = (h.kind === 'high' || h.kind === 'gold') ? h.y - (h.kind === 'gold' ? 2.9 : 2.2) - 0.25 : h.y - 0.72;
    const bs = h.kind === 'low' || h.kind === 'drop' ? 0.9 : 0.7;
    M4.makeScale(bs, 1, bs).setPosition(h.x, Math.max(0.02, gy + 0.03), h.z); blobs.setMatrixAt(n, M4);
    n++;
  }
  hearts.count = n; blobs.count = n; heartsOL.count = n;
  hearts.instanceMatrix.needsUpdate = true; blobs.instanceMatrix.needsUpdate = true; if (hearts.instanceColor) hearts.instanceColor.needsUpdate = true;
  // flames
  let f = 0;
  for (const fl of game.flames) {
    const stun = fl.stun > 0;
    const ch = fl.chasing ? 1.18 : 1;
    const sy = ch * (1 + Math.sin(t * 9 + fl.phase) * 0.07), sx = ch * (1 - Math.sin(t * 9 + fl.phase) * 0.04);
    if (stun) { // knocked out: flattened, tipped over, spinning slowly, greyed
      const blink = fl.stun < 1 && Math.floor(fl.stun * 10) % 2;
      QT.setFromEuler(EU.set(0.9, t * 2 + fl.phase, 0.3));
      M4.compose(PV.set(fl.x, -0.25, fl.z), QT, SV.set(1.1, 0.6, 1.1)); flames.setColorAt(f, TMPC.set(blink ? '#ffffff' : '#7a7d82'));
    } else {
      const face = Math.atan2(camera.position.x - fl.x, camera.position.z - fl.z) * 0.5 + Math.atan2(game.player.x - fl.x, game.player.z - fl.z) * 0.5;
      QT.setFromEuler(EU.set(0, face, Math.sin(t * 3 + fl.phase) * 0.12));
      M4.compose(PV.set(fl.x, 0.15 + Math.abs(Math.sin(t * 5 + fl.phase)) * 0.12, fl.z), QT, SV.set(sx, sy, sx)); flames.setColorAt(f, TMPC.set(fl.chasing ? '#ffd2c0' : '#ffffff'));
    }
    flames.setMatrixAt(f++, M4);
  }
  flames.count = f; flamesOL.count = f; flames.instanceMatrix.needsUpdate = true; if (flames.instanceColor) flames.instanceColor.needsUpdate = true;
  if (hitMarkT > 0) { hitMarkT -= dt; const k = (hitMark.userData.size || 1) * (0.6 + hitMarkT / 0.16 * 0.7); hitMark.scale.set(k, k, k); hitMark.quaternion.copy(camera.quaternion); hitMark.rotateZ(t * 3); hitMark.visible = hitMarkT > 0; }
  if (wave.visible) { waveT += dt; const k = 0.6 + waveT * 14; wave.scale.set(k, 1, k); wave.material.opacity = waveDark.material.opacity = Math.max(0, 1 - waveT / 0.35); if (waveT > 0.35) wave.visible = false; }
  // spot
  spotGroup.visible = state === 'play';
  const S = game.spot;
  spotGroup.position.set(S.x, 0, S.z);
  ringMat.uniforms.uProg.value = S.life / S.max; ringMat.uniforms.uHurry.value = S.life < 4 ? 1 : 0;
  phone.rotation.y = t * 1.6; phone.position.y = 2.6 + Math.sin(t * 2) * 0.12;
  uplink.visible = state === 'play';
  if (uplink.visible) { PV.set(S.x, 2.6, S.z); uplink.position.copy(PV); uplink.lookAt(TOWER_TOP); uplink.scale.set(1, 1, PV.distanceTo(TOWER_TOP)); uplink.material.opacity = 0.45 + 0.25 * Math.sin(t * 8); }
  beam.material.opacity = 0.12 + 0.06 * Math.sin(t * 4);
  // guide arrow
  const dx = S.x - P.x, dz = S.z - P.z, dd = Math.hypot(dx, dz);
  arrow.visible = state === 'play' && dd > 2.6 && P.stock > 0;
  if (arrow.visible) { arrow.position.set(P.x + dx / dd * 1.0, P.y + 0.08, P.z + dz / dd * 1.0); arrow.rotation.set(0, Math.atan2(dx, dz), 0); }
  // particles
  for (let i = 0; i < NP; i++) {
    if (P_LIFE[i] > 0) {
      P_LIFE[i] -= dt; P_VEL[i * 3 + 1] -= 9 * dt;
      P_POS[i * 3] += P_VEL[i * 3] * dt; P_POS[i * 3 + 1] += P_VEL[i * 3 + 1] * dt; P_POS[i * 3 + 2] += P_VEL[i * 3 + 2] * dt;
      const s = Math.max(0, P_LIFE[i]) * 1.2;
      QT.setFromEuler(EU.set(0, t * 6 + i, 0)); M4.compose(PV.set(P_POS[i * 3], P_POS[i * 3 + 1], P_POS[i * 3 + 2]), QT, SV.set(s, s, s));
    } else M4.makeScale(0, 0, 0);
    parts.setMatrixAt(i, M4);
  }
  parts.instanceMatrix.needsUpdate = true;
}

function updateDomOverlays(dt) {
  const w = innerWidth, h = innerHeight;
  for (const p of POPS) {
    if (p.t > 1.1) { if (p.el.style.opacity !== '0') p.el.style.opacity = 0; continue; }
    p.t += dt;
    PV.set(p.x, p.y + p.t * 0.9, p.z).project(camera);
    const x = (PV.x * 0.5 + 0.5) * w, y = (-PV.y * 0.5 + 0.5) * h, s = p.t < 0.12 ? 0.6 + p.t * 4 : 1;
    p.el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%) scale(${s})`;
    p.el.style.opacity = p.t > 0.75 ? Math.max(0, 1 - (p.t - 0.75) / 0.35) : 1;
  }
  const tag = $('spotTag');
  if (state === 'play' && game) {
    const S = game.spot;
    PV.set(S.x, 3.4, S.z).project(camera);
    let x = (PV.x * 0.5 + 0.5) * w, y = (-PV.y * 0.5 + 0.5) * h;
    const behind = PV.z > 1, edge = behind || x < 60 || x > w - 60 || y < 90 || y > h - 50;
    if (behind) { x = w - x; y = h - 60; }
    x = Math.min(w - 110, Math.max(110, x)); y = Math.min(h - 60, Math.max(100, y));
    tag.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`;
    setText('spotName', S.name); setText('spotTime', String(Math.ceil(S.life)));
    tag.classList.toggle('hurry', S.life < 4); tag.classList.toggle('edge', edge);
  }
  // flash alternates dark/light instead of a pure white wash (Sakurai: 白一色はコントラストが下がる)
  const fl = $('flash');
  if (flashT > 0) {
    flashT -= dt; fl.style.display = 'block';
    const ph = Math.floor(flashT * 30) % 2, dark = flashKind === 'dark' ? !ph : ph;
    fl.style.background = dark ? '#151619' : '#f2f2ee';
    fl.style.opacity = Math.max(0, flashT / 0.22) * (dark ? 0.35 : 0.55);
  }
  else if (fl.style.display !== 'none') fl.style.display = 'none';
}

// title / result camera framing: a three-quarter portrait of Milfy by the fountain
function updateShowcase(t, dt) {
  const P = { x: 0, y: 0, z: 6.2 };
  avatar.position.set(P.x, 0, P.z); avatar.scale.set(1, 1, 1); avatar.visible = true;
  const faceYaw = Math.atan2(camera.position.x - P.x, camera.position.z - P.z);
  visYaw += angDiff(visYaw, faceYaw - 0.25) * damp(4, dt); avatar.rotation.set(0, visYaw, 0);
  if (H) { H.setSpeed(0); H.lookAt(null); }
  // knees-up three-quarter portrait on the right third, low camera = heroic (Endfield key-art framing)
  const titleShot = state !== 'result';
  tmpV.set(P.x + (titleShot ? 0.42 : -0.45), titleShot ? 1.08 : 1.1, P.z + (titleShot ? 1.5 : 1.6));
  tmpV2.set(P.x + (titleShot ? -0.42 : 0.45), titleShot ? 1.12 : 1.1, P.z);
  camPos.lerp(tmpV, damp(state === 'loading' ? 50 : 3, dt)); camLook.lerp(tmpV2, damp(state === 'loading' ? 50 : 3, dt));
}

// ---------------------------------------------------------------- loop
const clock = new THREE.Clock();
let frames = 0, fpsAcc = 0, fps = 0, frameMs = 0;
function frame() {
  const dt = Math.min(clock.getDelta(), 0.1), t = clock.elapsedTime;
  if (state === 'play') updatePlay(dt);
  else { updateShowcase(t, dt); if (state === 'result') resultT += dt; }
  updateWorldVisuals(t, dt);
  if (H) H.update(dt);
  // camera + trauma shake (offset only, real time; skills game-feel §1)
  trauma = Math.max(0, trauma - dt * 1.6);
  traumaV = Math.max(0, traumaV - dt * 2.4);
  const sh = trauma * trauma * 0.35, shv = traumaV * traumaV * 0.16;
  camera.position.copy(camPos);
  // big events: all directions; small ones: vertical only (Sakurai: 揺れのパターンは大きさで変える)
  if (sh > 0 || shv > 0) camera.position.add(PV.set(Math.sin(t * 47) * sh, Math.sin(t * 59 + 1) * sh * 0.7 + Math.sin(t * 71) * shv, Math.cos(t * 53) * sh));
  camera.lookAt(camLook);
  // shadow camera follows the action, snapped to texels to avoid shimmering
  const fx = state === 'play' && game ? game.player.x : 0, fz = state === 'play' && game ? game.player.z : 6;
  const snap = 22 / 1024, sx = Math.round(fx / snap) * snap, sz = Math.round(fz / snap) * snap;
  sun.target.position.set(sx, 0, sz); sun.position.set(sx + SUN_DIR.x * 25, SUN_DIR.y * 25, sz + SUN_DIR.z * 25);
  const a = performance.now();
  renderer.render(scene, camera);
  frameMs = performance.now() - a;
  updateDomOverlays(dt);
  frames++; fpsAcc += dt; if (fpsAcc > 0.5) { fps = frames / fpsAcc; frames = 0; fpsAcc = 0; }
  window.__game.calls = renderer.info.render.calls; window.__game.tris = renderer.info.render.triangles;
  requestAnimationFrame(frame);
}
window.__game = {
  get state() { return state; }, get game() { return game; }, get ready() { return ready; }, get hasMilfy() { return !!H; },
  get fps() { return fps; }, get cpuFrameMs() { return frameMs; }, programs: () => renderer.info.programs?.length ?? 0,
  start: () => startGame(), calls: 0, tris: 0,
  // render + read back in the same task (preserveDrawingBuffer stays false; three.js manual "Tips")
  samplePixels() {
    renderer.render(scene, camera);
    const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(4), seen = new Set(); let bright = 0;
    for (let iy = 1; iy < 12; iy++) for (let ix = 1; ix < 16; ix++) {
      gl.readPixels(Math.floor(w * ix / 16), Math.floor(h * iy / 12), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      seen.add((px[0] >> 3) + ',' + (px[1] >> 3) + ',' + (px[2] >> 3)); if (px[0] + px[1] + px[2] > 240) bright++;
    }
    return { unique: seen.size, bright };
  },
};
showOnly('title');
requestAnimationFrame(frame);
loadMilfy().then(() => {
  ready = true; state = 'title';
  const b = $('startBtn'); b.disabled = false; b.textContent = 'START ▸ SPACE / TAP';
  if (H) H.setExpression('fun', 0.5);
  if (Q.get('autostart') === '1') startGame();
});
