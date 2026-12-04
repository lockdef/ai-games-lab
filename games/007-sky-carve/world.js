// world.js — the high-fidelity clifftop circuit for 「ミルフィ・スカイカービング」.
// Look (knowledge/visual/high-fidelity-threejs-pbr.md):
//  * PBR everywhere except Milfy: MeshStandard/Physical with albedo + normal + packed ORM (AO/rough/metal), lit by a
//    Poly Haven HDRI through PMREM (three.js docs; Three.js Journey "Realistic render"; iodiot "Models, light and shadows").
//  * all textures were painted / graded in Krita through kritapilot from Poly Haven CC0 scans (007-tex scripts), then
//    shipped as KTX2: ETC1S for colour, UASTC+Zstd for normal/ORM (Khronos KTX artist guide; Don McCurdy "web texture formats").
//  * colour maps tagged SRGBColorSpace, data maps NoColorSpace (three.js colour management manual).
//  * terrain: one material blending grass / sand / cliff by height and slope (Genshin GDC 2021: custom terrain tinting
//    instead of many layers), stylised soft trees (Genshin: leaf specular and shadows softened).
//  * circuit dressing (trackside.js) and landmarks / horizon (landmarks.js) are flat-coloured and baked into a few
//    merged meshes (props.js); see look/opus-visual-review.md for the reference comparison behind them.
import * as THREE from 'three';
import { KTX2Loader } from '../../shared/vendor/addons/loaders/KTX2Loader.js';
import { RGBELoader } from '../../shared/vendor/addons/loaders/RGBELoader.js';
import { RULES, sample, toWorld } from './game-core.js';
import { mergeVertices } from '../../shared/vendor/addons/utils/BufferGeometryUtils.js';
import { Batch, UVBatch, isBlocked } from './props.js';
import { buildTrackside, markStartZone } from './trackside.js';
import { planLandmarks, buildLandmarks } from './landmarks.js';

const TEX = new URL('./tex/', import.meta.url).href;
// no neon: one warm white for lights, gold for rings, one orange accent (matches the barrier chevrons)
export const PALETTE = { fog: '#a9c8e4', glow: '#ffe6b8', accent: '#ff7a2a', gold: '#ffc933' };
// roadside billboards [s, side (+ = left)]; trackside.js keeps flags, boards and palms clear of them
const BILLBOARDS = [[150, 1], [330, -1], [520, 1], [700, -1], [905, 1], [1060, -1]];

let ktx2 = null;
export function initLoaders(renderer) {
  ktx2 = new KTX2Loader().setTranscoderPath(new URL('../../shared/vendor/addons/libs/basis/', import.meta.url).href).detectSupport(renderer);
  return ktx2;
}
async function tex(name, { srgb = false, repeat = [1, 1], aniso = 8 } = {}) {
  let t, err;
  for (let i = 0; i < 3 && !t; i++) { try { t = await ktx2.loadAsync(TEX + name + '.ktx2'); } catch (e) { err = e; await new Promise(r => setTimeout(r, 300 * (i + 1))); } }
  if (!t) throw new Error('texture ' + name + ': ' + (err?.message || err));
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat[0], -repeat[1]); t.anisotropy = aniso; // KTX2 rows are top-first and compressed textures can't flipY
  return t;
}
export async function loadSky(renderer) {
  let hdr; for (let i = 0; i < 3 && !hdr; i++) { try { hdr = await new RGBELoader().loadAsync(TEX + 'sky_2k.hdr'); } catch (e) { if (i === 2) throw e; await new Promise(r => setTimeout(r, 400)); } }
  hdr.mapping = THREE.EquirectangularReflectionMapping;
  // the sun = brightest texel of the HDRI, so the shadow-casting light matches the sky (three.js forum advice for IBL + sun)
  const { width: w, height: h, data } = hdr.image; let best = -1, bi = 0;
  const half = data instanceof Uint16Array, get = i => half ? THREE.DataUtils.fromHalfFloat(data[i]) : data[i];
  for (let y = 0; y < h / 2; y += 2) for (let x = 0; x < w; x += 2) { const i = (y * w + x) * 4, l = get(i) * 0.2126 + get(i + 1) * 0.7152 + get(i + 2) * 0.0722; if (l > best) { best = l; bi = y * w + x; } }
  // three's equirectUv: u = atan(z, x)/2π + 0.5, v = asin(y)/π + 0.5, and RGBELoader flips Y (row 0 = top = v 1)
  const u = (bi % w) / w, v = 1 - Math.floor(bi / w) / h;
  const a = (u - 0.5) * 2 * Math.PI, el = (v - 0.5) * Math.PI;
  const sunDir = new THREE.Vector3(Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)).normalize();
  const pm = new THREE.PMREMGenerator(renderer); const env = pm.fromEquirectangular(hdr).texture; pm.dispose();
  return { hdr, env, sunDir };
}

// ------------------------------------------------------------------ terrain height (island + cliffs)
const ISLAND_C = [5, -95];
function hash(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, z) { const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi, u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1); return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v; }
function fbm(x, z) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < 5; i++) { s += a * vnoise(x * f, z * f); f *= 2.03; a *= 0.5; } return s; }
export function terrainHeight(x, z) {
  const dx = (x - ISLAND_C[0]) / 300, dz = (z - ISLAND_C[1]) / 205; const r = Math.hypot(dx, dz) + (fbm(x * 0.012, z * 0.012) - 0.5) * 0.35;
  const plateau = 7.5 + fbm(x * 0.02 + 9, z * 0.02) * 4;
  const cliff = 1 - THREE.MathUtils.smoothstep(r, 0.86, 0.95);      // steep cliff band
  const beach = 1 - THREE.MathUtils.smoothstep(r, 0.95, 1.12);
  return plateau * cliff + 1.2 * beach * (1 - cliff) - 4 * THREE.MathUtils.smoothstep(r, 1.1, 1.4);
}

function terrainMaterial(maps) {
  const m = new THREE.MeshStandardMaterial({ map: maps.grassA, normalMap: maps.grassN, roughnessMap: maps.grassO, aoMap: null, roughness: 1, metalness: 0, normalScale: new THREE.Vector2(0.8, 0.8) });
  m.onBeforeCompile = sh => {
    sh.uniforms.sandMap = { value: maps.sandA }; sh.uniforms.cliffMap = { value: maps.cliffA };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed,1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D sandMap; uniform sampler2D cliffMap; varying vec3 vWP; varying vec3 vWN;
float thash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float tnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(thash(i), thash(i+vec2(1,0)), f.x), mix(thash(i+vec2(0,1)), thash(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `
        vec2 tuv = vec2(vWP.x, -vWP.z) / 18.0;
        vec3 gC = texture2D(map, tuv).rgb;
        vec3 gF = texture2D(map, tuv * 0.21 + 0.37).rgb;              // second scale breaks tiling
        // macro colour variation (Ghost of Tsushima GDC 2021 grass talk / Genshin terrain tinting: low-frequency noise
        // drives the tint so large fields read as patches of lush, dry and shaded grass, not one flat swatch)
        float m1 = tnoise(vWP.xz / 140.0), m2 = tnoise(vWP.xz / 38.0 + 11.7), m3 = tnoise(vWP.xz / 9.0 + 3.1);
        vec3 tLush = vec3(0.42, 0.80, 0.30), tDry = vec3(0.86, 0.84, 0.40), tDeep = vec3(0.28, 0.58, 0.30);
        vec3 tint = mix(tLush, tDry, smoothstep(0.42, 0.78, m1));
        tint = mix(tint, tDeep, smoothstep(0.5, 0.85, m2) * 0.7);
        tint *= 0.9 + 0.2 * m3;
        vec3 grass = mix(gC, gF, 0.35) * tint;
        vec3 sand = texture2D(sandMap, tuv * 1.3).rgb;
        vec3 cl = mix(texture2D(cliffMap, vWP.xy / 14.0).rgb, texture2D(cliffMap, vWP.zy / 14.0).rgb, abs(vWN.x));
        float slope = 1.0 - clamp(vWN.y, 0.0, 1.0);
        float wSand = 1.0 - smoothstep(1.4, 2.6, vWP.y);
        float wCliff = smoothstep(0.28, 0.5, slope);
        vec3 albedo = mix(mix(grass, sand, wSand), cl, wCliff);
        diffuseColor.rgb *= albedo;`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(0.92, 0.82, smoothstep(0.28,0.5,1.0-clamp(vWN.y,0.0,1.0)));`)
      .replace('#include <normal_fragment_maps>', `
        vec3 mapN = texture2D( normalMap, vWP.xz / 18.0 ).xyz * 2.0 - 1.0; mapN.xy *= normalScale;
        normal = normalize( tbn * mapN );`.replace('tbn', 'getTangentFrame( - vViewPosition, normal, vWP.xz / 18.0 )'));
  };
  return m;
}

export async function buildWorld(scene, track, tier) {
  const aniso = tier.aniso;
  const [trackA, trackN, trackO, barA, barN, barO, grassA, grassN, grassO, sandA, cliffA, cliffN, boardA, billS, billR, waterN] = await Promise.all([
    tex('track_albedo', { srgb: true, aniso }), tex('track_normal', { aniso }), tex('track_orm', { aniso }),
    tex('barrier_albedo', { srgb: true, aniso }), tex('barrier_normal', { aniso }), tex('barrier_orm', { aniso }),
    tex('grass_albedo', { srgb: true, aniso }), tex('grass_normal', { aniso }), tex('grass_orm', { aniso }),
    tex('sand_albedo', { srgb: true, aniso }), tex('cliff_albedo', { srgb: true, aniso }), tex('cliff_normal', { aniso }),
    tex('board_albedo', { srgb: true, aniso }), tex('bill_soda', { srgb: true, aniso }), tex('bill_race', { srgb: true, aniso }),
    tex('water_normal', { repeat: [60, 60] }),
  ]);
  const out = { group: new THREE.Group(), update: null };
  scene.add(out.group);
  const W = RULES.halfWidth, L = track.length, STEP = 2, n = Math.ceil(L / STEP);

  // ---- road deck: ribbon + side skirts + underside
  {
    const pos = [], uv = [], idx = [];
    const ring = (s, d0, y0, d1, y1, u0, u1, vs) => { const a = toWorld(track, s, d0), b = toWorld(track, s, d1); pos.push(a.x, a.y + y0, a.z, b.x, b.y + y1, b.z); uv.push(u0, s / vs, u1, s / vs); };
    for (let i = 0; i <= n; i++) ring(i * STEP, W + 0.3, 0, -W - 0.3, 0, 0, 1, 2 * W + 0.6);
    for (let i = 0; i < n; i++) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ map: trackA, normalMap: trackN, roughnessMap: trackO, metalnessMap: trackO, aoMap: trackO, roughness: 1, metalness: 1, aoMapIntensity: 0.8, normalScale: new THREE.Vector2(1, 1), envMapIntensity: 0.9 });
    g.setAttribute('uv1', g.attributes.uv);
    const deck = new THREE.Mesh(g, mat); deck.receiveShadow = true; out.group.add(deck);
    // skirt + underside (concrete-white, cheap)
    const sp = [], si = [];
    for (let i = 0; i <= n; i++) {
      for (const d of [W + 0.3, -W - 0.3]) { const a = toWorld(track, i * STEP, d); sp.push(a.x, a.y, a.z, a.x, a.y - 1.4, a.z); }
    }
    for (let i = 0; i < n; i++) { const a = i * 4, b = a + 4; si.push(a, a + 1, b, b, a + 1, b + 1, a + 2, b + 2, a + 3, a + 3, b + 2, b + 3, a + 1, a + 3, b + 1, b + 1, a + 3, b + 3); }
    const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3)); sg.setIndex(si); sg.computeVertexNormals();
    const skirt = new THREE.Mesh(sg, new THREE.MeshStandardMaterial({ color: '#e9edf0', roughness: 0.55, metalness: 0, side: THREE.DoubleSide })); skirt.castShadow = true; skirt.receiveShadow = true; out.group.add(skirt);
  }
  // ---- barriers (inner face textured, 4.4 m per texture tile) + glowing base strips
  {
    const pos = [], uv = [], idx = [], gpos = [], gidx = [];
    const H = 1.05, T = 0.35;
    for (const side of [1, -1]) {
      const base = pos.length / 3;
      for (let i = 0; i <= n; i++) {
        const s = i * STEP, a = toWorld(track, s, side * (W + 0.05)), b = toWorld(track, s, side * (W + 0.05 + T));
        const v = side > 0 ? s / 4.4 : -s / 4.4;
        pos.push(a.x, a.y, a.z, a.x, a.y + H, a.z, b.x, b.y + H, b.z, b.x, b.y, b.z);
        uv.push(v, 0, v, 1, v, 1, v, 0);
        const ga = toWorld(track, s, side * (W - 0.02)), gb = toWorld(track, s, side * (W - 0.14));
        gpos.push(ga.x, ga.y + 0.02, ga.z, gb.x, gb.y + 0.02, gb.z);
      }
      for (let i = 0; i < n; i++) {
        const a = base + i * 4, b = a + 4, f = side > 0;
        const q = (p0, p1, p2, p3) => f ? idx.push(p0, p2, p1, p1, p2, p3) : idx.push(p0, p1, p2, p1, p3, p2);
        q(a, a + 1, b, b + 1); q(a + 1, a + 2, b + 1, b + 2); q(a + 2, a + 3, b + 2, b + 3);
      }
      const gb0 = (gpos.length / 3) - (n + 1) * 2;
      for (let i = 0; i < n; i++) { const a = gb0 + i * 2; gidx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    g.setAttribute('uv1', g.attributes.uv);
        const wall = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: barA, normalMap: barN, roughnessMap: barO, metalnessMap: barO, aoMap: barO, roughness: 1, metalness: 1, side: THREE.DoubleSide }));
    wall.castShadow = true; wall.receiveShadow = true; out.group.add(wall);
    const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(gpos, 3)); gg.setIndex(gidx);
    out.group.add(new THREE.Mesh(gg, new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffffff'), side: THREE.DoubleSide, toneMapped: true })));
  }
  // ---- pillars down to the ground / sea
  {
    const geo = new THREE.CylinderGeometry(0.75, 0.95, 1, 18, 1); geo.translate(0, -0.5, 0);
    const list = [];
    for (let s = 0; s < L; s += 26) { const c = sample(track, s); const ground = Math.max(-2, terrainHeight(c.x, c.z)); const h = c.y - 1.4 - ground; if (h > 1) list.push([c.x, c.y - 1.4, c.z, h]); }
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#dfe4e8', roughness: 0.6, normalMap: cliffN, normalScale: new THREE.Vector2(0.25, 0.25) }), list.length);
    const M = new THREE.Matrix4();
    list.forEach(([x, y, z, h], i) => m.setMatrixAt(i, M.compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(1, h, 1))));
    m.castShadow = true; m.receiveShadow = true; out.group.add(m);
  }
  // ---- terrain
  {
    const size = 760, seg = tier.terrainSeg;
    const g = new THREE.PlaneGeometry(size, size * 0.8, seg, Math.round(seg * 0.8)); g.rotateX(-Math.PI / 2); g.translate(ISLAND_C[0], 0, ISLAND_C[1]);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, terrainHeight(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    const t = new THREE.Mesh(g, terrainMaterial({ grassA, grassN, grassO, sandA, cliffA })); t.receiveShadow = true; out.group.add(t);
  }
  // ---- ocean: physically based water — low roughness, scrolling normal map, reflects the HDRI
  const water = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshPhysicalMaterial({
    color: '#0f5f7a', roughness: 0.06, metalness: 0, normalMap: waterN, normalScale: new THREE.Vector2(0.35, 0.35), clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.1 }));
  water.rotation.x = -Math.PI / 2; water.position.y = 0; out.group.add(water);
  // ---- rocks along the shore
  {
    let geo = new THREE.IcosahedronGeometry(1, 4); geo.deleteAttribute('normal'); geo = mergeVertices(geo, 1e-4); const p = geo.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 0.75 + fbm(v.x * 2 + 3, v.z * 2 + v.y) * 0.6; v.multiplyScalar(k); v.y *= 0.7; p.setXYZ(i, v.x, v.y, v.z); }
    geo.computeVertexNormals();
    const rocks = []; const r = (a) => hash(a, a * 1.7);
    for (let i = 0; rocks.length < tier.rocks && i < 3000; i++) {
      const a = r(i) * Math.PI * 2, rad = 0.93 + r(i + 77) * 0.2; const x = ISLAND_C[0] + Math.cos(a) * 300 * rad, z = ISLAND_C[1] + Math.sin(a) * 205 * rad; const h = terrainHeight(x, z);
      if (h < 3 && h > -3) rocks.push([x, h, z, 1.5 + r(i + 5) * 5, a]);
    }
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map: cliffA, normalMap: cliffN, roughness: 0.85 }), rocks.length);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion();
    rocks.forEach(([x, y, z, s, a], i) => m.setMatrixAt(i, M.compose(new THREE.Vector3(x, y, z), q.setFromEuler(new THREE.Euler(0, a * 3, 0)), new THREE.Vector3(s, s * (0.6 + hash(i, 3) * 0.8), s))));
    m.castShadow = true; m.receiveShadow = true; out.group.add(m);
  }
  // ---- keep-out map shared by trees, palms and landmarks; landmark sites and the grandstands are reserved first
  const occ = [], tpts = [];
  for (let s = 0; s < L; s += 4) { const c = sample(track, s); tpts.push(c.x, c.z); }
  const trackDist = (x, z) => { let b = Infinity; for (let i = 0; i < tpts.length; i += 2) b = Math.min(b, (tpts[i] - x) ** 2 + (tpts[i + 1] - z) ** 2); return Math.sqrt(b); };
  const animU = { uTime: { value: 0 }, uCheer: { value: 0.35 } };
  const ctx = { track, tier, terrainH: terrainHeight, fbm, islandC: ISLAND_C, occ, trackDist, billboards: BILLBOARDS, animU };
  markStartZone(track, occ);
  const lmPlan = planLandmarks(ctx);
  // ---- stylised trees (soft blobs; Genshin softens leaf shading so foliage reads as shapes)
  {
    let leaf = new THREE.IcosahedronGeometry(1, 4); leaf.deleteAttribute('normal'); leaf.deleteAttribute('uv'); leaf = mergeVertices(leaf); const lp = leaf.attributes.position, v = new THREE.Vector3();
    for (let i = 0; i < lp.count; i++) { v.fromBufferAttribute(lp, i); v.multiplyScalar(0.85 + fbm(v.x * 3, v.y * 3 + v.z) * 0.35); lp.setXYZ(i, v.x, v.y, v.z); }
    leaf.computeVertexNormals();
    const trunk = new THREE.CylinderGeometry(0.16, 0.26, 3, 8); trunk.translate(0, 1.5, 0);
    const spots = [];
    for (let i = 0; spots.length < tier.trees && i < 6000; i++) {
      const x = ISLAND_C[0] + (hash(i, 11) - 0.5) * 520, z = ISLAND_C[1] + (hash(i, 23) - 0.5) * 360; const h = terrainHeight(x, z);
      if (h < 5) continue;
      let near = false; for (let s = 0; s < L; s += 10) { const c = sample(track, s); if ((c.x - x) ** 2 + (c.z - z) ** 2 < 15 ** 2) { near = true; break; } }
      if (!near && !isBlocked(occ, x, z, 3)) { spots.push([x, h, z, 0.8 + hash(i, 5) * 0.7]); occ.push({ x, z, r: 2.5 }); }
    }
    const tm = new THREE.InstancedMesh(trunk, new THREE.MeshStandardMaterial({ color: '#6b4f3a', roughness: 0.9 }), spots.length);
    const lm = new THREE.InstancedMesh(leaf, new THREE.MeshStandardMaterial({ color: '#5f9a3f', roughness: 0.75, envMapIntensity: 0.6 }), spots.length * 3);
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
    spots.forEach(([x, y, z, s], i) => {
      tm.setMatrixAt(i, M.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, s, s)));
      for (let k = 0; k < 3; k++) {
        const ox = (hash(i, k) - 0.5) * 1.6 * s, oz = (hash(k, i) - 0.5) * 1.6 * s, oy = (3 + k * 0.9) * s, r = (1.5 - k * 0.25) * s;
        lm.setMatrixAt(i * 3 + k, M.compose(new THREE.Vector3(x + ox, y + oy, z + oz), q, new THREE.Vector3(r, r * 0.85, r)));
        lm.setColorAt(i * 3 + k, col.setHSL(0.27 + hash(i, 9) * 0.05, 0.45, 0.36 + k * 0.05));
      }
    });
    for (const m of [tm, lm]) { m.castShadow = true; m.receiveShadow = true; out.group.add(m); }
  }
  // ---- billboards (Krita-painted signage) and the chequered start line
  {
    const mkSign = (map, s, side, w = 9, h = 4.5) => {
      const c = toWorld(track, s, side * (W + 4));
      const g = new THREE.Group();
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.25, roughness: 0.4 }));
      panel.position.y = 4.2 + h / 2; g.add(panel);
      const back = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, h + 0.4, 0.3), new THREE.MeshStandardMaterial({ color: '#2a2f45', roughness: 0.5, metalness: 0.6 })); back.position.set(0, panel.position.y, -0.17); g.add(back);
      for (const x of [-w / 3, w / 3]) { const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 4.4 + h / 2, 10), back.material); pole.position.set(x, (4.4 + h / 2) / 2, -0.3); g.add(pole); }
      g.position.set(c.x, c.y - 1.4, c.z); g.rotation.y = c.th - Math.PI / 2 + (side > 0 ? 0.35 : -0.35) * 0 + Math.PI;
      // face the incoming rider
      const ahead = toWorld(track, s - 40, 0); g.lookAt(ahead.x, g.position.y, ahead.z);
      g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } }); out.group.add(g);
    };
    BILLBOARDS.forEach(([s, side], i) => mkSign(i % 2 ? billR : billS, s, side));
    // the start/finish gantry is built by trackside.js (start lights, banner, grandstands)
    const c = toWorld(track, 2, 0);
    // chequered start line
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 32; const x2 = cv.getContext('2d');
    for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { x2.fillStyle = (i + j) % 2 ? '#111' : '#f5f5f5'; x2.fillRect(i * 16, j * 16, 16, 16); }
    const ct = new THREE.CanvasTexture(cv); ct.colorSpace = THREE.SRGBColorSpace;
    const line = new THREE.Mesh(new THREE.PlaneGeometry(2 * W, 1.6), new THREE.MeshStandardMaterial({ map: ct, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 }));
    line.rotation.x = -Math.PI / 2; line.rotation.z = c.th + Math.PI / 2; line.position.set(c.x, c.y + 0.02, c.z); line.receiveShadow = true; out.group.add(line);
  }
  // ---- circuit dressing + landmarks: 1 static props mesh, 1 animated mesh (flags, crowd), 1 banner mesh
  const props = new Batch(), anim = new Batch(3), banners = new UVBatch();
  const ts = buildTrackside(out.group, props, anim, banners, ctx);
  const marks = buildLandmarks(out.group, props, lmPlan, ctx);
  {
    const pm = new THREE.Mesh(props.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.04, envMapIntensity: 0.85 }));
    pm.castShadow = true; pm.receiveShadow = true; out.group.add(pm);
    // flags wave along their normal (weight grows toward the free edge), the crowd bobs harder when uCheer rises
    const am = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: THREE.DoubleSide });
    am.onBeforeCompile = sh => {
      sh.uniforms.uTime = animU.uTime; sh.uniforms.uCheer = animU.uCheer;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aAnim;\nuniform float uTime;\nuniform float uCheer;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        transformed += objectNormal * (aAnim.x * 0.16 * sin(uTime * 7.0 + aAnim.z + aAnim.x * 3.4));
        transformed.y += aAnim.y * uCheer * 0.11 * abs(sin(uTime * 6.0 + aAnim.z));`);
    };
    const an = new THREE.Mesh(anim.build(), am); an.receiveShadow = true; out.group.add(an);
    const bn = new THREE.Mesh(banners.build(), new THREE.MeshStandardMaterial({ map: barA, roughness: 0.55, metalness: 0, envMapIntensity: 0.8 }));
    bn.receiveShadow = true; out.group.add(bn);
  }
  out.boardMap = boardA;
  // main.js writes the race state here every frame (start lights, crowd excitement)
  out.race = { phase: 'attract', countT: 0, raceT: 0 };
  out.update = (t) => { waterN.offset.set(t * 0.004, t * 0.0025); ts.update(t, out.race); marks.update(t); };
  return out;
}

/** the hoverboard: bevelled rounded deck, Krita-painted livery on top, glowing under-thrusters */
export function makeBoard(map) {
  const g = new THREE.Group();
  const shape = new THREE.Shape(); const w = 1.55, h = 0.46, r = 0.22;
  shape.moveTo(-w / 2 + r, -h / 2); shape.lineTo(w / 2 - r, -h / 2); shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r); shape.lineTo(w / 2, h / 2 - r); shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  shape.lineTo(-w / 2 + r, h / 2); shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r); shape.lineTo(-w / 2, -h / 2 + r); shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.03, bevelSegments: 4, curveSegments: 10 });
  const uv = geo.attributes.uv, p = geo.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + w / 2) / w, (p.getY(i) + h / 2) / h);
  geo.rotateX(-Math.PI / 2); geo.rotateY(Math.PI / 2); // length along -z (forward), top = +y
  const deck = new THREE.Mesh(geo, [new THREE.MeshPhysicalMaterial({ map, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 }), new THREE.MeshStandardMaterial({ color: '#2a2f45', roughness: 0.3, metalness: 0.8 })]);
  deck.castShadow = true; g.add(deck);
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(PALETTE.glow).multiplyScalar(2) });
  for (const z of [-0.45, 0.45]) { const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.08, 16), new THREE.MeshStandardMaterial({ color: '#d8dde2', metalness: 0.9, roughness: 0.25 })); pod.position.set(0, -0.06, z); g.add(pod);
    const glow = new THREE.Mesh(new THREE.CircleGeometry(0.11, 20), glowMat); glow.rotation.x = Math.PI / 2; glow.position.set(0, -0.105, z); g.add(glow); }
  g.userData.glowMat = glowMat;
  return g;
}
