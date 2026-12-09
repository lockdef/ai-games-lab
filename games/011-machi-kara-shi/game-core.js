// game-core.js — deterministic city simulation for 「町から市へ」.
// Pure core: no Math.random, no wall clock, no DOM. Runs in Node and the browser.
// Design studied from Micropolis (GPLv3, SimCity Classic source; study only, nothing copied) and
// Chaim Gingold's "SimCity reverse diagrams" (2016). Formulas below are re-derived in our own words:
//   - RCI demand valves: census -> projected population -> ratio -> step + tax effect (setValves idea)
//   - zone growth: valve + local evaluation, unpowered/no road/no trip => decline (doResidential idea)
//   - land value: distance to centre + terrain - pollution - crime (pollutionTerrainLandValueScan idea)
//   - crime: 128 - land value + density - police coverage (crimeScan idea)
//   - pollution: sources, then two smoothing passes; here also blown downwind by the seasonal wind,
//     the same wind-shift advection idea as 010 砂丘物見.
export const W = 24, H = 24;
export const N = W * H;
export const B = Object.freeze({ LAND: 0, FOREST: 1, RIVER: 2, SEA: 3 });
export const T = Object.freeze({ NONE: 0, ROAD: 1, RES: 2, COM: 3, IND: 4, COAL: 5, HYDRO: 6, PARK: 7, POLICE: 8 });
export const ZONES = [T.RES, T.COM, T.IND];
export const TOOLS = Object.freeze({
  road:   { t: T.ROAD,   cost: 10,   label: '道路' },
  res:    { t: T.RES,    cost: 50,   label: '住宅地' },
  com:    { t: T.COM,    cost: 50,   label: '商業地' },
  ind:    { t: T.IND,    cost: 50,   label: '工業地' },
  coal:   { t: T.COAL,   cost: 3000, label: '火力発電所', size: 2 },
  hydro:  { t: T.HYDRO,  cost: 2500, label: '水力発電所' },
  park:   { t: T.PARK,   cost: 20,   label: '公園' },
  police: { t: T.POLICE, cost: 500,  label: '警察署' },
  doze:   { t: T.NONE,   cost: 5,    label: '撤去' },
});
// 【パラメーター】 tuning values live here, not inline (Sakurai #tech: parameters outside the code).
export const P = Object.freeze({
  months: 144, startFunds: 15000, startTax: 7, goalPop: 50000,
  bridgeCost: 50, forestCost: 10,
  resPop: [0, 100, 270, 520, 860], comJobs: [0, 60, 160, 300, 480], indJobs: [0, 70, 180, 320, 500],
  coalCap: 60, hydroCap: 25, accessDist: 2, maxTrip: 22, roadCap: 320,
  indPol: [0, 30, 45, 60, 75], coalPol: 110, trafHeavyPol: 50, trafLightPol: 22, lightLoad: 90,
  windShare: 0.55, polPasses: 3, polKeep: 0.72, absorb: 0.7,
  lvCentre: 150, lvPerTile: 4.5, lvWater: 28, lvGreen: 18, lvPark: 22, lvPolK: 1.2,
  policeR: 6, policePow: 150,
  pUpBase: 0.04, pDownBase: 0.04, pScale: 20000,
  roadUpkeep: 0.6, coalUpkeep: 40, hydroUpkeep: 15, policeUpkeep: 15, parkUpkeep: 0.5,
  taxK: 0.26, valveR: 2000, valveCI: 1500, extMarket: 1.1, minInd: 300,
});
// Pacific-side Japan: a strong north-west monsoon in winter, a weaker south-east wind in summer.
export const WIND = Object.freeze({ // month 1..12 -> [dx, dy, name, strength]; +y is south (towards the sea)
  1: [1, 1, '北西', 1], 2: [1, 1, '北西', 1], 3: [1, 1, '北西', 0.8], 4: [1, 0, '西', 0.6], 5: [-1, -1, '南東', 0.4],
  6: [-1, -1, '南東', 0.45], 7: [-1, -1, '南東', 0.5], 8: [-1, -1, '南東', 0.45], 9: [0, 1, '北', 0.6], 10: [1, 1, '北西', 0.8],
  11: [1, 1, '北西', 1], 12: [1, 1, '北西', 1],
});

export function rng(seed) {
  let s = seed >>> 0 || 1;
  const f = () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
  Object.defineProperty(f, 'state', { get: () => s, set: (v) => { s = v >>> 0 || 1; } });
  return f;
}
export const idx = (x, y) => y * W + x;
export const inB = (x, y) => x >= 0 && y >= 0 && x < W && y < H;
const NB4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// --- map: a river town between wooded hills (north-west) and the sea (south) -------------------
export function newGame(seed = 1, opts = {}) {
  seed = seed >>> 0 || 1;
  const r = rng(seed * 2654435761 + 11);
  const base = new Uint8Array(N);
  const seaRow = H - 3;
  let rx = 9 + Math.floor(r() * 5);
  for (let y = 0; y < H; y++) {
    if (y > 2 && r() < 0.45) rx += r() < 0.5 ? -1 : 1;
    rx = Math.max(6, Math.min(W - 7, rx));
    for (let x = 0; x < W; x++) {
      const coast = seaRow + Math.round(Math.sin(x * 0.45 + seed) * 0.8);
      if (y >= coast) base[idx(x, y)] = B.SEA;
      else if (x === rx || (y >= coast - 2 && x === rx + 1)) base[idx(x, y)] = B.RIVER;
      else if (x + y * 1.3 < 9 + r() * 3 || (y < 3 && x > W - 6 && r() < 0.6)) base[idx(x, y)] = B.FOREST;
    }
  }
  const t = new Uint8Array(N), lvl = new Uint8Array(N), anchor = new Int16Array(N).fill(-1);
  // A prefectural road (県道) enters from the west edge and ends at the river: the neighbour-town link.
  const ry = 10 + Math.floor(r() * 3);
  for (let x = 0; x < W; x++) { const i = idx(x, ry); if (base[i] === B.RIVER) break; if (base[i] !== B.SEA) { t[i] = T.ROAD; if (base[i] === B.FOREST) base[i] = B.LAND; } }
  const g = {
    seed, base, t, lvl, anchor, month: 0, funds: P.startFunds, tax: P.startTax,
    valve: { r: 0, c: 0, i: 0 }, pop: 0, jobs: { c: 0, i: 0 }, popHist: [], fundsHist: [],
    pol: new Float32Array(N), lv: new Float32Array(N), crime: new Float32Array(N), traffic: new Float32Array(N),
    powered: new Uint8Array(N), access: new Uint8Array(N), trip: new Int16Array(N), police: new Float32Array(N),
    power: { cap: 0, need: 0 }, edgeRoad: idx(0, ry), centre: [W / 2, H / 2],
    year: { income: 0, upkeep: 0, build: 0 }, lastYear: null, problems: [], approval: 60,
    over: false, cityMonth: -1, events: [], placed: 0, rand: r, opts,
  };
  derive(g);
  return g;
}

export const dateOf = (m) => ({ year: 1 + Math.floor((m + 3) / 12), mon: ((m + 3) % 12) + 1 }); // starts 1年4月
export const windOf = (g) => WIND[dateOf(g.month).mon];

// --- building -----------------------------------------------------------------------------------
export function costOf(g, tool, x, y) {
  const d = TOOLS[tool]; if (!d) return Infinity;
  if (!inB(x, y)) return Infinity;
  const i = idx(x, y), b = g.base[i];
  if (tool === 'doze') return g.t[i] ? d.cost : (b === B.FOREST ? P.forestCost : Infinity);
  if (d.size === 2) {
    let c = d.cost;
    for (let yy = y; yy < y + 2; yy++) for (let xx = x; xx < x + 2; xx++) {
      if (!inB(xx, yy)) return Infinity; const j = idx(xx, yy);
      if (g.t[j] || g.base[j] === B.RIVER || g.base[j] === B.SEA) return Infinity;
      if (g.base[j] === B.FOREST) c += P.forestCost;
    }
    return c;
  }
  if (g.t[i]) return Infinity;
  if (b === B.SEA) return Infinity;
  if (tool === 'hydro') return b === B.RIVER ? d.cost : Infinity;
  if (b === B.RIVER) return tool === 'road' ? P.bridgeCost : Infinity;
  return d.cost + (b === B.FOREST ? P.forestCost : 0);
}
export function legal(g, a) {
  if (g.over) return false;
  if (a.type === 'tax') return a.v >= 0 && a.v <= 20;
  if (a.type !== 'build') return false;
  const c = costOf(g, a.tool, a.x, a.y);
  return Number.isFinite(c) && c <= g.funds;
}
export function act(g, a) {
  if (!legal(g, a)) return false;
  if (a.type === 'tax') { g.tax = a.v | 0; return true; }
  const c = costOf(g, a.tool, a.x, a.y), d = TOOLS[a.tool], i = idx(a.x, a.y);
  g.funds -= c; g.year.build += c; g.placed++;
  if (a.tool === 'doze') {
    if (g.t[i] === T.COAL) { const k = g.anchor[i]; for (let j = 0; j < N; j++) if (g.anchor[j] === k) { g.t[j] = 0; g.anchor[j] = -1; g.lvl[j] = 0; } }
    else { g.t[i] = T.NONE; g.lvl[i] = 0; }
    if (g.base[i] === B.FOREST) g.base[i] = B.LAND;
  } else if (d.size === 2) {
    for (let yy = a.y; yy < a.y + 2; yy++) for (let xx = a.x; xx < a.x + 2; xx++) { const j = idx(xx, yy); g.t[j] = d.t; g.anchor[j] = i; if (g.base[j] === B.FOREST) g.base[j] = B.LAND; }
  } else { g.t[i] = d.t; g.lvl[i] = 0; if (g.base[i] === B.FOREST) g.base[i] = B.LAND; }
  g.events.push({ k: 'build', tool: a.tool, x: a.x, y: a.y });
  derivePower(g);
  return true;
}
// Paint a line or rectangle of one tool; returns tiles built. Roads/zones only.
export function paint(g, tool, x0, y0, x1, y1) {
  let n = 0;
  const xs = Math.min(x0, x1), xe = Math.max(x0, x1), ys = Math.min(y0, y1), ye = Math.max(y0, y1);
  for (let y = ys; y <= ye; y++) for (let x = xs; x <= xe; x++) if (act(g, { type: 'build', tool, x, y })) n++;
  return n;
}
export function paintCost(g, tool, x0, y0, x1, y1) {
  let c = 0, n = 0;
  const xs = Math.min(x0, x1), xe = Math.max(x0, x1), ys = Math.min(y0, y1), ye = Math.max(y0, y1);
  for (let y = ys; y <= ye; y++) for (let x = xs; x <= xe; x++) { const k = costOf(g, tool, x, y); if (Number.isFinite(k)) { c += k; n++; } }
  return { cost: c, n };
}

// --- derived maps -----------------------------------------------------------------------------
const isZone = (t) => t === T.RES || t === T.COM || t === T.IND;
const conducts = (t) => t !== T.NONE;
export function derivePower(g) {
  const seen = new Int32Array(N).fill(-1); g.powered.fill(0);
  let cap = 0, need = 0;
  for (let s = 0; s < N; s++) {
    if (seen[s] >= 0 || !conducts(g.t[s])) continue;
    const comp = [s]; seen[s] = s; let c = 0;
    for (let h = 0; h < comp.length; h++) {
      const i = comp[h], x = i % W, y = (i / W) | 0;
      if (g.t[i] === T.COAL && g.anchor[i] === i) c += P.coalCap;
      if (g.t[i] === T.HYDRO) c += P.hydroCap;
      for (const [dx, dy] of NB4) { const nx = x + dx, ny = y + dy; if (!inB(nx, ny)) continue; const j = idx(nx, ny); if (seen[j] < 0 && conducts(g.t[j])) { seen[j] = s; comp.push(j); } }
    }
    // BFS order == distance order from the start tile; power the nearest zones first.
    let left = c; cap += c;
    for (const i of comp) {
      if (isZone(g.t[i])) { need++; if (left > 0) { g.powered[i] = 1; left--; } }
      else if (c > 0) g.powered[i] = 1;
    }
  }
  g.power = { cap, need };
}
function blur(src, dst, passes = 1) {
  let a = src, b = dst;
  for (let p = 0; p < passes; p++) {
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      let s = a[idx(x, y)] * 4, w = 4;
      for (const [dx, dy] of NB4) { const nx = x + dx, ny = y + dy; if (inB(nx, ny)) { s += a[idx(nx, ny)]; w++; } }
      b[idx(x, y)] = s / w;
    }
    [a, b] = [b, a];
  }
  if (a !== dst) dst.set(a);
}
function popOf(g, i) {
  const t = g.t[i], l = g.lvl[i];
  return t === T.RES ? P.resPop[l] : t === T.COM ? P.comJobs[l] : t === T.IND ? P.indJobs[l] : 0;
}
// Multi-source BFS on road tiles from road tiles that serve `want` zones (plus the edge road = 隣町).
function roadDist(g, want) {
  const d = new Int16Array(N).fill(-1), q = [];
  for (let i = 0; i < N; i++) {
    if (g.t[i] !== T.ROAD) continue;
    let ok = i === g.edgeRoad;
    if (!ok) { const x = i % W, y = (i / W) | 0; const R = P.accessDist;
      for (let yy = y - R; yy <= y + R && !ok; yy++) for (let xx = x - R; xx <= x + R && !ok; xx++) {
        if (!inB(xx, yy) || Math.abs(xx - x) + Math.abs(yy - y) > R) continue; const j = idx(xx, yy);
        if (want.includes(g.t[j]) && g.lvl[j] > 0) ok = true;
      } }
    if (ok) { d[i] = 0; q.push(i); }
  }
  for (let h = 0; h < q.length; h++) { const i = q[h], x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of NB4) { const nx = x + dx, ny = y + dy; if (!inB(nx, ny)) continue; const j = idx(nx, ny);
      if (g.t[j] === T.ROAD && d[j] < 0) { d[j] = d[i] + 1; q.push(j); } } }
  return d;
}
function nearestRoad(g, i) {
  const x = i % W, y = (i / W) | 0, R = P.accessDist; let best = -1, bd = 99;
  for (let yy = y - R; yy <= y + R; yy++) for (let xx = x - R; xx <= x + R; xx++) {
    if (!inB(xx, yy)) continue; const m = Math.abs(xx - x) + Math.abs(yy - y); if (m > R || m >= bd) continue;
    const j = idx(xx, yy); if (g.t[j] === T.ROAD) { best = j; bd = m; }
  }
  return best;
}
function traffic(g) {
  const dRes = roadDist(g, [T.RES]), dJob = roadDist(g, [T.COM, T.IND]);
  const load = new Float32Array(N);
  g.access.fill(0); g.trip.fill(-1);
  for (let i = 0; i < N; i++) {
    if (!isZone(g.t[i])) continue;
    const r0 = nearestRoad(g, i); if (r0 < 0) continue;
    g.access[i] = 1;
    const dm = g.t[i] === T.RES ? dJob : dRes;
    if (dm[r0] < 0 || dm[r0] > P.maxTrip) { g.trip[i] = -1; continue; }
    g.trip[i] = dm[r0];
    const trips = popOf(g, i) / 10; if (!trips) continue;
    let c = r0, guard = 0;  // walk down the distance gradient, adding load (like Micropolis' trip stack)
    while (dm[c] > 0 && guard++ < 64) {
      load[c] += trips; const x = c % W, y = (c / W) | 0; let nx = -1;
      for (const [dx, dy] of NB4) { const xx = x + dx, yy = y + dy; if (!inB(xx, yy)) continue; const j = idx(xx, yy); if (dm[j] >= 0 && dm[j] < dm[c]) { nx = j; break; } }
      if (nx < 0) break; c = nx;
    }
    load[c] += trips;
  }
  for (let i = 0; i < N; i++) g.traffic[i] = g.t[i] === T.ROAD ? g.traffic[i] * 0.4 + load[i] * 0.6 : 0;
}
function pollution(g) {
  const S = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const t = g.t[i];
    if (t === T.IND) S[i] = P.indPol[g.lvl[i]];
    else if (t === T.COAL) S[i] = P.coalPol;
    else if (t === T.ROAD) S[i] = g.traffic[i] > P.roadCap ? P.trafHeavyPol : g.traffic[i] > P.lightLoad ? P.trafLightPol : 0;
  }
  const [wx, wy, , ws] = windOf(g), A = g.opts.noWind ? 0 : P.windShare * ws;
  let cur = new Float32Array(N);
  for (let i = 0; i < N; i++) cur[i] = g.pol[i] * P.polKeep + S[i];
  for (let pass = 0; pass < P.polPasses; pass++) {
    const adv = new Float32Array(N);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = idx(x, y), v = cur[i]; const nx = x + wx, ny = y + wy;
      if (inB(nx, ny)) { adv[idx(nx, ny)] += v * A; adv[i] += v * (1 - A); } else adv[i] += v * (1 - A);
    }
    blur(adv, cur, 1);
    for (let i = 0; i < N; i++) { const b = g.base[i], t = g.t[i]; if (b === B.FOREST || t === T.PARK || b === B.SEA) cur[i] *= P.absorb; }
  }
  for (let i = 0; i < N; i++) g.pol[i] = Math.min(255, cur[i]);
}
function centre(g) {
  let sx = 0, sy = 0, s = 0;
  for (let i = 0; i < N; i++) { const p = isZone(g.t[i]) ? popOf(g, i) + 1 : 0; if (p) { sx += (i % W) * p; sy += ((i / W) | 0) * p; s += p; } }
  g.centre = s ? [sx / s, sy / s] : [W / 2, H / 2];
}
function landValue(g) {
  const near = (x, y, R, f) => { for (let yy = y - R; yy <= y + R; yy++) for (let xx = x - R; xx <= x + R; xx++) if (inB(xx, yy) && f(idx(xx, yy))) return true; return false; };
  const [cx, cy] = g.centre;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = idx(x, y);
    if (g.base[i] === B.SEA || g.base[i] === B.RIVER) { g.lv[i] = 0; continue; }
    let v = P.lvCentre - Math.hypot(x - cx, y - cy) * P.lvPerTile;
    if (near(x, y, 2, (j) => g.base[j] === B.RIVER || g.base[j] === B.SEA)) v += P.lvWater;
    if (near(x, y, 2, (j) => g.base[j] === B.FOREST)) v += P.lvGreen;
    if (near(x, y, 2, (j) => g.t[j] === T.PARK)) v += P.lvPark;
    v -= g.pol[i] * P.lvPolK;
    if (g.crime[i] > 190) v -= 20;
    g.lv[i] = Math.max(1, Math.min(250, v));
  }
}
function crime(g) {
  const st = new Float32Array(N), tmp = new Float32Array(N), dens = new Float32Array(N);
  for (let i = 0; i < N; i++) { if (g.t[i] === T.POLICE && g.powered[i]) st[i] = P.policePow * 4; dens[i] = popOf(g, i) / 12; }
  blur(st, tmp, P.policeR); g.police.set(tmp);
  blur(dens, tmp, 2);
  for (let i = 0; i < N; i++) {
    if (!g.lv[i]) { g.crime[i] = 0; continue; }
    const hasPeople = tmp[i] > 1;
    g.crime[i] = hasPeople ? Math.max(0, Math.min(250, 128 - g.lv[i] + tmp[i] - g.police[i])) : 0;
  }
}
// Own tax curve (not the Micropolis table): 7% is neutral, every point above hurts more and more.
export const taxEffect = (t) => (t <= 7 ? (7 - t) * 35 : -((t - 7) ** 2) * 12 - (t - 7) * 10);
function valves(g) {
  let res = 0, com = 0, ind = 0;
  for (let i = 0; i < N; i++) { const t = g.t[i]; if (t === T.RES) res += popOf(g, i); else if (t === T.COM) com += popOf(g, i); else if (t === T.IND) ind += popOf(g, i); }
  g.pop = res; g.jobs = { c: com, i: ind };
  const workers = res * 0.5, jobs = com + ind;
  const employment = workers > 0 ? jobs / workers : 1;
  const projW = workers * employment + workers * 0.02;
  const labor = jobs > 0 ? Math.max(0, Math.min(1.3, workers / jobs)) : 1;
  const projC = ((workers + jobs) / 3.7) * labor;
  const projI = Math.max(ind * labor * P.extMarket, P.minInd);
  const rr = Math.min(2, workers > 0 ? projW / workers : 1.3);
  const cr = Math.min(2, com > 0 ? projC / com : Math.max(1.3, projC / 100));
  const ir = Math.min(2, ind > 0 ? projI / ind : 1.6); // Micropolis overwrote resRatio with indRatio here (a bug); we keep them separate
  const te = taxEffect(g.tax);
  const cl = (v, m) => Math.max(-m, Math.min(m, v));
  g.valve.r = cl(g.valve.r + (rr - 1) * 600 + te, P.valveR);
  g.valve.c = cl(g.valve.c + (cr - 1) * 600 + te, P.valveCI);
  g.valve.i = cl(g.valve.i + (ir - 1) * 600 + te, P.valveCI);
}
const lvCap = (v) => (v < 30 ? 1 : v < 70 ? 2 : v < 120 ? 3 : 4); // land value classes (low/mid/upper/high) cap the building height
export function localEval(g, i) {
  const t = g.t[i];
  if (!g.access[i]) return -3000;
  if (g.lvl[i] > 0 && g.trip[i] < 0) return -3000;
  if (t === T.RES) {
    const v = g.lv[i] - g.pol[i];
    let s = v < 0 ? -3000 : Math.min(v * 32, 6000) - 3000;
    if (g.crime[i] > 120) s -= (g.crime[i] - 120) * 15;
    if (g.trip[i] > 12) s -= (g.trip[i] - 12) * 120;
    return s;
  }
  if (t === T.COM) {
    let s = (g.lv[i] - 70) * 25;
    if (g.crime[i] > 120) s -= (g.crime[i] - 120) * 15;
    return s;
  }
  return 0; // industry: demand and traffic only
}
function grow(g) {
  const r = g.rand;
  for (let i = 0; i < N; i++) {
    const t = g.t[i]; if (!isZone(t)) continue;
    const v = t === T.RES ? g.valve.r : t === T.COM ? g.valve.c : g.valve.i;
    let s = v + localEval(g, i);
    if (!g.powered[i]) s = -1500;
    const pu = Math.max(0, Math.min(0.35, P.pUpBase + s / P.pScale));
    const pd = Math.max(0, Math.min(0.35, P.pDownBase - s / P.pScale));
    const cap = t === T.IND ? 4 : lvCap(g.lv[i]);
    const u = r();
    if (s > -350 && u < pu && g.lvl[i] < cap) { g.lvl[i]++; if (g.lvl[i] >= 3) g.events.push({ k: 'up', x: i % W, y: (i / W) | 0, l: g.lvl[i] }); }
    else if (s < 350 && u > 1 - pd && g.lvl[i] > 0) g.lvl[i]--;
    else if (g.lvl[i] > cap) g.lvl[i]--;
  }
}
function budget(g) {
  let inc = 0, up = 0;
  for (let i = 0; i < N; i++) {
    const t = g.t[i];
    if (isZone(t)) inc += popOf(g, i) * (g.lv[i] / 120) * (g.tax / 100) * P.taxK;
    if (t === T.ROAD) up += P.roadUpkeep * (g.base[i] === B.RIVER ? 3 : 1);
    else if (t === T.COAL && g.anchor[i] === i) up += P.coalUpkeep;
    else if (t === T.HYDRO) up += P.hydroUpkeep;
    else if (t === T.POLICE) up += P.policeUpkeep;
    else if (t === T.PARK) up += P.parkUpkeep;
  }
  inc = Math.round(inc); up = Math.round(up);
  g.funds += inc - up; g.year.income += inc; g.year.upkeep += up;
}
// Problems, as in the city evaluation's "what do the citizens think" list (crime, pollution, housing cost, taxes, traffic, jobs, power).
function evaluate(g) {
  let pc = 0, wPol = 0, wCr = 0, wLv = 0, nTr = 0, nJam = 0;
  for (let i = 0; i < N; i++) { if (g.t[i] === T.RES && g.lvl[i]) { const p = popOf(g, i); pc += p; wPol += p * g.pol[i]; wCr += p * g.crime[i]; wLv += p * g.lv[i]; }
    if (g.t[i] === T.ROAD) { nTr++; if (g.traffic[i] > P.roadCap) nJam++; } }
  const workers = g.pop * 0.5, jobs = g.jobs.c + g.jobs.i;
  const pr = {
    pollution: pc ? Math.min(100, (wPol / pc) / 1.2) : 0,
    crime: pc ? Math.min(100, (wCr / pc) / 1.6) : 0,
    traffic: nTr ? Math.min(100, (nJam / nTr) * 200) : 0,
    tax: Math.max(0, (g.tax - 7) * 9),
    jobs: workers > 200 ? Math.max(0, Math.min(100, (1 - jobs / workers) * 160)) : 0,
    power: g.power.need ? Math.max(0, Math.min(100, (1 - g.power.cap / g.power.need) * 150)) : 0,
    housing: pc ? Math.max(0, Math.min(100, (wLv / pc - 150) * 1.2)) : 0,
  };
  g.problems = Object.entries(pr).sort((a, b) => b[1] - a[1]).filter(([, v]) => v >= 15).map(([k, v]) => ({ k, v: Math.round(v) }));
  const worst = Object.values(pr).reduce((a, b) => a + b, 0);
  const target = Math.max(5, Math.min(95, 88 - worst * 0.35));
  g.approval = Math.round(g.approval * 0.7 + target * 0.3);
}
export function derive(g) {
  derivePower(g); traffic(g); pollution(g); centre(g); landValue(g); crime(g); evaluate(g);
}
// One month.
export function step(g, action) {
  if (g.over) return g;
  if (action) { if (action.type === 'paint') paint(g, action.tool, action.x0, action.y0, action.x1, action.y1); else act(g, action); }
  g.events = [];
  derivePower(g); traffic(g); pollution(g); centre(g); landValue(g); crime(g);
  valves(g); grow(g); budget(g); evaluate(g);
  g.month++;
  g.popHist.push(g.pop); g.fundsHist.push(g.funds);
  if (g.pop >= P.goalPop && g.cityMonth < 0) { g.cityMonth = g.month; g.events.push({ k: 'city' }); }
  if (dateOf(g.month).mon === 4) { // fiscal year closed at the end of March (決算)
    g.lastYear = { ...g.year, net: g.year.income - g.year.upkeep, funds: g.funds, pop: g.pop };
    g.year = { income: 0, upkeep: 0, build: 0 };
    g.events.push({ k: 'kessan' });
    if (g.funds < 0) { g.over = true; g.end = 'bankrupt'; }
  }
  if (g.month >= P.months) { g.over = true; g.end = g.end || 'term'; }
  return g;
}
export function observe(g) {
  const d = dateOf(g.month), w = windOf(g);
  return { month: g.month, year: d.year, mon: d.mon, pop: g.pop, funds: g.funds, tax: g.tax, valve: { ...g.valve },
    wind: w[2], power: { ...g.power }, approval: g.approval, problems: g.problems.slice(0, 3), city: g.cityMonth, over: g.over, end: g.end };
}
// Result: 市制施行 needs 50,000 people (地方自治法 第8条 sets 人口5万以上 as the first condition for a 市).
export function resultOf(g) {
  const ok = g.cityMonth >= 0;
  let rank = '不可';
  if (g.end === 'bankrupt') rank = '不可';
  else if (ok && g.cityMonth <= 108 && g.approval >= 50) rank = '優';
  else if (ok) rank = '良';
  else if (g.pop >= P.goalPop * 0.6) rank = '可';
  return { rank, pop: g.pop, city: ok, cityYear: ok ? dateOf(g.cityMonth - 1).year : null, approval: g.approval, funds: g.funds, end: g.end };
}
export function save(g) {
  return JSON.stringify({ seed: g.seed, base: [...g.base], t: [...g.t], lvl: [...g.lvl], anchor: [...g.anchor], month: g.month, funds: g.funds, tax: g.tax,
    valve: g.valve, pop: g.pop, jobs: g.jobs, pol: [...g.pol], lv: [...g.lv], crime: [...g.crime], traffic: [...g.traffic], powered: [...g.powered],
    access: [...g.access], trip: [...g.trip], police: [...g.police], power: g.power, centre: g.centre,
    approval: g.approval, cityMonth: g.cityMonth, year: g.year, lastYear: g.lastYear,
    popHist: g.popHist, fundsHist: g.fundsHist, rs: g.rand.state, over: g.over, end: g.end, placed: g.placed, opts: g.opts });
}
export function restore(s) {
  const o = typeof s === 'string' ? JSON.parse(s) : s; const g = newGame(o.seed, o.opts || {});
  g.base.set(o.base); g.t.set(o.t); g.lvl.set(o.lvl); g.anchor.set(o.anchor); g.pol.set(o.pol); g.traffic.set(o.traffic);
  if (o.lv) g.lv.set(o.lv); if (o.crime) g.crime.set(o.crime); if (o.powered) g.powered.set(o.powered);
  if (o.access) g.access.set(o.access); if (o.trip) g.trip.set(o.trip); if (o.police) g.police.set(o.police);
  Object.assign(g, { month: o.month, funds: o.funds, tax: o.tax, valve: o.valve, pop: o.pop ?? g.pop, jobs: o.jobs ?? g.jobs,
    power: o.power ?? g.power, centre: o.centre ?? g.centre, approval: o.approval, cityMonth: o.cityMonth, year: o.year,
    lastYear: o.lastYear, popHist: o.popHist, fundsHist: o.fundsHist, over: o.over, end: o.end, placed: o.placed ?? g.placed });
  // Do not derive() here: traffic and pollution carry month-to-month memory, so re-deriving would add an extra diffusion step.
  g.rand.state = o.rs; return g;
}
// Enumerate the currently legal build/tax actions. Pure helper: same rules, no outcome change.
export function legalActions(g) {
  const out = [];
  for (let v = 0; v <= 20; v++) if (legal(g, { type: 'tax', v })) out.push({ type: 'tax', v });
  for (const tool of Object.keys(TOOLS)) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const a = { type: 'build', tool, x, y };
    if (legal(g, a)) out.push(a);
  }
  return out;
}
// Small environment facade with the same contract in Node and the browser page.
export function makeEnv(seed = 1, opts = {}) {
  let g = newGame(seed, opts);
  return {
    reset(s = seed) { g = newGame(s, opts); return observe(g); },
    legalActions() { return legalActions(g); },
    step(a) { step(g, a); return { obs: observe(g), hash: hash(g) }; },
    status() { return { done: g.over, end: g.end || null, month: g.month, pop: g.pop, funds: g.funds, hash: hash(g), result: g.over ? resultOf(g) : null }; },
    get game() { return g; },
  };
}

export function hash(g) {
  let a = 2166136261 >>> 0;
  const mix = (v) => { a ^= v & 0xff; a = Math.imul(a, 16777619) >>> 0; a ^= (v >>> 8) & 0xff; a = Math.imul(a, 16777619) >>> 0; };
  mix(g.month); mix(g.funds | 0); mix(g.tax); mix(g.rand.state); mix(g.rand.state >>> 16);
  for (let i = 0; i < N; i++) { mix(g.t[i] | (g.lvl[i] << 4)); mix(g.pol[i] | 0); }
  return a.toString(16).padStart(8, '0');
}
export function playEpisode(seed, policy, opts = {}) {
  const g = newGame(seed, opts);
  while (!g.over) { if (policy) policy(g); step(g); }
  return g;
}
