// main.js — three.js scene, input, HUD, QA evidence hooks.
import * as THREE from 'three';
import {
  createGame, step, drainEvents, installState, snapshot as coreSnapshot,
  timeMinutes, timeText, isDusk, dusk01, RULES, SESSION_SECONDS, speciesById, makeCompetentBot,
} from './game-core.js';
import {
  PALETTE, hex, createBokashiMaterial, addOutline, createOutlineMaterial, setOutlineResolution,
  createWaterMaterial, createSkyMaterial, createPaperPost, createVerticalBokashiMaterial, mixPalette, setPrintLight,
} from './print-shader.js';
import { FishingAudio } from './audio.js';

const params = new URLSearchParams(location.search);
const REC = Number(params.get('record')) || 0;
let seed = Number(params.get('seed') || 1);
const isCoarse = matchMedia('(pointer: coarse)').matches || innerWidth < 720;
const quality = params.get('q') === 'low' || params.get('q') === 'high' ? params.get('q') : (isCoarse ? 'low' : 'high');
const canvas = document.getElementById('c');
const $ = id => document.getElementById(id);
const dom = {
  hud: $('hud'), time: $('time'), countFish: $('countFish'), duskTag: $('duskTag'), muteBtn: $('muteBtn'),
  powerBox: $('powerBox'), powerFill: $('powerFill'), tensionBox: $('tensionBox'), needle: $('needle'), fightMsg: $('fightMsg'),
  cue: $('cue'), notice: $('notice'), aimHelp: $('aimHelp'), title: $('titleScreen'), how: $('howScreen'),
  startBtn: $('startBtn'), howBtn: $('howBtn'), closeHow: $('closeHow'), catchCard: $('catchCard'), catchCall: $('catchCall'),
  catchName: $('catchName'), catchSize: $('catchSize'), catchFlavor: $('catchFlavor'), result: $('resultScreen'),
  rankLine: $('rankLine'), catchList: $('catchList'), noFish: $('noFish'), gyotaku: $('gyotaku'), points: $('points'),
  fishTotal: $('fishTotal'), biggest: $('biggest'), bestScore: $('bestScore'), tsunuke: $('tsunuke'), againBtn: $('againBtn'),
  touch: $('touch'), touchLeft: $('touchLeft'), touchRight: $('touchRight'), touchAction: $('touchAction'), err: $('err'),
};
window.addEventListener('error', e => { dom.err.textContent = 'エラー: ' + (e.message || 'unknown'); dom.err.classList.remove('hidden'); });

const renderer = new THREE.WebGLRenderer({ canvas, antialias: quality === 'low', alpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.info.autoReset = false;
renderer.setClearColor(hex('paper'), 1);
const scene = new THREE.Scene();
scene.background = hex('paper');
const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 220);
camera.position.set(0, 8.2, 15.5);
const cameraTarget = new THREE.Vector3(0, 0.8, -17);
camera.lookAt(cameraTarget);

const pigment = {
  deep: createBokashiMaterial({ low: quality === 'low', pigment: 'deep', dark: 'sumi', strength: 0.62, noiseAmp: 0.09 }),
  ai: createBokashiMaterial({ low: quality === 'low', pigment: 'ai', dark: 'deep', strength: 0.7, noiseAmp: 0.1 }),
  asagi: createBokashiMaterial({ low: quality === 'low', pigment: 'asagi', dark: 'ai', strength: 0.62, noiseAmp: 0.1 }),
  paper: createBokashiMaterial({ low: quality === 'low', pigment: 'paper', dark: 'asagi', strength: 0.45, noiseAmp: 0.08 }),
  beni: createBokashiMaterial({ low: quality === 'low', pigment: 'beni', dark: 'sumi', strength: 0.48, noiseAmp: 0.06 }),
  sumi: createBokashiMaterial({ low: quality === 'low', pigment: 'sumi', dark: 'sumi', strength: 0.28, noiseAmp: 0.04 }),
};
const flatInk = new THREE.MeshBasicMaterial({ color: hex('sumi'), side: THREE.DoubleSide });
const flatPaper = new THREE.MeshBasicMaterial({ color: hex('paper'), side: THREE.DoubleSide });

function add(mesh, parent = scene, outline = 0) {
  parent.add(mesh);
  if (outline) addOutline(mesh, outline);
  return mesh;
}
function shapeMesh(points, material, z = 0) {
  const sh = new THREE.Shape();
  sh.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) sh.lineTo(points[i][0], points[i][1]);
  sh.closePath();
  const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), material);
  m.position.z = z;
  return m;
}
function box(w, h, d, mat, x, y, z, parent = scene, outline = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  return add(m, parent, outline);
}


// Flat print strokes. These ribbons are geometry, not WebGL lines, so key lines keep
// a woodblock-like 1.5–2.5 px presence instead of disappearing at 1 px.
function ribbonGeometry(points, width, closed = false) {
  const n = points.length;
  const pos = [], idx = [];
  const get = i => points[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))];
  for (let i = 0; i < n; i++) {
    const a = get(i - 1), b = get(i), c = get(i + 1);
    let dx = c[0] - a[0], dy = c[1] - a[1];
    const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l;
    const nx = -dy * width * 0.5, ny = dx * width * 0.5;
    pos.push(b[0] + nx, b[1] + ny, 0, b[0] - nx, b[1] - ny, 0);
  }
  const segCount = closed ? n : n - 1;
  for (let i = 0; i < segCount; i++) {
    const j = (i + 1) % n, a = i * 2, b = j * 2;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
function multiRibbonGeometry(items) {
  const pos = [], idx = [];
  let base = 0;
  for (const item of items) {
    const g = ribbonGeometry(item.points, item.width, !!item.closed);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) pos.push(p.getX(i), p.getY(i), p.getZ(i));
    for (const ix of g.index.array) idx.push(base + ix);
    base += p.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  return out;
}
function ribbonMesh(points, width, material = flatInk, closed = false) {
  return new THREE.Mesh(ribbonGeometry(points, width, closed), material);
}
function addShapeInkOutline(mesh, points, width = 0.08) {
  const r = ribbonMesh(points, width, flatInk, true);
  r.position.z = 0.018;
  r.renderOrder = 4;
  mesh.add(r);
  return r;
}
function addOpenInkContour(mesh, points, width = 0.08) {
  const r = ribbonMesh(points, width, flatInk, false);
  r.position.z = 0.02;
  r.renderOrder = 4;
  mesh.add(r);
  return r;
}
function pinePadGeometry() {
  // A Hiroshige needle pad is a wide, flat cloud with a nearly level top and an
  // irregular needle-fringed lower edge; it should never collapse into an ellipse.
  const sh = new THREE.Shape();
  sh.moveTo(-1.0, -0.02);
  sh.quadraticCurveTo(-0.78, 0.27, -0.52, 0.21);
  sh.quadraticCurveTo(-0.20, 0.35, 0.08, 0.21);
  sh.quadraticCurveTo(0.42, 0.32, 0.72, 0.15);
  sh.quadraticCurveTo(0.91, 0.09, 1.0, -0.04);
  sh.lineTo(0.73, -0.12);
  sh.lineTo(0.56, -0.27);
  sh.lineTo(0.39, -0.11);
  sh.lineTo(0.20, -0.31);
  sh.lineTo(0.02, -0.12);
  sh.lineTo(-0.18, -0.30);
  sh.lineTo(-0.37, -0.10);
  sh.lineTo(-0.57, -0.25);
  sh.lineTo(-0.75, -0.09);
  sh.lineTo(-1.0, -0.02);
  return new THREE.ShapeGeometry(sh, 5);
}
function pineNeedleGeometry() {
  return multiRibbonGeometry([
    { points: [[-0.74, -0.01], [-0.20, 0.045], [0.48, 0.02], [0.78, -0.02]], width: 0.025 },
    { points: [[-0.48, 0.02], [-0.61, -0.16]], width: 0.018 },
    { points: [[-0.18, 0.035], [-0.28, -0.20]], width: 0.018 },
    { points: [[0.12, 0.03], [0.05, -0.20]], width: 0.018 },
    { points: [[0.43, 0.015], [0.34, -0.15]], width: 0.018 },
  ]);
}
function pineTrunkGeometry() {
  return multiRibbonGeometry([
    { points: [[-0.07, 0.0], [0.09, 0.32], [-0.06, 0.66], [0.11, 1.02], [-0.02, 1.36]], width: 0.105 },
    { points: [[0.0, 0.58], [-0.36, 0.84]], width: 0.042 },
    { points: [[0.02, 0.88], [0.36, 1.11]], width: 0.037 },
  ]);
}
function setCylinderBetween(inst, index, ax, ay, az, bx, by, bz, radius) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const len = Math.hypot(dx, dy, dz) || 0.001;
  dummy.position.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
  dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx / len, dy / len, dz / len));
  dummy.scale.set(radius, len, radius);
  dummy.updateMatrix();
  inst.setMatrixAt(index, dummy.matrix);
}

// --- water and sky ---
const waterMat = createWaterMaterial(quality);
const waterSeg = quality === 'high' ? [120, 70] : [70, 42];
const water = new THREE.Mesh(new THREE.PlaneGeometry(170, 105, waterSeg[0], waterSeg[1]), waterMat);
water.rotation.x = -Math.PI / 2;
water.position.set(0, 0, -25);
scene.add(water);
const skyMat = createSkyMaterial(quality);
const sky = new THREE.Mesh(new THREE.PlaneGeometry(190, 78, 1, 1), skyMat);
sky.position.set(0, 26, -88);
scene.add(sky);

// --- print composition: Fuji, layered headlands, pines, torii, boats, geese ---
function makeFujiSpec(height = 23, segments = 40) {
  const offsets = [0], angles = [];
  let run = 0;
  for (let i = 1; i <= segments; i++) {
    const t = (i - 0.5) / segments;
    const u = Math.max(0, Math.min(1, (t - 0.25) / 0.5));
    const ease = u * u * (3 - 2 * u);
    const deg = 15 + 23 * ease;
    run += (height / segments) / Math.tan(deg * Math.PI / 180);
    offsets.push(run);
    angles.push(deg);
  }
  const points = [];
  for (let i = 0; i <= segments; i++) points.push([offsets[i] - run, height * i / segments]);
  for (let i = segments - 1; i >= 0; i--) points.push([run - offsets[i], height * i / segments]);
  const xAt = y => {
    const u = Math.max(0, Math.min(segments, y / height * segments));
    const i = Math.min(segments - 1, Math.floor(u));
    const f = u - i;
    return offsets[i] + (offsets[i + 1] - offsets[i]) * f - run;
  };
  const capY = height * 0.8;
  const leftCap = xAt(capY), rightCap = -leftCap;
  const snowPoints = [[leftCap, capY]];
  for (let i = 0; i <= segments; i++) {
    const y = height * i / segments;
    if (y > capY + 0.001) snowPoints.push([xAt(y), y]);
  }
  for (let i = segments - 1; i >= 0; i--) {
    const y = height * i / segments;
    if (y > capY + 0.001) snowPoints.push([-xAt(y), y]);
  }
  snowPoints.push([rightCap, capY]);
  for (const [u, v] of [[0.16, 0.18], [0.34, -0.48], [0.5, 0.12], [0.66, -0.38], [0.82, 0.25]]) {
    snowPoints.push([rightCap + (leftCap - rightCap) * u, capY + v]);
  }
  const topQuarter = angles.slice(Math.floor(segments * 0.75));
  return {
    points, snowPoints,
    metrics: {
      height, width: +(run * 2).toFixed(2), segments,
      baseAngleDeg: +angles[0].toFixed(1), topAngleDeg: +angles[segments - 1].toFixed(1),
      midAngleDeg: +angles[Math.floor(segments * 0.5)].toFixed(1),
      topQuarterMinAngleDeg: +Math.min(...topQuarter).toFixed(1), snowcapFraction: 0.2,
      concave: angles.every((v, i) => i === 0 || v >= angles[i - 1] - 0.001),
    },
  };
}
const fujiSpec = makeFujiSpec();
const fujiPts = fujiSpec.points;
const fuji = shapeMesh(fujiPts, createVerticalBokashiMaterial({ low: quality === 'low', bottom: 'deep', top: mixPalette('ai', 'asagi', 0.58), y0: 1.0, y1: 11.2, noiseAmp: 0.48 }), -80);
fuji.scale.set(0.45, 0.45, 1); fuji.position.set(-7.55, 1.0, -80); scene.add(fuji);
addOpenInkContour(fuji, fujiPts, 0.30);
const snowPts = fujiSpec.snowPoints;
const snow = shapeMesh(snowPts, flatPaper, -79.8);
snow.scale.set(0.45, 0.45, 1); snow.position.set(-7.55, 1.0, -79.8); scene.add(snow);
addShapeInkOutline(snow, snowPts, 0.25);

const farHillPts = [[-90, 0], [-62, 1.2], [-36, 0.9], [-12, 1.5], [16, 1.0], [45, 1.6], [90, 0.8], [90, -5], [-90, -5]];
const farHills = shapeMesh(farHillPts, createVerticalBokashiMaterial({ low: quality === 'low',
  bottom: mixPalette('ai', 'paper', 0.34), top: mixPalette('asagi', 'paper', 0.38), y0: 0.2, y1: 2.1, noiseAmp: 0.4,
}), -72);
farHills.position.y = 0.6; scene.add(farHills);
addOpenInkContour(farHills, farHillPts.slice(0, 7), 0.085);

const rearLeftPts = [[-90, -2], [-72, 4.8], [-52, 6.5], [-28, 4.7], [-10, -2]];
const rearLeft = shapeMesh(rearLeftPts, createVerticalBokashiMaterial({ low: quality === 'low',
  bottom: mixPalette('ai', 'paper', 0.16), top: 'asagi', y0: -1.5, y1: 6.8, noiseAmp: 0.34,
}), -63);
scene.add(rearLeft);
addOpenInkContour(rearLeft, rearLeftPts, 0.092);
const rearRightPts = [[8, -2], [25, 4.2], [47, 6.8], [69, 4.5], [90, 1.2], [90, -5], [8, -5]];
const rearRight = shapeMesh(rearRightPts, createVerticalBokashiMaterial({ low: quality === 'low',
  bottom: mixPalette('ai', 'paper', 0.15), top: 'asagi', y0: -1.5, y1: 7.1, noiseAmp: 0.34,
}), -64);
scene.add(rearRight);
addOpenInkContour(rearRight, rearRightPts.slice(0, 5), 0.092);

const leftHeadPts = [[-90, -2], [-74, 6.5], [-52, 7.8], [-28, 3.2], [-8, -2]];
const leftHead = shapeMesh(leftHeadPts, createVerticalBokashiMaterial({ low: quality === 'low', bottom: 'deep', top: mixPalette('ai', 'asagi', 0.35), y0: -1.5, y1: 7.9, noiseAmp: 0.42 }), -55);
scene.add(leftHead);
addOpenInkContour(leftHead, leftHeadPts, 0.11);
const rightHeadPts = [[8, -2], [24, 5.4], [48, 8.5], [68, 5.5], [90, 1.5], [90, -5], [8, -5]];
const rightHead = shapeMesh(rightHeadPts, createVerticalBokashiMaterial({ low: quality === 'low', bottom: 'deep', top: mixPalette('ai', 'asagi', 0.32), y0: -1.5, y1: 8.4, noiseAmp: 0.42 }), -57);
scene.add(rightHead);
addOpenInkContour(rightHead, rightHeadPts.slice(0, 5), 0.11);

// Small scale marks on the left headland: house silhouettes and a paper lighthouse.
const village = new THREE.Group();
village.position.z = -54.55;
scene.add(village);
function flatRect(w, h, mat, x, y, parent) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, 0); parent.add(m); return m;
}
for (const [x, y, sc] of [[-63, 6.25, 0.8], [-58.8, 6.85, 0.65], [-54.8, 7.08, 0.72]]) {
  flatRect(0.75 * sc, 0.45 * sc, flatInk, x, y, village);
  const roof = shapeMesh([[-0.52 * sc, 0], [0, 0.34 * sc], [0.52 * sc, 0]], flatInk, 0.01);
  roof.position.set(x, y + 0.22 * sc, 0.01); village.add(roof);
}
{
  const tower = shapeMesh([[-0.28, 0], [-0.2, 1.35], [0.2, 1.35], [0.28, 0]], pigment.paper, 0);
  tower.position.set(-48.6, 6.72, 0.02); village.add(tower);
  addShapeInkOutline(tower, [[-0.28, 0], [-0.2, 1.35], [0.2, 1.35], [0.28, 0]], 0.045);
  flatRect(0.62, 0.12, flatInk, -48.6, 8.12, village);
  flatRect(0.34, 0.28, flatInk, -48.6, 8.32, village);
}

function ridgeYAt(pts, x) {
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    if (x >= a[0] && x <= b[0]) {
      const t = (x - a[0]) / Math.max(0.001, b[0] - a[0]);
      return a[1] + (b[1] - a[1]) * t;
    }
  }
  return pts[0][1];
}

// Hiroshige pines: crooked ink trunks and separate flat cloud-like needle pads.
// Pads are instanced; the slightly larger sumi instance behind them is their printed contour.
const pineCount = quality === 'high' ? 118 : 46;
const dummy = new THREE.Object3D();
const trunks = new THREE.InstancedMesh(pineTrunkGeometry(), flatInk, pineCount);
const padGeo = pinePadGeometry();
const needleGeo = pineNeedleGeometry();
const padRecords = [];
function rotatedLocal(x0, y0, lx, ly, sc, rot) {
  const c = Math.cos(rot), sn = Math.sin(rot);
  return [x0 + (lx * c - ly * sn) * sc, y0 + (lx * sn + ly * c) * sc];
}
for (let i = 0; i < pineCount; i++) {
  const left = i % 2 === 0;
  const r = (i * 0.61803398875) % 1;
  const jitter = (((i * 29) % 17) - 8) * 0.19;
  const x = left ? -84 + r * 72 + jitter : 13 + r * 72 - jitter * 0.6;
  const ridge = ridgeYAt(left ? leftHeadPts : rightHeadPts.slice(0, 5), x);
  const z = left ? -54.18 - (i % 5) * 0.055 : -56.08 - (i % 5) * 0.055;
  const sc = 1.05 + ((i * 37) % 23) / 23 * 0.92;
  const lean = (((i * 11) % 13) - 6) * 0.018;
  const baseY = ridge - 0.22;
  dummy.position.set(x, baseY, z);
  dummy.rotation.set(0, 0, lean);
  dummy.scale.set(sc, sc, 1);
  dummy.updateMatrix();
  trunks.setMatrixAt(i, dummy.matrix);
  const levels = quality === 'high' ? 3 + (i % 3 === 0 ? 1 : 0) : 2 + (i % 4 === 0 ? 1 : 0);
  for (let k = 0; k < levels; k++) {
    const t = (k + 1) / (levels + 0.35);
    const side = k % 2 ? 1 : -1;
    const lx = side * (0.23 + 0.11 * k) + Math.sin(i * 1.7 + k) * 0.055;
    const ly = 0.47 + 0.98 * t;
    const [px, py] = rotatedLocal(x, baseY, lx, ly, sc, lean);
    const wide = sc * (0.60 - k * 0.045 + ((i + k * 7) % 5) * 0.018);
    padRecords.push({
      x: px, y: py, z: z + 0.018 + k * 0.004,
      w: wide, h: wide * 0.62,
      rot: lean * 0.8 + side * 0.025,
      ai: k === levels - 1 && i % 3 !== 0,
    });
  }
}
scene.add(trunks);
const inkPads = new THREE.InstancedMesh(padGeo, flatInk, padRecords.length);
const deepPads = new THREE.InstancedMesh(padGeo, pigment.deep, padRecords.filter(r => !r.ai).length);
const aiPads = new THREE.InstancedMesh(padGeo, pigment.ai, padRecords.filter(r => r.ai).length);
const pineNeedles = new THREE.InstancedMesh(needleGeo, flatInk, quality === 'high' ? padRecords.length : 0);
function padMatrix(rec, grow = 1, zBack = 0) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rec.rot));
  m.compose(new THREE.Vector3(rec.x, rec.y, rec.z + zBack), q, new THREE.Vector3(rec.w * grow, rec.h * grow, 1));
  return m;
}
let di = 0, ai = 0;
for (let i = 0; i < padRecords.length; i++) {
  const rec = padRecords[i];
  inkPads.setMatrixAt(i, padMatrix(rec, 1.13, -0.04));
  if (rec.ai) aiPads.setMatrixAt(ai++, padMatrix(rec));
  else deepPads.setMatrixAt(di++, padMatrix(rec));
  if (quality === 'high') pineNeedles.setMatrixAt(i, padMatrix(rec, 0.82, 0.028));
}
scene.add(inkPads, deepPads, aiPads);
if (quality === 'high') scene.add(pineNeedles);

// Foreground repoussoir: a crooked pine limb enters only from the upper-left
// corner and frames the sky. Fuji, the water horizon, and the torii stay clear.
const fgScale = isCoarse ? 0.22 : 1;
const fgOy = isCoarse ? 0.35 : 0;
const fgx = x => x * fgScale;
const fgy = y => 8.15 + (y - 8.15) * fgScale + fgOy;
const fgZ = 4.8;
const fgBranchItems = [
  { points: [[-7.3, 10.05], [-5.65, 9.15], [-4.78, 8.58], [-3.86, 8.36], [-2.96, 8.22], [-2.36, 8.01]].map(p => [fgx(p[0]), fgy(p[1])]), width: 0.19 * fgScale },
  { points: [[-4.72, 8.56], [-4.08, 8.19], [-3.47, 7.97]].map(p => [fgx(p[0]), fgy(p[1])]), width: 0.095 * fgScale },
  { points: [[-3.02, 8.20], [-2.52, 7.91], [-2.10, 7.77]].map(p => [fgx(p[0]), fgy(p[1])]), width: 0.082 * fgScale },
  { points: [[-5.52, 9.02], [-4.93, 8.82], [-4.28, 8.78]].map(p => [fgx(p[0]), fgy(p[1])]), width: 0.072 * fgScale },
];
const fgBranch = new THREE.Mesh(multiRibbonGeometry(fgBranchItems), flatInk);
fgBranch.position.z = fgZ;
scene.add(fgBranch);
const fgBarkItems = [
  { points: [[-5.36, 9.03], [-4.92, 8.72]].map(p => [fgx(p[0]), fgy(p[1])]), width: 0.024 * fgScale },
  { points: [[-4.66, 8.53], [-4.08, 8.40]].map(p => [fgx(p[0]), fgy(p[1])]), width: 0.021 * fgScale },
  { points: [[-3.73, 8.32], [-3.17, 8.24]].map(p => [fgx(p[0]), fgy(p[1])]), width: 0.018 * fgScale },
  { points: [[-4.15, 8.12], [-3.68, 7.99]].map(p => [fgx(p[0]), fgy(p[1])]), width: 0.015 * fgScale },
  { points: [[-2.72, 8.12], [-2.28, 7.94]].map(p => [fgx(p[0]), fgy(p[1])]), width: 0.014 * fgScale },
];
const fgBark = new THREE.Mesh(multiRibbonGeometry(fgBarkItems), flatPaper);
fgBark.position.z = fgZ + 0.014;
scene.add(fgBark);
const fgPadData = [
  [-5.72, 9.34, 0.66, -0.10], [-4.88, 8.94, 0.76, 0.03], [-4.08, 8.62, 0.78, -0.02],
  [-3.28, 8.34, 0.70, 0.04], [-2.48, 8.08, 0.62, -0.02], [-2.34, 7.96, 0.44, 0.07],
  [-4.18, 8.04, 0.58, -0.07], [-3.30, 7.88, 0.54, 0.05],
].map(([x, y, w, r], idx) => ({ x: fgx(x), y: fgy(y), z: fgZ + 0.026 + idx * 0.003, w: w * fgScale, h: w * 0.68 * fgScale, rot: r }));
const fgPadInk = new THREE.InstancedMesh(padGeo, flatInk, fgPadData.length);
const fgPadDeep = new THREE.InstancedMesh(padGeo, pigment.deep, fgPadData.length);
const fgPadNeedles = new THREE.InstancedMesh(needleGeo, flatInk, fgPadData.length);
for (let i = 0; i < fgPadData.length; i++) {
  fgPadInk.setMatrixAt(i, padMatrix(fgPadData[i], 1.14, -0.045));
  fgPadDeep.setMatrixAt(i, padMatrix(fgPadData[i]));
  fgPadNeedles.setMatrixAt(i, padMatrix(fgPadData[i], 0.84, 0.026));
}
scene.add(fgPadInk, fgPadDeep, fgPadNeedles);

const torii = new THREE.Group();
box(0.35, 4.4, 0.35, pigment.beni, -1.2, 2.2, 0, torii, 2.1);
box(0.35, 4.4, 0.35, pigment.beni, 1.2, 2.2, 0, torii, 2.1);
box(3.7, 0.42, 0.5, pigment.beni, 0, 4.55, 0, torii, 2.0);
box(3.0, 0.3, 0.42, pigment.beni, 0, 3.55, 0, torii, 1.8);
torii.position.set(23, 3.8, -48); torii.scale.setScalar(0.62); scene.add(torii);

const sailboats = [];
function makeSailboat(x, z, scale, speed) {
  const g = new THREE.Group();
  box(2.5, 0.32, 0.55, pigment.sumi, 0, 0.2, 0, g, 1.6);
  const sailPts = [[0, 0], [0, 2.8], [1.55, 0.25]];
  const sail = shapeMesh(sailPts, pigment.paper, 0);
  sail.position.set(-0.25, 0.35, 0); g.add(sail);
  addShapeInkOutline(sail, sailPts, 0.095);
  const sail2Pts = [[0, 0], [0, 2.0], [-0.9, 0.18]];
  const sail2 = shapeMesh(sail2Pts, pigment.asagi, 0.02);
  sail2.position.set(-0.38, 0.35, 0); g.add(sail2);
  addShapeInkOutline(sail2, sail2Pts, 0.085);
  const mast = ribbonMesh([[0, 0], [0, 2.9]], 0.055, flatInk, false);
  mast.position.set(-0.25, 0.34, 0.035); g.add(mast);
  g.position.set(x, 0.15, z); g.scale.setScalar(scale);
  scene.add(g); sailboats.push({ g, speed, x0: x });
}
makeSailboat(-25, -45, 0.85, 0.45); makeSailboat(13, -39, 0.7, -0.35); makeSailboat(43, -52, 0.95, 0.28);

const geese = new THREE.Group();
{
  const pts = [];
  for (let i = 0; i < 9; i++) {
    const side = i % 2 ? 1 : -1, k = Math.ceil(i / 2);
    const x = side * k * 0.85, y = -k * 0.28;
    pts.push(x - 0.28, y, 0, x, y + 0.13, 0, x, y + 0.13, 0, x + 0.28, y, 0);
  }
  const items = [];
  for (let i = 0; i < pts.length; i += 6) {
    items.push({ points: [[pts[i], pts[i + 1]], [pts[i + 3], pts[i + 4]]], width: 0.085 });
    items.push({ points: [[pts[i + 3], pts[i + 4]], [pts[i + 6] || pts[i + 3], pts[i + 7] || pts[i + 4]]], width: 0.085 });
  }
  // Rebuild directly from the V coordinates: two thick printed strokes per goose.
  items.length = 0;
  for (let i = 0; i < 9; i++) {
    const side = i % 2 ? 1 : -1, k = Math.ceil(i / 2);
    const x = side * k * 0.85, y = -k * 0.28;
    items.push({ points: [[x - 0.28, y], [x, y + 0.13]], width: 0.09 });
    items.push({ points: [[x, y + 0.13], [x + 0.28, y]], width: 0.09 });
  }
  const gooseMat = new THREE.MeshBasicMaterial({ color: hex('sumi'), transparent: true, opacity: 0.86, side: THREE.DoubleSide });
  geese.add(new THREE.Mesh(multiRibbonGeometry(items), gooseMat));
  geese.position.set(4, 8.9, -60); geese.scale.setScalar(2.35); scene.add(geese);
}

const nightMarks = new THREE.Group();
{
  const starIs = [0, 1, 2, 3, 5, 6];
  const stars = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 8), flatPaper, starIs.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  for (let k = 0; k < starIs.length; k++) {
    const i = starIs[k];
    const r = 0.07 + (i % 3) * 0.025;
    m.compose(
      new THREE.Vector3(-48 + i * 14 + (i % 2) * 3, 7.6 + ((i * 9) % 15) * 0.26, -79),
      q,
      new THREE.Vector3(r, r, 1),
    );
    stars.setMatrixAt(k, m);
  }
  nightMarks.add(stars);
}
{
  const sh = new THREE.Shape();
  sh.absarc(0, 0, 1.0, -Math.PI * 0.42, Math.PI * 0.42, false);
  sh.absarc(0.34, 0, 0.82, Math.PI * 0.42, -Math.PI * 0.42, true);
  const moon = new THREE.Mesh(new THREE.ShapeGeometry(sh), flatPaper);
  moon.position.set(5, 9.4, -78.8); moon.scale.setScalar(1.5); nightMarks.add(moon);
}
nightMarks.visible = false; scene.add(nightMarks);

// --- player's boat bow, bamboo rod, line, float ---
const boat = new THREE.Group();
const boatWood = createBokashiMaterial({ low: quality === 'low',
  pigment: 'asagi',
  dark: 'ai',
  center: [0, 0, 1.0], lightScreen: [0.05, 0.9], strength: 0.82, noiseAmp: 0.10, nightAmt: 0.5,
});
const rimMat = new THREE.MeshBasicMaterial({ color: hex('paper'), side: THREE.DoubleSide });
const lanternMat = createBokashiMaterial({ low: quality === 'low', pigment: 'paper', dark: 'asagi', center: [-1, 0, 0], strength: 0.42, noiseAmp: 0.055, nightAmt: 0.0 });
const lanternDayColor = hex('paper');
const lanternDuskColor = mixPalette('paper', 'asagi', 0.34);
{
  // A small wasen bow: broad at the cropped near edge, narrowing to a blunt bow.
  // The flatter end and heavy gunwale keep it from reading as a triangular sail or tent.
  const hullPts = [
    [-2.24, -2.05], [-1.98, 1.10], [-1.45, 3.35], [-0.88, 4.15],
    [0.88, 4.15], [1.45, 3.35], [1.98, 1.10], [2.24, -2.05],
  ];
  const hull = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(hullPts.map(p => new THREE.Vector2(p[0], p[1]))), 2), boatWood);
  hull.rotation.x = -Math.PI / 2; hull.position.y = 0.22; boat.add(hull);
  addShapeInkOutline(hull, hullPts, 0.060);

  const rimItems = [
    { points: [[-2.08, -1.90], [-1.84, 1.10], [-1.32, 3.28], [-0.82, 4.02]], width: 0.145 },
    { points: [[2.08, -1.90], [1.84, 1.10], [1.32, 3.28], [0.82, 4.02]], width: 0.145 },
    { points: [[-0.82, 4.02], [0, 4.10], [0.82, 4.02]], width: 0.13 },
  ];
  const rim = new THREE.Mesh(multiRibbonGeometry(rimItems), rimMat);
  rim.position.z = 0.032; hull.add(rim);
  const rimInkItems = [
    { points: [[-1.91, -1.88], [-1.68, 1.08], [-1.18, 3.20], [-0.70, 3.91]], width: 0.034 },
    { points: [[1.91, -1.88], [1.68, 1.08], [1.18, 3.20], [0.70, 3.91]], width: 0.034 },
    { points: [[-0.70, 3.91], [0, 3.99], [0.70, 3.91]], width: 0.032 },
  ];
  const rimInk = new THREE.Mesh(multiRibbonGeometry(rimInkItems), flatInk);
  rimInk.position.z = 0.046; hull.add(rimInk);

  // Four crosswise plank seams interrupt the bow's taper, reading as wood construction
  // rather than a monochrome folded cone.
  const strakeItems = [
    { points: [[-1.82, -0.82], [-0.55, -0.74], [0.55, -0.74], [1.82, -0.82]], width: 0.047 },
    { points: [[-1.72, 0.36], [-0.52, 0.43], [0.52, 0.43], [1.72, 0.36]], width: 0.045 },
    { points: [[-1.55, 1.52], [-0.46, 1.59], [0.46, 1.59], [1.55, 1.52]], width: 0.043 },
    { points: [[-1.28, 2.62], [-0.38, 2.68], [0.38, 2.68], [1.28, 2.62]], width: 0.041 },
  ];
  const strakes = new THREE.Mesh(multiRibbonGeometry(strakeItems), flatInk);
  strakes.position.z = 0.052;
  hull.add(strakes);

  // Fish basket with ink hoops, placed far enough toward the bow to read inside the frame.
  const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.45, 0.48, 8), boatWood);
  basket.position.set(0.98, 0.58, -0.86); add(basket, boat, 1.85);
  for (const yy of [-0.14, 0.11]) {
    const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.022, 5, 20), flatInk);
    hoop.rotation.x = Math.PI / 2; hoop.position.set(0.98, 0.58 + yy, -0.86); boat.add(hoop);
  }

  // Paper lantern: a flat pigment shape with ink ribs and a sumi cap, never a glowing light source.
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8), lanternMat);
  lamp.scale.y = 1.24; lamp.position.set(-1.10, 0.82, -0.68); add(lamp, boat, 1.9);
  for (const yy of [-0.20, 0.0, 0.20]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.31 * Math.cos(Math.abs(yy) * 0.9), 0.014, 5, 22), flatInk);
    rib.rotation.x = Math.PI / 2; rib.position.set(-1.10, 0.82 + yy, -0.68); boat.add(rib);
  }
  box(0.23, 0.08, 0.23, pigment.sumi, -1.10, 1.26, -0.68, boat, 1.1);
  box(0.21, 0.07, 0.21, pigment.sumi, -1.10, 0.38, -0.68, boat, 1.1);
}
boat.scale.setScalar(0.86); boat.position.set(0, 0.02, 0.65); scene.add(boat);

const rodPivot = new THREE.Group();
rodPivot.position.set(2.05, 0.62, 3.55);
rodPivot.rotation.set(-0.78, 0, -0.34);
scene.add(rodPivot);
{
  // One flat ink stroke, tapering from a 4 px-looking butt to a 1.5 px-looking tip.
  const rodLen = 6.35;
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.010, 0.020, rodLen, 8), flatInk);
  rod.position.y = rodLen / 2;
  rodPivot.add(rod);
}
const rodTip = new THREE.Object3D(); rodTip.position.y = 6.55; rodPivot.add(rodTip);

const lineSegments = 34;
const lineGeo = new THREE.BufferGeometry();
const linePos = new Float32Array(lineSegments * 2 * 3);
{
  const idx = [];
  for (let i = 0; i < lineSegments - 1; i++) {
    const a = i * 2, b = (i + 1) * 2;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  lineGeo.setIndex(idx);
}
lineGeo.setAttribute('position', new THREE.BufferAttribute(linePos, 3));
const fishLine = new THREE.Mesh(lineGeo, new THREE.MeshBasicMaterial({ color: hex('sumi'), side: THREE.DoubleSide, depthTest: false, depthWrite: false }));
fishLine.frustumCulled = false;
fishLine.renderOrder = 6;
scene.add(fishLine);
const lineWorld = Array.from({ length: lineSegments }, () => new THREE.Vector3());
const lineNdc = Array.from({ length: lineSegments }, () => new THREE.Vector3());
const unprojectTmp = new THREE.Vector3();
function writeLineRibbon(widthPx = 1.7) {
  camera.updateMatrixWorld();
  const w = Math.max(1, innerWidth), h = Math.max(1, innerHeight);
  for (let i = 0; i < lineSegments; i++) lineNdc[i].copy(lineWorld[i]).project(camera);
  for (let i = 0; i < lineSegments; i++) {
    const p0 = lineNdc[Math.max(0, i - 1)], p1 = lineNdc[i], p2 = lineNdc[Math.min(lineSegments - 1, i + 1)];
    let dx = (p2.x - p0.x) * w * 0.5, dy = (p2.y - p0.y) * h * 0.5;
    const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
    const varied = widthPx * (0.9 + 0.16 * Math.sin(i * 1.73));
    const ox = -dy * varied * 0.5 * 2 / w;
    const oy = dx * varied * 0.5 * 2 / h;
    for (let side = 0; side < 2; side++) {
      const sign = side ? -1 : 1;
      unprojectTmp.set(p1.x + ox * sign, p1.y + oy * sign, p1.z).unproject(camera);
      const o = (i * 2 + side) * 3;
      linePos[o] = unprojectTmp.x; linePos[o + 1] = unprojectTmp.y; linePos[o + 2] = unprojectTmp.z;
    }
  }
  lineGeo.attributes.position.needsUpdate = true;
}

const floatGroup = new THREE.Group();
{
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.58, 10), pigment.paper);
  add(body, floatGroup, 1.7);
  const tip = new THREE.Mesh(new THREE.CylinderGeometry(0.125, 0.125, 0.22, 10), pigment.beni);
  tip.position.y = 0.32; add(tip, floatGroup, 1.55);
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.28, 6), flatInk);
  stem.position.y = 0.55; floatGroup.add(stem);
}
floatGroup.scale.setScalar(1.8); floatGroup.visible = false; scene.add(floatGroup);

const aimGeo = new THREE.BufferGeometry();
const aimPos = new Float32Array(20 * 3);
aimGeo.setAttribute('position', new THREE.BufferAttribute(aimPos, 3));
const aimLine = new THREE.Line(aimGeo, new THREE.LineBasicMaterial({ color: hex('sumi'), transparent: true, opacity: 0.42 }));
aimLine.visible = false; scene.add(aimLine);
const aimMark = new THREE.Mesh(new THREE.RingGeometry(0.28, 0.36, 32), new THREE.MeshBasicMaterial({ color: hex('paper'), transparent: true, opacity: 0.75, side: THREE.DoubleSide }));
aimMark.rotation.x = -Math.PI / 2; aimMark.visible = false; scene.add(aimMark);

// flat fish shadows, drawn as indigo ellipses with small tail-wiggle silhouettes
const shadowBodyGeo = new THREE.CircleGeometry(1, 32);
shadowBodyGeo.rotateX(-Math.PI / 2);
const shadowTailGeo = new THREE.BufferGeometry();
shadowTailGeo.setAttribute('position', new THREE.Float32BufferAttribute([
  -0.72, 0, 0, -1.48, 0, 0.38, -1.38, 0, -0.34,
], 3));
shadowTailGeo.setIndex([0, 1, 2]);
shadowTailGeo.computeVertexNormals();
const fishShadowMat = new THREE.MeshBasicMaterial({ color: hex('deep'), depthWrite: false, depthTest: false, side: THREE.DoubleSide });
function addFlatMeshOutline(mesh, center) {
  const hull = addOutline(mesh, 1.0);
  hull.material.side = THREE.DoubleSide;
  hull.material.depthTest = false;
  hull.material.depthWrite = false;
  hull.material.uniforms.uFlat.value = 1;
  hull.material.uniforms.uFlatCenter.value.copy(center);
  return hull;
}
function makeFishShadow(scale0 = 1) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(shadowBodyGeo, fishShadowMat);
  body.name = 'fish-shadow-body';
  body.scale.set(1.25 * scale0, 1, 0.48 * scale0);
  body.renderOrder = 2;
  const tail = new THREE.Mesh(shadowTailGeo, fishShadowMat);
  tail.name = 'fish-shadow-tail';
  tail.scale.setScalar(scale0);
  tail.renderOrder = 2;
  addFlatMeshOutline(body, new THREE.Vector3(0, 0, 0));
  addFlatMeshOutline(tail, new THREE.Vector3(-1.19, 0, 0));
  g.add(body, tail);
  g.position.y = 0.045;
  g.renderOrder = 2;
  g.visible = false;
  scene.add(g);
  return { g, body, tail };
}
const shadowSlots = [0, 3, 6, 8, 10].map(() => makeFishShadow());
const hookedShadow = makeFishShadow(1.55);

// ripple rings and splash flecks: thin paper marks, never sparkle particles
// Core distance z+ means "out into the bay"; the print camera looks toward world -z.
const seaZ = z => 1.2 - z;
function brokenRippleGeometry() {
  // Two printed hairlines: an outer 1.2 px-looking ring and an inner 0.8 px-looking one.
  // Three equal arcs cover 75% of each circle; the remaining 25% is open paper.
  const rings = [{ radius: 1.0, width: 0.034, seg: 22 }, { radius: 0.68, width: 0.022, seg: 18 }];
  const pos = [], idx = [];
  const arcs = 3, gapRatio = 0.25;
  const gapTotal = Math.PI * 2 * gapRatio;
  const arcSpan = (Math.PI * 2 - gapTotal) / arcs;
  const gapSpan = gapTotal / arcs;
  let base = 0;
  for (const ring of rings) {
    for (let a = 0; a < arcs; a++) {
      const start = -Math.PI / 2 + a * (arcSpan + gapSpan);
      for (let j = 0; j <= ring.seg; j++) {
        const ang = start + arcSpan * (j / ring.seg);
        const co = Math.cos(ang), si = Math.sin(ang);
        const ro = ring.radius + ring.width * 0.5, ri = ring.radius - ring.width * 0.5;
        pos.push(co * ro, si * ro, 0, co * ri, si * ri, 0);
      }
      for (let j = 0; j < ring.seg; j++) {
        const q = base + j * 2;
        idx.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
      }
      base += (ring.seg + 1) * 2;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}
const rippleGeometry = brokenRippleGeometry();
const ripples = [];
for (let i = 0; i < 14; i++) {
  const mat = new THREE.MeshBasicMaterial({ color: hex('paper'), transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false });
  const r = new THREE.Mesh(rippleGeometry, mat);
  r.rotation.x = -Math.PI / 2; r.visible = false; r.renderOrder = 3; scene.add(r);
  ripples.push({ mesh: r, age: 0, dur: 1.2, size: 1 });
}
let rippleCursor = 0;
function spawnRipple(x, z, strong = 1) {
  const r = ripples[rippleCursor++ % ripples.length];
  r.age = 0; r.dur = 1.2; r.size = 1;
  r.mesh.position.set(x, 0.24, seaZ(z));
  r.mesh.scale.setScalar(1);
  r.mesh.material.opacity = 0.7;
  r.mesh.visible = true;
}
const flecks = [];
for (let i = 0; i < 22; i++) {
  const m = new THREE.Mesh(new THREE.TetrahedronGeometry(0.07), flatPaper);
  m.visible = false; scene.add(m); flecks.push({ m, age: 0, vx: 0, vy: 0, vz: 0 });
}
let fleckCursor = 0;
function spawnSplashFlecks(x, z, strong = 1) {
  const n = Math.min(10, Math.ceil(4 + strong * 5));
  for (let i = 0; i < n; i++) {
    const f = flecks[fleckCursor++ % flecks.length];
    const a = (i / n) * Math.PI * 2 + strong;
    f.age = 0.001; f.m.visible = true; f.m.position.set(x, 0.24, seaZ(z));
    f.vx = Math.cos(a) * (0.5 + strong * 0.35); f.vz = Math.sin(a) * (0.5 + strong * 0.28); f.vy = 1.5 + strong * 0.9 + (i % 3) * 0.2;
  }
}

// --- post pass ---
let post = createPaperPost(renderer, 1280, 720, quality);
function resize() {
  const dprCap = quality === 'high' ? 1.5 : 1;
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, dprCap));
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  const sz = renderer.getDrawingBufferSize(new THREE.Vector2());
  post.setSize(sz.x, sz.y);
  setOutlineResolution(scene, sz.x, sz.y);
}
addEventListener('resize', resize); resize();

// --- audio ---
const audio = new FishingAudio();
function updateMuteUi() { dom.muteBtn.classList.toggle('off', audio.muted); }
function toggleMute() { audio.unlock(); audio.setMuted(!audio.muted); updateMuteUi(); }

// --- game state ---
let game = createGame(seed);
let pausedForShot = false;
let hitstop = 0;
let cueUntil = 0, cueMode = '';
let cameraNudge = 0;
let sceneTime = 0;
let lastFrame = performance.now();
let frameMsAvg = 16.7;
let msaaLevel = quality === 'high' ? 4 : 0;
let perfTuneFrames = 0;
let lastPerfTuneFrame = 0;
const keys = new Set();
const touch = { left: false, right: false, action: false };
let resultRendered = false;
let catchingCardTimer = 0; // sceneTime at which the catch card hides

function resetGame(nextSeed = seed) {
  seed = nextSeed; game = createGame(seed);
  resultRendered = false; hitstop = 0; cueUntil = 0; cameraNudge = 0;
  dom.cue.classList.add('hidden');
  for (const r of ripples) { r.mesh.visible = false; r.mesh.material.opacity = 0; }
  for (const f of flecks) f.m.visible = false;
  dom.catchCard.classList.add('hidden'); dom.result.classList.add('hidden'); dom.title.classList.remove('hidden'); dom.hud.classList.add('hidden');
}
function startFromTitle() {
  audio.unlock(); audio.playUi();
  if (game.phase !== 'title') return;
  step(game, { action: true }, 1 / 60);
  handleEvents(drainEvents(game));
  updateScreens();
}
dom.startBtn.addEventListener('click', startFromTitle);
dom.howBtn.addEventListener('click', () => { audio.unlock(); audio.playUi(); dom.title.classList.add('hidden'); dom.how.classList.remove('hidden'); });
dom.closeHow.addEventListener('click', () => { audio.playUi(); dom.how.classList.add('hidden'); dom.title.classList.remove('hidden'); });
dom.againBtn.addEventListener('click', () => { audio.playUi(); resetGame(seed + 1); });
dom.muteBtn.addEventListener('click', toggleMute);

addEventListener('keydown', e => {
  if (['Space', 'ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'KeyM', 'Enter'].includes(e.code)) e.preventDefault();
  if (!e.repeat) audio.unlock();
  if (e.code === 'KeyM' && !e.repeat) { toggleMute(); return; }
  if ((e.code === 'Enter' || e.code === 'Space') && game.phase === 'title' && !e.repeat) startFromTitle();
  keys.add(e.code);
});
addEventListener('keyup', e => keys.delete(e.code));
function bindTouchButton(el, prop) {
  el.addEventListener('pointerdown', e => { e.preventDefault(); audio.unlock(); touch[prop] = true; el.setPointerCapture?.(e.pointerId); });
  const off = e => { e.preventDefault(); touch[prop] = false; };
  el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off); el.addEventListener('lostpointercapture', () => { touch[prop] = false; });
}
bindTouchButton(dom.touchLeft, 'left'); bindTouchButton(dom.touchRight, 'right'); bindTouchButton(dom.touchAction, 'action');
function currentInput() {
  const left = keys.has('ArrowLeft') || keys.has('KeyA') || touch.left;
  const right = keys.has('ArrowRight') || keys.has('KeyD') || touch.right;
  return { action: keys.has('Space') || touch.action, steer: (right ? 1 : 0) - (left ? 1 : 0) };
}

function showCue(text, dur = 0.75, small = false) {
  dom.cue.textContent = text; dom.cue.classList.remove('hidden');
  dom.cue.style.fontSize = small ? 'clamp(34px, 6vw, 72px)' : '';
  cueUntil = sceneTime + dur;
}
function showCatchCard(rec) {
  dom.catchName.textContent = rec.name;
  dom.catchSize.textContent = rec.size.toFixed(1) + 'cm';
  dom.catchFlavor.textContent = rec.flavor;
  dom.catchCall.textContent = rec.rare ? '大物、釣りあげた！' : '釣りあげた！';
  dom.catchCard.classList.remove('hidden');
  catchingCardTimer = sceneTime + 2.05;
}
function gyotakuSvg(rec) {
  const rare = rec?.rare;
  const len = rare ? 230 : 205;
  const h = rare ? 72 : 58;
  return `<svg viewBox="0 0 300 130" role="img" aria-label="${rec.name}の魚拓">
<defs><pattern id="scales" width="12" height="10" patternUnits="userSpaceOnUse"><path d="M0 9 Q6 0 12 9" fill="none" stroke="#efe6d2" stroke-width="1.1" opacity=".48"/></pattern></defs>
<g transform="translate(${150 - len / 2},${65 - h / 2})">
<path fill="#1e1f26" d="M8 ${h * .52} C25 ${h * .08} 70 0 ${len * .58} ${h * .08} C${len * .78} ${h * .14} ${len * .94} ${h * .34} ${len - 4} ${h * .5} C${len * .94} ${h * .66} ${len * .78} ${h * .86} ${len * .58} ${h * .92} C70 ${h} 25 ${h * .92} 8 ${h * .52} Z"/>
<path fill="#1e1f26" d="M${len - 10} ${h * .5} L${len + 34} ${h * .1} L${len + 25} ${h * .5} L${len + 34} ${h * .9} Z"/>
<path fill="url(#scales)" d="M38 ${h * .2} C82 2 ${len * .75} ${h * .1} ${len - 15} ${h * .5} C${len * .75} ${h * .9} 82 ${h - 2} 38 ${h * .8} Z"/>
<path fill="#1e1f26" d="M72 ${h * .18} L98 -10 L104 ${h * .22} Z M88 ${h * .82} L112 ${h + 12} L116 ${h * .78} Z"/>
<circle cx="24" cy="${h * .42}" r="5.5" fill="#efe6d2"/>
<path d="M10 ${h * .52} C22 ${h * .1} 56 2 ${len * .48} ${h * .08}" fill="none" stroke="#efe6d2" stroke-width="1.4" opacity=".55"/>
</g></svg><div class="hanko gseal">藍<br>摺</div>`;
}
function renderResult() {
  if (!game.result) return;
  const r = game.result;
  dom.rankLine.textContent = r.rank;
  dom.points.textContent = r.points + '点'; dom.fishTotal.textContent = r.count + '尾';
  dom.biggest.textContent = r.count ? r.maxSize.toFixed(1) + 'cm' : '−';
  dom.catchList.innerHTML = '';
  for (const c of r.catches) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="${c.rare ? 'rare' : ''}">${c.name}</span><span class="cm">${c.size.toFixed(1)}cm</span><span class="pt">${c.points}点</span>`;
    dom.catchList.appendChild(li);
  }
  dom.noFish.classList.toggle('hidden', r.count !== 0);
  dom.catchList.classList.toggle('hidden', r.count === 0);
  const big = r.catches.reduce((a, c) => !a || c.size > a.size ? c : a, null);
  dom.gyotaku.innerHTML = big ? gyotakuSvg(big) : '';
  dom.tsunuke.classList.toggle('hidden', !r.tsuNuke);
  let best = 0;
  try {
    best = Number(localStorage.getItem('aizuri-best') || 0);
    if (r.points > best) { best = r.points; localStorage.setItem('aizuri-best', String(best)); }
  } catch {}
  dom.bestScore.textContent = best + '点';
  dom.result.classList.remove('hidden');
  resultRendered = true;
}
function handleEvents(events) {
  for (const e of events) {
    switch (e.type) {
      case 'start': dom.title.classList.add('hidden'); dom.hud.classList.remove('hidden'); break;
      case 'cast': audio.awase(); break;
      case 'splash': spawnRipple(e.x, e.z, 1.1); spawnSplashFlecks(e.x, e.z, 1); audio.splash(1); break;
      case 'nibble': spawnRipple(game.float.x, game.float.z, 0.45); audio.nibble(); break;
      case 'bite':
        showCue('アタリ！', 0.82); spawnRipple(game.float.x, game.float.z, 1.55); spawnSplashFlecks(game.float.x, game.float.z, 1.4);
        cameraNudge = 1; audio.atari(); break;
      case 'hook': showCue('掛かった！', 0.48, true); audio.awase(); break;
      case 'emptyStrike': audio.awase(); cameraNudge = 0.45; break;
      case 'baitLost': break;
      case 'lineBreak': audio.snap(); cameraNudge = 0.8; break;
      case 'barashi': audio.nibble(); break;
      case 'caught':
        hitstop = 0.12; showCatchCard(e); spawnSplashFlecks(game.float.x, Math.max(5, game.float.z - 3), 1.8);
        audio.splash(1.5); audio.koto(!!e.rare); break;
      case 'result': renderResult(); break;
    }
  }
}
function updateScreens() {
  const inTitle = game.phase === 'title' && dom.how.classList.contains('hidden');
  dom.title.classList.toggle('hidden', !inTitle);
  dom.hud.classList.toggle('hidden', inTitle || game.phase === 'result');
  dom.touch.classList.toggle('hidden', inTitle || game.phase === 'result' || !dom.how.classList.contains('hidden'));
  if (game.phase !== 'result') dom.result.classList.add('hidden');
  else if (!resultRendered) renderResult();
}

// --- visual animation helpers ---
const tmpV = new THREE.Vector3(), tipV = new THREE.Vector3();
function waterY(x, z, t) { return Math.sin(x * 0.16 + t * 0.7) * 0.08 + Math.sin(z * 0.31 - t * 0.42) * 0.05; }
function floatVisiblePhase() { return ['cast', 'waiting', 'bite', 'fight', 'notice', 'caught'].includes(game.phase); }
function updateFloat(dt) {
  const vis = floatVisiblePhase();
  floatGroup.visible = vis;
  if (!vis) return;
  let x = game.float.x, z = seaZ(game.float.z), y = 0.16;
  if (game.phase === 'cast') {
    const t = Math.min(1, game.castT / Math.max(0.001, game.castDur));
    x = game.castFrom.x + (game.castTo.x - game.castFrom.x) * t;
    z = seaZ(game.castFrom.z + (game.castTo.z - game.castFrom.z) * t);
    y = 0.18 + Math.sin(t * Math.PI) * 4.2;
  } else if (game.phase === 'fight' && game.fight) {
    const f = game.fight;
    z = seaZ(2.5 + f.line);
    x = game.float.x * 0.32 + f.runDir * (1.4 + Math.sin(f.t * 1.8) * 0.7);
    y = -0.02 + waterY(x, z, sceneTime) * 0.6;
  } else {
    y = 0.13 + waterY(x, z, sceneTime) + Math.sin(sceneTime * 2.1) * 0.035;
    if (game.phase === 'waiting' && game.wait && game.wait.t <= game.wait.nibbleUntil) y -= 0.12;
    if (game.phase === 'bite') y -= 0.25;
  }
  floatGroup.position.set(x, y, z);
  floatGroup.rotation.z = Math.sin(sceneTime * 1.7) * 0.08 + (game.phase === 'bite' ? 0.18 : 0);
}
function updateLine() {
  rodTip.getWorldPosition(tipV);
  let endX = 0.3, endY = 0.2, endZ = seaZ(2.6);
  if (floatGroup.visible) {
    endX = floatGroup.position.x; endY = Math.max(-0.05, floatGroup.position.y); endZ = floatGroup.position.z;
  }
  const slack = game.phase === 'fight' && game.fight ? Math.max(0.04, 1.05 * (1 - game.fight.tension)) : game.phase === 'aim' ? 1.28 : 0.5;
  for (let i = 0; i < lineSegments; i++) {
    const t = i / (lineSegments - 1);
    const x = tipV.x + (endX - tipV.x) * t;
    const z = tipV.z + (endZ - tipV.z) * t;
    const yLinear = tipV.y + (endY - tipV.y) * t;
    const sag = Math.sin(Math.PI * t) * slack;
    lineWorld[i].set(x, yLinear - sag, z);
  }
  writeLineRibbon(1.85);
}
function updateAimGuide() {
  const on = game.phase === 'aim';
  aimLine.visible = on; aimMark.visible = on;
  if (!on) return;
  const power = game.charging ? game.power : 0.55;
  const dist = 8 + power * 29;
  const x = THREE.MathUtils.clamp(game.aim * 15 * (0.55 + power * 0.45), -19, 19);
  for (let i = 0; i < 20; i++) {
    const t = i / 19;
    aimPos[i * 3] = x * t * 0.95;
    aimPos[i * 3 + 1] = 0.09 + Math.sin(t * Math.PI) * 0.25;
    aimPos[i * 3 + 2] = seaZ(2.2 + (dist - 2.2) * t);
  }
  aimGeo.attributes.position.needsUpdate = true;
  aimMark.position.set(x, 0.08, seaZ(dist));
  const pulse = 1 + Math.sin(sceneTime * 4) * 0.06;
  aimMark.scale.setScalar(pulse * (game.charging ? 1.2 : 1));
}
function updateWorld(dt) {
  const minutes = timeMinutes(game);
  const dusk = dusk01(game);
  const night = THREE.MathUtils.clamp((minutes - (18 * 60 + 18)) / 38, 0, 1);
  skyMat.uniforms.uTime.value = sceneTime; skyMat.uniforms.uDusk.value = dusk; skyMat.uniforms.uNight.value = night;
  setPrintLight(dusk, night);
  waterMat.uniforms.uTime.value = sceneTime; waterMat.uniforms.uNight.value = night;
  lanternMat.uniforms.uPigment.value.copy(lanternDayColor).lerp(lanternDuskColor, Math.max(dusk, night * 0.65));
  nightMarks.visible = night > 0.34;
  geese.visible = dusk > 0.16;
  if (geese.visible) {
    const gx = 4 + Math.sin(sceneTime * 0.17) * 7;
    geese.position.set(gx, 8.9 + Math.sin(sceneTime * 0.8) * 0.32, -60);
    geese.children[0].material.opacity = 0.42 + dusk * 0.48;
  }
  for (const s of sailboats) {
    s.g.position.x = s.x0 + Math.sin(sceneTime * 0.045 * s.speed + s.x0) * 9;
    s.g.rotation.z = Math.sin(sceneTime * 0.35 + s.x0) * 0.018;
  }
  const shadowSourceIds = [0, 3, 6, 8, 10];
  for (let i = 0; i < shadowSlots.length; i++) {
    const s = game.shadows[shadowSourceIds[i]], sh = shadowSlots[i];
    const active = game.phase !== 'title' && s.active && (!s.rareShadow || isDusk(game));
    sh.g.visible = active;
    if (!active) continue;
    sh.g.position.x = s.x; sh.g.position.z = seaZ(s.z);
    const sc = s.kind === 'large' ? 1.9 : s.kind === 'medium' ? 1.35 : 0.92;
    sh.g.scale.set(sc * (1.0 + Math.sin(s.phase) * 0.035), 1, sc);
    sh.g.rotation.y = s.vx < 0 ? Math.PI : 0;
    sh.tail.rotation.y = Math.sin(s.phase * 5.2) * 0.34;
  }
  if (game.phase === 'fight' && game.fight) {
    const f = game.fight;
    hookedShadow.g.visible = true;
    const hz = seaZ(2.5 + f.line);
    const hx = game.float.x * 0.32 + f.runDir * (1.85 + Math.sin(f.t * 1.8) * 0.7);
    hookedShadow.g.position.set(hx, 0.05, hz);
    const hsc = f.species.shadow === 'large' ? 1.65 : 1.18;
    hookedShadow.g.scale.set(hsc, 1, hsc);
    hookedShadow.g.rotation.y = f.runDir < 0 ? Math.PI : 0;
    hookedShadow.tail.rotation.y = Math.sin(f.t * 8.0) * 0.42;
  } else hookedShadow.g.visible = false;
  for (const r of ripples) {
    if (!r.mesh.visible) continue;
    r.age += dt;
    const t = r.age / r.dur;
    if (t >= 1) { r.mesh.visible = false; r.mesh.material.opacity = 0; continue; }
    const sc = (1.0 + t * 0.6) * r.size;
    r.mesh.scale.setScalar(sc);
    r.mesh.material.opacity = (1 - t) * 0.7;
  }
  for (const f of flecks) {
    if (!f.m.visible) continue;
    f.age += dt; f.vy -= 5.8 * dt;
    f.m.position.x += f.vx * dt; f.m.position.y += f.vy * dt; f.m.position.z += f.vz * dt;
    f.m.rotation.x += dt * 5; f.m.rotation.z += dt * 3;
    if (f.m.position.y < 0.02 || f.age > 0.8) f.m.visible = false;
  }
  updateFloat(dt); updateLine(); updateAimGuide();
  const tension = game.fight ? game.fight.tension : 0;
  rodPivot.rotation.x = -0.78 - tension * 0.12 + Math.sin(sceneTime * 1.2) * 0.008;
  rodPivot.rotation.z = -0.34 + game.aim * 0.08 + (game.fight ? game.fight.runDir * tension * 0.09 : 0);
  cameraNudge = Math.max(0, cameraNudge - dt * 2.8);
  const shake = cameraNudge * cameraNudge;
  const scenicPortrait = camera.aspect < 0.75 && (game.phase === 'title' || game.phase === 'result');
  const scenicPineX = scenicPortrait ? -1.1 : 0;
  fgBranch.position.x = scenicPineX; fgBark.position.x = scenicPineX;
  fgPadInk.position.x = scenicPineX; fgPadDeep.position.x = scenicPineX; fgPadNeedles.position.x = scenicPineX;
  const nextFov = scenicPortrait ? 38 : 30;
  if (camera.fov !== nextFov) { camera.fov = nextFov; camera.updateProjectionMatrix(); }
  const titlePan = game.phase === 'title' ? Math.sin(sceneTime * 0.11) * 1.25 : 0;
  const scenicYawX = scenicPortrait ? -Math.tan(THREE.MathUtils.degToRad(4.5)) * 32.5 : 0;
  camera.position.set(titlePan + Math.sin(sceneTime * 41) * shake * 0.12, 8.2 + Math.sin(sceneTime * 37) * shake * 0.06, 15.5);
  cameraTarget.set(titlePan * 0.34 + scenicYawX, 0.8, -17);
  camera.lookAt(cameraTarget);
}
function updateHud() {
  dom.time.textContent = timeText(game);
  dom.countFish.textContent = game.catches.length + '尾';
  dom.duskTag.classList.toggle('hidden', !isDusk(game));
  dom.powerBox.classList.toggle('hidden', game.phase !== 'aim');
  dom.powerFill.style.width = Math.round((game.charging ? game.power : 0) * 100) + '%';
  dom.tensionBox.classList.toggle('hidden', game.phase !== 'fight');
  if (game.fight) {
    dom.needle.style.left = (game.fight.tension * 100).toFixed(1) + '%';
    dom.fightMsg.textContent = game.fight.stamina <= 0 ? '取り込め！' : game.fight.tension > RULES.dangerLine ? '危険' : game.fight.tension < RULES.slackLine ? 'ゆるみ' : 'このまま';
  }
  dom.aimHelp.classList.toggle('hidden', game.phase !== 'aim');
  const now = sceneTime;
  if (game.phase === 'bite') {
    dom.cue.textContent = 'アタリ！';
    dom.cue.classList.remove('hidden');
  } else if (cueUntil && now > cueUntil) { dom.cue.classList.add('hidden'); cueUntil = 0; }
  if (game.phase === 'notice') {
    dom.notice.textContent = game.noticeReason; dom.notice.classList.remove('hidden');
  } else dom.notice.classList.add('hidden');
  updateScreens();
}

// --- pixel capture in the same task as rendering (three.js manual screenshot tip) ---
const sampleCanvas = document.createElement('canvas'); sampleCanvas.width = 160; sampleCanvas.height = 90;
const sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
let pixelWaiter = null;
function sampleCanvasNow() {
  sampleCtx.clearRect(0, 0, 160, 90);
  sampleCtx.drawImage(canvas, 0, 0, 160, 90);
  const data = sampleCtx.getImageData(0, 0, 160, 90).data;
  const pr = 239, pg = 230, pb = 210;
  let diff = 0, sum = 0, sum2 = 0;
  const colors = new Set();
  const n = data.length / 4;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    if (Math.abs(r - pr) + Math.abs(g - pg) + Math.abs(b - pb) > 24) diff++;
    colors.add(((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4));
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sum += lum; sum2 += lum * lum;
  }
  const mean = sum / n;
  return { diffFraction: +(diff / n).toFixed(4), distinctColors: colors.size, luminanceStdDev: +Math.sqrt(Math.max(0, sum2 / n - mean * mean)).toFixed(2) };
}
function capturePixels() { return new Promise(resolve => { pixelWaiter = resolve; }); }
function nextFrame() { return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); }

window.__qa = {
  setSeed(n) { resetGame(Number(n) || 1); return { seed }; },
  async setState(name) {
    resetGame(seed);
    const ret = installState(game, name);
    handleEvents(drainEvents(game));
    if (['linebreak', 'caught', 'result'].includes(name)) { cueUntil = 0; dom.cue.classList.add('hidden'); }
    if (name === 'caught' && game.lastCatch) showCatchCard(game.lastCatch);
    if (name === 'result') renderResult();
    if (name !== 'title') { dom.title.classList.add('hidden'); dom.hud.classList.remove('hidden'); }
    if (name === 'result') dom.hud.classList.add('hidden');
    updateScreens(); updateHud(); updateWorld(1 / 60);
    await nextFrame();
    return ret;
  },
  setPausedForScreenshot(v) { pausedForShot = !!v; },
  look() {
    const allShadows = [...shadowSlots, hookedShadow];
    const outlineWidth = mesh => mesh.children.find(o => o.name === mesh.name + '-sumiline')?.material.uniforms.uWidth.value;
    return {
      fishShadows: {
        phase: game.phase,
        visibleCount: allShadows.filter(sh => sh.g.visible).length,
        color: '#' + fishShadowMat.color.getHexString(),
        flat: !fishShadowMat.map,
        transparent: fishShadowMat.transparent,
        outlined: allShadows.every(sh => outlineWidth(sh.body) === 1.0 && outlineWidth(sh.tail) === 1.0),
      },
      fuji: { ...fujiSpec.metrics, snowColor: '#' + snow.material.color.getHexString() },
      lighting: {
        dusk: +skyMat.uniforms.uDusk.value.toFixed(3),
        night: +skyMat.uniforms.uNight.value.toFixed(3),
        nightMarksVisible: nightMarks.visible,
      },
    };
  },
  snapshot() { const s = coreSnapshot(game); s.muted = audio.muted; s.quality = quality; s.ripples = ripples.filter(r => r.mesh.visible).map(r => ({ age: +r.age.toFixed(2), x: +r.mesh.position.x.toFixed(2), y: +r.mesh.position.y.toFixed(2), z: +r.mesh.position.z.toFixed(2), o: +r.mesh.material.opacity.toFixed(2), sc: +r.mesh.scale.x.toFixed(2) })); return s; },
  metrics() {
    return {
      calls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      programs: renderer.info.programs ? renderer.info.programs.length : 0,
      frameMs: +frameMsAvg.toFixed(2),
      postSamples: post.enabled ? post.rt.samples : 0,
    };
  },
  capturePixels,
};
window.__game = { ready: true };

function frame(nowMs) {
  requestAnimationFrame(frame);
  const now = nowMs / 1000;
  const rawDt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrame) / 1000));
  lastFrame = nowMs;
  frameMsAvg = frameMsAvg * 0.92 + (nowMs - (frame.prevNow || nowMs - 16.7)) * 0.08;
  frame.prevNow = nowMs;
  if (!pausedForShot) {
    if (hitstop > 0) hitstop -= rawDt;
    else {
      step(game, currentInput(), rawDt);
      handleEvents(drainEvents(game));
    }
  }
  sceneTime += pausedForShot ? 0 : rawDt;
  updateWorld(rawDt);
  updateHud();
  if (catchingCardTimer && sceneTime > catchingCardTimer) { dom.catchCard.classList.add('hidden'); catchingCardTimer = 0; }
  audio.update({ reeling: game.phase === 'fight' && currentInput().action, tension: game.fight?.tension || 0, night: skyMat.uniforms.uNight.value });
  renderer.info.reset();
  const r0 = performance.now();
  post.render(scene, camera, sceneTime);
  frameMsAvg = frameMsAvg * 0.9 + (performance.now() - r0) * 0.1;
  if (post.enabled && msaaLevel > 2) {
    perfTuneFrames++;
    if (perfTuneFrames >= 24 && perfTuneFrames - lastPerfTuneFrame >= 24 && frameMsAvg > 35) {
      msaaLevel = 2;
      lastPerfTuneFrame = perfTuneFrames;
      post.setSamples(msaaLevel);
    }
  }
  if (pixelWaiter) { const fn = pixelWaiter; pixelWaiter = null; fn(sampleCanvasNow()); }
}
if (!REC) requestAnimationFrame(frame);
else installRecorder();

// ?record=<fps>&bot=1: deterministic video capture (same idea as 007's record mode). No rAF loop; a capture script
// calls __rec.step(capture) once per video frame. Each step advances the real core by exactly 1/fps with the
// competent bot from game-core.js. __rec.begin() first simulates the same evening off-screen to build a "keep"
// mask, so long waits and the middle of long fights are skipped (stepped but not filmed) — a highlight edit.
// Audio calls are logged against filmed time for an offline mixdown; CSS animations are stepped by hand.
function installRecorder() {
  const dt = 1 / REC, bot = makeCompetentBot();
  const W0 = 0.8, W1 = 0.6, F0 = 3.5, F1 = 1.2; // seconds kept: start/end of waiting, start/end of fight
  let keep = [], i = 0, started = false, filmed = 0, recLog = [], skippedFrames = 0;
  function buildMask() {
    const g = createGame(seed), b = makeCompetentBot(), ph = [];
    step(g, { action: true }, 1 / 60); drainEvents(g);
    for (let k = 0; k < (SESSION_SECONDS + 5) * REC && !g.over; k++) { step(g, b(g), dt); drainEvents(g); ph.push(g.phase); }
    const m = ph.map(() => true);
    for (let a = 0; a < ph.length;) {
      let b2 = a; while (b2 < ph.length && ph[b2] === ph[a]) b2++;
      const [h, t] = ph[a] === 'waiting' ? [W0, W1] : ph[a] === 'fight' ? [F0, F1] : [1e9, 0];
      for (let k = a + Math.round(h * REC); k < b2 - Math.round(t * REC); k++) m[k] = false;
      a = b2;
    }
    return m;
  }
  window.__rec = {
    begin() { keep = buildMask(); audio.now = () => filmed / REC; audio.log = null; return { frames: keep.length, filmed: keep.filter(Boolean).length / REC }; },
    start() { audio.log = recLog; startFromTitle(); started = true; },
    get audioLog() { return recLog; },
    step(capture = true) {
      let film = true;
      if (started && game.phase !== 'result') { film = keep[i] !== false; i++; step(game, bot(game), dt); handleEvents(drainEvents(game)); hitstop = 0; }
      audio.log = film && started ? recLog : null;
      const seam = film && skippedFrames > 0;
      let staleFx = 0;
      sceneTime += dt;
      updateWorld(dt); updateHud();
      if (catchingCardTimer && sceneTime > catchingCardTimer) { dom.catchCard.classList.add('hidden'); catchingCardTimer = 0; }
      audio.update({ reeling: game.phase === 'fight' && bot(game).action, tension: game.fight?.tension || 0, night: skyMat.uniforms.uNight.value });
      if (film) {
        if (seam) {
          for (const r of ripples) if (r.mesh.visible) { staleFx++; r.mesh.visible = false; r.mesh.material.opacity = 0; }
          for (const f of flecks) if (f.m.visible) { staleFx++; f.m.visible = false; }
        }
        for (const a of document.getAnimations()) { a.pause(); a.currentTime = (a.__rt = (a.__rt ?? 0) + 1000 * dt); }
        renderer.info.reset(); post.render(scene, camera, sceneTime); filmed++;
        skippedFrames = 0;
      } else skippedFrames++;
      return { film, seam, staleFx, state: game.phase === 'result' ? 'result' : game.phase, phase: game.phase, filmed, i };
    },
  };
}

// URL state hook for manual screenshot capture: ?state=fight etc.
if (params.get('state')) {
  window.__qa.setState(params.get('state')).catch(e => { dom.err.textContent = String(e); dom.err.classList.remove('hidden'); });
}
