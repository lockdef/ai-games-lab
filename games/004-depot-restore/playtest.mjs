import { createGame, startGame, step, hashState, TICK, isInsideObstacle } from './game-core.js';
import { GreedyBot, randomInput } from './bot.js';
import { mulberry32, rand } from './game-core.js';

function runGreedy(seed, collect = false) {
  const state = createGame(seed); startGame(state);
  const bot = new GreedyBot();
  let badCollision = false, sweeperBad = false;
  while (state.mode === 'playing' && state.elapsed < 180) {
    step(state, bot.input(state), TICK);
    if (isInsideObstacle(state)) badCollision = true;
    for (const s of state.sweepers) {
      const a = s.path[s.seg], b = s.path[(s.seg + 1) % s.path.length];
      const vx = b.x - a.x, vz = b.z - a.z, len2 = vx * vx + vz * vz;
      const t = ((s.x - a.x) * vx + (s.z - a.z) * vz) / len2;
      const px = a.x + vx * t, pz = a.z + vz * t;
      if (Math.hypot(s.x - px, s.z - pz) > 0.02 || t < -0.02 || t > 1.02) sweeperBad = true;
    }
  }
  const row = {
    seed, outcome: state.outcome || 'running', lines: state.linesRestored,
    delivered: state.stats.delivered, hits: state.stats.hits,
    time: +state.elapsed.toFixed(1), score: state.score, hash: hashState(state),
    badCollision, sweeperBad
  };
  return collect ? { row, state } : row;
}
function runRandom(seed) {
  const state = createGame(seed); startGame(state);
  const rng = mulberry32(seed * 991 + 17);
  let steps = 0;
  while (state.mode === 'playing' && steps++ < 180 * 60) step(state, randomInput(() => rand(rng)), TICK);
  return state;
}
function replayHash(seed) {
  const inputs = [];
  {
    const state = createGame(seed); startGame(state);
    const bot = new GreedyBot();
    while (state.mode === 'playing' && state.elapsed < 60) {
      const inp = bot.input(state); inputs.push(inp); step(state, inp, TICK);
    }
  }
  const twice = [];
  for (let n = 0; n < 2; n++) {
    const state = createGame(seed); startGame(state);
    for (const inp of inputs) step(state, inp, TICK);
    twice.push(hashState(state));
  }
  return twice;
}

console.log('DEPOT RESTORE logic playtest');
console.log('seed outcome lines cells hits time score hash collisions sweepers');
const rows = [];
for (let seed = 1; seed <= 30; seed++) rows.push(runGreedy(seed));
for (const r of rows) {
  console.log(`${String(r.seed).padStart(2)} ${r.outcome.padEnd(7)} ${r.lines} ${String(r.delivered).padStart(2)} ${String(r.hits).padStart(2)} ${String(r.time).padStart(5)} ${String(r.score).padStart(4)} ${r.hash} ${r.badCollision ? 'BAD' : 'ok'} ${r.sweeperBad ? 'BAD' : 'ok'}`);
}
const twoPlus = rows.filter(r => r.lines >= 2).length;
const wins = rows.filter(r => r.outcome === 'win').length;
const bad = rows.filter(r => r.badCollision || r.sweeperBad).length;
const randoms = [];
for (let seed = 1; seed <= 8; seed++) randoms.push(runRandom(seed));
const randomWins = randoms.filter(s => s.outcome === 'win').length;
const [ha, hb] = replayHash(7);
console.log(`summary: greedy >=2 lines ${twoPlus}/30, wins ${wins}/30, random wins ${randomWins}/8, replay ${ha}/${hb}, geometry faults ${bad}`);
const pass = twoPlus >= 24 && bad === 0 && randomWins === 0 && ha === hb;
if (!pass) {
  console.error('PLAYTEST FAILED');
  process.exit(2);
}
console.log('PLAYTEST PASSED');
