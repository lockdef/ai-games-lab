/* Ink Dodge renderer / input / audio. Core logic lives in game-core.js. */
(function () {
  'use strict';

  const Core = window.NeonCore;
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');

  const scoreEl = document.getElementById('score');
  const bestEl = document.getElementById('best');
  const overlay = document.getElementById('overlay');
  const overlayTitle = document.getElementById('overlayTitle');
  const overlayMessage = document.getElementById('overlayMessage');
  const resultLine = document.getElementById('resultLine');
  const finalScoreEl = document.getElementById('finalScore');
  const finalBestEl = document.getElementById('finalBest');
  const newBestBadge = document.getElementById('newBestBadge');
  const startButton = document.getElementById('startButton');
  const restartButton = document.getElementById('restartButton');
  const muteButton = document.getElementById('muteButton');

  const W = Core.WIDTH;
  const H = Core.HEIGHT;
  const STEP = 1 / 60;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const PALETTE = Object.freeze({
    paper: '#f2e7d0',
    paperDeep: '#e5d5b7',
    ink: '#191916',
    red: '#d7352a',
    blue: '#245c88',
    yellow: '#e3a72f',
  });
  const DISPLAY_FONT = '"Dela Gothic One", "Zen Kaku Gothic New", sans-serif';

  let state = Core.createGame(1);
  let mode = 'ready';
  let accumulator = 0;
  let lastTime = performance.now();
  let visualTime = 0;
  let scaleX = 1;
  let scaleY = 1;
  let finalized = false;
  let overlayTimer = 0;
  let trauma = 0;
  let hitStop = 0;
  let best = loadNumber('neon-dodge-best', 0);
  let muted = loadNumber('neon-dodge-muted', 0) === 1;

  const keys = new Set();
  const pointer = { x: W / 2, active: false, hover: false };
  const particles = [];
  const floaters = [];

  function rgba(hex, alpha) {
    const value = hex.replace('#', '');
    const r = parseInt(value.slice(0, 2), 16);
    const g = parseInt(value.slice(2, 4), 16);
    const b = parseInt(value.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }

  function makeSeededRandom(seed) {
    let value = seed >>> 0;
    return function next() {
      value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
      return value / 4294967296;
    };
  }

  function makePaperTexture() {
    const tile = document.createElement('canvas');
    tile.width = 180;
    tile.height = 180;
    const g = tile.getContext('2d');
    const rnd = makeSeededRandom(0x51a7e);

    g.clearRect(0, 0, tile.width, tile.height);
    for (let i = 0; i < 760; i += 1) {
      const shade = rnd() < 0.72 ? PALETTE.ink : PALETTE.blue;
      g.fillStyle = rgba(shade, 0.025 + rnd() * 0.055);
      g.fillRect(rnd() * tile.width, rnd() * tile.height, 0.6 + rnd() * 1.5, 0.6 + rnd() * 1.5);
    }

    g.lineWidth = 0.55;
    for (let i = 0; i < 34; i += 1) {
      const x = rnd() * tile.width;
      const y = rnd() * tile.height;
      const len = 8 + rnd() * 28;
      const angle = -0.45 + rnd() * 0.9;
      g.strokeStyle = rgba(PALETTE.ink, 0.025 + rnd() * 0.028);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + Math.cos(angle) * len, y + Math.sin(angle) * len);
      g.stroke();
    }
    return tile;
  }

  function makeDotTexture(color, spacing, radius, alpha) {
    const tile = document.createElement('canvas');
    tile.width = spacing;
    tile.height = spacing;
    const g = tile.getContext('2d');
    g.fillStyle = rgba(color, alpha);
    g.beginPath();
    g.arc(spacing * 0.5, spacing * 0.5, radius, 0, Math.PI * 2);
    g.fill();
    return tile;
  }

  function makeHatchTexture(color, spacing, width, alpha) {
    const tile = document.createElement('canvas');
    tile.width = spacing;
    tile.height = spacing;
    const g = tile.getContext('2d');
    g.strokeStyle = rgba(color, alpha);
    g.lineWidth = width;
    g.beginPath();
    g.moveTo(-spacing * 0.3, spacing * 1.2);
    g.lineTo(spacing * 1.2, -spacing * 0.3);
    g.stroke();
    return tile;
  }

  const paperPattern = ctx.createPattern(makePaperTexture(), 'repeat');
  const redDotPattern = ctx.createPattern(makeDotTexture(PALETTE.red, 10, 2.2, 0.58), 'repeat');
  const blueDotPattern = ctx.createPattern(makeDotTexture(PALETTE.blue, 9, 1.9, 0.52), 'repeat');
  const inkDotPattern = ctx.createPattern(makeDotTexture(PALETTE.ink, 8, 1.35, 0.48), 'repeat');
  const redHatchPattern = ctx.createPattern(makeHatchTexture(PALETTE.red, 11, 2.2, 0.5), 'repeat');
  const inkHatchPattern = ctx.createPattern(makeHatchTexture(PALETTE.ink, 12, 1.7, 0.34), 'repeat');

  function loadNumber(key, fallback) {
    try {
      const value = Number(window.localStorage.getItem(key));
      return Number.isFinite(value) ? value : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function saveNumber(key, value) {
    try {
      window.localStorage.setItem(key, String(value));
    } catch (_) {
      // localStorageが使えない環境でもゲームは継続する。
    }
  }

  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.max(1, Math.round(rect.width * dpr));
    const pixelHeight = Math.max(1, Math.round(rect.height * dpr));
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    scaleX = canvas.width / W;
    scaleY = canvas.height / H;
  }

  const audio = {
    ctx: null,
    master: null,
  };

  function ensureAudio() {
    if (audio.ctx) {
      if (audio.ctx.state === 'suspended') audio.ctx.resume();
      return;
    }
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    audio.ctx = new AudioContext();
    audio.master = audio.ctx.createGain();
    audio.master.gain.value = muted ? 0 : 0.24;
    audio.master.connect(audio.ctx.destination);
  }

  function tone(freq, duration, options) {
    if (muted || !audio.ctx || !audio.master) return;
    const opts = options || {};
    const now = audio.ctx.currentTime + (opts.delay || 0);
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = opts.type || 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    if (opts.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime((opts.gain || 1) * 0.24, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audio.master);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  function noiseBurst(duration, options) {
    if (muted || !audio.ctx || !audio.master) return;
    const opts = options || {};
    const now = audio.ctx.currentTime + (opts.delay || 0);
    const length = Math.max(1, Math.floor(audio.ctx.sampleRate * duration));
    const buffer = audio.ctx.createBuffer(1, length, audio.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) {
      const decay = 1 - i / length;
      data[i] = (Math.random() * 2 - 1) * decay;
    }
    const source = audio.ctx.createBufferSource();
    const filter = audio.ctx.createBiquadFilter();
    const gain = audio.ctx.createGain();
    source.buffer = buffer;
    filter.type = opts.type || 'bandpass';
    filter.frequency.setValueAtTime(opts.frequency || 1100, now);
    filter.Q.value = opts.q || 0.8;
    gain.gain.setValueAtTime((opts.gain || 1) * 0.26, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(audio.master);
    source.start(now);
  }

  function sfx(name) {
    if (muted) return;
    ensureAudio();
    if (!audio.ctx) return;
    if (name === 'start') {
      noiseBurst(0.08, { frequency: 720, gain: 0.55, q: 1.1 });
      tone(164, 0.08, { type: 'triangle', gain: 0.5, endFreq: 132 });
      noiseBurst(0.07, { frequency: 980, gain: 0.36, delay: 0.09 });
    } else if (name === 'near') {
      noiseBurst(0.035, { frequency: 2100, gain: 0.2, q: 2.2 });
    } else if (name === 'milestone') {
      tone(392, 0.055, { type: 'triangle', gain: 0.32 });
      tone(523, 0.065, { type: 'triangle', delay: 0.06, gain: 0.32 });
      noiseBurst(0.05, { frequency: 1300, gain: 0.22, delay: 0.12 });
    } else if (name === 'hit') {
      noiseBurst(0.28, { type: 'lowpass', frequency: 620, gain: 1.15, q: 0.7 });
      tone(118, 0.24, { type: 'triangle', endFreq: 46, gain: 0.72 });
    } else if (name === 'gameover') {
      noiseBurst(0.09, { frequency: 540, gain: 0.38, delay: 0.15 });
      tone(262, 0.1, { type: 'triangle', delay: 0.17, gain: 0.28 });
      tone(196, 0.17, { type: 'triangle', delay: 0.3, gain: 0.24 });
    }
  }

  function updateMuteButton() {
    muteButton.textContent = muted ? '音 OFF' : '音 ON';
    muteButton.setAttribute('aria-pressed', muted ? 'true' : 'false');
    if (audio.master) audio.master.gain.value = muted ? 0 : 0.24;
  }

  function addParticles(x, y, count, color, speed, size, kind) {
    const actualCount = reducedMotion ? Math.ceil(count * 0.35) : count;
    for (let i = 0; i < actualCount; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const velocity = speed * (0.25 + Math.random() * 0.95);
      const roll = Math.random();
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        life: 0,
        maxLife: 0.34 + Math.random() * 0.55,
        color,
        size: size * (0.55 + Math.random() * 0.95),
        rotation: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 11,
        kind: kind || (roll < 0.42 ? 'splat' : roll < 0.75 ? 'chip' : 'strip'),
        seed: Math.random() * 100,
      });
    }
    if (particles.length > 520) particles.splice(0, particles.length - 520);
  }

  function addFloater(text, x, y, color) {
    floaters.push({ text, x, y, color, life: 0, maxLife: 0.9 });
    if (floaters.length > 12) floaters.shift();
  }

  function updateEffects(dt) {
    trauma = Math.max(0, trauma - dt * 2.1);

    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rotation += p.spin * dt;
      p.vx *= 1 - Math.min(0.9, dt * 3.4);
      p.vy += 210 * dt;
      if (p.life >= p.maxLife) particles.splice(i, 1);
    }

    for (let i = floaters.length - 1; i >= 0; i -= 1) {
      const f = floaters[i];
      f.life += dt;
      f.y -= 38 * dt;
      if (f.life >= f.maxLife) floaters.splice(i, 1);
    }
  }

  function currentInput() {
    const left = keys.has('ArrowLeft') || keys.has('KeyA');
    const right = keys.has('ArrowRight') || keys.has('KeyD');
    const move = (right ? 1 : 0) - (left ? 1 : 0);
    if (move !== 0) return { move };
    if (pointer.active || pointer.hover) return { targetX: pointer.x };
    return { move: 0 };
  }

  function randomSeed() {
    return (Math.random() * 4294967296) >>> 0;
  }

  function startGame() {
    window.clearTimeout(overlayTimer);
    state = Core.createGame(randomSeed());
    mode = 'playing';
    finalized = false;
    accumulator = 0;
    trauma = 0;
    hitStop = 0;
    particles.length = 0;
    floaters.length = 0;
    overlay.classList.add('hidden');
    ensureAudio();
    sfx('start');
  }

  function setOverlayTitle(text) {
    overlayTitle.textContent = text;
    overlayTitle.dataset.text = text;
  }

  function finalizeGame() {
    if (finalized) return;
    finalized = true;
    mode = 'gameover';

    const finalScore = state.finalScore;
    const isNewBest = finalScore > best;
    if (isNewBest) {
      best = finalScore;
      saveNumber('neon-dodge-best', best);
    }

    finalScoreEl.textContent = String(finalScore);
    finalBestEl.textContent = String(best);
    bestEl.textContent = String(best);
    resultLine.hidden = false;
    newBestBadge.hidden = !isNewBest;
    setOverlayTitle('ゲームオーバー');
    overlayMessage.textContent = finalScore >= 400
      ? '見事な刷り上がり。インクの嵐を紙一枚で抜け切った。'
      : finalScore >= 180
        ? '良い見当合わせだった。次はさらに長く刷り続けられる。'
        : '版ズレ発生。指先を合わせて、もう一度刷り直そう。';
    startButton.textContent = 'もう一度刷る';
    sfx('gameover');

    overlayTimer = window.setTimeout(() => {
      if (mode === 'gameover') overlay.classList.remove('hidden');
    }, 560);
  }

  function showReadyOverlay() {
    setOverlayTitle('インクドッジ');
    overlayMessage.textContent = '落ちてくるインクの型紙をかわして、できるだけ長く刷り続けよう。';
    resultLine.hidden = true;
    newBestBadge.hidden = true;
    startButton.textContent = '印刷スタート';
    overlay.classList.remove('hidden');
  }

  function handleCoreEvents() {
    for (const event of state.events) {
      if (event.type === 'nearMiss') {
        addParticles(event.x, event.y, 8, PALETTE.blue, 105, 2.2, 'chip');
        addFloater(`+${event.bonus}`, event.x, event.y - 30, PALETTE.blue);
        trauma = Math.min(1, trauma + 0.07 + event.closeness * 0.04);
        sfx('near');
      } else if (event.type === 'milestone') {
        addFloater(`${event.time}秒！`, W / 2, 116, PALETTE.red);
        sfx('milestone');
      } else if (event.type === 'hit') {
        addParticles(event.x, event.y, 52, PALETTE.red, 250, 3.5, 'chip');
        addParticles(event.x, event.y, 34, PALETTE.ink, 210, 2.9, 'splat');
        addParticles(event.x, event.y, 18, PALETTE.blue, 160, 2.2, 'strip');
        trauma = 1;
        hitStop = reducedMotion ? 0 : 0.105;
        sfx('hit');
      } else if (event.type === 'gameOver') {
        finalizeGame();
      }
    }
  }

  function makePrintDots() {
    const dots = [];
    const rnd = makeSeededRandom(0xdecaf);
    for (let i = 0; i < 64; i += 1) {
      const side = rnd() < 0.5 ? 0 : 1;
      dots.push({
        x: side === 0 ? 12 + rnd() * 62 : W - 74 + rnd() * 62,
        y: rnd() * H,
        speed: 7 + rnd() * 21,
        radius: 1.2 + rnd() * 3.8,
        color: rnd() < 0.58 ? PALETTE.blue : PALETTE.red,
        alpha: 0.12 + rnd() * 0.19,
      });
    }
    return dots;
  }
  const printDots = makePrintDots();

  function clippedFill(pathFn, fillStyle) {
    ctx.save();
    ctx.beginPath();
    pathFn();
    ctx.clip();
    ctx.fillStyle = fillStyle;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function drawLargeHalftoneCircle(x, y, radius, color, pattern) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.clip();
    ctx.fillStyle = rgba(color, 0.12);
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.fillStyle = pattern;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    ctx.restore();
  }

  function drawBackground() {
    ctx.fillStyle = PALETTE.paper;
    ctx.fillRect(0, 0, W, H);

    const drift = reducedMotion ? 0 : visualTime;
    const slowY = Math.sin(drift * 0.16) * 12;
    drawLargeHalftoneCircle(W - 66, 78 + slowY, 128, PALETTE.blue, blueDotPattern);
    drawLargeHalftoneCircle(42, H - 122 - slowY * 0.7, 145, PALETTE.red, redDotPattern);

    ctx.save();
    ctx.translate(W * 0.5, H * 0.42 + slowY * 0.35);
    ctx.rotate(-0.08);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 104px ${DISPLAY_FONT}`;
    ctx.globalAlpha = 0.052;
    ctx.fillStyle = PALETTE.blue;
    ctx.fillText('INK', 4, -4);
    ctx.globalAlpha = 0.046;
    ctx.fillStyle = PALETTE.red;
    ctx.fillText('INK', -3, 3);
    ctx.font = `900 34px ${DISPLAY_FONT}`;
    ctx.globalAlpha = 0.06;
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText('DODGE', 0, 58);
    ctx.restore();

    ctx.save();
    ctx.strokeStyle = rgba(PALETTE.ink, 0.08);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(W * 0.5, H * 0.42 + slowY * 0.35, 151, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = rgba(PALETTE.red, 0.07);
    ctx.beginPath();
    ctx.arc(W * 0.5 + 4, H * 0.42 + slowY * 0.35 - 3, 160, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.fillStyle = rgba(PALETTE.yellow, 0.16);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(112, 0);
    ctx.lineTo(0, 150);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = rgba(PALETTE.blue, 0.11);
    ctx.beginPath();
    ctx.moveTo(W, H - 190);
    ctx.lineTo(W, H);
    ctx.lineTo(W - 142, H);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.save();
    for (const dot of printDots) {
      const y = (dot.y + drift * dot.speed) % (H + 30) - 15;
      ctx.globalAlpha = dot.alpha;
      ctx.fillStyle = dot.color;
      ctx.beginPath();
      ctx.arc(dot.x, y, dot.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = rgba(PALETTE.ink, 0.72);
    ctx.fillRect(23, 0, 3, H);
    ctx.fillRect(W - 26, 0, 3, H);
    ctx.fillStyle = rgba(PALETTE.red, 0.55);
    ctx.fillRect(31, 0, 2, H);
    ctx.fillStyle = rgba(PALETTE.blue, 0.55);
    ctx.fillRect(W - 33, 0, 2, H);
    ctx.restore();

    ctx.save();
    ctx.fillStyle = rgba(PALETTE.paperDeep, 0.52);
    ctx.fillRect(0, H - 104, W, 104);
    clippedFill(() => ctx.rect(0, H - 104, W, 104), inkHatchPattern);
    ctx.strokeStyle = rgba(PALETTE.ink, 0.72);
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, H - 104);
    ctx.lineTo(W, H - 104);
    ctx.stroke();
    ctx.restore();

    if (!reducedMotion) {
      ctx.save();
      const bandY = ((visualTime * 18) % (H + 160)) - 80;
      ctx.globalAlpha = 0.34;
      ctx.translate(0, bandY);
      ctx.rotate(-0.055);
      ctx.fillStyle = redHatchPattern;
      ctx.fillRect(-30, 0, W + 60, 22);
      ctx.restore();
    }

    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = paperPattern;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function polygon(points) {
    ctx.beginPath();
    ctx.moveTo(points[0][0], points[0][1]);
    for (let i = 1; i < points.length; i += 1) ctx.lineTo(points[i][0], points[i][1]);
    ctx.closePath();
  }

  function fillAndStroke(fillStyle, strokeStyle, lineWidth) {
    ctx.fillStyle = fillStyle;
    ctx.fill();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lineWidth;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  function drawOrb(obstacle) {
    const r = obstacle.r;
    ctx.rotate(obstacle.rotation * 0.22);

    ctx.save();
    ctx.translate(3.2, -2.2);
    ctx.globalAlpha = 0.52;
    ctx.fillStyle = PALETTE.blue;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    fillAndStroke(PALETTE.red, PALETTE.ink, 2.8);

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r - 1, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalAlpha = 0.48;
    ctx.fillStyle = inkDotPattern;
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();

    ctx.fillStyle = PALETTE.paper;
    ctx.beginPath();
    ctx.arc(r * 0.28, -r * 0.22, Math.max(2.5, r * 0.19), 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function drawShard(obstacle) {
    const r = obstacle.r;
    ctx.rotate(obstacle.rotation);
    const points = [[0, -r * 1.42], [r * 1.02, r * 0.82], [-r * 0.92, r * 0.74]];

    ctx.save();
    ctx.translate(3, -2);
    ctx.globalAlpha = 0.48;
    polygon(points);
    ctx.fillStyle = PALETTE.blue;
    ctx.fill();
    ctx.restore();

    polygon(points);
    fillAndStroke(PALETTE.red, PALETTE.ink, 2.7);

    ctx.save();
    polygon(points);
    ctx.clip();
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = redHatchPattern;
    ctx.fillRect(-r * 1.2, -r * 1.5, r * 2.4, r * 2.6);
    ctx.restore();

    ctx.fillStyle = PALETTE.yellow;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(r * 0.24, r * 0.18);
    ctx.lineTo(-r * 0.24, r * 0.18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  function drawComet(obstacle) {
    const r = obstacle.r;
    ctx.rotate(Core._private.clamp(obstacle.vx / 260, -0.34, 0.34));

    ctx.save();
    ctx.fillStyle = PALETTE.ink;
    for (let i = 0; i < 3; i += 1) {
      const width = r * (1.25 - i * 0.24);
      const y = -r * (2.55 - i * 0.58);
      ctx.globalAlpha = 0.72 - i * 0.14;
      ctx.fillRect(-width / 2, y, width, r * 0.22);
    }
    ctx.fillStyle = PALETTE.red;
    ctx.globalAlpha = 0.82;
    ctx.fillRect(-r * 0.45, -r * 2.76, r * 0.9, r * 0.25);
    ctx.restore();

    ctx.save();
    ctx.translate(2.6, -2);
    ctx.globalAlpha = 0.48;
    ctx.fillStyle = PALETTE.blue;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.02, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    polygon([[0, -r * 1.12], [r * 0.95, 0], [0, r * 1.12], [-r * 0.95, 0]]);
    fillAndStroke(PALETTE.red, PALETTE.ink, 2.5);
    ctx.fillStyle = PALETTE.paper;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawGate(obstacle) {
    const r = obstacle.r;
    ctx.rotate(obstacle.rotation * 0.12);

    ctx.save();
    ctx.translate(3, -2.4);
    ctx.globalAlpha = 0.42;
    ctx.fillStyle = PALETTE.red;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    fillAndStroke(PALETTE.yellow, PALETTE.ink, 3);

    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
    ctx.clip();
    ctx.rotate(-0.68);
    ctx.fillStyle = PALETTE.red;
    ctx.fillRect(-r * 1.2, -r * 0.3, r * 2.4, r * 0.6);
    ctx.fillStyle = rgba(PALETTE.ink, 0.78);
    ctx.fillRect(-r * 1.2, r * 0.38, r * 2.4, r * 0.12);
    ctx.restore();

    ctx.fillStyle = PALETTE.paper;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  function drawObstacle(obstacle) {
    ctx.save();
    ctx.translate(obstacle.x, obstacle.y);
    if (obstacle.type === 'shard') drawShard(obstacle);
    else if (obstacle.type === 'comet') drawComet(obstacle);
    else if (obstacle.type === 'gate') drawGate(obstacle);
    else drawOrb(obstacle);
    ctx.restore();
  }

  function drawPlayer() {
    if (state.gameOver) return;
    const p = state.player;
    const speedRatio = Core._private.clamp(Math.abs(p.vx) / 520, 0, 1);
    const tilt = Core._private.clamp(p.vx / 640, -0.48, 0.48);
    const squashX = 1 + speedRatio * 0.18;
    const squashY = 1 - speedRatio * 0.11;
    const bob = reducedMotion ? 0 : Math.sin(visualTime * 10) * 1.2;
    const body = [[0, -24], [17, 15], [5, 10], [0, 18], [-5, 10], [-17, 15]];

    ctx.save();
    ctx.translate(p.x, p.y + bob);
    ctx.rotate(tilt);
    ctx.scale(squashX, squashY);

    ctx.save();
    ctx.translate(3.4, -2.6);
    ctx.globalAlpha = 0.62;
    polygon(body);
    ctx.fillStyle = PALETTE.blue;
    ctx.fill();
    ctx.restore();

    polygon(body);
    fillAndStroke(PALETTE.paper, PALETTE.ink, 3);

    ctx.fillStyle = PALETTE.blue;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.moveTo(0, -17);
    ctx.lineTo(8, 9);
    ctx.lineTo(0, 5);
    ctx.lineTo(-8, 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.red;
    ctx.beginPath();
    ctx.moveTo(0, 7);
    ctx.lineTo(4, 15);
    ctx.lineTo(-4, 15);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = PALETTE.paper;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, -5, 3.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  function drawSplatParticle(p, alpha) {
    const points = [];
    const count = 7;
    for (let i = 0; i < count; i += 1) {
      const angle = (Math.PI * 2 * i) / count;
      const wobble = 0.66 + 0.34 * Math.abs(Math.sin(p.seed + i * 1.7));
      points.push([Math.cos(angle) * p.size * wobble, Math.sin(angle) * p.size * wobble]);
    }
    ctx.globalAlpha = alpha;
    polygon(points);
    ctx.fillStyle = p.color;
    ctx.fill();
    if (p.size > 2.4) {
      ctx.strokeStyle = rgba(PALETTE.ink, alpha * 0.75);
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
  }

  function drawParticles() {
    ctx.save();
    for (const p of particles) {
      const t = Math.max(0, 1 - p.life / p.maxLife);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      if (p.kind === 'splat') {
        drawSplatParticle(p, t);
      } else if (p.kind === 'strip') {
        ctx.globalAlpha = t;
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 1.8, -p.size * 0.35, p.size * 3.6, p.size * 0.7);
      } else {
        ctx.globalAlpha = t;
        polygon([[0, -p.size], [p.size * 0.9, p.size * 0.7], [-p.size * 0.9, p.size * 0.7]]);
        ctx.fillStyle = p.color;
        ctx.fill();
      }
      ctx.restore();
    }
    ctx.restore();
  }

  function drawFloaters() {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `900 22px ${DISPLAY_FONT}`;
    for (const f of floaters) {
      const t = Math.max(0, 1 - f.life / f.maxLife);
      ctx.globalAlpha = t * 0.55;
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x + 2.5, f.y + 2);
      ctx.globalAlpha = t;
      ctx.fillStyle = PALETTE.ink;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }

  function drawCropMark(x, y, horizontal, vertical) {
    ctx.beginPath();
    ctx.moveTo(x - horizontal * 18, y);
    ctx.lineTo(x - horizontal * 6, y);
    ctx.moveTo(x, y - vertical * 18);
    ctx.lineTo(x, y - vertical * 6);
    ctx.stroke();
  }

  function drawArenaFrame() {
    ctx.save();
    ctx.lineWidth = 4;
    ctx.strokeStyle = PALETTE.ink;
    ctx.strokeRect(7, 7, W - 14, H - 14);

    ctx.globalAlpha = 0.58;
    ctx.lineWidth = 1.7;
    ctx.strokeStyle = PALETTE.red;
    ctx.strokeRect(11.5, 11.5, W - 23, H - 23);
    ctx.strokeStyle = PALETTE.blue;
    ctx.strokeRect(4.5, 4.5, W - 9, H - 9);

    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 2;
    ctx.strokeStyle = PALETTE.ink;
    drawCropMark(31, 31, -1, -1);
    drawCropMark(W - 31, 31, 1, -1);
    drawCropMark(31, H - 31, -1, 1);
    drawCropMark(W - 31, H - 31, 1, 1);

    ctx.globalAlpha = 0.78;
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(W - 48, H - 47, 11, 0, Math.PI * 2);
    ctx.moveTo(W - 48, H - 61);
    ctx.lineTo(W - 48, H - 33);
    ctx.moveTo(W - 62, H - 47);
    ctx.lineTo(W - 34, H - 47);
    ctx.stroke();
    ctx.fillStyle = PALETTE.red;
    ctx.beginPath();
    ctx.arc(W - 48, H - 47, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = paperPattern;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function render() {
    resizeCanvas();
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.clearRect(0, 0, W, H);

    let shakeX = 0;
    let shakeY = 0;
    if (!reducedMotion && trauma > 0) {
      const amount = trauma * trauma * 11;
      shakeX = (Math.random() - 0.5) * amount;
      shakeY = (Math.random() - 0.5) * amount;
    }

    ctx.save();
    ctx.translate(shakeX, shakeY);
    drawBackground();
    for (const obstacle of state.obstacles) drawObstacle(obstacle);
    drawPlayer();
    drawParticles();
    drawFloaters();
    drawArenaFrame();
    ctx.restore();
  }

  function updateHud() {
    scoreEl.textContent = String(Math.floor(state.score));
    bestEl.textContent = String(best);
  }

  function frame(now) {
    window.requestAnimationFrame(frame);
    const frameDt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
    lastTime = now;

    let effectDt = frameDt;
    if (hitStop > 0) {
      hitStop = Math.max(0, hitStop - frameDt);
      effectDt = 0;
      visualTime += frameDt * 0.08;
    } else {
      visualTime += frameDt;
    }
    updateEffects(effectDt);

    if (mode === 'playing') {
      accumulator += frameDt;
      while (accumulator >= STEP && mode === 'playing') {
        Core.step(state, currentInput(), STEP);
        handleCoreEvents();
        accumulator -= STEP;

        if (!state.gameOver && Math.random() < 0.42) {
          const p = state.player;
          const roll = Math.random();
          particles.push({
            x: p.x + (Math.random() - 0.5) * 8,
            y: p.y + 17,
            vx: (Math.random() - 0.5) * 26 - p.vx * 0.06,
            vy: 60 + Math.random() * 46,
            life: 0,
            maxLife: 0.2 + Math.random() * 0.15,
            color: roll < 0.62 ? PALETTE.blue : roll < 0.9 ? PALETTE.ink : PALETTE.red,
            size: 1.2 + Math.random() * 1.8,
            rotation: Math.random() * Math.PI * 2,
            spin: (Math.random() - 0.5) * 7,
            kind: roll < 0.68 ? 'strip' : 'chip',
            seed: Math.random() * 100,
          });
        }
      }
      if (accumulator > STEP * 4) accumulator = STEP * 4;
    }

    updateHud();
    render();
  }

  function canvasXFromEvent(event) {
    const rect = canvas.getBoundingClientRect();
    return Core._private.clamp(((event.clientX - rect.left) / rect.width) * W, 0, W);
  }

  window.addEventListener('keydown', (event) => {
    if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD', 'Space', 'Enter'].includes(event.code)) {
      event.preventDefault();
    }
    if (['ArrowLeft', 'ArrowRight', 'KeyA', 'KeyD'].includes(event.code)) {
      keys.add(event.code);
    }
    if ((event.code === 'Space' || event.code === 'Enter') && !event.repeat && mode !== 'playing') {
      startGame();
    }
  });

  window.addEventListener('keyup', (event) => {
    keys.delete(event.code);
  });

  window.addEventListener('blur', () => {
    keys.clear();
    pointer.active = false;
  });

  canvas.addEventListener('pointerdown', (event) => {
    pointer.x = canvasXFromEvent(event);
    pointer.active = true;
    pointer.hover = true;
    canvas.setPointerCapture(event.pointerId);
    event.preventDefault();
  });

  canvas.addEventListener('pointermove', (event) => {
    pointer.x = canvasXFromEvent(event);
    pointer.hover = true;
  });

  canvas.addEventListener('pointerup', (event) => {
    pointer.x = canvasXFromEvent(event);
    pointer.active = false;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
  });

  canvas.addEventListener('pointercancel', () => {
    pointer.active = false;
  });

  canvas.addEventListener('pointerleave', () => {
    pointer.hover = false;
    if (!pointer.active) pointer.x = W / 2;
  });

  startButton.addEventListener('click', startGame);
  restartButton.addEventListener('click', startGame);

  muteButton.addEventListener('click', () => {
    muted = !muted;
    saveNumber('neon-dodge-muted', muted ? 1 : 0);
    if (!muted) ensureAudio();
    updateMuteButton();
  });

  document.addEventListener('visibilitychange', () => {
    lastTime = performance.now();
    accumulator = 0;
  });

  window.addEventListener('resize', resizeCanvas);

  updateMuteButton();
  bestEl.textContent = String(best);
  showReadyOverlay();
  resizeCanvas();
  window.requestAnimationFrame(frame);
})();
