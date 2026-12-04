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
  ['.png', 'image/png'], ['.json', 'application/json'], ['.glb', 'model/gltf-binary'],
  ['.wav', 'audio/wav'], ['.opus', 'audio/ogg']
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
      res.writeHead(200, { 'content-type': MIME.get(path.extname(full)) || 'application/octet-stream', 'content-length': data.length, 'connection': 'close' });
      res.end(data);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}
class CDP {
  constructor(url) {
    this.ws = new WebSocket(url); this.seq = 0; this.pending = new Map(); this.listeners = new Map();
    this.opened = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', e => {
      const msg = JSON.parse(e.data);
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id); this.pending.delete(msg.id);
        msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result);
      } else if (msg.method) for (const fn of this.listeners.get(msg.method) || []) fn(msg.params, msg.sessionId);
    });
  }
  on(method, fn) { if (!this.listeners.has(method)) this.listeners.set(method, []); this.listeners.get(method).push(fn); }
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
  const userDir = await mkdtemp(path.join(os.tmpdir(), 'depot-chrome-'));
  const env = { ...process.env }; delete env.DISPLAY;
  const chrome = spawn(chromeBin, [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--window-size=1280,720', '--hide-scrollbars',
    '--mute-audio', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${userDir}`, 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'], env });
  let chromeErr = '', chromeExited = false, cdp;
  chrome.stderr.on('data', d => { chromeErr += d; });
  chrome.on('exit', () => { chromeExited = true; });
  try {
    await waitFor(async () => {
      try { return await fetch(`http://127.0.0.1:${debugPort}/json/version`).then(r => r.json()); } catch { return null; }
    }, 10000, 'Chrome DevTools endpoint');
    const version = await fetch(`http://127.0.0.1:${debugPort}/json/version`).then(r => r.json());
    cdp = new CDP(version.webSocketDebuggerUrl); await cdp.opened;
    const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
    const errors = [];
    cdp.on('Runtime.consoleAPICalled', p => {
      if (p.type === 'error') errors.push(p.args?.map(a => a.value ?? a.description ?? '').join(' ') || 'console error');
    });
    cdp.on('Runtime.exceptionThrown', p => errors.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception'));
    cdp.on('Log.entryAdded', p => { if (p.entry?.level === 'error') errors.push(p.entry.text || 'log error'); });
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('Log.enable', {}, sessionId);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }, sessionId);
    const evaluate = async expression => {
      const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    const nav = async url => {
      await cdp.send('Page.navigate', { url }, sessionId);
      await new Promise(r => setTimeout(r, 900));
    };
    await nav(`http://127.0.0.1:${appPort}/index.html`);
    await waitFor(() => evaluate('window.__game && window.__game.assetsLoaded === 18').catch(() => false), 30000, '18 GLB assets').catch(async err => {
      const diag = await evaluate('({ready:document.readyState,hook:!!window.__game,loaded:window.__game?window.__game.assetsLoaded:-1,stage:window.__assetStage,loading:document.getElementById("loadingText")?.textContent})').catch(e => String(e));
      throw new Error(`${err.message}; diag=${JSON.stringify(diag)}; console=${errors.join(' / ') || 'none'}`);
    });
    const audioFiles = [
      'lumina-sfx/audio/magnetic-rail-ping-01.wav',
      'lumina-sfx/audio/workshop-panel-part-seated-01.wav',
      'lumina-sfx/audio/power-core-spool-up-01.wav',
      'lumina-sfx/audio/service-truck-bumper-hits-steel-bollard-01.wav',
      'lumina-sfx/audio/socket-tool-on-bench-drop-and-settle-01.wav',
      'lumina-sfx/audio/small-vent-motor-startup-01.wav',
      'lumina-sfx/audio/capacitor-charge-up-01.wav',
      'lumina-sfx/audio/hardware-mains-relay-power-off-01.wav',
      'lumina-sfx/audio/relay-panel-brownout-warning-01.wav',
      'lumina-sfx/audio/mobile-crane-hydraulic-tension-hold-loop-01.opus',
      'lumina-sfx/audio/environmental-scrubber-bed-loop-01.opus',
      'lumina-sfx/audio-helper.js'
    ];
    const audioStatus = await evaluate(`Promise.all(${JSON.stringify(audioFiles)}.map(async (p) => { const r = await fetch(p); return { p, status: r.status }; }))`);
    const bad = audioStatus.filter(x => x.status !== 200);
    if (bad.length) throw new Error('audio files not 200: ' + JSON.stringify(bad));
    await waitFor(() => evaluate('window.__game && window.__game.audioReady === true').catch(() => false), 8000, 'audio decoded');
    await new Promise(r => setTimeout(r, 900));
    const titlePixels = await evaluate('window.__game.samplePixels()');
    const shot1 = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    await writeFile(path.join(shots, 'title.png'), Buffer.from(shot1.data, 'base64'));
    if (!titlePixels || titlePixels.unique < 12 || titlePixels.bright < 12) throw new Error(`title canvas blank/flat: ${JSON.stringify(titlePixels)}; console=${errors.join(' / ') || 'none'}`);

    await nav(`http://127.0.0.1:${appPort}/index.html?autoplay=1&seed=7`);
    await waitFor(() => evaluate('window.__game && window.__game.assetsLoaded === 18').catch(() => false), 30000, 'autoplay assets');
    await waitFor(async () => (await evaluate('window.__game.stateSnapshot()')).mode === 'playing', 5000, 'autoplay start');
    const s0 = await evaluate('window.__game.stateSnapshot()');
    await new Promise(r => setTimeout(r, 4200));
    const s1 = await evaluate('window.__game.stateSnapshot()');
    if (!(s1.timeLeft < s0.timeLeft - 0.5)) throw new Error(`time did not decrease: ${s0.timeLeft} -> ${s1.timeLeft}`);
    if (!(Math.hypot(s1.x - s0.x, s1.z - s0.z) > 1.5)) throw new Error(`robot did not move: ${JSON.stringify([s0, s1])}`);
    const playPixels = await evaluate('window.__game.samplePixels()');
    const shot2 = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    await writeFile(path.join(shots, 'play.png'), Buffer.from(shot2.data, 'base64'));
    if (!playPixels || playPixels.unique < 12 || playPixels.bright < 12) throw new Error(`play canvas blank/flat: ${JSON.stringify(playPixels)}`);
    if (errors.length) throw new Error('browser console errors:\n' + errors.join('\n'));
    console.log(`browser-check passed: assets=18, title unique=${titlePixels.unique}, play unique=${playPixels.unique}, moved=${Math.hypot(s1.x - s0.x, s1.z - s0.z).toFixed(2)}m, time=${s1.timeLeft.toFixed(1)}`);
    console.log('screenshots: shots/title.png shots/play.png');
  } finally {
    if (cdp) cdp.close();
    if (!chromeExited) chrome.kill('SIGKILL');
    server.close();
    await rm(userDir, { recursive: true, force: true }).catch(() => {});
    if (chromeErr && process.env.DEBUG_BROWSER_CHECK) console.error(chromeErr);
  }
}
main().catch(err => { console.error('BROWSER CHECK FAILED:', err.message || err); process.exit(2); });
