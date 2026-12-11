// qa/cdp.mjs — shared raw-CDP helpers for the harness, the bench and the video capture (Node >= 22, no dependencies).
// Godot version: serves .wasm/.pck with the right types and waits for the engine's QA bridge (window.__qa).
import http from 'node:http';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

const MAC = process.platform === 'darwin';
export const CHROME = process.env.CHROME_BIN || (MAC ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' : '/usr/bin/google-chrome');
const GL = MAC ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--no-sandbox', '--disable-gpu', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'];
// Uncapped mode for frame-time benches: without these flags headless Chrome paces rAF to 60 Hz and every row reads 16.7 ms.
export const UNCAPPED_FLAGS = ['--disable-gpu-vsync', '--disable-frame-rate-limit'];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain', '.wasm': 'application/wasm', '.pck': 'application/octet-stream' };
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// --- static server + Chrome + CDP -----------------------------------------------------------------------------
export function serve(ROOT) {
  const server = http.createServer(async (req, res) => {
    try {
      const u = new URL(req.url, 'http://x'); let f = path.join(ROOT, decodeURIComponent(u.pathname));
      if (!f.startsWith(ROOT)) throw new Error('outside');
      if (f.endsWith('/')) f += 'index.html';
      const d = await readFile(f); res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); res.end(d);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}
export async function launchChrome(extraFlags = []) {
  const port = 20000 + Math.floor(Math.random() * 30000), udir = await mkdtemp(path.join(os.tmpdir(), 'machi-qa-'));
  const proc = spawn(CHROME, ['--headless=new', ...GL, '--no-first-run', '--no-default-browser-check', '--disable-crash-reporter', '--disable-breakpad', '--hide-scrollbars', '--autoplay-policy=no-user-gesture-required',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...extraFlags, `--remote-debugging-port=${port}`, `--user-data-dir=${udir}`, 'about:blank'], { stdio: 'ignore' });
  let wsUrl;
  for (let i = 0; i < 100 && !wsUrl; i++) { try { wsUrl = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()).webSocketDebuggerUrl; } catch { await sleep(150); } }
  if (!wsUrl) { proc.kill('SIGKILL'); throw new Error('Chrome did not start: ' + CHROME); }
  const ws = new WebSocket(wsUrl); await new Promise((r, j) => { ws.addEventListener('open', r); ws.addEventListener('error', j); });
  let id = 0; const pend = new Map(), listeners = new Set();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { const p = pend.get(m.id); pend.delete(m.id); m.error ? p.rej(new Error(m.error.message)) : p.res(m.result); }
    else for (const f of listeners) f(m);
  });
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const i = ++id; pend.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params, sessionId })); });
  return { send, listeners, async close() { try { ws.close(); } catch {} proc.kill('SIGKILL'); await rm(udir, { recursive: true, force: true }).catch(() => {}); } };
}
export async function openPage(br, url, { width, height, mobile = false, dpr = 1, errors = [] }) {
  const { targetId } = await br.send('Target.createTarget', { url: 'about:blank', newWindow: true }); // own window: a background tab gets no rAF
  const { sessionId } = await br.send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => br.send(m, p, sessionId);
  br.listeners.add((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === 'Runtime.exceptionThrown') errors.push('exception: ' + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text).slice(0, 300));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push('console.error: ' + m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('log: ' + m.params.entry.text.slice(0, 200) + ' ' + (m.params.entry.url || ''));
  });
  await s('Runtime.enable'); await s('Page.enable'); await s('Log.enable');
  await s('Emulation.setFocusEmulationEnabled', { enabled: true }).catch(() => {});
  await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile });
  if (mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await s('Page.navigate', { url });
  const ev = async (expr) => {
    const r = await s('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description || r.exceptionDetails.text).slice(0, 400));
    return r.result.value;
  };
  for (let i = 0; i < 600; i++) { if (await ev('!!(window.__game && window.__game.ready && window.__qa)').catch(() => false)) break; await sleep(100); if (i === 599) throw new Error('page did not become ready: ' + url); }
  const frames = (n) => ev(`new Promise(r=>{let k=0;const f=()=>{if(++k>=${n})r(1);else requestAnimationFrame(f)};requestAnimationFrame(f)})`);
  return {
    targetId, s, ev, frames, close: () => br.send('Target.closeTarget', { targetId }).catch(() => {}), width, height, mobile,
    async shot(file, quality = 80) {
      let q = quality, data;
      for (;;) {
        ({ data } = await s('Page.captureScreenshot', { format: 'jpeg', quality: q, ...(dpr !== 1 ? { clip: { x: 0, y: 0, width, height, scale: 1 / dpr } } : {}) }));
        if (Buffer.byteLength(data, 'base64') <= 200000 || q <= 50) break; q -= 8;
      }
      await writeFile(file, Buffer.from(data, 'base64'));
      return { bytes: Buffer.byteLength(data, 'base64'), quality: q };
    },
    key: async (code, key) => { const vk = { Space: 32, Enter: 13, KeyR: 82, KeyM: 77, KeyO: 79, KeyF: 70, Digit1: 49, Digit2: 50 }[code] || 0; for (const type of ['keyDown', 'keyUp']) await s('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); },
    click: async (x, y) => { await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }); await s('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 }); await s('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }); },
    drag: async (pts) => {
      await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pts[0].x, y: pts[0].y });
      await s('Input.dispatchMouseEvent', { type: 'mousePressed', x: pts[0].x, y: pts[0].y, button: 'left', clickCount: 1 });
      for (const p of pts.slice(1)) { await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: p.x, y: p.y, button: 'left', buttons: 1 }); await sleep(30); }
      const e = pts.at(-1); await s('Input.dispatchMouseEvent', { type: 'mouseReleased', x: e.x, y: e.y, button: 'left', clickCount: 1 });
    },
    tap: async (x, y) => { await s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await sleep(40); await s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); },
    touchDrag: async (pts) => {
      await s('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pts[0]] });
      for (const p of pts.slice(1)) { await s('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] }); await sleep(30); }
      await s('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    },
  };
}

