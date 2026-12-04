// Pure deterministic game logic. No DOM and no three.js imports: runnable in Node.
import { ARENA, terminals as terminalDefs, spawnPads, sweeperPaths, createObstacles, terminalZone } from './layout-data.js';

export const TICK = 1 / 60;
export const ROBOT_RADIUS = 0.43;
export const ROBOT_SPEED = 4.5;
export const CARRY_MAX = 2;
export const TIME_LIMIT = 180;

export function mulberry32(seed) {
  return { s: seed >>> 0 };
}
export function rand(rng) {
  rng.s = (rng.s + 0x6D2B79F5) >>> 0;
  let t = rng.s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
function shuffledOrder(rng) {
  const base = spawnPads.map(p => p.id), out = [];
  for (let rep = 0; rep < 8; rep++) {
    const a = base.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rand(rng) * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    out.push(...a);
  }
  return out;
}

export function createGame(seed = 1) {
  const rng = mulberry32(seed);
  const state = {
    seed, rng, mode: 'title', outcome: null, elapsed: 0, timeLeft: TIME_LIMIT,
    obstacles: createObstacles(), order: shuffledOrder(rng), orderIndex: 0, nextCellId: 1,
    robot: { x: 0, z: -11, angle: 0, stun: 0, immune: 0, kx: 0, kz: 0, moveX: 0, moveZ: 0, deliverTimer: 0 },
    carried: [], cells: [], terminals: terminalDefs.map(t => ({
      ...t, delivered: 0, restored: false, zone: terminalZone(t), flash: 0
    })),
    sweepers: sweeperPaths.map((path, i) => ({
      id: i, path, x: path[0].x, z: path[0].z, angle: 0, seg: i % path.length,
      along: (i * 2.7) % 4, speed: 1.35 + i * 0.18
    })),
    stats: { delivered: 0, pickups: 0, hits: 0 }, linesRestored: 0, score: 0,
    events: [], eventLog: []
  };
  for (let i = 0; i < 6; i++) spawnCell(state);
  return state;
}

export function startGame(state) {
  if (state.mode === 'title') {
    state.mode = 'playing';
    pushEvent(state, { type: 'start' });
  }
}

function pushEvent(state, e) {
  state.events.push(e);
  state.eventLog.push({ ...e, t: Number(state.elapsed.toFixed(3)) });
  if (state.eventLog.length > 240) state.eventLog.shift();
}
function padOccupied(state, padId) {
  return state.cells.some(c => !c.carried && c.respawn <= 0 && c.pad === padId);
}
function nextOrderedPad(state) {
  for (let n = 0; n < state.order.length; n++) {
    const padId = state.order[state.orderIndex % state.order.length];
    state.orderIndex++;
    if (!padOccupied(state, padId)) return spawnPads[padId];
  }
  return null;
}
function spawnCell(state) {
  const p = nextOrderedPad(state);
  if (!p) return false;
  state.cells.push({ id: state.nextCellId++, pad: p.id, x: p.x, z: p.z, carried: false, respawn: 0, spin: rand(state.rng) * Math.PI * 2 });
  return true;
}
function nearestFreePad(state, x, z, preferNear = true) {
  const free = spawnPads.filter(p => !padOccupied(state, p.id))
    .sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z));
  if (!free.length) return null;
  const n = preferNear ? Math.min(3, free.length) : free.length;
  return free[Math.floor(rand(state.rng) * n)];
}
function scatterCarried(state) {
  for (const id of state.carried) {
    const c = state.cells.find(v => v.id === id);
    if (!c) continue;
    const p = nearestFreePad(state, state.robot.x, state.robot.z);
    c.carried = false;
    if (p) { c.pad = p.id; c.x = p.x; c.z = p.z; }
    else { c.x = state.robot.x; c.z = state.robot.z; }
  }
  state.carried.length = 0;
}

function collideCircle(state, x, z, r) {
  let px = x, pz = z;
  for (let iter = 0; iter < 3; iter++) {
    for (const o of state.obstacles) {
      const cx = Math.max(o.x - o.hx, Math.min(px, o.x + o.hx));
      const cz = Math.max(o.z - o.hz, Math.min(pz, o.z + o.hz));
      let dx = px - cx, dz = pz - cz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 < 1e-8) {
          const ox = Math.min(Math.abs(px - (o.x - o.hx)), Math.abs(px - (o.x + o.hx)));
          const oz = Math.min(Math.abs(pz - (o.z - o.hz)), Math.abs(pz - (o.z + o.hz)));
          if (ox < oz) { px = px < o.x ? o.x - o.hx - r : o.x + o.hx + r; }
          else { pz = pz < o.z ? o.z - o.hz - r : o.z + o.hz + r; }
        } else {
          const d = Math.sqrt(d2), push = (r - d) / d;
          px += dx * push; pz += dz * push;
        }
      }
    }
  }
  px = Math.max(ARENA.minX + r, Math.min(ARENA.maxX - r, px));
  pz = Math.max(ARENA.minZ + r, Math.min(ARENA.maxZ - r, pz));
  return [px, pz];
}
export function isInsideObstacle(state, x = state.robot.x, z = state.robot.z, r = ROBOT_RADIUS - 0.03) {
  return state.obstacles.some(o => {
    const cx = Math.max(o.x - o.hx, Math.min(x, o.x + o.hx));
    const cz = Math.max(o.z - o.hz, Math.min(z, o.z + o.hz));
    return (x - cx) ** 2 + (z - cz) ** 2 < r * r;
  });
}

function updateSweepers(state, dt) {
  for (const s of state.sweepers) {
    let remaining = s.speed * dt;
    while (remaining > 0) {
      const a = s.path[s.seg], b = s.path[(s.seg + 1) % s.path.length];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const left = len - s.along;
      const use = Math.min(left, remaining);
      s.along += use; remaining -= use;
      if (s.along >= len - 1e-6) {
        s.seg = (s.seg + 1) % s.path.length;
        s.along = 0;
      }
    }
    const a = s.path[s.seg], b = s.path[(s.seg + 1) % s.path.length];
    const len = Math.hypot(b.x - a.x, b.z - a.z), t = len ? s.along / len : 0;
    s.x = a.x + (b.x - a.x) * t; s.z = a.z + (b.z - a.z) * t;
    s.angle = Math.atan2(b.x - a.x, b.z - a.z);
  }
}

function updateRobot(state, input, dt) {
  const r = state.robot;
  r.stun = Math.max(0, r.stun - dt); r.immune = Math.max(0, r.immune - dt);
  let ix = input.x || 0, iz = input.z || 0;
  const il = Math.hypot(ix, iz);
  if (il > 1) { ix /= il; iz /= il; }
  let vx = 0, vz = 0;
  if (r.stun > 0) {
    const decay = Math.exp(-3.6 * dt);
    r.kx *= decay; r.kz *= decay; vx = r.kx; vz = r.kz;
  } else {
    vx = ix * ROBOT_SPEED; vz = iz * ROBOT_SPEED; r.kx = vx; r.kz = vz;
  }
  const [nx, nz] = collideCircle(state, r.x + vx * dt, r.z + vz * dt, ROBOT_RADIUS);
  r.x = nx; r.z = nz; r.moveX = vx; r.moveZ = vz;
  if (Math.hypot(vx, vz) > 0.08) {
    const target = Math.atan2(vx, vz);
    let d = target - r.angle;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    r.angle += d * Math.min(1, dt * 11);
  }
}
function updatePickups(state) {
  if (state.carried.length >= CARRY_MAX) return;
  for (const c of state.cells) {
    if (c.carried || c.respawn > 0) continue;
    if (Math.hypot(c.x - state.robot.x, c.z - state.robot.z) < 0.64) {
      c.carried = true; state.carried.push(c.id); state.stats.pickups++;
      pushEvent(state, { type: 'pickup', cell: c.id, count: state.carried.length });
      if (state.carried.length >= CARRY_MAX) break;
    }
  }
}
function updateDelivery(state, dt) {
  const r = state.robot;
  r.deliverTimer = Math.max(0, r.deliverTimer - dt);
  if (!state.carried.length || r.stun > 0 || r.deliverTimer > 0) return;
  for (const t of state.terminals) {
    if (t.restored) continue;
    if (Math.hypot(r.x - t.zone.x, r.z - t.zone.z) < t.zone.r) {
      const id = state.carried.shift();
      const c = state.cells.find(v => v.id === id);
      if (c) { c.carried = false; c.respawn = 1.15; c.x = 999; c.z = 999; }
      t.delivered++; state.stats.delivered++; r.deliverTimer = 0.18;
      pushEvent(state, { type: 'deliver', line: t.id, delivered: t.delivered });
      if (t.delivered >= 3) {
        t.restored = true; t.flash = 1; state.linesRestored++;
        pushEvent(state, { type: 'line', line: t.id, lines: state.linesRestored });
      }
      break;
    }
  }
}
function updateCellRespawns(state, dt) {
  for (const c of state.cells) {
    if (c.respawn > 0) {
      c.respawn -= dt;
      if (c.respawn <= 0) {
        c.respawn = 0;
        const p = nextOrderedPad(state) || nearestFreePad(state, 0, 0, false);
        if (p) { c.pad = p.id; c.x = p.x; c.z = p.z; }
      }
    }
  }
}
function updateHazards(state) {
  const r = state.robot;
  if (r.immune > 0) return;
  for (const s of state.sweepers) {
    const d = Math.hypot(s.x - r.x, s.z - r.z);
    if (d < 0.86) {
      const dropped = state.carried.length;
      if (dropped) scatterCarried(state);
      const nx = d > 0.01 ? (r.x - s.x) / d : 1, nz = d > 0.01 ? (r.z - s.z) / d : 0;
      r.kx = nx * 6.2; r.kz = nz * 6.2; r.stun = 1.2; r.immune = 1.8;
      state.stats.hits++;
      pushEvent(state, { type: 'hit', dropped, sweeper: s.id });
      break;
    }
  }
}
function finish(state, outcome) {
  state.mode = 'result'; state.outcome = outcome;
  state.score = outcome === 'win' ? Math.max(0, Math.floor(state.timeLeft * 10)) + state.stats.delivered * 100 : state.stats.delivered * 100;
  pushEvent(state, { type: outcome });
}

export function step(state, input = {}, dt = TICK) {
  state.events = [];
  if (state.mode !== 'playing') return state;
  state.elapsed += dt; state.timeLeft = Math.max(0, state.timeLeft - dt);
  updateSweepers(state, dt);
  updateRobot(state, input, dt);
  updatePickups(state);
  updateDelivery(state, dt);
  updateCellRespawns(state, dt);
  updateHazards(state);
  for (const t of state.terminals) t.flash = Math.max(0, t.flash - dt);
  if (state.linesRestored >= 3) finish(state, 'win');
  else if (state.timeLeft <= 0) finish(state, 'lose');
  return state;
}

export function hashState(state) {
  const slim = {
    m: state.mode, o: state.outcome, e: +state.elapsed.toFixed(5), tl: +state.timeLeft.toFixed(5),
    r: [state.robot.x, state.robot.z, state.robot.angle, state.robot.stun].map(v => +v.toFixed(5)),
    c: state.cells.map(c => [c.id, c.pad, +c.x.toFixed(4), +c.z.toFixed(4), c.carried ? 1 : 0, +c.respawn.toFixed(4)]),
    t: state.terminals.map(t => [t.delivered, t.restored ? 1 : 0]),
    s: state.sweepers.map(s => [+s.x.toFixed(4), +s.z.toFixed(4), s.seg, +s.along.toFixed(4)]),
    carried: state.carried, delivered: state.stats.delivered, rng: state.rng.s, order: state.orderIndex
  };
  const str = JSON.stringify(slim);
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16).padStart(8, '0');
}
