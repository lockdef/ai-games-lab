import { createGame, step, WORLD, finiteState } from './game-core.js';

const DT = 1 / 30;
const TAU = Math.PI * 2;

function wrapAngle(a) {
  while (a > Math.PI) a -= TAU;
  while (a < -Math.PI) a += TAU;
  return a;
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

function nearestWaterLantern(state) {
  let best = null, bestD = Infinity;
  for (const l of state.lanterns) {
    if (l.state !== 'water') continue;
    const d = Math.hypot(l.x - state.boat.x, l.z - state.boat.z);
    if (d < bestD) { bestD = d; best = l; }
  }
  return best;
}

function competentInput(state) {
  const b = state.boat;
  const targetL = b.carrying.length >= WORLD.maxCarry ? null : nearestWaterLantern(state);
  const target = targetL || WORLD.delivery;
  let vx = target.x - b.x, vz = target.z - b.z;
  const distance = Math.hypot(vx, vz) || 1;
  vx /= distance; vz /= distance;

  // Repulsion from circular obstacles makes the bot steer around reefs and shorelines.
  for (const o of WORLD.islands.concat(WORLD.rocks)) {
    const ox = b.x - o.x, oz = b.z - o.z;
    const d = Math.hypot(ox, oz) || 1;
    const influence = o.r + 5.2;
    if (d < influence) {
      const w = (influence - d) / influence * (o.shrine ? 1.4 : 2.6);
      vx += ox / d * w;
      vz += oz / d * w;
    }
  }

  const desired = Math.atan2(vx, vz);
  const diff = wrapAngle(desired - b.angle);
  const aligned = Math.cos(diff);
  const near = distance < 3.0;
  return {
    turn: clamp(diff * 1.7, -1, 1),
    thrust: clamp((aligned * 0.5 + 0.5) * (near ? 0.45 : 1.0), 0.08, 1)
  };
}

function randomBotFactory(seed) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  let input = { turn: 0, thrust: 0 }, timer = 0;
  return (state, dt) => {
    timer -= dt;
    if (timer <= 0) {
      input = { turn: rnd() * 2 - 1, thrust: rnd() < 0.72 ? rnd() : 0 };
      timer = 0.35 + rnd() * 0.8;
    }
    return input;
  };
}

function runOne(seed, bot) {
  const state = createGame(seed);
  let steps = Math.ceil(WORLD.duration / DT);
  for (let i = 0; i < steps && state.phase === 'playing'; i++) {
    step(state, bot(state, DT), DT);
    if (!finiteState(state)) throw new Error(`NaN/non-finite state in seed ${seed}`);
  }
  return state;
}

function summarize(results) {
  const scores = results.map(r => r.score);
  const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
  return { mean, min: Math.min(...scores), max: Math.max(...scores), scores };
}

export function runPlaytest(seeds = 60, quiet = false) {
  const random = [], competent = [];
  for (let i = 0; i < seeds; i++) {
    const seed = 1000 + i * 97;
    random.push(runOne(seed, randomBotFactory(seed ^ 0xabcdef)));
    competent.push(runOne(seed, competentInput));
  }
  const rs = summarize(random), cs = summarize(competent);
  if (!quiet) {
    console.log(`random    mean=${rs.mean.toFixed(2)} min=${rs.min} max=${rs.max}`);
    console.log(`competent mean=${cs.mean.toFixed(2)} min=${cs.min} max=${cs.max}`);
    console.log(`competent scores=${cs.scores.join(',')}`);
  }
  return { random: rs, competent: cs };
}

export function smoke100k() {
  let state = createGame(424242);
  const bot = randomBotFactory(777);
  for (let i = 0; i < 100000; i++) {
    if (state.phase !== 'playing') state = createGame(424242 + i);
    step(state, bot(state, DT), DT);
  }
  if (!finiteState(state)) throw new Error('100k smoke test produced non-finite state');
  console.log('100k-step simulation smoke test passed');
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const { random, competent } = runPlaytest(60);
  smoke100k();
  const failures = [];
  if (!(random.mean < 5)) failures.push(`random bot mean too high (${random.mean.toFixed(2)})`);
  if (!(competent.mean >= 8 && competent.mean <= 40)) failures.push(`competent mean outside 8..40 (${competent.mean.toFixed(2)})`);
  if (!(competent.min >= 3)) failures.push(`competent min too low (${competent.min})`);
  if (!(competent.max <= 48)) failures.push(`competent max unbounded (${competent.max})`);
  if (!(competent.mean > random.mean * 3)) failures.push('competent bot is not clearly better than random');
  if (failures.length) {
    console.error('PLAYTEST FAILED:\n' + failures.join('\n'));
    process.exit(2);
  }
  console.log('PLAYTEST PASSED');
}
