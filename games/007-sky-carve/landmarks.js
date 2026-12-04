// landmarks.js — orientation landmarks and a composed horizon for 潮風サーキット (look/opus-visual-review.md, gap 4).
//  * 1–3 memorable landmarks per track for orientation (WRC level design, gamedeveloper.com "Racing level design")
//  * Forza "Art Direct for 100 MPH": give the centre diamond of the road wedge something to look at → the lighthouse
//    stands on the east headland just right of where the start straight vanishes, with its sightline kept clear
//  * wind turbines on the south-east cliffs (slow rotors = life in the mid-ground) and a white cliff-top town with
//    terracotta roofs on the south-west cliffs; sailboats give the sea a scale cue
//  * a ring of far islands: the existing exp² fog turns them into layered pale silhouettes (aerial perspective)
// Everything is placed at load by marching from the island centre to the cliff edge (terrainHeight), so it follows the
// procedural coastline; positions are pushed into the shared keep-out list before the trees are scattered.
import * as THREE from 'three';
import { toWorld } from './game-core.js';
import { Batch, PAL, UP, col, nonIndexed, boxLocal, isBlocked, rng } from './props.js';

const WIND = new THREE.Vector3(0.707, 0, 0.707); // rotors face the north-east sea breeze (flags stream the other way)

/** decides where the landmarks go and reserves their footprint in ctx.occ */
export function planLandmarks(ctx) {
  const { terrainH, islandC: [cx, cz], occ, trackDist, tier } = ctx, R = rng(1907);
  const edge = (dx, dz) => { let last = -1; for (let t = 60; t <= 440; t += 2) if (terrainH(cx + dx * t, cz + dz * t) > 6) last = t; return last; };
  const onCliff = (deg, inset) => {
    const a = deg * Math.PI / 180, dx = Math.cos(a), dz = Math.sin(a), t = edge(dx, dz);
    return t < 0 ? null : { x: cx + dx * (t - inset), z: cz + dz * (t - inset), dx, dz };
  };
  const plan = { lighthouse: null, turbines: [], town: null, houses: [], boats: [] };
  // the start straight leaves the line heading ~13° (x/-z) and the first arch (≈ s 120) covers ~6°–13.5° seen from the
  // grid camera; bearing 22° from the island centre puts the lighthouse just right of it (~1.5°) instead of behind it
  for (const inset of [9, 16, 4]) { const p = onCliff(22, inset); if (p && trackDist(p.x, p.z) > 30) { plan.lighthouse = p; break; } }
  if (plan.lighthouse) {
    const lh = plan.lighthouse; occ.push({ x: lh.x, z: lh.z, r: 10 });
    // keep the sightline from the grid camera to the lighthouse free of trees and palms
    const g = toWorld(ctx.track, -9.5, -1.1), dx = lh.x - g.x, dz = lh.z - g.z, len = Math.hypot(dx, dz);
    for (let t = 20; t < len - 14; t += 10) occ.push({ x: g.x + dx * t / len, z: g.z + dz * t / len, r: 4.5 });
  }

  const tc = onCliff(-115, 30);
  if (tc) {
    plan.town = tc;
    const yaw = Math.atan2(tc.dz, tc.dx), n = { HIGH: 46, MEDIUM: 30, LOW: 18 }[tier.name] || 30;
    if (trackDist(tc.x, tc.z) > 26 && terrainH(tc.x, tc.z) > 6) { plan.tower = { x: tc.x, z: tc.z, yaw }; occ.push({ x: tc.x, z: tc.z, r: 4 }); }
    for (let i = 0; i < n * 8 && plan.houses.length < n; i++) {
      const a = R() * Math.PI * 2, r = Math.sqrt(R()) * 36, x = tc.x + Math.cos(a) * r, z = tc.z + Math.sin(a) * r;
      const w = 4.5 + R() * 3.5, d = 4 + R() * 2.5, half = Math.hypot(w, d) / 2;
      if (terrainH(x, z) < 6.2 || trackDist(x, z) < 18 + half || isBlocked(occ, x, z, half + 0.8)) continue;
      plan.houses.push({ x, z, w, d, h: 3.2 + R() * 2.6, rh: 1.4 + R() * 0.9, yaw: yaw + (R() < 0.5 ? 0 : Math.PI / 2) + (R() - 0.5) * 0.25, wall: (R() * 3) | 0, roof: (R() * 4) | 0 });
      occ.push({ x, z, r: half + 0.6 });
    }
  }
  for (const b of [-36, -52, -68, -84]) {
    const p = onCliff(b, 16);
    if (!p || trackDist(p.x, p.z) < 28 || isBlocked(occ, p.x, p.z, 5)) continue;
    if (plan.turbines.some(q => Math.hypot(q.x - p.x, q.z - p.z) < 48) || (tc && Math.hypot(tc.x - p.x, tc.z - p.z) < 75)) continue;
    plan.turbines.push(p); occ.push({ x: p.x, z: p.z, r: 6 });
  }
  const nb = { HIGH: 12, MEDIUM: 8, LOW: 4 }[tier.name] || 8;
  for (let i = 0; i < 300 && plan.boats.length < nb; i++) {
    const a = R() * Math.PI * 2, k = 1.35 + R() * 1.6, x = cx + Math.cos(a) * 300 * k, z = cz + Math.sin(a) * 205 * k;
    if (terrainH(x, z) > -2.5 || plan.boats.some(b => Math.hypot(b.x - x, b.z - z) < 60)) continue;
    plan.boats.push({ x, z, yaw: R() * Math.PI * 2, s: 0.8 + R() * 0.5 });
  }
  return plan;
}

/**
 * Builds the planned landmarks: static parts into the props batch, rotors and far islands as their own meshes.
 * @returns {{ update(t: number): void }}
 */
export function buildLandmarks(group, P, plan, ctx) {
  const { terrainH, fbm, tier, islandC: [cx, cz] } = ctx;
  const cI = col(PAL.ink), cO = col(PAL.orange), cP = col(PAL.paper), cG = col(PAL.gold);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S1 = new THREE.Vector3(1, 1, 1);
  const cyl = (rt, rb, h, seg, open) => nonIndexed(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open));
  const put = (g, x, y, z, c) => P.geo(g, M.compose(V.set(x, y, z), Q.identity(), S1), c);
  const minGround = (x, z, r) => { let y = Infinity; for (const [ox, oz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) y = Math.min(y, terrainH(x + ox, z + oz)); return y; };

  // ---- lighthouse: paper tower with two orange bands, ink gallery and cap, gold lantern; keeper's house inland
  if (plan.lighthouse) {
    // K = 1.3 → ~37 m overall, so it still reads (~45 px at 720p) from the grid camera ~240 m away
    const { x, z } = plan.lighthouse, y = minGround(x, z, 4) - 0.4, K = 1.3, rAt = h => (2.4 - 0.85 * h / 24) * K;
    for (const [h0, h1, c] of [[0, 9, cP], [9, 11.5, cO], [11.5, 18, cP], [18, 20.5, cO], [20.5, 24, cP]]) put(cyl(rAt(h1), rAt(h0), (h1 - h0) * K, 16, true), x, y + (h0 + h1) / 2 * K, z, c);
    put(cyl(2.35 * K, 2.35 * K, 0.35 * K, 16, false), x, y + 24.18 * K, z, cI);
    put(cyl(2.3 * K, 2.3 * K, 0.9 * K, 16, true), x, y + 24.8 * K, z, cI);
    put(cyl(1.15 * K, 1.15 * K, 2.4 * K, 12, false), x, y + 25.55 * K, z, cG);
    put(nonIndexed(new THREE.ConeGeometry(1.5 * K, 1.7 * K, 12)), x, y + 27.6 * K, z, cI);
    const ix = cx - x, iz = cz - z, il = Math.hypot(ix, iz) || 1, hx = x + ix / il * 6.5, hz = z + iz / il * 6.5;
    const hm = new THREE.Matrix4().makeRotationY(Math.atan2(-iz, ix)).setPosition(hx, minGround(hx, hz, 3) - 0.3, hz);
    boxLocal(P, hm, -3.5, 3.5, 0, 3.8, -2.4, 2.4, cP);
    boxLocal(P, hm, -3.8, 3.8, 3.8, 4.1, -2.7, 2.7, cI);
  }

  // ---- wind turbines: tapered paper towers, nacelles into the wind; rotors are an InstancedMesh that turns
  const hubs = [];
  {
    const nac = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(UP, WIND), UP, WIND); // local z = into the wind
    for (const p of plan.turbines) {
      const y = terrainH(p.x, p.z) - 0.5, H = 48;
      put(cyl(1.0, 1.75, H, 14, true), p.x, y + H / 2, p.z, cP);
      const mm = nac.clone().setPosition(p.x, y + H + 1.0, p.z);
      boxLocal(P, mm, -1.1, 1.1, -1.0, 1.1, -2.6, 1.6, cP);
      boxLocal(P, mm, -1.12, 1.12, -0.25, 0.05, -2.62, 1.62, cO);
      hubs.push(new THREE.Vector3(p.x, y + H + 1.0, p.z).addScaledVector(WIND, 2.3));
    }
  }
  let rotors = null;
  if (hubs.length) {
    const RB = new Batch();
    RB.geo(nonIndexed(new THREE.CylinderGeometry(0.75, 0.75, 1.6, 12).rotateX(Math.PI / 2)), null, cP);
    RB.geo(nonIndexed(new THREE.ConeGeometry(0.75, 1.2, 12).rotateX(Math.PI / 2).translate(0, 0, 1.4)), null, cP);
    for (let b = 0; b < 3; b++) {
      const g = new THREE.BoxGeometry(1.3, 19, 0.22, 1, 4, 1).translate(0, 10.2, 0), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - 0.7 * Math.max(0, p.getY(i) - 0.7) / 19)); // taper to the tip
      g.computeVertexNormals(); g.rotateZ(b * Math.PI * 2 / 3);
      RB.geo(g, null, cP);
    }
    rotors = new THREE.InstancedMesh(RB.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.05 }), hubs.length);
    group.add(rotors);
  }

  // ---- cliff-top town: paper / cream walls, terracotta or ink gable roofs, one tower with an orange spire
  {
    const WALLS = [cP, col('#ece3cf'), col('#e2e5e8')], ROOFS = [col('#d0602a'), col('#c4542a'), col(PAL.orange), cI];
    for (const h of plan.houses) {
      const y = minGround(h.x, h.z, Math.min(h.w, h.d) / 2) - 0.3, top = terrainH(h.x, h.z) + h.h - y;
      const m = new THREE.Matrix4().makeRotationY(h.yaw).setPosition(h.x, y, h.z), wall = WALLS[h.wall], roof = ROOFS[h.roof];
      boxLocal(P, m, -h.w / 2, h.w / 2, 0, top, -h.d / 2, h.d / 2, wall);
      const ox = h.w / 2 + 0.3, oz = h.d / 2 + 0.3, Lp = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyMatrix4(m);
      const a = Lp(-ox, top, -oz), b = Lp(ox, top, -oz), c = Lp(ox, top, oz), d = Lp(-ox, top, oz), e = Lp(-ox, top + h.rh, 0), f = Lp(ox, top + h.rh, 0);
      const mid = Lp(0, top, 0), out = (...pts) => pts.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(pts.length).sub(mid);
      P.quad(a, b, f, e, roof, null, out(a, b, f, e)); P.quad(d, c, f, e, roof, null, out(d, c, f, e));
      P.tri(a, e, d, wall, null, out(a, e, d)); P.tri(b, c, f, wall, null, out(b, c, f));
    }
    if (plan.tower) {
      const { x, z, yaw } = plan.tower, y = minGround(x, z, 1.6) - 0.3, m = new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z);
      boxLocal(P, m, -1.6, 1.6, 0, 13.5, -1.6, 1.6, cP);
      boxLocal(P, m, -1.75, 1.75, 10.6, 11.0, -1.75, 1.75, cI);
      P.geo(nonIndexed(new THREE.ConeGeometry(2.4, 3.6, 4).rotateY(Math.PI / 4)), new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y + 13.5 + 1.8, z), cO);
    }
  }

  // ---- sailboats: paper hull and mainsail, ink cabin and mast, a small orange jib
  for (const b of plan.boats) {
    Q.setFromAxisAngle(UP, b.yaw);
    const m = new THREE.Matrix4().compose(V.set(b.x, 0, b.z), Q, new THREE.Vector3(b.s, b.s, b.s));
    const sideDir = new THREE.Vector3(0, 0, 1).applyQuaternion(Q), Lp = (lx, ly, lz) => new THREE.Vector3(lx, ly, lz).applyMatrix4(m);
    boxLocal(P, m, -3.7, 3.7, -0.5, 0.6, -1.15, 1.15, cP);
    boxLocal(P, m, -1.6, 1.0, 0.6, 1.5, -0.8, 0.8, cI);
    boxLocal(P, m, 0.9, 1.05, 0.6, 10.0, -0.07, 0.07, cI);
    for (const s of [sideDir, sideDir.clone().negate()]) {
      P.tri(Lp(0.85, 1.7, 0), Lp(0.85, 9.6, 0), Lp(-3.2, 1.7, 0), cP, null, s);
      P.tri(Lp(1.15, 1.6, 0), Lp(1.15, 8.6, 0), Lp(3.6, 1.0, 0), cO, null, s);
    }
  }

  // ---- far islands on the horizon (no shadows, flat-shaded; the fog does the aerial perspective)
  {
    const ISLES = [[-350, 1300, 950, 170, 0.55], [700, 1150, 650, 120, 0.6], [1500, -650, 520, 95, 0.7], [250, -1450, 900, 210, 0.5], [-1150, -950, 760, 150, 0.6], [-1500, 250, 620, 230, 0.6]];
    const IB = new Batch(), detail = tier.name === 'LOW' ? 3 : 4, cLow = col('#a29c86'), cMid = col('#5f7d58'), cTop = col('#556f58'), v = new THREE.Vector3();
    ISLES.forEach(([x, z, w, h, dk], i) => {
      const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position;
      for (let k = 0; k < p.count; k++) {
        v.fromBufferAttribute(p, k);
        v.multiplyScalar(0.75 + fbm(v.x * 1.7 + i * 13.1, v.z * 1.7 + v.y * 1.3) * 0.55); if (v.y < 0) v.y *= 0.15;
        p.setXYZ(k, x + v.x * w / 2, v.y * h - h * 0.06, z + v.z * w / 2 * dk);
      }
      g.computeVertexNormals();
      IB.geo(g, null, q => (q.y < h * 0.1 ? cLow : q.y < h * 0.5 ? cMid : cTop));
    });
    group.add(new THREE.Mesh(IB.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, envMapIntensity: 0.35 })));
  }

  const qYaw = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), WIND), qs = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1), RM = new THREE.Matrix4();
  const update = t => {
    if (!rotors) return;
    hubs.forEach((h, i) => { qs.setFromAxisAngle(Z, t * 1.2 + i * 1.7); rotors.setMatrixAt(i, RM.compose(h, Q.copy(qYaw).multiply(qs), S1)); });
    rotors.instanceMatrix.needsUpdate = true;
  };
  update(0); // matrices must be valid before the first frustum test computes the instanced bounding sphere
  return { update };
}
