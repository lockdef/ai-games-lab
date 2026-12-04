// Pure level layout shared by the deterministic core and the three.js renderer.
export const ARENA = { w: 36, h: 28, minX: -18, maxX: 18, minZ: -14, maxZ: 14 };

export const ASSET_SIZES = {
  robot: [0.97, 1.0, 0.97], cell: [0.3, 0.31, 0.55], terminal: [1.6, 1.15, 1.77],
  conveyor: [2.0, 0.88, 0.61], crate: [1.27, 0.87, 0.71], container_a: [6.05, 2.42, 2.6],
  container_b: [6.05, 2.42, 2.6], barrier: [2.0, 0.6, 0.91], pipe_straight: [2.0, 0.48, 0.48],
  pipe_elbow: [0.79, 0.79, 0.48], pipe_support: [0.94, 0.24, 1.85], pylon: [0.5, 1.52, 4.05],
  sweeper: [1.3, 1.54, 0.76], crane: [11.6, 4.97, 10.5], floor_tile: [2.0, 2.0, 0.1],
  floor_hazard: [2.0, 2.0, 0.1], platform: [2.04, 2.04, 2.29], fence: [2.2, 0.2, 1.84]
};

export const terminals = [
  { id: 0, x: -12, z: -7, yaw: -Math.PI / 2, label: 'ライン1' },
  { id: 1, x: 11, z: -6, yaw: Math.PI / 2, label: 'ライン2' },
  { id: 2, x: 0, z: 10, yaw: 0, label: 'ライン3' }
];

export const spawnPads = [
  [-15, 0], [-2, 5], [-4, -10], [4, 0],
  [8, 5], [15, -6], [-12, 11], [12, 11]
].map(([x, z], id) => ({ id, x, z }));

export const sweeperPaths = [
  [[-8, -1], [8, -1], [8, 1], [-8, 1]],
  [[-12, -9], [-12, 6], [-10, 6], [-10, -9]],
  [[9, -6], [9, 8], [11, 8], [11, -6]]
].map(points => points.map(([x, z]) => ({ x, z })));

const containerDefs = [
  ['container_a', -14.8, 8.0, 0, 2], ['container_b', -15.0, -12.0, 0, 1],
  ['container_a', -8.0, 10.0, Math.PI / 2, 1], ['container_b', 15, 2, Math.PI / 2, 2],
  ['container_a', 14, -10, 0, 1], ['container_b', 8, -11, 0, 1],
  ['container_b', -4, -6, 0, 1], ['container_a', 4, 5, 0, 1]
];
const crateDefs = [
  [-15.2, 5.7, 0.2], [-14.1, 6.5, -0.15], [-15.0, 7.3, 0.4],
  [6.2, 10.7, 0.1], [7.3, 9.9, -0.3], [-9.3, -11.2, 0.2],
  [-8.1, -10.4, 0.55], [15.4, 6.5, 0.1], [14.3, 7.2, -0.25],
  [-1.8, -11.3, 0.15], [1.0, -11.0, -0.2], [-1.2, -3.2, 0.25],
  [0.1, -3.0, -0.2], [-6.2, 3.9, 0.35], [6.7, -4.3, -0.3]
];
const barrierDefs = [
  [-8, -2, 0], [2, 6, Math.PI / 2], [15, -4, 0], [-15, -9, 0],
  [6, 10, 0], [-10, 11, 0], [-3, 1.9, 0], [3, -1.9, 0]
];
const platformDefs = [[-16, 11.5, 0], [16, 11.5, 0]];
const pylonDefs = [[-16, -12], [16, -12], [-16, 12], [16, 12], [-4, -12], [4, 12]];

export const props = {
  containers: containerDefs.map(([kind, x, z, yaw, stack]) => ({ kind, x, z, yaw, stack })),
  crates: crateDefs.map(([x, z, yaw]) => ({ x, z, yaw })),
  barriers: barrierDefs.map(([x, z, yaw]) => ({ x, z, yaw })),
  platforms: platformDefs.map(([x, z, yaw]) => ({ x, z, yaw })),
  pylons: pylonDefs.map(([x, z]) => ({ x, z }))
};

function dimsFor(kind, yaw = 0) {
  const s = ASSET_SIZES[kind];
  const x = s[0], z = s[1];
  const quarter = Math.abs(Math.abs(((yaw % Math.PI) + Math.PI) % Math.PI) - Math.PI / 2) < 0.01;
  return quarter ? [z, x] : [x, z];
}
function box(kind, x, z, yaw, pad = 0) {
  const [sx, sz] = dimsFor(kind, yaw);
  return { x, z, hx: sx / 2 + pad, hz: sz / 2 + pad, kind };
}

export function createObstacles() {
  const out = [];
  for (const p of props.containers) out.push(box(p.kind, p.x, p.z, p.yaw, 0.06));
  for (const p of props.crates) out.push(box('crate', p.x, p.z, 0, 0.04));
  for (const p of props.barriers) out.push(box('barrier', p.x, p.z, p.yaw, 0.03));
  for (const p of props.platforms) out.push(box('platform', p.x, p.z, 0, 0.02));
  for (const p of props.pylons) out.push({ x: p.x, z: p.z, hx: 0.34, hz: 0.34, kind: 'pylon' });
  for (const t of terminals) out.push(box('terminal', t.x, t.z, t.yaw, 0.02));
  return out;
}

export function hazardTiles() {
  const seen = new Set(), tiles = [];
  for (const path of sweeperPaths) {
    for (let i = 0; i < path.length; i++) {
      const a = path[i], b = path[(i + 1) % path.length];
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      for (let d = 0; d <= len; d += 1.0) {
        const x = a.x + (b.x - a.x) * d / len, z = a.z + (b.z - a.z) * d / len;
        const gx = Math.round((x + 17) / 2) * 2 - 17, gz = Math.round((z + 13) / 2) * 2 - 13;
        const key = `${gx},${gz}`;
        if (!seen.has(key)) { seen.add(key); tiles.push({ x: gx, z: gz }); }
      }
    }
  }
  return tiles;
}

export function terminalZone(t) {
  const fx = -Math.sin(t.yaw), fz = -Math.cos(t.yaw);
  return { x: t.x + fx * 1.45, z: t.z + fz * 1.45, r: 1.15 };
}
