// qa/harness.mjs — evidence harness for 「町から市へ」. Raw CDP over Node >= 22 WebSocket, no dependencies.
// Judges every row of qa/brief.md as built / missing / broken / 未確認 from screenshots, DOM, real input and counters,
// writes qa/evidence/<runId>/ (JPEGs + evidence.json) and qa/handoff.md, and exits 1 on any broken or missing row.
// Env: CHROME_BIN (browser), QA_ROOT (directory served as the site root, default ../.. = the repo), QA_PATH (URL path).
import { writeFile, mkdir, readdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve, launchChrome, openPage, sleep, CHROME } from './cdp.mjs';

const GAME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(process.env.QA_ROOT || path.join(GAME, '..', '..'));
const URLPATH = process.env.QA_PATH || `/games/${path.basename(GAME)}/`;
const STATES = ['title', 'play-early', 'play-mid', 'overlay-pollution', 'overlay-landvalue', 'kessan', 'city', 'city-full', 'closeup', 'result-win', 'result-loss'];
const SOUNDS = ['place_road', 'place_zone', 'place_plant', 'bulldoze', 'build_up', 'ui_tick', 'month_tick', 'kessan', 'city_fanfare', 'alert', 'result_good', 'result_bad', 'amb_town', 'bgm_town', 'bgm_result'];
const { PALETTE_LIST } = await import(new URL('../palette.js', import.meta.url));

// --- colour science for the palette-coverage row (CIE Lab, dE76) ----------------------------------------------
function lab([r, g, b]) {
  [r, g, b] = [r, g, b].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, y = r * 0.2126 + g * 0.7152 + b * 0.0722, z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
// The declared grade (tilt-shift pass: saturation x1.12, contrast x1.06; visual2) and the lit/shade band of a painted model.
function graded(hex, f) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return c.map((v) => l + (v - l) * 1.12).map((v) => Math.max(0, Math.min(255, Math.round(((v * f - 0.5) * 1.06 + 0.5) * 255))));
}
const PAL = PALETTE_LIST.flatMap((h) => [0.6, 0.72, 0.86, 1, 1.12].map((f) => lab(graded(h, f)))); // sunlit to the shaded side of a model on a sunny day
function paletteShare(det) {
  let good = 0, n = 0;
  for (let i = 0; i < det.data.length; i += 3) {
    const l = lab([det.data[i], det.data[i + 1], det.data[i + 2]]); let best = 1e9;
    for (const p of PAL) { const d = (l[0] - p[0]) ** 2 + (l[1] - p[1]) ** 2 + (l[2] - p[2]) ** 2; if (d < best) best = d; }
    if (best <= 144) good++; n++;
  }
  return { share: +(good / Math.max(1, n)).toFixed(4), pixels: n };
}
const diffShare = (a, b) => {
  if (!a || !b || a.data.length !== b.data.length) return 0;
  let ch = 0; for (let i = 0; i < a.data.length; i += 3) if (Math.max(Math.abs(a.data[i] - b.data[i]), Math.abs(a.data[i + 1] - b.data[i + 1]), Math.abs(a.data[i + 2] - b.data[i + 2])) >= 18) ch++;
  return ch / (a.data.length / 3);
};

// DOM layout scan: visible text must stay on screen, inside its panel, not overlap other text; phones: >= 14 px text, >= 44 px buttons.
const LAYOUT = `(() => {
  const vw = innerWidth, vh = innerHeight, mobile = vw < 700, out = { offscreen: [], overlaps: [], clipped: [], small: [], tinyButtons: [], texts: 0 };
  const vis = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity < 0.05) return false; } return true; };
  const items = [];
  for (const el of document.querySelectorAll('body *')) {
    if (el.closest('#popLayer') || el.id === 'err' || !vis(el)) continue;
    const tn = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
    if (!tn.length) continue;
    let r = null;
    for (const n of tn) { const rg = document.createRange(); rg.selectNodeContents(n); for (const q of rg.getClientRects()) { if (q.width < 1) continue; r = r ? { l: Math.min(r.l, q.left), t: Math.min(r.t, q.top), r: Math.max(r.r, q.right), b: Math.max(r.b, q.bottom) } : { l: q.left, t: q.top, r: q.right, b: q.bottom }; } }
    if (!r) continue;
    const label = (el.id || el.className || el.tagName) + ':' + el.textContent.trim().slice(0, 14);
    items.push({ el, r, label }); out.texts++;
    if (r.l < -1 || r.t < -1 || r.r > vw + 1 || r.b > vh + 1) out.offscreen.push(label);
    const box = el.closest('button, .paper, .hudCell, .taxText');
    if (box && box !== el) { const b = box.getBoundingClientRect(); if (r.l < b.left - 1 || r.r > b.right + 1 || r.t < b.top - 2 || r.b > b.bottom + 2) out.clipped.push(label); }
    if (mobile && parseFloat(getComputedStyle(el).fontSize) < 13.9) out.small.push(label + '@' + getComputedStyle(el).fontSize);
  }
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
    const a = items[i], b = items[j];
    if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
    const ox = Math.min(a.r.r, b.r.r) - Math.max(a.r.l, b.r.l), oy = Math.min(a.r.b, b.r.b) - Math.max(a.r.t, b.r.t);
    if (ox > 2 && oy > 2) out.overlaps.push(a.label + ' x ' + b.label);
  }
  if (mobile) for (const b of document.querySelectorAll('button')) { if (!vis(b)) continue; const r = b.getBoundingClientRect(); if (r.width < 43.5 || r.height < 43.5) out.tinyButtons.push((b.id || b.textContent.trim()) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height)); }
  out.ok = !out.offscreen.length && !out.overlaps.length && !out.clipped.length && !out.small.length && !out.tinyButtons.length;
  return out;
})()`;

const t0 = Date.now();
const log = (...a) => { if (process.env.QA_VERBOSE !== '0') console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a); };
const rows = [], add = (id, verdict, evidence, how, assumed) => rows.push({ id, verdict, evidence, how, assumed });
const runId = 'run-' + new Date().toISOString().replace(/[:.]/g, '-');
const evRoot = path.join(GAME, 'qa', 'evidence'), outDir = path.join(evRoot, runId);
await mkdir(outDir, { recursive: true });
const server = await serve(ROOT), base = `http://127.0.0.1:${server.address().port}${URLPATH}`;
const errors = [], E = { runId, base: URLPATH, platform: process.platform, chrome: path.basename(CHROME), captures: [], errors };
let br;
try {
  br = await launchChrome(); log('chrome up');
  // ---------- 1. state evidence on desktop (HIGH) and phone (LOW, DPR 2) ----------
  const desk = await openPage(br, base + '?seed=7&q=high', { width: 1280, height: 720, errors });
  const phone = await openPage(br, base + '?seed=7&q=low', { width: 390, height: 844, mobile: true, dpr: 2, errors });
  E.gl = await desk.ev(`(()=>{const gl=window.__three.renderer.getContext();const e=gl.getExtension('WEBGL_debug_renderer_info');return e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):'unknown'})()`);
  const tab = await openPage(br, base + '?seed=7&q=low', { width: 768, height: 1024, mobile: false, errors }); // tablet portrait (visual2)
  const tabL = await openPage(br, base + '?seed=7&q=low', { width: 1024, height: 768, mobile: false, errors }); // tablet landscape (visual2)
  for (const [tag, pg] of [['desktop', desk], ['mobile', phone], ['tablet', tab], ['tabletL', tabL]]) {
    for (const st of tag === 'tablet' ? ['title', 'play-mid', 'kessan', 'result-win'] : tag === 'tabletL' ? ['title', 'result-win'] : STATES) {
      log(tag, st);
      await pg.ev(`window.__qa.setState(${JSON.stringify(st)}).then(()=>1)`);
      await pg.frames(4);
      await pg.ev('window.__qa.setPausedForScreenshot(true)');
      const file = `${tag}-${st}.jpg`, shot = await pg.shot(path.join(outDir, file));
      const px = await pg.ev('window.__qa.capturePixels()');
      const layout = await pg.ev(LAYOUT);
      const snap = await pg.ev('window.__qa.snapshot()');
      const palette = paletteShare(await pg.ev('window.__qa.captureDetailed(10)'));
      await pg.ev('window.__qa.setPausedForScreenshot(false)');
      E.captures.push({ tag, state: st, file, ...shot, pixel: { mean: +px.mean.toFixed(1), stddev: +px.stddev.toFixed(1), colored: +px.colored.toFixed(3), ok: px.stddev > 8 && px.colored > 0.2 }, layout, palette, phase: snap.phase, month: snap.month });
    }
  }
  log('---------- 2.');
  // ---------- 2. perf per tier over 120 frames of the full town ----------
  const perfOf = async (pg) => {
    await pg.ev('window.__qa.setState("city-full").then(()=>1)'); await pg.frames(30);
    return pg.ev(`new Promise(r=>{let n=0,c=0,t=0,p=0;const f=()=>{const m=window.__qa.metrics();c=Math.max(c,m.calls);t=Math.max(t,m.triangles);p=m.programs;if(++n>=120)r({calls:c,triangles:t,programs:p,tier:m.quality,dpr:m.dpr,frames:n});else requestAnimationFrame(f)};requestAnimationFrame(f)})`);
  };
  const lowDesk = await openPage(br, base + '?seed=7&q=low', { width: 1280, height: 720, errors });
  E.perf = { high: await perfOf(desk), low: await perfOf(lowDesk), lowPhone: await perfOf(phone) };
  await desk.close(); await lowDesk.close(); await phone.close(); await tab.close(); await tabL.close();
  log('---------- 3.');
  // ---------- 3. real input: keys and mouse on desktop ----------
  const inp = await openPage(br, base + '?seed=7&q=low', { width: 1280, height: 720, errors });
  const I = {};
  await inp.key('Enter', 'Enter'); await inp.frames(3);
  I.enterToPlay = (await inp.ev('window.__qa.snapshot()')).phase === 'play';
  const before = await inp.ev('window.__qa.snapshot()');
  const cell = await inp.ev('window.__qa.findBuild("road")');
  await inp.click(cell.screen.x, cell.screen.y); await inp.frames(2);
  const afterPreview = await inp.ev('window.__qa.snapshot()');
  await inp.click(cell.screen.x, cell.screen.y); await inp.frames(2);
  const afterBuild = await inp.ev('window.__qa.snapshot()');
  I.tapPreviewTap = afterPreview.counts.placed === before.counts.placed && !!afterPreview.previewCell && afterBuild.counts.placed === before.counts.placed + 1 && afterBuild.funds < before.funds;
  const line = await inp.ev('window.__qa.findLine("res", 4)');
  await inp.key('Digit2', '2'); await inp.frames(2);
  const beforeDrag = (await inp.ev('window.__qa.snapshot()')).counts.placed;
  if (line) await inp.drag(line);
  await inp.frames(2);
  I.dragPaint = (await inp.ev('window.__qa.snapshot()')).counts.placed - beforeDrag;
  const ov = [];
  for (let k = 0; k < 7; k++) { await inp.key('KeyO', 'o'); await inp.frames(2); ov.push((await inp.ev('window.__qa.snapshot()')).overlay); }
  I.overlays = ov; I.overlaysOk = ['use', 'power', 'traffic', 'pollution', 'landvalue', 'crime', 'none'].every((n) => ov.includes(n));
  I.legendShown = await inp.ev(`(()=>{document.querySelector('#mapBtn').click();return !document.getElementById('overlayLegend').classList.contains('hidden')})()`);
  await inp.key('KeyM', 'm'); I.mute = (await inp.ev('window.__qa.snapshot()')).muted; await inp.key('KeyM', 'm'); I.unmute = !(await inp.ev('window.__qa.snapshot()')).muted;
  await inp.key('Space', ' '); I.spaceRuns = (await inp.ev('window.__qa.snapshot()')).speed === 'normal';
  await inp.key('KeyF', 'f'); I.fast = (await inp.ev('window.__qa.snapshot()')).speed === 'fast';
  // 決算 must appear when month 12 closes (1年4月 + 12 months = 2年4月), using the real clock at 速い
  let kessan = null; const tK = Date.now();
  while (Date.now() - tK < 20000) { const { sn, vis } = await inp.ev(`(()=>({ sn: window.__qa.snapshot(), vis: !document.getElementById('kessanCard').classList.contains('hidden') }))()`); if (vis) { kessan = { month: sn.month, date: sn.date, ms: Date.now() - tK }; break; } await sleep(40); } // month and card read in one evaluation (no race)
  I.kessan = kessan; I.kessanAt12 = !!kessan && kessan.month === 12;
  if (kessan) { await inp.ev(`document.getElementById('kessanCard').click()`); await inp.frames(2); I.kessanTapClose = await inp.ev(`document.getElementById('kessanCard').classList.contains('hidden')`); }
  await inp.ev('window.__qa.setState("result-loss").then(()=>1)');
  const tR = performance.now(); await inp.key('KeyR', 'r'); await inp.frames(2);
  const rs = await inp.ev('window.__qa.snapshot()'); I.retryMs = Math.round(performance.now() - tR); I.retry = rs.phase === 'play' && rs.month === 0 && I.retryMs < 1000;
  E.inputDesktop = I; await inp.close();
  log('---------- 4.');
  // ---------- 4. real touch on the phone ----------
  const tp = await openPage(br, base + '?seed=7&q=low', { width: 390, height: 844, mobile: true, dpr: 2, errors });
  const T = {};
  const sb = await tp.ev(`(()=>{const r=document.getElementById('startBtn').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await tp.tap(sb.x, sb.y); await tp.frames(3);
  T.tapStart = (await tp.ev('window.__qa.snapshot()')).phase === 'play';
  const b0 = await tp.ev('window.__qa.snapshot()'), c0 = await tp.ev('window.__qa.findBuild("road")');
  await tp.tap(c0.screen.x, c0.screen.y); await tp.frames(2); await tp.tap(c0.screen.x, c0.screen.y); await tp.frames(2);
  const b1 = await tp.ev('window.__qa.snapshot()');
  T.tapPreviewTap = b1.counts.placed === b0.counts.placed + 1;
  const rbtn = await tp.ev(`(()=>{const r=document.getElementById('toolRes').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  await tp.tap(rbtn.x, rbtn.y); await tp.frames(2);
  const tl = await tp.ev('window.__qa.findLine("res", 4)');
  const p0 = (await tp.ev('window.__qa.snapshot()')).counts.placed;
  await tp.touchDrag(tl); await tp.frames(2);
  T.touchDragPaint = (await tp.ev('window.__qa.snapshot()')).counts.placed - p0;
  E.inputPhone = T; await tp.close();
  log('---------- 5.');
  // ---------- 5. no-text readability (Game-Anything check 2) ----------
  const nt = await openPage(br, base + '?seed=7&q=low', { width: 1280, height: 720, errors });
  await nt.ev('window.__qa.setState("play-mid").then(()=>1)'); await nt.ev('window.__qa.hideTextCss()');
  const marks = await nt.ev(`[...document.querySelectorAll('#toolBar [data-mark], #hud [data-mark]')].map(b=>{const s=b.querySelector('svg');const r=b.getBoundingClientRect();const p=s&&[...s.querySelectorAll('path,circle,rect')].some(e=>{const cs=getComputedStyle(e);return (cs.stroke!=='none'&&cs.stroke!=='')||(cs.fill!=='none'&&cs.fill!=='')});return {mark:b.dataset.mark,svg:!!s,drawn:!!p,visible:r.width>20&&r.height>20}})`);
  const det = () => nt.ev('window.__qa.captureDetailed(8)');
  const action = async (name, setup, act) => { await nt.ev(setup); await nt.frames(3); const a = await det(); await nt.ev(act); await nt.frames(40); const b = await det(); const share = diffShare(a, b); return { name, share: +share.toFixed(4), ok: share >= 0.001 }; };
  const actions = [
    await action('overlay-cycle', 'window.__qa.setState("play-mid").then(()=>1)', 'document.getElementById("mapBtn").click()'),
    await action('paint-road', 'window.__qa.setState("play-early").then(()=>1)', '(()=>{const c=window.__qa.findBuild("road");return window.__qa.paint("road",c.x,c.y,Math.min(23,c.x+6),c.y)})()'),
    await action('build-coal', 'window.__qa.setState("play-early").then(()=>1)', '(()=>{const c=window.__qa.findBuild("coal");window.__qa.build("coal",c.x,c.y);return 1})()'),
  ];
  await nt.ev('window.__qa.setState("result-win").then(()=>1)'); await nt.frames(3); const win = await det();
  await nt.ev('window.__qa.setState("result-loss").then(()=>1)'); await nt.frames(3); const loss = await det();
  const resultDiff = +diffShare(win, loss).toFixed(4);
  await nt.ev('window.__qa.unhideTextCss()');
  E.notext = { marks, actions, resultDiff, ok: marks.length >= 13 && marks.every((m) => m.svg && m.drawn && m.visible) && actions.every((a) => a.ok) && resultDiff >= 0.01 };
  log('---------- 6.');
  // ---------- 6. audio files: fetch + decode both codecs ----------
  E.audio = await nt.ev(`(async()=>{const names=${JSON.stringify(SOUNDS)};const out={ok:0,fail:[],total:0};const ctx=new OfflineAudioContext(2,44100,44100);
    for(const n of names)for(const ext of ['ogg','m4a']){out.total++;try{const r=await fetch('sound/'+n+'.'+ext);if(!r.ok)throw new Error(r.status);const b=await ctx.decodeAudioData(await r.arrayBuffer());if(b.duration>0.02)out.ok++;else out.fail.push(n+'.'+ext+' empty')}catch(e){out.fail.push(n+'.'+ext+' '+e.message)}}
    const mix=await (await fetch('sound/mix.json')).json();out.mixCues=Object.keys(mix.cues||{}).length;return out})()`);
  log('---------- 7.');
  // ---------- 7. env API in the page (same contract as Node) ----------
  E.env = await nt.ev(`(()=>{const e=window.__env;const o=e.reset(7);const l=e.legalActions();const s=e.step(l.find(a=>a.type==='build'));const st=e.status();return {obs:!!o,legal:l.length,step:!!s&&!!s.hash,status:!!st.hash,ok:!!o&&l.length>100&&!!s.hash&&!!st.hash}})()`);
  log('---------- 8.');
  // ---------- 8. record mode hooks (deterministic capture) ----------
  const rec = await openPage(br, base + '?seed=2&record=30&bot=1&q=low', { width: 640, height: 360, errors });
  E.rec = await rec.ev(`(()=>{const R=window.__rec;R.begin();R.start();let filmed=0,last=null;for(let i=0;i<900;i++){const s=R.step(false);if(s.film)filmed++;last=s;if(s.done)break}
    const seams=R.seamInfo||[];return {filmed,last:{t:last.t,state:last.state,month:window.__qa.snapshot().month},audioCalls:R.audioLog.length,seams:seams.length,seamTransients:seams.map(x=>x.live),ok:filmed>60&&R.audioLog.length>5&&seams.every(x=>x.live===0)}})()`);
} catch (e) {
  E.fatal = String(e.stack || e);
  console.error('HARNESS FATAL', e);
} finally {
  if (br) await br.close();
  server.close();
}

// ---------- judge ----------
const cap = (tag, st) => E.captures?.find((c) => c.tag === tag && c.state === st);
const capOk = (c) => c && c.pixel.ok && c.layout.ok && c.bytes <= 200000;
const pair = (st) => capOk(cap('desktop', st)) && capOk(cap('mobile', st));
const why = (st) => ['desktop', 'mobile'].map((t) => { const c = cap(t, st); if (!c) return t + ':missing'; const L = c.layout; return `${t}:${c.pixel.ok ? 'px' : 'BLANK'}${L.ok ? '' : ' layout(' + [...L.offscreen, ...L.overlaps, ...L.clipped, ...L.small, ...L.tinyButtons].slice(0, 3).join('; ') + ')'}${c.bytes > 200000 ? ' >200KB' : ''}`; }).join(' ');
const v = (ok, missing = false) => (missing ? 'missing' : ok ? 'built' : 'broken');
const I = E.inputDesktop || {}, T = E.inputPhone || {}, P = E.perf || {};
add('R01', v(pair('title'), !cap('desktop', 'title')), 'desktop-title.jpg / mobile-title.jpg', why('title'), '題字の美しさは未確認');
add('R02', v(I.enterToPlay && T.tapStart), 'evidence.json inputDesktop.enterToPlay / inputPhone.tapStart', `Enter=${I.enterToPlay} tap はじめる=${T.tapStart}`, '実機の指では未確認');
add('R03', v(I.tapPreviewTap && T.tapPreviewTap), 'evidence.json input*.tapPreviewTap', `1回目はプレビューのみ・2回目で建設: mouse=${I.tapPreviewTap} touch=${T.tapPreviewTap}`, '');
add('R04', v(I.dragPaint >= 3 && T.touchDragPaint >= 3), 'evidence.json dragPaint', `mouse drag ${I.dragPaint} 区画, touch drag ${T.touchDragPaint} 区画`, '');
add('R05', v(I.overlaysOk && I.legendShown && pair('overlay-pollution') && pair('overlay-landvalue')), 'desktop-overlay-*.jpg + evidence.json overlays', `O key: ${(I.overlays || []).join('>')}; ` + why('overlay-pollution'), '凡例の読みやすさは未確認');
add('R06', v(I.kessanAt12 && I.kessanTapClose && pair('kessan')), 'evidence.json inputDesktop.kessan + desktop-kessan.jpg', `速いで実時間 ${I.kessan?.ms ?? '-'} ms, month=${I.kessan?.month}, タップで閉じる=${I.kessanTapClose}; ` + why('kessan'), '');
add('R07', v(pair('city') && cap('desktop', 'city')?.phase === 'city'), 'desktop-city.jpg / mobile-city.jpg', why('city'), 'ヒットストップの手応えは未確認');
add('R08', v(pair('result-win') && pair('result-loss') && (E.notext?.resultDiff ?? 0) >= 0.01 && I.retry), 'desktop-result-*.jpg + retry', `勝ち/負けの画面差 ${E.notext?.resultDiff}; R でもう一度 ${I.retryMs} ms`, '');
const layoutAll = (E.captures || []).every((c) => c.layout.ok);
add('R09', v(layoutAll), 'evidence.json captures[].layout', layoutAll ? `11状態×2サイズ＋タブレット 768x1024 の4状態と 1024x768 の2状態で画面外・重なり・はみ出し 0、スマホ文字14px以上・ボタン44px以上` : (E.captures || []).filter((c) => !c.layout.ok).map((c) => c.tag + '-' + c.state).join(', '), '');
add('R10', v(errors.length === 0 && !E.fatal), 'evidence.json errors', errors.length ? errors.slice(0, 3).join(' | ') : 'error / exception 0', '');
const perfOk = P.high && P.low && P.high.calls < 120 && P.high.triangles < 300000 && P.low.calls < 80 && P.low.triangles < 150000 && P.lowPhone?.calls < 80 && P.lowPhone?.triangles < 150000 && (P.low.triangles !== P.high.triangles);
add('R11', v(perfOk), 'evidence.json perf', `HIGH ${P.high?.calls} calls/${P.high?.triangles} tris; LOW ${P.low?.calls}/${P.low?.triangles}; phone LOW ${P.lowPhone?.calls}/${P.lowPhone?.triangles}`, 'フレーム時間は qa/bench.json（vsync 解除）');
add('R12', v(E.audio && E.audio.ok === E.audio.total && E.audio.total === 30), 'evidence.json audio', `${E.audio?.ok}/${E.audio?.total} decoded (ogg+m4a)${E.audio?.fail?.length ? ' fail ' + E.audio.fail.slice(0, 2).join(',') : ''}`, '音量バランスは人の耳では未確認');
const palMin = Math.min(...(E.captures || []).filter((c) => c.state !== 'title').map((c) => c.palette.share));
add('R13', v(palMin >= 0.8), 'evidence.json captures[].palette', `canvas画素のパレット ΔE12 以内の最小割合 ${(palMin * 100).toFixed(1)}%`, '写真としての色味は未確認');
add('R14', v(E.notext?.ok), 'evidence.json notext', `marks ${E.notext?.marks?.length}, actions ${(E.notext?.actions || []).map((a) => a.name + ' ' + (a.share * 100).toFixed(2) + '%').join(', ')}`, '');
add('R15', v(E.env?.ok), 'evidence.json env', `legal=${E.env?.legal}`, '');
add('R16', v(E.rec?.ok), 'evidence.json rec', `filmed ${E.rec?.filmed} frames, audio calls ${E.rec?.audioCalls}, seams ${E.rec?.seams} (transients ${(E.rec?.seamTransients || []).join('/')})`, '動画としての編集感は未確認');
add('R17', v(I.mute && I.unmute && I.spaceRuns && I.fast), 'evidence.json inputDesktop', `M=${I.mute}/${I.unmute} Space=${I.spaceRuns} F=${I.fast}`, '');
add('R18', '未確認', `qa/evidence/${runId}/`, '本城直季風ミニチュアに見えるかは機械では判定しない（Opus 見た目レビューで判定）', '人の目では未確認');
add('R19', '未確認', 'sound/*.ogg', 'SE と BGM の聞こえ方は機械では判定しない', '人の耳では未確認');

E.rows = rows; E.ms = Date.now() - t0;
await writeFile(path.join(outDir, 'evidence.json'), JSON.stringify(E, null, 1));
const counts = rows.reduce((a, r) => ((a[r.verdict] = (a[r.verdict] || 0) + 1), a), {});
let md = `# 検証ハーネス引き継ぎカード\n\nrunId: \`${runId}\`（${E.gl || 'GL 不明'}、${Math.round(E.ms / 1000)} 秒）\n\n| 要件 | 判定 | 証拠 | どう確かめた | 推測したこと |\n|---|---|---|---|---|\n`;
for (const r of rows) md += `| ${r.id} | ${r.verdict} | ${r.evidence} | ${String(r.how).replaceAll('|', '/')} | ${r.assumed || '—'} |\n`;
md += `\n## 集計\n\n- built: ${counts.built || 0}\n- missing: ${counts.missing || 0}\n- broken: ${counts.broken || 0}\n- 未確認: ${counts['未確認'] || 0}\n\n## 性能（120 フレームの最大値）\n\n| 段階 | draw calls | triangles | 予算 |\n|---|---|---|---|\n| HIGH 1280x720 | ${P.high?.calls} | ${P.high?.triangles} | < 120 / < 300k |\n| LOW 1280x720 | ${P.low?.calls} | ${P.low?.triangles} | < 80 / < 150k |\n| LOW 390x844 DPR2 | ${P.lowPhone?.calls} | ${P.lowPhone?.triangles} | < 80 / < 150k |\n\nまだ人は遊んでいません。\n`;
await writeFile(path.join(GAME, 'qa', 'handoff.md'), md);
// keep only the latest evidence run
for (const d of await readdir(evRoot)) if (d.startsWith('run-') && d !== runId) await rm(path.join(evRoot, d), { recursive: true, force: true });
console.log(`harness ${runId}: built=${counts.built || 0} missing=${counts.missing || 0} broken=${counts.broken || 0} 未確認=${counts['未確認'] || 0} (${Math.round(E.ms / 1000)} s)`);
for (const r of rows) if (r.verdict === 'broken' || r.verdict === 'missing') console.log(`  ${r.id} ${r.verdict}: ${r.how}`);
if (E.fatal || (counts.broken || 0) + (counts.missing || 0) > 0) process.exit(1);
