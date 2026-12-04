import * as THREE from 'three';
import { loadAssets } from './assets.js';
import { buildStaticLevel } from './level.js';
import { RenderSync } from './render-sync.js';
import { createGame, startGame, step, TICK, hashState } from './game-core.js';
import { GreedyBot } from './bot.js';
import { InputController } from './input.js';
import { UI } from './ui.js';
import { DepotAudio } from './audio.js';
import { sharedUniforms } from './toon.js';

const canvas = document.getElementById('gameCanvas');
const params = new URLSearchParams(location.search);
const autoplay = params.get('autoplay') === '1';
const baseSeed = Number(params.get('seed') || 4);
const ui = new UI();
const input = new InputController();
const audio = new DepotAudio();

// perf: preserveDrawingBuffer:false lets the browser swap instead of copying the frame (three.js manual "Tips");
// samplePixels() renders right before reading instead. Pixel ratio capped at 1.5 (Utsubo #80 / MDN smaller back buffer).
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;

const scene = new THREE.Scene();
scene.background = new THREE.Color('#9AA3AA');
scene.fog = new THREE.Fog('#9AA3AA', 24, 58);
const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 110);
const keyLight = new THREE.DirectionalLight('#FFF1DC', 1.4);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -13; keyLight.shadow.camera.right = 13;
keyLight.shadow.camera.top = 13; keyLight.shadow.camera.bottom = -13;
keyLight.shadow.camera.near = 2; keyLight.shadow.camera.far = 48;
keyLight.shadow.bias = -0.00016;
keyLight.shadow.normalBias = 0.025;
keyLight.shadow.radius = 2;
scene.add(keyLight, keyLight.target);

let assets = null, statics = null, syncer = null;
let state = createGame(baseSeed);
let runSeed = baseSeed;
const bot = new GreedyBot();
let accumulator = 0, lastTime = performance.now();
let autoStarted = false, resultShown = false;
const cameraPos = new THREE.Vector3(0, 9.12, 6.72);
// scratch objects reused every frame (Discover three.js: don't create objects in the render loop)
const _desired = new THREE.Vector3(), _forward = new THREE.Vector3(), _left = new THREE.Vector3(), _keyDir = new THREE.Vector3(), _rimDir = new THREE.Vector3();
const _c = new THREE.Color();
const ENV = {
  fogA: new THREE.Color('#9AA3AA'), fogB: new THREE.Color('#D9D6CC'),
  keyA: new THREE.Color('#E7E9E5'), keyB: new THREE.Color('#FFF1DC'),
  coolA: new THREE.Color('#8399B8'), coolB: new THREE.Color('#9FB4D6'),
  tintA: new THREE.Color('#9EADCC'), tintB: new THREE.Color('#C2CDE4')
};
let envT = -1;

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);
resize();

function start() {
  audio.unlock();
  if (!assets) return;
  if (state.mode === 'title') {
    startGame(state); ui.showGame(); audio.start(); resultShown = false;
  } else if (state.mode === 'result') {
    runSeed += 1;
    resetGame(runSeed);
    startGame(state); ui.showGame(); audio.start(); resultShown = false;
  }
}
input.onStart(start);
input.onMute(() => audio.toggleMute());
audio.onMute((muted) => ui.setMuted(muted));
function resetGame(seed) {
  state = createGame(seed);
  accumulator = 0; resultShown = false;
}
function processEvents() {
  for (const e of state.events) {
    ui.eventToast(e);
    if (e.type === 'pickup') audio.pickup();
    if (e.type === 'deliver') audio.deliver();
    if (e.type === 'line') audio.line();
    if (e.type === 'hit') audio.hit(e.dropped);
    if (e.type === 'win') audio.win();
    if (e.type === 'lose') audio.lose();
  }
}
function updateEnvironment() {
  const t = state.linesRestored / 3;
  if (t === envT) return; // only changes when a line is restored
  envT = t;
  _c.copy(ENV.fogA).lerp(ENV.fogB, t);
  scene.fog.color.copy(_c); scene.background.copy(_c);
  scene.fog.near = 24 + t * 5; scene.fog.far = 56 + t * 10;
  sharedUniforms.uKeyColor.value.copy(ENV.keyA).lerp(ENV.keyB, t).multiplyScalar(0.92 + t * 0.22);
  sharedUniforms.uCoolColor.value.copy(ENV.coolA).lerp(ENV.coolB, t);
  sharedUniforms.uShadowTint.value.copy(ENV.tintA).lerp(ENV.tintB, t);
  keyLight.intensity = 1.05 + t * 0.55;
}
function updateCamera(dt) {
  const r = state.robot;
  _desired.set(r.x, 9.12, r.z + 6.72);
  const k = 1 - Math.exp(-4.8 * dt);
  cameraPos.lerp(_desired, k);
  camera.position.copy(cameraPos);
  camera.lookAt(r.x, 0.4, r.z - 0.8);
}
function updateLighting() {
  const forward = _forward;
  camera.getWorldDirection(forward); forward.y = 0; forward.normalize();
  const left = _left.set(-forward.z, 0, forward.x);
  const keyDir = _keyDir.copy(forward).multiplyScalar(-0.56).addScaledVector(left, 0.36);
  keyDir.y += 0.78; keyDir.normalize();
  sharedUniforms.uKeyDir.value.copy(keyDir);
  sharedUniforms.uRimDir.value.copy(_rimDir.set(-forward.x, 0.35, -forward.z).normalize());
  const r = state.robot;
  keyLight.position.set(r.x + keyDir.x * 22, keyDir.y * 22, r.z + keyDir.z * 22);
  keyLight.target.position.set(r.x, 0, r.z);
  keyLight.target.updateMatrixWorld();
}
function samplePixels() {
  // drawing buffer is not preserved: render and read in the same task (three.js manual "Tips: screenshot")
  renderer.render(scene, camera);
  const gl = renderer.getContext();
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const pix = new Uint8Array(4), colors = new Set();
  let bright = 0, samples = 0;
  for (let yy = 0.12; yy < 0.92; yy += 0.1) for (let xx = 0.08; xx < 0.96; xx += 0.08) {
    gl.readPixels(Math.floor(w * xx), Math.floor(h * yy), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pix);
    colors.add(`${pix[0]},${pix[1]},${pix[2]}`);
    if (pix[0] + pix[1] + pix[2] > 100) bright++;
    samples++;
  }
  return { unique: colors.size, bright, samples, width: w, height: h };
}
function snapshot() {
  return {
    mode: state.mode, outcome: state.outcome, time: state.elapsed, timeLeft: state.timeLeft,
    x: state.robot.x, z: state.robot.z, carried: state.carried.length, lines: state.linesRestored,
    delivered: state.stats.delivered, score: state.score, hash: hashState(state), loaded: assets?.loaded.length || 0
  };
}
window.__game = {
  get state() { return state; },
  coreState: state,
  start,
  core: { createGame, startGame, step, hashState },
  stateSnapshot: snapshot,
  samplePixels,
  get assetsLoaded() { return assets?.loaded.length || 0; },
  get audioReady() { return audio.ready; },
  get muted() { return audio.muted; }
};

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.08, (now - lastTime) / 1000);
  lastTime = now;
  if (!syncer) { renderer.render(scene, camera); return; }
  if (autoplay && !autoStarted && assets) {
    autoStarted = true;
    setTimeout(start, 450);
  }
  accumulator += dt;
  while (accumulator >= TICK) {
    const controls = autoplay && state.mode === 'playing' ? bot.input(state) : input.sample();
    step(state, controls, TICK);
    processEvents();
    accumulator -= TICK;
  }
  updateEnvironment();
  syncer.sync(state, dt);
  updateCamera(dt);
  updateLighting();
  ui.update(state);
  audio.update(state);
  if (state.mode === 'result' && !resultShown) {
    resultShown = true; ui.showResult(state);
  }
  window.__game.coreState = state;
  renderer.render(scene, camera);
}

async function boot() {
  try {
    const audioReady = audio.load();
    assets = await loadAssets((done, total) => ui.loading(done, total));
    await audioReady;
    statics = buildStaticLevel(scene, assets);
    syncer = new RenderSync(scene, assets, statics);
    ui.showTitle();
    updateCamera(1);
    updateLighting();
  } catch (err) {
    console.error(err);
    ui.loadingText.textContent = `読込失敗: ${err.message}`;
  }
}
boot();
requestAnimationFrame(frame);
