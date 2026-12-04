import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, rm, mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const gameDir = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(gameDir, '../..'); // serve the repo root so ../../shared and the private model resolve
const shots = process.env.SHOT_DIR || '/workspace/ai-games-lab-build';
const GAME = '/games/006-halo-tactics/index.html';
const chromeBin = process.env.CHROME_BIN || '/opt/google/chrome/chrome';
const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.png', 'image/png'], ['.json', 'application/json'], ['.glb', 'model/gltf-binary'],
  ['.wav', 'audio/wav'], ['.opus', 'audio/ogg'], ['.vrm', 'model/gltf-binary'], ['.ttf', 'font/ttf'], ['.svg', 'image/svg+xml'], ['.vrma', 'model/gltf-binary']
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
  const userDir = await mkdtemp(path.join(os.tmpdir(), 'halo-chrome-'));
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
    await nav(`http://127.0.0.1:${appPort}${GAME}`);
    await waitFor(() => evaluate('window.__game && window.__game.ready === true').catch(() => false), 45000, 'model ready').catch(async err => {
      const diag = await evaluate('({hook:!!window.__game,state:window.__game&&window.__game.state,txt:document.getElementById("loadtxt")?.textContent})').catch(e => String(e));
      throw new Error(`${err.message}; diag=${JSON.stringify(diag)}; console=${errors.join(' / ') || 'none'}`);
    });
    const hasMilfy = await evaluate('window.__game.hasMilfy');
    if (!hasMilfy && !process.env.ALLOW_STANDIN) throw new Error('Milfy model did not load (stand-in used); console=' + (errors.join(' / ') || 'none'));
    const manifest = JSON.parse(await readFile(path.join(gameDir, 'lumina-sfx/manifest.json'), 'utf8'));
    const files = Object.values(manifest.sounds).flatMap(s => s.files.map(f => 'lumina-sfx/' + f.path));
    files.push('lumina-sfx/audio-helper.js');
    const audioStatus = await evaluate(`Promise.all(${JSON.stringify(files)}.map(async (p) => { const r = await fetch(p); return { p, status: r.status }; }))`);
    const bad = audioStatus.filter(x => x.status !== 200);
    if (bad.length) throw new Error('audio files not 200: ' + JSON.stringify(bad.slice(0, 5)));
    await new Promise(r => setTimeout(r, 1800));
    const titlePixels = await evaluate('window.__game.samplePixels()');
    const shot1 = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    await writeFile(path.join(shots, '006-title.png'), Buffer.from(shot1.data, 'base64'));
    if (!titlePixels || titlePixels.unique < 12 || titlePixels.bright < 12) throw new Error(`title canvas blank/flat: ${JSON.stringify(titlePixels)}; console=${errors.join(' / ') || 'none'}`);

    await nav(`http://127.0.0.1:${appPort}${GAME}?bot=1&autostart=1&seed=7&noex=1`);
    await waitFor(() => evaluate('window.__game && window.__game.state === "play"').catch(() => false), 45000, 'autostart');
    const snap = 'JSON.parse(JSON.stringify({t: window.__game.game.timeLeft, shots: window.__game.game.stats.shots, kills: window.__game.game.stats.kills, wave: window.__game.game.wave, cost: window.__game.game.cost, calls: window.__game.calls, tris: window.__game.tris, fps: window.__game.fps, ms: window.__game.cpuFrameMs, prog: window.__game.programs()}))';
    // swiftshader's first seconds can run well under 60 Hz, so wait for a real shot instead of a fixed wall clock
    await waitFor(() => evaluate('window.__game && window.__game.state === "play" && window.__game.game.stats.shots > 0').catch(() => false), 40000, 'AUTO shot');
    const s0 = await evaluate(snap);
    await new Promise(r => setTimeout(r, Number(process.env.PLAY_MS || 2500)));
    const s1 = await evaluate(snap);
    if (!(s1.t < s0.t - 0.4)) throw new Error(`time did not decrease: ${s0.t} -> ${s1.t}`);
    if (!(s1.shots >= s0.shots)) throw new Error(`AUTO stopped shooting: ${JSON.stringify([s0, s1])}`);
    await waitFor(() => evaluate('window.__game && window.__game.state === "play" && window.__game.game.cost >= 3 && window.__game.game.enemies.some(e => e.state === "tele" && e.t > e.tele * 0.35)').catch(() => false), 40000, 'telegraph + EX ready');
    const playPixels = await evaluate('window.__game.samplePixels()');
    const shot2 = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    await writeFile(path.join(shots, '006-play.png'), Buffer.from(shot2.data, 'base64'));
    if (!playPixels || playPixels.unique < 12 || playPixels.bright < 12) throw new Error(`play canvas blank/flat: ${JSON.stringify(playPixels)}`);
    if (errors.length) throw new Error('browser console errors:\n' + errors.join('\n'));
    console.log(`browser-check passed: milfy=${hasMilfy}, title unique=${titlePixels.unique}, play unique=${playPixels.unique}, shots=${s1.shots}, kills=${s1.kills}, wave=${s1.wave}, drawCalls=${s1.calls}, tris=${s1.tris}, programs=${s1.prog}, swiftshader frame=${s1.ms.toFixed(1)}ms`);
    console.log(`screenshots: ${shots}/006-title.png ${shots}/006-play.png`);
  } finally {
    if (cdp) cdp.close();
    if (!chromeExited) chrome.kill('SIGKILL');
    server.close();
    await rm(userDir, { recursive: true, force: true }).catch(() => {});
    if (chromeErr && process.env.DEBUG_BROWSER_CHECK) console.error(chromeErr);
  }
}
main().catch(err => { console.error('BROWSER CHECK FAILED:', err.message || err); process.exit(2); });
