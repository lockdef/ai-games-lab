import { createState, step, STAGES } from './game-core.js';
import { PaperScene } from './scene.js';
import { Input } from './input.js';
import { PaperAudio } from './audio.js';
import { Juice } from './juice.js';
import { UI, loadBestScore, saveBestScore } from './ui.js';

const params = new URLSearchParams(window.location.search);
const autoplay = params.get('autoplay') === '1';
const seedParam = Number(params.get('seed') || 0);

const canvas = document.getElementById('gameCanvas');
const scene = new PaperScene(canvas);
const input = new Input(canvas, (x, y) => scene.screenToLogical(x, y));
const audio = new PaperAudio();
const ui = new UI();

Juice.init({ scene: scene.scene, camera: scene.camera, audio, paddle: scene.paddle });

const game = {
  mode: 'title',
  state: null,
  seed: seedParam || 20261204,
  best: loadBestScore(),
  carry: { score: 0, lives: 3, maxCombo: 0, litWindows: 0 },
  resultStats: null,
  resultTimer: 0,
  elapsed: 0,
  finalScoreWritten: false
};

function syncAudio() {
  audio.setMuted(ui.muted || !ui.settings.sfx);
}

ui.onJuiceChange = settings => {
  Juice.setSettings(settings);
  syncAudio();
};
ui.onMuteChange = syncAudio;
Juice.setSettings(ui.settings);
syncAudio();

function freshCarry() {
  return { score: 0, lives: 3, maxCombo: 0, litWindows: 0 };
}

function makeStageState(stage, carry) {
  const state = createState((game.seed + stage * 7919) >>> 0, stage);
  state.score = carry.score;
  state.lives = carry.lives;
  state.maxCombo = carry.maxCombo;
  return state;
}

function startStage(stage, carry = game.carry) {
  game.carry = { ...carry };
  game.state = makeStageState(stage, carry);
  scene.buildStage(game.state.bricks, stage);
  game.mode = 'playing';
  game.resultTimer = 0;
  ui.showGame();
  ui.updateHUD(game.state);
  ui.stageMessage(`${['一', '二', '三'][stage - 1]}面目　${STAGES[stage - 1].name}`);
}

function startGame() {
  audio.ensure();
  audio.sfx('ui', 1);
  game.seed = seedParam || ((Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0) || 1;
  game.carry = freshCarry();
  game.resultStats = null;
  game.finalScoreWritten = false;
  startStage(1, game.carry);
}

function showTitle() {
  game.mode = 'title';
  game.carry = freshCarry();
  game.state = createState(7, 1);
  scene.buildStage(game.state.bricks, 1);
  ui.showTitle(game.best);
}

function finishGame(kind, litOverride) {
  const s = game.state;
  const litTotal = litOverride ?? (game.carry.litWindows + (s?.litWindows || 0));
  const stats = {
    score: s?.score || 0,
    litWindows: litTotal,
    maxCombo: Math.max(game.carry.maxCombo, s?.maxCombo || 0),
    kind
  };
  const oldBest = game.best;
  const isRecord = stats.score > oldBest;
  if (isRecord) {
    game.best = stats.score;
    saveBestScore(stats.score);
  }
  game.resultStats = stats;
  game.mode = 'result';
  ui.showResult(stats, game.best, isRecord);
}

function advanceAfterClear() {
  const s = game.state;
  const carry = {
    score: s.score,
    lives: s.lives,
    maxCombo: Math.max(game.carry.maxCombo, s.maxCombo),
    litWindows: game.carry.litWindows + s.litWindows
  };
  if (s.stage >= STAGES.length) {
    game.carry = carry;
    finishGame('clear', carry.litWindows);
  } else {
    startStage(s.stage + 1, carry);
  }
}

function consumeEvents(events) {
  for (const ev of events) {
    if (ev.type === 'hit') {
      const broken = scene.breakBrick(ev.id);
      const target = broken?.piece || scene.bricks.get(ev.id);
      Juice.hit(target, ev, ev.combo);
    } else if (ev.type === 'paddle') {
      Juice.paddle(ev);
    } else if (ev.type === 'wall') {
      Juice.wall(ev);
    } else if (ev.type === 'launch') {
      Juice.sfx('launch', 1);
    } else if (ev.type === 'nudge') {
      Juice.floatText(ev, '流れ');
    } else if (ev.type === 'lose-life') {
      Juice.hurt(ev);
      ui.stageMessage(ev.lives > 0 ? `残り灯 ${ev.lives}` : '灯が消える');
    } else if (ev.type === 'clear') {
      Juice.clear();
      if (Juice.settings.flash) scene.waveLight();
      ui.stageMessage('村に灯がともる');
      game.mode = 'clearing';
      game.resultTimer = 1.75;
    } else if (ev.type === 'gameover') {
      Juice.lose();
      game.mode = 'ending';
      game.resultTimer = 1.15;
    }
  }
}

function botInput(state) {
  if (!state) return {};
  const ball = state.ball;
  const aimOffset = ball.vy < 0 ? -Math.sign(ball.vx || (ball.x >= 0 ? 1 : -1)) * 0.035 : 0;
  return {
    move: 0,
    targetX: ball.x + aimOffset,
    launch: !state.launched
  };
}

ui.bindActions({
  start: startGame,
  retry: startGame,
  title: showTitle
});

window.addEventListener('keydown', e => {
  if (e.code === 'KeyJ' && !e.repeat) ui.toggleJuicePanel();
  if (e.code === 'Space' && !e.repeat) {
    if (game.mode === 'title') startGame();
    else if (game.mode === 'result') startGame();
  }
});
window.addEventListener('resize', () => scene.resize());

showTitle();
if (autoplay) {
  window.setTimeout(startGame, 450);
}

let last = performance.now();
function frame(now) {
  const wallDt = Math.max(0, (now - last) / 1000);
  const realDt = Math.min(0.05, wallDt);
  last = now;
  game.elapsed += realDt;
  const scale = Juice.time.scale();
  const playDt = realDt * scale;

  if ((game.mode === 'playing' || game.mode === 'clearing') && game.state) {
    const controls = autoplay ? botInput(game.state) : input.snapshot();
    const events = step(game.state, controls, playDt);
    consumeEvents(events);
    ui.updateHUD(game.state);
  } else {
    input.snapshot();
  }

  if (game.mode === 'clearing') {
    game.resultTimer -= wallDt;
    if (game.resultTimer <= 0) advanceAfterClear();
  } else if (game.mode === 'ending') {
    game.resultTimer -= wallDt;
    if (game.resultTimer <= 0) finishGame('gameover');
  }

  scene.update(game.state, Math.max(playDt, realDt * 0.25), game.elapsed);
  Juice.update(realDt);
  scene.render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

window.__game = {
  get mode() { return game.mode; },
  get coreState() { return game.state; },
  state() {
    return {
      mode: game.mode,
      stage: game.state?.stage || 0,
      time: game.state?.time || 0,
      score: game.state?.score || 0,
      lives: game.state?.lives || 0,
      launched: Boolean(game.state?.launched),
      litWindows: (game.carry?.litWindows || 0) + (game.state?.litWindows || 0),
      bricksAlive: game.state?.bricks.filter(b => b.alive).length || 0,
      ball: game.state ? { x: game.state.ball.x, y: game.state.ball.y, vx: game.state.ball.vx, vy: game.state.ball.vy } : null
    };
  },
  start: startGame,
  samplePixels: () => scene.samplePixels(),
  juice: Juice,
  ui
};
