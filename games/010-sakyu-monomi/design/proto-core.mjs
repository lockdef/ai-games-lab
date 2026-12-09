// Prototype of the 010 core: Werner (1995) slab cellular automaton + fences/plants + assets.
// Pure + seeded. Used to validate the groundTruth/dominance/mastery numbers before the Devin prompt.
export const W = 40, H = 32;
export const P = { hop: 2, pBare: 0.4, pSand: 0.6, pVeg: 0.85, pFence: 0.5, fenceTop: 5, plantTop: 1,
  shadowSlope: 0.804 /* tan15deg * 3 (slab h:w = 1:3) */, repose: 2, beachRows: 4 };
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
const T_SAND = 0, T_FENCE = 1, T_PLANT = 2, T_ASSET = 3, T_SEA = 4;
export const T = { T_SAND, T_FENCE, T_PLANT, T_ASSET, T_SEA };
export function newGame(seed, opts = {}) {
  const r = rng(seed * 2654435761 + 7);
  const h = new Int16Array(W * H), t = new Uint8Array(W * H), asset = new Uint8Array(W * H);
  for (let y = 0; y < 2; y++) for (let x = 0; x < W; x++) t[y * W + x] = T_SEA;
  // initial dunes: a few gaussian mounds upwind
  const nd = opts.dunes ?? 2; for (let k = 0; k < nd; k++) { const cx = r() * W, cy = 5 + r() * 8, a = 2 + r() * 3, s = 1.5 + r() * 2;
    for (let y = 2; y < 14; y++) for (let x = 0; x < W; x++) { const d = ((x - cx) ** 2 + (y - cy) ** 2) / (2 * s * s); h[y * W + x] += Math.round(a * Math.exp(-d)); } }
  for (let y = 2; y < 2 + P.beachRows; y++) for (let x = 0; x < W; x++) h[y * W + x] += 2;
  // assets: field + houses + road segment in downwind half
  const assets = [];
  const n = 3;
  for (let k = 0; k < n; k++) {
    let ok = false, ax, ay, aw, ah;
    for (let tries = 0; tries < 50 && !ok; tries++) {
      aw = 5 + Math.floor(r() * 3); ah = 3;
      ax = 2 + Math.floor(r() * (W - aw - 4)); ay = 22 + Math.floor(r() * 6);
      ok = true; for (let y = ay - 2; y < ay + ah + 2; y++) for (let x = ax - 2; x < ax + aw + 2; x++) if (y >= 0 && y < H && x >= 0 && x < W && asset[y * W + x]) ok = false;
    }
    assets.push({ x: ax, y: ay, w: aw, h: ah, kind: ['field', 'house', 'road'][k] });
    for (let y = ay; y < ay + ah; y++) for (let x = ax; x < ax + aw; x++) { asset[y * W + x] = k + 1; t[y * W + x] = T_ASSET; h[y * W + x] = 0; }
  }
  // barchan threat: crescent dune upwind of one asset (horns point downwind = +y)
  let barchan = null;
  if ((opts.barchan ?? (r() < 0.6)) ) { const A = assets[Math.floor(r() * assets.length)]; const cx = A.x + A.w / 2 + (r() - 0.5) * 2, cy = A.y - 9 - r() * 2, R0 = 4.5, hmax = 7;
    barchan = { cx, cy, target: assets.indexOf(A) };
    for (let y = 3; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (t[i] !== T_SAND) continue;
      const dx = x - cx, dy = y - cy; const body = 1 - (dx * dx) / (R0 * R0) - ((dy - 0.35 * dx * dx / R0) ** 2) / (2.2 * 2.2);
      if (body > 0) h[i] += Math.round(hmax * Math.sqrt(body)); } }
  // seasons: wind direction + strength (sweeps) + supply
  const seasons = [];
  for (let s = 0; s < 3; s++) { const dir = s === 1 ? (r() < 0.5 ? 'E' : 'S') : 'S'; seasons.push({ dir, sweeps: opts.sweeps ?? (10 + Math.floor(r() * 4)), supply: opts.supply ?? 0.25 }); }
  return { seed, h, t, asset, assets, barchan, seasons, season: 0, phase: 'plan', budget: { fence: 2, plant: 2 }, damage: [], placed: [],
    rand: rng(seed * 40503 + 99), ablate: opts.ablate || {}, log: [] };
}
const idx = (x, y) => y * W + x;
function surf(g, i) { const t = g.t[i]; if (t === T_FENCE) return Math.max(g.h[i], P.fenceTop); if (t === T_PLANT) return g.h[i] + P.plantTop; return g.h[i]; }
export function shadowMap(g, dir) {
  const sh = new Uint8Array(W * H); if (g.ablate.shadow) return sh;
  const [dx, dy] = dir === 'S' ? [0, 1] : [1, 0];
  const lines = dir === 'S' ? W : H, len = dir === 'S' ? H : W;
  for (let a = 0; a < lines; a++) { let top = -1e9;
    for (let b = 0; b < len; b++) { const x = dir === 'S' ? a : b, y = dir === 'S' ? b : a, i = idx(x, y);
      top -= P.shadowSlope; if (top > g.h[i] + 0.5 && g.t[i] !== T_SEA) sh[i] = 1; const s = surf(g, i); if (s > top) top = s; } }
  return sh;
}
const NB = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function avalancheDown(g, i) { if (g.ablate.repose) return; let c = i, guard = 0;
  while (guard++ < 200) { const x = c % W, y = (c / W) | 0; let best = -1, bd = P.repose;
    for (const [ox, oy] of NB) { const nx = x + ox, ny = y + oy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const n = idx(nx, ny); if (g.t[n] === T_SEA) continue;
      const d = g.h[c] - g.h[n]; if (d > bd || (d === bd && false)) { bd = d; best = n; } }
    if (best < 0) return; g.h[c]--; g.h[best]++; c = best; } }
function avalancheUp(g, i) { if (g.ablate.repose) return; const st = [i]; let guard = 0;
  while (st.length && guard++ < 400) { const c = st.pop(), x = c % W, y = (c / W) | 0;
    for (const [ox, oy] of NB) { const nx = x + ox, ny = y + oy; if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue; const n = idx(nx, ny);
      if (g.t[n] === T_PLANT) continue; if (g.h[n] - g.h[c] > P.repose) { g.h[n]--; g.h[c]++; st.push(n); st.push(c); break; } } } }
function pDep(g, i, sh) { if (sh[i]) return 1; const t = g.t[i]; if (t === T_FENCE) return g.h[i] < P.fenceTop ? P.pFence : P.pSand;
  if (t === T_PLANT) return P.pVeg; return g.h[i] > 0 ? P.pSand : P.pBare; }
function erodible(g, i, sh) { if (g.h[i] <= 0 || sh[i]) return false; const t = g.t[i]; if (t === T_PLANT || t === T_SEA) return false; if (t === T_FENCE && g.h[i] < P.fenceTop) return false; return true; }
export function runSeason(g) {
  const S = g.seasons[g.season], [dx, dy] = S.dir === 'S' ? [0, 1] : [1, 0], R = g.rand; const N = W * H; let lost = 0;
  for (let sw = 0; sw < S.sweeps; sw++) {
    const sh = shadowMap(g, S.dir);
    // supply from the upwind edge (beach for S wind, west edge for E wind)
    const sup = Math.round(S.supply * (S.dir === 'S' ? W : H) * 4);
    for (let k = 0; k < sup; k++) { const a = Math.floor(R() * (S.dir === 'S' ? W : H)); const i = S.dir === 'S' ? idx(a, 2) : idx(0, a); g.h[i]++; }
    for (let k = 0; k < N; k++) { const i = Math.floor(R() * N); if (!erodible(g, i, sh)) continue;
      g.h[i]--; avalancheUp(g, i); let x = i % W, y = (i / W) | 0;
      for (let hop = 0; hop < 50; hop++) { x += dx * P.hop; y += dy * P.hop; if (x >= W || y >= H) { lost++; break; }
        const j = idx(x, y); if (g.t[j] === T_SEA) continue; if (R() < pDep(g, j, sh)) { g.h[j]++; avalancheDown(g, j); break; } } }
  }
  // damage = sand on asset cells, then villagers clear it (sand removed)
  let dmg = 0; for (let i = 0; i < N; i++) if (g.asset[i]) { dmg += g.h[i]; g.h[i] = 0; }
  g.damage.push(dmg); g.season++; g.budget = { fence: 2, plant: 2 }; g.phase = g.season >= g.seasons.length ? 'done' : 'plan'; return dmg;
}
// actions: {type:'fenceH'|'fenceV'|'plant'|'go', x, y}
export const FENCE_LEN = 8, PLANT_R = 1;
export function cellsOf(a) { const out = []; if (a.type === 'fenceH') for (let k = 0; k < FENCE_LEN; k++) out.push([a.x + k, a.y]);
  else if (a.type === 'fenceV') for (let k = 0; k < FENCE_LEN; k++) out.push([a.x, a.y + k]);
  else if (a.type === 'plant') for (let oy = -PLANT_R; oy <= PLANT_R; oy++) for (let ox = -PLANT_R; ox <= PLANT_R; ox++) out.push([a.x + ox, a.y + oy]); return out; }
export function legal(g, a) { if (g.phase !== 'plan') return false; if (a.type === 'go') return true;
  const kind = a.type === 'plant' ? 'plant' : 'fence'; if (g.budget[kind] <= 0) return false;
  for (const [x, y] of cellsOf(a)) { if (x < 0 || y < 3 || x >= W || y >= H) return false; const t = g.t[idx(x, y)]; if (t === T_ASSET || t === T_SEA || (t === T_FENCE && kind === 'fence')) return false; }
  return true; }
export function act(g, a) { if (!legal(g, a)) return false; if (a.type === 'go') { runSeason(g); return true; }
  const kind = a.type === 'plant' ? 'plant' : 'fence';
  for (const [x, y] of cellsOf(a)) { const i = idx(x, y); if (kind === 'fence') g.t[i] = T_FENCE; else if (g.t[i] !== T_FENCE) g.t[i] = T_PLANT; }
  g.budget[kind]--; g.placed.push({ season: g.season, ...a }); return true; }
export const total = (g) => g.damage.reduce((a, b) => a + b, 0);
