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

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
const cameraPos = new THREE.Vector3(0, 11.4, 8.4);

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
    if (e.type === 'hit') audio.hit();
    if (e.type === 'win') audio.win();
    if (e.type === 'lose') audio.lose();
  }
}
function updateEnvironment() {
  const t = state.linesRestored / 3;
  const fog = new THREE.Color('#9AA3AA').lerp(new THREE.Color('#D9D6CC'), t);
  scene.fog.color.copy(fog); scene.background.copy(fog);
  scene.fog.near = 24 + t * 5; scene.fog.far = 56 + t * 10;
  sharedUniforms.uKeyColor.value.copy(new THREE.Color('#E7E9E5').lerp(new THREE.Color('#FFF1DC'), t)).multiplyScalar(0.92 + t * 0.22);
  sharedUniforms.uCoolColor.value.copy(new THREE.Color('#8399B8').lerp(new THREE.Color('#9FB4D6'), t));
  sharedUniforms.uShadowTint.value.copy(new THREE.Color('#9EADCC').lerp(new THREE.Color('#C2CDE4'), t));
  keyLight.intensity = 1.05 + t * 0.55;
}
function updateCamera(dt) {
  const r = state.robot;
  const target = new THREE.Vector3(r.x, 0, r.z);
  const desired = new THREE.Vector3(r.x, 11.4, r.z + 8.4);
  const k = 1 - Math.exp(-4.8 * dt);
  cameraPos.lerp(desired, k);
  camera.position.copy(cameraPos);
  camera.lookAt(target.x, 0.4, target.z - 0.8);
}
function updateLighting() {
  const forward = new THREE.Vector3();
  camera.getWorldDirection(forward); forward.y = 0; forward.normalize();
  const left = new THREE.Vector3(-forward.z, 0, forward.x);
  const keyDir = new THREE.Vector3().copy(forward).multiplyScalar(-0.56).addScaledVector(left, 0.36).add(new THREE.Vector3(0, 0.78, 0)).normalize();
  sharedUniforms.uKeyDir.value.copy(keyDir);
  const rimDir = new THREE.Vector3().copy(forward).multiplyScalar(-1).add(new THREE.Vector3(0, 0.35, 0)).normalize();
  sharedUniforms.uRimDir.value.copy(rimDir);
  const r = state.robot;
  keyLight.position.set(r.x + keyDir.x * 22, keyDir.y * 22, r.z + keyDir.z * 22);
  keyLight.target.position.set(r.x, 0, r.z);
  keyLight.target.updateMatrixWorld();
}
function samplePixels() {
  const gl = renderer.getContext();
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
  const pix = new Uint8Array(4), colors = new Set();
  let bright = 0, samples = 0;
  for (let yy = 0.15; yy < 0.9; yy += 0.15) for (let xx = 0.1; xx < 0.95; xx += 0.1) {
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
  get assetsLoaded() { return assets?.loaded.length || 0; }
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
  if (state.mode === 'result' && !resultShown) {
    resultShown = true; ui.showResult(state);
  }
  window.__game.coreState = state;
  renderer.render(scene, camera);
}

async function boot() {
  try {
    assets = await loadAssets((done, total) => ui.loading(done, total));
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
