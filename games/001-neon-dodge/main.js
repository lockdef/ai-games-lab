/* Neon Dodge renderer / input / audio. Core logic lives in game-core.js. */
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
  let best = loadNumber('neon-dodge-best', 0);
  let muted = loadNumber('neon-dodge-muted', 0) === 1;

  const keys = new Set();
  const pointer = { x: W / 2, active: false, hover: false };
  const particles = [];
  const floaters = [];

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
    audio.master.gain.value = muted ? 0 : 0.22;
    audio.master.connect(audio.ctx.destination);
  }

  function tone(freq, duration, options) {
    if (muted || !audio.ctx || !audio.master) return;
    const opts = options || {};
    const now = audio.ctx.currentTime + (opts.delay || 0);
    const osc = audio.ctx.createOscillator();
    const gain = audio.ctx.createGain();
    osc.type = opts.type || 'sine';
    osc.frequency.setValueAtTime(freq, now);
    if (opts.endFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(1, opts.endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime((opts.gain || 1) * 0.32, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(audio.master);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  function sfx(name) {
    if (muted) return;
    ensureAudio();
    if (!audio.ctx) return;
    if (name === 'start') {
      tone(220, 0.09, { type: 'triangle', endFreq: 440, gain: 0.65 });
      tone(660, 0.11, { type: 'sine', delay: 0.08, gain: 0.42 });
    } else if (name === 'near') {
      tone(920, 0.045, { type: 'square', gain: 0.18 });
    } else if (name === 'milestone') {
      tone(440, 0.07, { type: 'triangle', gain: 0.34 });
      tone(660, 0.07, { type: 'triangle', delay: 0.07, gain: 0.34 });
      tone(880, 0.1, { type: 'triangle', delay: 0.14, gain: 0.36 });
    } else if (name === 'hit') {
      tone(190, 0.32, { type: 'sawtooth', endFreq: 42, gain: 0.85 });
      tone(92, 0.2, { type: 'square', endFreq: 34, gain: 0.36 });
    } else if (name === 'gameover') {
      tone(392, 0.12, { type: 'triangle', delay: 0.12, gain: 0.35 });
      tone(311, 0.12, { type: 'triangle', delay: 0.25, gain: 0.32 });
      tone(233, 0.22, { type: 'triangle', delay: 0.38, gain: 0.32 });
    }
  }

  function updateMuteButton() {
    muteButton.textContent = muted ? '音 OFF' : '音 ON';
    muteButton.setAttribute('aria-pressed', muted ? 'true' : 'false');
    if (audio.master) audio.master.gain.value = muted ? 0 : 0.22;
  }

  function addParticles(x, y, count, color, speed, size) {
    const actualCount = reducedMotion ? Math.ceil(count * 0.35) : count;
    for (let i = 0; i < actualCount; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const velocity = speed * (0.25 + Math.random() * 0.95);
      particles.push({
        x,
        y,
        vx: Math.cos(angle) * velocity,
        vy: Math.sin(angle) * velocity,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.52,
        color,
        size: size * (0.55 + Math.random() * 0.9),
      });
    }
    if (particles.length > 520) particles.splice(0, particles.length - 520);
  }

  function addFloater(text, x, y, color) {
    floaters.push({ text, x, y, color, life: 0, maxLife: 0.85 });
    if (floaters.length > 12) floaters.shift();
  }

  function updateEffects(dt) {
    trauma = Math.max(0, trauma - dt * 2.25);

    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 1 - Math.min(0.9, dt * 3.2);
      p.vy += 150 * dt;
      if (p.life >= p.maxLife) particles.splice(i, 1);
    }

    for (let i = floaters.length - 1; i >= 0; i -= 1) {
      const f = floaters[i];
      f.life += dt;
      f.y -= 46 * dt;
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
    particles.length = 0;
    floaters.length = 0;
    overlay.classList.add('hidden');
    ensureAudio();
    sfx('start');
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
    overlayTitle.textContent = 'ゲームオーバー';
    overlayMessage.textContent = finalScore >= 400
      ? 'すごい集中力！ネオンの嵐を切り抜けた。'
      : finalScore >= 180
        ? 'ナイスドッジ！もう少しで新記録かも？'
        : '練習あるのみ。次はもっと先へ行ける！';
    startButton.textContent = 'もう一度';
    sfx('gameover');

    overlayTimer = window.setTimeout(() => {
      if (mode === 'gameover') overlay.classList.remove('hidden');
    }, 520);
  }

  function showReadyOverlay() {
    overlayTitle.textContent = 'ネオンドッジ';
    overlayMessage.textContent = '落ちてくるネオンをかわして、できるだけ長く生き残ろう。';
    resultLine.hidden = true;
    newBestBadge.hidden = true;
    startButton.textContent = 'スタート';
    overlay.classList.remove('hidden');
  }

  function handleCoreEvents() {
    for (const event of state.events) {
      if (event.type === 'nearMiss') {
        addParticles(event.x, event.y, 10, '#20f6ff', 120, 2.4);
        addFloater(`+${event.bonus}`, event.x, event.y - 28, '#20f6ff');
        trauma = Math.min(1, trauma + 0.08 + event.closeness * 0.05);
        sfx('near');
      } else if (event.type === 'milestone') {
        addFloater(`${event.time}秒！`, W / 2, 116, '#a6ff5e');
        sfx('milestone');
      } else if (event.type === 'hit') {
        addParticles(event.x, event.y, 72, '#ff2fd6', 280, 3.4);
        addParticles(event.x, event.y, 34, '#20f6ff', 210, 2.3);
        trauma = 1;
        sfx('hit');
      } else if (event.type === 'gameOver') {
        finalizeGame();
      }
    }
  }

  function makeStars() {
    const stars = [];
    let seed = 123456789;
    function rnd() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    for (let i = 0; i < 90; i += 1) {
      stars.push({
        x: rnd() * W,
        y: rnd() * H,
        speed: 8 + rnd() * 34,
        size: 0.5 + rnd() * 1.7,
        alpha: 0.18 + rnd() * 0.5,
      });
    }
    return stars;
  }
  const stars = makeStars();

  function drawBackground() {
    const gradient = ctx.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, '#080b20');
    gradient.addColorStop(0.52, '#070816');
    gradient.addColorStop(1, '#120817');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);

    ctx.save();
    for (const star of stars) {
      const y = (star.y + visualTime * star.speed) % H;
      ctx.globalAlpha = star.alpha * (0.72 + 0.28 * Math.sin(visualTime * 3 + star.x));
      ctx.fillStyle = '#c9f8ff';
      ctx.fillRect(star.x, y, star.size, star.size);
    }
    ctx.restore();

    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.strokeStyle = '#214a70';
    ctx.lineWidth = 1;
    const gridOffset = (visualTime * 42) % 42;
    for (let y = -42 + gridOffset; y < H + 42; y += 42) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    for (let x = 0; x <= W; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    ctx.restore();

    const floorGlow = ctx.createRadialGradient(W / 2, H + 40, 10, W / 2, H + 40, 310);
    floorGlow.addColorStop(0, 'rgba(32,246,255,0.26)');
    floorGlow.addColorStop(0.45, 'rgba(255,47,214,0.09)');
    floorGlow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = floorGlow;
    ctx.fillRect(0, 0, W, H);
  }

  function obstacleColor(type) {
    if (type === 'shard') return '#ffde59';
    if (type === 'comet') return '#ff2fd6';
    if (type === 'gate') return '#8d5bff';
    return '#20f6ff';
  }

  function drawObstacle(obstacle) {
    const color = obstacleColor(obstacle.type);
    ctx.save();
    ctx.translate(obstacle.x, obstacle.y);
    ctx.rotate(obstacle.rotation);
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 2.2;

    if (obstacle.type === 'shard') {
      ctx.beginPath();
      ctx.moveTo(0, -obstacle.r * 1.35);
      ctx.lineTo(obstacle.r * 0.95, obstacle.r * 0.78);
      ctx.lineTo(-obstacle.r * 0.95, obstacle.r * 0.78);
      ctx.closePath();
      ctx.globalAlpha = 0.2;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, -obstacle.r * 0.55);
      ctx.lineTo(0, obstacle.r * 0.46);
      ctx.stroke();
    } else if (obstacle.type === 'comet') {
      ctx.rotate(-obstacle.rotation);
      const tail = obstacle.r * 2.8;
      const tailGradient = ctx.createLinearGradient(0, -tail, 0, obstacle.r);
      tailGradient.addColorStop(0, 'rgba(255,47,214,0)');
      tailGradient.addColorStop(1, 'rgba(255,47,214,0.55)');
      ctx.fillStyle = tailGradient;
      ctx.beginPath();
      ctx.moveTo(-obstacle.r * 0.7, 0);
      ctx.lineTo(0, -tail);
      ctx.lineTo(obstacle.r * 0.7, 0);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.34;
      ctx.beginPath();
      ctx.arc(0, 0, obstacle.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#fff0fb';
      ctx.beginPath();
      ctx.arc(0, 0, obstacle.r * 0.72, 0, Math.PI * 2);
      ctx.stroke();
    } else if (obstacle.type === 'gate') {
      ctx.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const angle = (Math.PI / 3) * i;
        const x = Math.cos(angle) * obstacle.r;
        const y = Math.sin(angle) * obstacle.r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.globalAlpha = 0.23;
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
      ctx.rotate(-obstacle.rotation * 1.7);
      ctx.globalAlpha = 0.8;
      ctx.strokeRect(-obstacle.r * 0.42, -obstacle.r * 0.42, obstacle.r * 0.84, obstacle.r * 0.84);
    } else {
      ctx.globalAlpha = 0.24;
      ctx.beginPath();
      ctx.arc(0, 0, obstacle.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(0, 0, obstacle.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 0.9;
      ctx.beginPath();
      ctx.arc(0, 0, obstacle.r * 0.48, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawPlayer() {
    if (state.gameOver) return;
    const p = state.player;
    const tilt = Core._private.clamp(p.vx / 620, -0.45, 0.45);

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(tilt);
    ctx.shadowColor = '#20f6ff';
    ctx.shadowBlur = 22;

    const flame = 14 + Math.sin(visualTime * 34) * 4;
    const flameGradient = ctx.createLinearGradient(0, 8, 0, 28 + flame);
    flameGradient.addColorStop(0, 'rgba(32,246,255,0.85)');
    flameGradient.addColorStop(0.45, 'rgba(255,47,214,0.42)');
    flameGradient.addColorStop(1, 'rgba(255,47,214,0)');
    ctx.fillStyle = flameGradient;
    ctx.beginPath();
    ctx.moveTo(-6, 10);
    ctx.lineTo(0, 28 + flame);
    ctx.lineTo(6, 10);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(10, 23, 42, 0.95)';
    ctx.strokeStyle = '#20f6ff';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(0, -19);
    ctx.lineTo(14, 13);
    ctx.lineTo(0, 7);
    ctx.lineTo(-14, 13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#eefdff';
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.arc(0, -4, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawParticles() {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of particles) {
      const t = 1 - p.life / p.maxLife;
      ctx.globalAlpha = Math.max(0, t);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.35 + t), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawFloaters() {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.font = '900 22px system-ui, sans-serif';
    for (const f of floaters) {
      const t = 1 - f.life / f.maxLife;
      ctx.globalAlpha = Math.max(0, t);
      ctx.fillStyle = f.color;
      ctx.shadowColor = f.color;
      ctx.shadowBlur = 12;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }

  function drawArenaFrame() {
    ctx.save();
    ctx.lineWidth = 3;
    const pulse = 0.55 + Math.sin(visualTime * 2.4) * 0.16;
    ctx.strokeStyle = `rgba(32, 246, 255, ${pulse})`;
    ctx.shadowColor = '#20f6ff';
    ctx.shadowBlur = 16;
    ctx.strokeRect(2, 2, W - 4, H - 4);

    const vignette = ctx.createRadialGradient(W / 2, H / 2, H * 0.2, W / 2, H / 2, H * 0.68);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.46)');
    ctx.fillStyle = vignette;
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
      const amount = trauma * trauma * 15;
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
    visualTime += frameDt;
    updateEffects(frameDt);

    if (mode === 'playing') {
      accumulator += frameDt;
      while (accumulator >= STEP && mode === 'playing') {
        Core.step(state, currentInput(), STEP);
        handleCoreEvents();
        accumulator -= STEP;

        if (!state.gameOver && Math.random() < 0.45) {
          const p = state.player;
          particles.push({
            x: p.x + (Math.random() - 0.5) * 7,
            y: p.y + 14,
            vx: (Math.random() - 0.5) * 24,
            vy: 62 + Math.random() * 42,
            life: 0,
            maxLife: 0.22 + Math.random() * 0.16,
            color: Math.random() < 0.7 ? '#20f6ff' : '#ff2fd6',
            size: 1.2 + Math.random() * 1.8,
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
