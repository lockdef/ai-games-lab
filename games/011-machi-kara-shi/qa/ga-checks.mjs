// qa/ga-checks.mjs — compact local re-implementation of the six Game-Anything-style verification checks.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { newGame, playEpisode, hash, save, restore, legalActions, step as coreStep, observe } from '../game-core.js';
import { informed, randomPolicy, idlePolicy, makePlanner, MISCONCEPTIONS, monoToolPolicy } from '../agents.mjs';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceRoot = path.join(dir, 'qa', 'evidence');
const mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
const cityRate = (gs) => gs.filter((g) => g.cityMonth > 0).length / Math.max(1, gs.length);
function pairedCI(d) { const m = mean(d), sd = Math.sqrt(d.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, d.length - 1)); return [m - 1.96 * sd / Math.sqrt(d.length), m + 1.96 * sd / Math.sqrt(d.length)]; }
function runSeeds(factory, seeds = Array.from({ length: 24 }, (_, i) => i + 1), opts) { return seeds.map((s) => playEpisode(s, factory(s), opts)); }
function latestEvidence() {
  const runs = readdirSync(evidenceRoot, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name.startsWith('run-')).map((e) => e.name).sort();
  if (!runs.length) return null;
  const run = runs.at(-1), file = path.join(evidenceRoot, run, 'evidence.json');
  return existsSync(file) ? { run, dir: path.join(evidenceRoot, run), data: JSON.parse(readFileSync(file, 'utf8')) } : null;
}
const rows = [];
function row(id, name, pass, summary, details = {}) { rows.push({ id, name, status: pass ? 'PASS' : 'FAIL', summary, details }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${id} ${name}: ${summary}`); }

// 4 dominance: single-system and idle policies must not reach 市 in 24 seeds.
const seeds24 = Array.from({ length: 24 }, (_, i) => i + 1);
const informedGames = runSeeds(informed, seeds24);
const informedMean = mean(informedGames.map((g) => g.pop)), informedCity = cityRate(informedGames);
const monoRows = [];
for (const tool of ['road', 'res', 'ind']) {
  const gs = runSeeds(monoToolPolicy(tool), seeds24);
  monoRows.push({ tool, city: cityRate(gs), pop: mean(gs.map((g) => g.pop)) });
}
const idleGames = runSeeds(() => idlePolicy(), seeds24);
const idleCity = cityRate(idleGames);
const domPass = monoRows.every((r) => r.city < .10) && idleCity < .10;
row(4, '一つだけでは勝てない', domPass, `mono road/res/ind city ${monoRows.map((r) => (r.city * 100).toFixed(1) + '%').join('/')}, idle ${(idleCity * 100).toFixed(1)}%`, { monoRows, idleCity });

// 5 ground truth: every misconception is materially worse, and removing wind changes the K1 gap.
const misRows = [];
for (const [name, rules] of Object.entries(MISCONCEPTIONS)) {
  const gs = runSeeds((s) => makePlanner(s, rules), seeds24);
  const rowv = { name, city: cityRate(gs), pop: mean(gs.map((g) => g.pop)), cityGap: informedCity - cityRate(gs), popRatio: mean(gs.map((g) => g.pop)) / informedMean };
  rowv.pass = rowv.cityGap >= .3 || rowv.popRatio <= .7;
  misRows.push(rowv);
}
const upwind = misRows.find((r) => r.name === 'upwindIndustry');
const noWindInformed = runSeeds(informed, seeds24, { noWind: true });
const noWindUpwind = runSeeds((s) => makePlanner(s, MISCONCEPTIONS.upwindIndustry), seeds24, { noWind: true });
const normalGap = informedMean - upwind.pop;
const noWindGap = mean(noWindInformed.map((g) => g.pop)) - mean(noWindUpwind.map((g) => g.pop));
const windChange = Math.abs(normalGap - noWindGap) / Math.max(1, Math.abs(normalGap));
const knowledge = JSON.parse(readFileSync(path.join(dir, 'design', 'knowledge.json'), 'utf8'));
const kbad = (knowledge.rules || knowledge.K || []).filter((r) => !/https?:\/\//.test((r.sources || [r.source || '']).join(' '))).map((r) => r.id);
const gtPass = misRows.every((r) => r.pass) && windChange >= .2 && kbad.length === 0;
row(5, '都市ルールが効く', gtPass, `mis ${misRows.map((r) => r.name + ':' + r.popRatio.toFixed(2) + '/' + r.cityGap.toFixed(2)).join(' ')}; wind gap ${normalGap.toFixed(0)}→${noWindGap.toFixed(0)} (${(windChange * 100).toFixed(1)}%)`, { misRows, normalGap, noWindGap, windChange, knowledgeBad: kbad });

// 6 reproducible and learnable: deterministic hashes, exact save/restore, env API, held-out mastery ordering.
const hashes = [];
for (let k = 0; k < 3; k++) hashes.push(hash(playEpisode(31, informed(31))));
const g0 = playEpisode(32, informed(32));
const restored = restore(save(g0));
const envNode = (() => { const g = newGame(7), obs = observe(g), legal = legalActions(g), r = coreStep(g, legal[0]); return { obs: !!obs, legal: legal.length, step: !!r, hash: !!hash(g), ok: !!obs && legal.length > 100 && !!r && !!hash(g) }; })();
const held = { random: [], upwind: [], informed: [] };
for (let s = 5000; s < 5024; s++) {
  held.random.push(playEpisode(s, randomPolicy(s)).pop);
  held.upwind.push(playEpisode(s, makePlanner(s, MISCONCEPTIONS.upwindIndustry)).pop);
  held.informed.push(playEpisode(s, informed(s)).pop);
}
const ciUR = pairedCI(held.upwind.map((v, i) => v - held.random[i]));
const ciIU = pairedCI(held.informed.map((v, i) => v - held.upwind[i]));
const masteryPass = mean(held.random) < mean(held.upwind) && mean(held.upwind) < mean(held.informed) && ciUR[0] > 0 && ciIU[0] > 0;
const detPass = new Set(hashes).size === 1 && hash(restored) === hash(g0) && envNode.ok;
row(6, '再現できて学習できる', detPass && masteryPass, `hash ${new Set(hashes).size === 1}, saveRestore ${hash(restored) === hash(g0)}, legal=${envNode.legal}; held means ${mean(held.random).toFixed(0)} < ${mean(held.upwind).toFixed(0)} < ${mean(held.informed).toFixed(0)}, CI u-r [${ciUR.map((v) => v.toFixed(0)).join(',')}] i-u [${ciIU.map((v) => v.toFixed(0)).join(',')}]`, { hashes, envNode, held, ciUR, ciIU });

// Evidence-derived rows.
const ev = latestEvidence();
if (!ev) {
  row(1, '開いて遊べる', false, 'qa/evidence がない');
  row(2, '文字なしでも分かる', false, 'qa/evidence がない');
  row(3, '画風どおりきれい', false, 'qa/evidence がない');
} else {
  const E = ev.data, capturesOk = E.captures?.length >= 22 && E.captures.every((c) => c.pixel.ok && c.layout.ok && c.bytes <= 200000);
  const D = E.inputDesktop || {}, M = E.inputPhone || {};
  const playsPass = E.errors?.length === 0 && !E.fatal && capturesOk && D.enterToPlay && M.tapStart && D.tapPreviewTap && M.tapPreviewTap && D.retry;
  row(1, '開いて遊べる', !!playsPass, `errors=${E.errors?.length ?? '?'}, captures=${E.captures?.length ?? 0}, Enter=${D.enterToPlay}, tap=${M.tapStart}, build mouse/touch=${D.tapPreviewTap}/${M.tapPreviewTap}, retry ${D.retryMs} ms`, { errors: E.errors, evidenceRun: ev.run });
  const nt = E.notext || {}, actionText = (nt.actions || []).map((a) => `${a.name}:${a.share.toFixed(3)}`).join(' ');
  row(2, '文字なしでも分かる', !!nt.ok, `marks=${(nt.marks || []).length}, actions ${actionText}, resultDiff=${(nt.resultDiff || 0).toFixed(3)}`, nt);
  const jpgs = readdirSync(ev.dir).filter((f) => f.endsWith('.jpg')).map((f) => path.join(ev.dir, f));
  const glowOut = path.join(dir, 'qa', 'glow-report.json');
  // relative paths only: the report is committed to a public repo (no home paths)
  const gr = spawnSync(process.env.PYTHON || 'python3', ['qa/glow_metric.py', '--strict', '--json', 'qa/glow-report.json', ...jpgs.map((f) => path.relative(dir, f))], { encoding: 'utf8', cwd: dir });
  let glowPass = gr.status === 0, glow = null;
  try { glow = JSON.parse(readFileSync(glowOut, 'utf8')); glowPass = glowPass && glow.results.every((r) => r.pass); } catch { glowPass = false; }
  const palMin = Math.min(...(E.captures || []).filter((c) => c.state !== 'title').map((c) => c.palette?.share ?? 0));
  const looksPass = jpgs.length >= 22 && palMin >= .8 && glowPass;
  row(3, '画風どおりきれい', !!looksPass, `JPEG=${jpgs.length}, palette min ${(palMin * 100).toFixed(1)}%, glow ${glowPass ? 'PASS' : 'FAIL'}`, { paletteMin: palMin, glow: glow?.results?.map((r) => ({ file: path.basename(r.file), pass: r.pass, neon: r.neon_share, halo: r.halo })) });
}

const verification = { generated: new Date().toISOString(), method: 'Game-Anything-inspired six checks, re-implemented locally', rows };
writeFileSync(path.join(dir, 'qa', 'verification.json'), JSON.stringify(verification, null, 2));
const bad = rows.filter((r) => r.status !== 'PASS');
console.log('\n| check | result | summary |'); console.log('|---|---|---|');
for (const r of rows) console.log(`| ${r.id} ${r.name} | ${r.status} | ${r.summary.replaceAll('|', '/')} |`);
console.log(`verification: ${rows.length - bad.length}/${rows.length} PASS`);
if (bad.length) process.exit(1);
