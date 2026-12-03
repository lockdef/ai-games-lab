/*
 * Neon Dodge core logic.
 * Browser・Node共通で使える、描画に依存しない決定論的シミュレーションです。
 * 同じ seed・入力系列・dt を与えると、同じ結果になります。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.NeonCore = factory();
  }
})(typeof self !== 'undefined' ? self : globalThis, function () {
  'use strict';

  const WIDTH = 480;
  const HEIGHT = 720;
  const PLAYER_Y = HEIGHT - 74;
  const PLAYER_RADIUS = 13;
  const MAX_DT = 0.05;

  function normalizeSeed(seed) {
    const n = Number(seed);
    if (!Number.isFinite(n)) return 0x9e3779b9;
    return (n >>> 0) || 0x9e3779b9;
  }

  function random(state) {
    // Numerical Recipes LCG。速度よりも再現性とシンプルさを優先。
    state.rngState = (Math.imul(state.rngState, 1664525) + 1013904223) >>> 0;
    return state.rngState / 4294967296;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function difficultyAt(time) {
    // 序盤は広く、終盤は「物理的に通れない」手前まで密度を上げる。
    const t = Math.max(0, time);
    return {
      spawnBase: clamp(0.84 - t * 0.0061, 0.132, 0.84),
      speedBase: Math.min(182 + t * 2.62, 540),
      speedSpread: Math.min(72 + t * 0.72, 164),
      drift: Math.min(22 + t * 0.82, 112),
      gateChance: clamp((t - 21) * 0.0055, 0, 0.32),
      gateGap: clamp(104 - t * 0.35, 68, 104),
    };
  }

  function createGame(seed, options) {
    const opts = options || {};
    const width = opts.width || WIDTH;
    const height = opts.height || HEIGHT;
    const playerY = height - 74;
    return {
      seed: normalizeSeed(seed),
      rngState: normalizeSeed(seed),
      width,
      height,
      time: 0,
      score: 0,
      finalScore: 0,
      gameOver: false,
      deathTime: 0,
      spawnIn: 0.62,
      nextMilestone: 10,
      player: {
        x: width / 2,
        y: playerY,
        r: PLAYER_RADIUS,
        vx: 0,
      },
      obstacles: [],
      events: [],
      stats: {
        spawns: 0,
        gates: 0,
        nearMisses: 0,
      },
    };
  }

  function nextSpawnInterval(state) {
    const d = difficultyAt(state.time);
    return d.spawnBase * lerp(0.72, 1.18, random(state));
  }

  function makeObstacle(state, x, y, radius, vy, vx, type) {
    const id = state.stats.spawns + 1;
    state.stats.spawns += 1;
    return {
      id,
      x,
      y,
      r: radius,
      vy,
      vx,
      type,
      rotation: random(state) * Math.PI * 2,
      spin: (random(state) - 0.5) * 5,
      passed: false,
    };
  }

  function chooseSpawnX(state, radius, speed) {
    const edge = 28;
    const player = state.player;
    const ownArrival = (player.y + radius + 12) / speed;
    let bestX = state.width / 2;
    let bestScore = -Infinity;

    // 同時期に着地する弾が横方向へ重なりすぎない候補を選ぶ。
    // 完全な安全保証ではなく、序盤の理不尽な挟み撃ちを減らすための公平性補正。
    for (let i = 0; i < 7; i += 1) {
      const x = lerp(edge, state.width - edge, random(state));
      let score = random(state) * 3;

      for (const other of state.obstacles) {
        if (other.y > player.y) continue;
        const otherArrival = (player.y - other.y) / other.vy;
        if (otherArrival < -0.2) continue;
        const arrivalGap = Math.abs(otherArrival - ownArrival);
        const weight = clamp(1.35 - arrivalGap, 0, 1.35);
        if (weight <= 0) continue;
        const lateralGap = Math.abs(other.x - x) - other.r - radius;
        score += Math.min(132, Math.max(0, lateralGap)) * weight;
      }

      if (score > bestScore) {
        bestScore = score;
        bestX = x;
      }
    }

    return bestX;
  }

  function spawnSingle(state, forced) {
    const d = difficultyAt(state.time);
    const typeRoll = random(state);
    const type = typeRoll < 0.58 ? 'orb' : typeRoll < 0.86 ? 'shard' : 'comet';
    const radius = type === 'orb'
      ? lerp(13, 22, random(state))
      : type === 'shard'
        ? lerp(11, 18, random(state))
        : lerp(9, 14, random(state));
    const speed = d.speedBase + random(state) * d.speedSpread + (type === 'comet' ? 55 : 0);
    const driftLimit = type === 'orb' ? d.drift * 0.45 : d.drift;
    const vx = (random(state) - 0.5) * 2 * driftLimit;
    const x = forced && Number.isFinite(forced.x)
      ? forced.x
      : chooseSpawnX(state, radius, speed);
    const obstacle = makeObstacle(
      state,
      x,
      -radius - 12,
      radius,
      speed,
      vx,
      type
    );
    state.obstacles.push(obstacle);
    return obstacle;
  }

  function spawnGate(state) {
    const d = difficultyAt(state.time);
    const lanes = 6;
    const laneWidth = state.width / lanes;
    const openLane = Math.floor(random(state) * lanes);
    const radius = clamp((laneWidth * 2 - d.gateGap) * 0.5, 30, 38);
    const y = -32;
    const speed = d.speedBase * 0.92 + random(state) * 45;

    for (let lane = 0; lane < lanes; lane += 1) {
      if (lane === openLane) continue;
      const jitter = (random(state) - 0.5) * 8;
      const x = laneWidth * (lane + 0.5) + jitter;
      const obstacle = makeObstacle(
        state,
        clamp(x, radius, state.width - radius),
        y - random(state) * 14,
        radius,
        speed,
        0,
        'gate'
      );
      state.obstacles.push(obstacle);
    }
    state.stats.gates += 1;
  }

  function spawnPattern(state) {
    const d = difficultyAt(state.time);
    if (state.time > 24 && random(state) < d.gateChance) {
      spawnGate(state);
      return;
    }

    spawnSingle(state);
    const doubleChance = clamp((state.time - 16) * 0.005, 0, 0.27);
    if (random(state) < doubleChance) {
      spawnSingle(state);
    }
  }

  function updatePlayer(state, input, dt) {
    const player = state.player;
    const maxSpeed = 472;
    let desired = 0;

    if (input && Number.isFinite(input.targetX)) {
      desired = clamp((input.targetX - player.x) * 8.5, -maxSpeed, maxSpeed);
    } else if (input && Number.isFinite(input.move)) {
      desired = clamp(input.move, -1, 1) * maxSpeed;
    }

    const response = Math.min(1, dt * 15);
    player.vx += (desired - player.vx) * response;
    player.x += player.vx * dt;

    if (player.x < player.r) {
      player.x = player.r;
      player.vx = Math.max(0, player.vx) * 0.35;
    } else if (player.x > state.width - player.r) {
      player.x = state.width - player.r;
      player.vx = Math.min(0, player.vx) * 0.35;
    }
  }

  function updateObstacles(state, dt) {
    const player = state.player;
    const survivors = [];

    for (const obstacle of state.obstacles) {
      obstacle.x += obstacle.vx * dt;
      obstacle.y += obstacle.vy * dt;
      obstacle.rotation += obstacle.spin * dt;

      const dx = obstacle.x - player.x;
      const dy = obstacle.y - player.y;
      const hitRadius = obstacle.r + player.r - 5.5;
      if (!state.gameOver && dx * dx + dy * dy < hitRadius * hitRadius) {
        state.gameOver = true;
        state.deathTime = state.time;
        state.finalScore = Math.floor(state.score);
        state.events.push({
          type: 'hit',
          x: (obstacle.x + player.x) * 0.5,
          y: (obstacle.y + player.y) * 0.5,
          obstacleType: obstacle.type,
        });
        state.events.push({ type: 'gameOver', score: state.finalScore, time: state.time });
      }

      if (!obstacle.passed && obstacle.y - obstacle.r > player.y + player.r) {
        obstacle.passed = true;
        const lateral = Math.abs(dx);
        if (!state.gameOver && lateral < 86) {
          const closeness = 1 - clamp((lateral - hitRadius) / Math.max(1, 86 - hitRadius), 0, 1);
          const bonus = Math.max(1, Math.round(2 + closeness * 7));
          state.score += bonus;
          state.stats.nearMisses += 1;
          state.events.push({
            type: 'nearMiss',
            x: obstacle.x,
            y: player.y,
            bonus,
            closeness,
          });
        }
      }

      const outside = obstacle.y - obstacle.r > state.height + 70
        || obstacle.x < -100
        || obstacle.x > state.width + 100;
      if (!outside) survivors.push(obstacle);
    }

    state.obstacles = survivors;
  }

  function step(state, input, dt) {
    if (!state || typeof state !== 'object') {
      throw new TypeError('state must be a game state object');
    }
    if (!Number.isFinite(dt) || dt < 0) {
      throw new TypeError('dt must be a finite non-negative number');
    }

    state.events.length = 0;
    if (state.gameOver || dt === 0) return state;

    const stepDt = Math.min(dt, MAX_DT);
    state.time += stepDt;
    state.score += stepDt * 10;

    updatePlayer(state, input || {}, stepDt);

    state.spawnIn -= stepDt;
    while (state.spawnIn <= 0 && !state.gameOver) {
      spawnPattern(state);
      state.spawnIn += nextSpawnInterval(state);
    }

    updateObstacles(state, stepDt);

    if (!state.gameOver && state.time >= state.nextMilestone) {
      state.events.push({ type: 'milestone', time: state.nextMilestone });
      state.nextMilestone += 10;
    }

    return state;
  }

  return {
    WIDTH,
    HEIGHT,
    PLAYER_Y,
    PLAYER_RADIUS,
    MAX_DT,
    createGame,
    step,
    difficultyAt,
    _private: {
      normalizeSeed,
      clamp,
    },
  };
});
