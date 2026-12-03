import * as THREE from 'three';
import { HEX } from './palette.js';
import { createToonMaterial } from './materials.js';
import { WORLD } from './game-core.js';

export function createMaterials() {
  const mats = {
    grass: createToonMaterial(HEX.grass),
    sand: createToonMaterial(HEX.sand),
    rock: createToonMaterial(HEX.rock),
    wood: createToonMaterial(HEX.wood),
    lantern: createToonMaterial(HEX.lantern, { emissive: 0.62, warmColor: '#fbff86' }),
    shrine: createToonMaterial(HEX.shrine),
    paper: createToonMaterial(['#6b3e75', '#966c6c', HEX.paper, HEX.white], { clouds: false }),
    dark: createToonMaterial([HEX.outline, '#3e3546', '#625565', '#966c6c']),
    interior: createToonMaterial([HEX.outline, HEX.outline, '#3e3546', '#3e3546'])
  };
  mats.all = Object.values(mats).filter(m => m.isShaderMaterial);
  return mats;
}

function flat(geometry) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.computeVertexNormals();
  return g;
}

function irregularCylinder(radius, height, segments, seed = 0, jitter = 0) {
  const g = new THREE.CylinderGeometry(radius * 0.96, radius * 1.04, height, segments, 1, false);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i), y = pos.getY(i);
    const a = Math.atan2(z, x);
    const k = 1 + Math.sin(a * 3 + seed) * 0.045 + Math.cos(a * 5 - seed * 0.7) * 0.035;
    pos.setX(i, x * k); pos.setZ(i, z * k);
    if (jitter && y > height * 0.3) {
      pos.setY(i, y + (Math.sin(x * 1.9 + seed) + Math.cos(z * 2.2 - seed)) * jitter);
    }
  }
  return flat(g);
}

function addPine(group, x, z, scale, mats, seed = 0) {
  const pine = new THREE.Group();
  const trunk = new THREE.Mesh(flat(new THREE.CylinderGeometry(0.13, 0.17, 0.65, 5)), mats.wood);
  trunk.position.y = 0.32;
  pine.add(trunk);
  const sizes = [[0.82, 1.08, 0.95], [0.64, 0.9, 1.55], [0.43, 0.78, 2.08]];
  for (const [r, h, y] of sizes) {
    const cone = new THREE.Mesh(flat(new THREE.ConeGeometry(r * scale, h * scale, 7)), mats.grass);
    cone.position.y = y * scale;
    cone.rotation.y = seed + y;
    cone.castShadow = cone.receiveShadow = true;
    pine.add(cone);
  }
  trunk.castShadow = trunk.receiveShadow = true;
  pine.position.set(x, 1.12, z);
  pine.scale.setScalar(scale);
  group.add(pine);
}

function addReeds(group, cx, cz, radius, mats, seed) {
  for (let i = 0; i < 11; i++) {
    const a = seed + i * 1.83;
    const rr = radius * (0.91 + (i % 3) * 0.035);
    const reed = new THREE.Mesh(flat(new THREE.BoxGeometry(0.16, 0.9 + (i % 2) * 0.28, 0.16)), mats.grass);
    reed.position.set(cx + Math.sin(a) * rr, 0.6, cz + Math.cos(a) * rr);
    reed.rotation.z = Math.sin(a * 2.1) * 0.16;
    reed.rotation.x = Math.cos(a * 1.7) * 0.12;
    reed.castShadow = reed.receiveShadow = true;
    group.add(reed);
  }
}

function createIsland(data, mats, index) {
  const group = new THREE.Group();
  group.position.set(data.x, 0, data.z);
  const cliff = new THREE.Mesh(irregularCylinder(data.r, 1.55, 11, index * 2.3), mats.rock);
  cliff.position.y = 0.18;
  const sand = new THREE.Mesh(irregularCylinder(data.r * 0.96, 0.36, 11, index * 3.1 + 1, 0.025), mats.sand);
  sand.position.y = 0.93;
  sand.scale.set(1.03, 1, 1.03);
  const grass = new THREE.Mesh(irregularCylinder(data.r * 0.82, 0.34, 11, index * 4.7 + 2, 0.055), mats.grass);
  grass.position.y = 1.18;
  grass.scale.set(1, 1, 0.94);
  for (const m of [cliff, sand, grass]) {
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  const treeCount = data.shrine ? 2 : 3;
  for (let i = 0; i < treeCount; i++) {
    const a = index * 1.7 + i * 2.35 + 0.5;
    const rr = data.r * (0.26 + (i % 2) * 0.19);
    addPine(group, Math.sin(a) * rr, Math.cos(a) * rr, 0.82 + (i % 2) * 0.18, mats, a);
  }
  addReeds(group, 0, 0, data.r, mats, index * 0.9);
  return group;
}

function createRock(data, mats, i) {
  const rock = new THREE.Mesh(flat(new THREE.DodecahedronGeometry(data.r, 0)), mats.rock);
  rock.position.set(data.x, 0.28, data.z);
  rock.scale.y = 0.55 + (i % 3) * 0.13;
  rock.rotation.set(i * 0.7, i * 1.3, i * 0.31);
  rock.castShadow = rock.receiveShadow = true;
  return rock;
}

function addLilyPads(group, mats) {
  const pads = [
    [-16, 4, 0.54], [-14.6, 5.2, 0.38], [-28, 3, 0.46], [-8, -12, 0.5],
    [0, -10, 0.42], [4, -7, 0.48], [9, -9, 0.38], [15, -3, 0.52],
    [20, -4, 0.4], [4, 9, 0.5], [8, 12, 0.42], [-12, 12, 0.44], [-28, -14, 0.48]
  ];
  pads.forEach(([x, z, s], i) => {
    const pad = new THREE.Mesh(flat(new THREE.CircleGeometry(s, 7, 0.35, 5.65)), mats.grass);
    pad.position.set(x, 0.045 + (i % 3) * 0.004, z);
    pad.rotation.x = -Math.PI / 2;
    pad.rotation.z = i * 1.37;
    pad.scale.x = 1.18;
    pad.receiveShadow = true;
    group.add(pad);
  });
}

function addDriftingLeaves(group, mats) {
  const leaves = [];
  const spots = [
    [-20, -4], [-11, -6], [-4, -2], [3, -13], [8, -1], [13, -10],
    [19, 5], [-7, 9], [-18, 14], [1, 14], [12, 4], [-30, 8]
  ];
  spots.forEach(([x, z], i) => {
    const leaf = new THREE.Mesh(flat(new THREE.CircleGeometry(0.2 + (i % 2) * 0.04, 4)), i % 3 === 0 ? mats.sand : mats.grass);
    leaf.position.set(x, 0.07, z);
    leaf.rotation.x = -Math.PI / 2;
    leaf.rotation.z = i * 0.9;
    leaf.scale.y = 0.55;
    leaf.userData = { baseX: x, baseZ: z, phase: i * 1.71, drift: 0.7 + (i % 4) * 0.16 };
    group.add(leaf);
    leaves.push(leaf);
  });
  return leaves;
}

function addPier(scene, mats) {
  const group = new THREE.Group();
  const a = Math.atan2(WORLD.delivery.x - 20.2, WORLD.delivery.z - (-8.7));
  const steps = 8;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const x = 20.2 + (WORLD.delivery.x - 20.2) * t;
    const z = -8.7 + (WORLD.delivery.z + 8.7) * t;
    const plank = new THREE.Mesh(flat(new THREE.BoxGeometry(1.45, 0.18, 0.72)), mats.wood);
    plank.position.set(x, 0.48, z);
    plank.rotation.y = a;
    plank.castShadow = plank.receiveShadow = true;
    group.add(plank);
    if (i % 2 === 0) {
      for (const side of [-0.58, 0.58]) {
        const post = new THREE.Mesh(flat(new THREE.BoxGeometry(0.18, 0.9, 0.18)), mats.wood);
        post.position.set(x + Math.cos(a) * side, 0.18, z - Math.sin(a) * side);
        post.castShadow = post.receiveShadow = true;
        group.add(post);
      }
    }
  }
  scene.add(group);
}

function addShrineAndTorii(scene, mats) {
  const baseX = 25.4, baseZ = -11.4;
  const shrine = new THREE.Group();
  shrine.position.set(baseX, 1.25, baseZ);
  const base = new THREE.Mesh(flat(new THREE.BoxGeometry(2.2, 0.35, 1.8)), mats.rock);
  base.position.y = 0.18;
  const body = new THREE.Mesh(flat(new THREE.BoxGeometry(1.45, 1.15, 1.15)), mats.paper);
  body.position.y = 0.92;
  const roof = new THREE.Mesh(flat(new THREE.ConeGeometry(1.45, 0.9, 4)), mats.shrine);
  roof.position.y = 1.82;
  roof.rotation.y = Math.PI / 4;
  roof.scale.z = 0.78;
  const trim = new THREE.Mesh(flat(new THREE.BoxGeometry(1.65, 0.18, 1.3)), mats.shrine);
  trim.position.y = 1.43;
  for (const m of [base, body, roof, trim]) {
    m.castShadow = m.receiveShadow = true;
    shrine.add(m);
  }
  shrine.rotation.y = -0.65;
  scene.add(shrine);

  const torii = new THREE.Group();
  torii.position.set(18.2, 0.55, -8.9);
  torii.rotation.y = -0.95;
  for (const x of [-0.82, 0.82]) {
    const post = new THREE.Mesh(flat(new THREE.BoxGeometry(0.24, 2.3, 0.24)), mats.shrine);
    post.position.set(x, 1.05, 0);
    post.castShadow = post.receiveShadow = true;
    torii.add(post);
  }
  const beam = new THREE.Mesh(flat(new THREE.BoxGeometry(2.35, 0.26, 0.3)), mats.shrine);
  beam.position.y = 2.18;
  const beam2 = new THREE.Mesh(flat(new THREE.BoxGeometry(1.8, 0.2, 0.26)), mats.shrine);
  beam2.position.y = 1.72;
  for (const m of [beam, beam2]) { m.castShadow = m.receiveShadow = true; torii.add(m); }
  scene.add(torii);
}

export function createWorld(scene, mats) {
  WORLD.islands.forEach((island, i) => scene.add(createIsland(island, mats, i)));
  WORLD.rocks.forEach((rock, i) => scene.add(createRock(rock, mats, i)));
  WORLD.decorRocks.forEach((rock, i) => scene.add(createRock(rock, mats, i + 7)));
  const dressing = new THREE.Group();
  addLilyPads(dressing, mats);
  const leaves = addDriftingLeaves(dressing, mats);
  scene.add(dressing);
  addPier(scene, mats);
  addShrineAndTorii(scene, mats);
  return { leaves };
}

export function updateDressing(dressing, time) {
  if (!dressing) return;
  for (const leaf of dressing.leaves) {
    const d = leaf.userData;
    leaf.position.x = d.baseX + Math.sin(time * 0.12 + d.phase) * d.drift;
    leaf.position.z = d.baseZ + Math.cos(time * 0.095 + d.phase * 1.3) * d.drift * 0.72;
    leaf.position.y = 0.07 + Math.sin(time * 1.4 + d.phase) * 0.018;
    leaf.rotation.z = d.phase + time * 0.22;
  }
}

export function createHullGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(-0.52, -1.18);
  shape.lineTo(0.52, -1.18);
  shape.lineTo(0.66, 0.18);
  shape.lineTo(0.38, 1.18);
  shape.lineTo(0, 1.48);
  shape.lineTo(-0.38, 1.18);
  shape.lineTo(-0.66, 0.18);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.42, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, 0.05, 0);
  return flat(g);
}

export function createBoat(mats) {
  const boat = new THREE.Group();
  const hull = new THREE.Mesh(createHullGeometry(), mats.wood);
  hull.position.y = 0.25;
  hull.castShadow = hull.receiveShadow = true;
  boat.add(hull);
  const inner = new THREE.Mesh(createHullGeometry(), mats.interior);
  inner.position.y = 0.72;
  inner.scale.set(0.68, 0.12, 0.74);
  inner.castShadow = inner.receiveShadow = true;
  boat.add(inner);
  const rimL = new THREE.Mesh(flat(new THREE.BoxGeometry(0.18, 0.2, 2.15)), mats.wood);
  rimL.position.set(-0.53, 0.77, -0.03);
  rimL.rotation.y = -0.06;
  const rimR = rimL.clone(); rimR.position.x = 0.53; rimR.rotation.y = 0.06;
  const bench = new THREE.Mesh(flat(new THREE.BoxGeometry(0.95, 0.16, 0.3)), mats.wood);
  bench.position.set(0, 0.82, -0.28);
  const bowCap = new THREE.Mesh(flat(new THREE.BoxGeometry(0.5, 0.18, 0.24)), mats.shrine);
  bowCap.position.set(0, 0.79, 1.14);
  bowCap.rotation.y = Math.PI / 4;
  const oar = new THREE.Mesh(flat(new THREE.BoxGeometry(0.16, 0.12, 2.05)), mats.dark);
  oar.position.set(0.76, 0.72, -0.1);
  oar.rotation.set(0.05, -0.38, 0.12);
  const blade = new THREE.Mesh(flat(new THREE.BoxGeometry(0.34, 0.1, 0.46)), mats.wood);
  blade.position.set(1.08, 0.64, -0.91);
  blade.rotation.y = -0.38;
  for (const m of [rimL, rimR, bench, bowCap, oar, blade]) {
    m.castShadow = m.receiveShadow = true;
    boat.add(m);
  }
  return boat;
}

export function createLanternMesh(mats, scale = 1) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(flat(new THREE.BoxGeometry(0.46, 0.56, 0.46)), mats.lantern);
  body.position.y = 0.31;
  const cap = new THREE.Mesh(flat(new THREE.BoxGeometry(0.52, 0.12, 0.52)), mats.shrine);
  cap.position.y = 0.64;
  const foot = new THREE.Mesh(flat(new THREE.BoxGeometry(0.5, 0.1, 0.5)), mats.wood);
  foot.position.y = 0.02;
  for (const m of [body, cap, foot]) {
    m.castShadow = m.receiveShadow = true;
    g.add(m);
  }
  g.scale.setScalar(scale);
  return g;
}

export function createMoon() {
  const moon = new THREE.Group();
  const base = new THREE.Mesh(
    flat(new THREE.CircleGeometry(1.1, 8)),
    new THREE.MeshBasicMaterial({ color: HEX.paper })
  );
  moon.add(base);
  const craterMat = new THREE.MeshBasicMaterial({ color: '#ab947a' });
  for (const [x, y, r] of [[-0.27, 0.18, 0.15], [0.25, -0.2, 0.11]]) {
    const crater = new THREE.Mesh(flat(new THREE.CircleGeometry(r, 5)), craterMat);
    crater.position.set(x, y, 0.015);
    moon.add(crater);
  }
  moon.traverse(o => { o.userData.noNormal = true; });
  return moon;
}
