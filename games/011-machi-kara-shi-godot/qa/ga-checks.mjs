// qa/ga-checks.mjs — the six Game-Anything-style verification checks for the Godot version.
// Checks 4-6 (dominance, rule ground truth, reproducible and learnable) come from the GDScript core run headless
// (project/tools/verify_port.gd -> qa/port-report.json); checks 1-3 come from the latest browser evidence run.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path'; import { fileURLToPath } from 'node:url';

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const evidenceRoot = path.join(dir, 'qa', 'evidence');
const rows = [];
function row(id, name, pass, summary, details = {}) { rows.push({ id, name, status: pass ? 'PASS' : 'FAIL', summary, details }); console.log(`${pass ? 'PASS' : 'FAIL'}  ${id} ${name}: ${summary}`); }
const port = JSON.parse(readFileSync(path.join(dir, 'qa', 'port-report.json'), 'utf8')), ga = port.ga || {};
const pct = (v) => (v * 100).toFixed(1) + '%';
const D = ga.dominance || {}, G = ga.groundTruth || {}, M = ga.mastery || {}, R = ga.reproducible || {};
row(4, '一つだけでは勝てない', !!D.pass, `mono road/res/ind city ${(D.mono || []).map((m) => pct(m.city)).join('/')}, idle ${pct(D.idleCity || 0)}`, D);
const knowledge = JSON.parse(readFileSync(path.join(dir, 'design', 'knowledge.json'), 'utf8'));
const kbad = (knowledge.rules || knowledge.K || []).filter((r) => !/https?:\/\//.test((r.sources || [r.source || '']).join(' '))).map((r) => r.id);
row(5, '都市ルールが効く', !!G.pass && kbad.length === 0, `mis ${(G.mis || []).map((r) => r.name + ':' + r.popRatio.toFixed(2) + '/' + r.cityGap.toFixed(2)).join(' ')}; wind gap ${Math.round(G.normalGap)}→${Math.round(G.noWindGap)} (${pct(G.windChange || 0)})`, { ...G, knowledgeBad: kbad });
const portOk = port.fails?.length === 0 && port.episode_mismatch === 0 && !port.quick;
row(6, '再現できて学習できる', !!R.pass && !!M.pass && portOk, `hash ${new Set(R.hashes || []).size === 1}, saveRestore ${R.saveRestore}, legal=${R.legal}; held means ${(M.means || []).map((v) => Math.round(v)).join(' < ')}, CI u-r [${(M.ciUR || []).map((v) => Math.round(v)).join(',')}] i-u [${(M.ciIU || []).map((v) => Math.round(v)).join(',')}]; JS との一致 ${port.episodes} エピソード mismatch ${port.episode_mismatch}`, { ...R, ...M, port: { episodes: port.episodes, mismatch: port.episode_mismatch, maps: port.maps, mapMismatch: port.map_mismatch } });
function latestEvidence() {
  const runs = readdirSync(evidenceRoot, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name.startsWith('run-')).map((e) => e.name).sort();
  if (!runs.length) return null;
  const run = runs.at(-1), file = path.join(evidenceRoot, run, 'evidence.json');
  return existsSync(file) ? { run, dir: path.join(evidenceRoot, run), data: JSON.parse(readFileSync(file, 'utf8')) } : null;
}
const ev = latestEvidence();
if (!ev) {
  row(1, '開いて遊べる', false, 'qa/evidence がない'); row(2, '文字なしでも分かる', false, 'qa/evidence がない'); row(3, '画風どおりきれい', false, 'qa/evidence がない');
} else {
  const E = ev.data, capturesOk = E.captures?.length >= 28 && E.captures.every((c) => c.pixel.ok && c.layout.ok && c.bytes <= 200000);
  const Dk = E.inputDesktop || {}, Mo = E.inputPhone || {};
  const playsPass = E.errors?.length === 0 && !E.fatal && capturesOk && Dk.enterToPlay && Mo.tapStart && Dk.tapPreviewTap && Mo.tapPreviewTap && Dk.retry;
  row(1, '開いて遊べる', !!playsPass, `errors=${E.errors?.length ?? '?'}, captures=${E.captures?.length ?? 0}, Enter=${Dk.enterToPlay}, tap=${Mo.tapStart}, build mouse/touch=${Dk.tapPreviewTap}/${Mo.tapPreviewTap}, retry ${Dk.retryMs} ms`, { errors: E.errors, evidenceRun: ev.run });
  const nt = E.notext || {}, actionText = (nt.actions || []).map((a) => `${a.name}:${a.share.toFixed(3)}`).join(' ');
  row(2, '文字なしでも分かる', !!nt.ok, `marks=${(nt.marks || []).length}, actions ${actionText}, resultDiff=${(nt.resultDiff || 0).toFixed(3)}`, nt);
  const jpgs = readdirSync(ev.dir).filter((f) => f.endsWith('.jpg')).map((f) => path.join(ev.dir, f));
  const glowOut = path.join(dir, 'qa', 'glow-report.json');
  const gr = spawnSync(process.env.PYTHON || 'python3', ['qa/glow_metric.py', '--strict', '--json', 'qa/glow-report.json', ...jpgs.map((f) => path.relative(dir, f))], { encoding: 'utf8', cwd: dir });
  let glowPass = gr.status === 0, glow = null;
  try { glow = JSON.parse(readFileSync(glowOut, 'utf8')); glowPass = glowPass && glow.results.every((r) => r.pass); } catch { glowPass = false; }
  const palMin = Math.min(...(E.captures || []).filter((c) => c.state !== 'title').map((c) => c.palette?.share ?? 0));
  row(3, '画風どおりきれい', jpgs.length >= 28 && palMin >= 0.8 && glowPass, `JPEG=${jpgs.length}, palette min ${(palMin * 100).toFixed(1)}%, glow ${glowPass ? 'PASS' : 'FAIL'}`, { paletteMin: palMin, glow: glow?.results?.map((r) => ({ file: path.basename(r.file), pass: r.pass, neon: r.neon_share, halo: r.halo })) });
}
rows.sort((a, b) => a.id - b.id);
writeFileSync(path.join(dir, 'qa', 'verification.json'), JSON.stringify({ generated: new Date().toISOString(), method: 'Game-Anything-inspired six checks, re-implemented locally (Godot version: checks 4-6 on the GDScript core)', rows }, null, 2));
const bad = rows.filter((r) => r.status !== 'PASS');
console.log(`verification: ${rows.length - bad.length}/${rows.length} PASS`);
if (bad.length) process.exit(1);
