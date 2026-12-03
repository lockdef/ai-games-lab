export const WORLD = {
  duration: 150,
  bounds: { x: 36, z: 26 },
  boatRadius: 1.05,
  maxCarry: 3,
  start: { x: -25, z: -9, angle: Math.PI / 2 },
  delivery: { x: 15.2, z: -7.8, r: 3.0 },
  islands: [
    { x: -23, z: 10, r: 8.4, shrine: false },
    { x: -16, z: -16, r: 3.8, shrine: false },
    { x: -2, z: 17, r: 5.7, shrine: false },
    { x: -3, z: -17, r: 6.5, shrine: false },
    { x: 24, z: -10, r: 7.2, shrine: true }
  ],
  rocks: [
    { x: -13, z: -1, r: 1.35 },
    { x: -5, z: 4, r: 1.15 },
    { x: 7, z: -4, r: 1.45 },
    { x: 11, z: 8, r: 1.25 },
    { x: -18, z: -15, r: 1.15 },
    { x: 19, z: 2, r: 1.0 }
  ],
  decorRocks: [
    { x: -27, z: -1, r: 0.62 },
    { x: -9, z: -10, r: 0.72 },
    { x: 2, z: 2, r: 0.66 },
    { x: 14, z: -13, r: 0.74 },
    { x: 18, z: 9, r: 0.8 },
    { x: -30, z: 17, r: 0.7 }
  ]
};

const TAU = Math.PI * 2;

function rand(state) {
  state.rngState = (state.rngState + 0x6D2B79F5) | 0;
  let t = state.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function dist(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

function inLand(x, z, margin = 0) {
  for (const o of WORLD.islands.concat(WORLD.rocks)) {
    if (Math.hypot(x - o.x, z - o.z) < o.r + margin) return true;
  }
  return false;
}

function spawnPoint(state) {
  for (let tries = 0; tries < 80; tries++) {
    const x = (rand(state) * 2 - 1) * (WORLD.bounds.x - 3);
    const z = (rand(state) * 2 - 1) * (WORLD.bounds.z - 3);
    if (!inLand(x, z, 1.8) && Math.hypot(x - WORLD.start.x, z - WORLD.start.z) > 4) return { x, z };
  }
  return { x: 0, z: 0 };
}

function makeLantern(state, x, z) {
  const a = rand(state) * TAU;
  return {
    id: state.nextLanternId++, x, z, y: 0,
    vx: Math.sin(a) * 0.08, vz: Math.cos(a) * 0.08,
    state: 'water', slot: -1, releasedAt: 0, phase: rand(state) * TAU
  };
}

export function createGame(seed = 1) {
  const state = {
    seed, rngState: seed >>> 0, time: 0, remaining: WORLD.duration,
    phase: 'playing', score: 0, deliveredTotal: 0,
    boat: {
      x: WORLD.start.x, z: WORLD.start.z, angle: WORLD.start.angle,
      speed: 0, hitCooldown: 0, carrying: []
    },
    lanterns: [], events: [], nextLanternId: 1, spawnTimer: 0
  };
  for (let i = 0; i < 24; i++) {
    const p = spawnPoint(state);
    state.lanterns.push(makeLantern(state, p.x, p.z));
  }
  return state;
}

function collideCircle(state, o, isRock) {
  const b = state.boat;
  const dx = b.x - o.x, dz = b.z - o.z;
  const d = Math.hypot(dx, dz);
  const minD = o.r + WORLD.boatRadius;
  if (d >= minD || d === 0) return;
  const nx = dx / d, nz = dz / d;
  b.x = o.x + nx * minD;
  b.z = o.z + nz * minD;
  const fx = Math.sin(b.angle), fz = Math.cos(b.angle);
  const impact = Math.max(0, -(fx * nx + fz * nz) * b.speed);
  b.speed *= 0.38;
  b.angle += (nx * fz - nz * fx) * 0.18;
  if (impact > 1.0 && b.hitCooldown <= 0) {
    b.hitCooldown = 0.75;
    state.events.push({ type: 'hit', rock: isRock, impact });
    knockOneLantern(state, nx, nz);
  }
}

function knockOneLantern(state, nx, nz) {
  const b = state.boat;
  if (!b.carrying.length) return;
  const id = b.carrying.pop();
  const l = state.lanterns.find(v => v.id === id);
  if (!l) return;
  l.state = 'water'; l.slot = -1; l.y = 0;
  l.x = b.x + nx * 1.7 + (rand(state) - 0.5) * 0.7;
  l.z = b.z + nz * 1.7 + (rand(state) - 0.5) * 0.7;
  l.vx = nx * 0.5; l.vz = nz * 0.5;
  state.events.push({ type: 'drop', id });
  b.carrying.forEach((carriedId, slot) => {
    const c = state.lanterns.find(v => v.id === carriedId);
    if (c) c.slot = slot;
  });
}

function keepLanternOutOfLand(l) {
  for (const o of WORLD.islands.concat(WORLD.rocks)) {
    const dx = l.x - o.x, dz = l.z - o.z;
    const d = Math.hypot(dx, dz), minD = o.r + 0.45;
    if (d < minD && d > 0.0001) {
      l.x = o.x + dx / d * minD;
      l.z = o.z + dz / d * minD;
      l.vx += dx / d * 0.08; l.vz += dz / d * 0.08;
    }
  }
  const bx = WORLD.bounds.x - 0.6, bz = WORLD.bounds.z - 0.6;
  if (Math.abs(l.x) > bx) { l.x = Math.sign(l.x) * bx; l.vx *= -0.4; }
  if (Math.abs(l.z) > bz) { l.z = Math.sign(l.z) * bz; l.vz *= -0.4; }
}

export function step(state, input = {}, dt = 1 / 60) {
  if (!state || state.phase !== 'playing') return state;
  state.events = [];
  dt = Math.max(0, Math.min(0.05, dt));
  const turn = Math.max(-1, Math.min(1, Number(input.turn) || 0));
  const thrust = Math.max(0, Math.min(1, Number(input.thrust) || 0));
  const b = state.boat;
  state.time += dt;
  state.remaining = Math.max(0, WORLD.duration - state.time);

  b.hitCooldown = Math.max(0, b.hitCooldown - dt);
  const targetSpeed = thrust * 6.6;
  b.speed += (targetSpeed - b.speed) * Math.min(1, dt * 1.65);
  b.speed *= Math.max(0, 1 - dt * 0.035);
  b.angle += turn * (1.45 + b.speed * 0.12) * dt;
  b.x += Math.sin(b.angle) * b.speed * dt;
  b.z += Math.cos(b.angle) * b.speed * dt;

  for (const island of WORLD.islands) collideCircle(state, island, false);
  for (const rock of WORLD.rocks) collideCircle(state, rock, true);
  const bx = WORLD.bounds.x - WORLD.boatRadius, bz = WORLD.bounds.z - WORLD.boatRadius;
  if (Math.abs(b.x) > bx) { b.x = Math.sign(b.x) * bx; b.speed *= 0.5; }
  if (Math.abs(b.z) > bz) { b.z = Math.sign(b.z) * bz; b.speed *= 0.5; }

  for (const l of state.lanterns) {
    if (l.state === 'water') {
      l.vx += Math.sin(state.time * 0.23 + l.phase) * 0.008 * dt;
      l.vz += Math.cos(state.time * 0.19 + l.phase * 1.7) * 0.008 * dt;
      const drag = Math.max(0, 1 - dt * 0.22);
      l.vx *= drag; l.vz *= drag;
      l.x += l.vx * dt; l.z += l.vz * dt;
      keepLanternOutOfLand(l);
    } else if (l.state === 'rising' || l.state === 'sky') {
      const rise = l.state === 'rising' ? 0.58 : 0.055;
      l.y += rise * dt;
      l.x += Math.sin(state.time * 0.3 + l.phase) * 0.06 * dt;
      l.z += 0.11 * dt;
      if (l.y > 7.5) l.state = 'sky';
    }
  }

  if (b.carrying.length < WORLD.maxCarry) {
    for (const l of state.lanterns) {
      if (b.carrying.length >= WORLD.maxCarry) break;
      if (l.state === 'water' && Math.hypot(l.x - b.x, l.z - b.z) < 1.55) {
        l.state = 'carried'; l.slot = b.carrying.length; l.y = 0;
        b.carrying.push(l.id);
        state.events.push({ type: 'pickup', id: l.id });
      }
    }
  }

  if (b.carrying.length && Math.hypot(b.x - WORLD.delivery.x, b.z - WORLD.delivery.z) < WORLD.delivery.r) {
    const count = b.carrying.length;
    for (const id of b.carrying) {
      const l = state.lanterns.find(v => v.id === id);
      if (!l) continue;
      l.state = 'rising'; l.releasedAt = state.time; l.slot = -1;
      l.x = WORLD.delivery.x + (rand(state) - 0.5) * 1.8;
      l.z = WORLD.delivery.z + (rand(state) - 0.5) * 1.8;
      l.y = 0.6;
    }
    b.carrying.length = 0;
    state.score += count;
    state.deliveredTotal += count;
    state.events.push({ type: 'deliver', count });
  }

  state.spawnTimer -= dt;
  const floating = state.lanterns.filter(l => l.state === 'water').length;
  if (state.spawnTimer <= 0 && floating < 20) {
    const p = spawnPoint(state);
    state.lanterns.push(makeLantern(state, p.x, p.z));
    state.spawnTimer = 2.5;
  }

  if (state.time >= WORLD.duration) {
    state.phase = 'ended';
    state.remaining = 0;
    state.events.push({ type: 'timeup' });
  }
  return state;
}

export function finiteState(state) {
  const nums = [state.time, state.score, state.boat.x, state.boat.z, state.boat.angle, state.boat.speed];
  for (const l of state.lanterns) nums.push(l.x, l.z, l.y, l.vx, l.vz);
  return nums.every(Number.isFinite);
}

export function carriedCount(state) {
  return state.boat.carrying.length;
}
