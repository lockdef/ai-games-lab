// city-render.js — procedural diorama renderer for 「町から市へ」. Every model is built here in code (no downloads).
// Look: a real Japanese river-mouth town photographed as a miniature (Honjo Naoki, small planet):
// painted flat materials, contact shadows, roofs with tile rows, a patchwork of rice paddies to the fog.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { W, H, N, B, T, P, idx, inB, windOf } from './game-core.js';
import PALETTE, { OVERLAY_RAMPS, KABE, OKUJO } from './palette.js';

const ZONE_COLOR = { [T.RES]: PALETTE.zoneRes, [T.COM]: PALETTE.zoneCom, [T.IND]: PALETTE.zoneInd };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const hash01 = (x, y, s = 0) => {
  let h = (x * 374761393 + y * 668265263 + s * 2246822519) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
function xorshift(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
const mixHex = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();

// --- geometry kit: every part carries a vertex colour and a "tint" weight ------------------------------------
// tint 1 = roof tiles (instance colour + tile rows), 0.97 = instance colour only, 0 = fixed colour.
function paint(geo, color, tint = 0) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = new THREE.Color(tint > 0 ? '#ffffff' : color), n = g.attributes.position.count;
  const col = new Float32Array(n * 3), tw = new Float32Array(n).fill(tint);
  for (let i = 0; i < n; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('tint', new THREE.BufferAttribute(tw, 1));
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (g.attributes.normal) g.deleteAttribute('normal');
  return g;
}
const place = (g, x, y, z) => { g.translate(x, y, z); return g; };
const box = (w, h, d, color, x = 0, y = 0, z = 0, tint = 0) => place(paint(new THREE.BoxGeometry(w, h, d), color, tint), x, y, z);
const cyl = (rt, rb, h, seg, color, x = 0, y = 0, z = 0, tint = 0, open = false) => place(paint(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open), color, tint), x, y, z);
const cone = (r, h, seg, color, x = 0, y = 0, z = 0, tint = 0) => place(paint(new THREE.ConeGeometry(r, h, seg, 1), color, tint), x, y, z);
function blob(r, color, x, y, z, sy = 0.85, tint = 0) {
  const g = new THREE.IcosahedronGeometry(r, 0); g.scale(1, sy, 1);
  return place(paint(g, color, tint), x, y, z);
}
function triGeo(v, tris) {
  const p = []; for (const t of tris) for (const k of t) p.push(...v[k]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); return g;
}
// Gable roof, ridge along x: the slopes take the roof tint (tile rows in the shader), the gable ends are plaster.
function gable(w, h, d, color, x = 0, y = 0, z = 0, tint = 0, endColor = PALETTE.shikkui) {
  const hw = w / 2, hd = d / 2;
  const v = [[-hw, 0, -hd], [hw, 0, -hd], [hw, h, 0], [-hw, h, 0], [-hw, 0, hd], [hw, 0, hd]];
  const g = mergeGeometries([
    paint(triGeo(v, [[0, 3, 2], [0, 2, 1], [4, 5, 2], [4, 2, 3], [0, 1, 5], [0, 5, 4]]), color, tint),
    paint(triGeo(v, [[0, 4, 3], [1, 2, 5]]), endColor, 0),
  ], false);
  return place(g, x, y, z);
}
// One sawtooth bay: a steep north light (glass) and a long south slope.
function sawBay(w, h, d, x, y, z, roofTint) {
  const hd = d / 2, hw = w / 2;
  const v = [[-hw, 0, -hd], [hw, 0, -hd], [hw, h, -hd + 0.02], [-hw, h, -hd + 0.02], [-hw, 0, hd], [hw, 0, hd]];
  return [place(paint(triGeo(v, [[3, 4, 5], [3, 5, 2], [0, 4, 3], [1, 2, 5]]), PALETTE.kawara, roofTint), x, y, z),
    place(paint(triGeo(v, [[0, 3, 2], [0, 2, 1]]), PALETTE.garasu), x, y, z)];
}
function merged(parts) {
  const out = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false);
  out.computeVertexNormals();
  return out;
}
// Red-and-white chimney (紅白煙突): open bands and a dark cap.
function chimney(r, h, x, z, base = 0, bands = 5) {
  const parts = [], bh = h / bands;
  for (let k = 0; k < bands; k++) parts.push(cyl(r * (1 - k * 0.04), r * (1 - (k - 1) * 0.04), bh, 7, k % 2 ? PALETTE.shikkui : PALETTE.beni, x, base + bh * (k + 0.5), z, 0, true));
  parts.push(cyl(r * 0.82, r * 0.82, 0.02, 7, PALETTE.sumi, x, base + h, z));
  return parts;
}

const G = PALETTE.garasu, SH = PALETTE.shikkui, KM = PALETTE.kami, KO = PALETTE.konkuri, SL = PALETTE.slate, SU = PALETTE.sumi;
// Model catalogue. Front faces +z (the road side); the renderer turns each lot to its road.
const MODELS = {
  R1: () => [box(0.54, 0.26, 0.42, SH, 0, 0.13, -0.05, 0.5), gable(0.66, 0.17, 0.54, PALETTE.kawara, 0, 0.26, -0.05, 1),
    box(0.1, 0.17, 0.02, SU, 0.15, 0.085, 0.165), box(0.17, 0.09, 0.02, G, -0.1, 0.15, 0.165),
    box(0.86, 0.07, 0.05, PALETTE.aota, 0, 0.035, 0.41), box(0.05, 0.07, 0.6, PALETTE.aota, -0.41, 0.035, 0.1), box(0.05, 0.07, 0.6, PALETTE.aota, 0.41, 0.035, 0.1)],
  R2: () => [box(0.52, 0.44, 0.42, SH, 0, 0.22, -0.06, 0.5), gable(0.62, 0.15, 0.54, PALETTE.ibushi, 0, 0.44, -0.06, 1),
    box(0.56, 0.025, 0.08, PALETTE.ibushi, 0, 0.215, 0.18), box(0.1, 0.17, 0.02, SU, 0.15, 0.085, 0.155), box(0.16, 0.09, 0.02, G, -0.11, 0.11, 0.155),
    box(0.14, 0.09, 0.02, G, -0.12, 0.33, 0.155), box(0.14, 0.09, 0.02, G, 0.12, 0.33, 0.155),
    box(0.3, 0.06, 0.09, KM, 0.1, 0.27, 0.2), box(0.84, 0.07, 0.05, PALETTE.aota, 0, 0.035, 0.41)],
  R3: () => { const p = [box(0.76, 0.66, 0.46, KM, 0, 0.33, -0.1, 0.5), box(0.8, 0.04, 0.5, SL, 0, 0.68, -0.1, 0.3), box(0.11, 0.72, 0.13, KO, -0.43, 0.36, 0.12),
      box(0.62, 0.5, 0.01, G, 0, 0.36, 0.135)];
    for (const y of [0.22, 0.44, 0.66]) p.push(box(0.76, 0.07, 0.13, SH, 0, y - 0.005, 0.2));
    for (const x of [-0.24, 0, 0.24]) p.push(box(0.07, 0.12, 0.02, SU, x, 0.06, 0.135));
    for (const y of [0.13, 0.35, 0.57]) p.push(box(0.64, 0.08, 0.01, G, 0, y, -0.335)); // back windows
    return p; },
  R4: () => { const p = [box(0.74, 1.4, 0.5, SH, 0, 0.7, -0.12, 0.5), box(0.68, 1.3, 0.01, G, 0, 0.7, 0.135), box(0.78, 0.04, 0.54, SL, 0, 1.42, -0.12, 0.3), box(0.22, 0.12, 0.18, KO, 0.15, 1.5, -0.2)];
    for (let k = 1; k <= 6; k++) p.push(box(0.78, 0.075, 0.14, KM, 0, k * 0.2 - 0.012, 0.21));
    for (let k = 0; k < 7; k++) p.push(box(0.6, 0.08, 0.01, G, 0, 0.1 + k * 0.2, -0.375)); // back windows (corridor side)
    p.push(box(0.3, 0.14, 0.02, G, -0.1, 0.07, 0.14));
    return p; },
  C1: () => [box(0.68, 0.3, 0.5, SH, 0, 0.15, -0.04, 0.5), box(0.72, 0.03, 0.54, SL, 0, 0.315, -0.04, 0.3), box(0.52, 0.15, 0.02, G, 0, 0.09, 0.215),
    box(0.64, 0.03, 0.14, PALETTE.beni, 0, 0.205, 0.28, 0.95), box(0.46, 0.09, 0.02, KM, 0, 0.27, 0.215)],
  C2: () => [box(0.6, 0.46, 0.48, KM, 0, 0.23, -0.05, 0.5), gable(0.7, 0.15, 0.58, PALETTE.ibushi, 0, 0.46, -0.05, 1), box(0.46, 0.14, 0.02, G, 0, 0.085, 0.195),
    box(0.62, 0.03, 0.14, PALETTE.beni, 0, 0.19, 0.26, 0.95), box(0.14, 0.09, 0.02, G, -0.13, 0.34, 0.195), box(0.14, 0.09, 0.02, G, 0.13, 0.34, 0.195)],
  C3: () => { const p = [box(0.7, 1.0, 0.62, KO, 0, 0.5, -0.06, 0.5), box(0.74, 0.04, 0.66, SL, 0, 1.02, -0.06, 0.3), box(0.52, 0.15, 0.02, G, 0, 0.09, 0.255),
      box(0.04, 0.48, 0.14, PALETTE.beni, 0.37, 0.6, 0.18, 0.95), box(0.14, 0.08, 0.12, SH, -0.18, 1.08, -0.2), box(0.14, 0.08, 0.12, SH, 0.05, 1.08, -0.2)];
    for (let k = 0; k < 4; k++) { p.push(box(0.62, 0.08, 0.01, G, 0, 0.3 + k * 0.2, 0.255)); p.push(box(0.58, 0.08, 0.01, G, 0, 0.3 + k * 0.2, -0.375)); }
    return p; },
  C4: () => { const p = [box(0.86, 1.5, 0.84, KM, 0, 0.75, 0, 0.5), box(0.62, 0.16, 0.6, KO, 0, 1.58, -0.05), box(0.9, 0.04, 0.88, SL, 0, 1.5, 0, 0.3),
      box(0.68, 0.18, 0.025, G, 0, 0.11, 0.425), box(0.8, 0.035, 0.12, PALETTE.beni, 0, 0.23, 0.47, 0.95),
      box(0.58, 0.22, 0.03, PALETTE.beni, 0, 1.86, 0.15, 0.95), box(0.03, 0.2, 0.03, SU, -0.22, 1.7, 0.15), box(0.03, 0.2, 0.03, SU, 0.22, 1.7, 0.15)];
    for (let k = 0; k < 6; k++) { p.push(box(0.76, 0.07, 0.01, G, 0, 0.38 + k * 0.19, 0.425)); p.push(box(0.01, 0.07, 0.7, G, 0.435, 0.38 + k * 0.19, 0)); }
    return p; },
  I1: () => [box(0.76, 0.28, 0.64, SL, 0, 0.14, -0.04), ...sawBay(0.76, 0.14, 0.213, 0, 0.28, -0.253, 1), ...sawBay(0.76, 0.14, 0.213, 0, 0.28, -0.04, 1), ...sawBay(0.76, 0.14, 0.213, 0, 0.28, 0.173, 1),
    box(0.26, 0.2, 0.02, KO, 0.16, 0.1, 0.285), box(0.1, 0.17, 0.02, SU, -0.18, 0.085, 0.285)],
  I2: () => [box(0.84, 0.42, 0.72, KO, 0, 0.21, -0.04), gable(0.9, 0.12, 0.78, PALETTE.asagi, 0, 0.42, -0.04, 1, KO), box(0.4, 0.3, 0.02, SL, 0, 0.15, 0.325),
    box(0.84, 0.06, 0.12, SL, 0, 0.03, 0.38)],
  I3: () => [box(0.66, 0.44, 0.62, SL, -0.1, 0.22, -0.02), ...sawBay(0.66, 0.16, 0.207, -0.1, 0.44, -0.227, 1), ...sawBay(0.66, 0.16, 0.207, -0.1, 0.44, -0.02, 1), ...sawBay(0.66, 0.16, 0.207, -0.1, 0.44, 0.187, 1),
    box(0.3, 0.24, 0.02, KO, -0.05, 0.12, 0.295), ...chimney(0.06, 1.05, 0.33, -0.26), box(0.2, 0.22, 0.2, KO, 0.33, 0.11, 0.18)],
  I4: () => [box(0.42, 0.46, 0.4, KO, -0.2, 0.23, 0.18), box(0.46, 0.03, 0.44, SL, -0.2, 0.475, 0.18), cyl(0.17, 0.17, 0.42, 10, SH, 0.2, 0.21, 0.18), cyl(0.17, 0.17, 0.02, 10, SL, 0.2, 0.43, 0.18),
    cyl(0.13, 0.13, 0.5, 10, SH, -0.18, 0.25, -0.26), cyl(0.13, 0.13, 0.02, 10, SL, -0.18, 0.51, -0.26), box(0.5, 0.035, 0.035, SL, 0.05, 0.36, -0.06), box(0.035, 0.035, 0.42, SL, 0.05, 0.36, 0.05),
    ...chimney(0.055, 1.2, 0.32, -0.3), box(0.2, 0.04, 0.2, PALETTE.asagi, -0.2, 0.5, 0.18, 0.95)],
  COAL: () => [box(1.7, 0.06, 1.7, KO, 0, 0.03, 0), box(1.1, 0.5, 0.62, KO, 0.18, 0.25, 0.42), gable(1.14, 0.12, 0.66, PALETTE.asagi, 0.18, 0.5, 0.42, 1, KO),
    box(0.62, 0.92, 0.6, SL, -0.3, 0.46, -0.3), box(0.66, 0.04, 0.64, SU, -0.3, 0.94, -0.3), ...chimney(0.1, 1.9, 0.42, -0.55, 0, 7), ...chimney(0.1, 1.9, 0.42, -0.1, 0, 7),
    cone(0.36, 0.22, 7, SU, -0.48, 0.11, 0.5), box(0.06, 0.06, 0.7, SL, -0.05, 0.4, 0.15), box(0.08, 0.32, 0.08, SL, 0.42, 0.16, 0.25)],
  HYDRO: () => [box(0.98, 0.32, 0.2, KO, 0, 0.1, 0), box(0.98, 0.04, 0.26, SL, 0, 0.27, 0), box(0.16, 0.1, 0.22, SU, -0.25, 0.32, 0), box(0.16, 0.1, 0.22, SU, 0.0, 0.32, 0), box(0.16, 0.1, 0.22, SU, 0.25, 0.32, 0),
    box(0.9, 0.012, 0.3, SH, 0, -0.03, 0.26), box(0.28, 0.22, 0.26, SH, 0.33, 0.11, -0.3), gable(0.32, 0.08, 0.3, PALETTE.asagi, 0.33, 0.22, -0.3, 1)],
  POLICE: () => [box(0.6, 0.4, 0.46, SH, 0, 0.2, -0.06), box(0.62, 0.05, 0.48, SU, 0, 0.405, -0.06), box(0.62, 0.025, 0.48, SL, 0, 0.44, -0.06), box(0.3, 0.025, 0.12, SL, 0.05, 0.2, 0.22),
    box(0.16, 0.16, 0.02, G, 0.05, 0.085, 0.175), box(0.06, 0.05, 0.03, PALETTE.beni, 0.05, 0.25, 0.185), box(0.14, 0.09, 0.02, G, -0.17, 0.3, 0.175), box(0.14, 0.09, 0.02, G, 0.17, 0.3, 0.175),
    box(0.24, 0.05, 0.12, SH, -0.22, 0.05, 0.36), box(0.24, 0.035, 0.12, SU, -0.22, 0.017, 0.36), box(0.12, 0.04, 0.1, G, -0.23, 0.095, 0.36)],
  PARK: () => [box(0.9, 0.012, 0.16, KM, 0, 0.006, 0.0), box(0.28, 0.03, 0.24, PALETTE.suna, 0.2, 0.015, 0.24), box(0.3, 0.035, 0.03, KO, 0.2, 0.018, 0.375), box(0.3, 0.035, 0.03, KO, 0.2, 0.018, 0.105),
    box(0.18, 0.04, 0.05, PALETTE.sabishu, -0.22, 0.05, 0.2), cyl(0.02, 0.025, 0.18, 5, PALETTE.sabishu, -0.25, 0.09, -0.24), blob(0.17, PALETTE.aota, -0.25, 0.3, -0.24),
    cyl(0.02, 0.025, 0.16, 5, PALETTE.sabishu, 0.24, 0.08, -0.26), blob(0.14, mixHex(PALETTE.aota, PALETTE.wakanae, 0.4), 0.24, 0.26, -0.26)],
  BRIDGE: () => [box(1.0, 0.05, 0.035, KO, 0, 0.1, -0.43), box(1.0, 0.05, 0.035, KO, 0, 0.1, 0.43), box(1.0, 0.08, 0.06, KO, 0, 0.03, -0.46), box(1.0, 0.08, 0.06, KO, 0, 0.03, 0.46),
    box(0.06, 0.1, 0.9, KO, 0, -0.05, 0)],
};
// visual2: lot props baked into the HIGH-tier models (Town to City dresses every lot; Honjo's towns are full of parked cars).
// No extra draw calls: the HIGH geometry of an archetype is base + props; LOW keeps the base (setQuality swaps them).
// Cars take the instance colour (the lot's roof/sign tint), so a street gets grey, dark, red and teal cars.
const carZ = (x, z) => [box(0.12, 0.062, 0.23, SH, x, 0.043, z, 0.97), box(0.108, 0.05, 0.11, G, x, 0.095, z - 0.012)]; // parked nose-in, along z
const carX = (x, z) => [box(0.23, 0.062, 0.12, SH, x, 0.043, z, 0.97), box(0.11, 0.05, 0.108, G, x - 0.012, 0.095, z)]; // parked along the road
const nobori = (x, z) => [box(0.012, 0.22, 0.012, SU, x, 0.11, z), box(0.006, 0.13, 0.05, PALETTE.beni, x, 0.15, z + 0.028, 0.95)];
const PROPS = {
  R1: () => [...carZ(0.34, 0.24), box(0.08, 0.06, 0.05, SL, -0.33, 0.03, -0.05), box(0.05, 0.05, 0.05, PALETTE.sabishu, -0.06, 0.025, 0.22), box(0.05, 0.05, 0.05, PALETTE.sabishu, 0.04, 0.025, 0.22),
    box(0.42, 0.06, 0.025, PALETTE.haijiro, -0.2, 0.03, 0.46), box(0.025, 0.06, 0.5, PALETTE.haijiro, -0.46, 0.03, 0.2), blob(0.07, mixHex(PALETTE.aota, PALETTE.sugimori, 0.35), -0.36, 0.09, 0.37)], // ブロック塀 + 植木
  R2: () => [...carZ(0.34, 0.27), box(0.08, 0.06, 0.05, SL, -0.31, 0.03, -0.06), box(0.07, 0.05, 0.04, SL, 0.18, 0.3, 0.2),
    box(0.42, 0.06, 0.025, PALETTE.konkuri, -0.2, 0.03, 0.46), box(0.025, 0.06, 0.5, PALETTE.konkuri, -0.46, 0.03, 0.2), blob(0.06, mixHex(PALETTE.aota, PALETTE.sugimori, 0.35), -0.4, 0.08, 0.3), blob(0.06, PALETTE.aota, -0.4, 0.08, 0.1)],
  R3: () => [...carX(-0.2, 0.41), ...carX(0.16, 0.41)],
  R4: () => [...carX(-0.22, 0.42), ...carX(0.14, 0.42), box(0.3, 0.04, 0.08, SL, 0.25, 0.02, 0.33)],
  C1: () => [...carX(-0.2, 0.43), ...carX(0.1, 0.43), box(0.07, 0.13, 0.05, SH, 0.3, 0.065, 0.25, 0.95), ...nobori(-0.38, 0.3)],
  C2: () => [...nobori(-0.34, 0.31), ...nobori(0.34, 0.31), box(0.07, 0.13, 0.05, SH, 0.22, 0.065, 0.3, 0.95)],
  C3: () => [...carX(-0.18, 0.41), ...carX(0.14, 0.41)],
  I1: () => [box(0.1, 0.05, 0.1, PALETTE.sabishu, -0.3, 0.025, 0.4), box(0.1, 0.05, 0.1, PALETTE.sabishu, -0.3, 0.075, 0.4), box(0.1, 0.05, 0.1, PALETTE.sabishu, -0.18, 0.025, 0.41)],
};
const CEDAR = () => merged([cyl(0.028, 0.038, 0.2, 5, PALETTE.sabishu, 0, 0.1, 0), cone(0.2, 0.4, 7, PALETTE.sugimori, 0, 0.36, 0, 0.97), cone(0.15, 0.3, 7, PALETTE.sugimori, 0, 0.56, 0, 0.97)]);
const BROAD = () => merged([cyl(0.028, 0.038, 0.22, 5, PALETTE.sabishu, 0, 0.11, 0), blob(0.21, PALETTE.aota, 0, 0.38, 0, 0.85, 0.97), blob(0.13, PALETTE.aota, 0.1, 0.5, 0.05, 0.85, 0.97)]);
const CAR = () => merged([box(0.26, 0.07, 0.13, SH, 0, 0.055, 0, 0.97), box(0.14, 0.06, 0.12, G, -0.02, 0.115, 0), box(0.27, 0.025, 0.14, SU, 0, 0.0125, 0)]);
// glass facade per model for the unpowered flicker: [front z, centre y, width, height]
const FACADE = { R1: [0.178, 0.15, 0.2, 0.1], R2: [0.168, 0.33, 0.4, 0.1], R3: [0.142, 0.36, 0.62, 0.5], R4: [0.142, 0.7, 0.68, 1.3], C1: [0.228, 0.09, 0.52, 0.15], C2: [0.208, 0.34, 0.4, 0.1], C3: [0.264, 0.6, 0.62, 0.7], C4: [0.434, 0.85, 0.76, 1.0] };
const TALL = new Set(['R3', 'R4', 'C3', 'C4']);
const ROOF_TINTS = [PALETTE.kawara, PALETTE.ibushi, PALETTE.sabishu, PALETTE.asagi, PALETTE.kawara];
const SIGN_TINTS = [PALETTE.beni, PALETTE.asagi, PALETTE.sabishu, PALETTE.rokusho, PALETTE.beni];
const IND_TINTS = [PALETTE.asagi, PALETTE.kawara, PALETTE.slate, PALETTE.asagi];

// Materials: painted-model look (roughness 0.85). Tint parts take the instance colour; tile roofs get row lines.
function modelMaterial() {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float tint;\nuniform vec3 uKabe[5];\nuniform vec3 uOkujo[4];\nvarying float vTint;\nvarying vec3 vObj;')
      .replace('#include <color_vertex>', `#include <color_vertex>
vTint = tint; vObj = position;
#ifdef USE_INSTANCING_COLOR
if (tint > 0.4 && tint < 0.6) { float hh = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453); vColor.xyz = uKabe[int(hh * 4.999)]; }
else if (tint > 0.25 && tint < 0.35) { float h2 = fract(sin(dot(instanceMatrix[3].xz, vec2(39.35, 11.13))) * 24634.63); vColor.xyz = uOkujo[int(h2 * 3.999)]; }
else vColor.xyz = color.xyz * mix(vec3(1.0), instanceColor.xyz, tint);
#endif`);
    sh.uniforms.uKabe = { value: KABE.map((h) => new THREE.Color(h)) };
    sh.uniforms.uOkujo = { value: OKUJO.map((h) => new THREE.Color(h)) };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTint;\nvarying vec3 vObj;')
      .replace('#include <color_fragment>', '#include <color_fragment>\nif (vTint > 0.99) { float row = fract(vObj.z * 30.0); diffuseColor.rgb *= 0.86 + 0.14 * smoothstep(0.06, 0.2, row); }');
  };
  m.customProgramCacheKey = () => 'machi-model-v4';
  return m;
}

// --- terrain outside the board: paddies with levees, forested hills to the NW, beach and sea to the fog ----------
export function coastZ(x, seed) { return 9.0 + Math.sin((x + 11.5) * 0.45 + seed) * 0.8; }
const TERRAIN_GLSL = `
uniform float uSeed, uRiverX, uRoadZ;
uniform vec3 cWakanae, cAota, cSugi, cKawa, cUmi, cOki, cSuna, cAze, cHatake, cNamari, cLine, cSumi, cTanbo, cSanae, cMugi, cKarita, cAsase;
uniform vec2 uHam[8];
uniform float uCoast[24];
varying vec3 vTW;
float th21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(th21(i), th21(i + vec2(1.0, 0.0)), f.x), mix(th21(i + vec2(0.0, 1.0)), th21(i + vec2(1.0, 1.0)), f.x), f.y); }
float tCoast(float x){ return 9.0 + sin((x + 11.5) * 0.45 + uSeed) * 0.8; }
float tRiver(float z){ float k = clamp((-12.0 - z) / 6.0, 0.0, 1.0); return uRiverX + sin((z + 12.0) * 0.23) * 1.6 * k; }
// 浅瀬: a pale band along the shore, then the bay, then the open sea (ISLANDERS-style shore readability, natural colours)
vec3 seaCol(float d){
  if (d < 2.4) return mix(cAsase, cUmi, smoothstep(0.1, 2.4, d));
  return mix(cUmi, cOki, smoothstep(6.0, 16.0, d));
}
// distance from a point on the board's water to the board's stepped shore (tile columns, uCoast = world z of the first sea row)
float boardShore(vec2 p){
  int c = int(clamp(floor(p.x + 12.0), 0.0, 23.0));
  float d = 99.0;
  for (int k = -1; k <= 1; k++) {
    int j = c + k; if (j < 0 || j > 23) continue;
    float x0 = float(j) - 12.0, dx = max(max(x0 - p.x, p.x - (x0 + 1.0)), 0.0);
    d = min(d, length(vec2(dx, max(0.0, p.y - uCoast[j]))));
  }
  return d;
}
// past the board edge the land loses half its saturation and lifts toward 空 over 8 units (Sakurai #030; Dorfromantik's value check)
vec3 haze(vec3 c, float ob){ float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); return mix(c, mix(vec3(l), c, 0.5) * 0.85 + vec3(0.118, 0.126, 0.129), ob * 0.7); }
vec3 terrainCol(vec3 w){
  vec2 p = w.xz;
  if (abs(p.x) < 12.0 && abs(p.y) < 12.0) return seaCol(boardShore(p)); // only the board's sea tiles leave this visible
  float cz = tCoast(p.x);
  if (p.y > cz + 0.3) return seaCol(p.y - cz - 0.3);
  if (p.y > cz - 0.5) return cSuna;
  if (p.y < -11.9) { float dr = abs(p.x - tRiver(p.y)); if (dr < 0.5) return cKawa; if (dr < 0.62) return cAze; }
  if (p.x < -11.9 && abs(p.y - uRoadZ) < 0.42) { float e = abs(p.y - uRoadZ); return (e > 0.33 && e < 0.37) ? cLine : cNamari; }
  if (w.y > 0.22 + 0.14 * (vn(p * 0.6) - 0.5)) { // wooded hill: a canopy of round crowns, cedar stands and broadleaf patches
    vec2 q = p * 1.5 + 0.5 * (vec2(vn(p * 0.8), vn(p * 0.8 + 4.1)) - 0.5), c0 = floor(q), bc = c0, bd = vec2(0.0); float best = 0.0; // warped so the crowns do not line up in rows
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { // overlapping crowns of varied size (no lattice)
      vec2 c = c0 + vec2(float(i), float(j));
      vec2 d = q - (c + 0.5 + (vec2(th21(c + 1.7), th21(c + 5.3)) - 0.5) * 1.0);
      float r = 0.34 + 0.44 * th21(c + 3.3); // centres anywhere in the cell, radius 0.34-0.78 (< 1.0, so the 3x3 search still sees every crown)
      float k = 1.0 - smoothstep(r * 0.35, r, length(d));
      if (k > best) { best = k; bc = c; bd = d / r * 0.5; }
    }
    float crown = best, side = clamp(0.5 + 0.8 * dot(bd, vec2(-0.94, 0.35)), 0.0, 1.0); // lit on the WSW sun side
    float fade = smoothstep(140.0, 220.0, distance(w, cameraPosition));
    crown = mix(crown, 0.6, fade); side = mix(side, 0.5, fade);
    float stand = smoothstep(0.35, 0.75, vn(p * 0.3 + uSeed));
    vec3 lit = mix(cSugi, cAota, 0.12 + 0.7 * stand), gap = mix(cSugi, cSumi, 0.25); // softer rims: no scale pattern
    return mix(gap, lit, crown * (0.45 + 0.55 * side)) * (0.84 + 0.32 * th21(bc + 9.0));
  }
  float ob = smoothstep(0.5, 8.0, max(abs(p.x), abs(p.y)) - 12.0);
  for (int k = 0; k < 8; k++) { // 屋敷地: each hamlet stands on its own dry yard and kitchen garden, not on the paddy grid
    vec2 d = abs(p - uHam[k] + vec2(0.0, 0.25)) - vec2(2.2, 0.95);
    if (length(max(d, 0.0)) < 0.35) return haze(th21(floor(p * 2.5) + 3.1) > 0.62 ? cHatake : cAze, ob);
  }
  vec2 sz = vec2(2.6, 1.7);
  float row = floor(p.y / sz.y), sh = mod(row, 2.0) * 1.3; // plots in offset rows, not a chequerboard
  vec2 cell = vec2(floor((p.x + sh) / sz.x), row), f = vec2(fract((p.x + sh) / sz.x), fract(p.y / sz.y));
  vec2 ed = min(f, 1.0 - f) * sz;
  float lev = 1.0 - smoothstep(90.0, 150.0, distance(w, cameraPosition)); // far levees fade instead of aliasing into a grid
  vec3 fc = (min(ed.x, ed.y) < 0.04 && lev > 0.5) ? cAze : fieldCol(vn(cell * 0.3 + uSeed * 0.7), th21(cell + uSeed * 1.37), th21(cell + 7.1));
  return haze(fc, ob); // the board is the highest-contrast area sideways as well as in depth
}`;
// One field colour rule for the board's farmland (JS) and the plain outside (GLSL): crops come in clusters (low-frequency
// noise c), the rest is 青田 and 早苗 with a rare 畑 (Dorfromantik: patches of a few colours, not a confetti of them).
const FIELD_GLSL = `
vec3 fieldCol(float c, float n, float m){
  if (c > 0.68) return n < 0.4 ? cMugi : n < 0.75 ? cKarita : cHatake;
  if (n < 0.05) return cHatake;
  return mix(cTanbo, cSanae, m * 0.6);
}`;
function fieldColor(c, n, m) {
  if (c > 0.68) return n < 0.4 ? PALETTE.mugi : n < 0.75 ? PALETTE.karita : PALETTE.hatake;
  if (n < 0.05) return PALETTE.hatake;
  return mixHex(PALETTE.tanbo, PALETTE.sanae, m * 0.6);
}
function valueNoise(x, y, s) { // the same smooth value noise as vn() in the shader, on integer-hash corners
  const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy; fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash01(ix, iy, s), b = hash01(ix + 1, iy, s), c = hash01(ix, iy + 1, s), d = hash01(ix + 1, iy + 1, s);
  return (a + (b - a) * fx) * (1 - fy) + (c + (d - c) * fx) * fy;
}
function terrainMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvTW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + TERRAIN_GLSL.replace('vec3 terrainCol(', FIELD_GLSL + '\nvec3 terrainCol('))
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = terrainCol(vTW);');
  };
  m.customProgramCacheKey = () => 'machi-terrain-v10';
  return m;
}

function softShadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 4, 32, 32, 31);
  g.addColorStop(0, 'rgba(0,0,0,.55)'); g.addColorStop(0.55, 'rgba(0,0,0,.3)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function puffTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 3, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,.9)'); g.addColorStop(0.6, 'rgba(255,255,255,.45)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}
function lightningTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = PALETTE.kami; x.strokeStyle = PALETTE.sumi; x.lineWidth = 4;
  x.beginPath(); x.arc(32, 32, 28, 0, Math.PI * 2); x.fill(); x.stroke();
  x.fillStyle = PALETTE.powerOn; x.lineJoin = 'round'; x.lineWidth = 3;
  x.beginPath(); x.moveTo(36, 9); x.lineTo(19, 35); x.lineTo(30, 35); x.lineTo(26, 56); x.lineTo(45, 27); x.lineTo(34, 27); x.closePath(); x.fill(); x.stroke();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function isRoadAt(g, x, y) { return inB(x, y) && g.t[idx(x, y)] === T.ROAD; }
function treeTint(which, c) {
  return which === 'cedar' ? (c < 0.5 ? PALETTE.sugimori : mixHex(PALETTE.sugimori, PALETTE.aota, 0.3)) : (c < 0.55 ? PALETTE.aota : mixHex(PALETTE.aota, PALETTE.wakanae, 0.35));
}

export class CityRenderer {
  constructor(scene) {
    this.scene = scene;
    this.time = 0; this.low = false; this.overlay = 'none'; this.overlayDirty = true;
    this.anims = new Map(); this.syncCount = 0; this.worldSeed = -1;
    this.rand = xorshift(11);
    this._v = new THREE.Vector3(); this._s = new THREE.Vector3(); this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler();
    this._raycaster = new THREE.Raycaster(); this._ndc = new THREE.Vector2(); this._plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.02);
    this.modelMat = modelMaterial();
    this.makeTerrain();
    this.makeWater();
    this.makeInstancedMeshes();
    this.makeOverlay();
    this.makeGhosts();
  }
  tileX(x) { return x - W / 2 + 0.5; }
  tileZ(y) { return y - H / 2 + 0.5; }
  tilePos(x, y, h = 0) { return new THREE.Vector3(this.tileX(x), h, this.tileZ(y)); }

  // ---------------------------------------------------------------- terrain
  makeTerrain() {
    const c = (h) => new THREE.Color(h);
    this.terrainUniforms = {
      uSeed: { value: 1 }, uRiverX: { value: 0 }, uRoadZ: { value: 0 },
      cWakanae: { value: c(PALETTE.wakanae) }, cAota: { value: c(PALETTE.aota) }, cSugi: { value: c(PALETTE.sugimori) }, cKawa: { value: c(PALETTE.kawa) },
      cUmi: { value: c(PALETTE.umi) }, cOki: { value: c(PALETTE.oki) }, cSuna: { value: c(PALETTE.suna) }, cAze: { value: c(PALETTE.aze) },
      cHatake: { value: c(PALETTE.hatake) }, cNamari: { value: c(PALETTE.namari) }, cLine: { value: c(PALETTE.whiteLine) }, cSumi: { value: c(PALETTE.sumi) }, uHam: { value: Array.from({ length: 8 }, () => new THREE.Vector2(999, 999)) },
      cTanbo: { value: c(PALETTE.tanbo) }, cSanae: { value: c(PALETTE.sanae) }, cMugi: { value: c(PALETTE.mugi) }, cKarita: { value: c(PALETTE.karita) }, cAsase: { value: c(PALETTE.asase) }, uCoast: { value: new Array(W).fill(99) },
    };
    this.terrain = new THREE.Mesh(this.terrainGeometry(), terrainMaterial(this.terrainUniforms));
    this.terrain.receiveShadow = true;
    this.scene.add(this.terrain);
    this.farTrees = [];
  }
  terrainGeometry() { const seg = this.low ? 80 : 120, geo = new THREE.PlaneGeometry(220, 220, seg, seg); geo.rotateX(-Math.PI / 2); return geo; }
  applyTerrainHeights() {
    const pos = this.terrain.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) pos.setY(i, this.terrainHeight(pos.getX(i), pos.getZ(i)));
    pos.needsUpdate = true; this.terrain.geometry.computeVertexNormals();
  }
  terrainHeight(x, z) {
    const s = this.world;
    const cz = coastZ(x, s.seed);
    if (z > cz + 0.3) return -0.07;
    if (Math.abs(x) < 12.4 && Math.abs(z) < 12.4) return -0.09;
    if (z > cz - 0.5) return -0.035;
    const out = smooth(12.4, 17, Math.max(Math.abs(x), Math.abs(z)));
    const u = (-x - z) / Math.SQRT2;
    const n = 0.55 * Math.sin(x * 0.29 + z * 0.13 + s.seed) + 0.35 * Math.sin(x * 0.61 - z * 0.47) + 0.2 * Math.sin(z * 0.9 + x * 0.2);
    let h = (smooth(13, 34, u) * 5.4 + smooth(-13, -40, z) * 2.6 + smooth(14, 40, -x) * 1.2) * (1 + 0.35 * n) * out;
    if (z < -11.9) { const dr = Math.abs(x - this.riverXAt(z)); if (dr < 1.4) h = Math.min(h, -0.04 + dr * 0.25); }
    if (x < -11.9 && Math.abs(z - s.roadZ) < 1.2) h = Math.min(h, -0.02 + Math.max(0, Math.abs(z - s.roadZ) - 0.45) * 0.6);
    return Math.max(-0.04, h - 0.02);
  }
  riverXAt(z) { const k = clamp((-12 - z) / 6, 0, 1); return this.world.riverX + Math.sin((z + 12) * 0.23) * 1.6 * k; }
  setWorld(g) {
    if (this.worldSeed === g.seed && this.worldBase === g.base) return;
    this.worldSeed = g.seed; this.worldBase = g.base;
    let rx = W / 2; for (let x = 0; x < W; x++) if (g.base[idx(x, 0)] === B.RIVER) { rx = x; break; }
    this.world = { seed: g.seed, riverX: this.tileX(rx), roadZ: this.tileZ((g.edgeRoad / W) | 0) };
    const u = this.terrainUniforms; u.uSeed.value = g.seed; u.uRiverX.value = this.world.riverX; u.uRoadZ.value = this.world.roadZ;
    for (let x = 0; x < W; x++) { let z = 99; for (let y = 0; y < H; y++) if (g.base[idx(x, y)] === B.SEA) { z = y - H / 2; break; } u.uCoast.value[x] = z; }
    this.applyTerrainHeights();
    // Trees on the hills; a few lone trees and shrine groves (鎮守の森) in the paddies.
    const r = xorshift(g.seed * 977 + 5); this.farTrees = [];
    for (let k = 0; k < 9000 && this.farTrees.length < 1400; k++) {
      const x = -70 + r() * 110, z = -75 + r() * 95;
      if (Math.abs(x) < 12.8 && Math.abs(z) < 12.8) continue;
      if (z > coastZ(x, g.seed) - 0.7) continue;
      if (z < -11.9 && Math.abs(x - this.riverXAt(z)) < 0.8) continue;
      if (x < -11.9 && Math.abs(z - this.world.roadZ) < 0.7) continue;
      const h = this.terrainHeight(x, z);
      const grove = Math.sin(x * 0.7 + g.seed) * Math.sin(z * 0.53) > 0.93;
      const ok = h > 0.25 ? r() < 0.92 : grove ? r() < 0.8 : r() < 0.012;
      if (!ok) continue;
      this.farTrees.push({ x, y: h - 0.02, z, s: (h > 0.25 ? 1.1 : 0.9) + r() * 0.7, cedar: h > 0.25 ? r() < 0.62 : r() < 0.35, c: r() });
    }
    // 集落: farm hamlets behind a row of 屋敷林 on the plain outside the board (at least 3.5 units off the board edge)
    this.hamlets = []; const hr = xorshift(g.seed * 613 + 9);
    for (let k = 0; k < 600 && this.hamlets.length < 8; k++) {
      const cx = -34 + hr() * 70, cz = -36 + hr() * 42;
      if (Math.max(Math.abs(cx), Math.abs(cz)) < 15.5 || cz > coastZ(cx, g.seed) - 2.5 || this.terrainHeight(cx, cz) > 0.15 || (cz < -11.9 && Math.abs(cx - this.riverXAt(cz)) < 3.4) || (cx < -11.9 && Math.abs(cz - this.world.roadZ) < 2.4) || this.hamlets.some((h) => Math.hypot(h.cx - cx, h.cz - cz) < 7)) continue;
      const r = xorshift(g.seed * 31 + k * 7 + 1), S = [[-0.95, -0.5], [0, -0.5], [0.95, -0.5], [-0.95, 0.5], [0, 0.5], [0.95, 0.5], [-1.9, 0], [1.9, 0]];
      for (let i = 7; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [S[i], S[j]] = [S[j], S[i]]; }
      const houses = S.slice(0, 4 + Math.floor(r() * 4)).map(([ox, oz]) => ({ x: cx + ox, z: cz + oz, ry: Math.floor(r() * 4) * Math.PI / 2, key: r() < 0.7 ? 'R1' : 'R2', c: r() }));
      const trees = [0, 1, 2, 3, 4].map((t) => ({ x: cx - 1.8 + t * 0.9 + (r() - 0.5) * 0.3, z: cz - 1.3, w: r() < 0.6 ? 'cedar' : 'broad', s: 0.9 + r() * 0.3, c: r() }));
      this.hamlets.push({ cx, cz, houses, trees });
    }
    this.terrainUniforms.uHam.value.forEach((v, k) => { const h = this.hamlets[k]; v.set(h ? h.cx : 999, h ? h.cz : 999); });
    this.buildWaterSurface(g);
    this.farDirty = true;
  }

  // ---------------------------------------------------------------- water
  makeWater() {
    // Flow lines on the river, a swash band and short wave dashes on the sea; flat colour lines, no glow.
    this.waterMat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uFoam: { value: new THREE.Color(PALETTE.whiteLine) }, uSeed: { value: 1 } },
      vertexShader: 'attribute float kind; varying float vK; varying vec2 vW; void main(){ vK=kind; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `uniform float uTime, uSeed; uniform vec3 uFoam; varying float vK; varying vec2 vW;
float h21(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 15731.743); }
void main(){
  float a = 0.0;
  if (vK < 0.5) {
    vec2 q = vec2(vW.x * 5.0, vW.y * 1.4 - uTime * 0.35);
    vec2 c = floor(q); float f = fract(q.y);
    float on = step(0.72, h21(c)) * smoothstep(0.0, 0.12, f) * (1.0 - smoothstep(0.32, 0.5, f));
    a = on * 0.22 * smoothstep(0.08, 0.2, fract(q.x)) * (1.0 - smoothstep(0.8, 0.92, fract(q.x)));
  } else {
    float cz = 9.0 + sin((vW.x + 11.5) * 0.45 + uSeed) * 0.8;
    float d = vW.y - cz;
    if (d < 0.0) discard;
    float swell = fract(d * 0.9 - uTime * 0.18);
    float band = smoothstep(0.0, 0.06, swell) * (1.0 - smoothstep(0.1, 0.2, swell)) * (1.0 - smoothstep(0.5, 3.0, d));
    vec2 q = vec2(vW.x * 2.2, vW.y * 3.0 - uTime * 0.25); vec2 c = floor(q);
    float dash = step(0.86, h21(c)) * smoothstep(0.1, 0.3, fract(q.y)) * (1.0 - smoothstep(0.4, 0.6, fract(q.y))) * smoothstep(0.1, 0.25, fract(q.x)) * (1.0 - smoothstep(0.6, 0.9, fract(q.x)));
    a = band * 0.55 + dash * 0.16 * (1.0 - smoothstep(4.0, 18.0, d));
  }
  if (a < 0.01) discard;
  gl_FragColor = vec4(uFoam, a);
}`,
      transparent: true, depthWrite: false,
    });
    this.waterSurface = new THREE.Mesh(new THREE.BufferGeometry(), this.waterMat);
    this.waterSurface.renderOrder = 1; this.waterSurface.frustumCulled = false;
    this.scene.add(this.waterSurface);
  }
  buildWaterSurface(g) {
    const pos = [], kind = [];
    const quad = (x0, z0, x1, z1, y, k) => { for (const [x, z] of [[x0, z0], [x1, z1], [x1, z0], [x0, z0], [x0, z1], [x1, z1]]) { pos.push(x, y, z); kind.push(k); } };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const b = g.base[idx(x, y)];
      if (b !== B.RIVER && b !== B.SEA) continue;
      const cx = this.tileX(x), cz = this.tileZ(y);
      quad(cx - 0.5, cz - 0.5, cx + 0.5, cz + 0.5, -0.05, b === B.RIVER ? 0 : 1);
    }
    // the sea beyond the board and the river upstream share the same surface shader
    quad(-110, -12, -12, 110, -0.055, 1); quad(12, -12, 110, 110, -0.055, 1); quad(-12, 12, 12, 110, -0.055, 1);
    for (let z = -12; z > -80; z -= 1) {
      const a = this.riverXAt(z), b2 = this.riverXAt(z - 1);
      pos.push(a - 0.5, -0.03, z, b2 - 0.5, -0.03, z - 1, a + 0.5, -0.03, z, a + 0.5, -0.03, z, b2 - 0.5, -0.03, z - 1, b2 + 0.5, -0.03, z - 1);
      for (let k = 0; k < 6; k++) kind.push(0);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('kind', new THREE.Float32BufferAttribute(kind, 1));
    this.waterSurface.geometry.dispose(); this.waterSurface.geometry = geo;
    this.waterMat.uniforms.uSeed.value = g.seed;
  }

  // ---------------------------------------------------------------- board tiles
  tileBaseColor(g, x, y) {
    const i = idx(x, y), t = g.t[i], b = g.base[i], h = hash01(x, y, 2);
    if (t === T.ROAD) return b === B.RIVER ? PALETTE.kawa : PALETTE.namari;
    // lots: a built lot shows its ground (garden gravel, shop paving, factory yard) with a light wash of the zone colour;
    // a zoned empty lot is graded earth (造成地) washed 55% with the zone colour and roped in a darker zone colour (rebuildBoard),
    // so R/C/I read on an empty lot at play distance and never match 刈田 or 麦
    if (t === T.RES) return g.lvl[i] ? mixHex(PALETTE.jari, PALETTE.zoneRes, 0.2) : mixHex(PALETTE.sarachi, PALETTE.zoneRes, 0.55);
    if (t === T.COM) return g.lvl[i] ? mixHex(PALETTE.konkuri, PALETTE.zoneCom, 0.18) : mixHex(PALETTE.sarachi, PALETTE.zoneCom, 0.55);
    if (t === T.IND) return g.lvl[i] ? mixHex(PALETTE.kojo, PALETTE.zoneInd, 0.18) : mixHex(PALETTE.sarachi, PALETTE.zoneInd, 0.55);
    if (t === T.COAL || t === T.POLICE) return PALETTE.konkuri;
    if (t === T.HYDRO || b === B.RIVER) return PALETTE.kawa;
    if (t === T.PARK) return PALETTE.aota;
    if (b === B.SEA) return PALETTE.umi;
    if (b === B.FOREST) return mixHex(PALETTE.sugimori, PALETTE.aota, 0.3 + h * 0.2);
    // undeveloped land is farmland in plots of 3x2 tiles, rows offset like real paddies (the town grows over it)
    const [px, py] = this.plotOf(x, y);
    return fieldColor(valueNoise(px * 0.45, py * 0.45, 21 + (g.seed % 97)), hash01(px, py, 5), hash01(px, py, 6));
  }
  plotOf(x, y) { const py = y >> 1; return [Math.floor((x + (py & 1) * 2) / 3), py]; }
  rebuildBoard(g) {
    const pos = [], col = [], nor = [];
    const c = new THREE.Color();
    const quad = (x0, z0, x1, z1, y, color) => {
      c.set(color);
      for (const [x, z] of [[x0, z0], [x1, z1], [x1, z0], [x0, z0], [x0, z1], [x1, z1]]) { pos.push(x, y, z); nor.push(0, 1, 0); col.push(c.r, c.g, c.b); }
    };
    const wall = (xa, za, xb, zb, y0, y1, color, nx, nz) => {
      c.set(color);
      for (const [x, y, z] of [[xa, y0, za], [xb, y1, zb], [xb, y0, zb], [xa, y0, za], [xa, y1, za], [xb, y1, zb]]) { pos.push(x, y, z); nor.push(nx, 0, nz); col.push(c.r, c.g, c.b); }
    };
    const isWater = (x, y) => !inB(x, y) || g.base[idx(x, y)] === B.RIVER || g.base[idx(x, y)] === B.SEA;
    const WY = -0.06, LINE = PALETTE.whiteLine;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = idx(x, y), t = g.t[i], b = g.base[i], cx = this.tileX(x), cz = this.tileZ(y);
      const water = b === B.RIVER || b === B.SEA;
      const top = water ? WY : t === T.ROAD ? 0.012 : 0.0;
      if (b !== B.SEA) quad(cx - 0.5, cz - 0.5, cx + 0.5, cz + 0.5, top, this.tileBaseColor(g, x, y)); // the sea is the terrain's shore shader
      if (water) { // stone revetment (護岸) where water meets land
        const bank = PALETTE.slate;
        if (inB(x - 1, y) && !isWater(x - 1, y)) wall(cx - 0.5, cz + 0.5, cx - 0.5, cz - 0.5, WY, 0.0, bank, 1, 0);
        if (inB(x + 1, y) && !isWater(x + 1, y)) wall(cx + 0.5, cz - 0.5, cx + 0.5, cz + 0.5, WY, 0.0, bank, -1, 0);
        if (inB(x, y - 1) && !isWater(x, y - 1)) wall(cx - 0.5, cz - 0.5, cx + 0.5, cz - 0.5, WY, 0.0, bank, 0, 1);
        if (inB(x, y + 1) && !isWater(x, y + 1)) wall(cx + 0.5, cz + 0.5, cx - 0.5, cz + 0.5, WY, 0.0, bank, 0, -1);
      } else { // perimeter skirt so the board edge never shows a gap to the fields
        const sk = this.tileBaseColor(g, x, y), lo = -0.12;
        if (x === 0) wall(cx - 0.5, cz + 0.5, cx - 0.5, cz - 0.5, lo, top, sk, -1, 0);
        if (x === W - 1) wall(cx + 0.5, cz - 0.5, cx + 0.5, cz + 0.5, lo, top, sk, 1, 0);
        if (y === 0) wall(cx + 0.5, cz - 0.5, cx - 0.5, cz - 0.5, lo, top, sk, 0, -1);
        if (y === H - 1) wall(cx - 0.5, cz + 0.5, cx + 0.5, cz + 0.5, lo, top, sk, 0, 1);
      }
      if (!water && !t) { // a sand strip where the board's land meets the sea (the beach outside the board continues)
        const sea = (xx, yy) => inB(xx, yy) && g.base[idx(xx, yy)] === B.SEA, S = PALETTE.suna, sy = 0.002;
        if (sea(x, y + 1)) quad(cx - 0.5, cz + 0.16, cx + 0.5, cz + 0.5, sy, S);
        if (sea(x, y - 1)) quad(cx - 0.5, cz - 0.5, cx + 0.5, cz - 0.16, sy, S);
        if (sea(x - 1, y)) quad(cx - 0.5, cz - 0.5, cx - 0.16, cz + 0.5, sy, S);
        if (sea(x + 1, y)) quad(cx + 0.16, cz - 0.5, cx + 0.5, cz + 0.5, sy, S);
      }
      if (!water && !t && b === B.LAND) { // 畦: levees only between plots (3x2 tiles), so the board reads as fields, not a grid
        const e = 0.04, ly = 0.003, A = PALETTE.aze;
        const farm = (xx, yy) => inB(xx, yy) && !g.t[idx(xx, yy)] && g.base[idx(xx, yy)] === B.LAND;
        const [px, py] = this.plotOf(x, y), other = (xx, yy) => { const [qx, qy] = this.plotOf(xx, yy); return qx !== px || qy !== py; };
        if (farm(x - 1, y) && other(x - 1, y)) quad(cx - 0.5, cz - 0.5, cx - 0.5 + e, cz + 0.5, ly, A);
        if (farm(x, y - 1) && other(x, y - 1)) quad(cx - 0.5, cz - 0.5, cx + 0.5, cz - 0.5 + e, ly, A);
        const rim = (xx, yy) => inB(xx, yy) && !farm(xx, yy) && g.base[idx(xx, yy)] !== B.SEA; // a levee rim against roads, lots, woods, river
        if (rim(x - 1, y)) quad(cx - 0.5, cz - 0.5, cx - 0.5 + e, cz + 0.5, ly, A);
        if (rim(x + 1, y)) quad(cx + 0.5 - e, cz - 0.5, cx + 0.5, cz + 0.5, ly, A);
        if (rim(x, y - 1)) quad(cx - 0.5, cz - 0.5, cx + 0.5, cz - 0.5 + e, ly, A);
        if (rim(x, y + 1)) quad(cx - 0.5, cz + 0.5 - e, cx + 0.5, cz + 0.5, ly, A);
      }
      if (t === T.ROAD) {
        const ly = (water ? 0.07 : top) + 0.004;
        if (water) quad(cx - 0.5, cz - 0.45, cx + 0.5, cz + 0.45, 0.07, PALETTE.namari);
        const e = 0.09, w2 = 0.035;
        const nW = isRoadAt(g, x - 1, y) || (x === 0 && i === g.edgeRoad), nE = isRoadAt(g, x + 1, y), nN = isRoadAt(g, x, y - 1), nS = isRoadAt(g, x, y + 1);
        if (!nN) quad(cx - 0.5 + (nW ? 0 : e), cz - 0.5 + e, cx + 0.5 - (nE ? 0 : e), cz - 0.5 + e + w2, ly, LINE);
        if (!nS) quad(cx - 0.5 + (nW ? 0 : e), cz + 0.5 - e - w2, cx + 0.5 - (nE ? 0 : e), cz + 0.5 - e, ly, LINE);
        if (!nW) quad(cx - 0.5 + e, cz - 0.5 + (nN ? 0 : e), cx - 0.5 + e + w2, cz + 0.5 - (nS ? 0 : e), ly, LINE);
        if (!nE) quad(cx + 0.5 - e - w2, cz - 0.5 + (nN ? 0 : e), cx + 0.5 - e, cz + 0.5 - (nS ? 0 : e), ly, LINE);
        if (nW && nE && !nN && !nS) { quad(cx - 0.34, cz - 0.012, cx - 0.12, cz + 0.012, ly, LINE); quad(cx + 0.12, cz - 0.012, cx + 0.34, cz + 0.012, ly, LINE); }
        if (nN && nS && !nW && !nE) { quad(cx - 0.012, cz - 0.34, cx + 0.012, cz - 0.12, ly, LINE); quad(cx - 0.012, cz + 0.12, cx + 0.012, cz + 0.34, ly, LINE); }
      }
      if ((t === T.RES || t === T.COM || t === T.IND) && g.lvl[i] === 0) { // surveyed plot: a rope in the zone colour between the stakes
        const e = 0.07, w2 = 0.10, ly = 0.004, R = mixHex(ZONE_COLOR[t], PALETTE.sumi, 0.25);
        quad(cx - 0.5 + e, cz - 0.5 + e, cx + 0.5 - e, cz - 0.5 + e + w2, ly, R); quad(cx - 0.5 + e, cz + 0.5 - e - w2, cx + 0.5 - e, cz + 0.5 - e, ly, R);
        quad(cx - 0.5 + e, cz - 0.5 + e, cx - 0.5 + e + w2, cz + 0.5 - e, ly, R); quad(cx + 0.5 - e - w2, cz - 0.5 + e, cx + 0.5 - e, cz + 0.5 - e, ly, R);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    if (this.boardMesh) { this.boardMesh.geometry.dispose(); this.boardMesh.geometry = geo; }
    else {
      this.boardMesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 }));
      this.boardMesh.receiveShadow = true;
      this.scene.add(this.boardMesh);
    }
  }

  // ---------------------------------------------------------------- instanced parts
  instanced(geo, mat, cap, shadow = true) {
    const m = new THREE.InstancedMesh(geo, mat, cap);
    m.count = 0; m.castShadow = shadow; m.receiveShadow = true; m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, new THREE.Color(1, 1, 1));
    this.scene.add(m);
    return m;
  }
  makeInstancedMeshes() {
    this.arch = new Map();
    for (const [k, mk] of Object.entries(MODELS)) {
      const cap = k === 'COAL' ? 100 : N, base = merged(mk()), detail = PROPS[k] ? merged([...mk(), ...PROPS[k]()]) : base;
      this.arch.set(k, { mesh: this.instanced(this.low ? base : detail, this.modelMat, cap), items: [], base, detail });
    }
    const shadowGeo = new THREE.PlaneGeometry(1, 1); shadowGeo.rotateX(-Math.PI / 2);
    this.shadowMesh = new THREE.InstancedMesh(shadowGeo, new THREE.MeshBasicMaterial({ map: softShadowTexture(), transparent: true, opacity: 0.5, depthWrite: false }), N + 200);
    this.shadowMesh.count = 0; this.shadowMesh.frustumCulled = false; this.shadowMesh.renderOrder = 0;
    this.scene.add(this.shadowMesh);
    this.pegMesh = this.instanced(merged([box(0.035, 0.12, 0.035, SH, 0, 0.06, 0), box(0.05, 0.03, 0.05, PALETTE.beni, 0, 0.125, 0, 0.97)]), this.modelMat, N * 4, false); // stake head in the zone colour
    this.treeNear = { cedar: this.instanced(CEDAR(), this.modelMat, 1400), broad: this.instanced(BROAD(), this.modelMat, 1400) };
    this.treeFar = { cedar: this.instanced(CEDAR(), this.modelMat, 1400, false), broad: this.instanced(BROAD(), this.modelMat, 1400, false) };
    this.scaffoldMesh = this.instanced(merged((() => {
      const t = 0.03, s = 0.8, h = 0.62, p = [];
      for (const x of [-s / 2, s / 2]) for (const z of [-s / 2, s / 2]) p.push(box(t, h, t, PALETTE.scaffold, x, h / 2, z));
      for (const y of [0.2, 0.41, h]) { for (const z of [-s / 2, s / 2]) p.push(box(s + t, t, t, PALETTE.scaffold, 0, y, z)); for (const x of [-s / 2, s / 2]) p.push(box(t, t, s + t, PALETTE.scaffold, x, y, 0)); }
      return p;
    })()), this.modelMat, 220, false);
    this.windowMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 0.012), new THREE.MeshBasicMaterial({ color: 0xffffff }), N);
    this.windowMesh.count = 0; this.windowMesh.frustumCulled = false; this.windowMesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.scene.add(this.windowMesh);
    this.windowItems = [];
    this.lightningMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.42, 0.42), new THREE.MeshBasicMaterial({ map: lightningTexture(), transparent: true, depthWrite: false, depthTest: false }), N);
    this.lightningMesh.count = 0; this.lightningMesh.frustumCulled = false; this.lightningMesh.renderOrder = 7;
    this.scene.add(this.lightningMesh);
    this.lightningItems = [];
    this.smokeMesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.5, 0.5), new THREE.MeshBasicMaterial({ map: puffTexture(), color: PALETTE.smoke, transparent: true, opacity: 0.35, depthWrite: false }), 120);
    this.smokeMesh.count = 0; this.smokeMesh.frustumCulled = false; this.smokeMesh.renderOrder = 3;
    this.scene.add(this.smokeMesh);
    this.smokePuffs = []; this.smokeSources = [];
    this.carMesh = this.instanced(CAR(), this.modelMat, 64);
    // 電柱と電線: concrete poles every other tile along straight roads, two dark wires between them
    this.poleMesh = this.instanced(merged([cyl(0.02, 0.026, 0.62, 5, PALETTE.kawara, 0, 0.31, 0), box(0.026, 0.026, 0.2, PALETTE.sumi, 0, 0.56, 0), box(0.05, 0.06, 0.05, PALETTE.slate, 0, 0.46, 0.03)]), this.modelMat, N, false);
    this.wireMesh = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: PALETTE.sumi, transparent: true, opacity: 0.8 }));
    this.wireMesh.frustumCulled = false; this.scene.add(this.wireMesh);
    this.cars = []; this.roadTiles = []; this.roadSet = new Set();
  }

  makeOverlay() {
    this.overlayData = new Uint8Array(W * H * 4);
    this.overlayTex = new THREE.DataTexture(this.overlayData, W, H, THREE.RGBAFormat);
    this.overlayTex.magFilter = THREE.NearestFilter; this.overlayTex.minFilter = THREE.NearestFilter; this.overlayTex.generateMipmaps = false;
    this.overlayTex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(W, H); geo.rotateX(-Math.PI / 2);
    this.overlayMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: this.overlayTex, transparent: true, opacity: 0.86, depthWrite: false }));
    this.overlayMesh.position.y = 0.03; this.overlayMesh.visible = false; this.overlayMesh.renderOrder = 2;
    this.scene.add(this.overlayMesh);
  }
  overlayColor(name, g, i) {
    const ramp = (arr, v, max) => arr[clamp(Math.floor((v / max) * 5), 0, 4)];
    if (name === 'use') {
      const t = g.t[i], b = g.base[i];
      if (ZONE_COLOR[t]) return ZONE_COLOR[t];
      if (t === T.ROAD) return PALETTE.namari;
      if (t === T.COAL || t === T.HYDRO) return PALETTE.beni;
      if (t === T.PARK) return PALETTE.aota;
      if (t === T.POLICE) return PALETTE.shikkui;
      if (b === B.SEA) return PALETTE.umi;
      if (b === B.RIVER) return PALETTE.kawa;
      if (b === B.FOREST) return PALETTE.sugimori;
      return PALETTE.kami;
    }
    if (g.base[i] === B.SEA || (g.base[i] === B.RIVER && !g.t[i])) return null; // overlays read on land; the water stays water
    if (name === 'power') { if (!g.t[i]) return null; return g.powered[i] ? PALETTE.powerOn : PALETTE.powerOff; }
    if (name === 'traffic') return g.t[i] === T.ROAD ? ramp(OVERLAY_RAMPS.traffic, g.traffic[i], P.roadCap * 1.3) : null;
    if (name === 'pollution') return ramp(OVERLAY_RAMPS.pollution, g.pol[i], 115);
    if (name === 'landvalue') return g.lv[i] ? ramp(OVERLAY_RAMPS.landvalue, g.lv[i], 210) : null;
    if (name === 'crime') return g.lv[i] ? ramp(OVERLAY_RAMPS.crime, g.crime[i], 190) : null;
    return null;
  }
  rebuildOverlay(g) {
    if (this.overlay === 'none' || !g) { this.overlayMesh.visible = false; return; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = idx(x, y), o = ((H - 1 - y) * W + x) * 4, hex = this.overlayColor(this.overlay, g, i);
      if (!hex) { this.overlayData[o + 3] = 0; continue; }
      // printed-map ink: the tilt-shift grade adds 12% saturation, so the ramp is laid down 11% calmer to land on its hue
      const r = parseInt(hex.slice(1, 3), 16), gg = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16), l = 0.2126 * r + 0.7152 * gg + 0.0722 * b, k = 1 / 1.12;
      this.overlayData[o] = Math.round(l + (r - l) * k); this.overlayData[o + 1] = Math.round(l + (gg - l) * k); this.overlayData[o + 2] = Math.round(l + (b - l) * k);
      this.overlayData[o + 3] = OVERLAY_RAMPS[this.overlay]?.[0] === hex ? 96 : 255; // the lowest step is a thin wash, so clean land still reads as land
    }
    this.overlayTex.needsUpdate = true; this.overlayMesh.visible = true;
  }
  setOverlay(name) { this.overlay = name || 'none'; this.overlayDirty = true; }
  markOverlayDirty() { this.overlayDirty = true; }

  makeGhosts() {
    const geo = new THREE.PlaneGeometry(0.94, 0.94); geo.rotateX(-Math.PI / 2);
    this.ghostMesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.82, depthWrite: false, color: 0xffffff }), N);
    this.ghostMesh.count = 0; this.ghostMesh.frustumCulled = false; this.ghostMesh.renderOrder = 5;
    this.ghostMesh.setColorAt(0, new THREE.Color(1, 1, 1));
    this.scene.add(this.ghostMesh);
    const e = [box(1.0, 0.05, 0.1, SU, 0, 0, -0.45), box(1.0, 0.05, 0.1, SU, 0, 0, 0.45), box(0.1, 0.05, 1.0, SU, -0.45, 0, 0), box(0.1, 0.05, 1.0, SU, 0.45, 0, 0)];
    this.ghostEdgeMesh = new THREE.InstancedMesh(merged(e), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 1.0, depthWrite: false }), N);
    this.ghostEdgeMesh.count = 0; this.ghostEdgeMesh.frustumCulled = false; this.ghostEdgeMesh.renderOrder = 6;
    this.scene.add(this.ghostEdgeMesh);
  }
  setGhost(cells) {
    const n = Math.min(N, cells?.length || 0), color = new THREE.Color();
    for (let k = 0; k < n; k++) {
      const c = cells[k];
      this._m.makeTranslation(this.tileX(c.x), 0.11 + k * 0.0002, this.tileZ(c.y));
      this.ghostMesh.setMatrixAt(k, this._m); this.ghostEdgeMesh.setMatrixAt(k, this._m);
      this.ghostMesh.setColorAt(k, color.set(c.valid === false ? PALETTE.shu : c.color || PALETTE.shikkui));
    }
    this.ghostMesh.count = n; this.ghostEdgeMesh.count = n;
    this.ghostMesh.instanceMatrix.needsUpdate = true; this.ghostEdgeMesh.instanceMatrix.needsUpdate = true;
    if (this.ghostMesh.instanceColor) this.ghostMesh.instanceColor.needsUpdate = true;
  }

  keyFor(g, i) {
    const t = g.t[i], l = g.lvl[i];
    if (t === T.RES && l > 0) return 'R' + l;
    if (t === T.COM && l > 0) return 'C' + l;
    if (t === T.IND && l > 0) return 'I' + l;
    if (t === T.COAL && g.anchor[i] === i) return 'COAL';
    if (t === T.HYDRO) return 'HYDRO';
    if (t === T.POLICE) return 'POLICE';
    if (t === T.PARK) return 'PARK';
    if (t === T.ROAD && g.base[i] === B.RIVER) return 'BRIDGE';
    return null;
  }
  facing(g, x, y) { // turn the front (+z) to a road: south, east, west, north
    const r = (xx, yy) => isRoadAt(g, xx, yy);
    if (r(x, y + 1)) return 0; if (r(x + 1, y)) return Math.PI / 2; if (r(x - 1, y)) return -Math.PI / 2; if (r(x, y - 1)) return Math.PI;
    if (r(x, y + 2) || r(x + 1, y + 1) || r(x - 1, y + 1)) return 0;
    if (r(x + 2, y)) return Math.PI / 2; if (r(x - 2, y)) return -Math.PI / 2; return Math.PI;
  }
  noteBuild(x, y) { this.anims.set(x + ',' + y, { age: 0 }); }
  noteEvents(events) { for (const e of events || []) if ((e.k === 'build' || e.k === 'up') && Number.isFinite(e.x)) this.noteBuild(e.x, e.y); }
  placementScale(age) {
    if (age < 0.4) return 0.001;
    if (age < 0.52) { const u = (age - 0.4) / 0.12; return 1 + Math.sin(u * Math.PI) * 0.16 - Math.sin(u * Math.PI * 2) * 0.08; }
    return 1;
  }
  setInstance(mesh, slot, x, y, z, sx = 1, sy = 1, sz = 1, ry = 0) {
    this._q.setFromEuler(this._e.set(0, ry, 0));
    this._m.compose(this._v.set(x, y, z), this._q, this._s.set(sx, sy, sz));
    mesh.setMatrixAt(slot, this._m);
  }
  sync(g) {
    this.g = g; this.syncCount++;
    this.setWorld(g);
    this.rebuildBoard(g);
    for (const a of this.arch.values()) a.items = [];
    let shadowCount = 0, pegCount = 0, winCount = 0;
    const nearCount = { cedar: 0, broad: 0 };
    this.windowItems = []; this.lightningItems = [];
    const tint = new THREE.Color();
    const addShadow = (x, z, sx, sz, y = 0) => {
      this._m.compose(this._v.set(x, y + 0.006, z), this._q.identity(), this._s.set(sx, 1, sz));
      this.shadowMesh.setMatrixAt(shadowCount++, this._m);
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = idx(x, y), t = g.t[i], key = this.keyFor(g, i), h = hash01(x, y, 9);
      if (key) {
        const a = this.arch.get(key), slot = a.items.length;
        let wx = this.tileX(x), wz = this.tileZ(y), fp = 1, ry = 0;
        if (key === 'COAL') { wx += 0.5; wz += 0.5; fp = 1.9; }
        else if (key === 'BRIDGE') ry = isRoadAt(g, x, y - 1) && !isRoadAt(g, x - 1, y) ? Math.PI / 2 : 0;
        else if (key !== 'HYDRO') ry = this.facing(g, x, y);
        const anim = this.anims.get(x + ',' + y), sc = anim ? this.placementScale(anim.age) : 1;
        const y0 = key === 'HYDRO' ? -0.06 : 0.0, hv = TALL.has(key) ? 0.85 + hash01(x, y, 11) * 0.45 : 1; // mid-rise heights vary per lot
        this.setInstance(a.mesh, slot, wx, y0, wz, 1, sc * hv, 1, ry);
        const tints = key[0] === 'R' || key === 'POLICE' ? ROOF_TINTS : key[0] === 'C' ? SIGN_TINTS : IND_TINTS;
        a.mesh.setColorAt(slot, tint.set(tints[Math.floor(h * tints.length) % tints.length]));
        a.items.push({ x, y, wx, wz, y0, slot, key, ry, hv });
        if ((key === 'R1' || key === 'R2') && hash01(x, y, 13) < 0.55) { // 庭木 in the back corner of a house lot
          const which = hash01(x, y, 16) < 0.3 ? 'cedar' : 'broad', m = this.treeNear[which], n = nearCount[which]++, ox = -0.36, oz = -0.42;
          const ts = 0.55 + hash01(x, y, 14) * 0.2;
          this.setInstance(m, n, wx + ox * Math.cos(ry) + oz * Math.sin(ry), 0, wz - ox * Math.sin(ry) + oz * Math.cos(ry), ts, ts, ts, hash01(x, y, 17) * 6.28);
          m.setColorAt(n, tint.set(treeTint(which, hash01(x, y, 15))));
        }
        if (key !== 'BRIDGE' && key !== 'PARK') addShadow(wx, wz, fp * 0.95, fp * 0.95);
        if ((t === T.RES || t === T.COM || t === T.IND) && !g.powered[i]) {
          const hgt = { R1: 0.5, R2: 0.7, R3: 0.95, R4: 1.65, C1: 0.55, C2: 0.75, C3: 1.3, C4: 2.1, I1: 0.6, I2: 0.7, I3: 1.3, I4: 1.4 }[key] || 0.8;
          this.lightningItems.push({ x: wx, y: hgt * hv + 0.2, z: wz, phase: hash01(x, y, 15) * 6 });
          const fw = FACADE[key];
          if (fw && winCount < N) {
            this.setInstance(this.windowMesh, winCount, wx + Math.sin(ry) * fw[0], fw[1] * hv, wz + Math.cos(ry) * fw[0], fw[2], fw[3] * hv, 1, ry);
            this.windowItems.push({ slot: winCount++, phase: hash01(x, y, 3) * 7 });
          }
        }
      }
      if ((t === T.RES || t === T.COM || t === T.IND) && g.lvl[i] === 0) {
        for (const [dx, dz] of [[-0.42, -0.42], [0.42, -0.42], [-0.42, 0.42], [0.42, 0.42]]) { this.pegMesh.setColorAt(pegCount, tint.set(mixHex(ZONE_COLOR[t], PALETTE.sumi, 0.12))); this.setInstance(this.pegMesh, pegCount++, this.tileX(x) + dx, 0, this.tileZ(y) + dz); }
      }
      if (g.base[i] === B.FOREST && !t) {
        const n = 2 + (h < 0.5 ? 1 : 0);
        for (let k = 0; k < n; k++) {
          const which = hash01(x, y, 40 + k) < 0.55 ? 'cedar' : 'broad', m = this.treeNear[which], s = nearCount[which]++, c = hash01(x, y, 70 + k);
          const sz = 0.85 + hash01(x, y, 50 + k) * 0.4;
          this.setInstance(m, s, this.tileX(x) + (hash01(x, y, 20 + k) - 0.5) * 0.62, 0, this.tileZ(y) + (hash01(x, y, 30 + k) - 0.5) * 0.62, sz, sz * (0.9 + c * 0.25), sz, hash01(x, y, 60 + k) * 6.28);
          m.setColorAt(s, tint.set(treeTint(which, c)));
        }
      }
    }
    for (const hm of this.hamlets || []) {
      for (const h of hm.houses) {
        const a = this.arch.get(h.key), slot = a.items.length, y = this.terrainHeight(h.x, h.z);
        this.setInstance(a.mesh, slot, h.x, y, h.z, 1, 1, 1, h.ry);
        a.mesh.setColorAt(slot, tint.set(ROOF_TINTS[Math.floor(h.c * 5) % 5]));
        a.items.push({ x: -99, y: -99, wx: h.x, wz: h.z, y0: y, slot, key: h.key, ry: h.ry, hv: 1 });
        addShadow(h.x, h.z, 0.95, 0.95, y);
      }
      for (const t of hm.trees) {
        const m = this.treeNear[t.w], n = nearCount[t.w]++;
        this.setInstance(m, n, t.x, this.terrainHeight(t.x, t.z), t.z, t.s, t.s, t.s, t.c * 6.28);
        m.setColorAt(n, tint.set(treeTint(t.w, t.c)));
      }
    }
    for (const a of this.arch.values()) { a.mesh.count = a.items.length; a.mesh.instanceMatrix.needsUpdate = true; if (a.mesh.instanceColor) a.mesh.instanceColor.needsUpdate = true; }
    this.shadowMesh.count = shadowCount; this.shadowMesh.instanceMatrix.needsUpdate = true;
    this.pegMesh.count = pegCount; this.pegMesh.instanceMatrix.needsUpdate = true; if (this.pegMesh.instanceColor) this.pegMesh.instanceColor.needsUpdate = true;
    for (const w of ['cedar', 'broad']) { const m = this.treeNear[w]; m.count = nearCount[w]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    this.windowMesh.count = winCount; this.windowMesh.instanceMatrix.needsUpdate = true;
    this.syncPoles(g);
    if (this.farDirty) this.syncFarTrees();
    this.syncCars(g); this.syncSmoke(g);
    this.overlayDirty = true;
  }
  syncPoles(g) {
    const poles = new Map(); let n = 0; const wires = [], H0 = 0.555;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = idx(x, y); if (g.t[i] !== T.ROAD || g.base[i] === B.RIVER) continue;
      const ew = isRoadAt(g, x - 1, y) || isRoadAt(g, x + 1, y), ns = isRoadAt(g, x, y - 1) || isRoadAt(g, x, y + 1);
      if (ew && !ns && x % 2 === 0) poles.set(x + ',' + y, { x: this.tileX(x), z: this.tileZ(y) + 0.44, ry: 0, dir: 'ew' });
      else if (ns && !ew && y % 2 === 0) poles.set(x + ',' + y, { x: this.tileX(x) + 0.44, z: this.tileZ(y), ry: Math.PI / 2, dir: 'ns' });
    }
    for (const [k, p] of poles) {
      this.setInstance(this.poleMesh, n++, p.x, 0.012, p.z, 1, 1, 1, p.ry);
      const [x, y] = k.split(',').map(Number), q = p.dir === 'ew' ? poles.get((x + 2) + ',' + y) : poles.get(x + ',' + (y + 2));
      if (!q || q.dir !== p.dir) continue;
      for (const o of [-0.08, 0.08]) {
        if (p.dir === 'ew') wires.push(p.x, H0, p.z + o, q.x, H0, q.z + o); else wires.push(p.x + o, H0, p.z, q.x + o, H0, q.z);
      }
    }
    this.poleMesh.count = n; this.poleMesh.instanceMatrix.needsUpdate = true;
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(wires, 3));
    this.wireMesh.geometry.dispose(); this.wireMesh.geometry = geo;
  }
  syncFarTrees() {
    this.farDirty = false;
    const cnt = { cedar: 0, broad: 0 }, tint = new THREE.Color(), lim = this.low ? 300 : 1400;
    for (let k = 0; k < this.farTrees.length && k < lim; k++) {
      const t = this.farTrees[k], w = t.cedar ? 'cedar' : 'broad', m = this.treeFar[w], n = cnt[w]++;
      this.setInstance(m, n, t.x, t.y, t.z, t.s, t.s * (0.9 + t.c * 0.3), t.s, t.c * 6.28);
      m.setColorAt(n, tint.set(treeTint(w, t.c)));
    }
    for (const w of ['cedar', 'broad']) { const m = this.treeFar[w]; m.count = cnt[w]; m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
  }

  syncCars(g) {
    this.roadTiles = [];
    for (let i = 0; i < N; i++) if (g.t[i] === T.ROAD) this.roadTiles.push(i);
    this.roadSet = new Set(this.roadTiles);
    const max = this.low ? 24 : 60;
    let load = 0; for (const i of this.roadTiles) load += g.traffic[i];
    const desired = clamp(Math.round(load / P.roadCap * 1.6 + this.roadTiles.length / 30), 0, max);
    const r = xorshift(g.seed * 193 + this.roadTiles.length);
    while (this.cars.length > desired) this.cars.pop();
    while (this.cars.length < desired && this.roadTiles.length > 1) {
      const a = this.roadTiles[Math.floor(r() * this.roadTiles.length)];
      this.cars.push({ a, b: a, u: 1, speed: 0.7 + r() * 0.5, color: r() });
    }
  }
  roadNeighbor(g, i, r, prev) {
    const x = i % W, y = (i / W) | 0, ns = [];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, yy = y + dy; if (inB(xx, yy) && g.t[idx(xx, yy)] === T.ROAD && idx(xx, yy) !== prev) ns.push(idx(xx, yy)); }
    return ns.length ? ns[Math.floor(r() * ns.length)] : prev ?? i;
  }
  updateCars(g, dt) {
    const r = this.rand, colors = [PALETTE.shikkui, PALETTE.beni, PALETTE.asagi, PALETTE.slate, PALETTE.shikkui, PALETTE.ibushi], col = new THREE.Color();
    let n = 0;
    for (const car of this.cars) {
      if (!this.roadSet.has(car.a) || !this.roadSet.has(car.b)) { car.a = car.b = this.roadTiles[Math.floor(r() * this.roadTiles.length)] ?? 0; car.u = 1; }
      const jam = clamp((g.traffic[car.b] || 0) / P.roadCap, 0, 2.2);
      car.u += dt * car.speed * (1 / (1 + jam * 2.2));
      if (car.u >= 1) { car.u = 0; const prev = car.a; car.a = car.b; car.b = this.roadNeighbor(g, car.a, r, prev); }
      const ax = this.tileX(car.a % W), az = this.tileZ((car.a / W) | 0), bx = this.tileX(car.b % W), bz = this.tileZ((car.b / W) | 0);
      const dx = bx - ax, dz = bz - az, len = Math.hypot(dx, dz) || 1;
      const ox = dz / len * 0.17, oz = -dx / len * 0.17; // keep left (Japan drives on the left)
      const bridge = g.base[car.a] === B.RIVER || g.base[car.b] === B.RIVER;
      this.setInstance(this.carMesh, n, ax + dx * car.u + ox, bridge ? 0.075 : 0.014, az + dz * car.u + oz, 1, 1, 1, Math.atan2(dx, dz) - Math.PI / 2);
      this.carMesh.setColorAt(n, col.set(colors[Math.floor(car.color * colors.length) % colors.length]));
      n++;
    }
    this.carMesh.count = n; this.carMesh.instanceMatrix.needsUpdate = true;
    if (this.carMesh.instanceColor) this.carMesh.instanceColor.needsUpdate = true;
  }
  syncSmoke(g) {
    this.smokeSources = [];
    for (const [key, a] of this.arch) {
      if (key !== 'I3' && key !== 'I4' && key !== 'COAL') continue;
      const tops = key === 'COAL' ? [[0.42, 1.95, -0.55], [0.42, 1.95, -0.1]] : key === 'I3' ? [[0.33, 1.08, -0.26]] : [[0.32, 1.23, -0.3]];
      for (const it of a.items) for (const [ox, oy, oz] of tops) {
        const c = Math.cos(it.ry), s = Math.sin(it.ry);
        this.smokeSources.push({ x: it.wx + ox * c + oz * s, z: it.wz - ox * s + oz * c, h: oy, coal: key === 'COAL' });
      }
    }
    const max = this.low ? 36 : 120, per = this.low ? 3 : 5;
    const r = xorshift(g.seed * 71 + this.smokeSources.length * 3);
    this.smokePuffs = [];
    const n = clamp(this.smokeSources.length * per, 0, max);
    for (let k = 0; k < n; k++) this.smokePuffs.push({ src: k % Math.max(1, this.smokeSources.length), phase: r(), side: r() * 2 - 1, rate: 0.11 + r() * 0.05 });
  }
  updateSmoke(g, camera) {
    let n = 0;
    if (this.smokeSources.length) {
      const [wx, wy, , ws] = windOf(g);
      const len = Math.hypot(wx, wy) || 1, dx = wx / len, dz = wy / len;
      for (const p of this.smokePuffs) {
        const src = this.smokeSources[p.src % this.smokeSources.length];
        const u = (this.time * p.rate + p.phase) % 1, age = u * 4.5;
        const drift = age * (0.3 + ws * 0.45), spread = 0.06 + age * 0.09;
        const x = src.x + dx * drift + p.side * spread * -dz, z = src.z + dz * drift + p.side * spread * dx;
        const sc = (0.32 + age * 0.3) * (src.coal ? 1.25 : 1) * (u > 0.85 ? (1 - u) / 0.15 : 1);
        this._m.compose(this._v.set(x, src.h + age * 0.32, z), camera.quaternion, this._s.set(sc, sc, sc));
        this.smokeMesh.setMatrixAt(n++, this._m);
      }
    }
    this.smokeMesh.count = n; this.smokeMesh.instanceMatrix.needsUpdate = true;
  }
  updateLightning(camera) {
    let n = 0;
    for (const it of this.lightningItems) {
      const on = Math.sin(this.time * 5 + it.phase) > -0.35, sc = on ? 1 : 0.8;
      this._m.compose(this._v.set(it.x, it.y + (on ? 0.04 : 0), it.z), camera.quaternion, this._s.set(sc, sc, sc));
      this.lightningMesh.setMatrixAt(n++, this._m);
    }
    this.lightningMesh.count = n; this.lightningMesh.instanceMatrix.needsUpdate = true;
    const c = new THREE.Color();
    for (const w of this.windowItems) this.windowMesh.setColorAt(w.slot, c.set(Math.sin(this.time * 11 + w.phase * 7) > 0.2 ? PALETTE.sumi : PALETTE.glassDark));
    if (this.windowMesh.instanceColor) this.windowMesh.instanceColor.needsUpdate = true;
  }
  updateConstruction() {
    let sn = 0;
    const done = [];
    for (const [key, anim] of this.anims) {
      anim.age += this.lastDt || 0;
      const [x, y] = key.split(',').map(Number);
      let found = null;
      for (const a of this.arch.values()) { found = a.items.find((it) => it.x === x && it.y === y); if (found) break; }
      if (anim.age < 0.4 && found && found.key !== 'BRIDGE') this.setInstance(this.scaffoldMesh, sn++, found.wx, 0, found.wz, found.key === 'COAL' ? 2 : 1, 1, found.key === 'COAL' ? 2 : 1, found.ry);
      if (found) {
        const sc = this.placementScale(anim.age);
        this.setInstance(this.arch.get(found.key).mesh, found.slot, found.wx, found.y0, found.wz, 1 + (1 - sc) * 0.18, sc * (found.hv || 1), 1 + (1 - sc) * 0.18, found.ry);
        this.arch.get(found.key).mesh.instanceMatrix.needsUpdate = true;
      }
      if (anim.age >= 0.55) done.push(key);
    }
    for (const key of done) this.anims.delete(key);
    this.scaffoldMesh.count = sn; this.scaffoldMesh.instanceMatrix.needsUpdate = true;
  }
  update(g, dt, camera) {
    this.time += dt; this.lastDt = dt;
    this.waterMat.uniforms.uTime.value = this.time;
    if (this.overlayDirty) { this.rebuildOverlay(g); this.overlayDirty = false; }
    this.updateConstruction();
    this.updateCars(g, dt);
    this.updateSmoke(g, camera);
    this.updateLightning(camera);
  }
  setQuality(low) {
    const changed = this.low !== !!low;
    this.low = !!low;
    if (changed) { this.terrain.geometry.dispose(); this.terrain.geometry = this.terrainGeometry(); if (this.world) this.applyTerrainHeights(); }
    this.carMesh.castShadow = !this.low;
    for (const a of this.arch.values()) a.mesh.geometry = this.low ? a.base : a.detail;
    this.farDirty = true;
    if (this.g) { this.syncFarTrees(); this.syncCars(this.g); this.syncSmoke(this.g); }
  }
  pick(clientX, clientY, camera) {
    this._ndc.set((clientX / innerWidth) * 2 - 1, -(clientY / innerHeight) * 2 + 1);
    this._raycaster.setFromCamera(this._ndc, camera);
    const p = this._raycaster.ray.intersectPlane(this._plane, new THREE.Vector3());
    if (!p) return null;
    const x = Math.floor(p.x + W / 2), y = Math.floor(p.z + H / 2);
    return inB(x, y) ? { x, y, wx: p.x, wz: p.z } : { x, y, wx: p.x, wz: p.z, outside: true };
  }
  cellScreen(x, y, camera) {
    const p = this.tilePos(x, y, 0.05).project(camera);
    return { x: (p.x * 0.5 + 0.5) * innerWidth, y: (-p.y * 0.5 + 0.5) * innerHeight };
  }
}
