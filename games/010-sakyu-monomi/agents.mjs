// agents.mjs — seeded bot policies for playtesting, verification and the record mode.
import { W, H, P, FENCE_LEN, legal, act, rng, T } from './game-core.js';
export const LEE = Math.ceil(P.fenceTop / P.shadowSlope); // about 7 cells behind a five-slab fence
const big = (g) => [...g.assets].sort((a, b) => b.w * b.h - a.w * a.h);

export function fenceFor(A, dir, dist, perp = true) {
  if (dir === 'S') {
    return perp
      ? { type: 'fenceH', x: Math.round(A.x + A.w / 2 - FENCE_LEN / 2), y: A.y - dist - 1 }
      : { type: 'fenceV', x: Math.round(A.x + A.w / 2), y: A.y - dist - FENCE_LEN };
  }
  return perp
    ? { type: 'fenceV', x: A.x - dist - 1, y: Math.round(A.y + A.h / 2 - FENCE_LEN / 2) }
    : { type: 'fenceH', x: A.x - dist - FENCE_LEN, y: Math.round(A.y + A.h / 2) };
}
function downwindFenceFor(A, dir) {
  return dir === 'S'
    ? { type: 'fenceH', x: Math.round(A.x + A.w / 2 - FENCE_LEN / 2), y: A.y + A.h + 1 }
    : { type: 'fenceV', x: A.x + A.w + 1, y: Math.round(A.y + A.h / 2 - FENCE_LEN / 2) };
}
function tryAct(g, a, r, jit = 3) {
  for (let k = 0; k < 16; k++) {
    const b = { ...a, x: a.x + (k ? Math.round((r() - 0.5) * jit) : 0), y: a.y + (k ? Math.round((r() - 0.5) * jit) : 0) };
    if (legal(g, b)) { act(g, b); return true; }
  }
  return false;
}
function duneCells(g) {
  const out = [];
  for (let y = 8; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (g.t[i] === T.T_SAND && g.h[i] >= 3) out.push([x, y, g.h[i]]);
  }
  return out;
}
function threatened(g, dir) {
  const D = duneCells(g);
  let best = null, bs = 0;
  for (const A of g.assets) {
    let s = 0;
    for (const [x, y, h] of D) {
      const inCorridor = dir === 'S'
        ? (x >= A.x - 1 && x < A.x + A.w + 1 && y < A.y)
        : (y >= A.y - 1 && y < A.y + A.h + 1 && x < A.x);
      if (inCorridor) s += h;
    }
    if (s > bs) { bs = s; best = A; }
  }
  return bs >= 25 ? { A: best, D, score: bs } : null;
}
function stossPlants(g, dir, D, A, side = 'stoss') {
  const cells = D.filter(([x, y]) => dir === 'S'
    ? (x >= A.x - 1 && x < A.x + A.w + 1 && y < A.y)
    : (y >= A.y - 1 && y < A.y + A.h + 1 && x < A.x));
  if (!cells.length) return [];
  const along = (c) => dir === 'S' ? c[1] : c[0];
  const lo = Math.min(...cells.map(along)), hi = Math.max(...cells.map(along));
  const pick = side === 'stoss' ? cells.filter((c) => along(c) <= (lo + hi) / 2) : cells.filter((c) => along(c) > (lo + hi) / 2);
  pick.sort((a, b) => b[2] - a[2]);
  return pick;
}
function plantOn(g, cells, n = 2) {
  let done = 0;
  for (const [x, y] of cells) {
    if (done >= n || !g.budget.plant) break;
    const a = { type: 'plant', x, y };
    if (legal(g, a)) { act(g, a); done++; }
  }
  return done;
}

export function informedPlacements(g, seed = g.seed, o = {}) {
  const r = rng(seed + 13);
  const out = [];
  const dir0 = g.seasons[g.season]?.dir || 'S', dir = o.mainOnly ? 'S' : dir0;
  const th = threatened(g, dir);
  const fenced = big(g).filter((A) => !th || A !== th.A);
  const remember = (a) => { const before = g.placed.length; if (tryAct(g, a, r)) { out.push(g.placed[g.placed.length - 1] || a); return true; } return g.placed.length > before; };

  if (th && !o.noPlant && !o.fenceOnly) {
    const cells = stossPlants(g, dir, th.D, th.A, o.slipface ? 'lee' : 'stoss');
    let n = 0;
    for (const [x, y] of cells) {
      if (n >= 2 || !g.budget.plant) break;
      const a = { type: 'plant', x, y };
      if (legal(g, a)) { act(g, a); out.push(g.placed[g.placed.length - 1]); n++; }
    }
  }
  if (!o.plantOnly) {
    for (const A of fenced.slice(0, 2)) {
      const a = o.downwind ? downwindFenceFor(A, dir) : fenceFor(A, dir, o.dist ?? LEE + 1, o.perp ?? true);
      remember(forceFenceType(a, o.forceFence));
    }
  }
  if (g.budget.plant && !o.noPlant && !o.fenceOnly && !th) {
    const A = fenced[0];
    if (A) {
      const a = dir === 'S'
        ? { type: 'plant', x: Math.round(A.x + A.w / 2), y: A.y - 3 }
        : { type: 'plant', x: A.x - 3, y: Math.round(A.y + A.h / 2) };
      remember(a);
    }
  }
  return out.filter(Boolean);
}
function forceFenceType(a, force) {
  if (!force || (force !== 'fenceH' && force !== 'fenceV')) return a;
  if (a.type === force) return a;
  // Preserve the upwind anchor as closely as the other orientation permits.
  return { ...a, type: force };
}
function applyInformed(g, seed, o = {}) { informedPlacements(g, seed, o); act(g, { type: 'go' }); }

function randomPolicy(seed, onlyType = null) {
  const r = rng(seed + 11 + (onlyType ? onlyType.length * 17 : 0));
  return (g) => {
    for (let k = 0; k < 300 && (g.budget.fence || g.budget.plant); k++) {
      let type;
      if (onlyType) type = onlyType;
      else type = g.budget.fence && (r() < 0.5 || !g.budget.plant) ? (r() < 0.5 ? 'fenceH' : 'fenceV') : 'plant';
      if ((type === 'plant' && !g.budget.plant) || (type !== 'plant' && !g.budget.fence)) continue;
      const a = { type, x: Math.floor(r() * W), y: 3 + Math.floor(r() * (H - 3)) };
      if (legal(g, a)) act(g, a);
    }
    act(g, { type: 'go' });
  };
}
function monoInformed(type) {
  return (seed) => (g) => {
    if (type === 'plant') informedPlacements(g, seed, { plantOnly: true, fenceOnly: false });
    else informedPlacements(g, seed, { noPlant: true, forceFence: type === 'fenceH' || type === 'fenceV' ? type : null });
    act(g, { type: 'go' });
  };
}

export const POLICIES = {
  idle: () => (g) => act(g, { type: 'go' }),
  random: (seed) => randomPolicy(seed),
  greedy: (seed) => (g) => {
    const r = rng(seed + 12);
    const A = big(g); const dir = g.seasons[g.season].dir;
    for (let k = 0; k < 2; k++) if (A[k]) tryAct(g, fenceFor(A[k], dir, 8), r);
    for (let k = 0; k < 2; k++) if (A[k]) tryAct(g, { type: 'plant', x: A[k].x + 2, y: A[k].y - 2 }, r);
    act(g, { type: 'go' });
  },
  informed: (seed, o = {}) => (g) => applyInformed(g, seed, o),
  'mis:downwind': (seed) => (g) => applyInformed(g, seed, { downwind: true }),
  'mis:lee': (seed) => (g) => applyInformed(g, seed, { dist: 1 }),
  'mis:parallel': (seed) => (g) => applyInformed(g, seed, { perp: false }),
  'mis:noplant': (seed) => (g) => applyInformed(g, seed, { noPlant: true }),
  'mis:slipface': (seed) => (g) => applyInformed(g, seed, { slipface: true }),
  'mono:fence': (seed) => (g) => applyInformed(g, seed, { noPlant: true }),
  'mono:plant': (seed) => (g) => { informedPlacements(g, seed, { plantOnly: true }); act(g, { type: 'go' }); },
  'mono:fenceH': monoInformed('fenceH'),
  'mono:fenceV': monoInformed('fenceV'),
  'mono-random:fenceH': (seed) => randomPolicy(seed, 'fenceH'),
  'mono-random:fenceV': (seed) => randomPolicy(seed, 'fenceV'),
  'mono-random:plant': (seed) => randomPolicy(seed, 'plant'),
  'mono-random:fence': (seed) => {
    const r = rng(seed + 77);
    return (g) => {
      for (let k = 0; k < 200 && g.budget.fence; k++) {
        const a = { type: r() < 0.5 ? 'fenceH' : 'fenceV', x: Math.floor(r() * W), y: 3 + Math.floor(r() * (H - 3)) };
        if (legal(g, a)) act(g, a);
      }
      act(g, { type: 'go' });
    };
  },
};

export function makePolicy(name, seed) {
  const mk = POLICIES[name];
  if (!mk) throw new Error('unknown policy: ' + name);
  return mk(seed);
}
export function playWith(seed, name, opts = {}) {
  const { newGame, total } = playWith.core;
  const g = newGame(seed, opts);
  const pol = makePolicy(name, seed);
  let guard = 0;
  while (g.phase === 'plan' && guard++ < 8) pol(g);
  return { game: g, total: total(g), damage: [...g.damage] };
}
import { newGame, total } from './game-core.js';
playWith.core = { newGame, total };
