import * as THREE from 'three';
import { GLTFLoader } from './vendor/addons/loaders/GLTFLoader.js';

export const ASSET_NAMES = [
  'robot', 'cell', 'terminal', 'conveyor', 'crate', 'container_a', 'container_b', 'barrier',
  'pipe_straight', 'pipe_elbow', 'pipe_support', 'pylon', 'sweeper', 'crane', 'floor_tile',
  'floor_hazard', 'platform', 'fence'
];

function tuneTexture(tex) {
  if (!tex) return tex;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}
// fetch() rejects when the browser aborts the request; the old XHR had no onabort/ontimeout,
// so an aborted request left the promise pending forever ("download:robot" hang).
async function loadArrayBuffer(url, tries = 4) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      return await res.arrayBuffer();
    } catch (err) {
      if (i >= tries) throw err;
      await new Promise(r => setTimeout(r, 150 * i));
    }
  }
}

function smooth01(x) { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); }

// The source GLBs are supposed to carry COLOR_0 masks. Some final inputs omit the
// attribute, so rebuild a close approximation from the fixed palette UV layout and height.
function ensureMaskAttribute(geometry, name) {
  if (geometry.getAttribute('color')) return;
  geometry.computeBoundingBox();
  const pos = geometry.getAttribute('position');
  const uv = geometry.getAttribute('uv');
  const count = pos.count;
  const color = new Float32Array(count * 3);
  const height = Math.max(0.001, geometry.boundingBox.max.y - geometry.boundingBox.min.y);
  const isFloor = name.startsWith('floor');
  for (let i = 0; i < count; i++) {
    const y01 = (pos.getY(i) - geometry.boundingBox.min.y) / height;
    let ao = isFloor ? 0.96 : 0.48 + 0.52 * smooth01(y01 / 0.42);
    let metal = 0, emissive = 0;
    if (uv) {
      const u = ((uv.getX(i) % 1) + 1) % 1, v = ((uv.getY(i) % 1) + 1) % 1;
      const col = Math.min(7, Math.floor(u * 8)), row = Math.min(7, Math.floor(v * 8));
      if (row === 1 && col >= 6) emissive = 1;
      if ((row === 0 && (col === 3 || col === 4)) || row === 5) metal = 1;
      if (row === 1 && col === 6) emissive = 1;
    }
    color[i * 3] = ao; color[i * 3 + 1] = metal; color[i * 3 + 2] = emissive;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(color, 3));
}

export async function loadAssets(onProgress = () => {}) {
  const loader = new GLTFLoader();
  const result = { meshes: {}, geometries: {}, materials: {}, meta: null, loaded: [] };
  result.meta = null; // dimensions are mirrored in layout-data.js; avoiding a needless runtime fetch keeps boot deterministic
  // download all GLBs in parallel, then parse in a fixed order (deterministic result)
  window.__assetStage = 'download';
  const buffers = await Promise.all(ASSET_NAMES.map(name => loadArrayBuffer(`./assets/${name}.glb`)));
  for (let k = 0; k < ASSET_NAMES.length; k++) {
    const name = ASSET_NAMES[k];
    const buffer = buffers[k];
    window.__assetStage = `parse:${name}`;
    const gltf = await new Promise((resolve, reject) => loader.parse(buffer, './assets/', resolve, reject));
    window.__assetStage = `done:${name}`;
    let mesh = null;
    gltf.scene.traverse(o => { if (o.isMesh && !mesh) mesh = o; });
    if (!mesh) throw new Error(`${name}.glb has no mesh`);
    mesh.updateMatrixWorld(true);
    tuneTexture(mesh.material.map);
    const geometry = mesh.geometry.clone();
    geometry.applyMatrix4(mesh.matrixWorld);
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    ensureMaskAttribute(geometry, name);
    result.meshes[name] = mesh;
    result.geometries[name] = geometry;
    result.materials[name] = mesh.material;
    result.loaded.push(name);
    onProgress(result.loaded.length, ASSET_NAMES.length, name);
  }
  result.loaded.sort();
  return result;
}

export function cloneAsset(assets, name, material) {
  const mesh = new THREE.Mesh(assets.geometries[name], material);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
