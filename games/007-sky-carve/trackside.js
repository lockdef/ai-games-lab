// trackside.js — the race-circuit layer of 潮風サーキット (look/opus-visual-review.md, gaps 1–3).
//  * kerbs (orange / paper blocks) on the inside of every corner band
//  * chevron boards on the outside of every corner and a tall chevron sign on an overhead arch before each long corner:
//    trackside objects are instructions — tall markers telegraph corners (PCG-TS racetrack guide); tall set pieces guide
//    you around corners (Vector Unit "Making Tracks")
//  * flag poles on the barrier top every 16 m: close reference geometry with a steady rhythm sells speed (gamedesign.gg
//    "Racing game design"); palms in a verge band that rises above the deck; density in bands from verge to horizon
//  * start/finish: gantry with start lights, two grandstands with a seated crowd (crowd.js), banner boards on the stand
//    fronts, and the start line + grid slots + chequered line as one decal mesh (buildStartDecals)
// Flat-coloured pieces go into the shared props batch (one draw call), flags into one animated batch, banner faces reuse
// the Krita-painted barrier artwork, so the typography stays the hand-made one (no canvas text).
import * as THREE from 'three';
import { RULES, sample, toWorld } from './game-core.js';
import { PAL, UP, col, nonIndexed, boxLocal, isBlocked, rng } from './props.js';
import { buildCrowd } from './crowd.js';

const W = RULES.halfWidth;
const BAR_TILE = 4.4 / 1.05; // barrier artwork: one tile per 4.4 m on a 1.05 m wall → banners keep that aspect
const GANTRY_S = 2;           // the chequered line (buildStartDecals) under the gantry
const MOD = 8.8;              // grandstand module = exactly two banner tiles, so the boards tile without seams
const STAND = { left: [-44, 9], right: [-17.6, 7] }; // [first s, modules]; left = infield side of the start straight

const wrap = (s, L) => ((s % L) + L) % L;
const sdiff = (a, b, L) => { let d = wrap(a - b, L); if (d > L / 2) d -= L; return d; };
/** track frame at s: local x = forward, y = up from the deck, z = to the right (a lateral d to the LEFT is z = -d) */
function frameAt(track, s) {
  const c = sample(track, s);
  const t = new THREE.Vector3(Math.cos(c.th), 0, -Math.sin(c.th)), r = new THREE.Vector3(Math.sin(c.th), 0, Math.cos(c.th));
  return { c, t, r, m: new THREE.Matrix4().makeBasis(t, UP, r).setPosition(c.x, c.y, c.z) };
}
const L3 = (m, x, y, z) => new THREE.Vector3(x, y, z).applyMatrix4(m);

/** corner bands: 30 m-averaged curvature above 0.006 rad/m (same threshold as buildRings), merged and de-slivered */
export function cornerBands(track) {
  const step = 2, n = Math.floor(track.length / step), k = new Float64Array(n);
  for (let i = 0; i < n; i++) { let a = 0; for (let o = -15; o < 15; o++) a += sample(track, i * step + o).k; k[i] = a / 30; }
  const sg = i => { const v = k[((i % n) + n) % n]; return Math.abs(v) > 0.006 ? Math.sign(v) : 0; };
  let i0 = 0; while (i0 < n && sg(i0) !== 0) i0++;
  const raw = []; let cur = null;
  for (let j = 0; j <= n; j++) {
    const i = i0 + j, g = j === n ? 0 : sg(i);
    if (cur && g !== cur.sign) { cur.s1 = i * step; raw.push(cur); cur = null; }
    if (!cur && g !== 0) cur = { sign: g, s0: i * step };
  }
  const out = [];
  for (const b of raw) { const p = out[out.length - 1]; if (p && p.sign === b.sign && b.s0 - p.s1 < 16) p.s1 = b.s1; else out.push(b); }
  return out.filter(b => b.s1 - b.s0 >= 24);
}

/** keep trees and palms out of the grandstand footprints (called before world.js scatters its trees) */
export function markStartZone(track, occ) {
  for (const [side, [s0, n]] of [[1, STAND.left], [-1, STAND.right]])
    for (let s = s0; s <= s0 + n * MOD; s += 6) { const p = toWorld(track, s, side * 13.6); occ.push({ x: p.x, z: p.z, r: 7.5 }); }
  for (const side of [1, -1]) { const p = toWorld(track, GANTRY_S, side * 8); occ.push({ x: p.x, z: p.z, r: 2 }); }
}

/**
 * Builds the circuit dressing into the shared batches.
 * @param {THREE.Group} group  scene group for the few objects that need their own mesh (start lights)
 * @param {import('./props.js').Batch} P  static props batch (vertex colours)
 * @param {import('./props.js').Batch} A  animated batch (aAnim = [flag wave weight, phase])
 * @param {import('./props.js').UVBatch} BN banner faces textured with the barrier artwork
 * @param {object} ctx  { track, tier, terrainH, occ, trackDist, billboards, animU }
 */
export function buildTrackside(group, P, A, BN, ctx) {
  const { track, terrainH, occ, trackDist, billboards } = ctx;
  const L = track.length, R = rng(7);
  // crowd = share of the 1,792 seats taken (one quad per person, so fill rate, not triangles, sets the tier);
  // boxCrowd = the share the shared PRNG was drawn with for the seats before (see the grandstand loop)
  const DENS = { HIGH: { palms: 140, crowd: 0.92, boxCrowd: 0.85, fronds: 8 }, MEDIUM: { palms: 90, crowd: 0.78, boxCrowd: 0.5, fronds: 7 }, LOW: { palms: 45, crowd: 0.55, boxCrowd: 0.22, fronds: 6 } }[ctx.tier.name]
    || { palms: 90, crowd: 0.78, boxCrowd: 0.5, fronds: 7 };
  const cINK = col(PAL.ink), cOR = col(PAL.orange), cPA = col(PAL.paper);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), V = new THREE.Vector3();
  const DOWN = new THREE.Vector3(0, -1, 0);
  const bands = cornerBands(track);
  const nearBill = (s, side, m) => billboards.some(([sb, sd]) => sd === side && Math.abs(sdiff(s, sb, L)) < m);
  for (const [sb, side] of billboards) { const p = toWorld(track, sb, side * (W + 4)); occ.push({ x: p.x, z: p.z, r: 5.5 }); }

  // ---- kerbs: raised orange / paper blocks on the inside edge of each corner
  {
    const pt = (s, d, h) => { const w = toWorld(track, s, d); return new THREE.Vector3(w.x, w.y + h, w.z); };
    for (const b of bands) {
      const dIn = b.sign * (W - 1.05), dMid = b.sign * (W - 0.92), dOut = b.sign * (W - 0.2);
      let i = 0;
      for (let s = b.s0; s < b.s1 - 0.3; s += 1.6, i++) {
        const s2 = Math.min(s + 1.6, b.s1), c = i % 2 ? cPA : cOR;
        const a0 = pt(s, dIn, 0.015), a1 = pt(s, dMid, 0.045), a2 = pt(s, dOut, 0.045);
        const b0 = pt(s2, dIn, 0.015), b1 = pt(s2, dMid, 0.045), b2 = pt(s2, dOut, 0.045);
        P.quad(a0, b0, b1, a1, c, null, UP); P.quad(a1, b1, b2, a2, c, null, UP);
      }
    }
  }

  // ---- chevron board: ink panel, orange face, two paper chevrons pointing `dir` (+1 = the viewer's right)
  const board = (center, n, dir, w, h, legH) => {
    const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(n.z, 0, -n.x), UP, n).setPosition(center); // x = up × n
    boxLocal(P, m, -w / 2, w / 2, -h / 2, h / 2, -0.04, 0.04, cINK);
    const hw = w / 2 - 0.05, hh = h / 2 - 0.05;
    P.quad(L3(m, -hw, -hh, 0.05), L3(m, hw, -hh, 0.05), L3(m, hw, hh, 0.05), L3(m, -hw, hh, 0.05), cOR, null, n);
    const ch = h * 0.36, a = w * 0.17, th = w * 0.12, X = x => x * dir;
    const q = (x1, y1, x2, y2, x3, y3, x4, y4) => P.quad(L3(m, X(x1), y1, 0.065), L3(m, X(x2), y2, 0.065), L3(m, X(x3), y3, 0.065), L3(m, X(x4), y4, 0.065), cPA, null, n);
    for (const x0 of [-w * 0.19, w * 0.19]) {
      const xb = x0 - (a + th) / 2;
      q(xb, ch, xb + th, ch, xb + th + a, 0, xb + a, 0);
      q(xb + a, 0, xb + th + a, 0, xb + th, -ch, xb, -ch);
    }
    for (const lx of [-w * 0.3, w * 0.3]) boxLocal(P, m, lx - 0.035, lx + 0.035, -h / 2 - legH, -h / 2, -0.035, 0.035, cINK);
  };

  // ---- overhead arches ~22 m before each long corner (max 3), with a big chevron sign on top
  const arches = [];
  for (const b of bands) {
    if (b.s1 - b.s0 < 60 || arches.length >= 3) continue;
    let s = wrap(b.s0 - 22, L);
    if (Math.abs(sdiff(s, GANTRY_S, L)) < 90) continue;
    const bb = billboards.find(([sb]) => Math.abs(sdiff(s, sb, L)) < 9); if (bb) s = wrap(bb[0] - 10, L);
    if (arches.some(a => Math.abs(sdiff(s, a.s, L)) < 120)) continue;
    arches.push({ s, dir: -b.sign });
  }
  for (const a of arches) {
    const f = frameAt(track, a.s), m = f.m, back = f.t.clone().negate();
    for (const sz of [-1, 1]) {
      const g = L3(m, 0, 0, sz * 8.05), yG = terrainH(g.x, g.z) - f.c.y - 0.4;
      boxLocal(P, m, -0.35, 0.35, yG, 8.1, sz * 7.7, sz * 8.4, cINK);
    }
    boxLocal(P, m, -0.45, 0.45, 6.6, 8.0, -8.4, 8.4, cINK);
    boxLocal(P, m, -0.47, 0.47, 7.94, 8.08, -8.42, 8.42, cOR);
    boxLocal(P, m, -0.47, 0.47, 6.52, 6.66, -8.42, 8.42, cOR);
    const tw = 1.15 * BAR_TILE * 3 / 2;
    BN.quad(L3(m, -0.47, 6.75, -tw), L3(m, -0.47, 6.75, tw), L3(m, -0.47, 7.9, tw), L3(m, -0.47, 7.9, -tw), [0, 0], [3, 0], [3, 1], [0, 1], back);
    board(L3(m, 0, 8.08 + 0.25 + 0.65, 0), back, a.dir, 2.6, 1.3, 0.25);
  }

  // ---- chevron boards along the outside of every corner, angled toward the rider, on a shelf off the barrier top
  for (const b of bands) {
    const side = -b.sign; // outside of the corner (+ = left)
    for (let s = b.s0 + 5; s < b.s1 - 3; s += 13) {
      if (nearBill(s, side, 6) || arches.some(a => Math.abs(sdiff(s, a.s, L)) < 4)) continue;
      const f = frameAt(track, s), inward = f.r.clone().multiplyScalar(side);
      const n = f.t.clone().multiplyScalar(-Math.cos(0.5)).addScaledVector(inward, Math.sin(0.5)).normalize();
      const base = toWorld(track, s, side * (W + 0.75)); // outboard of the barrier so a wall-hugging camera never clips it
      board(new THREE.Vector3(base.x, base.y + 1.05 + 0.3 + 0.5, base.z), n, -b.sign, 1.3, 1.0, 0.3);
      boxLocal(P, f.m, -0.45, 0.45, 0.98, 1.06, -side * (W + 0.1), -side * (W + 1.15), cINK);
    }
  }

  // ---- flag poles on the barrier top, flags streaming with the sea breeze (never over the road)
  {
    const wind = new THREE.Vector3(-0.72, 0, -0.69).normalize(); // 潮風 from the north-east sea
    const FLAG = [cOR, cPA, cINK], poleT = nonIndexed(new THREE.CylinderGeometry(0.05, 0.065, 1, 6, 1, true));
    let fi = 0;
    for (const side of [1, -1]) for (let s = 6; s < L - 2; s += 16) {
      const band = bands.find(b => sdiff(s, b.s0, L) >= -6 && sdiff(s, b.s1, L) <= 6);
      if (band && -band.sign === side) continue;                   // the chevron boards own that edge
      if (Math.abs(sdiff(s, GANTRY_S, L)) < 50) continue;          // keep the grandstand fronts clear
      if (arches.some(a => Math.abs(sdiff(s, a.s, L)) < 5) || nearBill(s, side, 7)) continue;
      const p = toWorld(track, s, side * (W + 0.3)), y0 = p.y + 1.05;
      P.geo(poleT, M.compose(V.set(p.x, y0 + 2.0, p.z), Q.identity(), S.set(1, 4.0, 1)), cINK);
      const th = sample(track, s).th, inward = new THREE.Vector3(Math.sin(th), 0, Math.cos(th)).multiplyScalar(side);
      const dir = wind.clone(), k = dir.dot(inward); if (k > 0) dir.addScaledVector(inward, -2 * k);
      const top = new THREE.Vector3(p.x, y0 + 3.95, p.z), fl = 1.3, fh = 0.82, ph = R() * 6.28, fc = FLAG[fi++ % 3];
      const nrm = new THREE.Vector3().crossVectors(dir, UP).normalize();
      const ext = v => [Math.min(1, Math.hypot(v.x - top.x, v.z - top.z) / fl), ph];
      for (let j = 0; j < 4; j++) {
        const a0 = top.clone().addScaledVector(dir, fl * j / 4), a1 = top.clone().addScaledVector(dir, fl * (j + 1) / 4);
        A.quad(a0.clone().setY(top.y - fh), a1.clone().setY(top.y - fh), a1, a0, fc, ext, nrm);
      }
    }
  }

  // ---- start/finish gantry: ink beam with chequered band and banner, start lights hanging over the grid
  let lamps;
  {
    const f = frameAt(track, GANTRY_S), m = f.m;
    for (const sz of [-1, 1]) {
      const g = L3(m, 0, 0, sz * 8.05), yG = terrainH(g.x, g.z) - f.c.y - 0.4;
      boxLocal(P, m, -0.45, 0.45, yG, 9.2, sz * 7.6, sz * 8.5, cINK);
      boxLocal(P, m, -0.55, 0.55, 9.2, 9.45, sz * 7.5, sz * 8.6, cOR);
    }
    boxLocal(P, m, -0.6, 0.6, 6.8, 9.0, -8.5, 8.5, cINK);
    boxLocal(P, m, -0.62, 0.62, 6.78, 6.9, -8.52, 8.52, cOR);
    for (const fx of [-1, 1]) {
      const x = fx * 0.615, n = f.t.clone().multiplyScalar(fx);
      for (let k = 0; k < 38; k += 2) { const z0 = -8.36 + k * 0.44; P.quad(L3(m, x, 6.95, z0), L3(m, x, 6.95, z0 + 0.44), L3(m, x, 7.39, z0 + 0.44), L3(m, x, 7.39, z0), cPA, null, n); }
      // the viewer facing this side has +z on the right at the front (fx = -1) and -z at the back
      const tw = 1.3 * BAR_TILE * 3 / 2, zl = fx < 0 ? -tw : tw, xb = fx * 0.62;
      BN.quad(L3(m, xb, 7.48, zl), L3(m, xb, 7.48, -zl), L3(m, xb, 8.78, -zl), L3(m, xb, 8.78, zl), [0, 0], [3, 0], [3, 1], [0, 1], n);
    }
    boxLocal(P, m, -0.38, 0.22, 5.55, 6.8, -1.75, 1.75, cINK); // start-light housing
    lamps = new THREE.InstancedMesh(new THREE.CircleGeometry(0.21, 20), new THREE.MeshBasicMaterial({ color: 0xffffff }), 6);
    const qL = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), f.t.clone().negate());
    for (let i = 0; i < 6; i++) { // i % 3 = column from the rider's left; two rows
      lamps.setMatrixAt(i, M.compose(L3(m, -0.39, 6.42 - Math.floor(i / 3) * 0.52, (i % 3 - 1) * 1.1), qL, S.set(1, 1, 1)));
      lamps.setColorAt(i, col('#262c3a'));
    }
    group.add(lamps);
  }

  // ---- grandstands: stepped concrete, cantilever roof with an orange fascia, banner boards, seated crowd (crowd.js)
  {
    const STEP_A = col('#e4e0d6'), STEP_B = col('#cdc9bf'), WALL = col('#d6d2c8');
    const ROWS = 8, SEATS = 14, slope = Math.atan2(6.25 - 5.7, 16.95 - 9.3);
    const RC = rng(13), seats = [];
    for (const [side, [s0, nMod]] of [[1, STAND.left], [-1, STAND.right]]) for (let i = 0; i < nMod; i++) {
      const f = frameAt(track, s0 + (i + 0.5) * MOD);
      const outward = side > 0 ? f.r.clone().negate() : f.r.clone(), along = new THREE.Vector3().crossVectors(UP, outward);
      const m = new THREE.Matrix4().makeBasis(along, UP, outward).setPosition(f.c.x, f.c.y, f.c.z); // z = away from the track
      let gy = Infinity; for (const [lx, lz] of [[-4.4, 10], [4.4, 10], [-4.4, 17.2], [4.4, 17.2]]) { const g = L3(m, lx, 0, lz); gy = Math.min(gy, terrainH(g.x, g.z)); }
      const yG = gy - f.c.y - 0.4;
      // the stand's outer ends: module 0 sits at the smallest s (local +x on the left side, -x on the right side)
      const endFirst = side > 0 ? 1 : -1, endHere = i === 0 ? endFirst : i === nMod - 1 ? -endFirst : 0;
      const xa = endHere === -1 ? -4.4 : -4.85, xb = endHere === 1 ? 4.4 : 4.85; // inner joints overlap so curved joints never gap
      boxLocal(P, m, xa, xb, yG, 0.3, 9.75, 10.05, cINK);
      for (let r = 0; r < ROWS; r++) boxLocal(P, m, xa, xb, yG, -0.55 + 0.42 * r, 10.05 + 0.82 * r, 10.05 + 0.82 * (r + 1), r % 2 ? STEP_B : STEP_A);
      boxLocal(P, m, xa, xb, yG, 6.25, 16.61, 16.95, WALL);
      P.geo(nonIndexed(new THREE.BoxGeometry(xb - xa, 0.2, 7.75)), M.multiplyMatrices(m, new THREE.Matrix4().compose(V.set((xa + xb) / 2, (6.25 + 5.7) / 2 + 0.1, (16.95 + 9.3) / 2), Q.setFromAxisAngle(new THREE.Vector3(1, 0, 0), -slope), S.set(1, 1, 1))), cINK);
      boxLocal(P, m, xa, xb, 5.22, 5.72, 9.28, 9.48, cOR);
      if (endHere) boxLocal(P, m, endHere * 4.4, endHere * 4.7, yG, 6.0, 9.75, 16.95, WALL);
      if (yG < -0.85) { // banner boards on the front wall, facing the track (the viewer's right is local -x)
        const n = outward.clone().negate();
        BN.quad(L3(m, 4.4, -0.8, 9.735), L3(m, -4.4, -0.8, 9.735), L3(m, -4.4, 0.25, 9.735), L3(m, 4.4, 0.25, 9.735), [0, 0], [2, 0], [2, 1], [0, 1], n);
      }
      for (let r = 0; r < ROWS; r++) for (let j = 0; j < SEATS; j++) {
        // the palms below draw from the shared PRNG R; it advances here exactly as when the seats were filled with box
        // people (1 number per seat, 7 more per taken seat), so the approved palm layout stays where it is
        if (R() <= DENS.boxCrowd) for (let q = 0; q < 7; q++) R();
        if (RC() > DENS.crowd) continue;
        const x = -4.1 + j * (8.2 / (SEATS - 1)) + (RC() - 0.5) * 0.1, z = 10.05 + 0.82 * r + 0.46 + (RC() - 0.5) * 0.08;
        seats.push({ p: L3(m, x, -0.55 + 0.42 * r, z), side, mod: i });
      }
    }
    buildCrowd(group, seats, ctx);
  }

  // ---- palms: a verge band 12–19 m from the centreline (crowns rise past the barrier) and a sparser band behind
  {
    const TRUNK = col('#8b7257'), LEAF = [col('#4c8a3b'), col('#5b9a45')];
    const palm = (x, y, z, H, lean, yaw, nf) => {
      const ax = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw)), az = new THREE.Vector3(-Math.sin(yaw), 0, Math.cos(yaw));
      const ctr = t => new THREE.Vector3(x, y + t * H, z).addScaledVector(ax, lean * t * t * H * 0.3);
      for (let i = 0; i < 5; i++) {
        const t0 = i / 5, t1 = (i + 1) / 5, c0 = ctr(t0), c1 = ctr(t1), r0 = 0.3 - 0.13 * t0, r1 = 0.3 - 0.13 * t1;
        for (let j = 0; j < 6; j++) {
          const a0 = j / 6 * Math.PI * 2, a1 = (j + 1) / 6 * Math.PI * 2;
          const d0 = ax.clone().multiplyScalar(Math.cos(a0)).addScaledVector(az, Math.sin(a0)), d1 = ax.clone().multiplyScalar(Math.cos(a1)).addScaledVector(az, Math.sin(a1));
          P.quad(c0.clone().addScaledVector(d0, r0), c0.clone().addScaledVector(d1, r0), c1.clone().addScaledVector(d1, r1), c1.clone().addScaledVector(d0, r1), TRUNK, null, d0.clone().add(d1));
        }
      }
      const top = ctr(1), len = 3.0 + H * 0.08, leaf = LEAF[R() < 0.5 ? 0 : 1];
      for (let k = 0; k < nf; k++) {
        const ang = yaw + k / nf * Math.PI * 2 + (R() - 0.5) * 0.4, lk = len * (0.85 + R() * 0.3), droop = 0.55 + R() * 0.35;
        const dv = new THREE.Vector3(Math.cos(ang), 0, Math.sin(ang)), sv = new THREE.Vector3(-Math.sin(ang), 0, Math.cos(ang));
        const pt = u => top.clone().addScaledVector(dv, lk * u).add(V.set(0, lk * (0.38 * u - droop * u * u), 0));
        const wd = u => 0.5 * (1 - u) + 0.07;
        for (let s = 0; s < 4; s++) {
          const u0 = s / 4, u1 = (s + 1) / 4, p0 = pt(u0), p1 = pt(u1);
          const a0 = p0.clone().addScaledVector(sv, wd(u0)), b0 = p0.clone().addScaledVector(sv, -wd(u0));
          const a1 = p1.clone().addScaledVector(sv, wd(u1)), b1 = p1.clone().addScaledVector(sv, -wd(u1));
          P.quad(b0, a0, a1, b1, leaf, null, UP); P.quad(b0, a0, a1, b1, leaf, null, DOWN); // both sides
        }
      }
    };
    // trunks ≥ 12.5 m and crowns ≥ 12.2 m from any centreline, leaning away from the road: the longest frond is
    // 4.6 m, so no crown reaches over the barrier (7.4 m) where a wall-hugging camera could clip it
    let placed = 0;
    for (let i = 0; i < DENS.palms * 8 && placed < DENS.palms; i++) {
      const s = R() * L, side = R() < 0.5 ? 1 : -1, far = R() < 0.3, c0 = sample(track, s);
      const p = toWorld(track, s, side * (far ? W + 18 + R() * 30 : W + 5.5 + R() * 6.5));
      if (terrainH(p.x, p.z) < 0.6 || trackDist(p.x, p.z) < 12.5 || isBlocked(occ, p.x, p.z, 2.6)) continue;
      const n0 = occ.length, H = 7.5 + R() * 5.5, clump = 1 + (R() < 0.45 ? 1 : 0) + (R() < 0.2 ? 1 : 0), away = Math.atan2(p.z - c0.z, p.x - c0.x);
      for (let c = 0; c < clump && placed < DENS.palms; c++) {
        const x = p.x + (c ? (R() - 0.5) * 5 : 0), z = p.z + (c ? (R() - 0.5) * 5 : 0);
        const h = H * (c ? 0.78 + R() * 0.25 : 1), lean = 0.25 + R() * 0.5, yaw = away + (R() - 0.5) * 1.2, off = lean * h * 0.3;
        if (trackDist(x + Math.cos(yaw) * off, z + Math.sin(yaw) * off) < 12.2) continue;
        if (c && (terrainH(x, z) < 0.6 || trackDist(x, z) < 12.5 || isBlocked(occ, x, z, 1.6, n0))) continue;
        palm(x, terrainH(x, z) - 0.25, z, h, lean, yaw, DENS.fronds);
        occ.push({ x, z, r: 2.4 }); placed++;
      }
    }
  }

  // ---- start lights + crowd excitement follow the race state that main.js writes into world.race
  const OFF = col('#262c3a'), ON = col(PAL.orange2).multiplyScalar(2.0), GO = col(PAL.gold).multiplyScalar(1.8);
  let lampKey = '', lastT = 0;
  const setLamps = (key, n, c) => {
    if (key === lampKey) return; lampKey = key;
    for (let i = 0; i < 6; i++) lamps.setColorAt(i, i % 3 < n ? c : OFF);
    lamps.instanceColor.needsUpdate = true;
  };
  return {
    arches, bands,
    update(t, race) {
      const dt = Math.min(0.1, Math.max(0, t - lastT)); lastT = t;
      ctx.animU.uTime.value = t;
      const hype = race.phase === 'countdown' || race.phase === 'result' || (race.phase === 'race' && race.raceT < 2.5);
      const u = ctx.animU.uCheer; u.value += ((hype ? 1 : 0.35) - u.value) * Math.min(1, dt * 3);
      // 3 → 2 → 1: one more column of orange lamps per count, all gold at GO and on the result screen
      if (race.phase === 'countdown') { const n = race.countT > 2 ? 1 : race.countT > 1 ? 2 : 3; setLamps('c' + n, n, ON); }
      else if ((race.phase === 'race' && race.raceT < 1.6) || race.phase === 'result') setLamps('go', 3, GO);
      else setLamps('off', 0, OFF);
    },
  };
}

/**
 * Start line, grid slots and the chequered line as ONE decal mesh 2 cm over the deck with polygonOffset: grid and
 * start/finish paint are decal meshes laid over the road, not part of the tiling albedo (PiBoSo track creation guide;
 * Assetto Corsa track modding). White paint marks the start line and the grid positions (FIA Appendix O; FIM circuit
 * standards 4.11), here in paper and widened from 10 cm to 20–30 cm so the lines still read from the grid camera 10 m
 * back. Slots take the F1 shape — a forward line and two box lines, open at the back, 2.7 m wide — in rows of three
 * because the rider starts on the centreline, rows 8 m apart. Wear: pores, chips and scuffs are cut out of the paint by
 * the alpha test, so the asphalt shows through. The chequered line keeps its pattern, size and material settings.
 * @param {object} track
 * @returns {THREE.Mesh}
 */
export function buildStartDecals(track) {
  const R = rng(17);
  // canvas rows 0–31: the chequer (16 × 2 squares); 32–47: its second row again (bleed guard); 48–255: worn paper paint
  const cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
  for (let i = 0; i < 16; i++) for (let j = 0; j < 3; j++) { g.fillStyle = (i + Math.min(j, 1)) % 2 ? '#111' : '#f5f5f5'; g.fillRect(i * 16, j * 16, 16, 16); }
  g.fillStyle = PAL.paper; g.fillRect(0, 48, 256, 208);
  g.globalCompositeOperation = 'destination-out';
  for (let q = 0; q < 1700; q++) { const sz = R() < 0.8 ? 1 : 2; g.fillRect(Math.floor(R() * 256), 52 + Math.floor(R() * 200), sz, sz); } // pores
  for (let q = 0; q < 50; q++) { // chips
    const cx = R() * 256, cy = 58 + R() * 188, r = 1.5 + R() * 4, nv = 5 + Math.floor(R() * 3);
    g.beginPath();
    for (let v = 0; v < nv; v++) { const a = v / nv * Math.PI * 2, rr = r * (0.5 + R() * 0.7); g.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.7); }
    g.closePath(); g.fill();
  }
  for (let q = 0; q < 12; q++) g.fillRect(R() * 226, 54 + R() * 196, 10 + R() * 30, R() < 0.3 ? 2 : 1); // scuffs along u = along travel
  g.globalCompositeOperation = 'source-over';
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;

  const pos = [], uv = [], e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
  const at = (s, d) => { const w = toWorld(track, s, d); return new THREE.Vector3(w.x, w.y + 0.02, w.z); };
  const tri = (p, t) => { // every face looks up
    e1.subVectors(p[1], p[0]); e2.subVectors(p[2], p[0]);
    for (const k of e1.cross(e2).y < 0 ? [0, 2, 1] : [0, 1, 2]) { pos.push(p[k].x, p[k].y, p[k].z); uv.push(t[k][0], t[k][1]); }
  };
  // quad over s0..s1 (along) × dl..dr (left > right), uvs at (s0,dl) (s0,dr) (s1,dr) (s1,dl)
  const quad = (s0, s1, dl, dr, ta, tb, tc, td) => {
    const a = at(s0, dl), b = at(s0, dr), c = at(s1, dr), d = at(s1, dl);
    tri([a, b, c], [ta, tb, tc]); tri([a, c, d], [ta, tc, td]);
  };
  // each paint stripe samples its own window of the worn swatch at 64 px/m, u along s, so the scuffs run with travel
  const SW = 64 / 256, U0 = 4 / 256, U1 = 252 / 256, V0 = 1 - 250 / 256, V1 = 1 - 54 / 256;
  const paint = (s0, s1, dl, dr) => {
    const lu = (s1 - s0) * SW, lv = (dl - dr) * SW, u = U0 + R() * (U1 - U0 - lu), v = V0 + R() * (V1 - V0 - lv);
    quad(s0, s1, dl, dr, [u, v + lv], [u, v], [u + lu, v], [u + lu, v + lv]);
  };
  // chequered line: 2W × 1.6 m centred on s = 2 (GANTRY_S), u = 0 on the right edge; two pieces follow the deck height
  const cs = s => 1 - (s - (GANTRY_S - 0.8)) / 1.6 * 0.125;
  for (const [s0, s1] of [[GANTRY_S - 0.8, GANTRY_S], [GANTRY_S, GANTRY_S + 0.8]]) quad(s0, s1, W, -W, [1, cs(s0)], [0, cs(s0)], [0, cs(s1)], [1, cs(s1)]);
  // start line: 30 cm across the full width, just ahead of the board's nose (s = 0.78) and 10 cm short of the chequer
  const SL = [GANTRY_S - 1.2, GANTRY_S - 0.9];
  for (let k = 0; k < 6; k++) { const dl = 6.84 - k * 2.28; paint(SL[0], SL[1], dl, dl - 2.28); }
  // grid slots: 2.7 m wide, 20 cm lines, box lines 1.9 m long; row 0 uses the start line as its forward line
  const HALF = 1.35, LINE = 0.2, BOX = 1.9;
  for (let row = 0; row < 3; row++) {
    const fr = row ? SL[1] - LINE - 8 * row : SL[0]; // rear edge of the slot's forward line
    for (const dc of [4, 0, -4]) {
      if (row) paint(fr, fr + LINE, dc + HALF, dc - HALF);
      paint(fr - BOX, fr, dc + HALF, dc + HALF - LINE);
      paint(fr - BOX, fr, dc - HALF + LINE, dc - HALF);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, alphaTest: 0.5, polygonOffset: true, polygonOffsetFactor: -2 }));
  mesh.receiveShadow = true;
  return mesh;
}
