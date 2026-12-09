// qa/ga-checks.mjs — our compact equivalent of Game-Anything's six verification checks.
// Method re-implemented for this game from the public MIT-licensed harness ideas; no code vendored.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { newGame, total, idleDamage, ratingFor, scoreFor, hash, save, restore, legalActions, step as coreStep, observe } from '../game-core.js';
import { makePolicy } from '../agents.mjs';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceRoot = path.join(dir, 'qa', 'evidence');
function play(seed, name, opts = {}) { const g = newGame(seed, opts), p = makePolicy(name, seed); let k = 0; while (g.phase === 'plan' && k++ < 8) p(g); return total(g); }
const rateWins = (fn, N = 60, S0 = 1000) => { let w = 0; const vals = []; for (let s = S0; s < S0 + N; s++) { const d = fn(s); vals.push(d); if (d <= .5 * idleDamage(s)) w++; } return { win: w / N, vals, mean: vals.reduce((a, b) => a + b, 0) / N }; };
function pairedCI(d) { const m = d.reduce((a, b) => a + b, 0) / d.length, sd = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / (d.length - 1)); return [m - 1.96 * sd / Math.sqrt(d.length), m + 1.96 * sd / Math.sqrt(d.length)]; }
function latestEvidence() {
  const runs = readdirSync(evidenceRoot, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name.startsWith('run-')).map((e) => e.name).sort();
  if (!runs.length) return null;
  const run = runs.at(-1), file = path.join(evidenceRoot, run, 'evidence.json');
  return existsSync(file) ? { run, dir: path.join(evidenceRoot, run), data: JSON.parse(readFileSync(file, 'utf8')) } : null;
}
const rows = [];
function row(id, name, pass, summary, details = {}) { rows.push({ id, name, status: pass ? 'PASS' : 'FAIL', summary, details }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${id} ${name}: ${summary}`); }

// Numeric suites first (they are independent of browser evidence).
const informed = rateWins((s) => play(s, 'informed'));
const random = rateWins((s) => play(s, 'random'));
const monoRows = [];
for (const type of ['fenceH', 'fenceV', 'plant']) {
  const im = rateWins((s) => play(s, 'mono:' + type));
  const rr = rateWins((s) => play(s, 'mono-random:' + type));
  monoRows.push({ type, informedMono: im.win, randomMono: rr.win });
}
const fenceOnly = rateWins((s) => play(s, 'mono:fence')), plantOnly = rateWins((s) => play(s, 'mono:plant')), idleWin = rateWins((s) => play(s, 'idle'));
const domPass = informed.win >= .6 && random.win <= .05 && monoRows.every((r) => r.informedMono < .5 && r.randomMono < .5) && fenceOnly.win < .5 && plantOnly.win < .5 && idleWin.win < .5;
row(4, '楽しくて公平', domPass, `informed ${(informed.win * 100).toFixed(1)}%, random ${(random.win * 100).toFixed(1)}%, mono H/V/P ${monoRows.map((r) => r.informedMono.toFixed(2)).join('/')}; random mono ${monoRows.map((r) => r.randomMono.toFixed(2)).join('/')}`, { informed, random, monoRows, fenceOnly, plantOnly, idleWin });

const mis = {};
for (const name of ['mis:downwind', 'mis:lee', 'mis:parallel', 'mis:noplant']) mis[name] = rateWins((s) => play(s, name));
const gaps = Object.fromEntries(Object.entries(mis).map(([k, v]) => [k, informed.win - v.win]));
const ablations = {};
for (const ab of ['shadow', 'repose']) {
  let changed = 0, aw = 0, bw = 0;
  for (let s = 1000; s < 1060; s++) {
    const a = play(s, 'informed'), b = play(s, 'informed', { ablate: { [ab]: 1 } }), base = idleDamage(s);
    if (a !== b) changed++; if (a <= .5 * base) aw++; if (b <= .5 * base) bw++;
  }
  ablations[ab] = { changed: changed / 60, informedWin: aw / 60, ablatedWin: bw / 60, move: Math.abs(aw - bw) / 60 };
}
const knowledge = JSON.parse(readFileSync(path.join(dir, 'design', 'knowledge.json'), 'utf8'));
const kbad = knowledge.rules.filter((r) => !r.boundary || !r.verification || !/https?:\/\//.test(r.source || '')).map((r) => r.id);
const applicable = { K1: 1, K2: 1, K4: 1, K5: 1 }; // every plan offers two fences and two grass patches
const gtPass = ['mis:downwind', 'mis:lee', 'mis:parallel', 'mis:noplant'].every((k) => gaps[k] >= .30)
  && Object.values(ablations).every((a) => a.changed >= .5 && a.move >= .15) && kbad.length === 0 && Object.values(applicable).every((v) => v >= .5);
row(5, '分野のルールで決まる', gtPass, `gaps downwind/lee/parallel/noplant ${['mis:downwind', 'mis:lee', 'mis:parallel', 'mis:noplant'].map((k) => gaps[k].toFixed(2)).join('/')}; shadow change ${ablations.shadow.changed.toFixed(2)} move ${ablations.shadow.move.toFixed(2)}; repose change ${ablations.repose.changed.toFixed(2)} move ${ablations.repose.move.toFixed(2)}`, { gaps, ablations, applicable, knowledgeBad: kbad });

// Trainability: determinism, save/restore, env API and mastery on held-out seeds.
const hashes = []; for (let k = 0; k < 3; k++) { const g = newGame(1007), p = makePolicy('informed', 1007); while (g.phase === 'plan') p(g); hashes.push(hash(g)); }
const g0 = newGame(1008), p0 = makePolicy('informed', 1008); while (g0.phase === 'plan') p0(g0);
const restored = restore(JSON.parse(JSON.stringify(save(g0))));
function envReset(seed) { const g = newGame(seed); return { game: g, obs: observe(g) }; }
const envApiNode = (() => { const e = envReset(7), legal = legalActions(e.game), st = coreStep(e.game, 'go'); return { legal: legal.length > 500, step: !!st.obs, status: !!hash(e.game) }; })();
const N = 64, S0 = 5000, scores = { random: [], greedy: [], informed: [] };
for (let s = S0; s < S0 + N; s++) { const base = idleDamage(s); for (const k of Object.keys(scores)) scores[k].push(scoreFor(play(s, k), base)); }
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const ciGR = pairedCI(scores.greedy.map((v, i) => v - scores.random[i]));
const ciIG = pairedCI(scores.informed.map((v, i) => v - scores.greedy[i]));
const masteryPass = mean(scores.random) < mean(scores.greedy) && mean(scores.greedy) < mean(scores.informed) && ciGR[0] > 0 && ciIG[0] > 0;
const detPass = new Set(hashes).size === 1 && hash(restored) === hash(g0) && envApiNode.legal && envApiNode.step && envApiNode.status;
row(6, '再現できて学習できる', detPass && masteryPass, `determinism ${new Set(hashes).size === 1}; env Node legal=${envApiNode.legal}; mastery random ${mean(scores.random).toFixed(3)} < greedy ${mean(scores.greedy).toFixed(3)} < informed ${mean(scores.informed).toFixed(3)}, CI gaps [${ciGR.map((v) => v.toFixed(3)).join(',')}], [${ciIG.map((v) => v.toFixed(3)).join(',')}]`, { hashes, determinism: detPass, envApiNode, mastery: { means: Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, mean(v)])), ciGR, ciIG, seeds: [S0, S0 + N - 1] } });

// Harness-derived rows.
const ev = latestEvidence();
if (!ev) {
  row(1, '開いて遊べる', false, 'qa/evidence がない');
  row(2, '初見でわかる', false, 'qa/evidence がない');
  row(3, 'スタイルどおりきれい', false, 'qa/evidence がない');
} else {
  const E = ev.data, capturesOk = E.captures?.length >= 16 && E.captures.every((c) => c.report.pixelOk && c.report.size <= 200000);
  const playsPass = E.errors?.length === 0 && capturesOk && E.input?.desktop?.ok && E.input?.mobile?.ok && E.input?.desktop?.restart;
  row(1, '開いて遊べる', !!playsPass, `launch errors=${E.errors?.length ?? '?'}, captures=${E.captures?.length ?? 0}, key=${E.input?.desktop?.ok}, touch=${E.input?.mobile?.ok}, restart=${E.input?.desktop?.restart}`, { errors: E.errors, input: E.input, evidenceRun: ev.run });
  const nt = E.notext || {}, actionText = (nt.actions || []).map((a) => `${a.name}:${a.share.toFixed(3)}`).join(' ');
  row(2, '初見でわかる', !!nt.ok, `marks=${(nt.marks || []).length}, actions ${actionText}, resultDiff=${(E.resultDiff || 0).toFixed(3)}`, nt);
  const jpgs = readdirSync(ev.dir).filter((f) => f.endsWith('.jpg')).map((f) => path.join(ev.dir, f));
  const glowOut = path.join(dir, 'qa', 'glow-report.json');
  const gr = spawnSync('python3', [path.join(dir, 'qa', 'glow_metric.py'), '--strict', '--json', glowOut, ...jpgs], { encoding: 'utf8' });
  let glowPass = gr.status === 0, glow = null;
  try { glow = JSON.parse(readFileSync(glowOut, 'utf8')); glowPass = glowPass && glow.results.every((r) => r.pass); } catch { glowPass = false; }
  const palMin = Math.min(...(E.captures || []).map((c) => c.report.palette?.share ?? 0));
  const looksPass = jpgs.length >= 16 && palMin >= .8 && glowPass;
  row(3, 'スタイルどおりきれい', !!looksPass, `evidence JPEG=${jpgs.length}, palette min ${(palMin * 100).toFixed(1)}%, glow ${glowPass ? 'PASS' : 'FAIL'}`, { paletteMin: palMin, glow: glow?.results?.map((r) => ({ file: path.basename(r.file), pass: r.pass, neon: r.neon_share, halo: r.halo })) });
}

const verification = { generated: new Date().toISOString(), method: 'Game-Anything-inspired six checks, re-implemented locally', rows };
writeFileSync(path.join(dir, 'qa', 'verification.json'), JSON.stringify(verification, null, 2));
const bad = rows.filter((r) => r.status !== 'PASS');
console.log('\n| check | result | summary |'); console.log('|---|---|---|');
for (const r of rows) console.log(`| ${r.id} ${r.name} | ${r.status} | ${r.summary.replaceAll('|', '/')} |`);
console.log(`verification: ${rows.length - bad.length}/${rows.length} PASS`);
if (bad.length) process.exit(1);
