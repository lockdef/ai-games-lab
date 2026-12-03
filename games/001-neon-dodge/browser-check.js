#!/usr/bin/env node
/* Dependency-free headless Chrome smoke test using the DevTools protocol. */
'use strict';

const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

function findChrome() {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  for (const candidate of ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser']) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForJson(port, timeoutMs) {
  const started = Date.now();
  let lastError = null;
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (response.ok) return await response.json();
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await delay(100);
  }
  throw lastError || new Error('DevTools endpoint did not start');
}

function connectCdp(webSocketUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(webSocketUrl);
    const pending = new Map();
    const listeners = new Map();
    let nextId = 1;

    const client = {
      send(method, params) {
        const id = nextId;
        nextId += 1;
        ws.send(JSON.stringify({ id, method, params: params || {} }));
        return new Promise((res, rej) => pending.set(id, { res, rej, method }));
      },
      on(method, handler) {
        if (!listeners.has(method)) listeners.set(method, []);
        listeners.get(method).push(handler);
      },
      close() {
        try { ws.close(); } catch (_) { /* noop */ }
      },
    };

    ws.addEventListener('open', () => resolve(client), { once: true });
    ws.addEventListener('error', () => reject(new Error('WebSocket connection failed')), { once: true });
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(event.data);
      if (message.id && pending.has(message.id)) {
        const request = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) request.rej(new Error(`${request.method}: ${message.error.message}`));
        else request.res(message.result || {});
        return;
      }
      const handlers = listeners.get(message.method) || [];
      for (const handler of handlers) handler(message.params || {});
    });
  });
}

async function main() {
  const chromeBin = findChrome();
  if (!chromeBin) {
    console.log('BROWSER CHECK SKIPPED: Chrome/Chromium not found');
    return;
  }

  const port = 19000 + Math.floor(Math.random() * 18000);
  const profile = fs.mkdtempSync(path.join(__dirname, '.chrome-profile-'));
  const chrome = spawn(chromeBin, [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--disable-extensions',
    '--mute-audio',
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    'about:blank',
  ], { stdio: ['ignore', 'ignore', 'pipe'] });

  let stderr = '';
  chrome.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
    if (stderr.length > 6000) stderr = stderr.slice(-6000);
  });

  let client = null;
  try {
    const targets = await waitForJson(port, 7000);
    const page = targets.find((target) => target.type === 'page');
    if (!page) throw new Error('no page target exposed by Chrome');

    client = await connectCdp(page.webSocketDebuggerUrl);
    const errors = [];
    let loaded = false;

    client.on('Runtime.exceptionThrown', (params) => {
      const details = params.exceptionDetails || {};
      errors.push(`exception: ${details.text || 'unknown'} ${details.exception?.description || ''}`.trim());
    });
    client.on('Runtime.consoleAPICalled', (params) => {
      if (params.type === 'error') {
        const text = (params.args || []).map((arg) => arg.value ?? arg.description ?? arg.type).join(' ');
        errors.push(`console.error: ${text}`);
      }
    });
    client.on('Page.loadEventFired', () => {
      loaded = true;
    });

    await client.send('Runtime.enable');
    await client.send('Page.enable');
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 540,
      height: 920,
      deviceScaleFactor: 1,
      mobile: false,
    });

    // 乱数シードだけを固定し、静止プレイヤーが数秒後に必ず衝突する
    // deterministic な browser テストにする。ゲーム側の乱数実装は変えない。
    await client.send('Page.addScriptToEvaluateOnNewDocument', {
      source: 'Math.random = () => 28 / 4294967296;',
    });

    const fileUrl = `file://${path.join(__dirname, 'index.html')}`;
    await client.send('Page.navigate', { url: fileUrl });

    const waitStart = Date.now();
    while (!loaded && Date.now() - waitStart < 5000) await delay(50);
    if (!loaded) throw new Error('page load event timed out');

    await delay(500);
    const bootCheck = await client.send('Runtime.evaluate', {
      expression: `({
        title: document.title,
        hasCore: !!window.NeonCore,
        canvasVisible: !!document.getElementById('gameCanvas'),
        canvasWidth: document.getElementById('gameCanvas')?.width || 0,
        overlayVisible: !document.getElementById('overlay')?.classList.contains('hidden')
      })`,
      returnByValue: true,
    });
    const boot = bootCheck.result?.value || {};
    if (!boot.hasCore || !boot.canvasVisible || boot.canvasWidth <= 0 || !boot.overlayVisible) {
      throw new Error(`unexpected boot state: ${JSON.stringify(boot)}`);
    }

    await client.send('Runtime.evaluate', {
      expression: `document.getElementById('startButton').click()`,
      returnByValue: true,
    });
    await delay(900);

    const playCheck = await client.send('Runtime.evaluate', {
      expression: `({
        overlayHidden: document.getElementById('overlay').classList.contains('hidden'),
        scoreText: document.getElementById('score').textContent,
        canvasPixels: document.getElementById('gameCanvas').width * document.getElementById('gameCanvas').height
      })`,
      returnByValue: true,
    });
    const play = playCheck.result?.value || {};
    if (!play.overlayHidden || play.canvasPixels <= 0) {
      throw new Error(`unexpected play state: ${JSON.stringify(play)}`);
    }

    let gameoverState = null;
    const gameoverStart = Date.now();
    while (Date.now() - gameoverStart < 7500) {
      const result = await client.send('Runtime.evaluate', {
        expression: `({
          title: document.getElementById('overlayTitle').textContent,
          overlayVisible: !document.getElementById('overlay').classList.contains('hidden'),
          finalScore: document.getElementById('finalScore').textContent,
          finalBest: document.getElementById('finalBest').textContent
        })`,
        returnByValue: true,
      });
      gameoverState = result.result?.value || {};
      if (gameoverState.overlayVisible && gameoverState.title === 'ゲームオーバー') break;
      await delay(180);
    }
    if (!gameoverState?.overlayVisible || gameoverState.title !== 'ゲームオーバー') {
      throw new Error(`game-over overlay did not appear: ${JSON.stringify(gameoverState)}`);
    }
    if (Number(gameoverState.finalScore) <= 0 || gameoverState.finalBest !== gameoverState.finalScore) {
      throw new Error(`unexpected result scores: ${JSON.stringify(gameoverState)}`);
    }

    await client.send('Runtime.evaluate', {
      expression: `document.getElementById('restartButton').click()`,
      returnByValue: true,
    });
    await delay(160);
    const restartCheck = await client.send('Runtime.evaluate', {
      expression: `document.getElementById('overlay').classList.contains('hidden')`,
      returnByValue: true,
    });
    if (restartCheck.result?.value !== true) {
      throw new Error('restart button did not start a new run');
    }

    if (errors.length) {
      throw new Error(`browser console errors:\n${errors.join('\n')}`);
    }

    if (process.env.SCREENSHOT) {
      const screenshot = await client.send('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(path.resolve(process.env.SCREENSHOT), Buffer.from(screenshot.data, 'base64'));
    }

    console.log(`BROWSER CHECK PASSED: ${boot.title}; score after start=${play.scoreText}; gameover score=${gameoverState.finalScore}`);
  } catch (error) {
    console.error('BROWSER CHECK FAILED');
    console.error(error.message);
    if (stderr.trim()) console.error(`Chrome stderr tail:\n${stderr.trim().slice(-1200)}`);
    process.exitCode = 1;
  } finally {
    if (client) client.close();
    chrome.kill('SIGTERM');
    await delay(150);
    if (!chrome.killed) chrome.kill('SIGKILL');
    fs.rmSync(profile, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error('BROWSER CHECK FAILED');
  console.error(error.stack || error.message);
  process.exitCode = 1;
});
