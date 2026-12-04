import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, rm, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const shots = path.join(root, 'shots');
const chromeBin = process.env.CHROME_BIN || '/opt/google/chrome/chrome';
const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.png', 'image/png'], ['.json', 'application/json']
]);

function serveStatic() {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://local');
      let file = path.normalize(decodeURIComponent(url.pathname));
      if (file === '/' || file === '\\') file = '/index.html';
      const full = path.join(root, file);
      if (!full.startsWith(root)) throw new Error('bad path');
      const data = await readFile(full);
      res.writeHead(200, { 'content-type': MIME.get(path.extname(full)) || 'application/octet-stream' });
      res.end(data);
    } catch {
      res.writeHead(404);
      res.end('not found');
    }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

class CDP {
  constructor(url) {
    this.ws = new WebSocket(url);
    this.seq = 0;
    this.pending = new Map();
    this.listeners = new Map();
    this.opened = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', e => {
      const msg = JSON.parse(e.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(msg.error.message)) : resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.method) || []) fn(msg.params, msg.sessionId);
      }
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  async send(method, params = {}, sessionId = undefined) {
    await this.opened;
    const id = ++this.seq;
    this.ws.send(JSON.stringify({ id, method, params, sessionId }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  close() { try { this.ws.close(); } catch {} }
}

async function waitFor(fn, timeout, label) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await new Promise(r => setTimeout(r, 120));
  }
  throw new Error(`timeout waiting for ${label}${last ? `: ${last}` : ''}`);
}

async function main() {
  if (!existsSync(chromeBin)) throw new Error(`Chrome not found at ${chromeBin}`);
  await mkdir(shots, { recursive: true });
  const server = await serveStatic();
  const appPort = server.address().port;
  const debugPort = 20000 + Math.floor(Math.random() * 20000);
  const userDir = await mkdtemp(path.join(os.tmpdir(), 'kirie-chrome-'));
  const chromeEnv = { ...process.env };
  delete chromeEnv.DISPLAY;
  const chrome = spawn(chromeBin, [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-gl=angle',
    '--window-size=1280,720', '--hide-scrollbars', '--mute-audio',
    `--remote-debugging-port=${debugPort}`, `--user-data-dir=${userDir}`, 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'], env: chromeEnv });
  let chromeErr = '';
  chrome.stderr.on('data', d => { chromeErr += d; });

  let cdp, chromeExited = false;
  chrome.on('exit', () => { chromeExited = true; });
  try {
    await waitFor(async () => {
      try { return await fetch(`http://127.0.0.1:${debugPort}/json/version`).then(r => r.json()); }
      catch { return null; }
    }, 10000, 'Chrome DevTools endpoint');
    const version = await fetch(`http://127.0.0.1:${debugPort}/json/version`).then(r => r.json());
    cdp = new CDP(version.webSocketDebuggerUrl);
    await cdp.opened;

    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const errors = [];
    cdp.on('Runtime.consoleAPICalled', p => {
      if (p.type === 'error') {
        const text = p.args?.map(a => a.value ?? a.description ?? '').join(' ') || 'console error';
        if (!/fonts\.(googleapis|gstatic)/.test(text)) errors.push(text);
      }
    });
    cdp.on('Runtime.exceptionThrown', p => errors.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception'));
    cdp.on('Log.entryAdded', p => {
      const text = p.entry?.text || '';
      if (p.entry?.level === 'error' && !/fonts\.(googleapis|gstatic)/.test(text)) errors.push(text);
    });

    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('Log.enable', {}, sessionId);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }, sessionId);
    const evaluate = async expression => {
      const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    const navigateAndWait = async url => {
      const loaded = new Promise(resolve => {
        const off = params => { if (!params.sessionId) resolve(); };
        cdp.on('Page.loadEventFired', off);
        setTimeout(resolve, 8000);
      });
      await cdp.send('Page.navigate', { url }, sessionId);
      await loaded;
    };

    await navigateAndWait(`http://127.0.0.1:${appPort}/index.html`);
    await waitFor(() => evaluate('window.__game ? window.__game.state().mode : null').catch(() => null), 12000, 'game hook').catch(async err => {
      const ready = await evaluate('document.readyState').catch(() => 'evaluate-failed');
      throw new Error(`${err.message}; readyState=${ready}; console=${errors.join(' / ') || 'none'}`);
    });
    await new Promise(r => setTimeout(r, 1200));
    const titlePixels = await evaluate('window.__game.samplePixels()');
    if (!titlePixels || titlePixels.unique < 18 || titlePixels.bright < 20) {
      throw new Error(`title canvas appears blank or flat: ${JSON.stringify(titlePixels)}`);
    }
    const shot1 = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    await writeFile(path.join(shots, 'title.png'), Buffer.from(shot1.data, 'base64'));

    const key = async (type, keyName, code, vk) => cdp.send('Input.dispatchKeyEvent', {
      type, key: keyName, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk
    }, sessionId);
    await key('keyDown', ' ', 'Space', 32);
    await key('keyUp', ' ', 'Space', 32);
    await waitFor(async () => (await evaluate('window.__game.state()')).mode === 'playing', 3000, 'playing mode');
    await key('keyDown', ' ', 'Space', 32);
    await key('keyUp', ' ', 'Space', 32);
    await waitFor(async () => (await evaluate('window.__game.state()')).launched, 3000, 'ball launch');
    await key('keyDown', 'ArrowRight', 'ArrowRight', 39);
    await new Promise(r => setTimeout(r, 550));
    await key('keyUp', 'ArrowRight', 'ArrowRight', 39);
    await key('keyDown', 'ArrowLeft', 'ArrowLeft', 37);
    await new Promise(r => setTimeout(r, 350));
    await key('keyUp', 'ArrowLeft', 'ArrowLeft', 37);
    await new Promise(r => setTimeout(r, 900));
    const manualState = await evaluate('window.__game.state()');
    if (!(manualState.time > 0.25)) throw new Error(`game time did not advance: ${manualState.time}`);

    await key('keyDown', 'j', 'KeyJ', 74);
    await key('keyUp', 'j', 'KeyJ', 74);
    await new Promise(r => setTimeout(r, 160));
    const panelVisible = await evaluate(`!document.getElementById('juicePanel').classList.contains('hidden')`);
    if (!panelVisible) throw new Error('juice panel did not open with J');
    await evaluate(`document.getElementById('allOffButton').click()`);
    const allOff = await evaluate(`['hitStop','shake','flash','spring','particles','sfx','floatText'].every(k => window.__game.juice.settings[k] === false)`);
    if (!allOff) throw new Error('all-off juice switch did not apply');
    await evaluate(`document.getElementById('resetJuiceButton').click()`);
    const restored = await evaluate(`['hitStop','shake','flash','spring','particles','sfx','floatText'].every(k => window.__game.juice.settings[k] === true)`);
    if (!restored) throw new Error('juice reset did not restore toggles');
    await key('keyDown', 'j', 'KeyJ', 74);
    await key('keyUp', 'j', 'KeyJ', 74);

    await evaluate(`window.__game.coreState.bricks.forEach(b => { b.alive = false; })`);
    await waitFor(async () => {
      const s = await evaluate('window.__game.state()');
      return s.mode === 'playing' && s.stage === 2;
    }, 8000, 'stage 2 transition').catch(async err => {
      const s = await evaluate('window.__game ? window.__game.state() : null').catch(() => null);
      const alive = await evaluate('window.__game ? window.__game.coreState.bricks.filter(b => b.alive).length : -1').catch(() => -1);
      throw new Error(`${err.message}; state=${JSON.stringify(s)} alive=${alive}`);
    });
    await evaluate(`(() => {
      const s = window.__game.coreState;
      s.lives = 1;
      s.launched = true;
      s.ball.x = 0;
      s.ball.y = -0.8;
      s.ball.vx = 0;
      s.ball.vy = -1;
    })()`);
    await waitFor(async () => (await evaluate('window.__game.state()')).mode === 'result', 7000, 'result screen state');
    const resultVisible = await evaluate(`!document.getElementById('resultScreen').classList.contains('hidden')`);
    if (!resultVisible) throw new Error('result screen did not become visible');
    const shotResult = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    await writeFile(path.join(shots, 'result.png'), Buffer.from(shotResult.data, 'base64'));

    await navigateAndWait(`http://127.0.0.1:${appPort}/index.html?autoplay=1&seed=42`);
    await waitFor(() => evaluate('window.__game ? window.__game.state().mode : null').catch(() => null), 12000, 'autoplay hook');
    await waitFor(async () => {
      const s = await evaluate('window.__game.state()');
      return s.mode === 'playing' && s.launched && s.time > 0.8;
    }, 9000, 'autoplay action').catch(async err => {
      const s = await evaluate('window.__game ? window.__game.state() : null').catch(() => null);
      throw new Error(`${err.message}; state=${JSON.stringify(s)}`);
    });
    await new Promise(r => setTimeout(r, 1800));
    const playPixels = await evaluate('window.__game.samplePixels()');
    if (!playPixels || playPixels.unique < 18 || playPixels.bright < 20) {
      throw new Error(`play canvas appears blank or flat: ${JSON.stringify(playPixels)}`);
    }
    const autoState = await evaluate('window.__game.state()');
    if (!(autoState.time > 0.9)) throw new Error('autoplay state did not advance');
    const shot2 = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    await writeFile(path.join(shots, 'play.png'), Buffer.from(shot2.data, 'base64'));

    if (errors.length) throw new Error('browser console errors:\n' + errors.join('\n'));
    console.log(`browser-check passed: title unique=${titlePixels.unique}, play unique=${playPixels.unique}, autoplay time=${autoState.time.toFixed(2)}`);
    console.log('screenshots: shots/title.png shots/play.png shots/result.png');
  } finally {
    if (cdp) cdp.close();
    if (!chromeExited) chrome.kill('SIGKILL');
    server.close();
    await rm(userDir, { recursive: true, force: true }).catch(() => {});
    if (chromeErr && process.env.DEBUG_BROWSER_CHECK) console.error(chromeErr);
  }
}

main().catch(err => {
  console.error('BROWSER CHECK FAILED:', err.message || err);
  process.exit(2);
});
