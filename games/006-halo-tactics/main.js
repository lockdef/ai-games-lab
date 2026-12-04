// main.js — rendering, input, camera, juice and HUD for 「ハロー・タクティクス」.
// Look (README / knowledge/visual/blue-archive-style-toon-ui.md):
//  * character: soft 2-tone cel (one shadow tone, kept light), warm-lavender shade instead of grey, coloured (not black)
//    outline, gentle bright rim = the "glow" around the silhouette (eathealthy365 BA art notes; YouTube GpUP21wVf3U
//    "cel shading = one tone, lighten the shadows"; musoucrow smoothstep diffuse / rim step; UTS2 DoubleShadeWithFeather)
//  * SD-ish proportions for battle (BA battles use 3D SD units — GameUI Lab) by scaling the raw head bone
//  * a thin halo ring floating over the head (Curio: halo rings as the recurring motif; Bilibili BV1qN41117PS)
//  * high-key, pastel daylight, blob shadows under units (official Steam screenshots, app 3557620)
// Feel (knowledge/design/sakurai-principles-applied.md + knowledge/design/cover-shooter-ex-cost.md):
//  * hit-stop on JUST / kills / hurt, bigger on the receiver; flash alternates dark and light; small hits shake
//    vertically, big ones in all directions; the look-at point leads toward the target; telegraphs are big readable shapes.
import * as THREE from 'three';
import { loadHumanoid, applyGameLook } from '../../shared/humanoid.js';
import { createGame, step, drainEvents, TICK, RULES, EX, ENEMY, SLOTS, COVER_Z, ROUND_TIME, botInput, remaining, starsFor, exposed, WAVES } from './game-core.js';
import { buildWorld, robotGeometry, toonMat, PALETTE } from './world.js';
import { GameAudio } from './audio.js';

const Q = new URLSearchParams(location.search);
const MODEL = Q.get('model') || '../../private-assets/milfy/milfy.web.vrm';
const ANIM = { idle: '../../private-assets/milfy/anim/idle.vrma', walk: '../../private-assets/milfy/anim/walk.vrma' };
const $ = id => document.getElementById(id);

// ---------------------------------------------------------------- renderer / scene
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.setSize(innerWidth, innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(PALETTE.horizon, 45, 170);
const camera = new THREE.PerspectiveCamera(36, innerWidth / innerHeight, 0.1, 400);
// high-key daylight: a strong sky fill with a warm pink bounce from the brick, one soft sun from front-right
const hemi = new THREE.HemisphereLight('#eef8ff', '#f4d6cc', 1.12); scene.add(hemi);
const sun = new THREE.DirectionalLight(PALETTE.sun, 1.55);
sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 70 });
sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.03; sun.shadow.radius = 3;
sun.position.set(12, 22, 10); sun.target.position.set(0, 0, -6); scene.add(sun, sun.target);
const world = buildWorld(scene);
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); });

// ---------------------------------------------------------------- enemies (instanced per type) + outlines + blob shadows
const outlineMat = new THREE.MeshBasicMaterial({ color: '#3b3552', side: THREE.BackSide });
const TYPES = { trooper: 14, drone: 8, shield: 6, boss: 1 };
const robots = {};
for (const [type, max] of Object.entries(TYPES)) {
  const geo = robotGeometry(type);
  const m = new THREE.InstancedMesh(geo, toonMat({ vertexColors: true }), max);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false;
  for (let i = 0; i < max; i++) m.setColorAt(i, new THREE.Color(1, 1, 1));
  const ol = new THREE.InstancedMesh(geo.clone().scale(1.08, 1.06, 1.08), outlineMat, max);
  ol.instanceMatrix = m.instanceMatrix; ol.count = 0; ol.frustumCulled = false;
  scene.add(m, ol); robots[type] = { m, ol, max };
}
const MAX_BLOB = 32;
const blobs = new THREE.InstancedMesh(new THREE.CircleGeometry(0.55, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#7a5f73', transparent: true, opacity: 0.28, depthWrite: false }), MAX_BLOB);
blobs.instanceMatrix.setUsage(THREE.DynamicDrawUsage); blobs.frustumCulled = false; blobs.count = 0; blobs.renderOrder = 1; scene.add(blobs);

// telegraphs: aim line from the enemy + a ground ring at the targeted barricade whose fill grows to the moment of fire.
// The ring turns white inside the JUST window (Sakurai: 予兆は形で、はっきり).
const MAX_T = 16;
const mkInst = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; for (let i = 0; i < n; i++) m.setColorAt(i, new THREE.Color(1, 1, 1)); scene.add(m); return m; };
const teleLine = mkInst(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.75, depthWrite: false, fog: false }), MAX_T);
const teleRing = mkInst(new THREE.RingGeometry(1.05, 1.3, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, depthWrite: false, side: THREE.DoubleSide, fog: false }), MAX_T * 2);
const teleFill = mkInst(new THREE.CircleGeometry(1.05, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.38, depthWrite: false, fog: false }), MAX_T * 2);
teleLine.renderOrder = teleRing.renderOrder = teleFill.renderOrder = 2;
// tracers (player = sky blue #4CA7FF like the touch-effect palette, enemy = red), particles, hit stars
const MAX_TR = 24;
const tracers = mkInst(new THREE.BoxGeometry(1, 1, 1).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.95, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), MAX_TR);
const trList = [];
const MAX_P = 180;
const parts = mkInst(new THREE.OctahedronGeometry(0.12, 0), new THREE.MeshBasicMaterial({ fog: false }), MAX_P);
const pList = [];
function starGeo(r0, r1, n = 8) { const sh = new THREE.Shape(); for (let i = 0; i <= n * 2; i++) { const a = i / (n * 2) * Math.PI * 2, r = i % 2 ? r0 : r1; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); } return new THREE.ShapeGeometry(sh); }
const hitStars = [];
for (let i = 0; i < 4; i++) {
  const g = new THREE.Group();
  const back = new THREE.Mesh(starGeo(0.3, 0.95), new THREE.MeshBasicMaterial({ color: '#2a3a5c', depthTest: false, fog: false }));
  const fore = new THREE.Mesh(starGeo(0.22, 0.76), new THREE.MeshBasicMaterial({ color: '#ffd25e', depthTest: false, fog: false })); fore.position.z = 0.01;
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.17, 12), new THREE.MeshBasicMaterial({ color: '#ffffff', depthTest: false, fog: false })); core.position.z = 0.02;
  g.add(back, fore, core); g.renderOrder = 10; g.children.forEach(c => { c.renderOrder = 10; }); g.visible = false; scene.add(g); hitStars.push({ g, t: 0 });
}
let hitStarIdx = 0;
// EX visuals
const burstRing = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false }));
const burstBall = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: '#fff3b0', transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
burstRing.visible = burstBall.visible = false; scene.add(burstRing, burstBall);
let burstT = -1;
const pillars = mkInst(new THREE.CylinderGeometry(0.7, 0.7, 30, 16, 1, true).translate(0, 15, 0), new THREE.MeshBasicMaterial({ color: '#bfe8ff', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.AdditiveBlending }), 24);
let pillarT = -1, pillarPos = [];
const shieldBall = new THREE.Mesh(new THREE.IcosahedronGeometry(1.15, 2), new THREE.MeshBasicMaterial({ color: '#7fd0ff', transparent: true, opacity: 0.22, depthWrite: false, fog: false }));
const shieldWire = new THREE.Mesh(new THREE.IcosahedronGeometry(1.17, 1), new THREE.MeshBasicMaterial({ color: '#ffffff', wireframe: true, transparent: true, opacity: 0.5, fog: false }));
shieldBall.add(shieldWire); shieldBall.visible = false; scene.add(shieldBall);

// ---------------------------------------------------------------- Milfy
const avatar = new THREE.Group(); scene.add(avatar);
let H = null, halo = null, gun = null, ready = false;
function haloMesh() {
  // thin double ring + small ticks, unlit, with a soft additive glow disc (no post bloom: perf rules)
  const g = new THREE.Group();
  const m1 = new THREE.MeshBasicMaterial({ color: '#6fcbff', side: THREE.DoubleSide, fog: false });
  const m2 = new THREE.MeshBasicMaterial({ color: '#ff9cc0', side: THREE.DoubleSide, fog: false });
  g.add(new THREE.Mesh(new THREE.RingGeometry(0.155, 0.172, 56).rotateX(-Math.PI / 2), m1));
  g.add(new THREE.Mesh(new THREE.RingGeometry(0.105, 0.114, 48).rotateX(-Math.PI / 2), m2));
  for (let i = 0; i < 6; i++) { const t = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.022).rotateX(-Math.PI / 2), m1); const a = i / 6 * Math.PI * 2; t.position.set(Math.cos(a) * 0.195, 0, Math.sin(a) * 0.195); t.rotation.y = -a; g.add(t); }
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const gr = x.createRadialGradient(32, 32, 8, 32, 32, 32); gr.addColorStop(0, 'rgba(160,220,255,0.0)'); gr.addColorStop(0.62, 'rgba(160,220,255,0.55)'); gr.addColorStop(1, 'rgba(160,220,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  g.add(glow); g.children.forEach(o => { o.renderOrder = 3; });
  return g;
}
function gunMesh() {
  const mat = toonMat({ vertexColors: false, color: '#f2f5fa' }), dark = toonMat({ color: '#3a4152' }), acc = toonMat({ color: '#4cb4ff' });
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.08, 0.06), mat); body.position.x = -0.12;
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.04, 0.04), dark); barrel.position.x = -0.36;
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.12, 0.05), dark); grip.position.set(-0.02, -0.08, 0); grip.rotation.z = -0.25;
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.062), acc); stripe.position.set(-0.12, 0.03, 0);
  g.add(body, barrel, grip, stripe);
  return g;
}
function placeholder() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.7, 4, 12), toonMat({ color: '#ffffff' })); body.position.y = 0.75;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 12), toonMat({ color: '#ffe3d6' })); head.position.y = 1.45;
  const h = haloMesh(); h.position.y = 1.85; g.add(body, head, h); halo = h; return g;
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

// Bright-anime cel pass on Milfy's MToon:
//  * hard but soft-edged 2 bands (toony 0.9), ONE light shadow tone tinted warm lavender (BA notes: shadows are soft,
//    low-contrast, cool-lavender multiply; never grey/black)
//  * face: shading shift pushed up so N·L never paints blotches (no SDF map for this model; Niconico sm47101007 builds
//    a face SDF for exactly this reason — we take the standard stand-in)
//  * outline: coloured dark plum, not black (BA notes: line art is a darker version of the colour it encloses)
//  * rim: wide, soft, warm-white = the luminous silhouette glow, mixed with lighting so it stays on the lit side
function brightToon(h) {
  h.vrm.scene.traverse(m => {
    if (!m.isMesh) return;
    for (const mat of (Array.isArray(m.material) ? m.material : [m.material])) {
      if (!mat.isMToonMaterial) continue;
      const face = /face/i.test(mat.name);
      if (!mat.isOutline) {
        mat.shadeColorFactor?.setRGB(0.8, 0.73, 0.9, THREE.SRGBColorSpace);
        if (face) { mat.shadingShiftFactor = 0.6; mat.shadeColorFactor?.setRGB(0.95, 0.88, 0.92, THREE.SRGBColorSpace); }
        if ('rimLightingMixFactor' in mat) mat.rimLightingMixFactor = 0.6;
        if ('giEqualizationFactor' in mat) mat.giEqualizationFactor = 0.95;
      } else {
        mat.outlineColorFactor?.set('#4a3550');
        if (mat.outlineWidthFactor != null) mat.outlineWidthFactor *= 1.25;
        if ('outlineLightingMixFactor' in mat) mat.outlineLightingMixFactor = 0.25;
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
    setP(0.9, '装備を点検中…');
    const urls = [blobUrl(vrm), blobUrl(idle), blobUrl(walk)];
    H = await loadHumanoid({ url: urls[0], anims: { idle: urls[1], walk: urls[2] }, height: 1.45, walkSpeed: 1.3, runSpeed: 3.6 });
    urls.forEach(u => URL.revokeObjectURL(u));
    applyGameLook(H, { toony: 0.9, shift: -0.05, rimColor: '#fff4ec', rimStrength: 0.55, rimPower: 3.5 });
    brightToon(H);
    H.vrm.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
    const hum = H.vrm.humanoid;
    const head = hum.getRawBoneNode('head');
    if (head) { head.scale.setScalar(1.18); halo = haloMesh(); halo.position.set(0, 0.27, -0.03); halo.rotation.x = -0.18; head.add(halo); }
    const hand = hum.getRawBoneNode('rightHand');
    if (hand) { gun = gunMesh(); gun.position.set(-0.06, -0.01, 0.03); hand.add(gun); }
    H.poseHook = poseHook;
    avatar.add(H.root);
    setP(1, 'じゅんび完了！');
  } catch (e) {
    console.warn('Milfy could not be loaded, using a stand-in:', e?.message || e);
    avatar.add(placeholder());
    setP(1, 'モデルを読めなかったので代役で遊べます');
  }
}
// procedural crouch (behind cover) / aim (peeking) layered over the idle clip on the normalized bones
const pose = { crouch: 0, aim: 0, crouchT: 0, aimT: 0 };
const _q = new THREE.Quaternion(), _e = new THREE.Euler();
const AIM = { rightUpperArm: [0, 1.25, 0.12], rightLowerArm: [0, 0.35, 0], leftUpperArm: [0.1, -0.95, -0.2], leftLowerArm: [0, -1.2, 0], rightHand: [0, 0, 0] };
function poseHook(h, dt) {
  const k = 1 - Math.exp(-dt * 16);
  pose.crouch += (pose.crouchT - pose.crouch) * k; pose.aim += (pose.aimT - pose.aim) * k;
  const hm = h.vrm.humanoid, n = b => hm.getNormalizedBoneNode(b);
  const add = (b, x, y, z, w) => { const o = n(b); if (!o || !w) return; _q.setFromEuler(_e.set(x * w, y * w, z * w)); o.quaternion.multiply(_q); };
  const c = pose.crouch;
  if (c > 0.001) {
    add('leftUpperLeg', -1.25, 0, 0.05, c); add('rightUpperLeg', -1.05, 0, -0.05, c);
    add('leftLowerLeg', 2.05, 0, 0, c); add('rightLowerLeg', 1.75, 0, 0, c);
    add('leftFoot', -0.75, 0, 0, c); add('rightFoot', -0.65, 0, 0, c);
    add('spine', 0.28, 0, 0, c); add('chest', 0.12, 0, 0, c); add('neck', -0.25, 0, 0, c);
    const hips = n('hips'); if (hips) hips.position.y -= 0.36 * c;
  }
  const a = pose.aim;
  if (a > 0.001) for (const [b, r] of Object.entries(AIM)) { const o = n(b); if (!o) continue; _q.setFromEuler(_e.set(...r)); o.quaternion.slerp(_q, a); }
}

// ---------------------------------------------------------------- audio / input
const audio = new GameAudio(); audio.load();
const keys = new Set();
let mouseFire = false, touchFire = false, touchL = false, touchR = false, exPress = 0, exHold = 0, auto = Q.get('bot') === '1';
const NOEX = Q.get('noex') === '1'; // browser-check: keep Cost so a telegraph + ready EX card can be photographed
const setAuto = v => { auto = v; $('autoBtn').classList.toggle('on', auto); };
setAuto(auto);
addEventListener('keydown', e => {
  if (['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code); audio.unlock();
  if (e.code === 'KeyM') toggleMute();
  if (e.code === 'Tab' && state === 'play') { setAuto(!auto); audio.play('ui'); }
  if (['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].includes(e.code)) exPress = +e.code.slice(-1);
  if (e.code === 'Space' || e.code === 'Enter') { if (state === 'title' && ready) startGame(); else if (state === 'result' && resultT > 0.8) startGame(); }
  if (e.code === 'KeyR' && ready && (state === 'play' || state === 'result')) startGame(); // instant retry (Sakurai: 遅さは罪)
});
addEventListener('keyup', e => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); mouseFire = touchFire = false; });
function toggleMute() { const m = audio.toggleMute(); $('muteBtn').classList.toggle('off', m); }
$('muteBtn').addEventListener('click', e => { audio.unlock(); toggleMute(); e.stopPropagation(); });
$('autoBtn').addEventListener('click', e => { audio.unlock(); setAuto(!auto); audio.play('ui'); e.stopPropagation(); });
document.querySelectorAll('.ex').forEach(b => b.addEventListener('pointerdown', e => { audio.unlock(); exPress = +b.dataset.i; tapFx(e.clientX, e.clientY); e.stopPropagation(); }));
canvas.addEventListener('pointerdown', e => {
  audio.unlock(); tapFx(e.clientX, e.clientY);
  if (e.pointerType !== 'mouse') $('touch').classList.remove('hidden');
  if (state === 'title' && ready) { startGame(); return; }
  if (state === 'play') mouseFire = true;
});
addEventListener('pointerup', () => { mouseFire = false; });
$('title').addEventListener('pointerdown', e => { if (e.target.closest('button')) return; audio.unlock(); tapFx(e.clientX, e.clientY); if (ready) startGame(); });
$('startBtn').addEventListener('click', e => { audio.unlock(); if (ready) startGame(); e.stopPropagation(); });
$('againBtn').addEventListener('click', () => { audio.unlock(); startGame(); });
const hold = (id, on, off) => { const b = $(id); b.addEventListener('pointerdown', e => { audio.unlock(); on(); e.stopPropagation(); }); b.addEventListener('pointerup', off); b.addEventListener('pointerleave', off); };
hold('tFire', () => { touchFire = true; }, () => { touchFire = false; });
hold('tL', () => { touchL = true; }, () => { touchL = false; });
hold('tR', () => { touchR = true; }, () => { touchR = false; });
// touch effect: expanding ring + centre disc + 6 fragments (after the MIT ba-click-fx / Blue-Archive-Touch-Effect repos)
function tapFx(x, y) {
  const fx = $('fx');
  const r = document.createElement('div'); r.className = 'tap'; r.style.left = x + 'px'; r.style.top = y + 'px'; fx.appendChild(r);
  const c = document.createElement('div'); c.className = 'tap core'; c.style.left = x + 'px'; c.style.top = y + 'px'; fx.appendChild(c);
  for (let i = 0; i < 6; i++) { const f = document.createElement('div'); f.className = 'frag'; const a = i / 6 * Math.PI * 2 + Math.random() * 0.5; f.style.left = x + 'px'; f.style.top = y + 'px'; f.style.setProperty('--dx', Math.cos(a) * 46 + 'px'); f.style.setProperty('--dy', Math.sin(a) * 46 + 'px'); fx.appendChild(f); setTimeout(() => f.remove(), 480); }
  setTimeout(() => { r.remove(); c.remove(); }, 480);
}
function readInput() {
  if (auto) { const b = botInput(game); exPress = 0; if (NOEX) b.ex = 0; return b; }
  const inp = {
    left: keys.has('KeyA') || keys.has('ArrowLeft') || touchL,
    right: keys.has('KeyD') || keys.has('ArrowRight') || touchR,
    fire: keys.has('Space') || mouseFire || touchFire,
    ex: 0,
  };
  if (exPress) { exHold = exPress; exPress = 0; inp.ex = exHold; } else exHold = 0;
  return inp;
}

// ---------------------------------------------------------------- HUD building
const costbar = $('costbar'); for (let i = 0; i < RULES.costMax; i++) { const s = document.createElement('i'); s.appendChild(document.createElement('b')); costbar.appendChild(s); }
const ammoEl = $('ammo'); for (let i = 0; i < RULES.mag; i++) ammoEl.appendChild(document.createElement('i'));
const exCards = [...document.querySelectorAll('.ex')];
const popsEl = $('pops');
const pops = [];
function pop(text, cls, wx, wy, wz, life = 0.8) {
  const el = document.createElement('div'); el.className = 'pop ' + cls; el.textContent = text; popsEl.appendChild(el);
  pops.push({ el, p: new THREE.Vector3(wx, wy, wz), t: 0, life, dx: (Math.random() - 0.5) * 30 });
}
const alerts = new Map(), ehps = new Map();
function banner(text, sub = '', boss = false) {
  const b = $('banner'); b.classList.add('hidden'); void b.offsetWidth; b.classList.remove('hidden'); b.classList.toggle('boss', boss);
  $('bannerText').textContent = text; $('bannerSub').textContent = sub;
  clearTimeout(banner._t); banner._t = setTimeout(() => b.classList.add('hidden'), 1650);
}
function showOnly(name) { for (const id of ['title', 'hud', 'result']) $(id).classList.toggle('hidden', id !== name); }

// ---------------------------------------------------------------- game state
let state = 'loading', game = createGame(+(Q.get('seed') || Date.now() % 100000)), acc = 0, hitstop = 0, resultT = 0;
let trauma = 0, shakeVert = 0, flashSeq = [], camMode = 'title', cutT = 0;
function startGame() {
  game = createGame(+(Q.get('seed') || (Date.now() % 100000)));
  state = 'play'; acc = 0; hitstop = 0; trauma = 0; flashSeq = [];
  for (const el of alerts.values()) el.remove(); alerts.clear(); for (const el of ehps.values()) el.remove(); ehps.clear();
  for (const p of pops) p.el.remove(); pops.length = 0; trList.length = 0; pList.length = 0;
  showOnly('hud'); $('cutin').classList.add('hidden'); $('bossbar').classList.add('hidden');
  if (H) { H.clearExpressions(); H.setExpression('fun', 0.3); }
  camMode = 'play';
  audio.play('wave');
}
function endGame() {
  state = 'result'; resultT = 0;
  const g = game, st = starsFor(g);
  $('resTitle').textContent = g.won ? 'MISSION COMPLETE' : 'MISSION FAILED'; $('resTitle').classList.toggle('fail', !g.won);
  [...$('stars').children].forEach((li, i) => li.classList.toggle('on', st[i]));
  $('rScore').textContent = g.score.toLocaleString(); $('rKills').textContent = g.stats.kills; $('rJust').textContent = g.stats.just;
  $('rDodge').textContent = g.stats.dodges; $('rEx').textContent = g.stats.ex; $('rTime').textContent = fmt(g.t);
  // one concrete next goal (Sakurai: 目の前に吊るす)
  const tip = !g.won ? (g.wave >= WAVES.length ? 'ボスの2列なぎ払いは、赤い輪が出ていない遮蔽へ移動！' : '赤い輪が白くなった瞬間に SPACE を離すと JUST GUARD（ノーダメ＋Cost+1）')
    : !st[1] ? '次は HP 50% 以上で。ドローン（黄色の輪）は横移動で避けよう' : !st[2] ? `JUST GUARD あと ${5 - g.stats.just} 回で ★3！ 輪が白くなるまで撃ち続けて、離す` : 'パーフェクト！ スコアアタックに挑戦しよう';
  $('resTip').textContent = tip;
  setTimeout(() => { if (state === 'result') showOnly('result'); }, 900);
  if (H) H.emote(g.won ? 'joy' : 'sorrow', 3);
}
const fmt = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// ---------------------------------------------------------------- events -> juice
const enemyPos = new THREE.Vector3();
function eById(id) { return game.enemies.find(e => e.id === id); }
function burstParticles(x, y, z, n, cols, speed = 5, up = 3) {
  for (let i = 0; i < n && pList.length < MAX_P; i++) { const a = Math.random() * Math.PI * 2, s = speed * (0.4 + Math.random() * 0.8); pList.push({ x, y, z, vx: Math.cos(a) * s, vy: up * (0.5 + Math.random()), vz: Math.sin(a) * s, t: 0, life: 0.45 + Math.random() * 0.35, c: new THREE.Color(cols[i % cols.length]), s: 0.6 + Math.random() * 0.8 }); }
}
function star(x, y, z, s = 1) { const h = hitStars[hitStarIdx++ % hitStars.length]; h.g.position.set(x, y, z); h.g.scale.setScalar(s); h.t = 0.14; h.s = s; h.g.visible = true; }
function flash(seq) { flashSeq = seq.map(([c, a, d]) => ({ c, a, d })); }
function muzzle() { const p = new THREE.Vector3(); if (gun) gun.getWorldPosition(p); else p.set(game.player.x, 1.2, 0); return p; }
function onEvent(ev) {
  const g = game, p = g.player;
  switch (ev.type) {
    case 'shoot': {
      const m = muzzle(), e = eById(ev.id); const ty = (e?.type === 'boss' ? 2.0 : e?.type === 'drone' ? 0 : 0.8) + ev.y;
      trList.push({ a: m, b: new THREE.Vector3(ev.x + (Math.random() - 0.5) * 0.3, ty, ev.z), t: 0, life: 0.07, c: '#4ca7ff', w: 0.06 });
      audio.play('shoot'); break;
    }
    case 'ehit': {
      const e = eById(ev.id), y = ev.y + (e?.type === 'boss' ? 2.2 : 1.0);
      if (ev.src === 'gun') { if (Math.random() < 0.35) burstParticles(ev.x, y, ev.z, 2, ['#ffffff', '#9fd8ff'], 2.5, 2); pop(ev.dmg, ev.armored ? 'dmg' : 'dmg', ev.x, y + 0.4, ev.z, 0.55); audio.play('ehit', { gain: ev.armored ? 0.6 : 1 }); }
      else { pop(ev.dmg, 'crit', ev.x, y + 0.6, ev.z, 0.9); star(ev.x, y, ev.z, 0.9); }
      break;
    }
    case 'kill': {
      const y = ev.y + (ev.kind === 'boss' ? 2 : 0.8);
      burstParticles(ev.x, y, ev.z, ev.kind === 'boss' ? 40 : 14, ['#ffffff', '#4cb4ff', '#ffd25e', '#2a3a5c'], ev.kind === 'boss' ? 9 : 5, 4);
      star(ev.x, y, ev.z, ev.kind === 'boss' ? 2.2 : 1.1); hitstop = Math.max(hitstop, ev.kind === 'boss' ? 14 : 3);
      shakeVert = Math.max(shakeVert, 0.12); audio.play('kill');
      if (ev.kind === 'boss') { trauma = 1; flash([['#2a3a5c', 0.5, 0.05], ['#ffffff', 0.85, 0.12]]); audio.play('burst'); }
      break;
    }
    case 'tele': { audio.play('tele', { gain: ev.aim === p.slot || ev.aim2 === p.slot ? 1 : 0.5 }); break; }
    case 'eshot': {
      const e = eById(ev.id); const from = new THREE.Vector3(ev.x, ev.y + (e?.type === 'boss' ? 2.0 : 0.7), ev.z + 0.4);
      const tx = SLOTS[ev.aim]; trList.push({ a: from, b: new THREE.Vector3(tx, 1.0, 0), t: 0, life: 0.11, c: '#ff4f6a', w: 0.1 });
      audio.play('eshot'); break;
    }
    case 'just': {
      hitstop = Math.max(hitstop, 7); pop('JUST GUARD!', 'just', p.x, 2.4, 0, 1.0); pop('Cost +1', 'info', p.x + 0.9, 1.8, 0, 0.9);
      burstParticles(p.x, 1.0, COVER_Z, 16, ['#ffffff', '#7fd0ff', '#128afa'], 6, 2.5);
      flash([['#2a3a5c', 0.28, 0.035], ['#ffffff', 0.55, 0.08]]); shakeVert = 0.16; audio.play('just'); if (H) H.emote('joy', 0.9);
      const e = eById(ev.id); if (e) star(e.x, e.y + 1, e.z, 1.2);
      break;
    }
    case 'guardHit': { pop('-' + ev.dmg, 'hurt', p.x, 1.6, COVER_Z, 0.6); burstParticles(p.x, 0.9, COVER_Z - 0.3, 6, ['#ffffff', '#ffd25e'], 4, 2); shakeVert = Math.max(shakeVert, 0.1); hitstop = Math.max(hitstop, 2); audio.play('guardHit'); break; }
    case 'hurt': {
      pop('-' + ev.dmg, 'hurt', p.x, 2.0, 0, 0.8); trauma = Math.min(1, trauma + (ev.big ? 0.75 : 0.45)); hitstop = Math.max(hitstop, ev.big ? 8 : 5);
      flash([['#b0304a', 0.22, 0.05], ['#ffffff', 0.25, 0.06]]); audio.play('hurt'); if (H) H.emote('sorrow', 0.7); break;
    }
    case 'dodge': { pop('回避!', 'info', p.x, 2.0, 0, 0.6); break; }
    case 'reflect': { const e = eById(ev.id); if (e) trList.push({ a: new THREE.Vector3(p.x, 1.1, 0), b: new THREE.Vector3(e.x, e.y + 0.8, e.z), t: 0, life: 0.12, c: '#9fe0ff', w: 0.14 }); audio.play('guardHit'); break; }
    case 'reload': audio.play('reload'); break;
    case 'empty': pop('RELOAD → 隠れて!', 'info', p.x, 2.2, 0, 0.9); break;
    case 'dash': audio.play('dash'); break;
    case 'ex': {
      const c = $('cutin'); c.classList.add('hidden'); void c.offsetWidth; c.classList.remove('hidden'); $('cutName').textContent = ev.name;
      cutT = RULES.cutin; flash([['#2a3a5c', 0.25, 0.04], ['#ffffff', 0.5, 0.07]]); audio.play('ex'); audio.duck(1.2); if (H) H.emote('fun', 1.2);
      setTimeout(() => c.classList.add('hidden'), RULES.cutin * 1000 + 60);
      break;
    }
    case 'burst': {
      burstT = 0; burstRing.position.set(ev.x, 0.08, ev.z); burstBall.position.set(ev.x, 0.8, ev.z);
      burstParticles(ev.x, 0.8, ev.z, 30, ['#ffffff', '#ffd25e', '#ff8fb0', '#4cb4ff'], 8, 5);
      trauma = Math.min(1, trauma + 0.6); hitstop = Math.max(hitstop, 6); audio.play('burst');
      if (ev.bonus) pop(`${ev.n}体まとめて! Cost +1`, 'info', ev.x, 2.6, ev.z, 1.1);
      break;
    }
    case 'guard': audio.play('guard'); break;
    case 'guardEnd': break;
    case 'strikeStart': audio.play('strikeStart'); break;
    case 'strike': {
      pillarT = 0; pillarPos = ev.ids.map(id => eById(id)).filter(Boolean).map(e => [e.x, e.z]);
      if (!pillarPos.length) pillarPos = [[0, -12]];
      trauma = 1; hitstop = Math.max(hitstop, 9); flash([['#2a3a5c', 0.35, 0.05], ['#ffffff', 0.9, 0.14]]); audio.play('strike');
      break;
    }
    case 'wave': {
      banner(ev.boss ? 'WARNING' : `WAVE ${ev.n}`, ev.boss ? 'ビッグまるロボ 接近 — 2列なぎ払いは空いている遮蔽へ' : ev.n === 1 ? 'SPACE長押しで撃つ・赤い輪が白くなったら離す' : `あと ${remaining(game)} 体`, ev.boss);
      audio.play(ev.boss ? 'boss' : ev.n === 1 ? 'wave' : 'clear');
      break;
    }
    case 'win': case 'lose': audio.play(ev.type); audio.duck(3); endGame(); break;
  }
}

// ---------------------------------------------------------------- per-frame visuals
const M4 = new THREE.Matrix4(), V3 = new THREE.Vector3(), V3b = new THREE.Vector3(), QQ = new THREE.Quaternion(), S3 = new THREE.Vector3(), EUL = new THREE.Euler(), COL = new THREE.Color();
const RED = new THREE.Color('#ff4f6a'), AMBER = new THREE.Color('#ffb020'), PINK = new THREE.Color('#ff5fa8'), WHITE = new THREE.Color('#ffffff'), FLASHC = new THREE.Color(2.4, 2.4, 2.4);
let clock = 0;
const Z_AXIS = new THREE.Vector3(0, 0, 1);
function updateEnemies(dt) {
  const counts = { trooper: 0, drone: 0, shield: 0, boss: 0 };
  let nb = 0, nl = 0, nr = 0;
  for (const e of game.enemies) {
    const R = robots[e.type]; const i = counts[e.type]; if (i >= R.max) continue; counts[e.type]++;
    const dead = e.state === 'dead';
    const sc = (e.type === 'boss' ? 2.5 : 1) * (dead ? Math.max(0.01, 1 - e.t * 2.2) : 1);
    const bob = e.type === 'drone' ? Math.sin(clock * 4 + e.bob) * 0.12 : (e.state === 'move' ? Math.abs(Math.sin(clock * 10 + e.bob)) * 0.08 : 0);
    const tele = e.state === 'tele';
    const shake = (e.flash > 0 ? (Math.random() - 0.5) * 0.12 : 0) + (e.stagger > 0 ? Math.sin(clock * 50) * 0.06 : 0); // receiver shakes on hit (Sakurai)
    const face = Math.atan2(SLOTS[e.aim ?? 1] - e.x, 0 - e.z);
    QQ.setFromEuler(EUL.set(tele ? -0.05 : 0, face + (dead ? e.t * 10 : 0), e.stagger > 0 ? Math.sin(clock * 30) * 0.15 : 0));
    M4.compose(V3.set(e.x + shake, e.y + bob + (dead ? e.t * 2 : 0), e.z), QQ, S3.setScalar(sc));
    R.m.setMatrixAt(i, M4);
    R.m.setColorAt(i, e.flash > 0 ? FLASHC : tele && (clock * 12 % 2 < 1) ? COL.setRGB(1.25, 1.05, 1.05) : WHITE);
    if (nb < MAX_BLOB && !dead) { M4.compose(V3.set(e.x, 0.03, e.z), QQ.identity(), S3.set(sc * (e.type === 'drone' ? 0.7 : 1), 1, sc)); blobs.setMatrixAt(nb++, M4); }
    // telegraph line + ground rings at the targeted barricade(s)
    if (tele && nl < MAX_T) {
      const k = Math.min(1, e.t / e.tele), col = e.type === 'drone' ? AMBER : e.type === 'boss' ? PINK : RED, just = e.tele - e.t <= RULES.justWindow;
      for (const aim of [e.aim, e.aim2]) {
        if (aim == null || aim < 0) continue;
        const tx = SLOTS[aim], from = V3.set(e.x, e.y + (e.type === 'boss' ? 2.0 : 0.75), e.z + 0.3), to = V3b.set(tx, 0.9, 0);
        const len = from.distanceTo(to); QQ.setFromUnitVectors(Z_AXIS, to.sub(from).normalize());
        M4.compose(from, QQ, S3.set(0.05 + k * 0.05, 0.05 + k * 0.05, len)); teleLine.setMatrixAt(nl, M4); teleLine.setColorAt(nl, just ? WHITE : col); nl++;
        if (nr < MAX_T * 2) {
          M4.compose(V3.set(tx, 0.05, -0.2), QQ.identity(), S3.setScalar(1)); teleRing.setMatrixAt(nr, M4); teleRing.setColorAt(nr, just && (clock * 20 % 2 < 1.2) ? WHITE : col);
          M4.compose(V3.set(tx, 0.045, -0.2), QQ.identity(), S3.setScalar(Math.max(0.02, k))); teleFill.setMatrixAt(nr, M4); teleFill.setColorAt(nr, just ? WHITE : col); nr++;
        }
      }
    }
  }
  for (const [type, R] of Object.entries(robots)) { R.m.count = R.ol.count = counts[type]; R.m.instanceMatrix.needsUpdate = true; if (R.m.instanceColor) R.m.instanceColor.needsUpdate = true; }
  // Milfy's blob
  if (nb < MAX_BLOB) { M4.compose(V3.set(game.player.x, 0.03, 0.15), QQ.identity(), S3.set(0.9, 1, 0.8)); blobs.setMatrixAt(nb++, M4); }
  blobs.count = nb; blobs.instanceMatrix.needsUpdate = true;
  teleLine.count = nl; teleRing.count = teleFill.count = nr;
  for (const m of [teleLine, teleRing, teleFill]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
}
function updateFx(dt) {
  let n = 0;
  for (let i = trList.length - 1; i >= 0; i--) { const t = trList[i]; t.t += dt; if (t.t > t.life) trList.splice(i, 1); }
  for (const t of trList) { if (n >= MAX_TR) break; const len = t.a.distanceTo(t.b); QQ.setFromUnitVectors(V3.set(0, 0, 1), V3b.copy(t.b).sub(t.a).normalize()); const w = t.w * (1 - t.t / t.life); M4.compose(t.a, QQ, S3.set(w, w, len)); tracers.setMatrixAt(n, M4); tracers.setColorAt(n, COL.set(t.c)); n++; }
  tracers.count = n; tracers.instanceMatrix.needsUpdate = true; if (tracers.instanceColor) tracers.instanceColor.needsUpdate = true;
  n = 0;
  for (let i = pList.length - 1; i >= 0; i--) { const p = pList[i]; p.t += dt; if (p.t > p.life) { pList.splice(i, 1); continue; } p.vy -= 12 * dt; p.x += p.vx * dt; p.y = Math.max(0.05, p.y + p.vy * dt); p.z += p.vz * dt; }
  for (const p of pList) { if (n >= MAX_P) break; const s = p.s * (1 - p.t / p.life); M4.compose(V3.set(p.x, p.y, p.z), QQ.setFromEuler(EUL.set(p.t * 9, p.t * 7, 0)), S3.setScalar(s)); parts.setMatrixAt(n, M4); parts.setColorAt(n, p.c); n++; }
  parts.count = n; parts.instanceMatrix.needsUpdate = true; if (parts.instanceColor) parts.instanceColor.needsUpdate = true;
  for (const h of hitStars) { if (!h.g.visible) continue; h.t -= dt; h.g.quaternion.copy(camera.quaternion); h.g.scale.setScalar(h.s * (0.8 + Math.max(0, h.t) * 2)); if (h.t <= 0) h.g.visible = false; }
  if (burstT >= 0) { burstT += dt; const k = burstT / 0.5; burstRing.visible = burstBall.visible = k < 1; burstRing.scale.setScalar(0.5 + k * 3.6); burstRing.material.opacity = 1 - k; burstBall.scale.setScalar(0.4 + k * 2.4); burstBall.material.opacity = (1 - k) * 0.9; if (k >= 1) burstT = -1; }
  if (pillarT >= 0) { pillarT += dt; const k = pillarT / 0.9; let i = 0; for (const [x, z] of pillarPos) { if (i >= 24) break; M4.compose(V3.set(x, 0, z), QQ.identity(), S3.set(1 - k * 0.7, 1, 1 - k * 0.7)); pillars.setMatrixAt(i++, M4); } pillars.count = k < 1 ? i : 0; pillars.instanceMatrix.needsUpdate = true; pillars.material.opacity = 0.6 * (1 - k); if (k >= 1) pillarT = -1; }
  const p = game.player;
  shieldBall.visible = p.shieldT > 0 && state === 'play'; if (shieldBall.visible) { shieldBall.position.set(p.x, 0.9, 0); shieldBall.rotation.y += dt * 0.8; shieldBall.material.opacity = 0.16 + Math.sin(clock * 8) * 0.04 + (p.shieldT < 1.2 && clock * 8 % 2 < 1 ? -0.1 : 0); }
}

// camera: BA-like elevated 3/4 view from behind-left; look-at leads toward the current target (Sakurai)
const camPos = new THREE.Vector3(-6, 9, 12), camLook = new THREE.Vector3(0, 1, -6), tmpPos = new THREE.Vector3(), tmpLook = new THREE.Vector3();
function updateCamera(dt) {
  const p = game.player;
  if (camMode === 'title') {
    const t = clock * 0.15;
    tmpPos.set(-0.5 + Math.sin(t) * 0.12, 0.8, 4.9); tmpLook.set(-0.92, 1.42, 2);
  } else if (cutT > 0) {
    tmpPos.set(p.x + 1.6, 1.4, -2.6); tmpLook.set(p.x, 1.15, 0);   // EX: swing in front of her for the cut-in beat
  } else {
    let tx = 0, tz = -8, n = 0;
    for (const e of game.enemies) if (e.hp > 0 && e.z > -18) { tx += e.x; tz += e.z; n++; }
    if (n) { tx /= n; tz /= n; }
    tmpLook.set(3.4 + p.x * 0.35 + tx * 0.15, 0.4, -1.8 + (tz + 8) * 0.1);
    tmpPos.set(-2.4 + p.x * 0.35, 8.8, 8.2);
  }
  const k = 1 - Math.exp(-dt * (cutT > 0 ? 9 : camMode === 'title' ? 3 : 4.5));
  camPos.lerp(tmpPos, k); camLook.lerp(tmpLook, k);
  const fov = camMode === 'title' || cutT > 0 ? 36 : 42; if (Math.abs(camera.fov - fov) > 0.01) { camera.fov += (fov - camera.fov) * k; camera.updateProjectionMatrix(); }
  camera.position.copy(camPos);
  // shake: small = vertical only, big = all directions (Sakurai)
  const s = trauma * trauma, t = performance.now() / 1000;
  camera.position.x += s * 0.35 * Math.sin(t * 47.3); camera.position.y += s * 0.35 * Math.sin(t * 53.1 + 1) + shakeVert * Math.sin(t * 90); camera.position.z += s * 0.25 * Math.sin(t * 41.7 + 2);
  camera.lookAt(camLook);
  trauma = Math.max(0, trauma - dt * 1.6); shakeVert = Math.max(0, shakeVert - dt * 0.9);
}
function updateMilfy(dt) {
  const p = game.player;
  if (state === 'title' || state === 'loading') { avatar.position.set(0, 0, 2); avatar.rotation.y = -0.25; pose.crouchT = 0; pose.aimT = 0; }
  else {
    avatar.position.set(p.x, 0, 0.15);
    const dashing = p.dashT > 0;
    const yaw = dashing ? Math.PI + (SLOTS[p.slot] > SLOTS[p.dashFrom] ? -1.2 : 1.2) : Math.PI - 0.15;
    let d = yaw - avatar.rotation.y; d = Math.atan2(Math.sin(d), Math.cos(d)); avatar.rotation.y += d * (1 - Math.exp(-dt * 18));
    pose.crouchT = state === 'result' ? 0 : dashing ? 0.45 : exposed(p) ? 0 : 1;
    pose.aimT = state === 'play' && p.peek && !dashing ? 1 : 0;
  }
  if (H) { H.setSpeed(state === 'play' && p.dashT > 0 ? 3.6 : 0); H.update(dt); }
  if (halo) { halo.rotation.y += dt * 0.6; halo.position.y = 0.27 + Math.sin(clock * 2.2) * 0.012; }
}
const projV = new THREE.Vector3();
function toScreen(x, y, z) { projV.set(x, y, z).project(camera); return [(projV.x * 0.5 + 0.5) * innerWidth, (-projV.y * 0.5 + 0.5) * innerHeight, projV.z < 1]; }
function updateDom(dt) {
  // floating numbers
  for (let i = pops.length - 1; i >= 0; i--) {
    const p = pops[i]; p.t += dt; if (p.t > p.life) { p.el.remove(); pops.splice(i, 1); continue; }
    const [sx, sy, vis] = toScreen(p.p.x, p.p.y, p.p.z); const k = p.t / p.life;
    const sc = k < 0.12 ? 0.6 + k / 0.12 * 0.7 : 1.3 - Math.min(0.3, (k - 0.12) * 1.5);
    p.el.style.transform = `translate(${sx + p.dx * k}px, ${sy - k * 40}px) translate(-50%,-50%) scale(${sc})`; p.el.style.opacity = vis ? String(k > 0.7 ? (1 - k) / 0.3 : 1) : '0';
  }
  if (state !== 'play' && state !== 'result') return;
  const g = game, p = g.player;
  // "!" over every enemy that is about to fire, enemy HP bars once damaged
  const seen = new Set();
  for (const e of g.enemies) {
    if (e.hp <= 0) continue;
    const top = e.y + (e.type === 'boss' ? 4.4 : e.type === 'drone' ? 0.9 : 1.9);
    if (e.state === 'tele') {
      seen.add(e.id); let el = alerts.get(e.id);
      if (!el) { el = document.createElement('div'); el.className = 'alert' + (e.type === 'drone' ? ' sky' : ''); el.textContent = '!'; popsEl.appendChild(el); alerts.set(e.id, el); }
      const [sx, sy] = toScreen(e.x, top + 0.5, e.z); const k = e.t / e.tele; el.style.transform = `translate(${sx}px,${sy}px) scale(${1 + k * 0.5})`;
    }
    if (e.hp < e.maxHp && e.type !== 'boss') {
      let el = ehps.get(e.id); if (!el) { el = document.createElement('div'); el.className = 'ehp'; el.appendChild(document.createElement('i')); popsEl.appendChild(el); ehps.set(e.id, el); }
      const [sx, sy] = toScreen(e.x, top, e.z); el.style.transform = `translate(${sx}px,${sy}px)`; el.firstChild.style.transform = `scaleX(${e.hp / e.maxHp})`;
    }
  }
  for (const [id, el] of alerts) if (!seen.has(id)) { el.remove(); alerts.delete(id); }
  for (const [id, el] of ehps) { const e = eById(id); if (!e || e.hp <= 0) { el.remove(); ehps.delete(id); } }
  // HUD
  $('wave').textContent = Math.max(1, g.wave); $('left').textContent = remaining(g);
  $('time').textContent = fmt(g.timeLeft); $('time').parentElement.classList.toggle('low', g.timeLeft < 30);
  $('hpNum').textContent = Math.ceil(p.hp); $('hpFill').style.transform = `scaleX(${p.hp / RULES.hp})`; $('hpFill').parentElement.classList.toggle('low', p.hp < 35);
  const reloading = !p.peek && p.ammo < RULES.mag && p.dashT <= 0;
  ammoEl.classList.toggle('reload', reloading);
  [...ammoEl.children].forEach((el, i) => el.classList.toggle('e', reloading ? i >= Math.floor(p.reloadT / RULES.reload * RULES.mag) : i >= p.ammo));
  const tag = $('stateTag'); const st = p.shieldT > 0 ? ['GUARD', 'guard'] : p.dashT > 0 ? ['MOVE', ''] : p.peek ? ['FIRE', 'peek'] : reloading ? ['RELOAD', ''] : ['COVER', ''];
  tag.textContent = st[0]; tag.className = 'tag ' + st[1];
  $('costNum').textContent = Math.floor(g.cost);
  [...costbar.children].forEach((el, i) => { const f = Math.max(0, Math.min(1, g.cost - i)); el.firstChild.style.transform = `scaleX(${f})`; el.classList.toggle('full', f >= 1); });
  exCards.forEach((el, i) => { const ok = g.cost >= EX[i].cost; el.classList.toggle('dim', !ok); el.classList.toggle('ready', ok); });
  const boss = g.enemies.find(e => e.type === 'boss' && e.hp > 0);
  $('bossbar').classList.toggle('hidden', !boss); if (boss) $('bossfill').style.transform = `scaleX(${boss.hp / boss.maxHp})`;
}
function updateFlash(dt) {
  const f = $('flash');
  if (!flashSeq.length) { f.style.opacity = '0'; return; }
  const s = flashSeq[0]; f.style.background = s.c; f.style.opacity = String(s.a); s.d -= dt; if (s.d <= 0) flashSeq.shift();
}

// ---------------------------------------------------------------- loop
let last = performance.now(), fps = 0, frames = 0, fpsAcc = 0, frameMs = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; clock += dt;
  if (state === 'play') {
    acc += dt;
    while (acc >= TICK) {
      acc -= TICK;
      if (hitstop > 0) { hitstop--; continue; }
      step(game, readInput());
      for (const ev of drainEvents(game)) onEvent(ev);
      if (state !== 'play') break;
    }
  } else if (state === 'result') resultT += dt;
  if (cutT > 0) cutT -= dt;
  updateMilfy(dt); updateEnemies(dt); updateFx(dt); updateCamera(dt);
  world.clouds.rotation.y += dt * 0.004;
  const a = performance.now(); renderer.render(scene, camera); frameMs = performance.now() - a;
  updateDom(dt); updateFlash(dt);
  frames++; fpsAcc += dt; if (fpsAcc > 0.5) { fps = frames / fpsAcc; frames = 0; fpsAcc = 0; }
  window.__game.calls = renderer.info.render.calls; window.__game.tris = renderer.info.render.triangles;
  requestAnimationFrame(frame);
}
window.__game = {
  get state() { return state; }, get game() { return game; }, get ready() { return ready; }, get hasMilfy() { return !!H; },
  get fps() { return fps; }, get cpuFrameMs() { return frameMs; }, programs: () => renderer.info.programs?.length ?? 0,
  start: () => startGame(), calls: 0, tris: 0,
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
addEventListener('error', e => { const el = $('err'); el.textContent = 'Error: ' + (e.message || e); el.classList.remove('hidden'); });
showOnly('title');
requestAnimationFrame(frame);
loadMilfy().then(() => {
  ready = true; state = 'title';
  const b = $('startBtn'); b.disabled = false; b.querySelector('span').textContent = 'START ▸ SPACE / TAP';
  if (H) H.setExpression('joy', 0.35);
  if (Q.get('autostart') === '1') startGame();
});
