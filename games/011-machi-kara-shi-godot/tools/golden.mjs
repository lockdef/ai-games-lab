// tools/golden.mjs — reference numbers from the three.js build's simulation (the oracle for the GDScript port).
// Imports ../../011-machi-kara-shi/game-core.js and agents.mjs read-only, plays every playtest suite on 24 seeds and
// writes, per episode, a SHA-256 over the full simulation state after month 0 and after every month (float32 maps by
// their bits, doubles by their 64-bit pattern). project/tools/verify_port.gd builds the same byte stream in GDScript.
// Usage: node tools/golden.mjs [--trace suite seed]   (--trace prints one digest per month for one episode)
import { createHash } from 'node:crypto';
import { writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const JS = path.resolve(HERE, '..', '..', '011-machi-kara-shi');
const core = await import(path.join(JS, 'game-core.js'));
const agents = await import(path.join(JS, 'agents.mjs'));
const { N, newGame, step, hash, resultOf, legalActions, makeEnv, save, restore } = core;
const { informed, randomPolicy, idlePolicy, makePlanner, MISCONCEPTIONS, monoToolPolicy } = agents;

const PROBLEM_KEYS = ['pollution', 'crime', 'traffic', 'tax', 'jobs', 'power', 'housing'];
// Strict state: the byte layout must match verify_port.gd exactly (little endian).
export function stateBytes(g) {
  const size = 4 + 8 + 4 + 4 + 8 * 3 + 8 * 3 + 8 + 4 + 1 + 8 * 2 + 8 * 2 + 8 * 3 + N * 5 + N * 8 + N * 4 * 5 + 1 + 9 * 7;
  const dv = new DataView(new ArrayBuffer(size)); let o = 0;
  const i32 = (v) => { dv.setInt32(o, v, true); o += 4; }, u32 = (v) => { dv.setUint32(o, v >>> 0, true); o += 4; };
  const f64 = (v) => { dv.setFloat64(o, v, true); o += 8; }, u8 = (v) => { dv.setUint8(o, v); o += 1; };
  const f32 = (v) => { dv.setFloat32(o, v, true); o += 4; };
  i32(g.month); f64(g.funds); i32(g.tax); u32(g.rand.state);
  f64(g.valve.r); f64(g.valve.c); f64(g.valve.i);
  f64(g.pop); f64(g.jobs.c); f64(g.jobs.i);
  f64(g.approval); i32(g.cityMonth); u8(g.over ? 1 : 0);
  f64(g.power.cap); f64(g.power.need); f64(g.centre[0]); f64(g.centre[1]);
  f64(g.year.income); f64(g.year.upkeep); f64(g.year.build);
  for (const a of [g.base, g.t, g.lvl, g.powered, g.access]) for (let i = 0; i < N; i++) u8(a[i]);
  for (const a of [g.anchor, g.trip]) for (let i = 0; i < N; i++) i32(a[i]);
  for (const a of [g.pol, g.lv, g.crime, g.traffic, g.police]) for (let i = 0; i < N; i++) f32(a[i]);
  u8(g.problems.length);
  for (const p of g.problems) { u8(PROBLEM_KEYS.indexOf(p.k)); f64(p.v); }
  return new Uint8Array(dv.buffer, 0, o);
}

function episode(seed, policy, opts = {}, trace = null) {
  const g = newGame(seed, opts), h = createHash('sha256');
  const feed = () => { const b = stateBytes(g); h.update(b); if (trace) trace.push(createHash('sha256').update(b).digest('hex').slice(0, 16)); };
  feed();
  while (!g.over) { if (policy) policy(g); step(g); feed(); }
  const r = resultOf(g);
  return { seed, digest: h.digest('hex'), hash: hash(g), month: g.month, pop: g.pop, funds: g.funds, approval: g.approval, cityMonth: g.cityMonth, end: g.end || null, rank: r.rank };
}

// The suites of playtest.mjs, in the same order.
const SUITES = [
  ['informed', (s) => informed(s), {}],
  ['random', (s) => randomPolicy(s), {}],
  ['idle', () => idlePolicy(), {}],
  ...Object.entries(MISCONCEPTIONS).map(([k, rules]) => ['mis:' + k, (s) => makePlanner(s, rules), {}]),
  ...['road', 'res', 'ind'].map((tool) => ['mono:' + tool, (s) => monoToolPolicy(tool)(s), {}]),
  ['abl:noWind', (s) => informed(s), { noWind: true }],
  ['abl:noWind+upwind', (s) => makePlanner(s, MISCONCEPTIONS.upwindIndustry), { noWind: true }],
];
const seeds = Array.from({ length: 24 }, (_, i) => i + 1);

if (process.argv[2] === '--trace') {
  const [, , , name, seedS] = process.argv; const su = SUITES.find((s) => s[0] === name); const seed = +seedS;
  const tr = []; const r = episode(seed, su[1](seed), su[2], tr);
  console.log(JSON.stringify({ ...r, trace: tr }));
  process.exit(0);
}

const t0 = Date.now();
const suites = {};
for (const [name, mk, opts] of SUITES) suites[name] = seeds.map((s) => episode(s, mk(s), opts));

// Maps for many seeds, including the large seeds that 「別の町」 produces ((seed*48271+97) % 2147483646 + 1 from 7).
const mapSeeds = Array.from({ length: 300 }, (_, i) => i + 1);
let s = 7; for (let k = 0; k < 60; k++) { s = (s * 48271 + 97) % 2147483646 + 1; mapSeeds.push(s); }
mapSeeds.push(4294967295, 2147483647, 123456789);
const maps = mapSeeds.map((seed) => ({ seed, digest: createHash('sha256').update(stateBytes(newGame(seed))).digest('hex'), edgeRoad: newGame(seed).edgeRoad }));

// Math.hypot on the kinds of arguments the core and the bots use (integers and centre offsets), bit patterns as hex.
const hyp = [];
const r = core.rng(99991);
for (let k = 0; k < 4000; k++) {
  const a = k < 2209 ? (k % 47) - 23 : (r() - 0.5) * 48, b = k < 2209 ? Math.floor(k / 47) - 23 : (r() - 0.5) * 48;
  const dv = new DataView(new ArrayBuffer(24)); dv.setFloat64(0, a, true); dv.setFloat64(8, b, true); dv.setFloat64(16, Math.hypot(a, b), true);
  hyp.push(Buffer.from(dv.buffer).toString('hex'));
}
const sinv = [];
for (const seed of mapSeeds.slice(0, 40)) for (let x = 0; x < 24; x++) { const dv = new DataView(new ArrayBuffer(16)); dv.setFloat64(0, x * 0.45 + seed, true); dv.setFloat64(8, Math.sin(x * 0.45 + seed), true); sinv.push(Buffer.from(dv.buffer).toString('hex')); }

// Same seed and actions three times, and save -> restore (playtest.mjs determinism block).
const det = [0, 1, 2].map(() => episode(31, informed(31)).hash);
const g0 = core.playEpisode(32, informed(32));
const env = makeEnv(7);
const golden = {
  source: 'games/011-machi-kara-shi/game-core.js + agents.mjs (three.js build, published visual2)',
  generated: new Date().toISOString(), node: process.version, seeds: [1, 24], suites, maps, hypot: hyp, sin: sinv,
  determinism: { seed31: det, seed32hash: hash(g0), seed32restored: hash(restore(save(g0))) },
  env: { seed7legal: env.legalActions().length, seed8legal: legalActions(makeEnv(8).game).length, seed7step: env.step(null).hash },
  ms: Date.now() - t0,
};
mkdirSync(path.join(HERE, 'golden'), { recursive: true });
writeFileSync(path.join(HERE, 'golden', 'port-golden.json'), JSON.stringify(golden));
const sum = (k) => Object.fromEntries(Object.entries(suites).map(([n, rows]) => [n, k(rows)]));
console.log('golden written', golden.ms, 'ms');
console.log(JSON.stringify(sum((rows) => ({ meanPop: Math.round(rows.reduce((a, b) => a + b.pop, 0) / rows.length), cities: rows.filter((x) => x.cityMonth >= 0).length }))));
