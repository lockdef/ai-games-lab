#!/usr/bin/env node
/*
 * Headless AI playtest for Neon Dodge.
 * game-core.js だけを使い、ランダムBotと回避Botの生存時間を比較します。
 */
'use strict';

const Core = require('./game-core.js');

const DT = 1 / 60;
const WIDTH = Core.WIDTH;

function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function makeRandomBot(seed) {
  const rnd = makeRng(seed ^ 0x51f15e);
  let move = 0;
  let hold = 0;
  return function randomBot(_state, dt) {
    hold -= dt;
    if (hold <= 0) {
      const roll = rnd();
      move = roll < 0.36 ? -1 : roll < 0.72 ? 1 : 0;
      hold = 0.16 + rnd() * 0.28;
    }
    return { move };
  };
}

// 未来の衝突帯をサンプリングして、いちばん安全な横位置へ向かうBot。
// 完全な最適化ではなく「そこそこ上手い人間」程度の意思決定にしている。
function makeGreedyBot() {
  let anchorX = null;

  return function greedyBot(state) {
    const player = state.player;

    // 目前の弾をすり抜けた直前に、将来の弾へ引っ張られて弾へ突っ込まないようにする。
    // 人間なら「まず今の弾をやり過ごす」と考える、短時間のコミットメント。
    let nearThreat = false;
    let currentlySafe = true;
    for (const obstacle of state.obstacles) {
      const combined = obstacle.r + player.r;
      const centerTime = (player.y - obstacle.y) / obstacle.vy;
      if (centerTime < -0.1 || centerTime > 0.42) continue;
      const futureX = obstacle.x + obstacle.vx * Math.max(0, centerTime);
      const clearance = Math.abs(futureX - player.x) - combined;
      if (clearance < 100) nearThreat = true;
      if (clearance < 8) currentlySafe = false;
    }
    if (nearThreat && currentlySafe) {
      if (anchorX === null) anchorX = player.x;
      return { targetX: anchorX };
    }
    if (!nearThreat) anchorX = null;

    let bestX = player.x;
    let bestCost = Infinity;

    for (let x = 18; x <= WIDTH - 18; x += 9) {
      let cost = Math.abs(x - player.x) * 0.018 + Math.abs(x - WIDTH / 2) * 0.002;
      if (x < 38) cost += (38 - x) * 0.13;
      if (x > WIDTH - 38) cost += (x - (WIDTH - 38)) * 0.13;

      for (const obstacle of state.obstacles) {
        if (obstacle.y > player.y + 42) continue;
        const combined = obstacle.r + player.r;
        const centerTime = (player.y - obstacle.y) / obstacle.vy;
        const verticalWindow = combined / obstacle.vy;

        for (const offset of [-0.9, -0.45, 0, 0.45, 0.9]) {
          const t = centerTime + verticalWindow * offset;
          if (t < -0.04 || t > 1.15) continue;
          const futureX = obstacle.x + obstacle.vx * t;
          const clearance = Math.abs(futureX - x) - combined;
          const safetyMargin = 24 + Math.min(18, obstacle.vy * 0.025);
          if (clearance < safetyMargin) {
            const urgency = 1 / Math.max(0.13, t + 0.2);
            cost += (safetyMargin - clearance) * urgency * 1.45;
          }
        }
      }

      if (cost < bestCost) {
        bestCost = cost;
        bestX = x;
      }
    }

    return { targetX: bestX };
  };
}

function simulate(seed, bot, maxTime) {
  const state = Core.createGame(seed);
  let steps = 0;
  while (!state.gameOver && state.time < maxTime) {
    const input = bot(state, DT);
    Core.step(state, input, DT);
    steps += 1;
    if (!Number.isFinite(state.player.x) || !Number.isFinite(state.score)) {
      throw new Error(`non-finite state at seed ${seed}, step ${steps}`);
    }
  }
  return {
    seed,
    time: state.time,
    score: Math.floor(state.score),
    died: state.gameOver,
    steps,
    spawns: state.stats.spawns,
    nearMisses: state.stats.nearMisses,
  };
}

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

function summarize(results) {
  const times = results.map((r) => r.time).sort((a, b) => a - b);
  const scores = results.map((r) => r.score).sort((a, b) => a - b);
  const sum = times.reduce((acc, value) => acc + value, 0);
  const deaths = results.filter((r) => r.died).length;
  return {
    runs: results.length,
    deaths,
    mean: sum / results.length,
    min: times[0],
    p10: percentile(times, 10),
    median: percentile(times, 50),
    p90: percentile(times, 90),
    max: times[times.length - 1],
    scoreMedian: percentile(scores, 50),
    scoreP90: percentile(scores, 90),
  };
}

function formatSeconds(value) {
  return `${value.toFixed(2)}s`;
}

function printSummary(label, summary) {
  console.log(`${label}: runs=${summary.runs}, deaths=${summary.deaths}/${summary.runs}`);
  console.log(
    `  survival mean=${formatSeconds(summary.mean)} median=${formatSeconds(summary.median)} ` +
    `p10=${formatSeconds(summary.p10)} p90=${formatSeconds(summary.p90)} ` +
    `min=${formatSeconds(summary.min)} max=${formatSeconds(summary.max)}`
  );
  console.log(`  score median=${summary.scoreMedian} p90=${summary.scoreP90}`);
}

function runSuite(runs, maxTime) {
  const randomResults = [];
  const greedyResults = [];

  for (let i = 0; i < runs; i += 1) {
    const seed = 1009 + i * 7919;
    randomResults.push(simulate(seed, makeRandomBot(seed), maxTime));
    greedyResults.push(simulate(seed, makeGreedyBot(), maxTime));
  }

  return {
    randomResults,
    greedyResults,
    random: summarize(randomResults),
    greedy: summarize(greedyResults),
  };
}

function evaluate(random, greedy, maxTime) {
  const failures = [];

  // ランダム入力が即死しすぎず、かつ必ず事故る程度の緊張感を確認する。
  if (random.mean < 4) failures.push(`random bot dies too quickly (mean ${random.mean.toFixed(2)}s)`);
  if (random.mean > 22) failures.push(`random bot survives too long (mean ${random.mean.toFixed(2)}s)`);
  if (random.deaths !== random.runs) failures.push('random bot did not die in every run');

  // 上手いBotには意味のある有利があり、一方で無限生存できないことを確認する。
  if (greedy.mean < random.mean * 1.8) {
    failures.push(`skilled bot advantage too small (${greedy.mean.toFixed(2)}s vs ${random.mean.toFixed(2)}s)`);
  }
  if (greedy.median < 18) failures.push(`skilled bot median too low (${greedy.median.toFixed(2)}s)`);
  if (greedy.deaths !== greedy.runs) failures.push('skilled bot survived to the time cap in at least one run');
  if (greedy.max >= maxTime) failures.push(`skilled bot reached the ${maxTime}s simulation cap`);

  return failures;
}

function main() {
  const quiet = process.argv.includes('--quiet');
  const runsArg = process.argv.find((arg) => arg.startsWith('--runs='));
  const runs = runsArg ? Math.max(4, Number(runsArg.split('=')[1]) || 80) : 80;
  const maxTime = 120;

  const suite = runSuite(runs, maxTime);
  printSummary('random-input bot', suite.random);
  printSummary('greedy-dodge bot', suite.greedy);

  if (!quiet) {
    const sample = suite.greedyResults.slice(0, 8)
      .map((r) => `${r.seed}:${r.time.toFixed(1)}s/${r.score}`)
      .join('  ');
    console.log(`sample skilled runs (seed:time/score): ${sample}`);
  }

  const failures = evaluate(suite.random, suite.greedy, maxTime);
  if (failures.length) {
    console.error('PLAYTEST FAILED');
    for (const failure of failures) console.error(`- ${failure}`);
    process.exit(1);
  }

  console.log('PLAYTEST PASSED');
}

if (require.main === module) {
  main();
}

module.exports = {
  makeRandomBot,
  makeGreedyBot,
  simulate,
  summarize,
  runSuite,
};
