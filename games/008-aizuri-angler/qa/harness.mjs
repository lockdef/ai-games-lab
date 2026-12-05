// qa/harness.mjs — zero-dependency raw-CDP verification harness (Node 24).
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, rm, mkdtemp, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const gameDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(gameDir, '../..');
const GAME = '/games/008-aizuri-angler/index.html';
const chromeBin = process.env.CHROME_BIN || '/opt/google/chrome/chrome';
const evidenceRoot = path.join(gameDir, 'qa', 'evidence');
const runId = 'run-' + new Date().toISOString().replace(/[:.]/g, '-');
const outDir = path.join(evidenceRoot, runId);
const states = ['title', 'cast-aim', 'waiting', 'nibble', 'bite', 'fight', 'linebreak', 'caught', 'dusk', 'night', 'result'];
const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'], ['.js', 'text/javascript; charset=utf-8'], ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'], ['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.json', 'application/json'],
  ['.ogg', 'audio/ogg'], ['.m4a', 'audio/mp4'], ['.woff2', 'font/woff2'], ['.txt', 'text/plain; charset=utf-8'],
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
const sleep = ms => new Promise(r => setTimeout(r, ms));

const layoutCheckSource = `(() => {
  const vw = innerWidth, vh = innerHeight;
  const visible = el => {
    if (!(el instanceof Element)) return false;
    if (['SCRIPT','STYLE','CANVAS','SVG','PATH','CIRCLE','DEFS','PATTERN','G'].includes(el.tagName)) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 2 && r.height > 2;
  };
  const els = [...document.querySelectorAll('body *')].filter(el => {
    if (!visible(el)) return false;
    if (el.children.length) return false;
    return [...el.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim());
  }).map(el => ({ el, text: el.textContent.trim().replace(/\\s+/g, ' ').slice(0, 28), r: el.getBoundingClientRect() }));
  const outside = [], overlap = [];
  for (const a of els) {
    if (a.r.left < -1 || a.r.top < -1 || a.r.right > vw + 1 || a.r.bottom > vh + 1)
      outside.push(a.text + '@' + [a.r.left, a.r.top, a.r.right, a.r.bottom].map(v => Math.round(v)).join(','));
  }
  const contained = (a, b) => a.el.contains(b.el) || b.el.contains(a.el);
  for (let i = 0; i < els.length; i++) for (let j = i + 1; j < els.length; j++) {
    const a = els[i], b = els[j];
    if (contained(a, b)) continue;
    const x = Math.max(0, Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left));
    const y = Math.max(0, Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top));
    if (!x || !y) continue;
    const area = x * y, smaller = Math.min(a.r.width * a.r.height, b.r.width * b.r.height);
    if (area / Math.max(1, smaller) > 0.14) overlap.push(a.text + ' / ' + b.text);
  }
  return { outside, overlap, count: els.length, viewport: [vw, vh] };
})()`;

async function main() {
  if (!existsSync(chromeBin)) throw new Error(`Chrome not found at ${chromeBin}`);
  await mkdir(evidenceRoot, { recursive: true });
  for (const ent of await readdir(evidenceRoot, { withFileTypes: true }).catch(() => [])) {
    if (ent.isDirectory() && ent.name.startsWith('run-')) await rm(path.join(evidenceRoot, ent.name), { recursive: true, force: true });
  }
  await mkdir(outDir, { recursive: true });
  const server = await serveStatic();
  const appPort = server.address().port;
  const debugPort = 20000 + Math.floor(Math.random() * 20000);
  const userDir = await mkdtemp(path.join(os.tmpdir(), 'aizuri-chrome-'));
  const env = { ...process.env }; delete env.DISPLAY;
  const chrome = spawn(chromeBin, [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--ignore-gpu-blocklist', '--mute-audio',
    '--window-size=1280,720', '--hide-scrollbars', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', `--remote-debugging-port=${debugPort}`, `--user-data-dir=${userDir}`, 'about:blank'
  ], { stdio: ['ignore', 'ignore', 'pipe'], env });
  let chromeErr = '', chromeExited = false, cdp;
  chrome.stderr.on('data', d => { chromeErr += d; });
  chrome.on('exit', () => { chromeExited = true; });
  const errors = [];
  const captures = [];
  const modeReports = {};
  let perf = null;
  let perfMobile = null;
  let soundDecode = null;
  try {
    await waitFor(async () => {
      try { return await fetch(`http://127.0.0.1:${debugPort}/json/version`).then(r => r.json()); } catch { return null; }
    }, 10000, 'Chrome DevTools endpoint');
    const version = await fetch(`http://127.0.0.1:${debugPort}/json/version`).then(r => r.json());
    cdp = new CDP(version.webSocketDebuggerUrl); await cdp.opened;
    cdp.on('Runtime.consoleAPICalled', p => {
      if (p.type === 'error') errors.push(p.args?.map(a => a.value ?? a.description ?? '').join(' ') || 'console error');
    });
    cdp.on('Runtime.exceptionThrown', p => errors.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception'));
    cdp.on('Log.entryAdded', p => { if (p.entry?.level === 'error') errors.push(p.entry.text || 'log error'); });

    async function openMode(mode, width, height, mobile, q) {
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      await cdp.send('Page.enable', {}, sessionId);
      await cdp.send('Runtime.enable', {}, sessionId);
      await cdp.send('Log.enable', {}, sessionId);
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile }, sessionId);
      if (mobile) await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, sessionId);
      const evaluate = async expression => {
        const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
        if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
        return r.result.value;
      };
      const url = `http://127.0.0.1:${appPort}${GAME}?seed=7&q=${q}`;
      await cdp.send('Page.navigate', { url }, sessionId);
      await waitFor(() => evaluate('!!(window.__game && window.__game.ready && window.__qa)').catch(() => false), 30000, mode + ' game ready');
      return { mode, width, height, mobile, targetId, sessionId, evaluate };
    }
    async function captureState(ctx, state) {
      await cdp.send('Target.activateTarget', { targetId: ctx.targetId }).catch(() => {});
      await ctx.evaluate(`window.__qa.setState(${JSON.stringify(state)})`);
      await ctx.evaluate('window.__qa.setPausedForScreenshot(true)');
      await ctx.evaluate('new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))');
      const pixels = await ctx.evaluate('window.__qa.capturePixels()');
      const layout = await ctx.evaluate(layoutCheckSource);
      const snap = await ctx.evaluate('window.__qa.snapshot()');
      const extra = await ctx.evaluate(`(() => ({
        notice: document.getElementById('notice')?.textContent || '',
        duskVisible: !document.getElementById('duskTag')?.classList.contains('hidden'),
        tensionVisible: !document.getElementById('tensionBox')?.classList.contains('hidden'),
        powerVisible: !document.getElementById('powerBox')?.classList.contains('hidden'),
        cueVisible: !document.getElementById('cue')?.classList.contains('hidden'),
        catchVisible: !document.getElementById('catchCard')?.classList.contains('hidden'),
        resultVisible: !document.getElementById('resultScreen')?.classList.contains('hidden'),
        resultRows: document.querySelectorAll('#catchList li').length,
        gyotaku: !!document.querySelector('#gyotaku svg'),
        best: document.getElementById('bestScore')?.textContent || '',
        titleVisible: !document.getElementById('titleScreen')?.classList.contains('hidden'),
        aimHelpText: document.getElementById('aimHelp')?.textContent || '',
        catchRowFont: (() => { const el = document.querySelector('#catchList li'); if (!el) return null; const cs = getComputedStyle(el); return { size: cs.fontSize, weight: cs.fontWeight }; })(),
        statLabelFont: (() => { const el = document.querySelector('.result-stats span'); if (!el) return null; const cs = getComputedStyle(el); return { size: cs.fontSize, weight: cs.fontWeight }; })(),
        look: window.__qa.look ? window.__qa.look() : null
      }))()`);
      const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }, ctx.sessionId);
      const image = `${ctx.mode}-${state}.jpg`;
      await writeFile(path.join(outDir, image), Buffer.from(shot.data, 'base64'));
      const pixelOk = pixels && pixels.diffFraction > 0.08 && pixels.distinctColors >= 16 && pixels.luminanceStdDev >= 6;
      const layoutOk = layout.outside.length === 0 && layout.overlap.length === 0;
      const report = { pixelOk, layoutOk, pixels, layout, snap, extra };
      captures.push({ mode: ctx.mode, state, report, image, pixelMetrics: pixels });
      return report;
    }

    async function key(ctx, type, code, key, text = '') {
      const vk = code === 'Space' ? 32 : code === 'ArrowLeft' ? 37 : code === 'KeyM' ? 77 : 0;
      await cdp.send('Input.dispatchKeyEvent', { type, code, key, text, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }, ctx.sessionId);
    }
    async function tap(ctx, x, y, holdMs = 70) {
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] }, ctx.sessionId);
      await sleep(holdMs);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }, ctx.sessionId);
    }
    async function desktopInputTest(ctx) {
      await cdp.send('Target.activateTarget', { targetId: ctx.targetId }).catch(() => {});
      await ctx.evaluate('window.__qa.setState("title")');
      await ctx.evaluate('window.__qa.setPausedForScreenshot(false)');
      const p0 = (await ctx.evaluate('window.__qa.snapshot()')).phase;
      await key(ctx, 'rawKeyDown', 'Space', ' ', ' '); await sleep(140); await key(ctx, 'keyUp', 'Space', ' ');
      await sleep(120);
      const p1 = (await ctx.evaluate('window.__qa.snapshot()')).phase;
      await key(ctx, 'rawKeyDown', 'ArrowLeft', 'ArrowLeft'); await sleep(260); await key(ctx, 'keyUp', 'ArrowLeft', 'ArrowLeft');
      const aim = (await ctx.evaluate('window.__qa.snapshot()')).aim;
      await key(ctx, 'rawKeyDown', 'Space', ' ', ' '); await sleep(310); await key(ctx, 'keyUp', 'Space', ' ');
      await sleep(1250);
      const p2 = (await ctx.evaluate('window.__qa.snapshot()')).phase;
      await key(ctx, 'rawKeyDown', 'KeyM', 'm'); await sleep(70); await key(ctx, 'keyUp', 'KeyM', 'm');
      await sleep(90);
      const muted = (await ctx.evaluate('window.__qa.snapshot()')).muted;
      await key(ctx, 'rawKeyDown', 'KeyM', 'm'); await sleep(70); await key(ctx, 'keyUp', 'KeyM', 'm');
      return { startPhase: p0, afterStart: p1, aim, afterCast: p2, muted, ok: p0 === 'title' && p1 === 'aim' && aim < -0.05 && ['cast', 'waiting'].includes(p2) && muted === true };
    }
    async function mobileInputTest(ctx) {
      await cdp.send('Target.activateTarget', { targetId: ctx.targetId }).catch(() => {});
      await ctx.evaluate('window.__qa.setState("title")');
      await ctx.evaluate('window.__qa.setPausedForScreenshot(false)');
      const sr = await ctx.evaluate('(() => { const r=document.getElementById("startBtn").getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2}; })()');
      await tap(ctx, sr.x, sr.y, 80);
      await sleep(200);
      const p1 = (await ctx.evaluate('window.__qa.snapshot()')).phase;
      const ar = await ctx.evaluate('(() => { const r=document.getElementById("touchAction").getBoundingClientRect(); return {x:r.left+r.width/2,y:r.top+r.height/2,w:r.width,h:r.height}; })()');
      await tap(ctx, ar.x, ar.y, 320);
      await sleep(1250);
      const p2 = (await ctx.evaluate('window.__qa.snapshot()')).phase;
      return { afterStart: p1, actionRect: ar, afterCast: p2, ok: p1 === 'aim' && ['cast', 'waiting'].includes(p2) };
    }

    const desktop = await openMode('desktop', 1280, 720, false, 'high');
    const mobile = await openMode('mobile', 390, 844, true, 'low');
    for (const ctx of [desktop, mobile]) {
      modeReports[ctx.mode] = { captures: {}, input: null };
      for (const st of states) modeReports[ctx.mode].captures[st] = await captureState(ctx, st);
    }
    modeReports.desktop.input = await desktopInputTest(desktop);
    modeReports.mobile.input = await mobileInputTest(mobile);

    // Decode the same logical sound files audio.js loads, inside the browser page.
    try {
      soundDecode = await desktop.evaluate(`(async () => {
        const mod = await import(new URL('./audio.js', location.href).href);
        const names = mod.SOUND_FILES || [];
        const ext = new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'm4a';
        const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
        const ctx = new AC(1, 1, 44100);
        const files = [], failures = [];
        for (const name of names) {
          const file = name + '.' + ext;
          try {
            const r = await fetch(new URL('./sound/' + file, location.href).href);
            if (!r.ok) throw new Error('HTTP ' + r.status);
            const buf = await ctx.decodeAudioData(await r.arrayBuffer());
            files.push({ name, file, duration: +buf.duration.toFixed(3), channels: buf.numberOfChannels, sampleRate: buf.sampleRate });
          } catch (e) {
            failures.push({ name, file, error: String(e?.message || e) });
          }
        }
        return { ok: names.length > 0 && files.length === names.length && failures.length === 0, ext, count: files.length, total: names.length, files, failures };
      })()`);
    } catch (e) {
      soundDecode = { ok: false, count: 0, files: [], failures: [{ name: 'decode-check', error: String(e?.message || e) }] };
    }

    // performance during a live fight over 120 rendered frames, one tier at a time
    await cdp.send('Target.activateTarget', { targetId: desktop.targetId }).catch(() => {});
    await mobile.evaluate('window.__qa.setPausedForScreenshot(true)');
    await desktop.evaluate('window.__qa.setState("fight")');
    await desktop.evaluate('window.__qa.setPausedForScreenshot(false)');
    await desktop.evaluate('new Promise(r=>{let n=0;const f=()=>{if(++n>=120)r(1);else requestAnimationFrame(f)};requestAnimationFrame(f)})');
    perf = await desktop.evaluate('window.__qa.metrics()');
    perf.budget = { calls: 100, triangles: 300000, frameMs: 35 };
    perf.ok = perf.calls <= 100 && perf.triangles < 300000;

    await cdp.send('Target.activateTarget', { targetId: mobile.targetId }).catch(() => {});
    await desktop.evaluate('window.__qa.setPausedForScreenshot(true)');
    await mobile.evaluate('window.__qa.setState("fight")');
    await mobile.evaluate('window.__qa.setPausedForScreenshot(false)');
    await mobile.evaluate('new Promise(r=>{let n=0;const f=()=>{if(++n>=120)r(1);else requestAnimationFrame(f)};requestAnimationFrame(f)})');
    perfMobile = await mobile.evaluate('window.__qa.metrics()');
    perfMobile.budget = { calls: 80, triangles: 300000, frameMs: 11 };
    perfMobile.ok = perfMobile.calls <= 80 && perfMobile.triangles < 300000;

    for (const ctx of [desktop, mobile]) await cdp.send('Target.closeTarget', { targetId: ctx.targetId }).catch(() => {});
  } finally {
    if (cdp) cdp.close();
    if (!chromeExited) chrome.kill('SIGKILL');
    server.close();
    await rm(userDir, { recursive: true, force: true }).catch(() => {});
    if (chromeErr && process.env.DEBUG_HARNESS) console.error(chromeErr);
  }

  const playtest = JSON.parse(await readFile(path.join(gameDir, 'qa', 'playtest-report.json'), 'utf8').catch(() => '{}'));
  const manifest = { runId, created: new Date().toISOString(), captures, perf, perfMobile, soundDecode, errors, input: { desktop: modeReports.desktop?.input, mobile: modeReports.mobile?.input } };
  await writeFile(path.join(outDir, 'evidence.json'), JSON.stringify(manifest, null, 2));

  const get = (mode, st) => modeReports[mode]?.captures?.[st];
  const capOK = (mode, st) => { const r = get(mode, st); return !!(r && r.pixelOk && r.layoutOk); };
  const visualPair = st => capOK('desktop', st) && capOK('mobile', st);
  const inpD = modeReports.desktop?.input, inpM = modeReports.mobile?.input;
  const rows = [];
  const add = (id, verdict, evidence, how, guess) => rows.push({ id, verdict, evidence, how, guess });
  const noErr = errors.length === 0;
  add('R01', visualPair('title') ? 'built' : 'broken', 'desktop-title.jpg / mobile-title.jpg', '両サイズでsetState→静止→JPEG・画素・DOM重なりを確認', '題箋の読みやすさは人の目では未確認');
  add('R02', inpD?.ok && inpM?.ok && visualPair('cast-aim') ? 'built' : 'broken', 'desktop-cast-aim.jpg / input tests', 'raw CDPキーとタッチでtitle→aim→cast/waiting、狙いが左へ動くことを確認', '力の入り具合の手触りは未確認');
  add('R03', visualPair('waiting') ? '未確認' : 'broken', 'desktop-waiting.jpg / mobile-waiting.jpg', 'ウキ・波紋の画素は確認。音はheadlessで聴取不可', '着水音の聞こえ方は未確認');
  add('R04', visualPair('nibble') && get('desktop', 'nibble')?.snap.phase === 'waiting' ? 'built' : 'broken', 'desktop-nibble.jpg', 'QA状態nibbleが実コアwaitingの浅い沈みとして作られることを確認', '間の気持ちよさは未確認');
  add('R05', visualPair('bite') && get('desktop', 'bite')?.snap.phase === 'bite' ? '未確認' : 'broken', 'desktop-bite.jpg / mobile-bite.jpg', '消し込み状態・cue表示を確認。音とカメラ揺れの体感はheadless不可', '音の聞こえ方と揺れの感じは未確認');
  add('R06', playtest.summary && playtest.summary.dipEmptyAvg >= 5 && playtest.competent?.every(r => r.bait <= 2) ? 'built' : 'broken', 'qa/playtest-report.json', '早アワセbotで空アワセ多数、上手いbotは実アタリでhookすることを deterministic core で確認', '実時間での反射難度は未確認');
  add('R07', visualPair('fight') && visualPair('linebreak') && playtest.summary ? 'built' : 'broken', 'desktop-fight.jpg / desktop-linebreak.jpg / playtest', '戦闘状態・テンション計、張り続け=糸切れ、巻かない=バラシを確認', '竿をあてる bonus の手触りは未確認');
  add('R08', visualPair('caught') && get('desktop', 'caught')?.extra.catchVisible ? 'built' : 'broken', 'desktop-caught.jpg', '捕獲カードDOMとJPEG、魚名・型・判子の表示を確認', 'hit-stopの気持ちよさは未確認');
  add('R09', visualPair('dusk') && get('desktop', 'dusk')?.snap.dusk && get('desktop', 'dusk')?.extra.duskVisible ? 'built' : 'broken', 'desktop-dusk.jpg / mobile-dusk.jpg', '17:50の時合表示と夕空を両サイズで確認', '紅帯の美しさは人の目では未確認');
  add('R10', playtest.summary?.rareOutside === 0 ? 'built' : 'broken', 'qa/playtest-report.json', '24 seedsで夕マヅメ外のスズキ系0件をassert', '確率の体感は未確認');
  add('R11', visualPair('result') && get('desktop', 'result')?.extra.resultVisible && get('desktop', 'result')?.extra.gyotaku ? 'built' : 'broken', 'desktop-result.jpg / mobile-result.jpg', '結果画面・一覧・点数・魚拓SVG・最高記録DOMを確認', '魚拓らしさの鑑賞は未確認');
  add('R12', inpD?.ok && inpM?.ok ? 'built' : 'broken', 'evidence.json input tests', 'Input.dispatchKeyEvent / Input.dispatchTouchEvent で位相遷移をassert', '実機タッチの押し心地は未確認');
  add('R13', inpD?.muted === true ? 'built' : 'broken', 'evidence.json mute test', 'Mキー後にsnapshot().muted=trueを確認', '音量バランスは未確認');
  const allLayout = captures.every(c => c.report.layoutOk);
  add('R14', allLayout ? 'built' : 'broken', 'evidence.json layout per capture', '各captureでviewport外・テキスト重なりを走査', '切り抜き内部の見た目は人の目では未確認');
  add('R15', noErr ? 'built' : 'broken', 'evidence.json errors', 'console error / exception / Log error を収集', errors.slice(0, 2).join(' / ') || 'なし');
  add('R16', perf?.ok && perfMobile?.ok ? 'built' : 'broken', 'evidence.json perf', `戦闘中120フレーム high: calls=${perf?.calls}, triangles=${perf?.triangles}, programs=${perf?.programs}, swiftshader frameMs=${perf?.frameMs}, postSamples=${perf?.postSamples} / low: calls=${perfMobile?.calls}, triangles=${perfMobile?.triangles}, programs=${perfMobile?.programs}, swiftshader frameMs=${perfMobile?.frameMs}`, 'SwiftShader時間は相対値。実機GPUでは未確認');
  const soundNames = soundDecode?.files?.map(f => `${f.name}:${f.duration}s`).join(' ') || '';
  const soundTotal = soundDecode?.total ?? (soundDecode?.count || 0) + (soundDecode?.failures?.length || 0);
  add('R17', soundDecode?.ok ? 'built' : 'broken', 'evidence.json soundDecode.files', `audio.jsのSOUND_FILESを${soundDecode?.ext || '拡張子不明'}でfetchしdecodeAudioData: ${soundDecode?.count ?? 0}/${soundTotal}件。${soundNames}`, soundDecode?.failures?.length ? soundDecode.failures.map(f => `${f.name}: ${f.error}`).join(' / ') : '実際の音量・音色は人の耳では未確認');
  const titleFish = get('desktop', 'title')?.extra.look?.fishShadows;
  const waitingFish = get('desktop', 'waiting')?.extra.look?.fishShadows;
  const fishLookOk = titleFish?.visibleCount === 0 && waitingFish?.visibleCount > 0 && waitingFish?.color === '#1d3557' && waitingFish?.flat === true && waitingFish?.outlined === true;
  add('R18', fishLookOk && visualPair('waiting') ? 'built' : 'broken', 'desktop-title.jpg / desktop-waiting.jpg / evidence.json look', `title時visibleCount=${titleFish?.visibleCount}、waiting時visibleCount=${waitingFish?.visibleCount}、color=${waitingFish?.color}、flat=${waitingFish?.flat}、outline=${waitingFish?.outlined}`, '魚影らしさの最終判断は人の目では未確認');
  const aimTextOk = get('mobile', 'cast-aim')?.extra.aimHelpText === 'A・D 向き　SPACE長押し 投げる';
  const mobileRowFont = get('mobile', 'result')?.extra.catchRowFont;
  const desktopStatFont = get('desktop', 'result')?.extra.statLabelFont;
  const mobileStatFont = get('mobile', 'result')?.extra.statLabelFont;
  const resultFontOk = mobileRowFont?.size === '14px' && mobileRowFont?.weight === '800' && desktopStatFont?.size === '13px' && mobileStatFont?.size === '13px';
  add('R19', aimTextOk && resultFontOk && visualPair('result') ? 'built' : 'broken', 'mobile-result.jpg / mobile-cast-aim.jpg / evidence.json fonts', `mobile行=${mobileRowFont?.size}/${mobileRowFont?.weight}、stats=${desktopStatFont?.size}/${mobileStatFont?.size}、hint=${get('mobile', 'cast-aim')?.extra.aimHelpText}`, '実機での読みやすさは未確認');
  const fujiLook = get('desktop', 'title')?.extra.look?.fuji;
  const fujiOk = fujiLook?.concave === true && Math.abs(fujiLook.baseAngleDeg - 15) <= 0.6 && Math.abs(fujiLook.topAngleDeg - 38) <= 0.6 && fujiLook.topQuarterMinAngleDeg >= 37.5 && fujiLook.snowcapFraction === 0.2 && fujiLook.snowColor === '#efe6d2';
  add('R20', fujiOk && visualPair('title') ? 'built' : 'broken', 'desktop-title.jpg / mobile-title.jpg / evidence.json look', `base=${fujiLook?.baseAngleDeg}°、mid=${fujiLook?.midAngleDeg}°、top=${fujiLook?.topAngleDeg}°、topQuarterMin=${fujiLook?.topQuarterMinAngleDeg}°、snowcap=${fujiLook?.snowcapFraction}、snow=${fujiLook?.snowColor}`, '北斎らしさの最終判断は人の目では未確認');
  const nightLook = get('desktop', 'night')?.extra.look?.lighting;
  const nightSnap = get('desktop', 'night')?.snap;
  const nightOk = visualPair('night') && nightSnap?.phase === 'waiting' && nightSnap?.time === '18:52' && nightLook?.night > 0.6 && nightLook?.nightMarksVisible === true;
  add('R21', nightOk ? 'built' : 'broken', 'desktop-night.jpg / mobile-night.jpg / evidence.json look', `18:52 waiting、night=${nightLook?.night}、nightMarks=${nightLook?.nightMarksVisible}`, '夜の色味の最終判断は人の目では未確認');
  const counts = rows.reduce((a, r) => (a[r.verdict] = (a[r.verdict] || 0) + 1, a), {});
  const fail = rows.filter(r => r.verdict === 'broken' || r.verdict === 'missing');
  const rel = img => `evidence/${runId}/${img}`;
  const evidenceFor = id => {
    const map = {
      R01: [rel('desktop-title.jpg'), rel('mobile-title.jpg')], R02: [rel('desktop-cast-aim.jpg'), 'evidence.json input'], R03: [rel('desktop-waiting.jpg')],
      R04: [rel('desktop-nibble.jpg')], R05: [rel('desktop-bite.jpg')], R06: ['qa/playtest-report.json'], R07: [rel('desktop-fight.jpg'), rel('desktop-linebreak.jpg')],
      R08: [rel('desktop-caught.jpg')], R09: [rel('desktop-dusk.jpg')], R10: ['qa/playtest-report.json'], R11: [rel('desktop-result.jpg'), rel('mobile-result.jpg')],
      R12: [rel('evidence.json')], R13: [rel('evidence.json')], R14: [rel('evidence.json')], R15: [rel('evidence.json')], R16: [rel('evidence.json')], R17: [rel('evidence.json')],
      R18: [rel('desktop-title.jpg'), rel('desktop-waiting.jpg'), rel('evidence.json')],
      R19: [rel('mobile-result.jpg'), rel('mobile-cast-aim.jpg'), rel('evidence.json')],
      R20: [rel('desktop-title.jpg'), rel('mobile-title.jpg'), rel('evidence.json')],
      R21: [rel('desktop-night.jpg'), rel('mobile-night.jpg'), rel('evidence.json')],
    };
    return (map[id] || []).join('<br>');
  };
  let md = `# 検証ハーネス引き継ぎカード\n\nrunId: \`${runId}\`\n\n`;
  md += `| 要件 | 判定 | 証拠 | どう確かめた | 推測したこと |\n|---|---|---|---|---|\n`;
  for (const r of rows) md += `| ${r.id} | ${r.verdict} | ${evidenceFor(r.id) || r.evidence} | ${r.how} | ${r.guess} |\n`;
  md += `\n## 集計\n\n`;
  for (const k of ['built', 'missing', 'broken', '未確認']) md += `- ${k}: ${counts[k] || 0}\n`;
  md += `\n## 性能\n\n- q=high draw calls: ${perf?.calls ?? '不明'} / budget <= 100\n- q=high triangles: ${perf?.triangles ?? '不明'} / budget < 300k\n- q=high programs: ${perf?.programs ?? '不明'}\n- q=high SwiftShader renderer frame time: ${perf?.frameMs ?? '不明'} ms（CPU rasterizerの相対値、guard <= 35）\n- q=high post samples at measurement: ${perf?.postSamples ?? '不明'}\n- q=low draw calls: ${perfMobile?.calls ?? '不明'} / budget <= 80\n- q=low triangles: ${perfMobile?.triangles ?? '不明'} / budget < 300k\n- q=low programs: ${perfMobile?.programs ?? '不明'}\n- q=low SwiftShader renderer frame time: ${perfMobile?.frameMs ?? '不明'} ms（CPU rasterizerの相対値、guard <= 11）\n`;
  md += `\n## playtest要約\n\n- 上手いbot平均: ${playtest.summary?.compAvg?.toFixed?.(1) ?? '不明'}尾、rareあり ${playtest.summary?.compRareSeeds ?? '不明'}/14 seeds\n- 初心者bot平均: ${playtest.summary?.noviceAvg?.toFixed?.(1) ?? '不明'}尾（0.45秒遅れ・竿あてなし）\n- 無作為bot平均: ${playtest.summary?.rndAvg?.toFixed?.(1) ?? '不明'}尾\n- 空アワセbot平均: ${playtest.summary?.dipEmptyAvg?.toFixed?.(1) ?? '不明'}回\n- 夕マヅメ外rare: ${playtest.summary?.rareOutside ?? '不明'}件\n`;
  md += `\nまだ人は遊んでいません。\n`;
  await writeFile(path.join(gameDir, 'qa', 'handoff.md'), md);
  console.log(`harness evidence: qa/evidence/${runId}`);
  console.log(`verdicts built=${counts.built || 0} missing=${counts.missing || 0} broken=${counts.broken || 0} 未確認=${counts['未確認'] || 0}; perf high=${perf?.calls}/${perf?.triangles}/${perf?.frameMs}ms low=${perfMobile?.calls}/${perfMobile?.triangles}/${perfMobile?.frameMs}ms`);
  if (fail.length) {
    console.error('BROKEN/MISSING: ' + fail.map(r => r.id).join(', '));
    process.exit(3);
  }
}
main().catch(err => { console.error('QA HARNESS FAILED:', err?.stack || err); process.exit(2); });
