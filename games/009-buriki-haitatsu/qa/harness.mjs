// qa/harness.mjs — zero-dependency raw-CDP evidence harness for 「ブリキの配達便」.
import http from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, rm, mkdtemp, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const gameDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const root = path.resolve(gameDir, '../..');
const GAME = '/games/009-buriki-haitatsu/index.html';
const chromeBin = process.env.CHROME_BIN || (existsSync('/opt/google/chrome/chrome') ? '/opt/google/chrome/chrome' : '/usr/bin/google-chrome');
const evidenceRoot = path.join(gameDir, 'qa', 'evidence');
const runId = 'run-' + new Date().toISOString().replace(/[:.]/g, '-');
const outDir = path.join(evidenceRoot, runId);
const states = ['title', 'play', 'closeup', 'winding', 'deliver', 'fall', 'result'];
const MIME = new Map([['.html','text/html; charset=utf-8'],['.js','text/javascript; charset=utf-8'],['.mjs','text/javascript; charset=utf-8'],['.css','text/css; charset=utf-8'],['.png','image/png'],['.jpg','image/jpeg'],['.json','application/json'],['.ogg','audio/ogg'],['.m4a','audio/mp4'],['.woff2','font/woff2'],['.glb','model/gltf-binary'],['.txt','text/plain; charset=utf-8']]);
function serveStatic() {
  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://local'); let file = path.normalize(decodeURIComponent(url.pathname));
      const full = path.join(root, file); if (!full.startsWith(root)) throw new Error('bad path');
      const data = await readFile(full);
      res.writeHead(200, { 'content-type': MIME.get(path.extname(full)) || 'application/octet-stream', 'content-length': data.length }); res.end(data);
    } catch { res.writeHead(404); res.end('not found'); }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}
class CDP {
  constructor(url) { this.ws = new WebSocket(url); this.seq = 0; this.pending = new Map(); this.listeners = new Map();
    this.opened = new Promise((resolve, reject) => { this.ws.addEventListener('open', resolve, { once: true }); this.ws.addEventListener('error', reject, { once: true }); });
    this.ws.addEventListener('message', e => { const msg = JSON.parse(e.data);
      if (msg.id && this.pending.has(msg.id)) { const p = this.pending.get(msg.id); this.pending.delete(msg.id); msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result); }
      else if (msg.method) for (const fn of this.listeners.get(msg.method) || []) fn(msg.params, msg.sessionId); }); }
  on(method, fn) { if (!this.listeners.has(method)) this.listeners.set(method, []); this.listeners.get(method).push(fn); }
  async send(method, params = {}, sessionId) { await this.opened; const id = ++this.seq; this.ws.send(JSON.stringify({ id, method, params, sessionId })); return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject })); }
  close() { try { this.ws.close(); } catch {} }
}
async function waitFor(fn, timeout, label) { const end = Date.now() + timeout; let last; while (Date.now() < end) { last = await fn(); if (last) return last; await new Promise(r => setTimeout(r, 120)); } throw new Error(`timeout waiting for ${label}${last ? `: ${last}` : ''}`); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const layoutCheckSource = `(() => {
  const vw=innerWidth,vh=innerHeight;
  const visible=el=>{if(!(el instanceof Element))return false;if(['SCRIPT','STYLE','CANVAS'].includes(el.tagName))return false;const cs=getComputedStyle(el);if(cs.display==='none'||cs.visibility==='hidden'||+cs.opacity===0)return false;const r=el.getBoundingClientRect();return r.width>2&&r.height>2};
  const els=[...document.querySelectorAll('body *')].filter(el=>visible(el)&&!el.children.length&&[...el.childNodes].some(n=>n.nodeType===Node.TEXT_NODE&&n.textContent.trim())).map(el=>({el,text:el.textContent.trim().replace(/\\s+/g,' ').slice(0,24),r:el.getBoundingClientRect()}));
  const outside=[],overlap=[];
  for(const a of els)if(a.r.left<-1||a.r.top<-1||a.r.right>vw+1||a.r.bottom>vh+1)outside.push(a.text+'@'+[a.r.left,a.r.top,a.r.right,a.r.bottom].map(v=>Math.round(v)).join(','));
  const contained=(a,b)=>a.el.contains(b.el)||b.el.contains(a.el);
  for(let i=0;i<els.length;i++)for(let j=i+1;j<els.length;j++){const a=els[i],b=els[j];if(contained(a,b))continue;const x=Math.max(0,Math.min(a.r.right,b.r.right)-Math.max(a.r.left,b.r.left));const y=Math.max(0,Math.min(a.r.bottom,b.r.bottom)-Math.max(a.r.top,b.r.top));const area=x*y,smaller=Math.min(a.r.width*a.r.height,b.r.width*b.r.height);if(area/Math.max(1,smaller)>.14)overlap.push(a.text+' / '+b.text)}
  return {outside,overlap,count:els.length,viewport:[vw,vh]};
})()`;

async function main() {
  if (!existsSync(chromeBin)) throw new Error(`Chrome not found at ${chromeBin}`);
  await mkdir(evidenceRoot, { recursive: true });
  for (const ent of await readdir(evidenceRoot, { withFileTypes: true }).catch(() => [])) if (ent.isDirectory() && ent.name.startsWith('run-')) await rm(path.join(evidenceRoot, ent.name), { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  const server = await serveStatic(), appPort = server.address().port;
  const debugPort = 20000 + Math.floor(Math.random() * 20000);
  const userDir = await mkdtemp(path.join(os.tmpdir(), 'buriki-chrome-'));
  const env = { ...process.env }; delete env.DISPLAY;
  const chrome = spawn(chromeBin, ['--headless=new','--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader','--use-gl=angle','--ignore-gpu-blocklist','--mute-audio','--window-size=1280,720','--hide-scrollbars','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows',`--remote-debugging-port=${debugPort}`,`--user-data-dir=${userDir}`,'about:blank'], { stdio: ['ignore','ignore','pipe'], env });
  let chromeErr = '', chromeExited = false, cdp;
  chrome.stderr.on('data', d => chromeErr += d); chrome.on('exit', () => chromeExited = true);
  const errors = [], captures = [], modeReports = {};
  let perf = null, perfMobile = null, recTest = null, modelInfo = null, audioDecode = null;
  try {
    await waitFor(async () => { try { return await fetch(`http://127.0.0.1:${debugPort}/json/version`).then(r => r.json()); } catch { return null; } }, 10000, 'Chrome DevTools endpoint');
    const version = await fetch(`http://127.0.0.1:${debugPort}/json/version`).then(r => r.json());
    cdp = new CDP(version.webSocketDebuggerUrl); await cdp.opened;
    cdp.on('Runtime.consoleAPICalled', p => { if (p.type === 'error') errors.push(p.args?.map(a => a.value ?? a.description ?? '').join(' ') || 'console error'); });
    cdp.on('Runtime.exceptionThrown', p => errors.push(p.exceptionDetails?.exception?.description || p.exceptionDetails?.text || 'exception'));
    cdp.on('Log.entryAdded', p => { if (p.entry?.level === 'error' && !/favicon/.test(p.entry?.text || '')) if (!/\/sound\//.test(p.entry?.url || '')) errors.push(p.entry.text || 'log error'); });
    async function openMode(mode, width, height, mobile, q, extra = '') {
      const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
      const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
      await cdp.send('Page.enable', {}, sessionId); await cdp.send('Runtime.enable', {}, sessionId); await cdp.send('Log.enable', {}, sessionId);
      await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile }, sessionId);
      if (mobile) await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }, sessionId);
      const evaluate = async expression => { const r = await cdp.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
      await cdp.send('Page.navigate', { url: `http://127.0.0.1:${appPort}${GAME}?seed=7&q=${q}${extra}` }, sessionId);
      await waitFor(() => evaluate('!!(window.__game && window.__game.ready && window.__qa)').catch(() => false), 30000, mode + ' ready');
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
        titleVisible:!document.getElementById('titleScreen')?.classList.contains('hidden'),
        resultVisible:!document.getElementById('resultScreen')?.classList.contains('hidden'),
        hudVisible:!document.getElementById('hud')?.classList.contains('hidden'),
        notice:document.getElementById('eventCall')?.textContent||'',noticeVisible:!document.getElementById('eventCall')?.classList.contains('hidden'),
        request:document.getElementById('requestNow')?.textContent||'',next:document.getElementById('requestNext')?.textContent||'',
        help:document.getElementById('driveHelp')?.textContent||'',turns:document.getElementById('turns')?.textContent||'',
        title:document.querySelector('h1')?.textContent||'',startText:document.getElementById('startBtn')?.textContent||'',
        rank:document.getElementById('rankLine')?.textContent||'',best:document.getElementById('bestScore')?.textContent||''
      }))()`);
      const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }, ctx.sessionId);
      const image = `${ctx.mode}-${state}.jpg`; await writeFile(path.join(outDir, image), Buffer.from(shot.data, 'base64'));
      const pixelOk = pixels && pixels.mean > 12 && pixels.mean < 245 && pixels.stddev > 7 && pixels.colored > 0.12;
      const layoutOk = layout.outside.length === 0 && layout.overlap.length === 0;
      const report = { pixelOk, layoutOk, pixels, layout, snap, extra };
      captures.push({ mode: ctx.mode, state, report, image, pixelMetrics: pixels });
      (modeReports[ctx.mode] ??= { captures: {} }).captures[state] = report;
      return report;
    }
    async function key(ctx, type, code, keyName, text = '') {
      const vk = code === 'Space' ? 32 : code === 'ArrowRight' ? 39 : code === 'Enter' ? 13 : code === 'KeyM' ? 77 : 0;
      await cdp.send('Input.dispatchKeyEvent', { type, code, key: keyName, text, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }, ctx.sessionId);
    }
    async function inputDesktop(ctx) {
      await cdp.send('Target.activateTarget', { targetId: ctx.targetId }).catch(() => {});
      await ctx.evaluate('window.__qa.setState("title")');
      await ctx.evaluate('window.__qa.setPausedForScreenshot(false)');
      await key(ctx, 'rawKeyDown', 'Enter', 'Enter'); await key(ctx, 'keyUp', 'Enter', 'Enter'); await sleep(180);
      const started = (await ctx.evaluate('window.__qa.snapshot()')).phase === 'play';
      await ctx.evaluate('window.__kbd=[];addEventListener("keydown",e=>window.__kbd.push([e.type,e.code,e.key]));addEventListener("keyup",e=>window.__kbd.push([e.type,e.code,e.key]))');
      await key(ctx, 'rawKeyDown', 'Space', ' ', ' ');
      let windSnap = null;
      for (let i = 0; i < 30; i++) {
        await sleep(100);
        windSnap = await ctx.evaluate('window.__qa.snapshot()');
        if ((windSnap.windTurns || 0) > 0.9) break;
      }
      const winding = windSnap.mode === 'winding' && windSnap.windTurns > 0.9;
      await key(ctx, 'keyUp', 'Space', ' ', ' ');
      let releaseSnap = null, running = false;
      for (let i = 0; i < 25 && !running; i++) { await sleep(40); releaseSnap = await ctx.evaluate('window.__qa.snapshot()'); running = releaseSnap.mode === 'running'; }
      await sleep(300);
      const lateSnap = await ctx.evaluate('window.__qa.snapshot()');
      await key(ctx, 'rawKeyDown', 'KeyM', 'm'); await key(ctx, 'keyUp', 'KeyM', 'm'); await sleep(100);
      const muted = (await ctx.evaluate('window.__qa.snapshot()')).muted === true;
      await key(ctx, 'rawKeyDown', 'KeyM', 'm'); await key(ctx, 'keyUp', 'KeyM', 'm');
      return { ok: started && winding && running, started, winding, running, windSnap, releaseSnap, lateSnap, muted, kbd: await ctx.evaluate('window.__kbd||[]') };
    }
    async function inputMobile(ctx) {
      await cdp.send('Target.activateTarget', { targetId: ctx.targetId }).catch(() => {});
      await ctx.evaluate('window.__qa.setState("title")');
      await ctx.evaluate('window.__qa.setPausedForScreenshot(false)');
      const rb = await ctx.evaluate(`(()=>{const r=document.getElementById('startBtn').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: rb.x, y: rb.y }] }, ctx.sessionId);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }, ctx.sessionId); await sleep(180);
      const started = (await ctx.evaluate('window.__qa.snapshot()')).phase === 'play';
      const kb = await ctx.evaluate(`(()=>{const r=document.getElementById('touchKey').getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: kb.x, y: kb.y }] }, ctx.sessionId); await sleep(900);
      const winding = (await ctx.evaluate('window.__qa.snapshot()')).mode === 'winding';
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }, ctx.sessionId);
      // poll: on a loaded box the first frames after release can lag past a fixed 180 ms sample
      let running = false;
      for (let i = 0; i < 25 && !running; i++) { await sleep(40); running = (await ctx.evaluate('window.__qa.snapshot()')).mode === 'running'; }
      return { ok: started && winding && running, started, winding, running };
    }

    const desktop = await openMode('desktop', 1280, 720, false, 'high');
    const mobile = await openMode('mobile', 390, 844, true, 'low');
    modelInfo = await desktop.evaluate(`(()=>{let meshes=0,named=0,inst=0;window.__game.scene.traverse(o=>{if(o.isMesh)meshes++;if(o.isInstancedMesh)inst++;if(o.name&&o.name.startsWith('SM_'))named++});return {meshes,named:Math.max(named,window.__game.glbNamed||0),bakedSceneNamed:named,instanced:inst,calls:window.__game.calls,triangles:window.__game.triangles}})()`);
    audioDecode = await desktop.evaluate(`(async()=>{const names=['wind_tick_a','wind_tick_b','wind_tick_c','wind_full','overwind_slip','release','run_loop','bump','deliver','perfect','fall','timeup','ui_select','bgm'];const AC=window.AudioContext||window.webkitAudioContext;const ctx=new AC();const rows=[];for(const ext of ['ogg','m4a'])for(const n of names){const file=n+'.'+ext;try{const r=await fetch('sound/'+file);if(!r.ok)throw new Error('HTTP '+r.status);const b=await ctx.decodeAudioData(await r.arrayBuffer());rows.push({file,duration:+b.duration.toFixed(3),ok:true})}catch(e){rows.push({file,error:String(e&&e.message||e),ok:false})}}if(ctx.close)ctx.close().catch(()=>{});return rows})()`);
    audioDecode.ok = audioDecode.length === 28 && audioDecode.every(r => r.ok && r.duration > 0.03);
    for (const st of states) await captureState(desktop, st);
    for (const st of states) await captureState(mobile, st);
    modeReports.desktop.input = await inputDesktop(desktop);
    modeReports.mobile.input = await inputMobile(mobile);

    // Performance over 120 live play frames, measured separately in HIGH desktop and LOW mobile.
    await cdp.send('Target.activateTarget', { targetId: desktop.targetId }).catch(() => {});
    await mobile.evaluate('window.__qa.setPausedForScreenshot(true)');
    await desktop.evaluate('window.__qa.setState("play")'); await desktop.evaluate('window.__qa.setPausedForScreenshot(false)');
    await desktop.evaluate('new Promise(r=>{let n=0;const f=()=>{if(++n>=120)r(1);else requestAnimationFrame(f)};requestAnimationFrame(f)})');
    perf = await desktop.evaluate('window.__qa.metrics()'); perf.budget = { calls: 120, triangles: 300000 }; perf.ok = perf.calls < 120 && perf.triangles < 300000;
    await cdp.send('Target.activateTarget', { targetId: mobile.targetId }).catch(() => {});
    await desktop.evaluate('window.__qa.setPausedForScreenshot(true)');
    await mobile.evaluate('window.__qa.setState("play")'); await mobile.evaluate('window.__qa.setPausedForScreenshot(false)');
    await mobile.evaluate('new Promise(r=>{let n=0;const f=()=>{if(++n>=120)r(1);else requestAnimationFrame(f)};requestAnimationFrame(f)})');
    perfMobile = await mobile.evaluate('window.__qa.metrics()'); perfMobile.budget = { calls: 120, triangles: 300000 }; perfMobile.ok = perfMobile.calls < 120 && perfMobile.triangles < 300000;

    // Deterministic recording hooks and audio mixdown log in the silent build.
    const rec = await openMode('record', 640, 360, false, 'low', '&record=30&bot=1');
    recTest = await rec.evaluate(`(()=>{const a=window.__rec.begin();window.__rec.start();let last;for(let i=0;i<180;i++)last=window.__rec.step(true);return {begin:a,last,log:window.__rec.audioLog.slice(0,30),names:[...new Set(window.__rec.audioLog.map(x=>x.cue||x.name))],variants:[...new Set(window.__rec.audioLog.filter(x=>x.cue==='wind_tick').map(x=>x.variant))],rates:window.__rec.audioLog.filter(x=>x.cue==='wind_tick').map(x=>x.rate)}})()`);
    recTest.ok = !!(recTest.begin && recTest.last && recTest.names.includes('wind_tick') && recTest.names.includes('@state') && recTest.variants.length && recTest.rates.every(r => r >= 0.96 && r <= 1.1232));
    for (const ctx of [desktop, mobile, rec]) await cdp.send('Target.closeTarget', { targetId: ctx.targetId }).catch(() => {});
  } finally {
    if (cdp) cdp.close(); if (!chromeExited) chrome.kill('SIGKILL'); server.close(); await rm(userDir, { recursive: true, force: true }).catch(() => {});
    if (chromeErr && process.env.DEBUG_HARNESS) console.error(chromeErr);
  }

  const playtest = JSON.parse(await readFile(path.join(gameDir, 'qa', 'playtest-report.json'), 'utf8').catch(() => '{}'));
  const manifest = { runId, created: new Date().toISOString(), captures, perf, perfMobile, recTest, audioDecode, modelInfo, errors, input: { desktop: modeReports.desktop?.input, mobile: modeReports.mobile?.input } };
  await writeFile(path.join(outDir, 'evidence.json'), JSON.stringify(manifest, null, 2));
  const get = (mode, st) => modeReports[mode]?.captures?.[st];
  const capOK = (mode, st) => { const r = get(mode, st); return !!(r && r.pixelOk && r.layoutOk); };
  const pair = st => capOK('desktop', st) && capOK('mobile', st);
  const rows = [], add = (id, verdict, evidence, how, guess) => rows.push({ id, verdict, evidence, how, guess });
  const noErr = errors.length === 0, inpD = modeReports.desktop?.input, inpM = modeReports.mobile?.input;
  const playtestOk = playtest.summary?.compAvg > 0;
  add('R01', noErr && modelInfo?.named > 40 ? 'built' : 'broken', 'evidence.json errors/modelInfo', '必要物のfetch、GLB内SM_* mesh数、console errorを確認', 'ファイル内容の最終レビューは人の目では未確認');
  add('R02', pair('title') && get('desktop','title')?.extra.title === 'ブリキの配達便' && get('desktop','title')?.extra.startText === 'はじめる' ? 'built' : 'broken', 'desktop-title.jpg / mobile-title.jpg', '両サイズで題字・button・画素・layoutを確認', '書体の美しさは人の目では未確認');
  add('R03', pair('winding') && get('desktop','winding')?.snap.mode === 'winding' && +get('desktop','winding')?.extra.turns > 4 ? 'built' : 'broken', 'desktop-winding.jpg / mobile-winding.jpg', '実コアwinding状態、巻き数HUD、gauge、画素を確認', '鍵の回転速度の体感は未確認');
  add('R04', playtestOk ? 'built' : 'broken', 'qa/playtest-report.json', 'node playtestでoverwind eventと3秒ロスをassert', '滑る音の聞こえ方は未確認');
  add('R05', inpD?.ok && inpM?.ok ? 'built' : 'broken', 'evidence.json input tests', 'raw CDP key/touchでwinding→release→runningを確認', '舵効きの手触りは未確認');
  add('R06', pair('deliver') && get('desktop','deliver')?.snap.deliveries >= 1 ? 'built' : 'broken', 'desktop-deliver.jpg / mobile-deliver.jpg', '実コアdeliver状態が配達数を進めることを確認', 'ぴったり判定の気持ちよさは未確認');
  add('R07', playtestOk && modelInfo?.instanced >= 4 ? 'built' : 'broken', 'qa/playtest-report.json / evidence.json modelInfo', 'bump/fall到達とInstancedMeshの存在を確認', '鶏・独楽の動きの見た目は未確認');
  add('R08', pair('fall') && get('desktop','fall')?.snap.mode === 'falling' ? 'built' : 'broken', 'desktop-fall.jpg / mobile-fall.jpg', '実コアfalling状態・告知文を両サイズで確認', '落下中のmotionは静止画では未確認');
  add('R09', pair('result') && get('desktop','result')?.extra.resultVisible && get('desktop','result')?.extra.rank ? 'built' : 'broken', 'desktop-result.jpg / mobile-result.jpg', 'result card、rank、best DOM、画素を確認', 'rank閾値のゲームバランスは未確認');
  add('R10', inpD?.ok && inpM?.ok && inpD?.muted ? 'built' : 'broken', 'evidence.json input tests', 'desktop Enter/Space/M、mobile touch button/keyをCDP入力で確認', '実機タッチの押し心地は未確認');
  add('R11', pair('play') ? '未確認' : 'broken', 'desktop-play.jpg / mobile-play.jpg', '3層・印刷・影は画素とJPEGで確認。美的判断は主観', '玩具写真らしさの最終判断は人の目では未確認');
  add('R12', perf?.ok && perfMobile?.ok ? 'built' : 'broken', 'evidence.json perf', `120 play frames: HIGH/Bokeh calls=${perf?.calls}, tris=${perf?.triangles} (budgeted <120); LOW calls=${perfMobile?.calls}, tris=${perfMobile?.triangles} (budgeted)`, 'SwiftShader上の時間ではなくdraw/tri budgetを確認。実機GPUは未確認');
  add('R13', playtestOk ? 'built' : 'broken', 'qa/playtest-report.json', `competent avg=${playtest.summary?.compAvg?.toFixed?.(1)}、novice avg=${playtest.summary?.noviceAvg?.toFixed?.(1)}、replay/overwind/fall assertions`, '人間にとっての難度は未確認');
  add('R14', recTest?.ok && noErr ? 'built' : 'broken', 'evidence.json recTest', `record mode begin/start/step、audioLog names=${recTest?.names?.join?.(',')}`, '音色・音量の最終バランスは人の耳では未確認');
  add('R15', states.every(pair) ? 'built' : 'broken', 'desktop/mobile JPEG + evidence.json', '7状態×2サイズでsetState、JPEG、pixel scan、layout scanを確認', '撮影構図の最終判断は人の目では未確認');
  add('R16', audioDecode?.ok ? 'built' : 'broken', 'evidence.json audioDecode', `headless Chromeで音声${audioDecode?.length || 0}ファイルをfetch+decodeAudioData、durationを記録`, '実際の音量バランスは人の耳では未確認');
  const counts = rows.reduce((a, r) => (a[r.verdict] = (a[r.verdict] || 0) + 1, a), {});
  const fail = rows.filter(r => r.verdict === 'broken' || r.verdict === 'missing');
  const rel = img => `evidence/${runId}/${img}`;
  const evMap = { R01:[rel('evidence.json')],R02:[rel('desktop-title.jpg'),rel('mobile-title.jpg')],R03:[rel('desktop-winding.jpg'),rel('mobile-winding.jpg')],R04:['qa/playtest-report.json'],R05:[rel('evidence.json')],R06:[rel('desktop-deliver.jpg')],R07:[rel('evidence.json')],R08:[rel('desktop-fall.jpg')],R09:[rel('desktop-result.jpg'),rel('mobile-result.jpg')],R10:[rel('evidence.json')],R11:[rel('desktop-play.jpg')],R12:[rel('evidence.json')],R13:['qa/playtest-report.json'],R14:[rel('evidence.json')],R15:[rel('desktop-title.jpg'),rel('mobile-result.jpg')],R16:[rel('evidence.json')] };
  let md = `# 検証ハーネス引き継ぎカード\n\nrunId: \`${runId}\`\n\n| 要件 | 判定 | 証拠 | どう確かめた | 推測したこと |\n|---|---|---|---|---|\n`;
  for (const r of rows) md += `| ${r.id} | ${r.verdict} | ${(evMap[r.id] || [r.evidence]).join('<br>')} | ${r.how} | ${r.guess} |\n`;
  md += `\n## 集計\n\n- built: ${counts.built || 0}\n- missing: ${counts.missing || 0}\n- broken: ${counts.broken || 0}\n- 未確認: ${counts['未確認'] || 0}\n\n## 性能\n\n- HIGH draw calls with Bokeh: ${perf?.calls ?? '不明'} / budget < 120\n- HIGH triangles: ${perf?.triangles ?? '不明'} / budget < 300k\n- LOW draw calls: ${perfMobile?.calls ?? '不明'} / budget < 120\n- LOW triangles: ${perfMobile?.triangles ?? '不明'} / budget < 300k\n\n## playtest要約\n\n- 上手いbot平均: ${playtest.summary?.compAvg?.toFixed?.(1) ?? '不明'}件\n- 初心者bot平均: ${playtest.summary?.noviceAvg?.toFixed?.(1) ?? '不明'}件\n\nまだ人は遊んでいません。\n`;
  await writeFile(path.join(gameDir, 'qa', 'handoff.md'), md);
  console.log(`harness evidence: qa/evidence/${runId}`);
  console.log(`verdicts built=${counts.built || 0} missing=${counts.missing || 0} broken=${counts.broken || 0} 未確認=${counts['未確認'] || 0}; perf high=${perf?.calls}/${perf?.triangles} low=${perfMobile?.calls}/${perfMobile?.triangles}`);
  if (fail.length) { console.error('BROKEN/MISSING: ' + fail.map(r => r.id).join(', ')); process.exit(3); }
}
main().catch(err => { console.error('QA HARNESS FAILED:', err?.stack || err); process.exit(2); });
