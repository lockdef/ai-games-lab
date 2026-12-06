// game-core.js — deterministic, pure rules for 「ブリキの配達便」. No three.js, no DOM.
export const SESSION_SECONDS = 120;
export const MAX_TURNS = 8;
export const OVERWIND_GRACE = 0.35;
export const WIND_RATE = 4.0;
export const TABLE = { x: 9.2, z: 5.8 };
export const TRUCK_RADIUS = 0.36;
export const DELIVERY_RADIUS = 1.05;
export const PERFECT_RADIUS = 0.38;

export const HOUSES = [
  { id: 'a1', type: 'A', x: -5.8, z: -2.9, rot: 0, tx: -5.8, tz: -1.65, r: 0.78 },
  { id: 'b1', type: 'B', x: -1.7, z: -3.35, rot: 0, tx: -1.7, tz: -2.05, r: 0.82 },
  { id: 'c1', type: 'C', x: 3.0, z: -2.7, rot: 0, tx: 3.0, tz: -1.42, r: 0.78 },
  { id: 'a2', type: 'A', x: 6.55, z: 0.7, rot: Math.PI / 2, tx: 5.25, tz: 0.7, r: 0.78 },
  { id: 'b2', type: 'B', x: 1.0, z: 2.9, rot: Math.PI, tx: 1.8, tz: 1.62, r: 0.82 },
  { id: 'd1', type: 'D', x: -4.9, z: 2.5, rot: Math.PI, tx: -4.1, tz: 1.18, r: 0.78 },
];

export function distanceForTurns(turns) {
  const t = Math.max(0, Math.min(MAX_TURNS, turns));
  // Convex spring energy: the top turns buy disproportionately more distance.
  return 0.18 * t + 0.32 * Math.pow(t, 1.7);
}
export function turnsForDistance(distance) {
  let lo = 0, hi = MAX_TURNS;
  for (let i = 0; i < 28; i++) {
    const mid = (lo + hi) / 2;
    if (distanceForTurns(mid) < distance) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}
export function tierForTurns(turns) {
  if (turns >= 6) return 'いっぱい';
  if (turns >= 3) return 'ほどほど';
  if (turns >= 1) return 'ちょい';
  return '0';
}
function normAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
function dist(ax, az, bx, bz) { return Math.hypot(ax - bx, az - bz); }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function rand01(g) {
  g.rngState = (g.rngState + 0x6D2B79F5) >>> 0;
  let z = g.rngState;
  z = Math.imul(z ^ (z >>> 15), z | 1);
  z ^= z + Math.imul(z ^ (z >>> 7), z | 61);
  return ((z ^ (z >>> 14)) >>> 0) / 4294967296;
}
function emit(g, type, data = {}) { g.events.push({ type, t: +g.elapsed.toFixed(3), ...data }); }
export function drainEvents(g) { const e = g.events; g.events = []; return e; }

function requestOrder(seed) {
  const base = [0, 2, 4, 1, 5, 3];
  const shift = seed % base.length;
  return base.slice(shift).concat(base.slice(0, shift));
}
function makeColliders() {
  const out = HOUSES.map(h => ({ kind: 'house', id: h.id, x: h.x, z: h.z, r: h.r }));
  const fenceLines = [
    { x: -7.25, z: -0.55, rot: Math.PI / 2, len: 2.4, id: 'fence_w' },
    { x: 5.45, z: -4.25, rot: 0, len: 2.4, id: 'fence_s' },
    { x: 6.95, z: 2.75, rot: Math.PI / 2, len: 2.0, id: 'fence_e' },
    { x: -0.4, z: 4.35, rot: 0, len: 2.4, id: 'fence_n' },
  ];
  for (const f of fenceLines) {
    const dx = Math.cos(f.rot), dz = Math.sin(f.rot);
    for (let k = -1; k <= 1; k++) out.push({ kind: 'fence', id: f.id + k, x: f.x + dx * f.len * k / 3, z: f.z + dz * f.len * k / 3, r: 0.34 });
  }
  for (const [i, p] of [[0, { x: -7.6, z: 3.9 }], [1, { x: 7.55, z: -1.5 }], [2, { x: -2.8, z: 0.2 }]].values())
    out.push({ kind: 'tree', id: 'tree' + i, x: p.x, z: p.z, r: 0.28 });
  return out;
}

export function createGame(seed = 1) {
  const g = {
    seed, rngState: (seed * 2654435761) >>> 0,
    phase: 'title', over: false,
    elapsed: 0, timeLeft: SESSION_SECONDS,
    mode: 'stopped', x: -7.15, z: 3.75, heading: 0.18, speed: 0,
    windTurns: 0, keyTurns: 0, lastHalf: 0, overTimer: 0, fullNotified: false,
    initialTurns: 0, totalDistance: 0, springDistance: 0,
    lastStop: { x: -7.15, z: 3.75, heading: 0.18 }, fallTimer: 0,
    deliveries: 0, perfects: 0, falls: 0, bumps: 0, score: 0, streak: 0, lastGain: 0, teeters: 0,
    requestOrder: requestOrder(seed), requestCursor: 0,
    notice: '', noticeTimer: 0, lastEvent: '',
    colliders: makeColliders(), bumpCooldown: 0,
    hen: { x: 0, z: 0, r: 0.34 }, top: { x: 0, z: 0, r: 0.28 },
    events: [],
  };
  updateObstacles(g, 0);
  return g;
}
export function activeRequest(g) { return HOUSES[g.requestOrder[g.requestCursor % g.requestOrder.length]]; }
export function upcomingRequests(g) {
  return [0, 1, 2].map(i => HOUSES[g.requestOrder[(g.requestCursor + i) % g.requestOrder.length]]);
}
function updateObstacles(g, dt) {
  const t = g.elapsed;
  g.hen.x = -0.7 + 3.6 * Math.sin(t * 0.23 + (g.seed % 5) * 0.4);
  g.hen.z = 0.1 + 1.25 * Math.sin(t * 0.41 + 1.1);
  g.top.x = 4.3 * Math.sin(t * 0.31 + 0.8);
  g.top.z = 1.65 * Math.cos(t * 0.47 + 0.2);
}
function penalize(g, seconds) {
  g.timeLeft = Math.max(0, g.timeLeft - seconds);
}
function beginRun(g) {
  if (g.phase !== 'title') return;
  g.phase = 'play';
  emit(g, 'start');
}
function releaseSpring(g, turns, slipped = false) {
  g.initialTurns = turns;
  g.totalDistance = Math.max(0.08, distanceForTurns(turns) * (slipped ? 0.36 : 1));
  g.springDistance = g.totalDistance;
  g.mode = 'running';
  g.windTurns = 0;
  g.overTimer = 0;
  g.fullNotified = false;
  emit(g, 'release', { turns: +turns.toFixed(2), tier: tierForTurns(turns), slipped });
}
function finishStop(g) {
  g.mode = 'stopped';
  g.speed = 0;
  g.springDistance = 0;
  g.keyTurns = 0;
  g.lastStop = { x: g.x, z: g.z, heading: g.heading };
  const req = activeRequest(g);
  const d = dist(g.x, g.z, req.tx, req.tz);
  if (d <= DELIVERY_RADIUS) {
    const perfect = d <= PERFECT_RADIUS;
    g.deliveries++;
    if (perfect) g.perfects++;
    // risk and reward side by side (sakurai references/gameplay.md 006, 236): the longer the wind you dared,
    // the more the delivery pays; releasing inside the overwind danger band (>= 7.5 turns) pays a ギリギリ bonus;
    // a clean streak (no fall, no overwind in between) adds +20 per link, capped at +100.
    const risky = g.initialTurns >= 7.5;
    g.streak++;
    const gain = 100 + Math.round(g.initialTurns * 10) + (perfect ? 60 : 0) + (risky ? 80 : 0) + Math.min(100, 20 * (g.streak - 1));
    g.score += gain; g.lastGain = gain;
    g.requestCursor++;
    g.notice = risky ? 'ギリギリ巻き！' : perfect ? 'ぴったり！' : 'おとどけ！';
    g.noticeTimer = 1.15;
    g.lastEvent = perfect ? 'perfect' : 'deliver';
    emit(g, perfect ? 'perfect' : 'deliver', { house: req.id, distance: +d.toFixed(3) });
  } else emit(g, 'stop', { x: +g.x.toFixed(2), z: +g.z.toFixed(2) });
}
function startFall(g) {
  g.mode = 'falling';
  g.fallTimer = 0.65;
  g.falls++;
  penalize(g, 3);
  g.notice = '落っこちた…';
  g.noticeTimer = 1.4;
  g.lastEvent = 'fall';
  g.streak = 0;
  emit(g, 'fall', { x: +g.x.toFixed(2), z: +g.z.toFixed(2) });
}
function collideOne(g, c, moving = false) {
  const rr = c.r + TRUCK_RADIUS;
  const dx = g.x - c.x, dz = g.z - c.z;
  const d = Math.hypot(dx, dz);
  if (d <= 0.0001 || d >= rr || g.bumpCooldown > 0) return;
  const nx = dx / d, nz = dz / d;
  g.x = c.x + nx * rr;
  g.z = c.z + nz * rr;
  let vx = Math.sin(g.heading), vz = Math.cos(g.heading);
  const dot = vx * nx + vz * nz;
  if (dot < 0) {
    vx -= 2 * dot * nx;
    vz -= 2 * dot * nz;
    g.heading = Math.atan2(vx, vz) + (rand01(g) - 0.5) * 0.45;
  } else g.heading += (rand01(g) - 0.5) * 0.35;
  g.springDistance *= moving ? 0.48 : 0.58;
  g.bumpCooldown = 0.32;
  g.bumps++;
  g.lastEvent = 'bump';
  emit(g, 'bump', { kind: moving ? 'toy' : c.kind, x: +g.x.toFixed(2), z: +g.z.toFixed(2) });
}
function endIfTime(g) {
  if (g.phase === 'play' && g.timeLeft <= 0) {
    g.timeLeft = 0;
    g.phase = 'result';
    g.over = true;
    g.mode = 'stopped';
    g.speed = 0;
    emit(g, 'timeup');
  }
}
export function step(g, input = {}, dt = 1 / 60) {
  if (!input) input = {};
  if (g.phase === 'title') {
    if (input.start) beginRun(g);
    return g;
  }
  if (g.phase === 'result') return g;
  dt = clamp(dt, 0, 0.05);
  g.elapsed += dt;
  g.timeLeft -= dt;
  if (g.noticeTimer > 0) g.noticeTimer -= dt;
  if (g.bumpCooldown > 0) g.bumpCooldown -= dt;
  updateObstacles(g, dt);

  if (g.mode === 'falling') {
    g.fallTimer -= dt;
    if (g.fallTimer <= 0) {
      g.x = g.lastStop.x; g.z = g.lastStop.z; g.heading = g.lastStop.heading;
      g.mode = 'stopped'; g.speed = 0; g.springDistance = 0; g.keyTurns = 0;
      emit(g, 'recover');
    }
    endIfTime(g);
    return g;
  }

  const steer = clamp(input.steer || 0, -1, 1);
  if (g.mode === 'stopped') {
    // The reversible half of the decision: the toy can be aimed before committing spring power.
    if (!input.wind && steer) g.heading = normAngle(g.heading + steer * 1.25 * dt);
    if (input.wind) {
      g.mode = 'winding';
      g.windTurns = 0;
      g.keyTurns = 0;
      g.lastHalf = 0;
      g.overTimer = 0;
      g.fullNotified = false;
      emit(g, 'wind_start');
    }
  } else if (g.mode === 'winding') {
    if (!input.wind) {
      if (g.windTurns >= 0.25) releaseSpring(g, g.windTurns);
      else { g.mode = 'stopped'; g.windTurns = 0; g.keyTurns = 0; }
    } else {
      const before = g.windTurns;
      g.windTurns = Math.min(MAX_TURNS, g.windTurns + WIND_RATE * dt);
      g.keyTurns = g.windTurns;
      const half = Math.floor(g.windTurns * 2 + 1e-6);
      if (half > g.lastHalf) {
        for (let h = g.lastHalf + 1; h <= half; h++) emit(g, 'wind_tick', { half: h });
        g.lastHalf = half;
      }
      if (g.windTurns >= MAX_TURNS) {
        if (!g.fullNotified) { emit(g, 'wind_full'); g.fullNotified = true; }
        g.overTimer += dt;
        if (g.overTimer > OVERWIND_GRACE) {
          penalize(g, 3);
          g.notice = '巻きすぎ！';
          g.noticeTimer = 1.35;
          g.lastEvent = 'overwind'; g.streak = 0;
          emit(g, 'overwind');
          releaseSpring(g, 0.9, true);
        }
      } else g.overTimer = 0;
    }
  } else if (g.mode === 'running') {
    const spd = 1.4 * Math.sqrt(Math.max(0, g.springDistance));
    g.speed = spd;
    const authority = 0.55 + 1.45 / (1 + spd * 1.2);
    g.heading = normAngle(g.heading + steer * authority * dt);
    const vx = Math.sin(g.heading), vz = Math.cos(g.heading);
    g.x += vx * spd * dt;
    g.z += vz * spd * dt;
    g.springDistance -= spd * dt * (1 + Math.abs(steer) * 0.18);
    g.keyTurns = g.initialTurns * clamp(g.springDistance / Math.max(0.001, g.totalDistance), 0, 1);

    if (Math.abs(g.x) > TABLE.x || Math.abs(g.z) > TABLE.z) {
      if (spd < 0.9) {
        g.x = clamp(g.x, -TABLE.x + 0.02, TABLE.x - 0.02); g.z = clamp(g.z, -TABLE.z + 0.02, TABLE.z - 0.02);
        g.teeters++; g.notice = 'ヒヤッ！'; g.noticeTimer = 0.9; g.lastEvent = 'teeter';
        emit(g, 'teeter', { x: +g.x.toFixed(2), z: +g.z.toFixed(2) });
        finishStop(g); endIfTime(g); return g;
      }
      startFall(g);
      endIfTime(g);
      return g;
    }
    for (const c of g.colliders) collideOne(g, c, false);
    collideOne(g, { ...g.hen, kind: 'hen' }, true);
    collideOne(g, { ...g.top, kind: 'top' }, true);
    if (g.mode === 'running' && (g.springDistance <= 0.015 || spd < 0.10)) finishStop(g);
  }
  endIfTime(g);
  return g;
}

export function installState(g, name) {
  const keepSeed = g.seed;
  const fresh = createGame(keepSeed);
  Object.assign(g, fresh);
  if (name === 'title') return { state: 'title' };
  g.phase = 'play';
  if (name === 'play') return { state: 'play' };
  if (name === 'winding') {
    g.mode = 'winding'; g.windTurns = 4.35; g.keyTurns = 4.35; g.lastHalf = 8; g.x = -2.5; g.z = 2.9; g.heading = 0.1;
  } else if (name === 'deliver') {
    const req = activeRequest(g); g.x = req.tx; g.z = req.tz; g.heading = 0; finishStop(g);
  } else if (name === 'fall') {
    g.x = TABLE.x + 0.22; g.z = -0.8; startFall(g);
  } else if (name === 'result') {
    g.phase = 'result'; g.over = true; g.timeLeft = 0; g.deliveries = 4; g.perfects = 2; g.falls = 1; g.bumps = 2; g.score = 600;
  }
  return { state: name };
}
export function snapshot(g) {
  return {
    phase: g.phase, mode: g.mode, over: g.over,
    timeLeft: +g.timeLeft.toFixed(2), x: +g.x.toFixed(3), z: +g.z.toFixed(3), heading: +g.heading.toFixed(3),
    speed: +g.speed.toFixed(3), windTurns: +g.windTurns.toFixed(2), keyTurns: +g.keyTurns.toFixed(2), tier: tierForTurns(g.windTurns),
    deliveries: g.deliveries, perfects: g.perfects, falls: g.falls, bumps: g.bumps, score: g.score, streak: g.streak, lastGain: g.lastGain, teeters: g.teeters,
    request: activeRequest(g).id, upcoming: upcomingRequests(g).map(h => h.id),
    notice: g.noticeTimer > 0 ? g.notice : '', lastEvent: g.lastEvent,
    hen: { x: +g.hen.x.toFixed(2), z: +g.hen.z.toFixed(2) }, top: { x: +g.top.x.toFixed(2), z: +g.top.z.toFixed(2) },
  };
}

export function makeCompetentBot() {
  let desired = 0;
  return function bot(g) {
    if (g.phase === 'title') return { start: true, wind: false, steer: 0 };
    if (g.phase !== 'play' || g.mode === 'falling') return { wind: false, steer: 0 };
    const req = activeRequest(g);
    const dx = req.tx - g.x, dz = req.tz - g.z;
    const distance = Math.hypot(dx, dz);
    const want = Math.atan2(dx, dz);
    const err = normAngle(want - g.heading);
    if (g.mode === 'running') return { wind: false, steer: clamp(err * 2.4, -1, 1) };
    if (g.mode === 'stopped') {
      if (Math.abs(err) > 0.12) return { wind: false, steer: clamp(err * 2.8, -1, 1) };
      desired = clamp(turnsForDistance(distance * 1.08 + 0.08), distance < 1.4 ? 0.55 : 1.0, 8);
      return { wind: true, steer: 0 };
    }
    if (g.mode === 'winding') return { wind: g.windTurns < desired, steer: 0 };
    return { wind: false, steer: 0 };
  };
}
export function makeNoviceBot(seed = 1) {
  let phase = 0, hold = 0, lag = 0;
  return function bot(g) {
    if (g.phase === 'title') return { start: true, wind: false, steer: 0 };
    if (g.phase !== 'play') return { wind: false, steer: 0 };
    const req = activeRequest(g);
    const err = normAngle(Math.atan2(req.tx - g.x, req.tz - g.z) - g.heading);
    if (g.mode === 'running') {
      lag += (err - lag) * 0.035;
      return { wind: false, steer: clamp(lag * 0.9, -0.65, 0.65) };
    }
    if (g.mode === 'stopped') {
      phase++;
      hold = [2.2, 4.8, 7.8, 8.0][(phase + seed) % 4];
      return { wind: true, steer: clamp(err, -1, 1) * 0.25 };
    }
    if (g.mode === 'winding') {
      const extra = ((phase + seed) % 5 === 0) ? 0.45 : 0;
      return { wind: g.windTurns < hold || (g.windTurns >= 8 && g.overTimer < extra), steer: 0 };
    }
    return { wind: false, steer: 0 };
  };
}
