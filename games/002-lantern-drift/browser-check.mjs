import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { PALETTE, rgb01 } from './palette.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const shots = path.join(root, 'shots');
const chromeBin = process.env.CHROME_BIN || '/opt/google/chrome/chrome';
const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'], ['.css', 'text/css; charset=utf-8'],
  ['.png', 'image/png'], ['.json', 'application/json']
]);
const ALLOWED_COLOURS = new Set(PALETTE.map(hex => rgb01(hex).map(v => Math.round(v * 255)).join(',')));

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
      res.writeHead(404); res.end('not found');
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
  const userDir = await import('node:fs/promises').then(fs => fs.mkdtemp(path.join(os.tmpdir(), 'lantern-chrome-')));
  const chrome = spawn(chromeBin, [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-gl=angle',
    '--window-size=1280,720', '--hide-scrollbars', '--mute-audio',
    `--remote-debugging-port=${debugPort}`, `--user-data-dir=${userDir}`, 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'] });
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

    const loaded = new Promise(resolve => cdp.on('Page.loadEventFired', resolve));
    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send('Log.enable', {}, sessionId);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false }, sessionId);
    await cdp.send('Page.navigate', { url: `http://127.0.0.1:${appPort}/index.html` }, sessionId);
    await loaded;

    const evaluate = async expression => {
      const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };

    await waitFor(() => evaluate('window.__debug ? window.__debug.state().mode : null').catch(() => null), 10000, 'game debug hook');
    await new Promise(r => setTimeout(r, 900));
    const colors = await evaluate('window.__debug.sampleColors()');
    if (!Array.isArray(colors) || colors.length < 6) throw new Error(`canvas appears blank or too flat (${colors?.length || 0} colours)`);
    const outsidePalette = colors.filter(c => !ALLOWED_COLOURS.has(c));
    if (outsidePalette.length) throw new Error(`non-palette canvas colours: ${outsidePalette.slice(0, 5).join(' / ')}`);
    const shot1 = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    await writeFile(path.join(shots, 'title.png'), Buffer.from(shot1.data, 'base64'));

    const key = async (type, key, code, vk) => cdp.send('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }, sessionId);
    await key('keyDown', ' ', 'Space', 32);
    await key('keyUp', ' ', 'Space', 32);
    await waitFor(async () => (await evaluate('window.__debug.state()')).mode === 'playing', 3000, 'playing mode');
    await key('keyDown', 'w', 'KeyW', 87);
    await new Promise(r => setTimeout(r, 2200));
    await key('keyUp', 'w', 'KeyW', 87);
    const state = await evaluate('window.__debug.state()');
    if (!(state.time > 0.5)) throw new Error(`game state did not advance (time=${state.time})`);
    await evaluate('window.__debug.carryTest(); window.__debug.warp(11.5, -7.0, Math.PI / 2); window.__debug.timeWarp(72)');
    await new Promise(r => setTimeout(r, 450));
    const playColors = await evaluate('window.__debug.sampleColors()');
    if (!Array.isArray(playColors) || playColors.length < 6) throw new Error('play canvas appears blank');
    const outsidePalettePlay = playColors.filter(c => !ALLOWED_COLOURS.has(c));
    if (outsidePalettePlay.length) throw new Error(`non-palette play colours: ${outsidePalettePlay.slice(0, 5).join(' / ')}`);
    const shot2 = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
    await writeFile(path.join(shots, 'play.png'), Buffer.from(shot2.data, 'base64'));

    if (errors.length) throw new Error('browser console errors:\n' + errors.join('\n'));
    console.log(`browser-check passed: ${colors.length} title colours, ${playColors.length} play colours, time=${state.time.toFixed(2)}`);
    console.log('screenshots: shots/title.png shots/play.png');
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
