import { createState, step, WORLD, FIXED_DT } from './game-core.js';

const FRAME_DT = 1 / 60;
const TRACK_SEEDS = Array.from({ length: 30 }, (_, i) => i + 1);
const RANDOM_SEEDS = Array.from({ length: 24 }, (_, i) => i + 101);

function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function assertInsideBox(state, label) {
  const b = state.ball;
  const eps = 0.0015;
  if (b.x - b.r < WORLD.left - eps || b.x + b.r > WORLD.right + eps) {
    throw new Error(`${label}: ball escaped horizontally at x=${b.x}`);
  }
  if (b.y + b.r > WORLD.top + eps) {
    throw new Error(`${label}: ball escaped through top at y=${b.y}`);
  }
}

function trackingInput(state, memory) {
  if (state.time - memory.observedAt >= 0.13) {
    memory.observedX = state.ball.x + Math.sin(memory.seed * 19 + Math.floor(state.time * 7)) * 0.05;
    memory.observedAt = state.time;
  }
  const bias = Math.sin(memory.seed * 4.7 + Math.floor(state.time * 0.55)) * 0.055;
  const diff = memory.observedX - bias - state.paddle.x;
  return {
    move: Math.abs(diff) < 0.015 ? 0 : Math.sign(diff),
    launch: !state.launched
  };
}

function runTracking(seed, stage, limit = 120) {
  const state = createState(seed, stage);
  const memory = { seed, observedX: 0, observedAt: -10 };
  let t = 0;
  let maxNoBrick = 0;
  let eventsSeen = new Set();
  while (!state.cleared && !state.over && t < limit) {
    const events = step(state, trackingInput(state, memory), FRAME_DT);
    for (const ev of events) eventsSeen.add(ev.type);
    assertInsideBox(state, `tracking seed=${seed} stage=${stage}`);
    maxNoBrick = Math.max(maxNoBrick, state.launched ? state.timeSinceBrick : 0);
    t += FRAME_DT;
  }
  return {
    seed, stage, cleared: state.cleared, over: state.over, time: t,
    score: state.score, lives: state.lives, lit: state.litWindows,
    maxCombo: state.maxCombo, maxNoBrick, eventsSeen
  };
}

function runRandom(seed, limit = 90) {
  const state = createState(seed, 1);
  const random = rng(seed * 991 + 7);
  let t = 0;
  let move = 0;
  let nextChange = 0;
  while (!state.cleared && !state.over && t < limit) {
    if (t >= nextChange) {
      move = [-1, 0, 1][Math.floor(random() * 3)];
      nextChange = t + 0.2 + random() * 0.55;
    }
    step(state, { move, launch: !state.launched }, FRAME_DT);
    assertInsideBox(state, `random seed=${seed}`);
    t += FRAME_DT;
  }
  return { seed, cleared: state.cleared, over: state.over, time: t, lives: state.lives, score: state.score };
}

function replay(seed) {
  const run = () => {
    const state = createState(seed, 1);
    const memory = { seed, observedX: 0, observedAt: -10 };
    for (let i = 0; i < 60 * 20 && !state.cleared && !state.over; i++) {
      step(state, trackingInput(state, memory), FRAME_DT);
    }
    return [
      state.score, state.lives, state.combo, state.maxCombo, state.litWindows,
      state.ball.x.toFixed(8), state.ball.y.toFixed(8),
      state.ball.vx.toFixed(8), state.ball.vy.toFixed(8),
      state.bricks.map(b => b.alive ? 1 : 0).join('')
    ].join('|');
  };
  return [run(), run()];
}

function summarize(rows) {
  const cleared = rows.filter(r => r.cleared);
  return {
    clears: cleared.length,
    overs: rows.filter(r => r.over).length,
    livesLost: rows.filter(r => r.lives < 3).length,
    avgClearTime: cleared.length ? cleared.reduce((n, r) => n + r.time, 0) / cleared.length : Infinity,
    maxNoBrick: Math.max(...rows.map(r => r.maxNoBrick || 0))
  };
}

function fmtRow(label, summary, total) {
  const avg = Number.isFinite(summary.avgClearTime) ? `${summary.avgClearTime.toFixed(1)}s` : '—';
  return `| ${label} | ${summary.clears}/${total} | ${summary.overs}/${total} | ${summary.livesLost}/${total} | ${avg} | ${summary.maxNoBrick.toFixed(1)}s |`;
}

function main() {
  const rows = [];
  const summaries = new Map();
  for (const stage of [1, 2, 3]) {
    const stageRows = TRACK_SEEDS.map(seed => runTracking(seed, stage));
    rows.push(...stageRows);
    summaries.set(stage, summarize(stageRows));
  }
  const randomRows = RANDOM_SEEDS.map(seed => runRandom(seed));
  const randomOvers = randomRows.filter(r => r.over).length;
  const randomClears = randomRows.filter(r => r.cleared).length;

  console.log('## 自動プレイテスト（調整後）');
  console.log('|  bot / 面 | クリア | ゲームオーバー | 残り灯減少 | 平均クリア時間 | 紙片未命中の最大時間 |');
  console.log('|---|---:|---:|---:|---:|---:|');
  for (const stage of [1, 2, 3]) console.log(fmtRow(`追尾 bot / ${stage}面`, summaries.get(stage), TRACK_SEEDS.length));
  console.log(`| 乱打 bot / 1面 | ${randomClears}/${RANDOM_SEEDS.length} | ${randomOvers}/${RANDOM_SEEDS.length} | — | — | — |`);

  const s1 = summaries.get(1);
  const s3 = summaries.get(3);
  const failures = [];
  if (s1.clears < Math.ceil(TRACK_SEEDS.length * 0.7)) failures.push(`tracking bot cleared only ${s1.clears}/30 of stage 1`);
  if (s1.avgClearTime > 110) failures.push(`stage 1 average clear time too high: ${s1.avgClearTime.toFixed(1)}s`);
  if (s3.clears === TRACK_SEEDS.length && s3.livesLost === 0) failures.push('tracking bot is effectively immortal on stage 3');
  if (s3.livesLost === 0 && s3.overs === 0) failures.push('stage 3 never pressures the tracking bot');
  if (randomOvers < Math.ceil(RANDOM_SEEDS.length * 0.8)) failures.push(`random bot lost only ${randomOvers}/${RANDOM_SEEDS.length} runs`);
  if (s1.maxNoBrick > 9 || s3.maxNoBrick > 9) failures.push(`anti-stuck bound exceeded (${s1.maxNoBrick.toFixed(1)} / ${s3.maxNoBrick.toFixed(1)})`);

  const [a, b] = replay(77);
  if (a !== b) failures.push('same seed replay diverged');

  const eventTypes = new Set();
  for (const row of rows) for (const type of row.eventsSeen) eventTypes.add(type);
  for (const required of ['launch', 'paddle', 'wall', 'hit']) {
    if (!eventTypes.has(required)) failures.push(`missing core event type: ${required}`);
  }

  if (failures.length) {
    console.error('\nPLAYTEST FAILED');
    for (const failure of failures) console.error('- ' + failure);
    process.exit(2);
  }
  console.log('\nplaytest passed: deterministic replay, bounded stuck time, no side/top tunneling, bot difficulty curve OK');
}

main();
