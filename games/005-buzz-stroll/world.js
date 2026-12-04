// world.js — the park plaza. Art direction (see knowledge/visual/anime-cel-character-painted-world.md):
//  * crisp outlined cel character (MToon) on a SOFTER, lineless, less-saturated world
//    (paintingproguide "painted background, cel character"; visualsandbox gouache background).
//  * one warm sun for everything, cool blue-violet shadow/ambient (CLIP STUDIO TIPS, Norpiova).
//  * foliage as massed puffs with spherical normals (Inasa Fujio stylized tree / The Witness;
//    nicksonthc ghibli toon "puff normals" mix 0.6–0.8) so each canopy shades as one volume.
//  * gradients only for sky/atmosphere; flat 3-band toon ramp everywhere else.
// Performance (knowledge/visual/threejs-performance.md): static props merged per material,
// repeated props instanced, shared materials, one shadow-casting light, matrixAutoUpdate off.
import * as THREE from 'three';
import { mergeGeometries } from '../../shared/vendor/addons/utils/BufferGeometryUtils.js';
import { LEVEL, ARENA_R } from './game-core.js';

export const PALETTE = {
  ink: '#2b2530', cream: '#f7efdf', mint: '#7fd6c2', mintDeep: '#3fae98', pink: '#f59ab8', pinkDeep: '#e2668f',
  grassA: '#a9c48a', grassB: '#8fae76', grassC: '#c4d397', stone: '#e8dcc4', stoneDark: '#cdbd9f',
  leafA: '#8aae7c', leafB: '#a8c47e', leafWarm: '#d6d68a', trunk: '#8a6a55', brick: '#c98f74',
  skyTop: '#8fb8e0', skyMid: '#cfe0ea', horizon: '#f6dcc0', sun: '#fff0d8', shadow: '#9aa6d6',
};

let rampTex = null;
export function toonRamp() {
  if (rampTex) return rampTex;
  // 3 bands: shadow / mid / lit. Nearest filtering keeps the edges hard (three.js MeshToonMaterial docs).
  const data = new Uint8Array([110, 110, 110, 255, 190, 190, 190, 255, 255, 255, 255, 255]);
  rampTex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  rampTex.minFilter = rampTex.magFilter = THREE.NearestFilter;
  rampTex.needsUpdate = true;
  return rampTex;
}
export function toonMat(opts = {}) {
  return new THREE.MeshToonMaterial({ gradientMap: toonRamp(), ...opts });
}

const C = new THREE.Color();
function paint(geo, color, jitter = 0, rng = Math.random) {
  const n = geo.attributes.position.count, arr = new Float32Array(n * 3);
  C.set(color);
  for (let i = 0; i < n; i++) {
    const j = jitter ? (rng() - 0.5) * jitter : 0;
    arr[i * 3] = C.r + j; arr[i * 3 + 1] = C.g + j; arr[i * 3 + 2] = C.b + j;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
function place(geo, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1) {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0)), new THREE.Vector3(sx, sy, sz));
  geo.applyMatrix4(m); return geo;
}
function clean(geo) { // make attribute sets uniform for mergeGeometries
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}
function seeded(s) { let a = s >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function staticMesh(geo, mat, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast; m.receiveShadow = receive; m.matrixAutoUpdate = false; m.updateMatrix();
  return m;
}

/** Puffy canopy: several blobs merged, normals bent toward the canopy centre (mix 0.8). */
function canopy(rng, cx, cy, cz, size) {
  const parts = [];
  const n = 5 + Math.floor(rng() * 3);
  for (let i = 0; i < n; i++) {
    const a = rng() * Math.PI * 2, r = size * (0.35 + rng() * 0.45);
    const s = size * (0.55 + rng() * 0.35);
    const g = new THREE.IcosahedronGeometry(1, 2);
    place(g, cx + Math.cos(a) * r, cy + (rng() - 0.3) * size * 0.6, cz + Math.sin(a) * r, 0, s, s * 0.85, s);
    parts.push(clean(g));
  }
  const top = new THREE.IcosahedronGeometry(1, 2); place(top, cx, cy + size * 0.55, cz, 0, size * 0.75, size * 0.65, size * 0.75); parts.push(clean(top));
  const geo = mergeGeometries(parts);
  const pos = geo.attributes.position, nor = geo.attributes.normal, col = new Float32Array(pos.count * 3);
  const ctr = new THREE.Vector3(cx, cy + size * 0.2, cz), v = new THREE.Vector3(), nn = new THREE.Vector3();
  const cA = new THREE.Color(PALETTE.leafA), cB = new THREE.Color(PALETTE.leafB), cW = new THREE.Color(PALETTE.leafWarm), tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i); nn.fromBufferAttribute(nor, i);
    const sph = v.clone().sub(ctr).normalize();
    nn.lerp(sph, 0.8).normalize(); nor.setXYZ(i, nn.x, nn.y, nn.z);
    // painterly colour: cooler at the bottom, warm sun-side top
    const up = THREE.MathUtils.clamp((v.y - (cy - size * 0.6)) / (size * 1.8), 0, 1);
    tmp.copy(cA).lerp(cB, up);
    if (sph.y > 0.35 && sph.x > -0.2) tmp.lerp(cW, 0.35 * sph.y);
    col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export function buildWorld(scene) {
  const rng = seeded(7);
  const out = { animated: [] };
  const vc = toonMat({ vertexColors: true });

  // ---- sky dome: vertical gradient + soft sun glow (gradients only in the atmosphere) ----
  const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 24, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(PALETTE.skyTop) }, mid: { value: new THREE.Color(PALETTE.skyMid) }, hor: { value: new THREE.Color(PALETTE.horizon) }, sunDir: { value: new THREE.Vector3(0.55, 0.32, -0.77).normalize() } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top, mid, hor, sunDir; varying vec3 vP;
      void main(){ float h = clamp(vP.y, -0.2, 1.0);
        vec3 c = mix(hor, mid, smoothstep(0.0, 0.18, h)); c = mix(c, top, smoothstep(0.18, 0.75, h));
        float s = max(dot(normalize(vP), sunDir), 0.0); c += vec3(1.0,0.86,0.66) * pow(s, 24.0) * 0.35;
        gl_FragColor = vec4(c, 1.0); }`,
  }));
  sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky); out.sky = sky;

  // ---- flat painted clouds (unlit, cream, a few big masses) ----
  {
    const parts = [];
    for (let i = 0; i < 7; i++) {
      const a = i / 7 * Math.PI * 2 + rng(), r = 85, y = 16 + rng() * 14;
      for (let k = 0; k < 4; k++) {
        const g = new THREE.SphereGeometry(1, 10, 6);
        place(g, Math.cos(a) * r + (k - 1.5) * 5, y + Math.sin(k * 2.1) * 1.5, Math.sin(a) * r, 0, 6 + rng() * 4, 2.2 + rng(), 4);
        paint(g, k % 2 ? '#fbf2e6' : '#f4e6d8'); parts.push(clean(g));
      }
    }
    const m = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    m.matrixAutoUpdate = false; scene.add(m);
  }

  // ---- ground: grass with painted patches, stone plaza and a ring path ----
  {
    const g = new THREE.RingGeometry(0.001, 60, 96, 48); g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
    const a = new THREE.Color(PALETTE.grassA), b = new THREE.Color(PALETTE.grassB), c = new THREE.Color(PALETTE.grassC), t = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const n = Math.sin(x * 0.35 + Math.sin(z * 0.21) * 2) * Math.cos(z * 0.29 - x * 0.12);
      t.copy(a).lerp(n > 0.25 ? c : b, Math.min(1, Math.abs(n) * 1.2));
      col[i * 3] = t.r; col[i * 3 + 1] = t.g; col[i * 3 + 2] = t.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // finer rings so the vertex patches read
    scene.add(staticMesh(g, vc, { cast: false }));
    const plaza = new THREE.CircleGeometry(4.6, 48); plaza.rotateX(-Math.PI / 2); plaza.translate(0, 0.012, 0);
    const ring = new THREE.RingGeometry(9.0, 10.6, 72, 1); ring.rotateX(-Math.PI / 2); ring.translate(0, 0.01, 0);
    const paths = [];
    for (let i = 0; i < 4; i++) { const p = new THREE.PlaneGeometry(1.6, 5.4); p.rotateX(-Math.PI / 2); p.translate(0, 0.011, 6.9); p.rotateY(i * Math.PI / 2 + 0.4); paths.push(clean(paint(p, PALETTE.stone))); }
    // paving stones = slightly darker flecks
    const flecks = [];
    for (let i = 0; i < 70; i++) { const a2 = rng() * Math.PI * 2, r2 = 9.1 + rng() * 1.4; const p = new THREE.CircleGeometry(0.16 + rng() * 0.12, 6); p.rotateX(-Math.PI / 2); p.translate(Math.cos(a2) * r2, 0.014, Math.sin(a2) * r2); flecks.push(clean(paint(p, PALETTE.stoneDark))); }
    const stone = mergeGeometries([clean(paint(plaza, PALETTE.stone)), clean(paint(ring, PALETTE.stone)), ...paths, ...flecks]);
    scene.add(staticMesh(stone, vc, { cast: false }));
  }

  // ---- fountain + flower beds + benches + lamps (merged into one vertex-coloured mesh) ----
  {
    const parts = [];
    const add = (g, col) => parts.push(clean(paint(g, col)));
    const f = LEVEL.solids.find(s => s.name === 'fountain');
    add(place(new THREE.CylinderGeometry(f.r, f.r + 0.12, f.h, 40), 0, f.h / 2, 0), PALETTE.stone);
    add(new THREE.TorusGeometry(f.r - 0.1, 0.13, 8, 40).rotateX(Math.PI / 2).translate(0, f.h, 0), PALETTE.stoneDark);
    add(place(new THREE.CylinderGeometry(0.45, 0.6, 1.5, 16), 0, 1.3, 0), PALETTE.stone);
    add(place(new THREE.CylinderGeometry(1.0, 0.7, 0.25, 24), 0, 2.1, 0), PALETTE.stone);
    for (const s of LEVEL.solids.filter(s => s.name.startsWith('bed'))) {
      add(place(new THREE.CylinderGeometry(s.r, s.r + 0.05, s.h, 28), s.x, s.h / 2, s.z), PALETTE.brick);
      add(place(new THREE.CylinderGeometry(s.r - 0.12, s.r - 0.12, 0.06, 28), s.x, s.h + 0.01, s.z), '#7a5b48');
    }
    for (const s of LEVEL.solids.filter(s => s.name.startsWith('bench'))) {
      const ry = Math.atan2(-s.x, -s.z);
      for (const [x, y, z, w, h, d, c] of [[0, 0.42, 0, 1.6, 0.08, 0.5, '#b07a58'], [0, 0.72, -0.24, 1.6, 0.34, 0.06, '#b07a58'], [-0.65, 0.2, 0, 0.08, 0.4, 0.45, PALETTE.ink], [0.65, 0.2, 0, 0.08, 0.4, 0.45, PALETTE.ink]]) {
        const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); g.rotateY(ry); g.translate(s.x, 0, s.z); add(g, c);
      }
    }
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2 + 0.25, x = Math.cos(a) * 11.4, z = Math.sin(a) * 11.4;
      add(place(new THREE.CylinderGeometry(0.06, 0.09, 2.8, 8), x, 1.4, z), PALETTE.ink);
      add(place(new THREE.SphereGeometry(0.26, 12, 8), x, 2.9, z), '#fff3cf');
    }
    scene.add(staticMesh(mergeGeometries(parts), vc));
  }

  // ---- water disk (flat mint-blue, slightly animated colour) ----
  {
    const w = new THREE.Mesh(new THREE.CircleGeometry(2.15, 40), new THREE.MeshBasicMaterial({ color: '#9fd8d8' }));
    const spray = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.1, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#cdeff0', transparent: true, opacity: 0.55, depthWrite: false }));
    spray.position.y = 2.75; spray.rotation.x = Math.PI; spray.matrixAutoUpdate = false; spray.updateMatrix(); scene.add(spray);
    w.rotation.x = -Math.PI / 2; w.position.y = 0.56; w.matrixAutoUpdate = false; w.updateMatrix(); scene.add(w);
  }

  // ---- trees (all canopies one mesh, all trunks one mesh) ----
  {
    const leaves = [], trunks = [];
    const spots = LEVEL.solids.filter(s => s.name.startsWith('tree')).map(s => [s.x, s.z, 1.5]);
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2 + rng() * 0.2, r = ARENA_R + 1.5 + rng() * 3; spots.push([Math.cos(a) * r, Math.sin(a) * r, 1.4 + rng() * 0.8]); }
    for (let i = 0; i < 18; i++) { const a = rng() * Math.PI * 2, r = 25 + rng() * 14; spots.push([Math.cos(a) * r, Math.sin(a) * r, 2 + rng() * 1.2]); }
    // low bushes = massed foliage at ground level (gouache bg: foliage as masses, not leaves)
    for (let i = 0; i < 22; i++) { const a = i / 22 * Math.PI * 2 + rng() * 0.15, r = ARENA_R + 0.9 + rng() * 0.6; leaves.push(canopy(rng, Math.cos(a) * r, 0.35, Math.sin(a) * r, 0.75 + rng() * 0.35)); }
    for (const b of LEVEL.solids.filter(s => s.name.startsWith('bench'))) { const a = Math.atan2(b.z, b.x); leaves.push(canopy(rng, b.x + Math.cos(a) * 1.3, 0.3, b.z + Math.sin(a) * 1.3, 0.6)); }
    for (const [x, z, s] of spots) {
      const h = 1.6 * s;
      trunks.push(clean(paint(place(new THREE.CylinderGeometry(0.16 * s, 0.24 * s, h, 7), x, h / 2, z), PALETTE.trunk)));
      leaves.push(canopy(rng, x, h + s * 0.9, z, s * 1.25));
    }
    scene.add(staticMesh(mergeGeometries(trunks), vc));
    scene.add(staticMesh(mergeGeometries(leaves), vc));
  }

  // ---- low hedge ring + fence posts (instanced) ----
  {
    const N = 64;
    const post = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 0.7, 0.12), toonMat({ color: PALETTE.cream }), N);
    const m = new THREE.Matrix4();
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2; m.makeTranslation(Math.cos(a) * ARENA_R, 0.35, Math.sin(a) * ARENA_R); post.setMatrixAt(i, m); }
    post.castShadow = true; post.receiveShadow = true; post.matrixAutoUpdate = false; scene.add(post);
    const rail = new THREE.Mesh(new THREE.TorusGeometry(ARENA_R, 0.05, 6, 128), toonMat({ color: PALETTE.cream }));
    rail.rotation.x = Math.PI / 2; rail.position.y = 0.58; rail.matrixAutoUpdate = false; rail.updateMatrix(); scene.add(rail);
  }

  // ---- flowers: instanced tiny blossoms on beds and along the path ----
  {
    const N = 260;
    const fl = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.13, 0.05, 0.05, 5), toonMat({ color: '#ffffff' }), N);
    const m = new THREE.Matrix4(), cols = [new THREE.Color('#f7a6c0'), new THREE.Color('#fff4e0'), new THREE.Color('#f9d56e'), new THREE.Color('#c9b6ec')];
    const beds = LEVEL.solids.filter(s => s.name.startsWith('bed'));
    for (let i = 0; i < N; i++) {
      let x, y, z;
      if (i < 150) { const b = beds[i % beds.length], a = rng() * Math.PI * 2, r = Math.sqrt(rng()) * (b.r - 0.25); x = b.x + Math.cos(a) * r; z = b.z + Math.sin(a) * r; y = b.h + 0.1; }
      else { const a = rng() * Math.PI * 2, r = 11.2 + rng() * 3.2; x = Math.cos(a) * r; z = Math.sin(a) * r; y = 0.08; }
      const s = 0.7 + rng() * 0.8; m.makeRotationY(rng() * 6.28).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z); fl.setMatrixAt(i, m); fl.setColorAt(i, cols[Math.floor(rng() * cols.length)]);
    }
    fl.matrixAutoUpdate = false; scene.add(fl);
  }

  // ---- distant town silhouettes (low saturation, carried by fog) ----
  {
    const parts = [];
    for (let i = 0; i < 26; i++) {
      const a = i / 26 * Math.PI * 2 + rng() * 0.1, r = 46 + rng() * 10, w = 3 + rng() * 3, h = 3 + rng() * 7;
      const b = new THREE.BoxGeometry(w, h, w * 0.8); place(b, Math.cos(a) * r, h / 2, Math.sin(a) * r, -a);
      parts.push(clean(paint(b, i % 3 ? '#d9c7c0' : '#c8c6d8')));
      const roof = new THREE.ConeGeometry(w * 0.75, 1.6, 4); place(roof, Math.cos(a) * r, h + 0.8, Math.sin(a) * r, -a + Math.PI / 4);
      parts.push(clean(paint(roof, i % 2 ? '#c98f8a' : '#8fa3b8')));
    }
    scene.add(staticMesh(mergeGeometries(parts), vc, { cast: false, receive: false }));
  }
  return out;
}

/** Heart geometry (extruded, bevelled) centred at the origin, ~0.5 m tall. */
export function heartGeometry() {
  const s = new THREE.Shape();
  s.moveTo(0, -0.5);
  s.bezierCurveTo(-0.15, -0.35, -0.55, -0.12, -0.5, 0.18);
  s.bezierCurveTo(-0.46, 0.45, -0.12, 0.5, 0, 0.26);
  s.bezierCurveTo(0.12, 0.5, 0.46, 0.45, 0.5, 0.18);
  s.bezierCurveTo(0.55, -0.12, 0.15, -0.35, 0, -0.5);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 3, curveSegments: 10 });
  g.translate(0, 0, -0.07); g.scale(0.62, 0.62, 0.62); g.computeVertexNormals();
  return g;
}

/** 炎上くん: a cute flame blob with eyes. Vertex-coloured, one geometry, instanced. */
export function flameGeometry() {
  const parts = [];
  const body = new THREE.SphereGeometry(0.42, 16, 12); body.scale(1, 0.9, 1); body.translate(0, 0.42, 0); parts.push(clean(paint(body, '#ff8a4c')));
  const tip = new THREE.ConeGeometry(0.34, 0.75, 16); tip.translate(0, 0.98, 0); parts.push(clean(paint(tip, '#ffb04a')));
  const tip2 = new THREE.ConeGeometry(0.16, 0.42, 10); tip2.translate(0.22, 0.86, 0.05); tip2.rotateZ(-0.1); parts.push(clean(paint(tip2, '#ffd36a')));
  for (const sx of [-0.13, 0.13]) { const e = new THREE.SphereGeometry(0.075, 10, 8); e.scale(0.8, 1.3, 0.6); e.translate(sx * 1.1, 0.5, 0.39); parts.push(clean(paint(e, '#2b2530'))); }
  const brow = new THREE.BoxGeometry(0.34, 0.035, 0.03); brow.rotateZ(0); brow.translate(0, 0.66, 0.37); parts.push(clean(paint(brow, '#2b2530')));
  return mergeGeometries(parts);
}
