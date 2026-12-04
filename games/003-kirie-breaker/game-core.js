export const WORLD = Object.freeze({
  left: -0.92,
  right: 0.92,
  top: 0.72,
  bottom: -0.72,
  paddleY: -0.56,
  paddleW: 0.22,
  paddleH: 0.045,
  ballR: 0.024
});

export const FIXED_DT = 1 / 240;
const PADDLE_SPEED = 1.75;
const SERVE_SPEED = 0.78;
const MAX_DT = 0.08;
const ANTI_STUCK_SECONDS = 7.5;

export const STAGES = Object.freeze([
  { name: '雪どけ前', speed: 0.78, rows: [7, 8, 7], gap: 0.225 },
  { name: '深雪', speed: 0.92, rows: [8, 7, 8, 7], gap: 0.205 },
  { name: '雪華の夜', speed: 1.07, rows: [8, 9, 8, 9, 8], gap: 0.195 }
]);

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function nextRandom(state) {
  state.rngState = (state.rngState + 0x6D2B79F5) >>> 0;
  let t = state.rngState;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function brickType(row, col, stage) {
  const n = (row * 5 + col * 3 + stage * 2) % 7;
  if (n === 0 || n === 4) return 'snowflake';
  if (row === 0 || n === 2) return 'tile';
  return 'shutter';
}

function makeBricks(stageIndex) {
  const cfg = STAGES[stageIndex - 1];
  const bricks = [];
  const y0 = 0.27;
  cfg.rows.forEach((count, row) => {
    const y = y0 + row * 0.095;
    for (let col = 0; col < count; col++) {
      const x = (col - (count - 1) / 2) * cfg.gap + (row % 2 ? 0.012 : -0.012);
      if ((stageIndex === 2 && row === 1 && (col === 0 || col === count - 1)) ||
          (stageIndex === 3 && row === 2 && col % 4 === 3)) continue;
      bricks.push({
        id: `b${stageIndex}-${row}-${col}`,
        x, y,
        w: 0.158,
        h: 0.078,
        row, col,
        type: brickType(row, col, stageIndex),
        alive: true
      });
    }
  });
  return bricks;
}

export function createState(seed = 1, stage = 1) {
  const stageIndex = clamp(Math.floor(stage), 1, STAGES.length);
  const rngState = (seed >>> 0) || 1;
  const state = {
    seed: seed >>> 0,
    rngState,
    stage: stageIndex,
    time: 0,
    accumulator: 0,
    score: 0,
    combo: 0,
    maxCombo: 0,
    lives: 3,
    litWindows: 0,
    totalWindows: 0,
    launched: false,
    cleared: false,
    over: false,
    clearTime: 0,
    paddle: { x: 0, y: WORLD.paddleY, w: WORLD.paddleW, h: WORLD.paddleH },
    ball: { x: 0, y: WORLD.paddleY + WORLD.paddleH / 2 + WORLD.ballR, vx: 0, vy: 0, speed: STAGES[stageIndex - 1].speed, r: WORLD.ballR },
    bricks: makeBricks(stageIndex),
    timeSinceBrick: 0,
    events: []
  };
  state.totalWindows = state.bricks.length;
  return state;
}

function emit(state, event) {
  state.events.push(event);
}

function normalizeBallSpeed(state, minYRatio = 0.34) {
  const b = state.ball;
  const len = Math.hypot(b.vx, b.vy) || 1;
  b.vx = (b.vx / len) * b.speed;
  b.vy = (b.vy / len) * b.speed;
  const minY = b.speed * minYRatio;
  if (Math.abs(b.vy) < minY) {
    const sign = b.vy >= 0 ? 1 : -1;
    b.vy = sign * minY;
    const xMag = Math.sqrt(Math.max(0.01, b.speed * b.speed - b.vy * b.vy));
    b.vx = (b.vx >= 0 ? 1 : -1) * xMag;
  }
}

function resetBall(state) {
  state.launched = false;
  state.ball.x = state.paddle.x;
  state.ball.y = WORLD.paddleY + WORLD.paddleH / 2 + WORLD.ballR + 0.002;
  state.ball.vx = 0;
  state.ball.vy = 0;
  state.timeSinceBrick = 0;
}

function keepInsideSidesAndTop(state, emitEvents) {
  const b = state.ball;
  if (b.x - b.r < WORLD.left) {
    b.x = WORLD.left + b.r;
    b.vx = Math.abs(b.vx);
    if (emitEvents) emit(state, { type: 'wall', x: b.x, y: b.y, side: 'left' });
  } else if (b.x + b.r > WORLD.right) {
    b.x = WORLD.right - b.r;
    b.vx = -Math.abs(b.vx);
    if (emitEvents) emit(state, { type: 'wall', x: b.x, y: b.y, side: 'right' });
  }
  if (b.y + b.r > WORLD.top) {
    b.y = WORLD.top - b.r;
    b.vy = -Math.abs(b.vy);
    if (emitEvents) emit(state, { type: 'wall', x: b.x, y: b.y, side: 'top' });
  }
}

function collidePaddle(state) {
  const b = state.ball;
  const p = state.paddle;
  if (b.vy >= 0) return;
  const px = clamp(b.x, p.x - p.w / 2, p.x + p.w / 2);
  const py = clamp(b.y, p.y - p.h / 2, p.y + p.h / 2);
  const dx = b.x - px;
  const dy = b.y - py;
  if (dx * dx + dy * dy > b.r * b.r) return;
  const rel = clamp((b.x - p.x) / (p.w / 2), -1, 1);
  const angle = rel * 1.12;
  b.y = p.y + p.h / 2 + b.r + 0.001;
  b.vx = Math.sin(angle) * b.speed;
  b.vy = Math.cos(angle) * b.speed;
  if (Math.abs(b.vy) < b.speed * 0.45) {
    b.vy = b.speed * 0.45;
    b.vx = Math.sign(b.vx || rel || 1) * Math.sqrt(b.speed * b.speed - b.vy * b.vy);
  }
  emit(state, { type: 'paddle', x: b.x, y: b.y, rel });
}

function collideBrick(state, brick) {
  const b = state.ball;
  const closestX = clamp(b.x, brick.x - brick.w / 2, brick.x + brick.w / 2);
  const closestY = clamp(b.y, brick.y - brick.h / 2, brick.y + brick.h / 2);
  const dx = b.x - closestX;
  const dy = b.y - closestY;
  if (dx * dx + dy * dy > b.r * b.r) return false;

  const wasAbove = state.prevBallY - b.r >= brick.y + brick.h / 2;
  const wasBelow = state.prevBallY + b.r <= brick.y - brick.h / 2;
  if (wasAbove || wasBelow) {
    b.vy *= -1;
    b.y += wasAbove ? 0.002 : -0.002;
  } else {
    b.vx *= -1;
    b.x += b.x < brick.x ? -0.002 : 0.002;
  }
  normalizeBallSpeed(state, 0.29);

  brick.alive = false;
  state.combo += 1;
  state.maxCombo = Math.max(state.maxCombo, state.combo);
  state.litWindows += 1;
  const gain = 100 + state.combo * 15 + (state.stage - 1) * 25;
  state.score += gain;
  state.ball.speed = Math.min(state.ball.speed + 0.010, STAGES[state.stage - 1].speed + 0.24);
  state.timeSinceBrick = 0;
  emit(state, {
    type: 'hit', x: brick.x, y: brick.y, id: brick.id, brickType: brick.type,
    combo: state.combo, gain, destroyed: true
  });
  return true;
}

function fixedStep(state, input) {
  state.time += FIXED_DT;
  state.timeSinceBrick += FIXED_DT;

  const p = state.paddle;
  if (typeof input.targetX === 'number' && Number.isFinite(input.targetX)) {
    const maxMove = PADDLE_SPEED * 1.35 * FIXED_DT;
    p.x += clamp(input.targetX - p.x, -maxMove, maxMove);
  } else {
    p.x += clamp(input.move || 0, -1, 1) * PADDLE_SPEED * FIXED_DT;
  }
  p.x = clamp(p.x, WORLD.left + p.w / 2, WORLD.right - p.w / 2);

  const b = state.ball;
  if (!state.launched) {
    b.x = p.x;
    b.y = p.y + p.h / 2 + b.r + 0.002;
    if (input.launch) {
      state.launched = true;
      const r = nextRandom(state);
      const angle = (r - 0.5) * 0.62;
      b.speed = STAGES[state.stage - 1].speed;
      b.vx = Math.sin(angle) * b.speed;
      b.vy = Math.cos(angle) * b.speed;
      emit(state, { type: 'launch', x: b.x, y: b.y });
    }
    return;
  }

  state.prevBallY = b.y;
  b.x += b.vx * FIXED_DT;
  b.y += b.vy * FIXED_DT;

  keepInsideSidesAndTop(state, true);

  collidePaddle(state);

  for (const brick of state.bricks) {
    if (brick.alive && collideBrick(state, brick)) break;
  }
  keepInsideSidesAndTop(state, false);

  if (state.timeSinceBrick > ANTI_STUCK_SECONDS && !state.cleared) {
    const r = nextRandom(state);
    b.vx += (r - 0.5) * b.speed * 0.34;
    b.vy += (b.vy >= 0 ? 1 : -1) * b.speed * 0.08;
    normalizeBallSpeed(state, 0.38);
    state.timeSinceBrick = ANTI_STUCK_SECONDS * 0.45;
    emit(state, { type: 'nudge', x: b.x, y: b.y });
  }

  if (b.y + b.r < WORLD.bottom) {
    state.lives -= 1;
    state.combo = 0;
    emit(state, { type: 'lose-life', x: clamp(b.x, WORLD.left, WORLD.right), y: WORLD.bottom, lives: state.lives });
    if (state.lives <= 0) {
      state.over = true;
      emit(state, { type: 'gameover', score: state.score });
    } else {
      resetBall(state);
    }
  }

  if (!state.cleared && state.bricks.every(brick => !brick.alive)) {
    state.cleared = true;
    state.clearTime = state.time;
    const bonus = 500 * state.stage + state.lives * 150;
    state.score += bonus;
    emit(state, { type: 'clear', stage: state.stage, bonus, score: state.score });
  }
}

export function step(state, input = {}, dt = FIXED_DT) {
  state.events = [];
  if (state.over || state.cleared) return state.events;
  state.accumulator += clamp(dt, 0, MAX_DT);
  let iterations = 0;
  const cleanInput = {
    move: clamp(input.move || 0, -1, 1),
    targetX: typeof input.targetX === 'number' ? clamp(input.targetX, WORLD.left, WORLD.right) : undefined,
    launch: Boolean(input.launch)
  };
  while (state.accumulator >= FIXED_DT && iterations < 32) {
    fixedStep(state, cleanInput);
    cleanInput.launch = false;
    state.accumulator -= FIXED_DT;
    iterations += 1;
    if (state.over || state.cleared) {
      state.accumulator = 0;
      break;
    }
  }
  return state.events;
}
