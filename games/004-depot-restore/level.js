import * as THREE from 'three';
import { terminals, spawnPads, props, hazardTiles, terminalZone, ARENA } from './layout-data.js';
import { makeToonMaterial, makeOutlineMaterial, addSmoothOutlineNormals } from './toon.js';
import { cloneAsset } from './assets.js';

function mat4At(x, y, z, yaw = 0, scale = 1) {
  const m = new THREE.Matrix4();
  m.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(scale, scale, scale));
  return m;
}
export function materialFor(assets, name, opts = {}) {
  const map = assets.materials[name].map;
  return makeToonMaterial(map, opts);
}
function instancedAsset(scene, assets, name, transforms, opts = {}) {
  const geometry = assets.geometries[name];
  addSmoothOutlineNormals(geometry);
  const material = opts.material || materialFor(assets, name, opts);
  const mesh = new THREE.InstancedMesh(geometry, material, transforms.length);
  transforms.forEach((t, i) => mesh.setMatrixAt(i, mat4At(t.x, t.y || 0, t.z, t.yaw || 0, t.scale || 1)));
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = opts.castShadow !== false;
  mesh.receiveShadow = true;
  mesh.name = `${name}-instances`;
  mesh.matrixAutoUpdate = false; // static (Utsubo #34: skip per-frame matrix recompute)
  scene.add(mesh);
  const width = opts.outlineWidth ?? material.userData.outlineWidth ?? 0.012;
  if (width > 0) {
    const outline = new THREE.InstancedMesh(geometry, makeOutlineMaterial(material.uniforms.map.value, width), transforms.length);
    outline.instanceMatrix = mesh.instanceMatrix;
    outline.count = mesh.count;
    outline.castShadow = false; outline.receiveShadow = false;
    outline.name = `${name}-outline-instances`;
    outline.matrixAutoUpdate = false;
    scene.add(outline);
    mesh.userData.outline = outline;
  }
  return mesh;
}
function padMarker(x, z) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.42, 0.58, 24),
    new THREE.MeshBasicMaterial({ color: '#FFD429', transparent: true, opacity: 0.46, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2; ring.position.set(x, 0.025, z);
  const disk = new THREE.Mesh(
    new THREE.CircleGeometry(0.34, 24),
    new THREE.MeshBasicMaterial({ color: '#111318', transparent: true, opacity: 0.58, depthWrite: false })
  );
  disk.rotation.x = -Math.PI / 2; disk.position.set(x, 0.022, z);
  g.add(ring, disk);
  return g;
}
function zoneMarker(zone) {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(zone.r * 0.72, zone.r, 4),
    new THREE.MeshBasicMaterial({ color: '#FFD429', transparent: true, opacity: 0.50, depthWrite: false, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2; ring.rotation.z = Math.PI / 4;
  ring.position.set(zone.x, 0.035, zone.z);
  const inner = new THREE.Mesh(
    new THREE.CircleGeometry(zone.r * 0.55, 4),
    new THREE.MeshBasicMaterial({ color: '#FFD429', transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide })
  );
  inner.rotation.x = -Math.PI / 2; inner.rotation.z = Math.PI / 4;
  inner.position.set(zone.x, 0.033, zone.z);
  g.add(ring, inner);
  return g;
}
function floorTransforms() {
  const out = [];
  for (let z = -13; z <= 13; z += 2) for (let x = -17; x <= 17; x += 2) out.push({ x, y: -0.1, z });
  return out;
}
function fenceTransforms() {
  const out = [];
  for (let x = -17.6; x <= 17.7; x += 2.2) {
    out.push({ x, z: ARENA.minZ - 0.12, yaw: 0 }, { x, z: ARENA.maxZ + 0.12, yaw: 0 });
  }
  for (let z = -13.0; z <= 13.1; z += 2.2) {
    out.push({ x: ARENA.minX - 0.12, z, yaw: Math.PI / 2 }, { x: ARENA.maxX + 0.12, z, yaw: Math.PI / 2 });
  }
  return out;
}
function conveyorPlacements() {
  const out = [];
  for (const t of terminals) {
    const backX = Math.sin(t.yaw), backZ = Math.cos(t.yaw); // local +Z: opposite the -Z front
    for (let i = 0; i < 3; i++) {
      const alongX = Math.abs(backX) > 0.5;
      out.push({
        line: t.id,
        x: t.x + backX * (1.55 + i * 1.95),
        z: t.z + backZ * (1.55 + i * 1.95),
        yaw: alongX ? 0 : Math.PI / 2
      });
    }
  }
  return out;
}
function pipeTransforms() {
  const straight = [], support = [], elbow = [];
  for (let x = -16; x <= 16; x += 2) straight.push({ x, y: 1.22, z: -12.75, yaw: 0 });
  for (let x = -16; x <= 16; x += 4) support.push({ x, y: 0, z: -12.75, yaw: 0 });
  elbow.push({ x: -17.2, y: 1.22, z: -12.75, yaw: 0 }, { x: 17.2, y: 1.22, z: -12.75, yaw: Math.PI });
  for (let z = -11.7; z <= -8.5; z += 2) straight.push({ x: -17.2, y: 1.22, z, yaw: Math.PI / 2 });
  return { straight, support, elbow };
}

export function buildStaticLevel(scene, assets) {
  const handles = { terminals: [], conveyors: [], conveyorSlats: [], zones: [], pads: [], materials: {} };
  instancedAsset(scene, assets, 'floor_tile', floorTransforms(), { outlineWidth: 0.004, castShadow: false });
  instancedAsset(scene, assets, 'floor_hazard', hazardTiles().map(p => ({ x: p.x, y: -0.086, z: p.z })), { outlineWidth: 0.004, castShadow: false });
  instancedAsset(scene, assets, 'fence', fenceTransforms(), { outlineWidth: 0.007 });

  const containerTransforms = [];
  for (const p of props.containers) {
    for (let level = 0; level < p.stack; level++) containerTransforms.push({ ...p, y: level * 2.6, yaw: p.yaw + (level % 2 ? 0 : 0) });
  }
  instancedAsset(scene, assets, 'container_a', containerTransforms.filter(p => p.kind === 'container_a'));
  instancedAsset(scene, assets, 'container_b', containerTransforms.filter(p => p.kind === 'container_b'));
  instancedAsset(scene, assets, 'crate', props.crates.map(p => ({ ...p, y: 0 })));
  instancedAsset(scene, assets, 'barrier', props.barriers.map(p => ({ ...p, y: 0 })));
  instancedAsset(scene, assets, 'platform', props.platforms.map(p => ({ ...p, y: 0 })));
  instancedAsset(scene, assets, 'pylon', props.pylons.map(p => ({ ...p, y: 0 })), { outlineWidth: 0.008 });

  const pipes = pipeTransforms();
  instancedAsset(scene, assets, 'pipe_support', pipes.support, { outlineWidth: 0.006 });
  instancedAsset(scene, assets, 'pipe_straight', pipes.straight, { outlineWidth: 0.006 });
  instancedAsset(scene, assets, 'pipe_elbow', pipes.elbow, { outlineWidth: 0.006 });
  instancedAsset(scene, assets, 'crane', [
    { x: -10.5, y: 0, z: -23, yaw: 0.12 }, { x: 10.5, y: 0, z: -24.5, yaw: -0.18 }
  ], { outlineWidth: 0.003, castShadow: false });

  for (const t of terminals) {
    const mat = materialFor(assets, 'terminal', { emissive: '#FF7B25', emissiveStrength: 1.15, outlineWidth: 0.018 });
    const mesh = cloneAsset(assets, 'terminal', mat);
    mesh.position.set(t.x, 0, t.z); mesh.rotation.y = t.yaw;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    scene.add(mesh);
    handles.terminals.push({ mesh, material: mat, id: t.id });
    const zone = zoneMarker(t.zone || terminalZone(t));
    scene.add(zone); handles.zones.push(zone);
  }
  for (const c of conveyorPlacements()) {
    const mat = materialFor(assets, 'conveyor', { emissive: '#FF7B25', emissiveStrength: 1.0 });
    const mesh = cloneAsset(assets, 'conveyor', mat);
    mesh.position.set(c.x, 0, c.z); mesh.rotation.y = c.yaw;
    mesh.matrixAutoUpdate = false; mesh.updateMatrix();
    scene.add(mesh);
    const slatMat = new THREE.MeshBasicMaterial({ color: '#FFD429', transparent: true, opacity: 0.0 });
    const slat = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.018, 0.08), slatMat);
    slat.position.set(c.x, 0.64, c.z); slat.rotation.y = c.yaw;
    scene.add(slat);
    handles.conveyors.push({ mesh, material: mat, line: c.line, baseX: c.x, baseZ: c.z, yaw: c.yaw });
    handles.conveyorSlats.push({ mesh: slat, material: slatMat, line: c.line, baseX: c.x, baseZ: c.z, yaw: c.yaw });
  }
  for (const p of spawnPads) {
    const pad = padMarker(p.x, p.z); scene.add(pad); handles.pads.push(pad);
  }
  return handles;
}
