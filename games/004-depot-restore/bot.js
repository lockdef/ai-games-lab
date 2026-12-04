// Deterministic greedy navigation bot shared by playtest.mjs and ?autoplay=1.
import { ARENA, terminalZone } from './layout-data.js';
import { ROBOT_RADIUS } from './game-core.js';

const RES = 0.5;
const NX = Math.floor(ARENA.w / RES);
const NZ = Math.floor(ARENA.h / RES);
function idx(ix, iz) { return iz * NX + ix; }
function toCell(x, z) {
  return [Math.max(0, Math.min(NX - 1, Math.floor((x - ARENA.minX) / RES))),
    Math.max(0, Math.min(NZ - 1, Math.floor((z - ARENA.minZ) / RES)))];
}
function toWorld(ix, iz) { return { x: ARENA.minX + (ix + 0.5) * RES, z: ARENA.minZ + (iz + 0.5) * RES }; }

export function buildNav(state) {
  const blocked = new Uint8Array(NX * NZ);
  const pad = ROBOT_RADIUS + 0.14;
  for (let iz = 0; iz < NZ; iz++) for (let ix = 0; ix < NX; ix++) {
    const p = toWorld(ix, iz);
    for (const o of state.obstacles) {
      const cx = Math.max(o.x - o.hx, Math.min(p.x, o.x + o.hx));
      const cz = Math.max(o.z - o.hz, Math.min(p.z, o.z + o.hz));
      if ((p.x - cx) ** 2 + (p.z - cz) ** 2 < pad * pad) { blocked[idx(ix, iz)] = 1; break; }
    }
  }
  return blocked;
}
function nearestFree(blocked, ix, iz) {
  if (!blocked[idx(ix, iz)]) return [ix, iz];
  for (let r = 1; r < 9; r++) for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    const x = ix + dx, z = iz + dz;
    if (x >= 0 && x < NX && z >= 0 && z < NZ && !blocked[idx(x, z)]) return [x, z];
  }
  return [ix, iz];
}
export function findPath(state, sx, sz, tx, tz, blocked = buildNav(state)) {
  let [six, siz] = nearestFree(blocked, ...toCell(sx, sz));
  let [tix, tiz] = nearestFree(blocked, ...toCell(tx, tz));
  const start = idx(six, siz), goal = idx(tix, tiz);
  if (start === goal) return [{ x: tx, z: tz }];
  const prev = new Int32Array(NX * NZ).fill(-1), seen = new Uint8Array(NX * NZ);
  const q = new Int32Array(NX * NZ);
  let qh = 0, qt = 0; q[qt++] = start; seen[start] = 1;
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
  while (qh < qt) {
    const cur = q[qh++];
    if (cur === goal) break;
    const cx = cur % NX, cz = Math.floor(cur / NX);
    for (const [dx, dz] of dirs) {
      const x = cx + dx, z = cz + dz;
      if (x < 0 || x >= NX || z < 0 || z >= NZ) continue;
      const ni = idx(x, z);
      if (seen[ni] || blocked[ni]) continue;
      if (dx && dz && (blocked[idx(cx + dx, cz)] || blocked[idx(cx, cz + dz)])) continue;
      seen[ni] = 1; prev[ni] = cur; q[qt++] = ni;
    }
  }
  if (!seen[goal]) return null;
  const cells = [];
  for (let cur = goal; cur !== -1; cur = prev[cur]) cells.push(cur);
  cells.reverse();
  const path = cells.map(i => toWorld(i % NX, Math.floor(i / NX)));
  path.push({ x: tx, z: tz });
  return smoothPath(state, path);
}
function clearLine(state, a, b) {
  const d = Math.hypot(b.x - a.x, b.z - a.z), steps = Math.ceil(d / 0.22);
  const pad = ROBOT_RADIUS + 0.08;
  for (let i = 1; i < steps; i++) {
    const x = a.x + (b.x - a.x) * i / steps, z = a.z + (b.z - a.z) * i / steps;
    for (const o of state.obstacles) {
      const cx = Math.max(o.x - o.hx, Math.min(x, o.x + o.hx));
      const cz = Math.max(o.z - o.hz, Math.min(z, o.z + o.hz));
      if ((x - cx) ** 2 + (z - cz) ** 2 < pad * pad) return false;
    }
  }
  return true;
}
function smoothPath(state, path) {
  if (!path || path.length < 3) return path;
  const out = [path[0]];
  let anchor = 0;
  for (let i = 2; i < path.length; i++) {
    if (!clearLine(state, path[anchor], path[i])) {
      out.push(path[i - 1]); anchor = i - 1;
    }
  }
  out.push(path[path.length - 1]);
  return out;
}

export class GreedyBot {
  constructor() { this.path = null; this.targetKey = ''; this.nav = null; this.wait = 0; }
  input(state) {
    if (!this.nav) this.nav = buildNav(state);
    const r = state.robot;
    let target = null, key = '';
    if (state.carried.length >= 2 || (state.carried.length && !state.cells.some(c => !c.carried && c.respawn <= 0))) {
      const t = nearestTerminal(state, r.x, r.z);
      if (t) { target = t.zone; key = `T${t.id}`; }
    } else {
      const cells = state.cells.filter(c => !c.carried && c.respawn <= 0)
        .sort((a, b) => Math.hypot(a.x - r.x, a.z - r.z) - Math.hypot(b.x - r.x, b.z - r.z));
      if (cells.length) { target = cells[0]; key = `C${cells[0].id}`; }
      else {
        const t = nearestTerminal(state, r.x, r.z);
        if (t) { target = t.zone; key = `T${t.id}`; }
      }
    }
    if (!target) return { x: 0, z: 0 };
    if (key !== this.targetKey || !this.path || !this.path.length) {
      this.targetKey = key;
      this.path = findPath(state, r.x, r.z, target.x, target.z, this.nav) || [{ x: target.x, z: target.z }];
    }
    while (this.path.length && Math.hypot(this.path[0].x - r.x, this.path[0].z - r.z) < 0.42) this.path.shift();
    const wp = this.path[0] || target;
    let vx = wp.x - r.x, vz = wp.z - r.z;
    const d = Math.hypot(vx, vz);
    if (d > 0.01) { vx /= d; vz /= d; }
    for (const s of state.sweepers) {
      const dx = r.x - s.x, dz = r.z - s.z, sd = Math.hypot(dx, dz);
      if (sd < 2.15 && sd > 0.01) {
        const w = (2.15 - sd) / 2.15;
        vx += dx / sd * w * 1.9; vz += dz / sd * w * 1.9;
      }
    }
    const l = Math.hypot(vx, vz);
    return l > 0.01 ? { x: vx / l, z: vz / l } : { x: 0, z: 0 };
  }
}
function nearestTerminal(state, x, z) {
  return state.terminals.filter(t => !t.restored)
    .sort((a, b) => Math.hypot(a.zone.x - x, a.zone.z - z) - Math.hypot(b.zone.x - x, b.zone.z - z))[0];
}
export function randomInput(rng) {
  const a = rng() * Math.PI * 2;
  return rng() < 0.18 ? { x: 0, z: 0 } : { x: Math.sin(a), z: Math.cos(a) };
}
