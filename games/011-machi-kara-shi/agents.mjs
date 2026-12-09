// agents.mjs — seeded bot policies for playtests, rule ablations and the record mode.
// "informed" plays with the town-planning knowledge the game teaches (K-rules in design/knowledge.json);
// the misconception agents each break exactly one rule.
import { W, H, N, T, B, P, idx, inB, act, paint, costOf, rng, windOf } from './game-core.js';

const zoneOf = { res: T.RES, com: T.COM, ind: T.IND };
function planRoads(g) { // a 5-tile grid through the land, plus the existing 県道 row
  const ry = (g.edgeRoad / W) | 0, out = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const onGrid = (y - ry) % 5 === 0 || x % 5 === 2;
    if (!onGrid) continue; const i = idx(x, y);
    if (g.base[i] === B.SEA || g.t[i]) continue;
    out.push(i);
  }
  return out;
}
const dist = (i, x, y) => Math.hypot((i % W) - x, ((i / W) | 0) - y);
function nearType(g, i, t, R) { const x = i % W, y = (i / W) | 0; for (let yy = y - R; yy <= y + R; yy++) for (let xx = x - R; xx <= x + R; xx++) if (inB(xx, yy) && g.t[idx(xx, yy)] === t) return true; return false; }
function roadNear(g, i) { const x = i % W, y = (i / W) | 0; for (let yy = y - 2; yy <= y + 2; yy++) for (let xx = x - 2; xx <= x + 2; xx++) if (inB(xx, yy) && Math.abs(xx - x) + Math.abs(yy - y) <= 2 && g.t[idx(xx, yy)] === T.ROAD) return true; return false; }

// A land-use plan (用途地域): houses upwind (north-west of the river mouth), shops along the 県道,
// industry and the power plant downwind on the south-east coastal flats, a park strip between them.
export function landUsePlan(g, swap = false) {
  const ry = (g.edgeRoad / W) | 0, plan = new Array(N).fill(null);
  const riverX = new Array(H).fill(W);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g.base[idx(x, y)] === B.RIVER) { riverX[y] = x; break; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = idx(x, y), b = g.base[i]; if (b === B.SEA) continue;
    if ((y - ry) % 5 === 0 || x % 5 === 2) { plan[i] = 'road'; continue; }
    if (b === B.RIVER) continue;
    const east = x > riverX[y];
    let k = 'res';
    if (Math.abs(y - ry) <= 3 && !east) k = 'com';
    if (east && y >= ry - 3 && y < ry) k = 'com';
    if (east && y >= ry + 3) k = 'ind';
    if (east && (y === ry + 2 || y === ry + 3) ) k = 'park';
    if (swap) { if (k === 'ind') k = 'res'; else if (k === 'res' && !east && y < ry - 2) k = 'ind'; else if (k === 'park') k = 'res'; }
    plan[i] = k;
  }
  // reserve four 2x2 power-plant sites inside the industrial area, as far downwind as possible
  const sites = [];
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const q = [idx(x, y), idx(x + 1, y), idx(x, y + 1), idx(x + 1, y + 1)];
    const per = [[-1,0],[-1,1],[2,0],[2,1],[0,-1],[1,-1],[0,2],[1,2]].some(([dx,dy]) => inB(x+dx,y+dy) && plan[idx(x+dx,y+dy)] === 'road');
    if (per && q.every((j) => plan[j] === 'ind' && g.base[j] === B.LAND)) sites.push([swap ? -(y + x * 0.1) : y + x * 0.1, x, y]);
  }
  sites.sort((a, b) => b[0] - a[0]);
  let n = 0;
  for (const [, x, y] of sites) { const q = [idx(x, y), idx(x + 1, y), idx(x, y + 1), idx(x + 1, y + 1)]; if (n >= 4 || !q.every((j) => plan[j] === 'ind')) continue; q.forEach((j) => (plan[j] = 'plant')); n++; }
  return plan;
}
// Rule knobs an agent can break: windAware, separate, powerAhead, tax, balance, police, parks
export function makePlanner(seed, rules = {}) {
  const R = { windAware: true, separate: true, powerAhead: true, tax: 7, balance: true, police: true, parks: true, ...rules };
  const r = rng(seed * 7919 + 3);
  let plan = null;
  const roadAdj = (g, i) => [[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dy]) => { const xx = i % W + dx, yy = ((i / W) | 0) + dy; return inB(xx, yy) && g.t[idx(xx, yy)] === T.ROAD; });
  const extendRoadTowards = (g, kind) => {
    const targets = []; for (let i = 0; i < N; i++) if (plan[i] === kind && !g.t[i]) targets.push(i);
    if (!targets.length) return false;
    let rb = -1, rs = 1e9;
    for (let i = 0; i < N; i++) { if (plan[i] !== 'road' || g.t[i] || !roadAdj(g, i)) continue; if (!Number.isFinite(costOf(g, 'road', i % W, (i / W) | 0))) continue;
      let d = 1e9; for (const j of targets) d = Math.min(d, dist(i, j % W, (j / W) | 0)); d += r() * 0.2; if (d < rs) { rs = d; rb = i; } }
    return rb >= 0 && act(g, { type: 'build', tool: 'road', x: rb % W, y: (rb / W) | 0 });
  };
  return (g) => {
    if (g.over) return;
    if (!plan) { plan = landUsePlan(g, !R.windAware); if (!R.separate) { const ks = ['res', 'com', 'ind']; for (let i = 0; i < N; i++) if (plan[i] && !['road', 'plant'].includes(plan[i])) plan[i] = ks[Math.floor(r() * 3)]; } }
    if (g.tax !== R.tax) act(g, { type: 'tax', v: R.tax });
    const need = g.power.need, cap = g.power.cap;
    const wantPlant = cap === 0 || (R.powerAhead ? need + 6 > cap : need > cap * 1.4 && cap < P.coalCap);
    if (wantPlant) {
      if (g.funds < 3200) return;
      const cands = [];
      for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) { if (!Number.isFinite(costOf(g, 'coal', x, y))) continue;
        let ok = true; for (let yy = y; yy < y + 2; yy++) for (let xx = x; xx < x + 2; xx++) if (plan[idx(xx, yy)] !== 'plant') ok = false;
        if (!ok) continue;
        const touch = [[-1,0],[-1,1],[2,0],[2,1],[0,-1],[1,-1],[0,2],[1,2]].some(([dx,dy]) => inB(x+dx,y+dy) && g.t[idx(x+dx,y+dy)] === T.ROAD);
        if (touch) cands.push([(R.windAware ? y : -y) + r() * 0.5, x, y]); }
      cands.sort((a, b) => b[0] - a[0]);
      if (cands.length) act(g, { type: 'build', tool: 'coal', x: cands[0][1], y: cands[0][2] });
      else extendRoadTowards(g, 'plant');
      return;
    }
    if (R.police && g.problems.some((p) => p.k === 'crime' && p.v > 25) && g.funds > 1500) {
      let best = -1, bs = -1e9;
      for (let i = 0; i < N; i++) if (plan[i] && plan[i] !== 'road' && Number.isFinite(costOf(g, 'police', i % W, (i / W) | 0)) && roadNear(g, i)) { const s = g.crime[i] + r(); if (s > bs && g.police[i] < 40) { bs = s; best = i; } }
      if (best >= 0) act(g, { type: 'build', tool: 'police', x: best % W, y: (best / W) | 0 });
    }
    if (R.parks && g.funds > 4000) for (let i = 0; i < N; i++) if (plan[i] === 'park' && !g.t[i] && Number.isFinite(costOf(g, 'park', i % W, (i / W) | 0))) { act(g, { type: 'build', tool: 'park', x: i % W, y: (i / W) | 0 }); break; }
    const v = g.valve; let kind = 'res';
    let order = ['res'];
    if (R.balance) { const d = [['res', v.r / P.valveR], ['com', v.c / P.valveCI], ['ind', v.i / P.valveCI]].sort((a, b) => b[1] - a[1]); if (d[0][1] < 0 && g.month > 3) return; order = d.filter((e) => e[1] > -0.2).map((e) => e[0]); }
    const hasSpace = (k) => { for (let i = 0; i < N; i++) if (plan[i] === k && !g.t[i]) return true; return false; };
    kind = order.find(hasSpace) || order[0];
    if (cap > 0 && need + (R.powerAhead ? 4 : 0) >= cap && (R.powerAhead || need >= cap)) return; // save up for the next plant
    let budget = Math.min(6, Math.floor((g.funds - 600) / 50)), roadsThisMonth = 0;
    while (budget-- > 0) {
      let best = -1, bs = -1e9;
      for (let i = 0; i < N; i++) { if (plan[i] !== kind || g.t[i] || !roadNear(g, i) || !Number.isFinite(costOf(g, kind, i % W, (i / W) | 0))) continue;
        const s = -dist(i, 8, (g.edgeRoad / W) | 0) + r() * 0.3; if (s > bs) { bs = s; best = i; } }
      if (best < 0) { if (roadsThisMonth++ >= 2 || !extendRoadTowards(g, kind)) return; continue; }
      act(g, { type: 'build', tool: kind, x: best % W, y: (best / W) | 0 });
    }
  };
}
export const informed = (seed) => makePlanner(seed);
export const MISCONCEPTIONS = {
  upwindIndustry: { windAware: false },      // K1: industry upwind of houses
  mixedZones: { separate: false, parks: false }, // K2: no separation/buffer
  powerLate: { powerAhead: false },          // K3: power planning
  highTax: { tax: 14 },                      // K4: tax kills demand
  onlyHouses: { balance: false },            // K5: R needs jobs (RCI balance)
};
export function randomPolicy(seed) {
  const r = rng(seed * 104729 + 5), tools = ['road', 'road', 'road', 'res', 'com', 'ind', 'park', 'coal', 'police'];
  return (g) => {
    for (let k = 0; k < 4; k++) {
      const tool = tools[Math.floor(r() * tools.length)];
      act(g, { type: 'build', tool, x: Math.floor(r() * W), y: Math.floor(r() * H) });
    }
  };
}
export function idlePolicy() { return () => {}; }

// Mono-tool ablations for the dominance check: they never combine systems, so they must not become a city.
export function monoToolPolicy(tool) {
  return (seed) => {
    const r = rng(seed * 15551 + tool.length);
    return (g) => {
      if (g.over) return;
      for (let k = 0; k < 5; k++) {
        const x = Math.floor(r() * W), y = Math.floor(r() * H);
        act(g, { type: 'build', tool, x, y });
      }
    };
  };
}
