import { W, H, P, FENCE_LEN, legal, act, rng, T } from './proto-core.mjs';
export const LEE = Math.ceil(P.fenceTop / P.shadowSlope); // cells of lee shadow behind a fence
const big = (g) => [...g.assets].sort((a, b) => b.w * b.h - a.w * a.h);
function fenceFor(A, dir, dist, perp = true) {
  if (dir === 'S') return perp ? { type: 'fenceH', x: Math.round(A.x + A.w / 2 - FENCE_LEN / 2), y: A.y - dist - 1 } : { type: 'fenceV', x: Math.round(A.x + A.w / 2), y: A.y - dist - FENCE_LEN };
  return perp ? { type: 'fenceV', x: A.x - dist - 1, y: Math.round(A.y + A.h / 2 - FENCE_LEN / 2) } : { type: 'fenceH', x: A.x - dist - FENCE_LEN, y: Math.round(A.y + A.h / 2) };
}
function tryAct(g, a, r, jit = 3) { for (let k = 0; k < 16; k++) { const b = { ...a, x: a.x + (k ? Math.round((r() - 0.5) * jit) : 0), y: a.y + (k ? Math.round((r() - 0.5) * jit) : 0) }; if (legal(g, b)) { act(g, b); return true; } } return false; }
// dune cells: connected high sand (h>=3) upwind of assets, below the beach
function duneCells(g) { const out = []; for (let y = 8; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (g.t[i] === T.T_SAND && g.h[i] >= 3) out.push([x, y, g.h[i]]); } return out; }
function threatened(g, dir) { // asset whose upwind corridor holds the most dune sand
  const D = duneCells(g); let best = null, bs = 0;
  for (const A of g.assets) { let s = 0; for (const [x, y, h] of D) { if (dir === 'S' ? (x >= A.x - 1 && x < A.x + A.w + 1 && y < A.y) : (y >= A.y - 1 && y < A.y + A.h + 1 && x < A.x)) s += h; } if (s > bs) { bs = s; best = A; } }
  return bs >= 25 ? { A: best, D } : null;
}
function stossPlants(g, dir, D, A, side = 'stoss') { // plant the windward (stoss) half of the dune in A's corridor
  const cells = D.filter(([x, y]) => dir === 'S' ? (x >= A.x - 1 && x < A.x + A.w + 1 && y < A.y) : (y >= A.y - 1 && y < A.y + A.h + 1 && x < A.x));
  if (!cells.length) return [];
  const along = (c) => dir === 'S' ? c[1] : c[0]; const lo = Math.min(...cells.map(along)), hi = Math.max(...cells.map(along));
  const pick = side === 'stoss' ? cells.filter((c) => along(c) <= (lo + hi) / 2) : cells.filter((c) => along(c) > (lo + hi) / 2);
  pick.sort((a, b) => b[2] - a[2]); return pick;
}
function plantOn(g, cells, r, n = 2) { let done = 0; for (const [x, y] of cells) { if (done >= n || !g.budget.plant) break; if (legal(g, { type: 'plant', x, y })) { act(g, { type: 'plant', x, y }); done++; } } return done; }
export const POLICIES = {
  idle: () => (g) => act(g, { type: 'go' }),
  random: (seed) => { const r = rng(seed + 11); return (g) => { for (let k = 0; k < 300 && (g.budget.fence || g.budget.plant); k++) {
      const type = g.budget.fence && (r() < 0.5 || !g.budget.plant) ? (r() < 0.5 ? 'fenceH' : 'fenceV') : 'plant';
      const a = { type, x: Math.floor(r() * W), y: 3 + Math.floor(r() * (H - 3)) }; if (legal(g, a)) act(g, a); } act(g, { type: 'go' }); }; },
  // greedy: "put the fence right in front of what you protect", perpendicular to the main (north) wind, plants on the asset edge
  greedy: (seed) => { const r = rng(seed + 12); return (g) => { const A = big(g); const dir = g.seasons[g.season].dir; for (let k = 0; k < 2; k++) tryAct(g, fenceFor(A[k], dir, 8), r);
      for (let k = 0; k < 2; k++) tryAct(g, { type: 'plant', x: A[k].x + 2, y: A[k].y - 2 }, r); act(g, { type: 'go' }); }; },
  informed: (seed, o = {}) => { const r = rng(seed + 13); return (g) => { const dir0 = g.seasons[g.season].dir, dir = o.mainOnly ? 'S' : dir0;
      const th = threatened(g, dir); let fenced = big(g).filter((A) => !th || A !== th.A);
      if (th && !o.noPlant) { const cells = stossPlants(g, dir, th.D, th.A, o.slipface ? 'lee' : 'stoss'); plantOn(g, cells, r, 2); }
      for (const A of fenced.slice(0, 2)) { const a = o.downwind ? (dir === 'S' ? { type: 'fenceH', x: Math.round(A.x + A.w / 2 - FENCE_LEN / 2), y: A.y + A.h + 1 } : { type: 'fenceV', x: A.x + A.w + 1, y: Math.round(A.y + A.h / 2 - FENCE_LEN / 2) })
          : fenceFor(A, dir, o.dist ?? LEE + 1, o.perp ?? true); tryAct(g, a, r); }
      if (g.budget.plant && !o.noPlant) { const A = fenced[0]; if (A) tryAct(g, dir === 'S' ? { type: 'plant', x: Math.round(A.x + A.w / 2), y: A.y - 3 } : { type: 'plant', x: A.x - 3, y: Math.round(A.y + A.h / 2) }, r); }
      act(g, { type: 'go' }); }; },
};
