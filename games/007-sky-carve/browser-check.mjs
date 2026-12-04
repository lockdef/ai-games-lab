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
const GAME = '/games/007-sky-carve/index.html';
const chromeBin = process.env.CHROME_BIN || '/opt/google/chrome/chrome';
const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.png', 'image/png'], ['.json', 'application/json'], ['.glb', 'model/gltf-binary'],
  ['.wav', 'audio/wav'], ['.opus', 'audio/ogg'], ['.vrm', 'model/gltf-binary'], ['.ttf', 'font/ttf'], ['.woff2', 'font/woff2'], ['.svg', 'image/svg+xml'], ['.vrma', 'model/gltf-binary'], ['.ktx2', 'image/ktx2'], ['.hdr', 'application/octet-stream'], ['.wasm', 'application/wasm']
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
      res.writeHead(200, { 'content-type': MIME.get(path.extname(full)) || 'application/octet-stream', 'content-length': data.length });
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
  const userDir = await mkdtemp(path.join(os.tmpdir(), 'skycarve-chrome-'));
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
    await waitFor(() => evaluate('window.__game && window.__game.ready === true').catch(() => false), 120000, "model ready").catch(async err => {
      const diag = await evaluate('({hook:!!window.__game,state:window.__game&&window.__game.state,txt:document.getElementById("loadtxt")?.textContent})').catch(e => String(e));
      throw new Error(`${err.message}; diag=${JSON.stringify(diag)}; console=${errors.join(' / ') || 'none'}`);
    });
    const hasMilfy = await evaluate('window.__game.hasMilfy');
    if (!hasMilfy && !process.env.ALLOW_STANDIN) throw new Error('Milfy model did not load (stand-in used); console=' + (errors.join(' / ') || 'none'));
    const files = ['ring','boost','tier','bump','count','go','ui','lap','finish','hover','wind','drift','sea','bgm_race','bgm_title'].flatMap(n => ['sound/' + n + '.ogg', 'sound/' + n + '.m4a']);
    files.push('audio.js');
    const audioStatus = await evaluate(`Promise.all(${JSON.stringify(files)}.map(async (p) => { const r = await fetch(p); return { p, status: r.status }; }))`);
    const bad = audioStatus.filter(x => x.status !== 200);
    if (bad.length) throw new Error('audio files not 200: ' + JSON.stringify(bad.slice(0, 5)));
    const decoded = await evaluate(`(async () => { const c = new OfflineAudioContext(2, 44100, 44100); const ext = new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'm4a'; const out = []; for (const n of ['ring','boost','bump','drift','bgm_race','bgm_title']) { const b = await c.decodeAudioData(await (await fetch('sound/' + n + '.' + ext)).arrayBuffer()); out.push([n, +b.duration.toFixed(2)]); } return out; })()`);
    if (!decoded || decoded.some(([, d]) => !(d > 0.03))) throw new Error('audio decode failed: ' + JSON.stringify(decoded));
    console.log('audio decoded: ' + decoded.map(([n, d]) => n + '=' + d + 's').join(' '));
    await new Promise(r => setTimeout(r, 1800));
    const titlePixels = await evaluate('window.__game.samplePixels()');
    const shot1 = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    await writeFile(path.join(shots, '007-title.png'), Buffer.from(shot1.data, 'base64'));
    if (!titlePixels || titlePixels.unique < 12 || titlePixels.bright < 12) throw new Error(`title canvas blank/flat: ${JSON.stringify(titlePixels)}; console=${errors.join(' / ') || 'none'}`);
    const textures = await evaluate(`Promise.all(['tex/track_albedo.ktx2','tex/sky_2k.hdr','../../shared/vendor/addons/libs/basis/basis_transcoder.wasm'].map(async p => (await fetch(p)).status))`);
    if (textures.some(s => s !== 200)) throw new Error('texture assets not 200: ' + textures);
    const fonts = await evaluate(`Promise.all([...document.fonts].map(f => f.load().then(() => f.status, () => 'error')))`);
    if (fonts.length < 6 || fonts.some(s => s !== 'loaded')) throw new Error('webfonts not loaded: ' + fonts);

    await nav(`http://127.0.0.1:${appPort}${GAME}?bot=1&autostart=1&seed=3&q=${process.env.Q || 'low'}`);
    await waitFor(() => evaluate('window.__game && window.__game.state === "play" && window.__game.ready').catch(() => false), 60000, 'autostart');
    const snap = 'JSON.parse(JSON.stringify({t: window.__game.game.raceT, phase: window.__game.game.phase, s: window.__game.game.p.s, rings: window.__game.game.ringsGot, speed: window.__game.game.p.speed, calls: window.__game.calls, tris: window.__game.tris, fps: window.__game.fps, ms: window.__game.cpuFrameMs, prog: window.__game.programs(), tier: window.__game.tier}))';
    await waitFor(() => evaluate('window.__game.game.phase === "race" && window.__game.game.raceT > 0.5').catch(() => false), 60000, 'race started');
    const s0 = await evaluate(snap);
    await new Promise(r => setTimeout(r, Number(process.env.PLAY_MS || 3000)));
    const s1 = await evaluate(snap);
    if (!(s1.t > s0.t + 0.3)) throw new Error(`race clock did not advance: ${s0.t} -> ${s1.t}`);
    if (!(s1.s > s0.s + 5)) throw new Error(`board did not move: ${JSON.stringify([s0, s1])}`);
    await waitFor(() => evaluate('window.__game.game.p.drift !== 0 && window.__game.game.p.tier >= 1').catch(() => false), 60000, 'drift sparks');
    const playPixels = await evaluate('window.__game.samplePixels()');
    const shot2 = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    await writeFile(path.join(shots, '007-play.png'), Buffer.from(shot2.data, 'base64'));
    if (!playPixels || playPixels.unique < 12 || playPixels.bright < 12) throw new Error(`play canvas blank/flat: ${JSON.stringify(playPixels)}`);
    // mute toggles with M
    const muted = await evaluate(`(() => { dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM' })); return document.getElementById('muteBtn').classList.contains('off'); })()`);
    if (!muted) throw new Error('M did not mute');
    if (errors.length) throw new Error('browser console errors:\n' + errors.join('\n'));
    console.log(`browser-check passed: milfy=${hasMilfy}, tier=${s1.tier}, title unique=${titlePixels.unique}, play unique=${playPixels.unique}, s=${s1.s.toFixed(0)}m, rings=${s1.rings}, drawCalls=${s1.calls}, tris=${s1.tris}, programs=${s1.prog}, swiftshader cpu frame=${s1.ms.toFixed(1)}ms`);
    console.log(`screenshots: ${shots}/007-title.png ${shots}/007-play.png`);
  } finally {
    if (cdp) cdp.close();
    if (!chromeExited) chrome.kill('SIGKILL');
    server.close();
    await rm(userDir, { recursive: true, force: true }).catch(() => {});
    if (chromeErr && process.env.DEBUG_BROWSER_CHECK) console.error(chromeErr);
  }
}
main().catch(err => { console.error('BROWSER CHECK FAILED:', err.message || err); process.exit(2); });
