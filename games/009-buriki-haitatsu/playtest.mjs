// playtest.mjs — deterministic bots for 「ブリキの配達便」.
import assert from 'node:assert/strict';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createGame, step, drainEvents, installState, snapshot, SESSION_SECONDS,
  makeCompetentBot, makeNoviceBot, upcomingRequests, distanceForTurns, turnsForDistance, TABLE,
} from './game-core.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dt = 1 / 60;
function runSession(seed, inputFn, collect = false) {
  const g = createGame(seed);
  const events = [];
  const frames = Math.ceil((SESSION_SECONDS + 4) / dt);
  for (let i = 0; i < frames && !g.over; i++) {
    step(g, inputFn(g), dt);
    if (collect) events.push(...drainEvents(g)); else drainEvents(g);
  }
  return { g, events, snap: snapshot(g) };
}
let checks = 0;
const ok = name => { checks++; console.log('  ✓ ' + name); };
console.log('playtest: ブリキの配達便');

const compRows = [];
for (let seed = 1; seed <= 12; seed++) {
  const { g, events } = runSession(seed, makeCompetentBot(), true);
  compRows.push({ seed, deliveries: g.deliveries, perfects: g.perfects, falls: g.falls, bumps: g.bumps, score: g.score });
  assert.ok(g.over, `seed ${seed} finished`);
  assert.ok(events.some(e => e.type === 'release'), `seed ${seed} released`);
}
const compAvg = compRows.reduce((a, r) => a + r.deliveries, 0) / compRows.length;
assert.ok(compRows.every(r => r.deliveries > 0), JSON.stringify(compRows));
assert.ok(compAvg >= 3, `competent average ${compAvg}`);
ok(`上手いbot: 平均${compAvg.toFixed(1)}件（${Math.min(...compRows.map(r => r.deliveries))}〜${Math.max(...compRows.map(r => r.deliveries))}件）`);

const noviceRows = [];
for (let seed = 1; seed <= 10; seed++) {
  const { g } = runSession(seed, makeNoviceBot(seed));
  noviceRows.push({ seed, deliveries: g.deliveries, falls: g.falls, bumps: g.bumps, score: g.score });
  assert.ok(g.over, `novice seed ${seed} finished`);
}
const noviceAvg = noviceRows.reduce((a, r) => a + r.deliveries, 0) / noviceRows.length;
ok(`初心者bot: 平均${noviceAvg.toFixed(1)}件、遅れ舵・巻きすぎ傾向`);

// Convex spring: top turns are worth more distance, and inversion is close.
{
  const a = distanceForTurns(4) - distanceForTurns(2);
  const b = distanceForTurns(2) - distanceForTurns(0);
  assert.ok(a > b * 1.5, `convex ${a} vs ${b}`);
  assert.ok(Math.abs(turnsForDistance(distanceForTurns(5.2)) - 5.2) < 0.03);
}
ok('ゼンマイ距離は凸カーブ、距離→巻き数の逆算が一致');

// Overwind path is reachable and costs three seconds.
{
  const g = createGame(9); step(g, { start: true }, dt); drainEvents(g);
  const ev = [];
  for (let i = 0; i < 60 * 3.2 && !ev.some(e => e.type === 'overwind'); i++) { step(g, { wind: true }, dt); ev.push(...drainEvents(g)); }
  assert.ok(ev.some(e => e.type === 'overwind'), 'overwind event');
  assert.ok(g.timeLeft < SESSION_SECONDS - 2.9, `time penalty ${g.timeLeft}`);
  assert.equal(g.mode, 'running');
}
ok('巻きすぎ: 0.35秒の猶予を超えると滑って3秒ロス');

// Fall path is reachable: drive full power near the edge.
{
  const g = createGame(4); step(g, { start: true }, dt); drainEvents(g);
  g.x = TABLE.x - 0.4; g.z = -0.5; g.heading = Math.PI / 2;
  const ev = [];
  for (let i = 0; i < 60 * 5 && !ev.some(e => e.type === 'fall'); i++) {
    if (g.mode === 'stopped') step(g, { wind: true }, dt);
    else if (g.mode === 'winding') step(g, { wind: g.windTurns < 7.5 }, dt);
    else step(g, { wind: false, steer: 0 }, dt);
    ev.push(...drainEvents(g));
  }
  assert.ok(ev.some(e => e.type === 'fall'), 'fall event');
  assert.equal(g.falls, 1);
}
ok('落下: テーブル端で「落っこちた…」になり、最後の停止点へ戻る');

// Deterministic replay and QA states.
{
  const a = createGame(7), b = createGame(7), bot = makeCompetentBot();
  for (let i = 0; i < 60 * 20; i++) { const inp = bot(a); step(a, inp, dt); step(b, inp, dt); drainEvents(a); drainEvents(b); }
  assert.deepEqual(snapshot(a), snapshot(b));
  for (const st of ['title', 'play', 'winding', 'deliver', 'fall', 'result']) {
    const g = createGame(4); installState(g, st); const s = snapshot(g);
    if (st === 'winding') assert.ok(s.windTurns > 4);
    if (st === 'deliver') assert.ok(s.deliveries >= 1);
    if (st === 'fall') assert.equal(s.mode, 'falling');
    if (st === 'result') assert.equal(s.phase, 'result');
  }
}
ok('同じseedと入力で同じ状態、QA状態は実コアの局面');

// Sakurai specs.md 102: a slow toy teeters on the edge instead of falling.
{
  const g = createGame(4); step(g, { start: true }, dt); drainEvents(g);
  g.x = TABLE.x - 0.05; g.z = -0.5; g.heading = Math.PI / 2;
  g.mode = 'running'; g.initialTurns = 0.4; g.totalDistance = g.springDistance = 0.3;
  const ev = [];
  for (let i = 0; i < 60 * 2 && g.mode === 'running'; i++) { step(g, { wind: false, steer: 0 }, dt); ev.push(...drainEvents(g)); }
  assert.ok(ev.some(e => e.type === 'teeter'), 'teeter event');
  assert.equal(g.falls, 0); assert.equal(g.mode, 'stopped');
  assert.ok(Math.abs(g.x) <= TABLE.x);
}
ok('崖際: 遅いトラックは縁で「ヒヤッ！」と止まり、落ちない');

// Sakurai gameplay.md 006/236: a longer wind pays more, a clean streak grows, a fall resets it.
{
  const g = createGame(2); installState(g, 'play');
  const req = () => upcomingRequests(g)[0];
  const deliverWith = turns => { g.initialTurns = turns; g.mode = 'running'; g.x = req().tx; g.z = req().tz; g.springDistance = 0; step(g, {}, dt); return g.lastGain; };
  const a = deliverWith(1), b = deliverWith(5), c = deliverWith(7.8);
  assert.ok(b > a && c > b + 80, `gains ${a} ${b} ${c}`);
  assert.equal(g.streak, 3);
  g.x = TABLE.x + 0.3; g.mode = 'running'; g.springDistance = 2; step(g, {}, dt);
  assert.equal(g.streak, 0);
}
ok('リスクと報酬: 巻くほど点が増え、ギリギリ巻きは+80、連続は落ちるとリセット');

const report = { competent: compRows, novice: noviceRows, summary: { compAvg, noviceAvg } };
await mkdir(path.join(here, 'qa'), { recursive: true });
await writeFile(path.join(here, 'qa', 'playtest-report.json'), JSON.stringify(report, null, 2));
console.log(`playtest passed: ${checks} checks`);
