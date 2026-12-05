// playtest.mjs — deterministic headless bots for 「藍摺り夕釣り」.
import assert from 'node:assert/strict';
import { writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createGame, step, drainEvents, installState, snapshot, SPECIES,
  makeCompetentBot, makeNoviceBot, makeRandomBot, makeNibbleStrikeBot,
  SESSION_SECONDS, timeMinutes, isDusk, DUSK_START, DUSK_END,
} from './game-core.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const dt = 1 / 60;
const frames = Math.ceil((SESSION_SECONDS + 1) / dt);
function runEvening(seed, inputFn, collect = false) {
  const g = createGame(seed);
  const events = [];
  for (let i = 0; i < frames && !g.over; i++) {
    step(g, inputFn(g), dt);
    if (collect) events.push(...drainEvents(g));
    else drainEvents(g);
  }
  return { g, events, snap: snapshot(g) };
}
function forceFight(seed = 42, species = 'kurodai') {
  const g = createGame(seed); installState(g, 'fight'); drainEvents(g);
  return g;
}
let checks = 0;
const ok = name => { checks++; console.log('  ✓ ' + name); };
console.log('playtest: 藍摺り夕釣り');

// 1) competent bot: catches a useful evening bag, including dusk-only fish sometimes
const compRows = [];
for (let seed = 1; seed <= 14; seed++) {
  const { g, events } = runEvening(seed, makeCompetentBot(), true);
  const rare = g.catches.filter(c => c.rare).length;
  compRows.push({ seed, count: g.catches.length, points: g.points, rare, empty: g.emptyStrikes, bait: g.baitLost, line: g.lineBreaks, bara: g.bara });
  assert.ok(g.over, `seed ${seed} finished`);
  assert.ok(events.some(e => e.type === 'cast'), `seed ${seed} cast`);
}
const compCounts = compRows.map(r => r.count);
const compAvg = compCounts.reduce((a, b) => a + b, 0) / compCounts.length;
const compRareSeeds = compRows.filter(r => r.rare > 0).length;
assert.ok(compAvg >= 6 && compAvg <= 14, `competent average ${compAvg}`);
assert.ok(compCounts.filter(n => n >= 5 && n <= 15).length >= 11, `competent spread ${compCounts}`);
assert.ok(compRareSeeds >= 4, `rare caught in ${compRareSeeds}/14 seeds`);
ok(`上手いbot: 平均${compAvg.toFixed(1)}尾（${Math.min(...compCounts)}〜${Math.max(...compCounts)}）、夕マヅメ魚あり ${compRareSeeds}/14 seeds`);

const noviceRows = [];
for (let seed = 1; seed <= 14; seed++) {
  const { g } = runEvening(seed, makeNoviceBot());
  noviceRows.push({ seed, count: g.catches.length, points: g.points, bait: g.baitLost, line: g.lineBreaks, bara: g.bara });
  assert.ok(g.over, `novice seed ${seed} finished`);
}
const noviceCounts = noviceRows.map(r => r.count);
const noviceAvg = noviceCounts.reduce((a, b) => a + b, 0) / noviceCounts.length;
assert.ok(noviceAvg >= 1, `novice average ${noviceAvg}`);
ok(`初心者bot: 平均${noviceAvg.toFixed(1)}尾（${Math.min(...noviceCounts)}〜${Math.max(...noviceCounts)}）、0.45秒遅れ・竿あてなし`);

// 3) random bot: mostly blanks or tiny bags
const rndRows = [];
for (let seed = 21; seed <= 34; seed++) {
  const { g } = runEvening(seed, makeRandomBot(seed));
  rndRows.push({ seed, count: g.catches.length, empty: g.emptyStrikes, bait: g.baitLost });
}
const rndAvg = rndRows.reduce((a, r) => a + r.count, 0) / rndRows.length;
assert.ok(rndAvg <= 3.0, `random average ${rndAvg}`);
assert.ok(rndRows.filter(r => r.count <= 3).length >= Math.ceil(rndRows.length * 0.7), `random mostly 0-3: ${rndRows.map(r => r.count)}`);
ok(`無作為bot: 平均${rndAvg.toFixed(1)}尾、多くは0〜3尾（${rndRows.map(r => r.count).join(',')}）`);

// 3) striking at every dip scares fish away (空アワセ)
const dipRows = [];
for (let seed = 51; seed <= 58; seed++) {
  const { g } = runEvening(seed, makeNibbleStrikeBot());
  dipRows.push({ seed, count: g.catches.length, empty: g.emptyStrikes, bait: g.baitLost });
}
const dipEmptyAvg = dipRows.reduce((a, r) => a + r.empty, 0) / dipRows.length;
assert.ok(dipEmptyAvg >= 5, `dip-strike empty average ${dipEmptyAvg}`);
assert.ok(dipRows.reduce((a, r) => a + r.count, 0) <= 10, `dip-strike catches too many: ${JSON.stringify(dipRows)}`);
ok(`ちょんちょんで合わせるbot: 空アワセ 平均${dipEmptyAvg.toFixed(1)}回、釣果は僅少`);

// 4) dusk-only species never appear outside the dusk window
let rareOutside = 0, rareInside = 0, biteRows = 0;
for (let seed = 101; seed <= 124; seed++) {
  const { g, events } = runEvening(seed, makeCompetentBot(), true);
  for (const c of g.catches) {
    const sp = SPECIES.find(s => s.id === c.species);
    if (sp?.duskOnly) {
      const tm = c.biteMinutes ?? (() => { const [hh, mm] = c.time.split(':').map(Number); return hh * 60 + mm; })();
      if (tm < DUSK_START || tm > DUSK_END) rareOutside++;
      else rareInside++;
    }
  }
  for (const e of events) if (e.type === 'bite') biteRows++;
}
assert.equal(rareOutside, 0, 'dusk-only fish outside dusk');
assert.ok(biteRows > 20, 'enough bites observed');
ok(`時合限定: 夕マヅメ外のスズキ系 0件、窓内 ${rareInside}件（bite観測 ${biteRows}件）`);

// 5) tension failure states: hold forever breaks, never reeling throws the hook
{
  const g = forceFight(77);
  const ev = [];
  for (let i = 0; i < 60 * 8 && g.phase === 'fight'; i++) { step(g, { action: true }, dt); ev.push(...drainEvents(g)); }
  assert.equal(g.phase, 'notice');
  assert.ok(ev.some(e => e.type === 'lineBreak'), JSON.stringify(ev));
  assert.equal(g.noticeReason, '糸切れ');
}
{
  const g = forceFight(78);
  const ev = [];
  for (let i = 0; i < 60 * 8 && g.phase === 'fight'; i++) { step(g, { action: false }, dt); ev.push(...drainEvents(g)); }
  assert.equal(g.phase, 'notice');
  assert.ok(ev.some(e => e.type === 'barashi'), JSON.stringify(ev));
  assert.equal(g.noticeReason, 'バラした');
}
ok('張り続ければ糸切れ、巻かなければバラシになる');

// 6) deterministic replay and QA states are real phases
{
  const a = createGame(9), b = createGame(9), inp = makeCompetentBot();
  for (let i = 0; i < 60 * 35; i++) { const input = inp(a); step(a, input, dt); step(b, input, dt); drainEvents(a); drainEvents(b); }
  assert.deepEqual(snapshot(a), snapshot(b));
  for (const st of ['title', 'cast-aim', 'waiting', 'nibble', 'bite', 'fight', 'linebreak', 'caught', 'dusk', 'result']) {
    const g = createGame(4); installState(g, st);
    const s = snapshot(g);
    if (st === 'dusk') assert.ok(s.dusk && s.time === '17:50', JSON.stringify(s));
    if (st === 'fight') assert.ok(s.tension !== null);
    if (st === 'result') assert.equal(s.phase, 'result');
  }
}
ok('同じseedと入力で同じ状態、QA状態は実コアの局面');

const report = {
  competent: compRows, novice: noviceRows, random: rndRows, dipStrike: dipRows,
  summary: { compAvg, compRareSeeds, noviceAvg, rndAvg, dipEmptyAvg, rareOutside, rareInside },
};
await mkdir(path.join(here, 'qa'), { recursive: true });
await writeFile(path.join(here, 'qa', 'playtest-report.json'), JSON.stringify(report, null, 2));
console.log(`playtest passed: ${checks} checks`);
