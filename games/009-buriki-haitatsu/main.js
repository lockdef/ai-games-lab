// main.js — three.js toy-photography renderer and browser shell for 「ブリキの配達便」.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { BokehPass } from 'three/addons/postprocessing/BokehPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  createGame, step, drainEvents, installState, snapshot, HOUSES, TABLE,
  SESSION_SECONDS, DELIVERY_RADIUS, makeCompetentBot,
} from './game-core.js';
import { TinAudio } from './audio.js';
import { makeLithoKit, PALETTE } from './litho.js';

const qs = new URLSearchParams(location.search);
const seed = Math.max(1, Math.min(2147483647, parseInt(qs.get('seed') || '1', 10) || 1));
const REC = Math.max(0, parseInt(qs.get('record') || '0', 10) || 0);
const BOT = qs.get('bot') === '1' || REC > 0;
const canvas = document.getElementById('c');
const errBox = document.getElementById('err');
const dom = Object.fromEntries(['hud','time','count','muteBtn','requestBox','requestNow','requestNext','windFill','turns','eventCall','driveHelp','titleScreen','howScreen','resultScreen','startBtn','howBtn','closeHow','againBtn','titleBtn','resultDeliveries','resultPerfects','resultFalls','resultScore','bestScore','rankLine','touchKey','touchLeft','touchRight','nextRank','targetArrow','targetName'].map(id => [id, document.getElementById(id)]));
function fail(e) { console.error(e); errBox.textContent = '読み込みエラー: ' + (e?.message || e); errBox.classList.remove('hidden'); }
window.addEventListener('error', e => fail(e.error || e.message));

async function fetchRetry(url, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.ok) return r; last = new Error('HTTP ' + r.status); } catch (e) { last = e; }
    await new Promise(r => setTimeout(r, 90 * (i + 1)));
  }
  throw last;
}
async function boot() {
  await Promise.all([
    document.fonts.load('40px PottaOne', 'ブリキ配達便荷物'),
    document.fonts.load('24px ShipporiAntiqueB1', 'のこり巻き八百屋文具店牛乳店'),
    document.fonts.load('24px AlfaSlabOne', '0123456789'),
  ]).catch(() => {});
  const kit = makeLithoKit(THREE);
  { // warm lens falloff like a macro photo (painted once to a small canvas, stretched by CSS; 0 draw calls)
    const vc = document.createElement('canvas'); vc.width = 256; vc.height = 144; const vx = vc.getContext('2d'), id = vx.createImageData(256, 144);
    for (let y = 0; y < 144; y++) for (let x = 0; x < 256; x++) {
      const dx = (x / 255 - 0.5) / 0.4, dy = (y / 143 - 0.46) / 0.38, r = Math.sqrt(dx * dx + dy * dy);
      const a = Math.max(0, Math.min(1, (r - 0.58) / 0.42)) ** 1.5 * 0.24, i = (y * 256 + x) * 4;
      id.data[i] = 46; id.data[i + 1] = 28; id.data[i + 2] = 14; id.data[i + 3] = Math.round(a * 255);
    }
    vx.putImageData(id, 0, 0);
    const v = document.createElement('div'); v.id = 'lensFalloff';
    Object.assign(v.style, { position: 'fixed', inset: '0', zIndex: '1', pointerEvents: 'none', backgroundImage: `url(${vc.toDataURL()})`, backgroundSize: '100% 100%' });
    document.body.appendChild(v);
  }
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#d7c1a0');
  const camera = new THREE.PerspectiveCamera(33, 1, 0.05, 60);
  scene.add(camera);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 1.18;

  const hemi = new THREE.HemisphereLight(0xfff0d2, 0x6b4933, 0.52); scene.add(hemi);
  const key = new THREE.DirectionalLight(0xffdfb2, 2.65);
  key.position.set(-5.5, 8.5, 5.2); key.castShadow = true;
  key.shadow.camera.left = -7.5; key.shadow.camera.right = 7.5; key.shadow.camera.top = 6; key.shadow.camera.bottom = -6;
  key.shadow.camera.near = 1; key.shadow.camera.far = 22; key.shadow.normalBias = 0.045; key.shadow.bias = -0.0004; key.shadow.radius = 3;
  scene.add(key, key.target);

  // quality tiers: explicit URL choice wins; AUTO starts high and drops only on measured frame cost.
  let composer = null, bokehPass = null;
  const qParam = (qs.get('q') || 'auto').toLowerCase();
  const quality = { tier: qParam === 'low' ? 'low' : 'high', auto: qParam !== 'high' && qParam !== 'low', frames: 0, acc: 0 };
  function applyQuality() {
    const low = quality.tier === 'low';
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, low ? 1.25 : 2));
    if (composer) composer.setPixelRatio(renderer.getPixelRatio());
    key.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
    if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; }
  }
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); if (composer) composer.setSize(w, h); camera.aspect = w / h; camera.fov = w / h < 0.9 ? 46 : 33; camera.updateProjectionMatrix();
  }
  applyQuality(); resize(); addEventListener('resize', resize);

  composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  bokehPass = new BokehPass(scene, camera, { focus: 10.5, aperture: 0.0018, maxblur: 0.018 });
  composer.addPass(bokehPass);
  composer.addPass(new OutputPass());

  // tabletop, printed road mat and blurred warm room wall: three distinct depth layers.
  const woodMat = new THREE.MeshPhysicalMaterial({ map: kit.wood, color: 0xffffff, roughness: 0.55, metalness: 0, clearcoat: 0.28, clearcoatRoughness: 0.22 });
  kit.wood.repeat.set(2.2, 1.2);
  const table = new THREE.Mesh(new THREE.BoxGeometry(TABLE.x * 2 + 0.75, 0.36, TABLE.z * 2 + 0.75), woodMat);
  table.position.y = -0.19; table.receiveShadow = true; table.castShadow = true; scene.add(table);
  const roadMat = new THREE.MeshPhysicalMaterial({ map: kit.road, roughness: 0.64, metalness: 0, clearcoat: 0.16 });
  const road = new THREE.Mesh(new THREE.PlaneGeometry(TABLE.x * 2 - 1.0, TABLE.z * 2 - 1.0), roadMat);
  road.rotation.x = -Math.PI / 2; road.position.y = 0.006; road.receiveShadow = true; scene.add(road);
  // tatami floor under the table (no beige void past the table edge) + 4 legs baked into one mesh
  const tc = document.createElement('canvas'); tc.width = tc.height = 512; const tx = tc.getContext('2d');
  tx.fillStyle = '#b7a46a'; tx.fillRect(0, 0, 512, 512); tx.fillStyle = '#ab985f';
  for (let yy = 0; yy < 512; yy += 4) tx.fillRect(0, yy, 512, 1);
  tx.fillStyle = '#3b3226'; tx.fillRect(0, 0, 512, 16); tx.fillRect(0, 256, 512, 16);
  tx.fillStyle = '#8c7a49'; tx.fillRect(0, 16, 3, 240); tx.fillRect(255, 272, 3, 240); // staggered butt joints
  const tatamiTex = new THREE.CanvasTexture(tc); tatamiTex.colorSpace = THREE.SRGBColorSpace; tatamiTex.wrapS = tatamiTex.wrapT = THREE.RepeatWrapping; tatamiTex.repeat.set(5, 3); tatamiTex.anisotropy = 4;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 40), new THREE.MeshLambertMaterial({ map: tatamiTex }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -2.6; floor.receiveShadow = true; scene.add(floor);
  {
    const lx = TABLE.x + 0.375 - 0.7, lz = TABLE.z + 0.375 - 0.7, legs = [];
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) legs.push(new THREE.BoxGeometry(0.55, 2.24, 0.55).translate(sx * lx, -1.49, sz * lz));
    const legMesh = new THREE.Mesh(mergeGeometries(legs), woodMat); legMesh.receiveShadow = true; scene.add(legMesh);
  }
  kit.wall.repeat.set(1.35, 1);
  const backWallTex = kit.wall.clone(); backWallTex.repeat.set(2.1, 1); backWallTex.needsUpdate = true;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(56, 12), new THREE.MeshBasicMaterial({ map: backWallTex }));
  wall.position.set(2, 3.4, -9.0); scene.add(wall);
  const lightPatch = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 3.2), new THREE.MeshBasicMaterial({ color: '#fff0bd', transparent: true, opacity: 0.20, depthWrite: false }));
  lightPatch.position.set(-6.2, 3.65, -8.96); lightPatch.rotation.z = -0.08; scene.add(lightPatch);
  const sideWall = new THREE.Mesh(new THREE.PlaneGeometry(17, 10), new THREE.MeshBasicMaterial({ map: kit.wall }));
  sideWall.rotation.y = Math.PI / 2; sideWall.position.set(-12.0, 2.4, -0.8); scene.add(sideWall);
  const chestMat = new THREE.MeshPhysicalMaterial({ color: '#4b2f21', roughness: 0.62, clearcoat: 0.18, clearcoatRoughness: 0.3 });
  const chest = new THREE.Group();
  const chestBody = new THREE.Mesh(new THREE.BoxGeometry(5.9, 1.18, 0.46), chestMat); chestBody.position.y = 0.59; chest.add(chestBody);
  const drawerMat = new THREE.MeshBasicMaterial({ color: '#2c1c15' });
  for (const yy of [0.33, 0.82]) for (const xx of [-1.85, 0, 1.85]) {
    const d = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.29, 0.035), drawerMat); d.position.set(xx, yy, 0.25); chest.add(d);
  }
  chest.position.set(-9.4, -2.55, -8.62); scene.add(chest);
  // (chest drawers are baked below once the bake helper exists)

  // Load self-made Blender assets through a retrying fetch, then Meshopt GLTF parse.
  const resp = await fetchRetry('models/toys.glb', 3);
  const buf = await resp.arrayBuffer();
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf = await new Promise((res, rej) => loader.parse(buf, '', res, rej));
  gltf.scene.updateMatrixWorld(true);
  const meshIndex = new Map(); gltf.scene.traverse(o => { if (o.isMesh) meshIndex.set(o.name, o); });
  function materialFor(src) {
    const n = src.material?.name || '';
    for (const [k, m] of Object.entries(kit.materials)) if (n === k || n.startsWith(k + '.')) return m;
    return kit.materials.M_TinPlain;
  }
  function meshCopy(name, recenter = true) {
    const src = meshIndex.get(name); if (!src) return null;
    const g = src.geometry.clone(); g.applyMatrix4(src.matrixWorld);
    let center = new THREE.Vector3();
    if (recenter) { g.computeBoundingBox(); g.boundingBox.getCenter(center); g.translate(-center.x, -center.y, -center.z); }
    const m = new THREE.Mesh(g, materialFor(src)); m.position.copy(center); m.castShadow = m.receiveShadow = true; m.name = name;
    return m;
  }
  function template(names) {
    const gr = new THREE.Group();
    for (const n of names) { const m = meshCopy(n); if (m) gr.add(m); }
    return gr;
  }

  // Draw-call budget: bake static parts that share a material into one mesh (BufferGeometryUtils.mergeGeometries).
  function bakeByMaterial(items, keepAttrs = ['position', 'normal', 'uv']) {
    const byMat = new Map();
    for (const { mesh, matrix } of items) {
      const g = mesh.geometry.clone(); g.applyMatrix4(matrix);
      for (const a of Object.keys(g.attributes)) if (!keepAttrs.includes(a)) g.deleteAttribute(a);
      if (!byMat.has(mesh.material)) byMat.set(mesh.material, []);
      byMat.get(mesh.material).push(g);
    }
    const out = [];
    for (const [mat, gs] of byMat) {
      const anyNon = gs.some(g => !g.index); const list = anyNon ? gs.map(g => g.index ? g.toNonIndexed() : g) : gs;
      const sig = g => Object.keys(g.attributes).sort().join();
      const groups = new Map(); for (const g of list) { const k = sig(g); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(g); }
      for (const gl of groups.values()) { const m = new THREE.Mesh(mergeGeometries(gl), mat); m.castShadow = m.receiveShadow = true; out.push(m); }
    }
    return out;
  }
  function bakeGroup(gr, keep = () => false) {
    gr.updateMatrix();
    const items = [], kept = [];
    for (const c of [...gr.children]) { if (c.isMesh && !keep(c)) { c.updateMatrix(); items.push({ mesh: c, matrix: c.matrix }); gr.remove(c); } else kept.push(c); }
    for (const m of bakeByMaterial(items)) gr.add(m);
    return gr;
  }
  const names = pre => [...meshIndex.keys()].filter(n => n.startsWith(pre));
  const truck = template([...names('SM_Truck'), 'SM_Key']);
  const wheels = [], keyObj = truck.getObjectByName('SM_Key');
  {
    const axles = { F: [], R: [] };
    for (const m of [...truck.children]) if (m.name.includes('_Wheel_')) { (/_(LF|RF)_/.test(m.name) ? axles.F : axles.R).push(m); truck.remove(m); }
    for (const parts of Object.values(axles)) {
      if (!parts.length) continue;
      const piv = new THREE.Vector3(); for (const m of parts) piv.add(m.position); piv.divideScalar(parts.length); piv.x = 0;
      const pivot = new THREE.Group(); pivot.position.copy(piv); pivot.name = 'axle';
      const off = new THREE.Matrix4().makeTranslation(-piv.x, -piv.y, -piv.z);
      for (const m of bakeByMaterial(parts.map(m => { m.updateMatrix(); return { mesh: m, matrix: off.clone().multiply(m.matrix) }; }))) pivot.add(m);
      truck.add(pivot); wheels.push(pivot);
    }
  }
  {
    // drop the two folded tabs that sit on the front fenders (blender tab_specs y=-0.62): at toy scale they read
    // as grey placeholder boxes over the printed 配達. The other tabs stay on the cargo panel edges.
    const tabs = truck.getObjectByName('SM_Truck_Tabs');
    if (tabs) {
      const g = tabs.geometry.index ? tabs.geometry.toNonIndexed() : tabs.geometry, pos = g.attributes.position, keep = [];
      for (let f = 0; f < pos.count; f += 3) {
        let cz = 0, cy = 0; for (let k = 0; k < 3; k++) { cz += pos.getZ(f + k) + tabs.position.z; cy += pos.getY(f + k) + tabs.position.y; }
        cz /= 3; cy /= 3; if (!(cz > 0.5 && cz < 0.75 && cy > 0.35 && cy < 0.6)) keep.push(f);
      }
      const ng = new THREE.BufferGeometry();
      for (const [name, at] of Object.entries(g.attributes)) {
        const arr = new at.array.constructor(keep.length * 3 * at.itemSize);
        keep.forEach((f, n) => { for (let v = 0; v < 3; v++) for (let c = 0; c < at.itemSize; c++) arr[(n * 3 + v) * at.itemSize + c] = at.getComponent(f + v, c); });
        ng.setAttribute(name, new THREE.BufferAttribute(arr, at.itemSize, at.normalized));
      }
      tabs.geometry = ng;
    }
  }
  bakeGroup(truck, m => m.name.includes('_Wheel_') || m.name === 'SM_Key');
  // smooth the faceted tyres and celluloid lamps; 90-degree tread/lens edges stay crisp (crease 0.87 rad)
  truck.traverse(o => { if (o.isMesh && (o.material === kit.materials.M_Rubber || o.material === kit.materials.M_Celluloid)) o.geometry = toCreasedNormals(o.geometry, 0.87); });
  scene.add(truck);

  const houseTemplates = {
    A: template(names('SM_House_A')), B: template(names('SM_House_B')), C: template(names('SM_House_C')), D: template(names('SM_House_C')),
  };
  const houses = [];
  const houseItems = [];
  for (const h of HOUSES) {
    const g = houseTemplates[h.type].clone(true);
    // second dairy-style house becomes the bakery: same pressed body, its own printed sheet (Opus r10: same-name decoy)
    if (h.type === 'D') g.traverse(o => { if (o.isMesh && o.material === kit.materials.M_TinPrintHouseC) o.material = kit.materials.M_TinPrintHouseD; });
    g.position.set(h.x, 0, h.z); g.rotation.y = h.rot; g.updateMatrixWorld(true); houses.push(g);
    g.traverse(o => { if (o.isMesh) houseItems.push({ mesh: o, matrix: o.matrixWorld.clone() }); });
  }
  for (const m of bakeByMaterial(houseItems)) scene.add(m); // all houses: one mesh per tin material
  // All cab, cargo and shop artwork is in the UV atlases on the exported tin meshes:
  // no overlay decal planes are added here.

  bakeGroup(chest); chest.traverse(o => { o.castShadow = false; });
  const parcel = bakeGroup(template(names('SM_Parcel'))); parcel.scale.setScalar(0.82); parcel.position.set(0, 1.03, -0.48); truck.add(parcel);
  const hen = bakeGroup(template(names('SM_Hen'))); scene.add(hen);
  const top = bakeGroup(template(names('SM_Top'))); scene.add(top);
  const signPost = bakeGroup(template(names('SM_Sign'))); scene.add(signPost);

  // Repeated pressed-tin fences and trees are hardware-instanced as required by the LOW budget.
  function rawGeom(name) {
    const src = meshIndex.get(name), g = src.geometry.clone(); g.applyMatrix4(src.matrixWorld); return g;
  }
  function instancedPart(name, mats4) {
    const src = meshIndex.get(name); const im = new THREE.InstancedMesh(rawGeom(name), materialFor(src), mats4.length);
    mats4.forEach((m, i) => im.setMatrixAt(i, m)); im.castShadow = im.receiveShadow = true; scene.add(im); return im;
  }
  const fencePlacements = [
    [-7.25, 0, -0.55, Math.PI / 2], [5.45, 0, -4.25, 0], [6.95, 0, 2.75, Math.PI / 2], [-0.4, 0, 4.35, 0],
  ].map(([x, y, z, ry]) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1)));
  instancedPart('SM_Fence', fencePlacements);
  const treePlacements = [[-7.6, 0, 3.9, 0], [7.55, 0, -1.5, 0.7], [-2.8, 0, 0.2, -0.5]]
    .map(([x, y, z, ry]) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(1, 1, 1)));
  for (const n of ['SM_Tree_Stem', 'SM_Tree', 'SM_Tree_Tier']) instancedPart(n, treePlacements);

  // Active and upcoming delivery circles: printed-tin red rings lying on the play mat.
  const ringMat = new THREE.MeshBasicMaterial({ color: PALETTE.red });
  const nextMat = new THREE.MeshBasicMaterial({ color: PALETTE.mustard });
  function ring(radius, mat) {
    const m = new THREE.Mesh(new THREE.RingGeometry(radius - 0.09, radius, 48), mat);
    m.rotation.x = -Math.PI / 2; m.position.y = 0.018; scene.add(m); return m;
  }
  const activeRing = ring(DELIVERY_RADIUS, ringMat), nextRings = [ring(0.48, nextMat), ring(0.48, nextMat)];

  // Foreground toy-photography props ride just outside the lens axis: tea cup rim and a pencil.
  const fg = new THREE.Group(); camera.add(fg);
  let cupDrop = -1; const cupRay = new THREE.Vector3();
  const cup = new THREE.Group();
  const glazeMat = new THREE.MeshPhysicalMaterial({ color: PALETTE.green, roughness: 0.22, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.055, envMapIntensity: 0.9 });
  const innerMat = new THREE.MeshPhysicalMaterial({ color: PALETTE.cream, roughness: 0.28, metalness: 0, clearcoat: 0.85, clearcoatRoughness: 0.08, side: THREE.BackSide });
  const cupBody = new THREE.Mesh(new THREE.CylinderGeometry(0.335, 0.285, 0.56, 32, 1, true), glazeMat);
  const cupInner = new THREE.Mesh(new THREE.CylinderGeometry(0.305, 0.265, 0.51, 32, 1, true), innerMat);
  cupInner.position.y = 0.015;
  const lip = new THREE.Mesh(new THREE.TorusGeometry(0.318, 0.024, 8, 32), glazeMat);
  lip.rotation.x = Math.PI / 2; lip.position.y = 0.28;
  const innerRim = new THREE.Mesh(new THREE.TorusGeometry(0.286, 0.012, 8, 32), new THREE.MeshPhysicalMaterial({ color: PALETTE.cream, roughness: 0.24, clearcoat: 0.9, clearcoatRoughness: 0.07 }));
  innerRim.rotation.x = Math.PI / 2; innerRim.position.y = 0.275;
  const cupTea = new THREE.Mesh(new THREE.CircleGeometry(0.275, 32), new THREE.MeshBasicMaterial({ color: '#6f4a2d' }));
  cupTea.rotation.x = -Math.PI / 2; cupTea.position.y = 0.235;
  const coasterMat = new THREE.MeshPhysicalMaterial({ color: '#6b3f24', roughness: 0.48, clearcoat: 0.24, clearcoatRoughness: 0.24 });
  const coaster = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.43, 0.045, 32), coasterMat);
  coaster.position.y = -0.315;
  const coasterRim = new THREE.Mesh(new THREE.TorusGeometry(0.39, 0.018, 8, 32), coasterMat);
  coasterRim.rotation.x = Math.PI / 2; coasterRim.position.y = -0.288;
  cup.add(coaster, coasterRim, cupBody, cupInner, lip, innerRim, cupTea); bakeGroup(cup); cup.traverse(o => { o.castShadow = o.receiveShadow = false; });
  cup.position.set(2.18, -1.62, -4.0); cup.rotation.set(0.08, 0.15, -0.1); fg.add(cup);
  // a real pencil lying on the front wood rim (one mesh, vertex colours): body, sharpened wood, graphite
  const pencilParts = [
    [new THREE.CylinderGeometry(0.045, 0.045, 1.25, 6), '#d9a520'],
    [new THREE.CylinderGeometry(0.013, 0.045, 0.17, 6).translate(0, 0.71, 0), '#e2c290'],
    [new THREE.ConeGeometry(0.013, 0.04, 6).translate(0, 0.815, 0), '#2a2622'],
  ].map(([g, hex]) => { g = g.index ? g.toNonIndexed() : g; for (const a of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(a)) g.deleteAttribute(a);
    const col = new THREE.Color(hex), n = g.attributes.position.count, arr = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.toArray(arr, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); return g; });
  const pencil = new THREE.Mesh(mergeGeometries(pencilParts).rotateY(Math.PI / 6), new THREE.MeshPhysicalMaterial({ vertexColors: true, flatShading: true, roughness: 0.45, metalness: 0, clearcoat: 0.5, clearcoatRoughness: 0.2 }));
  pencil.rotation.set(0, 0.25, Math.PI / 2); pencil.position.set(-TABLE.x + 2.2, 0.045, TABLE.z - 0.06); pencil.castShadow = pencil.receiveShadow = true; scene.add(pencil);

  // small paper-square delivery burst, event-driven only (not part of deterministic physics).
  const burst = [];
  const burstMats = [PALETTE.red, PALETTE.mustard, PALETTE.cream].map(c => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
  for (let i = 0; i < 22; i++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.045), burstMats[i % 3]); p.visible = false; scene.add(p);
    burst.push({ p, v: new THREE.Vector3(), life: 0 });
  }
  function popBurst(x, z) {
    for (const [i, b] of burst.entries()) {
      b.p.visible = true; b.life = 0.75 + (i % 5) * 0.04; b.p.position.set(x, 0.45, z);
      const a = i * 2.399, sp = 0.7 + (i % 4) * 0.18;
      b.v.set(Math.cos(a) * sp, 1.5 + (i % 3) * 0.4, Math.sin(a) * sp);
    }
  }

  const audio = new TinAudio(seed);
  let game = createGame(seed);
  let input = { wind: false, steer: 0 }, startedOnce = false, sceneTime = 0, hitstop = 0, shake = 0, shakeV = 0;
  const camTarget = new THREE.Vector3(game.x, 0, game.z), camPos = new THREE.Vector3();
  const clamp01 = (v, a, b) => Math.max(a, Math.min(b, v));
  const keys = new Set();
  function firstInput() { audio.unlock(); }
  addEventListener('pointerdown', firstInput, { passive: true });
  addEventListener('keydown', e => {
    if (['Space', 'ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'KeyM'].includes(e.code)) e.preventDefault();
    firstInput();
    if (e.code === 'KeyM') setMute(audio.toggleMute());
    if (e.code === 'Enter' && game.phase === 'title') startFromTitle();
    else if ((e.code === 'Enter' || e.code === 'KeyR') && game.phase === 'result' && !e.repeat) { audio.play('ui_select', { bus: 'ui' }); resetRun(); startFromTitle(); }
    keys.add(e.code);
  });
  addEventListener('keyup', e => keys.delete(e.code));
  const touches = { left: false, right: false, key: false };
  function bindTouch(el, prop) {
    el.addEventListener('pointerdown', e => { e.preventDefault(); firstInput(); touches[prop] = true; el.setPointerCapture(e.pointerId); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(ev, () => touches[prop] = false);
  }
  bindTouch(dom.touchLeft, 'left'); bindTouch(dom.touchRight, 'right'); bindTouch(dom.touchKey, 'key');
  if (matchMedia('(pointer:coarse)').matches) document.body.classList.add('touch');
  function pollInput() {
    input.steer = ((keys.has('KeyD') || keys.has('ArrowRight') || touches.right) ? 1 : 0) - ((keys.has('KeyA') || keys.has('ArrowLeft') || touches.left) ? 1 : 0);
    input.wind = keys.has('Space') || touches.key;
    return input;
  }

  function setMute(m) { dom.muteBtn.classList.toggle('off', !!m); dom.muteBtn.textContent = m ? '音×' : '音'; }
  dom.muteBtn.addEventListener('click', () => { firstInput(); setMute(audio.toggleMute()); audio.play('ui_select', { bus: 'ui' }); });
  dom.startBtn.addEventListener('click', () => { firstInput(); audio.play('ui_select', { bus: 'ui' }); startFromTitle(); });
  dom.howBtn.addEventListener('click', () => { firstInput(); audio.play('ui_select', { bus: 'ui' }); dom.howScreen.classList.remove('hidden'); });
  dom.closeHow.addEventListener('click', () => { audio.play('ui_select', { bus: 'ui' }); dom.howScreen.classList.add('hidden'); });
  dom.againBtn.addEventListener('click', () => { audio.play('ui_select', { bus: 'ui' }); resetRun(); startFromTitle(); });
  dom.titleBtn.addEventListener('click', () => { audio.play('ui_select', { bus: 'ui' }); resetRun(); });

  function resetRun(nextSeed = seed) {
    cupDrop = -1;
    game = createGame(nextSeed); audio.resetSeed(nextSeed); drainEvents(game); sceneTime = 0; hitstop = 0; shake = 0; shakeV = 0;
    camTarget.set(game.x, 0, game.z); startedOnce = false;
    for (const b of burst) { b.life = 0; b.p.visible = false; }
    syncScreens(); updateHud();
  }
  function startFromTitle() {
    if (game.phase !== 'title') return;
    step(game, { start: true }, 0); handleEvents(drainEvents(game)); startedOnce = true; syncScreens();
  }
  function rankFor(d) { return d >= 10 ? '名人' : d >= 6 ? '町の配達便' : '見習い配達'; }
  function finishResult() {
    let best = 0;
    try { best = Math.max(Number(localStorage.getItem('buriki-best') || 0), game.score); localStorage.setItem('buriki-best', String(best)); } catch { best = game.score; }
    dom.resultDeliveries.textContent = game.deliveries; dom.resultPerfects.textContent = game.perfects; dom.resultFalls.textContent = game.falls;
    dom.resultScore.textContent = game.score; dom.bestScore.textContent = best; dom.rankLine.textContent = rankFor(game.deliveries);
  }
  function syncScreens() {
    dom.titleScreen.classList.toggle('hidden', game.phase !== 'title');
    dom.hud.classList.toggle('hidden', game.phase !== 'play');
    dom.resultScreen.classList.toggle('hidden', game.phase !== 'result');
    document.getElementById('touch')?.classList.toggle('hidden', game.phase !== 'play');
    if (game.phase === 'result') finishResult();
  }
  const requestName = h => ({ A: '八百屋', B: '文具店', C: '牛乳店', D: 'パン屋' })[h.type] || h.id;
  function updateHud() {
    const s = snapshot(game);
    dom.time.textContent = Math.ceil(s.timeLeft);
    dom.time.parentElement.classList.toggle('low', game.phase === 'play' && s.timeLeft <= 10);
    dom.count.textContent = s.deliveries;
    const nextRank = s.deliveries < 6 ? ['町の配達便', 6] : s.deliveries < 10 ? ['名人', 10] : null;
    if (nextRank) {
      dom.nextRank.textContent = '「' + nextRank[0] + '」まで あと';
      const em = document.createElement('em'); em.textContent = nextRank[1] - s.deliveries; dom.nextRank.appendChild(em);
    } else dom.nextRank.textContent = '名人！';
    const shownTurns = game.mode === 'winding' ? s.windTurns : s.keyTurns;
    dom.turns.textContent = shownTurns.toFixed(1);
    dom.windFill.style.width = Math.min(100, shownTurns / 8 * 100) + '%';
    const upcoming = s.upcoming.map(id => HOUSES.find(h => h.id === id));
    dom.requestNow.textContent = requestName(upcoming[0]);
    dom.requestNext.textContent = (upcoming[1].type === upcoming[0].type ? '次も ' : '次は ') + requestName(upcoming[1]);
    if (s.notice) {
      dom.eventCall.textContent = s.notice;
      dom.eventCall.classList.toggle('bad', s.notice === '落っこちた…' || s.notice === '巻きすぎ！');
      if (['deliver', 'perfect'].includes(s.lastEvent) && s.lastGain) {
        const sm = document.createElement('small'); sm.textContent = '+' + s.lastGain + (s.streak > 1 ? '　' + s.streak + 'れんぞく' : ''); dom.eventCall.appendChild(sm);
      }
      dom.eventCall.classList.remove('hidden');
    } else dom.eventCall.classList.add('hidden');
    dom.driveHelp.textContent = game.mode === 'winding' ? '離すと走る' : game.mode === 'running' ? 'A・Dで曲がる' : 'SPACE長押しでゼンマイを巻く';
    // delivery target rings also expose the next two requests in-world.
    const cur = upcoming[0]; activeRing.position.x = cur.tx; activeRing.position.z = cur.tz;
    const pulse = 1 + Math.sin(sceneTime * 5) * 0.035; activeRing.scale.setScalar(pulse);
    for (const [i, r] of nextRings.entries()) { const h = upcoming[i + 1]; r.position.x = h.tx; r.position.z = h.tz; }
    // off-screen goal pointer: edge-clamped printed tin tab (ray from screen centre to the target meets the inset screen rectangle)
    camera.updateMatrixWorld(); const tp = activeRing.position.clone().project(camera);
    const offscreen = Math.abs(tp.x) > 0.93 || Math.abs(tp.y) > 0.93;
    dom.targetArrow.classList.toggle('hidden', !(offscreen && game.phase === 'play' && !closeupPose && game.mode !== 'falling'));
    if (offscreen) {
      const port = camera.aspect < 0.9, W = innerWidth, H = innerHeight, ix = port ? 0.75 : 0.84;
      let k = Math.max(Math.abs(tp.x) / ix, tp.y > 0 ? tp.y / (port ? 0.60 : 0.80) : -tp.y / (port ? 0.22 : 0.55));
      let ax = (tp.x / k * 0.5 + 0.5) * W;
      // landscape top band sits between the HUD cards; under a card fall back to the lower inset (Opus r11 S1)
      if (!port && tp.y / k > 0.42 && (ax < 322 || ax > W - 186)) { k = Math.max(Math.abs(tp.x) / ix, tp.y / 0.42); ax = (tp.x / k * 0.5 + 0.5) * W; }
      dom.targetArrow.style.left = ax + 'px'; dom.targetArrow.style.top = (0.5 - tp.y / k * 0.5) * H + 'px';
      dom.targetArrow.style.visibility = s.notice && tp.y / k > 0.42 ? 'hidden' : '';
      dom.targetArrow.children[1].style.transform = 'rotate(' + (-Math.atan2(tp.y * H, tp.x * W)) + 'rad)';
      dom.targetName.textContent = requestName(cur);
    }
    signPost.position.set(cur.tx + 0.48, 0, cur.tz + 0.36); signPost.rotation.y = Math.PI / 4;
  }

  function handleEvents(events) {
    for (const e of events) {
      if (e.type === 'wind_tick') audio.playWindTick((e.half || 0) / 2);
      else if (e.type === 'wind_full') audio.play('wind_full', { gain: 0.62 });
      else if (e.type === 'overwind') { audio.play('overwind_slip', { gain: 0.8 }); shake = Math.max(shake, 0.42); hitstop = 0.07; }
      else if (e.type === 'release') { audio.play('release', { rate: 0.94 + (e.turns || 0) * 0.018, gain: 0.7 }); if (!e.slipped) { hitstop = Math.max(hitstop, 0.02 + (e.turns || 0) * 0.006); shakeV = Math.max(shakeV, 0.05 + (e.turns || 0) * 0.025); } }
      else if (e.type === 'teeter') { audio.play('bump', { gain: 0.4, rate: 1.32 }); shakeV = Math.max(shakeV, 0.22); hitstop = Math.max(hitstop, 0.06); }
      else if (e.type === 'bump') { audio.play('bump', { gain: 0.72, rate: 0.94 + ((game.bumps % 3) * 0.04) }); shake = Math.max(shake, 0.32); hitstop = 0.045; }
      else if (e.type === 'deliver' || e.type === 'perfect') { audio.play(e.type, { gain: 0.8, duck: true }); popBurst(game.x, game.z); shakeV = Math.max(shakeV, e.type === 'perfect' ? 0.3 : 0.18); hitstop = Math.max(hitstop, e.type === 'perfect' ? 0.09 : 0.06); }
      else if (e.type === 'fall') { audio.play('fall', { gain: 0.8, duck: true }); shake = Math.max(shake, 0.55); hitstop = 0.08; }
      else if (e.type === 'timeup') { audio.play('timeup', { gain: 0.8, duck: true }); syncScreens(); }
      else if (e.type === 'start') audio.update({ play: true });
    }
  }

  function updateWorld(dt) {
    sceneTime += dt;
    const s = snapshot(game);
    // fall: tip the nose over past the slab edge, then drop clear of the table (Opus r7 M1 fall-sinks-through-table)
    const falling = game.mode === 'falling', fp = falling ? 1 - game.fallTimer / 0.65 : 0;
    const ox = falling && Math.abs(s.x) > TABLE.x ? Math.sign(s.x) : 0, oz = falling && Math.abs(s.z) > TABLE.z ? Math.sign(s.z) : 0;
    const out = 0.6 + 0.5 * fp;
    truck.position.set(s.x + ox * out, falling ? -2.0 * fp * fp : 0, s.z + oz * out);
    truck.rotation.set(falling ? 0.3 + 0.9 * fp : 0, s.heading, 0, 'YXZ');
    const spin = s.keyTurns * Math.PI * 2;
    if (keyObj) keyObj.rotation.x = -spin;
    const roll = s.speed * dt / 0.17;
    for (const w of wheels) w.rotation.x += roll;
    hen.position.set(s.hen.x, 0, s.hen.z); hen.rotation.y = Math.sin(sceneTime * 0.8) * 0.7;
    hen.position.y = Math.abs(Math.sin(sceneTime * 8)) * 0.025;
    top.position.set(s.top.x, 0, s.top.z); top.rotation.y += dt * (5 + Math.sin(sceneTime) * 2);
    if (parcel) parcel.visible = game.mode !== 'falling';
    for (const b of burst) if (b.life > 0) {
      b.life -= dt; b.v.y -= 4.8 * dt; b.p.position.addScaledVector(b.v, dt); b.p.rotation.x += dt * 7; b.p.rotation.z += dt * 5;
      if (b.life <= 0) b.p.visible = false;
    }
    // fixed toy-photography chase composition; target smoothing is visual only.
    const limX = falling ? 10.4 : 8.35, limZ = falling ? 6.9 : 5.0; // follow the toy over the edge (Opus r8 S1)
    const desiredX = clamp01(truck.position.x, -limX, limX), desiredZ = clamp01(truck.position.z, -limZ, limZ);
    camTarget.x += (desiredX - camTarget.x) * Math.min(1, dt * 5.5);
    camTarget.z += (desiredZ - camTarget.z) * Math.min(1, dt * 5.5);
    camTarget.y = 0.12;
    shake = Math.max(0, shake - dt * 1.9);
    shakeV = Math.max(0, shakeV - dt * 2.6);
    const sh = shake * shake, sv = shakeV * shakeV;
    camPos.set(camTarget.x + 6.3 + Math.sin(sceneTime * 37) * sh * 0.12, 6.7 + Math.sin(sceneTime * 43) * sh * 0.08 + Math.sin(sceneTime * 47) * sv * 0.16, camTarget.z + 7.35 + Math.cos(sceneTime * 31) * sh * 0.12);
    camera.position.copy(camPos);
    camera.lookAt(camTarget.x, 0.05, camTarget.z - 0.25);
    if (closeupPose) {
      const f = new THREE.Vector3(Math.sin(s.heading), 0, Math.cos(s.heading));
      const r = new THREE.Vector3(f.z, 0, -f.x);
      camera.position.set(s.x, 0.82, s.z).addScaledVector(f, 1.45).addScaledVector(r, 0.95);
      camera.lookAt(s.x + f.x * 0.24, 0.50, s.z + f.z * 0.24);
    }
    const fgX = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 4 * camera.aspect;
    // ease the cup out of frame when the tabletop is not behind it (otherwise it floats over the tatami)
    camera.updateMatrixWorld(); cupRay.set(fgX * 0.76, -1.01, -4.0).applyMatrix4(camera.matrixWorld).sub(camera.position);
    const tHit = -camera.position.y / cupRay.y;
    const offT = Math.abs(camera.position.x + cupRay.x * tHit) > TABLE.x || Math.abs(camera.position.z + cupRay.z * tHit) > TABLE.z ? 1 : 0;
    cupDrop = cupDrop < 0 ? offT : cupDrop + (offT - cupDrop) * Math.min(1, dt * 5);
    cup.position.set(fgX * 0.76, -1.01 - cupDrop * 1.3, -4.0);
    // the shadow frustum rides with the view (tight texels = no blocky self-shadow on the tin; three.js DirectionalLightShadow docs)
    const sFocus = closeupPose ? truck.position : camTarget;
    key.target.position.copy(sFocus); key.position.set(sFocus.x - 5.5, 8.5, sFocus.z + 5.2); key.target.updateMatrixWorld(); key.updateMatrixWorld();
    if (key.shadow.camera.right !== (closeupPose ? 2.2 : 7.5)) { const e = closeupPose ? 2.2 : 7.5; key.shadow.camera.left = -e; key.shadow.camera.right = e; key.shadow.camera.top = e * 0.8; key.shadow.camera.bottom = -e * 0.8; key.shadow.camera.updateProjectionMatrix(); }
    fg.visible = camera.aspect > 0.9; // portrait: foreground props would sit on the touch buttons
    audio.update({ running: game.mode === 'running', speed: s.speed, play: true });
  }
  function renderFrame() {
    renderer.info.reset();
    renderer.shadowMap.autoUpdate = false;
    renderer.shadowMap.needsUpdate = true;
    if (quality.tier === 'high' && composer) {
      const focusPoint = closeupPose ? truck.position : camTarget;
      bokehPass.uniforms.focus.value = camera.position.distanceTo(focusPoint);
      composer.render();
    } else renderer.render(scene, camera);
  }

  window.__game = { renderer, scene, camera, ready: true, glbNamed: [...meshIndex.keys()].filter(n => n.startsWith('SM_')).length, get calls() { return renderer.info.render.calls }, get triangles() { return renderer.info.render.triangles }, quality };
  window.__qa = {
    setSeed(s) { resetRun(Math.max(1, s | 0)); return snapshot(game); },
    async setState(name) {
      cupDrop = -1;
      closeupPose = name === 'closeup';
      installState(game, closeupPose ? 'play' : name); handleEvents(drainEvents(game)); syncScreens(); camTarget.set(clamp01(game.x, -8.35, 8.35), 0.12, clamp01(game.z, -5, 5)); updateWorld(1 / 60); if (game.mode === 'falling') { camTarget.set(clamp01(truck.position.x, -10.4, 10.4), 0.12, clamp01(truck.position.z, -6.9, 6.9)); cupDrop = -1; updateWorld(0); } updateHud(); renderFrame();
      return snapshot(game);
    },
    setPausedForScreenshot(v) { pausedForShot = !!v; },
    capturePixels() {
      renderFrame();
      const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const p = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p);
      const step = Math.max(4, Math.floor(w * h / 24000));
      let sum = 0, sq = 0, colored = 0, bright = 0, maxLum = 0, n = 0;
      for (let pi = 0; pi < w * h; pi += step) {
        const i = pi * 4, lum = (p[i] + p[i + 1] + p[i + 2]) / 3; n++;
        sum += lum; sq += lum * lum; maxLum = Math.max(maxLum, lum); if (lum > 205) bright++;
        if (Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2]) > 18) colored++;
      }
      const mean = sum / n;
      return { mean, stddev: Math.sqrt(Math.max(0, sq / n - mean * mean)), colored: colored / n, bright: bright / n, maxLum, width: gl.drawingBufferWidth, height: gl.drawingBufferHeight };
    },
    snapshot() { return { ...snapshot(game), muted: audio.muted, inputWind: !!input.wind, keys: [...keys], availableSounds: audio.available.length, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, quality: quality.tier }; },
    metrics() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, quality: quality.tier, dpr: renderer.getPixelRatio() }; },
    look() { return true; },
  };

  let pausedForShot = false, closeupPose = false, last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    const rawDt = Math.min(0.05, (now - last) / 1000 || 1 / 60); last = now;
    if (!pausedForShot) {
      if (hitstop > 0) hitstop -= rawDt;
      else step(game, BOT ? makeBotFrame() : pollInput(), rawDt);
      handleEvents(drainEvents(game));
    }
    updateWorld(rawDt); updateHud(); syncScreens(); renderFrame();
    if (quality.auto) {
      quality.acc += rawDt; quality.frames++;
      if (quality.frames >= 90) {
        const avg = quality.acc / quality.frames * 1000;
        if (quality.tier === 'high' && avg > 18.5) { quality.tier = 'low'; applyQuality(); }
        quality.frames = 0; quality.acc = 0;
      }
    }
  }
  const bot = makeCompetentBot();
  function makeBotFrame() { return bot(game); }

  function installRecorder() {
    const dt = 1 / REC; let started = false, filmed = 0, i = 0, frameNo = 0; const recLog = [];
    window.__rec = {
      begin() {
        resetRun(seed); frameNo = 0; audio.now = () => frameNo / REC; audio.log = null; // virtual time = frame index (dry runs film nothing)
        return { frames: Math.ceil((SESSION_SECONDS + 3) * REC), filmed: 0, fps: REC };
      },
      start() { recLog.length = 0; audio.log = recLog; startFromTitle(); started = true; },
      get audioLog() { return recLog; },
      step(capture = true) {
        if (started && game.phase !== 'result') {
          if (hitstop > 0) hitstop -= dt; else step(game, bot(game), dt);
          handleEvents(drainEvents(game)); i++;
        }
        updateWorld(dt); updateHud(); syncScreens();
        for (const a of document.getAnimations()) { a.pause(); a.currentTime = (a.__rt = (a.__rt ?? 0) + 1000 * dt); }
        if (capture) { renderFrame(); filmed++; }
        frameNo++;
        return { film: true, state: game.phase, phase: game.phase, filmed, i, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
      },
    };
  }

  // initial visibility and URL state hook
  syncScreens(); updateWorld(1 / 60); updateHud(); renderFrame();
  const wanted = qs.get('state');
  if (wanted) await window.__qa.setState(wanted);
  if (REC) installRecorder(); else requestAnimationFrame(frame);
}
boot().catch(fail);
