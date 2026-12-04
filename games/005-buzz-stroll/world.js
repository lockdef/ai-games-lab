// world.js — v2: a Talos-II frontier outpost (AIC base) instead of the painted park.
// Art direction, from human-written breakdowns (sources: README / knowledge/visual/endfield-frontier-outpost.md):
//  * NPR character on a PBR-leaning world (游戏葡萄 "PBR+NPR 混合", techartnomad 735): the outpost uses
//    MeshStandardMaterial, the character keeps MToon cel shading.
//  * 高级灰 + yellow guide colour (ZCOOL 四号谷地, Bilibili opus 1012354732615794692): off-white / cool grey
//    housings on dark plinths, yellow #FFD429 only on edges, stripes and markings (~5–8 % of the screen).
//  * soft, high-key light: no crushed blacks, matte materials, cool greys, clean base (GameRes 916280).
//  * lime-green status cores and laser links between relay pylons, translucent blue pipes with chevrons
//    (official Steam screenshots of the AIC factory, Steam app 4732690).
//  * light haze layering for depth (游戏葡萄): exponential-ish fog + pale horizon band; distant cliffs desaturate.
//  * collidable things read first (Sakurai "当たりのある床や足場を強調"): every platform has a yellow/black
//    stripe band, the backdrop stays low-contrast.
// Performance (knowledge/visual/threejs-performance.md): one atlas material for all static props (merged),
// repeated props instanced, canvas textures generated once, one shadow-casting light.
import * as THREE from 'three';
import { mergeGeometries } from '../../shared/vendor/addons/utils/BufferGeometryUtils.js';
import { LEVEL, ARENA_R } from './game-core.js';

export const PALETTE = {
  // Endfield-style greys (knowledge/visual/endfield-toon-look.md) + accents
  g0: '#f2f2ee', g1: '#e4e4df', g2: '#c6c7c3', g3: '#9a9c9c', g4: '#6b6f72', g5: '#43474c', g6: '#2a2d32', g7: '#151619',
  yellow: '#ffd429', lime: '#b4ff3c', limeDeep: '#7fcf1f', cyan: '#7fe3ff', blue: '#3d9ae0', red: '#c64a3b', orange: '#d9802c',
  grassA: '#8aa46a', grassB: '#9fb87a', grassC: '#73905a', rock: '#9aa7a8', rockTop: '#6f8f5c',
  skyTop: '#86b4e0', skyMid: '#c9dcec', horizon: '#e7edf0', sun: '#fff7ec',
  // legacy names still used by the placeholder
  ink: '#2a2d32', pink: '#ffd429',
};

let rampTex = null;
export function toonRamp() {
  if (rampTex) return rampTex;
  const data = new Uint8Array([120, 120, 120, 255, 255, 255, 255, 255]); // 2 bands = hard cel edge
  rampTex = new THREE.DataTexture(data, 2, 1, THREE.RGBAFormat);
  rampTex.minFilter = rampTex.magFilter = THREE.NearestFilter; rampTex.needsUpdate = true;
  return rampTex;
}
export function toonMat(opts = {}) { return new THREE.MeshToonMaterial({ gradientMap: toonRamp(), ...opts }); }

// ------------------------------------------------------------------ canvas textures
function canvasTex(w, h, draw, { repeat = false, srgb = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); draw(x, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  return t;
}
const MONO = '"JetBrains Mono","Consolas","Menlo","DejaVu Sans Mono",monospace';
const SANS = '"Inter","Segoe UI","Hiragino Sans","Noto Sans JP",system-ui,sans-serif';

function stripes(x, w, h, a = '#ffd429', b = '#1d1f22', period = 32) {
  x.fillStyle = a; x.fillRect(0, 0, w, h); x.fillStyle = b;
  for (let i = -h; i < w + h; i += period) { x.beginPath(); x.moveTo(i, h); x.lineTo(i + period / 2, h); x.lineTo(i + period / 2 + h, 0); x.lineTo(i + h, 0); x.fill(); }
}

// Atlas: 8x4 cells of 128 px. Cell (0,0) is plain white so untextured parts sample it.
const CELL = 128, AW = 1024, AH = 512;
function buildAtlas() {
  return canvasTex(AW, AH, (x) => {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, AW, AH);
    const cell = (cx, cy, fn) => { x.save(); x.translate(cx * CELL, cy * CELL); x.beginPath(); x.rect(0, 0, CELL, CELL); x.clip(); fn(); x.restore(); };
    // (1,0) AIC block label
    cell(1, 0, () => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#2a2d32'; x.font = `bold 44px ${SANS}`; x.fillText('AIC', 10, 58); x.font = `14px ${MONO}`; x.fillText('UNIT-05 // TALOS-II', 10, 82); x.fillRect(10, 92, 108, 3); x.fillStyle = '#ffd429'; x.fillRect(10, 100, 40, 10); });
    // (2,0) warning triangle
    cell(2, 0, () => { x.fillStyle = '#ffd429'; x.beginPath(); x.moveTo(64, 10); x.lineTo(120, 112); x.lineTo(8, 112); x.closePath(); x.fill(); x.lineWidth = 8; x.strokeStyle = '#1d1f22'; x.stroke(); x.fillStyle = '#1d1f22'; x.fillRect(58, 44, 12, 40); x.fillRect(58, 92, 12, 12); });
    // (3,0) TALOS-II label
    cell(3, 0, () => { x.fillStyle = '#2a2d32'; x.font = `bold 24px ${SANS}`; x.fillText('TALOS-II', 8, 40); x.font = `12px ${MONO}`; x.fillText('// FRONTIER OUTPOST', 8, 60); x.fillText('N 41.07  E 113.92', 8, 78); x.fillStyle = '#ffd429'; x.fillRect(8, 94, 112, 6); });
    // (4,0) CMYK colour bars
    cell(4, 0, () => { const cs = ['#00a0e9', '#e4007f', '#fff100', '#1d1f22', '#ffffff', '#9a9c9c']; cs.forEach((c, i) => { x.fillStyle = c; x.fillRect(i * 21, 0, 21, 128); }); });
    // (5,0) big number
    cell(5, 0, () => { x.fillStyle = '#2a2d32'; x.font = `bold 84px ${MONO}`; x.fillText('05', 10, 96); x.fillStyle = '#ffd429'; x.fillRect(10, 106, 54, 8); });
    // (6,0) hazard stripes
    cell(6, 0, () => stripes(x, 128, 128, '#ffd429', '#1d1f22', 40));
    // (7,0) chevrons
    cell(7, 0, () => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#1d1f22'; for (const o of [18, 62]) { x.beginPath(); x.moveTo(o, 20); x.lineTo(o + 26, 64); x.lineTo(o, 108); x.lineTo(o + 16, 108); x.lineTo(o + 42, 64); x.lineTo(o + 16, 20); x.fill(); } });
    // (0,1) relay label
    cell(0, 1, () => { x.fillStyle = '#1d1f22'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#ffd429'; x.font = `bold 20px ${SANS}`; x.fillText('BUZZ RELAY', 8, 34); x.fillStyle = '#e4e4df'; x.font = `12px ${MONO}`; x.fillText('UPLINK  ◆ ONLINE', 8, 58); x.fillText('CH.07 / 48kHz', 8, 76); x.fillStyle = '#b4ff3c'; x.fillRect(8, 92, 14, 14); x.fillStyle = '#9a9c9c'; x.fillRect(28, 96, 90, 6); });
    // (1,1) vent grille
    cell(1, 1, () => { x.fillStyle = '#9a9c9c'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#43474c'; for (let i = 8; i < 128; i += 14) x.fillRect(8, i, 112, 7); });
    // (2,1) status ring
    cell(2, 1, () => { x.fillStyle = '#1d1f22'; x.fillRect(0, 0, 128, 128); x.strokeStyle = '#b4ff3c'; x.lineWidth = 10; x.beginPath(); x.arc(64, 64, 40, 0.3, Math.PI * 1.7); x.stroke(); x.fillStyle = '#b4ff3c'; x.fillRect(56, 56, 16, 16); });
    // (3,1) caution text + barcode
    cell(3, 1, () => { x.fillStyle = '#e4e4df'; x.fillRect(0, 0, 128, 128); x.fillStyle = '#1d1f22'; x.font = `bold 13px ${MONO}`; x.fillText('CAUTION', 8, 22); x.font = `10px ${MONO}`; x.fillText('HIGH VOLTAGE', 8, 38); x.fillText('KEEP CLEAR 2.0m', 8, 52); for (let i = 0; i < 28; i++) x.fillRect(8 + i * 4, 70, (i * 7) % 3 + 1, 40); });
  });
}
const cellUV = (cx, cy, inset = 2) => [(cx * CELL + inset) / AW, 1 - (cy * CELL + CELL - inset) / AH, (cx * CELL + CELL - inset) / AW, 1 - (cy * CELL + inset) / AH];
const WHITE_UV = cellUV(0, 0, 40);
function setUV(geo, cell, plain = false) {
  const uv = geo.attributes.uv; if (!uv) return geo;
  const [u0, v0, u1, v1] = cell;
  for (let i = 0; i < uv.count; i++) {
    if (plain) uv.setXY(i, (u0 + u1) / 2, (v0 + v1) / 2);
    else uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  }
  return geo;
}

// ------------------------------------------------------------------ geometry helpers
const C = new THREE.Color();
function paint(geo, color, { bottomDark = 0 } = {}) {
  const n = geo.attributes.position.count, arr = new Float32Array(n * 3);
  geo.computeBoundingBox(); const bb = geo.boundingBox, hgt = Math.max(1e-3, bb.max.y - bb.min.y);
  C.set(color);
  for (let i = 0; i < n; i++) {
    // cheap baked AO: a little darker toward the bottom of each part (grounds the hard surfaces)
    const k = bottomDark ? 1 - bottomDark * (1 - (geo.attributes.position.getY(i) - bb.min.y) / hgt) : 1;
    arr[i * 3] = C.r * k; arr[i * 3 + 1] = C.g * k; arr[i * 3 + 2] = C.b * k;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
const M = new THREE.Matrix4(), QQ = new THREE.Quaternion(), EE = new THREE.Euler(), V1 = new THREE.Vector3(), V2 = new THREE.Vector3();
function place(geo, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
  M.compose(V1.set(x, y, z), QQ.setFromEuler(EE.set(rx, ry, rz)), V2.set(sx, sy, sz)); geo.applyMatrix4(M); return geo;
}
function clean(geo) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color', 'uv'].includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  return g;
}
/** A plain part: coloured, sampling the white atlas cell. */
function part(geo, color, opts) { geo = clean(geo); setUV(geo, WHITE_UV, true); return paint(geo, color, opts); }
/** A decal quad on the atlas (white vertex colour so the texture shows as-is). */
function decal(w, h, cell) { const g = clean(new THREE.PlaneGeometry(w, h)); setUV(g, cellUV(...cell)); return paint(g, '#ffffff'); }
function seeded(s) { let a = s >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function staticMesh(geo, mat, { cast = true, receive = true } = {}) {
  const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = receive; m.matrixAutoUpdate = false; m.updateMatrix(); return m;
}

// ------------------------------------------------------------------ prefab geometry (unit space)
/** AIC production unit (instanced): dark plinth, off-white housing, yellow band, vents, labels, lime status light. */
function machineGeo() {
  const P = [];
  P.push(place(part(new THREE.BoxGeometry(2.5, 0.28, 1.9), PALETTE.g5), 0, 0.14, 0));
  P.push(place(part(new THREE.BoxGeometry(2.1, 1.5, 1.45), PALETTE.g1, { bottomDark: 0.18 }), 0, 1.03, 0));
  P.push(place(part(new THREE.BoxGeometry(2.14, 0.1, 1.49), PALETTE.yellow), 0, 1.6, 0));
  P.push(place(part(new THREE.BoxGeometry(1.7, 0.22, 1.1), PALETTE.g3), 0, 1.89, 0));
  P.push(place(part(new THREE.CylinderGeometry(0.22, 0.22, 0.5, 10), PALETTE.g5), 0.55, 2.2, 0));
  P.push(place(part(new THREE.BoxGeometry(0.16, 0.16, 0.16), PALETTE.lime), -0.7, 2.05, 0.4));
  // side rails (dark) and front recess
  for (const sx of [-1.07, 1.07]) P.push(place(part(new THREE.BoxGeometry(0.08, 1.5, 1.5), PALETTE.g4), sx, 1.03, 0));
  P.push(place(decal(0.9, 0.9, [1, 0]), -0.5, 1.05, 0.731));
  P.push(place(decal(0.5, 0.75, [1, 1]), 0.45, 1.0, 0.731));
  P.push(place(decal(0.32, 0.32, [2, 0]), 0.85, 1.36, 0.732));
  P.push(place(decal(0.7, 0.7, [5, 0]), 0, 1.05, -0.731, Math.PI));
  return mergeGeometries(P);
}
/** Cargo container (instanced, tinted per instance). */
function containerGeo() {
  const P = [];
  P.push(place(part(new THREE.BoxGeometry(2.8, 1.3, 1.25), '#ffffff', { bottomDark: 0.15 }), 0, 0.65, 0));
  for (let i = -6; i <= 6; i++) P.push(place(part(new THREE.BoxGeometry(0.06, 1.18, 1.29), '#d8d8d4'), i * 0.21, 0.65, 0));
  for (const y of [0.04, 1.27]) P.push(place(part(new THREE.BoxGeometry(2.84, 0.08, 1.3), PALETTE.g5), 0, y, 0));
  P.push(place(decal(0.5, 0.25, [4, 0]), -1.05, 1.05, 0.66));
  P.push(place(decal(0.75, 0.5, [3, 0]), 0.75, 0.75, 0.66));
  return mergeGeometries(P);
}
/** Distant cliff (instanced): tall faceted rock pillar with a green cap — the misty karst of the key art. */
function cliffGeo() {
  const rng = seeded(7);
  const g = new THREE.CylinderGeometry(0.7, 1, 1, 9, 4, false);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i); const k = 0.82 + rng() * 0.36; pos.setXYZ(i, pos.getX(i) * k, y + (y > 0.45 ? 0 : (rng() - 0.5) * 0.08), pos.getZ(i) * k); }
  const body = paint(clean(g), PALETTE.rock, { bottomDark: 0.25 });
  const cap = paint(clean(place(new THREE.IcosahedronGeometry(0.85, 0), 0, 0.55, 0, 0, 1, 0.38, 1)), PALETTE.rockTop);
  const geo = mergeGeometries([body, cap]); geo.computeVertexNormals(); return geo;
}
/** Broadleaf tree (instanced): puffs with normals bent toward the canopy centre so it shades as one mass
 *  (Inasa Fujio stylized tree / nicksonthc "puff normals" — same method as v1, now in the darker Talos greens). */
function treeGeo() {
  const rng = seeded(3), P = [];
  P.push(paint(clean(place(new THREE.CylinderGeometry(0.1, 0.16, 1.6, 6), 0, 0.8, 0)), '#5b5048'));
  const ctr = new THREE.Vector3(0, 2.4, 0), parts = [];
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2 + rng(), r = 0.55 + rng() * 0.3, sz = 0.7 + rng() * 0.35; parts.push(clean(place(new THREE.IcosahedronGeometry(1, 1), Math.cos(a) * r, 2.2 + rng() * 0.6, Math.sin(a) * r, 0, sz, sz * 0.85, sz))); }
  parts.push(clean(place(new THREE.IcosahedronGeometry(1, 1), 0, 2.9, 0, 0, 0.9, 0.75, 0.9)));
  const can = mergeGeometries(parts); const pos = can.attributes.position, nor = can.attributes.normal, col = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3(), nn = new THREE.Vector3(), lo = new THREE.Color('#4a6a42'), hi = new THREE.Color('#7c9c5e'), t = new THREE.Color();
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i); nn.fromBufferAttribute(nor, i); const sph = v.clone().sub(ctr).normalize(); nn.lerp(sph, 0.8).normalize(); nor.setXYZ(i, nn.x, nn.y, nn.z); t.copy(lo).lerp(hi, THREE.MathUtils.clamp((v.y - 1.6) / 2, 0, 1)); col.set([t.r, t.g, t.b], i * 3); }
  can.setAttribute('color', new THREE.BufferAttribute(col, 3)); P.push(can);
  return mergeGeometries(P);
}
/** Big background structure (merged once, instanced): white silo pair + gantry + stripe ring — the "brutalist factory" skyline. */
function siloGeo() {
  const P = [];
  for (const x of [-1.6, 1.6]) {
    P.push(place(part(new THREE.CylinderGeometry(1.4, 1.5, 7, 16), PALETTE.g1, { bottomDark: 0.3 }), x, 3.5, 0));
    P.push(place(part(new THREE.CylinderGeometry(1.45, 1.45, 0.3, 16), PALETTE.g5), x, 5.2, 0));
    P.push(place(part(new THREE.CylinderGeometry(1.52, 1.52, 0.18, 16), PALETTE.yellow), x, 1.0, 0));
    P.push(place(part(new THREE.ConeGeometry(1.45, 0.7, 16), PALETTE.g3), x, 7.35, 0));
  }
  P.push(place(part(new THREE.BoxGeometry(4.6, 0.35, 0.6), PALETTE.g5), 0, 6.1, 0));
  P.push(place(part(new THREE.BoxGeometry(0.25, 8.5, 0.25), PALETTE.g6), 0, 4.25, 1.3));
  P.push(place(part(new THREE.BoxGeometry(0.16, 0.16, 0.16), PALETTE.lime), 0, 8.6, 1.3));
  P.push(place(decal(1.4, 1.4, [5, 0]), -1.6, 3.4, 1.47));
  P.push(place(decal(0.9, 0.9, [2, 0]), 1.6, 2.6, 1.47));
  return mergeGeometries(P);
}

// ------------------------------------------------------------------ world
export function buildWorld(scene) {
  const rng = seeded(1234);
  const atlas = buildAtlas();
  const envMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: atlas, roughness: 0.68, metalness: 0.08 });
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const stripeTex = canvasTex(128, 32, (x, w, h) => stripes(x, w, h, '#ffd429', '#1d1f22', 32), { repeat: true });
  const stripeMat = new THREE.MeshStandardMaterial({ map: stripeTex, roughness: 0.6, metalness: 0.05 });

  // --- sky dome: high-key cool gradient, soft cumulus, pale haze band, a faint far planet
  const sky = new THREE.Mesh(new THREE.SphereGeometry(170, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(PALETTE.skyTop) }, mid: { value: new THREE.Color(PALETTE.skyMid) }, hor: { value: new THREE.Color(PALETTE.horizon) } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top, mid, hor; varying vec3 vP;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      float fbm(vec2 p){ float a=0.5, s=0.0; for(int i=0;i<4;i++){ s+=a*n(p); p*=2.03; a*=0.5; } return s; }
      void main(){
        float y = vP.y;
        vec3 c = mix(hor, mid, smoothstep(0.0, 0.18, y)); c = mix(c, top, smoothstep(0.18, 0.75, y));
        // far planet (low-contrast disc, upper left) — Talos-II sky
        vec3 pd = normalize(vec3(-0.55, 0.42, 0.72)); float pa = dot(vP, pd);
        float disc = smoothstep(0.9935, 0.9945, pa); float lit = clamp(dot(normalize(vP - pd*pa), normalize(vec3(0.6,-0.2,0.1)))*0.5+0.6, 0.0, 1.0);
        c = mix(c, mix(vec3(0.80,0.85,0.90), vec3(0.97,0.97,0.95), lit), disc*0.55);
        // soft cumulus band
        vec2 uv = vP.xz/(y+0.18)*1.6; float cl = smoothstep(0.52, 0.78, fbm(uv + vec2(3.1, 1.7)));
        c = mix(c, vec3(0.98,0.985,0.99), cl * smoothstep(0.02, 0.2, y) * (1.0 - smoothstep(0.55, 0.9, y)) * 0.85);
        c = mix(c, hor, (1.0 - smoothstep(-0.02, 0.07, y)) * 0.9);
        gl_FragColor = vec4(c, 1.0); }`,
  }));
  sky.renderOrder = -1; scene.add(sky);

  // --- terrain: grass ring with gentle rolling hills outside the outpost
  {
    const g = new THREE.RingGeometry(0.001, 95, 128, 40); g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
    const a = new THREE.Color(PALETTE.grassA), b = new THREE.Color(PALETTE.grassB), c3 = new THREE.Color(PALETTE.grassC), t = new THREE.Color(), dirt = new THREE.Color('#a9a58e');
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i), r = Math.hypot(x, z);
      const hill = r > 26 ? Math.pow((r - 26) / 60, 1.6) * 9 * (0.6 + 0.4 * Math.sin(x * 0.07) * Math.cos(z * 0.05)) : 0;
      pos.setY(i, hill - 0.01);
      const nn = Math.sin(x * 0.31 + Math.cos(z * 0.23) * 2) * Math.cos(z * 0.27 - x * 0.11);
      t.copy(a).lerp(nn > 0 ? b : c3, Math.abs(nn) * 0.7);
      if (r > 15.5 && r < 18.5) t.lerp(dirt, 0.35 * (1 - Math.abs(r - 17) / 1.5)); // worn track round the pad
      col[i * 3] = t.r; col[i * 3 + 1] = t.g; col[i * 3 + 2] = t.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
    scene.add(staticMesh(g, new THREE.MeshLambertMaterial({ vertexColors: true }), { cast: false }));
  }

  // --- concrete pad with painted markings (canvas, world-mapped: 1024 px over 2*16 m)
  const PAD_R = ARENA_R + 0.9;
  const padTex = canvasTex(1024, 1024, (x, W) => {
    const s = W / (PAD_R * 2), toPx = (wx, wz) => [(wx + PAD_R) * s, (wz + PAD_R) * s]; // canvas y = +z (uv flips handled below)
    x.fillStyle = '#cfd0cb'; x.fillRect(0, 0, W, W);
    const r2 = seeded(99);
    // panel tint variation + seams every 2 m (modular slabs)
    for (let gx = -PAD_R; gx < PAD_R; gx += 2) for (let gz = -PAD_R; gz < PAD_R; gz += 2) {
      const v = 200 + Math.floor(r2() * 14); x.fillStyle = `rgb(${v},${v + 1},${v - 3})`; const [px, pz] = toPx(gx, gz); x.fillRect(px, pz, 2 * s, 2 * s);
    }
    x.strokeStyle = 'rgba(70,74,78,0.45)'; x.lineWidth = 1.5;
    for (let g = -PAD_R; g <= PAD_R; g += 2) { const [p] = toPx(g, 0); x.beginPath(); x.moveTo(p, 0); x.lineTo(p, W); x.stroke(); x.beginPath(); x.moveTo(0, p); x.lineTo(W, p); x.stroke(); }
    // grime blotches (subtle — clean base per GameRes)
    for (let i = 0; i < 70; i++) { const [px, pz] = toPx((r2() - 0.5) * 30, (r2() - 0.5) * 30); const rr = 10 + r2() * 40; const gr = x.createRadialGradient(px, pz, 0, px, pz, rr); gr.addColorStop(0, 'rgba(90,92,88,0.10)'); gr.addColorStop(1, 'rgba(90,92,88,0)'); x.fillStyle = gr; x.fillRect(px - rr, pz - rr, rr * 2, rr * 2); }
    const C0 = toPx(0, 0);
    // outer hazard band (yellow/black) — the edge of the play area reads at a glance
    x.save(); x.beginPath(); x.arc(C0[0], C0[1], (ARENA_R + 0.85) * s, 0, Math.PI * 2); x.arc(C0[0], C0[1], (ARENA_R - 0.25) * s, 0, Math.PI * 2, true); x.clip();
    stripes(x, W, W, '#e8c21f', '#26282b', 22); x.restore();
    // dashed yellow lane ring + chevrons pointing clockwise
    x.strokeStyle = '#e8c21f'; x.lineWidth = 0.16 * s; x.setLineDash([1.2 * s, 0.8 * s]); x.beginPath(); x.arc(C0[0], C0[1], 12.3 * s, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
    x.strokeStyle = '#3a3d41'; x.lineWidth = 0.05 * s; x.beginPath(); x.arc(C0[0], C0[1], 4.0 * s, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.arc(C0[0], C0[1], 4.25 * s, 0, Math.PI * 2); x.stroke();
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; x.save(); x.translate(C0[0] + Math.cos(a) * 9.6 * s, C0[1] + Math.sin(a) * 9.6 * s); x.rotate(a + Math.PI); x.fillStyle = 'rgba(60,63,66,0.55)'; x.beginPath(); x.moveTo(-0.25 * s, -0.3 * s); x.lineTo(0.1 * s, 0); x.lineTo(-0.25 * s, 0.3 * s); x.lineTo(-0.1 * s, 0.3 * s); x.lineTo(0.25 * s, 0); x.lineTo(-0.1 * s, -0.3 * s); x.fill(); x.restore(); }
    // hatched keep-clear zone around the relay tower
    x.save(); x.beginPath(); x.arc(C0[0], C0[1], 3.6 * s, 0, Math.PI * 2); x.arc(C0[0], C0[1], 2.45 * s, 0, Math.PI * 2, true); x.clip();
    x.strokeStyle = 'rgba(232,194,31,0.75)'; x.lineWidth = 0.08 * s; for (let i = -W; i < W; i += 0.45 * s) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + W, W); x.stroke(); } x.restore();
    // spot (uplink) pads: corner brackets + ID text
    x.font = `bold ${Math.round(0.42 * s)}px ${MONO}`; x.textAlign = 'center';
    LEVEL.spots.forEach((sp, i) => {
      const [px, pz] = toPx(sp.x, sp.z), h = 1.55 * s, L = 0.5 * s;
      x.strokeStyle = '#2a2d32'; x.lineWidth = 0.09 * s;
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { x.beginPath(); x.moveTo(px + sx * h, pz + sz * (h - L)); x.lineTo(px + sx * h, pz + sz * h); x.lineTo(px + sx * (h - L), pz + sz * h); x.stroke(); }
      x.fillStyle = '#2a2d32'; x.fillText('UL-0' + (i + 1), px, pz + h + 0.55 * s);
    });
    // big floor stencils
    x.fillStyle = 'rgba(42,45,50,0.55)'; x.font = `bold ${Math.round(1.3 * s)}px ${SANS}`;
    x.save(); x.translate(...toPx(0, -6.6)); x.fillText('AIC-05', 0, 0); x.restore();
    x.font = `${Math.round(0.45 * s)}px ${MONO}`; x.save(); x.translate(...toPx(0, -5.8)); x.fillText('// BUZZ RELAY OUTPOST  TALOS-II', 0, 0); x.restore();
  });
  {
    const g = new THREE.CircleGeometry(PAD_R, 96); g.rotateX(-Math.PI / 2);
    // uv from world xz so the canvas lines up with game coordinates (canvas y = +z)
    const pos = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, (pos.getX(i) + PAD_R) / (2 * PAD_R), 1 - (pos.getZ(i) + PAD_R) / (2 * PAD_R));
    const pad = staticMesh(g, new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.85, metalness: 0.0 }), { cast: false });
    pad.position.y = 0.012; pad.updateMatrix(); scene.add(pad);
    // pad edge kerb
    const kerb = new THREE.CylinderGeometry(PAD_R + 0.05, PAD_R + 0.25, 0.14, 96, 1, true);
    scene.add(staticMesh(paint(clean(place(kerb, 0, 0.0, 0)), PALETTE.g3), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), { cast: false }));
  }

  // --- static props, merged into one atlas mesh
  const S = [], G = [], ST = []; // S = solid (envMat), G = glow (lime/white), ST = stripe bands
  const stripeBand = (r, y, h, seg = 48) => { // cylinder band with repeating diagonal stripes
    const g = new THREE.CylinderGeometry(r, r, h, seg, 1, true); const uv = g.attributes.uv; const rep = Math.round(2 * Math.PI * r / 0.45);
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * rep, uv.getY(i)); place(g, 0, y, 0); return g;
  };
  const at = (g, x, z) => place(g, x, 0, z);
  const SOL = Object.fromEntries(LEVEL.solids.map(s => [s.name, s]));
  // relay tower (on the fountain collider): round deck + tall mast with green core
  {
    const c = SOL.fountain;
    S.push(part(place(new THREE.CylinderGeometry(c.r, c.r + 0.08, c.h - 0.08, 40), 0, (c.h - 0.08) / 2, 0), PALETTE.g2, { bottomDark: 0.2 }));
    S.push(part(place(new THREE.CylinderGeometry(c.r - 0.05, c.r - 0.05, 0.04, 40), 0, c.h - 0.02, 0), PALETTE.g1));
    ST.push(stripeBand(c.r + 0.01, c.h - 0.1, 0.14, 64));
    const y0 = c.h;
    S.push(part(place(new THREE.CylinderGeometry(0.78, 0.86, 1.25, 8), 0, y0 + 0.62, 0), PALETTE.g1, { bottomDark: 0.25 }));
    S.push(part(place(new THREE.CylinderGeometry(0.84, 0.84, 0.12, 8), 0, y0 + 1.3, 0), PALETTE.g5));
    G.push(paint(clean(place(new THREE.CylinderGeometry(0.66, 0.66, 0.36, 8), 0, y0 + 1.56, 0)), PALETTE.lime));
    S.push(part(place(new THREE.CylinderGeometry(0.72, 0.72, 0.12, 8), 0, y0 + 1.8, 0), PALETTE.g5));
    S.push(part(place(new THREE.CylinderGeometry(0.5, 0.62, 1.1, 8), 0, y0 + 2.4, 0), PALETTE.g2));
    S.push(part(place(new THREE.BoxGeometry(0.1, 1.0, 0.04), 0, y0 + 2.4, 0.56), PALETTE.yellow));
    S.push(part(place(new THREE.CylinderGeometry(0.12, 0.16, 4.6, 8), 0, y0 + 5.2, 0), PALETTE.g6));
    S.push(part(place(new THREE.BoxGeometry(1.6, 0.08, 0.08), 0, y0 + 6.2, 0), PALETTE.g5));
    S.push(part(place(new THREE.BoxGeometry(0.08, 0.08, 1.2), 0, y0 + 5.4, 0), PALETTE.g5));
    G.push(paint(clean(place(new THREE.OctahedronGeometry(0.22), 0, y0 + 7.65, 0)), PALETTE.lime));
    for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + Math.PI / 4; S.push(part(place(new THREE.BoxGeometry(0.18, 0.5, 0.5), Math.cos(a) * 0.8, y0 + 0.3, Math.sin(a) * 0.8, -a), PALETTE.g5)); }
    S.push(place(decal(0.8, 0.8, [0, 1]), 0, y0 + 0.65, 0.87 - 0.02));
    S.push(place(decal(0.42, 0.42, [2, 0]), 0.8 * Math.sin(1.2), y0 + 0.75, 0.8 * Math.cos(1.2), 1.2));
  }
  // refinery decks (bed-a/b) and the cargo stage (bed-c): standable, stripe-edged
  for (const name of ['bed-a', 'bed-b', 'bed-c']) {
    const c = SOL[name], seg = name === 'bed-c' ? 8 : 20;
    S.push(at(part(place(new THREE.CylinderGeometry(c.r, c.r + 0.06, c.h - 0.06, seg), 0, (c.h - 0.06) / 2, 0), PALETTE.g3, { bottomDark: 0.25 }), c.x, c.z));
    S.push(at(part(place(new THREE.CylinderGeometry(c.r - 0.04, c.r - 0.04, 0.06, seg), 0, c.h - 0.03, 0), PALETTE.g1), c.x, c.z));
    ST.push(at(stripeBand(c.r + 0.01, c.h - 0.09, 0.12, seg), c.x, c.z));
    S.push(at(place(decal(c.r * 1.1, c.r * 1.1, [2, 1]), 0, c.h + 0.005, 0, 0, 1, 1, 1, -Math.PI / 2), c.x, c.z));
    S.push(at(place(decal(0.55, 0.55, [3, 1]), 0, c.h * 0.45, c.r + 0.07), c.x, c.z));
  }
  // relay pylons (tree colliders = walls): dark pole, white sleeve, lime node; laser links to the tower
  const linkFrom = [];
  for (const name of ['tree-1', 'tree-2', 'tree-3']) {
    const c = SOL[name];
    S.push(at(part(new THREE.BoxGeometry(1.0, 0.36, 1.0).translate(0, 0.18, 0), PALETTE.g5), c.x, c.z));
    ST.push(at(stripeBand(0.42, 0.55, 0.3, 16), c.x, c.z));
    S.push(at(part(new THREE.CylinderGeometry(0.2, 0.26, 4.6, 10).translate(0, 2.3, 0), PALETTE.g6), c.x, c.z));
    S.push(at(part(new THREE.CylinderGeometry(0.3, 0.3, 1.2, 10).translate(0, 1.6, 0), PALETTE.g1, { bottomDark: 0.2 }), c.x, c.z));
    S.push(at(part(new THREE.BoxGeometry(0.9, 0.08, 0.12).translate(0, 4.3, 0), PALETTE.g5), c.x, c.z));
    G.push(at(paint(clean(new THREE.BoxGeometry(0.34, 0.34, 0.34).translate(0, 4.75, 0)), PALETTE.lime), c.x, c.z));
    linkFrom.push(new THREE.Vector3(c.x, 4.75, c.z));
  }
  // supply crates (bench colliders)
  for (const name of ['bench-1', 'bench-2']) {
    const c = SOL[name];
    S.push(at(part(new THREE.BoxGeometry(1.2, c.h, 1.2).translate(0, c.h / 2, 0), PALETTE.g1, { bottomDark: 0.2 }), c.x, c.z));
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) S.push(at(part(new THREE.BoxGeometry(0.16, c.h + 0.02, 0.16).translate(sx * 0.56, c.h / 2, sz * 0.56), PALETTE.yellow), c.x, c.z));
    S.push(at(place(decal(0.5, 0.25, [4, 0]), 0, c.h * 0.55, 0.605), c.x, c.z));
  }
  // perimeter railing: posts + yellow top rail (outside the play radius)
  {
    const R = ARENA_R + 0.45;
    for (let i = 0; i < 56; i++) { const a = i / 56 * Math.PI * 2; S.push(part(new THREE.BoxGeometry(0.1, 0.85, 0.1).translate(Math.cos(a) * R, 0.425, Math.sin(a) * R), PALETTE.g5)); }
    S.push(part(new THREE.TorusGeometry(R, 0.045, 4, 120).rotateX(Math.PI / 2).translate(0, 0.86, 0), PALETTE.yellow));
    S.push(part(new THREE.TorusGeometry(R, 0.03, 4, 120).rotateX(Math.PI / 2).translate(0, 0.45, 0), PALETTE.g4));
  }
  // floodlight masts
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + 0.4, x = Math.cos(a) * 18.5, z = Math.sin(a) * 18.5;
    S.push(at(part(new THREE.CylinderGeometry(0.1, 0.16, 7, 8).translate(0, 3.5, 0), PALETTE.g5), x, z));
    S.push(at(part(new THREE.BoxGeometry(1.2, 0.4, 0.3).translate(0, 7, 0).rotateY(-a + Math.PI / 2), PALETTE.g1), x, z));
    G.push(at(paint(clean(new THREE.BoxGeometry(1.0, 0.25, 0.05).translate(0, 7, -0.17).rotateY(-a + Math.PI / 2)), '#fffbe8'), x, z));
  }
  // translucent blue pipe supports (pipe itself below)
  const PIPE_R = 17.4, PIPE_A0 = -0.4, PIPE_A1 = Math.PI * 1.15;
  for (let i = 0; i <= 14; i++) { const a = PIPE_A0 + (PIPE_A1 - PIPE_A0) * i / 14; S.push(at(part(new THREE.BoxGeometry(0.5, 0.75, 0.16).translate(0, 0.375, 0).rotateY(-a), PALETTE.g5), Math.cos(a) * PIPE_R, Math.sin(a) * PIPE_R)); }

  const solidMesh = staticMesh(mergeGeometries(S.map(clean)), envMat); scene.add(solidMesh);
  scene.add(staticMesh(mergeGeometries(G.map(g => clean(g))), glowMat, { cast: false, receive: false }));
  scene.add(staticMesh(mergeGeometries(ST.map(g => { const c = clean(g); return c; })), stripeMat, { cast: false }));

  // laser links pylon -> tower top (thin lime boxes, low opacity like the key art)
  {
    const top = new THREE.Vector3(0, LEVEL.solids[0].h + 7.65, 0), L = [];
    for (const p of linkFrom) {
      const d = top.clone().sub(p), len = d.length();
      const g = new THREE.BoxGeometry(0.035, 0.035, len).translate(0, 0, len / 2);
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(), d, new THREE.Vector3(0, 1, 0)); // -z toward d
      g.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI)); g.applyMatrix4(m); g.translate(p.x, p.y, p.z); L.push(g);
    }
    const lm = new THREE.MeshBasicMaterial({ color: PALETTE.lime, transparent: true, opacity: 0.6, depthWrite: false });
    scene.add(staticMesh(mergeGeometries(L), lm, { cast: false, receive: false }));
  }

  // translucent blue pipe with chevrons
  {
    const chev = canvasTex(256, 64, (x, w, h) => {
      x.fillStyle = '#5fb2ee'; x.fillRect(0, 0, w, h);
      x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(0, 8, w, 6);
      x.fillStyle = '#eaf6ff'; for (const o of [96, 124]) { x.beginPath(); x.moveTo(o, 14); x.lineTo(o + 16, 32); x.lineTo(o, 50); x.lineTo(o + 9, 50); x.lineTo(o + 25, 32); x.lineTo(o + 9, 14); x.fill(); }
    }, { repeat: true });
    const arc = PIPE_A1 - PIPE_A0;
    const g = new THREE.TorusGeometry(PIPE_R, 0.36, 10, 120, arc);
    chev.repeat.set(Math.round(arc * PIPE_R / 2.5), 1);
    g.rotateX(-Math.PI / 2); g.rotateY(-PIPE_A0); g.translate(0, 0.95, 0);
    // torus uv: u along the ring is v here; swap so chevrons run along the pipe
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) { const u = uv.getX(i), v = uv.getY(i); uv.setXY(i, u, v); }
    chev.rotation = 0;
    const pm = new THREE.MeshStandardMaterial({ map: chev, color: '#ffffff', emissive: '#1b5f9c', emissiveIntensity: 0.35, roughness: 0.25, metalness: 0.0, transparent: true, opacity: 0.88 });
    const pipe = staticMesh(g, pm, { cast: false }); scene.add(pipe);
  }

  // --- instanced backdrop: AIC machine rows, containers, trees, cliffs
  const inst = (geo, mat, list, { cast = true, receive = true } = {}) => {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((o, i) => { M.compose(V1.set(o.x, o.y || 0, o.z), QQ.setFromEuler(EE.set(0, o.ry || 0, 0)), V2.set(o.s || 1, o.sy || o.s || 1, o.s || 1)); im.setMatrixAt(i, M); if (o.c) im.setColorAt(i, C.set(o.c)); });
    im.castShadow = cast; im.receiveShadow = receive; im.matrixAutoUpdate = false; im.updateMatrix(); im.computeBoundingSphere(); scene.add(im); return im;
  };
  const machines = [];
  for (let i = 0; i < 18; i++) {
    const a = i / 18 * Math.PI * 2 + 0.17; if (a > PIPE_A0 - 0.1 && a < PIPE_A1 + 0.1 && i % 2) continue;
    const r = 21 + (i % 3) * 1.3; machines.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, ry: -a - Math.PI / 2, s: 1 + (i % 2) * 0.15 });
  }
  inst(machineGeo(), envMat, machines);
  const cont = [], tints = [PALETTE.g1, PALETTE.g2, '#d9d4c4', PALETTE.g4, '#e0b84a'];
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2 + 0.5 + rng() * 0.2, r = 25 + rng() * 3, x = Math.cos(a) * r, z = Math.sin(a) * r, ry = -a + (rng() - 0.5) * 0.3;
    cont.push({ x, z, ry, c: tints[i % tints.length] });
    if (i % 3 === 0) cont.push({ x, y: 1.3, z, ry: ry + 0.1, c: tints[(i + 2) % tints.length] });
  }
  inst(containerGeo(), envMat, cont);
  const trees = [];
  for (let i = 0; i < 80; i++) { const a = rng() * Math.PI * 2, r = 33 + rng() * 24; const hill = Math.pow((r - 26) / 60, 1.6) * 9 * 0.6; trees.push({ x: Math.cos(a) * r, y: hill - 0.3, z: Math.sin(a) * r, s: 1.3 + rng() * 1.5, ry: rng() * 6 }); }
  inst(treeGeo(), new THREE.MeshLambertMaterial({ vertexColors: true }), trees, { receive: false });
  const silos = [];
  for (const a of [0.9, 2.6, 4.0, 5.4]) silos.push({ x: Math.cos(a) * 31, z: Math.sin(a) * 31, ry: -a - Math.PI / 2, s: 1 });
  inst(siloGeo(), envMat, silos, { receive: false });
  const cliffs = [];
  for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2 + rng() * 0.3, r = 80 + rng() * 25; cliffs.push({ x: Math.cos(a) * r, y: 0, z: Math.sin(a) * r, s: 6 + rng() * 5, sy: 30 + rng() * 30, ry: rng() * 6 }); }
  inst(cliffGeo(), new THREE.MeshLambertMaterial({ vertexColors: true }), cliffs, { cast: false, receive: false });

  // grass tufts with tiny yellow flowers (instanced), off the pad
  {
    const fl = new THREE.InstancedMesh(new THREE.CircleGeometry(0.06, 5).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#f1d64a' }), 260);
    for (let i = 0; i < 260; i++) { const a = rng() * Math.PI * 2, r = PAD_R + 0.6 + Math.sqrt(rng()) * 12; M.makeTranslation(Math.cos(a) * r, 0.03, Math.sin(a) * r); fl.setMatrixAt(i, M); }
    fl.matrixAutoUpdate = false; fl.computeBoundingSphere(); scene.add(fl);
  }

  return { update() {} };
}

// ------------------------------------------------------------------ gameplay prefabs
/** ◆ like-shard: a stretched octahedron (◆ is the Endfield UI marker). */
export function shardGeometry() {
  const g = new THREE.OctahedronGeometry(0.26, 0); g.scale(0.8, 1.35, 0.8);
  return g;
}
/** 炎上くん v2: a charcoal drone with red-orange crystal spikes and one glowing visor (Endfield enemy colours). */
export function droneGeometry() {
  const P = [];
  const body = new THREE.IcosahedronGeometry(0.42, 1); body.scale(1, 0.85, 1); body.translate(0, 0.62, 0); P.push(paint(clean(body), '#2e3136'));
  const visor = new THREE.BoxGeometry(0.5, 0.12, 0.2); visor.translate(0, 0.66, 0.33); P.push(paint(clean(visor), '#ffb347'));
  for (const [ex] of [[-0.12], [0.12]]) { const e = new THREE.BoxGeometry(0.1, 0.1, 0.06); e.translate(ex, 0.66, 0.44); P.push(paint(clean(e), '#fff3d6')); }
  const spikes = [[0, 1.12, 0, 0, 0, 0.6], [0.32, 0.95, -0.05, 0, 0, -0.5], [-0.3, 0.98, 0.05, 0, 0, 0.55], [0.05, 0.92, -0.32, -0.6, 0, 0], [0.38, 0.6, 0.1, 0, 0, -1.3], [-0.38, 0.6, -0.1, 0, 0, 1.3]];
  for (const [x, y, z, rx, , rz] of spikes) { const s = new THREE.ConeGeometry(0.11, 0.42, 4); s.rotateX(rx); s.rotateZ(rz); s.translate(x, y, z); P.push(paint(clean(s), '#d2452f')); }
  const ring = new THREE.TorusGeometry(0.48, 0.035, 4, 24); ring.rotateX(Math.PI / 2); ring.translate(0, 0.45, 0); P.push(paint(clean(ring), '#ff7a2a'));
  return mergeGeometries(P);
}
