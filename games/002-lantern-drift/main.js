import * as THREE from 'three';
import { createGame, step, WORLD } from './game-core.js';
import { HEX } from './palette.js';
import { createMaterials, createWorld, createBoat, createLanternMesh, createMoon, updateDressing } from './world.js';
import { createWater, updateWater } from './water.js';
import { PixelPipeline } from './post.js';
import { PixelCamera } from './camera.js';
import { InputController } from './input.js';
import { GameUI } from './ui.js';
import { GameAudio } from './audio.js';
import { collectLanternPools, updateMaterialTime } from './materials.js';

THREE.ColorManagement.enabled = false;

const canvas = document.getElementById('gameCanvas');
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true
});
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
renderer.setClearColor(new THREE.Color(HEX.skyDusk[0]), 1);

const scene = new THREE.Scene();
scene.background = new THREE.Color(HEX.skyDusk[0]);
const mats = createMaterials();
const dressing = createWorld(scene, mats);
const water = createWater();
scene.add(water);

const boatMesh = createBoat(mats);
scene.add(boatMesh);
const carriedMeshes = [];
for (let i = 0; i < 3; i++) {
  const l = createLanternMesh(mats, 0.74);
  const slots = [[-0.24, 0.76, -0.62], [0.24, 0.76, -0.62], [0, 0.76, 0.1]];
  l.position.set(...slots[i]);
  l.visible = false;
  boatMesh.add(l);
  carriedMeshes.push(l);
}

const sun = new THREE.DirectionalLight(0xffffff, 1.7);
sun.castShadow = true;
sun.shadow.mapSize.set(256, 256);
sun.shadow.camera.near = 4;
sun.shadow.camera.far = 95;
sun.shadow.camera.left = -28;
sun.shadow.camera.right = 28;
sun.shadow.camera.top = 28;
sun.shadow.camera.bottom = -28;
sun.shadow.bias = -0.002;
sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
scene.add(new THREE.AmbientLight(0x888888, 0.7));

const pipeline = new PixelPipeline(renderer);
const pixelCamera = new PixelCamera(innerWidth / innerHeight);
scene.add(pixelCamera.camera);
const skyBackdrop = new THREE.Mesh(
  new THREE.PlaneGeometry(220, 120),
  new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(HEX.skyDusk[0]) } },
    vertexShader: 'void main(){ gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uColor; void main(){ gl_FragColor = vec4(uColor, 0.0); }',
    depthWrite: true,
    depthTest: true
  })
);
skyBackdrop.position.set(0, 0, -64);
skyBackdrop.userData.noNormal = true;
pixelCamera.camera.add(skyBackdrop);
const moon = createMoon();
moon.position.set(7.8, 6.4, -58);
pixelCamera.camera.add(moon);

const audio = new GameAudio();
let mode = 'title';
let runNumber = 0;
let game = createGame(101);
let lastEvents = [];
const ui = new GameUI(startGame, () => audio.toggleMute());
ui.setMute(audio.muted);
ui.showTitle();
const input = new InputController(document.getElementById('touchLayer'), () => {
  if (mode !== 'playing') startGame();
});
window.addEventListener('keydown', e => {
  if (e.code === 'KeyM' && !e.repeat) ui.setMute(audio.toggleMute());
});

const lanternMeshes = new Map();
function clearLanternMeshes() {
  for (const mesh of lanternMeshes.values()) scene.remove(mesh);
  lanternMeshes.clear();
}
function rebuildLanternMeshes() {
  clearLanternMeshes();
  for (const lantern of game.lanterns) {
    const mesh = createLanternMesh(mats, lantern.state === 'water' ? 1 : 0.86);
    lanternMeshes.set(lantern.id, mesh);
    scene.add(mesh);
  }
}
rebuildLanternMeshes();

function startGame() {
  audio.ensure();
  runNumber++;
  game = createGame(500 + runNumber * 137);
  mode = 'playing';
  rebuildLanternMeshes();
  ui.showGame();
  ui.update(game);
}

function finishGame() {
  mode = 'result';
  const key = 'lantern-drift-best';
  const best = Math.max(game.score, Number(localStorage.getItem(key) || 0));
  localStorage.setItem(key, String(best));
  ui.showResult(game.score, best);
}

function handleEvents(events) {
  for (const e of events) {
    if (e.type === 'pickup') audio.pickup();
    else if (e.type === 'hit') audio.thunk();
    else if (e.type === 'deliver') audio.bell(e.count);
    else if (e.type === 'timeup') finishGame();
  }
  if (events.length) lastEvents = events.slice();
}

function lanternPoolPositions() {
  const b = game.boat;
  return game.lanterns
    .filter(l => l.state === 'water' || l.state === 'rising')
    .map(l => ({ l, d: Math.hypot(l.x - b.x, l.z - b.z) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 8)
    .map(({ l }) => ({ x: l.x, z: l.z, radius: l.state === 'rising' ? 2.4 : 2.0, power: l.state === 'rising' ? 1 : 0.9 }));
}

function syncVisuals(visualTime) {
  const b = game.boat;
  boatMesh.position.set(b.x, 0.05, b.z);
  boatMesh.rotation.y = b.angle;
  boatMesh.rotation.z = Math.sin(visualTime * 1.8) * 0.025;
  boatMesh.rotation.x = Math.cos(visualTime * 1.35) * 0.018;
  pixelCamera.pixelAlignObject(boatMesh);
  for (let i = 0; i < 3; i++) carriedMeshes[i].visible = i < b.carrying.length;

  for (const l of game.lanterns) {
    let mesh = lanternMeshes.get(l.id);
    if (!mesh) {
      mesh = createLanternMesh(mats, 1);
      lanternMeshes.set(l.id, mesh);
      scene.add(mesh);
    }
    mesh.visible = l.state !== 'carried';
    if (l.state === 'water') {
      mesh.position.set(l.x, 0.03 + Math.sin(visualTime * 1.7 + l.phase) * 0.07, l.z);
      mesh.rotation.y = l.phase + visualTime * 0.12;
      mesh.rotation.x = Math.sin(visualTime * 1.2 + l.phase) * 0.06;
      mesh.scale.setScalar(1.5);
      pixelCamera.pixelAlignObject(mesh);
    } else if (l.state === 'rising' || l.state === 'sky') {
      mesh.position.set(l.x, l.y + Math.sin(visualTime + l.phase) * 0.05, l.z);
      mesh.rotation.y = l.phase + visualTime * 0.35;
      mesh.scale.setScalar(l.state === 'sky' ? 0.72 : 0.86);
    }
  }
}

function resize() {
  pipeline.resize(innerWidth, innerHeight);
  pixelCamera.resize(pipeline.width / pipeline.height);
}
addEventListener('resize', resize);
resize();

let previous = performance.now();
let accumulator = 0;
let visualTime = 0;
const FIXED_DT = 1 / 60;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - previous) / 1000);
  previous = now;
  visualTime += dt;

  if (mode === 'playing') {
    accumulator += dt;
    const controls = input.read();
    while (accumulator >= FIXED_DT) {
      step(game, controls, FIXED_DT);
      handleEvents(game.events);
      accumulator -= FIXED_DT;
      if (mode !== 'playing') break;
    }
    ui.update(game);
  } else {
    accumulator = 0;
  }

  const night = mode === 'title' ? 0.12 : Math.min(1, game.time / WORLD.duration);
  const pools = lanternPoolPositions();
  updateMaterialTime(mats.all, visualTime, night);
  collectLanternPools(scene, mats.all, pools);
  updateWater(water, visualTime, night, game.boat, pools);
  if (mode === 'title') pixelCamera.setFraming(35, 20, 58);
  else pixelCamera.setFraming(43, 16.5, 49);
  pixelCamera.update(game.boat, pipeline.width, pipeline.height);
  syncVisuals(visualTime);
  updateDressing(dressing, visualTime);
  pipeline.setSubpixel(-pixelCamera.snapError.x, -pixelCamera.snapError.y);
  pipeline.setNight(night);
  pipeline.setNearFar(pixelCamera.camera.near, pixelCamera.camera.far);

  sun.target.position.set(game.boat.x, 0, game.boat.z);
  sun.position.set(game.boat.x - 30, 48, game.boat.z + 24);
  pipeline.render(scene, pixelCamera.camera);
}
requestAnimationFrame(frame);

window.__debug = {
  start: startGame,
  state: () => ({
    mode, time: game.time, score: game.score,
    carrying: game.boat.carrying.length, x: game.boat.x, z: game.boat.z,
    lanterns: game.lanterns.length, phase: game.phase
  }),
  input: v => input.read = () => v,
  warp: (x, z, angle = Math.PI / 2) => {
    game.boat.x = x; game.boat.z = z; game.boat.angle = angle; game.boat.speed = 0;
  },
  carryTest: () => {
    game.boat.carrying.length = 0;
    for (const l of game.lanterns.filter(v => v.state === 'water').slice(0, 3)) {
      l.state = 'carried'; l.slot = game.boat.carrying.length;
      game.boat.carrying.push(l.id);
    }
  },
  timeWarp: seconds => {
    game.time = Math.min(WORLD.duration - 1, game.time + seconds);
    game.remaining = WORLD.duration - game.time;
  },
  sampleColors: () => {
    const c = document.createElement('canvas');
    c.width = canvas.width; c.height = canvas.height;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0);
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    const colors = new Set();
    for (let i = 0; i < data.length; i += 16) colors.add(`${data[i]},${data[i + 1]},${data[i + 2]}`);
    return [...colors];
  }
};
