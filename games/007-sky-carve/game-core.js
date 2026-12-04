// game-core.js — deterministic rules for 「ミルフィ・スカイカービング」 (fixed 60 Hz, no DOM, no three.js).
// Design sources (README / knowledge/design/hover-race-drift-boost.md):
//  * one verb with depth = the drift mini-turbo: hold a drift through a corner, sparks escalate blue → orange → pink,
//    release for a timed boost (Kotaku "Everything you didn't know about drifting in MK8D"; MK64 director Konno on
//    why the smoke colour changes: it is the reward signal — nintendoeverything). Beginners can ignore it and still finish.
//  * Sakurai (knowledge/design/sakurai-principles-applied.md): risk next to reward — rings sit on the tight line next to
//    the wall; touching the wall throws away the drift charge and 20 % speed. "あと○周" and the medal target are always shown.
//    R = instant retry. A start-boost window at GO rewards timing the countdown.
//  * keyboard assist: with no steer input the board eases back to the track direction (racing-game steering assist),
//    perceived speed is sold by the presentation layer (gamedesign.gg "Racing game design").
export const TICK = 1 / 60;
export const LAPS = 3;
export const RULES = {
  halfWidth: 7, boardHalf: 0.65, baseSpeed: 31, boostSpeed: 44, accel: 15, overDecay: 7, brake: 26, minSpeed: 6,
  steerRate: 1.55, driftBase: 1.05, driftRange: 0.8, assist: 2.2, maxYaw: 0.85,
  // v5 accessible drift (MK8DX hold-R-and-turn + Smart Steering, Sonic Racing CrossWorlds hold-to-drift, Ridge Racer 3D
  // one-button drift with a lighter wall penalty, Hot Shot Racing "easy for anyone, hard to master"):
  //  driftAssist: with the stick centred the drift follows the corner (+ a small inside bias) instead of a fixed spin rate
  //  driftEnterSteer: steer needed to start a drift while the button is held (entry no longer needs a fresh press)
  //  wallGuard: rad/s the board is eased away from the wall during a drift (yaw toward a wall inside wallGuardDist)
  driftAssist: 0.8, driftInside: 0.12, driftEnterSteer: 0.12, driftScrub: 0.7, wallGuard: 2.0, wallGuardDist: 1.6,
  tiers: [0.4, 0.9, 1.5], boostTime: [0, 0.75, 1.25, 1.9], driftMinSpeed: 9,
  ringRadius: 1.9, ringBoost: 0.28, wallKeep: 0.8, countdown: 3, startWindow: 0.35,
};
// closed course around the clifftop island (x, z, height above sea). ~1.1 km per lap.
export const COURSE = [
  [0, 0, 14], [90, -10, 16], [170, -40, 19], [215, -110, 21], [200, -180, 18], [140, -205, 15], [80, -185, 13],
  [40, -140, 12], [-10, -150, 13], [-60, -200, 15], [-130, -210, 17], [-190, -160, 18], [-205, -80, 16], [-170, -20, 14],
  [-100, 20, 13], [-50, 22, 13],
];

function catmull(p0, p1, p2, p3, t) {
  const t2 = t * t, t3 = t2 * t;
  return p1.map((_, i) => 0.5 * ((2 * p1[i]) + (-p0[i] + p2[i]) * t + (2 * p0[i] - 5 * p1[i] + 4 * p2[i] - p3[i]) * t2 + (-p0[i] + 3 * p1[i] - 3 * p2[i] + p3[i]) * t3));
}
const wrapA = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };

/** Sample the closed spline every ~1 m: centre, heading θ (tangent = (cos θ, -sin θ) in x/z), curvature dθ/ds (+ = left). */
export function buildTrack(points = COURSE, step = 1) {
  const dense = []; const n = points.length;
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n], p1 = points[i], p2 = points[(i + 1) % n], p3 = points[(i + 2) % n];
    for (let k = 0; k < 40; k++) dense.push(catmull(p0, p1, p2, p3, k / 40));
  }
  // resample by arc length
  const arc = [0];
  for (let i = 1; i <= dense.length; i++) { const a = dense[i - 1], b = dense[i % dense.length]; arc.push(arc[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const length = arc[arc.length - 1], N = Math.round(length / step), ds = length / N;
  const x = new Float64Array(N), z = new Float64Array(N), y = new Float64Array(N), th = new Float64Array(N), k = new Float64Array(N);
  let j = 0;
  for (let i = 0; i < N; i++) {
    const s = i * ds; while (arc[j + 1] < s) j++;
    const a = dense[j], b = dense[(j + 1) % dense.length], f = (s - arc[j]) / (arc[j + 1] - arc[j] || 1);
    x[i] = a[0] + (b[0] - a[0]) * f; z[i] = a[1] + (b[1] - a[1]) * f; y[i] = a[2] + (b[2] - a[2]) * f;
  }
  for (let i = 0; i < N; i++) { const b = (i + 1) % N; th[i] = Math.atan2(-(z[b] - z[i]), x[b] - x[i]); }
  for (let i = 0; i < N; i++) k[i] = wrapA(th[(i + 1) % N] - th[i]) / ds;
  // smooth curvature a little (it drives steering and the AI)
  const ks = new Float64Array(N);
  for (let i = 0; i < N; i++) { let acc = 0; for (let o = -6; o <= 6; o++) acc += k[(i + o + N) % N]; ks[i] = acc / 13; }
  return { N, ds, length, x, z, y, th, k: ks };
}
export function sample(tr, s) {
  const L = tr.length; s = ((s % L) + L) % L;
  const f = s / tr.ds, i = Math.floor(f) % tr.N, b = (i + 1) % tr.N, t = f - Math.floor(f);
  const th = tr.th[i] + wrapA(tr.th[b] - tr.th[i]) * t;
  return { x: tr.x[i] + (tr.x[b] - tr.x[i]) * t, z: tr.z[i] + (tr.z[b] - tr.z[i]) * t, y: tr.y[i] + (tr.y[b] - tr.y[i]) * t, th, k: tr.k[i] + (tr.k[b] - tr.k[i]) * t };
}
/** world position of a track-space point (s along, d to the left) */
export function toWorld(tr, s, d) {
  const c = sample(tr, s);
  return { x: c.x - Math.sin(c.th) * d, z: c.z - Math.cos(c.th) * d, y: c.y, th: c.th };
}
/** rings: on the tight line of each corner (inside, next to the wall = risk), centred on straights */
export function buildRings(tr) {
  const rings = []; const gap = 58;
  for (let s = 70; s < tr.length - 30; s += gap) {
    let kk = 0; for (let o = 0; o < 30; o++) kk += sample(tr, s + o).k; kk /= 30;
    const corner = Math.abs(kk) > 0.006;
    const d = corner ? Math.sign(kk) * (RULES.halfWidth - 2.1) : ((rings.length % 3) - 1) * 2.4;
    rings.push({ s, d, corner });
  }
  return rings;
}

function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function createGame(seed = 1, track = buildTrack()) {
  const rings = buildRings(track);
  return {
    seed, rand: rng(seed), track, rings, t: 0, phase: 'countdown', countT: RULES.countdown, events: [],
    p: { s: 0, d: 0, yaw: 0, speed: 0, drift: 0, driftT: 0, tier: 0, boostT: 0, boostTier: 0, bumpT: 0, lap: 0, lapStart: 0, hover: 0 },
    raceT: 0, laps: [], ringIdx: 0, ringsGot: 0, ringsTotal: rings.length * LAPS, combo: 0, bestCombo: 0,
    stats: { drifts: [0, 0, 0, 0], bumps: 0, boosts: 0, startBoost: false, topSpeed: 0 },
    prev: { drift: false, held: 0 }, over: false,
  };
}
const emit = (g, type, o = {}) => g.events.push({ type, ...o });
export function drainEvents(g) { const e = g.events; g.events = []; return e; }
export const lapLeft = g => Math.max(0, LAPS - g.p.lap);

/** yaw rate during a drift. Centred stick: follow the corner (+ inside bias) blended with the old fixed spin; stick in = tighter, out = wider (MK8DX). */
export function driftRate(p, k, steer) {
  const R = RULES, need = k * p.speed * Math.cos(p.yaw);
  const line = Math.sign(need) === p.drift ? need + p.drift * R.driftInside : p.drift * R.driftInside;
  return (1 - R.driftAssist) * p.drift * R.driftBase + R.driftAssist * line + R.driftRange * steer;
}
/** on-screen cue: corner ahead and not drifting (until the player has drifted a few times) */
export function driftCue(g) {
  const p = g.p; if (g.phase !== 'race' || p.drift || (g.stats.driftStarts || 0) >= 4 || p.speed < RULES.driftMinSpeed) return 0;
  let k = 0; for (let o = 10; o <= 40; o += 10) k += sample(g.track, p.s + o).k;
  return Math.abs(k / 4) > 0.011 ? Math.sign(k) : 0;
}
/** input: { steer: -1..1 (+ = left), drift: bool, brake: bool } */
export function step(g, input = {}) {
  const R = RULES, p = g.p, dt = TICK, tr = g.track;
  g.t += dt;
  const steer = Math.max(-1, Math.min(1, input.steer || 0)), drift = !!input.drift;
  if (g.phase === 'countdown') {
    const before = Math.ceil(g.countT);
    g.countT -= dt;
    g.prev.held = drift ? g.prev.held + dt : 0;
    if (Math.ceil(g.countT) !== before && g.countT > 0) emit(g, 'count', { n: Math.ceil(g.countT) });
    if (g.countT <= 0) {
      g.phase = 'race'; emit(g, 'go');
      // start boost: drift key pressed inside the last window before GO (and not held from long before)
      if (drift && g.prev.held > 0 && g.prev.held <= R.startWindow + 0.05) { p.boostT = 1.1; p.boostTier = 2; g.stats.startBoost = true; emit(g, 'boost', { tier: 2, start: true }); }
    }
    g.prev.drift = drift; return;
  }
  if (g.phase === 'done') { p.speed = Math.max(0, p.speed - 18 * dt); p.s += p.speed * dt; return; }
  g.raceT += dt;

  // --- drift state (lock a direction when the drift key goes down while steering)
  if (drift && !p.drift && Math.abs(steer) > R.driftEnterSteer && p.speed > R.driftMinSpeed) { p.drift = Math.sign(steer); p.driftT = 0; p.tier = 0; g.stats.driftStarts = (g.stats.driftStarts || 0) + 1; emit(g, 'driftStart', { dir: p.drift }); }
  if (p.drift && (!drift || p.speed < R.driftMinSpeed * 0.8)) {
    if (p.tier > 0) { p.boostT = Math.max(p.boostT, R.boostTime[p.tier]); p.boostTier = p.tier; g.stats.boosts++; g.stats.drifts[p.tier]++; emit(g, 'boost', { tier: p.tier }); }
    else emit(g, 'driftEnd');
    p.drift = 0; p.driftT = 0; p.tier = 0;
  }
  if (p.drift) {
    p.driftT += dt;
    const nt = p.driftT >= R.tiers[2] ? 3 : p.driftT >= R.tiers[1] ? 2 : p.driftT >= R.tiers[0] ? 1 : 0;
    if (nt > p.tier) { p.tier = nt; emit(g, 'tier', { tier: nt }); }
  }
  // --- speed
  const cap = p.boostT > 0 ? R.boostSpeed : R.baseSpeed;
  if (input.brake) p.speed -= R.brake * dt;
  else if (p.speed < cap) p.speed = Math.min(cap, p.speed + (p.boostT > 0 ? R.accel * 2.4 : R.accel) * dt);
  else p.speed = Math.max(cap, p.speed - R.overDecay * dt);
  if (p.drift) p.speed -= R.driftScrub * dt; // drifting scrubs a little speed: the boost has to pay it back
  p.speed = Math.max(input.brake ? 0 : R.minSpeed, p.speed);
  if (p.boostT > 0) p.boostT = Math.max(0, p.boostT - dt);
  g.stats.topSpeed = Math.max(g.stats.topSpeed, p.speed);
  // --- steering in track space
  const c = sample(tr, p.s);
  let rate;
  if (p.drift) {
    rate = driftRate(p, c.k, steer);
    // drift wall guard (Smart Steering-like): ease the nose away when sliding into a wall
    const lim0 = R.halfWidth - R.boardHalf;
    if (Math.abs(p.d) > lim0 - R.wallGuardDist && Math.sign(p.yaw) === Math.sign(p.d)) rate -= Math.sign(p.d) * R.wallGuard;
  } else rate = steer * R.steerRate;
  const ds = p.speed * Math.cos(p.yaw) * dt;
  p.yaw += rate * dt - c.k * ds;
  if (!p.drift && Math.abs(steer) < 0.15) p.yaw -= p.yaw * Math.min(1, R.assist * dt);
  p.yaw = Math.max(-R.maxYaw, Math.min(R.maxYaw, p.yaw));
  const prevS = p.s;
  p.s += ds; p.d += p.speed * Math.sin(p.yaw) * dt;
  // --- walls
  if (p.bumpT > 0) p.bumpT -= dt;
  const lim = R.halfWidth - R.boardHalf;
  if (Math.abs(p.d) > lim) {
    const side = Math.sign(p.d); p.d = side * lim;
    if (Math.sign(p.yaw) === side || p.yaw === 0) {
      if (p.bumpT <= 0) {
        const hard = Math.abs(p.yaw) > 0.18;
        p.speed *= hard ? R.wallKeep : 0.94; g.stats.bumps++;
        // v5: a scrape keeps the drift; a hard hit costs one spark tier (was: the whole charge)
        const lost = hard && p.drift && p.tier > 0;
        emit(g, 'bump', { side, hard, lostCharge: lost });
        if (lost) { p.tier--; p.driftT = p.tier ? R.tiers[p.tier - 1] : 0; }
        p.bumpT = 0.35; if (hard) g.combo = 0;
      }
      p.yaw = -side * Math.min(0.12, Math.abs(p.yaw) * 0.35);
    }
  }
  // --- rings (crossing test along s)
  const L = tr.length;
  const lapS = s => ((s % L) + L) % L;
  while (g.ringIdx < g.rings.length) {
    const r = g.rings[g.ringIdx];
    const target = p.lap * L + r.s;
    if (p.s < target) break;
    if (Math.abs(p.d - r.d) <= R.ringRadius) {
      g.ringsGot++; g.combo++; g.bestCombo = Math.max(g.bestCombo, g.combo);
      p.boostT = Math.max(p.boostT, R.ringBoost); if (p.boostTier < 1) p.boostTier = 1;
      emit(g, 'ring', { i: g.ringIdx, combo: g.combo, corner: r.corner });
    } else { if (g.combo > 0) emit(g, 'ringMiss', { combo: g.combo }); g.combo = 0; }
    g.ringIdx++;
  }
  // --- laps
  if (p.s >= (p.lap + 1) * L) {
    const lt = g.raceT - p.lapStart; g.laps.push(lt); p.lap++; p.lapStart = g.raceT; g.ringIdx = 0;
    if (p.lap >= LAPS) { g.phase = 'done'; g.over = true; p.drift = 0; emit(g, 'finish', { time: g.raceT, lap: lt }); }
    else emit(g, 'lap', { lap: p.lap, time: lt, final: p.lap === LAPS - 1 });
  }
  void prevS; void lapS;
  g.prev.drift = drift;
}

// medal times (seconds, whole race) — tuned against the AUTO line (playtest.mjs prints its time)
export const MEDALS = { gold: 90, silver: 97, bronze: 106 };
export function medalFor(t) { return t <= MEDALS.gold ? 'gold' : t <= MEDALS.silver ? 'silver' : t <= MEDALS.bronze ? 'bronze' : null; }
export function starsFor(g) {
  return [g.over, !!g.over && g.raceT <= MEDALS.gold, g.ringsGot >= Math.ceil(g.ringsTotal * 0.9)];
}

/** AUTO driver for tests and attract mode: aims for the next ring (or the inside line), drifts long corners. */
export function botInput(g) {
  const p = g.p, tr = g.track, R = RULES;
  if (g.phase === 'countdown') return { drift: g.countT < R.startWindow - 0.05 };
  const look = 10 + p.speed * 0.55;
  let kAhead = 0; for (let o = 5; o < 45; o += 5) kAhead += sample(tr, p.s + o).k; kAhead /= 8;
  const r = g.rings[g.ringIdx];
  let dT = -Math.sign(kAhead) * 0 + Math.sign(kAhead) * Math.min(3.5, Math.abs(kAhead) * 300);
  if (r) { const ahead = p.lap * tr.length + r.s - p.s; if (ahead < 70 && ahead > 0) dT = r.d; }
  dT = Math.max(-(R.halfWidth - 1.4), Math.min(R.halfWidth - 1.4, dT));
  const desiredYaw = Math.atan2(dT - p.d, look);
  const cHere = sample(tr, p.s).k;
  const ff = cHere * p.speed;
  let steer, drift = false;
  if (p.drift) {
    // modulate the locked drift so the yaw rate matches the corner
    const need = ff + (desiredYaw - p.yaw) * 2.5;
    steer = Math.max(-1, Math.min(1, (need - driftRate(p, cHere, 0)) / R.driftRange));
    drift = Math.abs(kAhead) > 0.0045 || p.driftT < 0.3;
    if (p.tier >= 3 && Math.abs(kAhead) < 0.009) drift = false;
  } else {
    steer = Math.max(-1, Math.min(1, (ff + (desiredYaw - p.yaw) * 3.2) / R.steerRate));
    if (Math.abs(kAhead) > 0.011 && p.speed > 20 && Math.abs(p.d) < R.halfWidth - 2) { drift = true; steer = Math.sign(kAhead); }
  }
  return { steer, drift, brake: false };
}
