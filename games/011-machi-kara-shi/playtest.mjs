// playtest.mjs — deterministic 24-seed simulation verification for 「町から市へ」.
import { writeFileSync, mkdirSync } from 'node:fs';
import { playEpisode, resultOf, hash, save, restore, makeEnv, legalActions } from './game-core.js';
import { informed, randomPolicy, idlePolicy, makePlanner, MISCONCEPTIONS, monoToolPolicy } from './agents.mjs';

const seeds = Array.from({ length: 24 }, (_, i) => i + 1);
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
function run(mk, opts = {}) {
  return seeds.map((seed) => {
    const g = playEpisode(seed, mk(seed), opts);
    const bad = [];
    for (const [k, v] of Object.entries({ pop: g.pop, funds: g.funds, approval: g.approval, powerCap: g.power.cap, powerNeed: g.power.need })) {
      if (!Number.isFinite(v)) bad.push(k);
    }
    for (const [name, arr] of Object.entries({ pol: g.pol, lv: g.lv, crime: g.crime, traffic: g.traffic })) {
      for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) { bad.push(name + '[' + i + ']'); break; }
    }
    if (g.cityMonth >= 0 && g.popHist[g.cityMonth - 1] < 50000) bad.push('city-before-50000');
    if (g.end === 'bankrupt' && g.funds >= 0) bad.push('bankrupt-with-positive-funds');
    return { seed, ...resultOf(g), funds: g.funds, month: g.month, hash: hash(g), bad };
  });
}
function summarize(rows) {
  return { meanPop: Math.round(mean(rows.map((r) => r.pop))), cities: rows.filter((r) => r.city).length, meanFunds: Math.round(mean(rows.map((r) => r.funds))), ranks: rows.map((r) => r.rank).join(''), bad: rows.flatMap((r) => r.bad.map((b) => r.seed + ':' + b)) };
}
const suites = {};
suites.informed = summarize(run(informed));
suites.random = summarize(run(randomPolicy));
suites.idle = summarize(run(() => idlePolicy()));
for (const [name, rules] of Object.entries(MISCONCEPTIONS)) suites['mis:' + name] = summarize(run((s) => makePlanner(s, rules)));
for (const tool of ['road', 'res', 'ind']) suites['mono:' + tool] = summarize(run(monoToolPolicy(tool)));
suites['abl:noWind'] = summarize(run(informed, { noWind: true }));
suites['abl:noWind+upwind'] = summarize(run((s) => makePlanner(s, MISCONCEPTIONS.upwindIndustry), { noWind: true }));

const hashes = [];
for (let k = 0; k < 3; k++) {
  const g = playEpisode(31, informed(31));
  hashes.push(hash(g));
}
const g0 = playEpisode(32, informed(32));
const restored = restore(save(g0));
const env = makeEnv(7);
const envObs = env.reset(7), envLegal = env.legalActions(), envStep = env.step(null), envStatus = env.status();
const failures = [];
for (const [name, s] of Object.entries(suites)) if (s.bad.length) failures.push(`${name} NaN/rule ${s.bad.slice(0, 4).join(',')}`);
if (suites.informed.meanPop < 43000) failures.push('informed mean population regression');
if (suites.informed.cities < 8) failures.push('informed city count regression');
if (suites['mis:upwindIndustry'].meanPop > suites.informed.meanPop * 0.7) failures.push('K1 upwind misconception too strong');
if (suites['mis:powerLate'].meanPop > suites.informed.meanPop * 0.55) failures.push('K3 powerLate misconception too strong');
if (suites['mis:highTax'].meanPop > 1000) failures.push('K4 highTax misconception too strong');
if (suites['mis:onlyHouses'].meanPop > 5000) failures.push('K5 onlyHouses misconception too strong');
if (suites.random.cities > 0 || suites.idle.cities > 0) failures.push('random or idle reached city');
for (const tool of ['road', 'res', 'ind']) if (suites['mono:' + tool].cities / 24 >= 0.1) failures.push('mono ' + tool + ' reaches city');
if (new Set(hashes).size !== 1) failures.push('same seed/actions hash changed across 3 runs');
if (hash(restored) !== hash(g0)) failures.push('save/restore hash mismatch');
if (!envObs || envLegal.length < 100 || !envStep.hash || !envStatus.hash) failures.push('Node env API broken');
if (!Array.isArray(legalActions(makeEnv(8).game)) || legalActions(makeEnv(8).game).length < 100) failures.push('legalActions broken');

const report = {
  generated: new Date().toISOString(), seeds: [1, 24], suites,
  determinism: { hashes, unique: new Set(hashes).size, saveRestore: hash(restored) === hash(g0) },
  env: { legalActions: envLegal.length, hash: envStatus.hash },
  failures,
};
mkdirSync('qa', { recursive: true });
writeFileSync('qa/playtest-report.json', JSON.stringify(report, null, 2));
console.log('playtest suites');
for (const [k, v] of Object.entries(suites)) console.log(k.padEnd(22), 'pop', String(v.meanPop).padStart(6), 'city', `${v.cities}/24`, 'funds', v.meanFunds);
console.log('determinism', report.determinism, 'env legal', envLegal.length);
if (failures.length) { console.error('PLAYTEST FAIL: ' + failures.join('; ')); process.exit(1); }
console.log('PLAYTEST PASSED');
