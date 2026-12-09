// game-core.js — deterministic Werner (1995) slab cellular automaton for 「砂丘物見」.
// Pure core: no Math.random, no wall-clock time, no DOM. Usable from Node and the browser.
export const W = 40, H = 32;
export const P = Object.freeze({
  hop: 2, pBare: 0.4, pSand: 0.6, pVeg: 0.85, pFence: 0.5, fenceTop: 5, plantTop: 1,
  shadowSlope: 0.804, // tan(15deg) * 3: slab height is one third of a cell
  repose: 2, beachRows: 4,
});
export const T = Object.freeze({ T_SAND: 0, T_FENCE: 1, T_PLANT: 2, T_ASSET: 3, T_SEA: 4 });
const { T_SAND, T_FENCE, T_PLANT, T_ASSET, T_SEA } = T;
export const FENCE_LEN = 8, PLANT_R = 1;

export function rng(seed) {
  let s = seed >>> 0 || 1;
  const f = () => {
    s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
  Object.defineProperty(f, 'state', { get: () => s, set: (v) => { s = v >>> 0 || 1; } });
  return f;
}
const idx = (x, y) => y * W + x;
export const indexOf = idx;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < W && y < H;

export function newGame(seed = 1, opts = {}) {
  seed = seed >>> 0 || 1;
  const r = rng(seed * 2654435761 + 7);
  const h = new Int16Array(W * H), t = new Uint8Array(W * H), asset = new Uint8Array(W * H);
  for (let y = 0; y < 2; y++) for (let x = 0; x < W; x++) t[idx(x, y)] = T_SEA;

  // Initial dunes: gaussian mounds seaward of the assets.
  const nd = opts.dunes ?? 2;
  for (let k = 0; k < nd; k++) {
    const cx = r() * W, cy = 5 + r() * 8, a = 2 + r() * 3, s = 1.5 + r() * 2;
    for (let y = 2; y < 14; y++) for (let x = 0; x < W; x++) {
      const d = ((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s);
      h[idx(x, y)] += Math.round(a * Math.exp(-d));
    }
  }
  for (let y = 2; y < 2 + P.beachRows; y++) for (let x = 0; x < W; x++) h[idx(x, y)] += 2;

  // Three separated assets in the landward half: rakkyo field, houses, road.
  const assets = [];
  for (let k = 0; k < 3; k++) {
    let ok = false, ax = 2, ay = 22, aw = 5, ah = 3;
    for (let tries = 0; tries < 50 && !ok; tries++) {
      aw = 5 + Math.floor(r() * 3); ah = 3;
      ax = 2 + Math.floor(r() * (W - aw - 4)); ay = 22 + Math.floor(r() * 6);
      ok = true;
      for (let y = ay - 2; y < ay + ah + 2; y++) for (let x = ax - 2; x < ax + aw + 2; x++) {
        if (inBounds(x, y) && asset[idx(x, y)]) ok = false;
      }
    }
    assets.push({ x: ax, y: ay, w: aw, h: ah, kind: ['field', 'house', 'road'][k], id: k });
    for (let y = ay; y < ay + ah; y++) for (let x = ax; x < ax + aw; x++) {
      const i = idx(x, y); asset[i] = k + 1; t[i] = T_ASSET; h[i] = 0;
    }
  }

  // Barchan threat: a crescent dune upwind of one asset, horns pointing downwind.
  let barchan = null;
  if (opts.barchan ?? (r() < 0.6)) {
    const A = assets[Math.floor(r() * assets.length)];
    const cx = A.x + A.w / 2 + (r() - 0.5) * 2, cy = A.y - 9 - r() * 2, R0 = 4.5, hmax = 7;
    barchan = { cx, cy, target: assets.indexOf(A) };
    for (let y = 3; y < H; y++) for (let x = 0; x < W; x++) {
      const i = idx(x, y); if (t[i] !== T_SAND) continue;
      const dx = x - cx, dy = y - cy;
      const body = 1 - (dx * dx) / (R0 * R0) - ((dy - 0.35 * dx * dx / R0) ** 2) / (2.2 * 2.2);
      if (body > 0) h[i] += Math.round(hmax * Math.sqrt(body));
    }
  }

  const seasons = [];
  for (let s = 0; s < 3; s++) {
    const dir = s === 1 ? (r() < 0.5 ? 'E' : 'S') : 'S';
    seasons.push({ dir, sweeps: opts.sweeps ?? (10 + Math.floor(r() * 4)), supply: opts.supply ?? 0.25, index: s });
  }
  return {
    seed, h, t, asset, assets, barchan, seasons,
    season: 0, sweep: 0, phase: 'plan', budget: { fence: 2, plant: 2 }, damage: [], damageDetail: [], placed: [],
    rand: rng(seed * 40503 + 99), ablate: { ...(opts.ablate || {}) }, lastSweep: null, finished: null,
  };
}

function surf(g, i) {
  const t = g.t[i];
  if (t === T_FENCE) return Math.max(g.h[i], P.fenceTop);
  if (t === T_PLANT) return g.h[i] + P.plantTop;
  return g.h[i];
}

// Werner's 15 degree shadow line, followed downwind. S means north wind blowing south; E means west wind blowing east.
export function shadowMap(g, dir) {
  const sh = new Uint8Array(W * H); if (g?.ablate?.shadow) return sh;
  const lines = dir === 'S' ? W : H, len = dir === 'S' ? H : W;
  for (let a = 0; a < lines; a++) {
    let top = -1e9;
    for (let b = 0; b < len; b++) {
      const x = dir === 'S' ? a : b, y = dir === 'S' ? b : a, i = idx(x, y);
      top -= P.shadowSlope;
      if (top > g.h[i] + 0.5 && g.t[i] !== T_SEA) sh[i] = 1;
      const s = surf(g, i); if (s > top) top = s;
    }
  }
  return sh;
}

const NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function avalancheDown(g, i, stats) {
  if (g.ablate.repose) return;
  let c = i, guard = 0;
  while (guard++ < 200) {
    const x = c % W, y = (c / W) | 0;
    let best = -1, bd = P.repose;
    for (const [ox, oy] of NB) {
      const nx = x + ox, ny = y + oy;
      if (!inBounds(nx, ny)) continue;
      const n = idx(nx, ny); if (g.t[n] === T_SEA) continue;
      const d = g.h[c] - g.h[n];
      if (d > bd) { bd = d; best = n; }
    }
    if (best < 0) return;
    g.h[c]--; g.h[best]++;
    if (stats && stats.slumps.length < 80) stats.slumps.push([c % W, (c / W) | 0, best % W, (best / W) | 0]);
    if (stats) stats.slumpCount++;
    c = best;
  }
}
function avalancheUp(g, i, stats) {
  if (g.ablate.repose) return;
  const st = [i]; let guard = 0;
  while (st.length && guard++ < 400) {
    const c = st.pop(), x = c % W, y = (c / W) | 0;
    for (const [ox, oy] of NB) {
      const nx = x + ox, ny = y + oy;
      if (!inBounds(nx, ny)) continue;
      const n = idx(nx, ny);
      if (g.t[n] === T_PLANT) continue;
      if (g.h[n] - g.h[c] > P.repose) {
        g.h[n]--; g.h[c]++;
        if (stats && stats.slumps.length < 80) stats.slumps.push([n % W, (n / W) | 0, c % W, (c / W) | 0]);
        if (stats) stats.slumpCount++;
        st.push(n); st.push(c);
        break;
      }
    }
  }
}
function pDep(g, i, sh) {
  if (sh[i]) return 1;
  const t = g.t[i];
  if (t === T_FENCE) return g.h[i] < P.fenceTop ? P.pFence : P.pSand;
  if (t === T_PLANT) return P.pVeg;
  return g.h[i] > 0 ? P.pSand : P.pBare;
}
function erodible(g, i, sh) {
  if (g.h[i] <= 0 || sh[i]) return false;
  const t = g.t[i];
  if (t === T_PLANT || t === T_SEA) return false;
  if (t === T_FENCE && g.h[i] < P.fenceTop) return false;
  return true;
}

export function startSeason(g) {
  if (g.phase !== 'plan' || g.season >= g.seasons.length) return false;
  g.phase = 'season'; g.sweep = 0; g.finished = null; g.lastSweep = null;
  return true;
}

export function stepSeason(g) {
  if (g.phase !== 'season') return null;
  const S = g.seasons[g.season], [dx, dy] = S.dir === 'S' ? [0, 1] : [1, 0], R = g.rand, N = W * H;
  const stats = { sweep: g.sweep, eroded: 0, deposited: 0, lost: 0, shadowDeposits: 0, plantTraps: 0, fenceTraps: 0,
    assetDeposits: 0, slumps: [], slumpCount: 0, sprays: [], deposits: [], dir: S.dir };
  const sh = shadowMap(g, S.dir);
  const sup = Math.round(S.supply * (S.dir === 'S' ? W : H) * 4);
  for (let k = 0; k < sup; k++) {
    const a = Math.floor(R() * (S.dir === 'S' ? W : H));
    const i = S.dir === 'S' ? idx(a, 2) : idx(0, a);
    g.h[i]++;
  }
  for (let k = 0; k < N; k++) {
    const i = Math.floor(R() * N);
    if (!erodible(g, i, sh)) continue;
    g.h[i]--; stats.eroded++;
    if (stats.sprays.length < 90) stats.sprays.push([i % W, (i / W) | 0]);
    avalancheUp(g, i, stats);
    let x = i % W, y = (i / W) | 0;
    for (let hop = 0; hop < 50; hop++) {
      x += dx * P.hop; y += dy * P.hop;
      if (x >= W || y >= H) { stats.lost++; break; }
      const j = idx(x, y);
      if (g.t[j] === T_SEA) continue;
      if (R() < pDep(g, j, sh)) {
        g.h[j]++; stats.deposited++;
        if (sh[j]) stats.shadowDeposits++;
        if (g.t[j] === T_PLANT) stats.plantTraps++;
        if (g.t[j] === T_FENCE) stats.fenceTraps++;
        if (g.asset[j]) stats.assetDeposits++;
        if (stats.deposits.length < 100) stats.deposits.push([x, y, g.t[j], sh[j] ? 1 : 0]);
        avalancheDown(g, j, stats);
        break;
      }
    }
  }
  g.sweep++;
  g.lastSweep = stats;
  if (g.sweep >= S.sweeps) finishSeason(g);
  return stats;
}

function finishSeason(g) {
  const per = g.assets.map((A) => ({ kind: A.kind, amount: 0, maxPile: 0, cells: [] }));
  let dmg = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = idx(x, y), a = g.asset[i];
    if (!a) continue;
    const amount = g.h[i];
    if (amount > 0) per[a - 1].cells.push([x, y, amount]);
    per[a - 1].amount += amount; per[a - 1].maxPile = Math.max(per[a - 1].maxPile, amount);
    dmg += amount; g.h[i] = 0;
  }
  const detail = { season: g.season, dir: g.seasons[g.season].dir, total: dmg, per, stats: g.lastSweep };
  g.damage.push(dmg); g.damageDetail.push(detail);
  g.season++; g.sweep = 0; g.budget = { fence: 2, plant: 2 };
  g.phase = g.season >= g.seasons.length ? 'done' : 'plan';
  g.finished = detail;
  return detail;
}

export function runSeason(g) {
  if (g.phase === 'plan') startSeason(g);
  let last = null;
  while (g.phase === 'season') last = stepSeason(g);
  return g.finished?.total ?? (last ? 0 : 0);
}

export function cellsOf(a) {
  const out = [];
  if (a.type === 'fenceH') for (let k = 0; k < FENCE_LEN; k++) out.push([a.x + k, a.y]);
  else if (a.type === 'fenceV') for (let k = 0; k < FENCE_LEN; k++) out.push([a.x, a.y + k]);
  else if (a.type === 'plant') for (let oy = -PLANT_R; oy <= PLANT_R; oy++) for (let ox = -PLANT_R; ox <= PLANT_R; ox++) out.push([a.x + ox, a.y + oy]);
  return out;
}
export function legal(g, a) {
  if (!a) return false;
  if (a.type === 'go') return g.phase === 'plan';
  if (g.phase !== 'plan') return false;
  const kind = a.type === 'plant' ? 'plant' : 'fence';
  if ((a.type !== 'plant' && a.type !== 'fenceH' && a.type !== 'fenceV') || g.budget[kind] <= 0) return false;
  for (const [x, y] of cellsOf(a)) {
    if (!inBounds(x, y) || y < 3) return false;
    const tt = g.t[idx(x, y)];
    if (tt === T_ASSET || tt === T_SEA || (tt === T_FENCE && kind === 'fence')) return false;
  }
  return true;
}
export function act(g, a) {
  if (!legal(g, a)) return false;
  if (a.type === 'go') { runSeason(g); return true; }
  const kind = a.type === 'plant' ? 'plant' : 'fence';
  for (const [x, y] of cellsOf(a)) {
    const i = idx(x, y);
    if (kind === 'fence') g.t[i] = T_FENCE;
    else if (g.t[i] !== T_FENCE) g.t[i] = T_PLANT;
  }
  g.budget[kind]--;
  g.placed.push({ season: g.season, type: a.type, x: a.x, y: a.y });
  return true;
}

export function legalActions(g) {
  const out = [];
  if (g.phase !== 'plan') return out;
  for (let y = 3; y < H; y++) for (let x = 0; x < W; x++) {
    for (const type of ['fenceH', 'fenceV', 'plant']) {
      const a = { type, x, y };
      if (legal(g, a)) out.push({ ...a, id: `${type}:${x}:${y}` });
    }
  }
  out.push({ type: 'go', id: 'go' });
  return out;
}
export function step(g, action) {
  if (typeof action === 'string') {
    if (action === 'go') action = { type: 'go' };
    else {
      const [type, x, y] = action.split(':'); action = { type, x: +x, y: +y };
    }
  }
  const before = total(g);
  const ok = act(g, action);
  return { obs: observe(g), reward: before - total(g), done: g.phase === 'done', ok };
}
export function observe(g) {
  return {
    seed: g.seed, season: g.season, phase: g.phase, dir: g.seasons[g.season]?.dir || null,
    budget: { ...g.budget }, damage: [...g.damage], total: total(g), hash: hash(g),
  };
}
export const total = (g) => g.damage.reduce((a, b) => a + b, 0);

export function save(g) {
  return {
    seed: g.seed, h: [...g.h], t: [...g.t], asset: [...g.asset], assets: g.assets.map((a) => ({ ...a })),
    barchan: g.barchan ? { ...g.barchan } : null, seasons: g.seasons.map((s) => ({ ...s })),
    season: g.season, sweep: g.sweep, phase: g.phase, budget: { ...g.budget }, damage: [...g.damage],
    damageDetail: JSON.parse(JSON.stringify(g.damageDetail)), placed: JSON.parse(JSON.stringify(g.placed)),
    randState: g.rand.state, ablate: { ...g.ablate },
  };
}
export function restore(data) {
  const g = newGame(data.seed, { ablate: data.ablate });
  g.h = Int16Array.from(data.h); g.t = Uint8Array.from(data.t); g.asset = Uint8Array.from(data.asset);
  g.assets = data.assets.map((a) => ({ ...a })); g.barchan = data.barchan ? { ...data.barchan } : null;
  g.seasons = data.seasons.map((s) => ({ ...s })); g.season = data.season; g.sweep = data.sweep; g.phase = data.phase;
  g.budget = { ...data.budget }; g.damage = [...data.damage]; g.damageDetail = JSON.parse(JSON.stringify(data.damageDetail || []));
  g.placed = JSON.parse(JSON.stringify(data.placed || [])); g.rand.state = data.randState; g.ablate = { ...(data.ablate || {}) };
  return g;
}

export function hash(g) {
  // 64-bit-flavoured FNV-1a fold, emitted as two hex words. Deterministic across JS engines.
  let a = 0x811c9dc5 >>> 0, b = 0x01000193 >>> 0;
  const mix = (v) => {
    v >>>= 0;
    a ^= v & 0xffff; a = Math.imul(a, 16777619) >>> 0;
    b ^= (v >>> 16) & 0xffff; b = Math.imul(b, 16777619) >>> 0;
    b ^= a & 0xff; b = Math.imul(b, 16777619) >>> 0;
  };
  mix(g.seed); mix(g.season); mix(g.sweep); mix(g.budget.fence); mix(g.budget.plant); mix(g.rand.state);
  for (let i = 0; i < W * H; i++) { mix(g.h[i]); mix(g.t[i] << 4); }
  for (const d of g.damage) mix(d);
  for (const p of g.placed) { mix(p.season); mix(p.x); mix(p.y); mix(p.type.length + p.type.charCodeAt(0)); }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}

export function playEpisode(seed, policy, opts = {}) {
  const g = newGame(seed, opts);
  const pol = typeof policy === 'function' ? policy : null;
  while (g.phase === 'plan') {
    if (!pol || pol(g) === false) act(g, { type: 'go' });
    if (g.phase === 'season') while (g.phase === 'season') stepSeason(g);
  }
  return g;
}
export function idleDamage(seed, opts = {}) {
  const g = newGame(seed, opts);
  while (g.phase === 'plan') act(g, { type: 'go' });
  return total(g);
}
export function ratingFor(player, idle) {
  if (player <= 0.5 * idle) return '優';
  if (player <= 0.75 * idle) return '良';
  if (player >= idle && idle > 0) return '不可'; // saved nothing (0割): 可 would read as a pass
  return '可';
}
export function scoreFor(player, idle) { return idle > 0 ? 1 - player / idle : 0; }
