// qa/harness.mjs — evidence harness for 「町から市へ」 Godot version. Raw CDP over Node >= 22 WebSocket, no dependencies.
// Judges every row of qa/brief.md as built / missing / broken / 未確認 from screenshots, the engine's UI layout report,
// real key / mouse / touch input and counters; writes qa/evidence/<runId>/ (JPEGs + evidence.json) and qa/handoff.md,
// and exits 1 on any broken or missing row. The game runs as the single-thread Web export (index.html in this folder).
// Env: CHROME_BIN (browser), QA_ROOT (directory served as the site root, default ../.. = the repo), QA_PATH (URL path).
import { writeFile, mkdir, readdir, rm, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serve, launchChrome, openPage, sleep, CHROME } from './cdp.mjs';

const GAME = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT = path.resolve(process.env.QA_ROOT || path.join(GAME, '..', '..'));
const URLPATH = process.env.QA_PATH || `/games/${path.basename(GAME)}/`;
const STATES = ['title', 'play-early', 'play-mid', 'overlay-pollution', 'overlay-landvalue', 'kessan', 'city', 'city-full', 'closeup', 'result-win', 'result-loss'];
const GOLDEN = JSON.parse(await readFile(path.join(GAME, 'tools', 'golden', 'port-golden.json'), 'utf8'));
// The palette (same table as the game's Pal and the three.js palette.js), sRGB hex.
const PALETTE_LIST = ['#a9b85c', '#6f8f45', '#3f5a3a', '#6f9a9c', '#3f6f86', '#2f566b', '#6f747a', '#ece4d2', '#b0533a', '#5e8f95', '#6e6f6a', '#e8e6de', '#9a968c', '#b8402e', '#c9c6bd', '#26231f', '#c8d6dc', '#ebe4d4', '#c0392b', '#9cc16a', '#e39a9a', '#8fb4d6', '#e3c35a', '#4a5a6a',
  '#ece4d2', '#c9c6bd', '#9a968c', '#6d675f', '#4a3f35', '#f1ecdf', '#e8d9a8', '#d4b56a', '#b8873a', '#8a5a22', '#e9c9a0', '#d89a5e', '#b8613a', '#7f2f20', '#c9cbd6', '#9aa0b8', '#6a7194', '#3c4268',
  '#777b76', '#56666d', '#4c5055', '#d8c9a0', '#9fa36b', '#8f7d55', '#b9b4a8', '#e3d6bd', '#d2d0c9', '#cbb79b', '#dccbc3', '#486a5c', '#6a8372', '#6a8548', '#8a9c5c', '#b5a774', '#a99a6c', '#7aa29e', '#b8ad92', '#a7a28c', '#8f8f88'];

// --- colour science for the palette-coverage row (CIE Lab, dE76) ----------------------------------------------
function lab([r, g, b]) {
  [r, g, b] = [r, g, b].map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const x = (r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047, y = r * 0.2126 + g * 0.7152 + b * 0.0722, z = (r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883;
  const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(y) - 16, 500 * (f(x) - f(y)), 200 * (f(y) - f(z))];
}
// The declared grade (composite: saturation x1.12, contrast x1.06) and the lit/shade band of a painted model.
function graded(hex, f) {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255), l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  return c.map((v) => l + (v - l) * 1.12).map((v) => Math.max(0, Math.min(255, Math.round(((v * f - 0.5) * 1.06 + 0.5) * 255))));
}
const PAL = [...new Set(PALETTE_LIST)].flatMap((h) => [0.6, 0.72, 0.86, 1, 1.12].map((f) => lab(graded(h, f)))); // sunlit to the shaded side on a sunny day
const rgbOf = (cap) => Buffer.from(cap.data, 'base64');
function paletteShare(cap) {
  const d = rgbOf(cap); let good = 0, n = 0;
  for (let i = 0; i < d.length; i += 3) {
    const l = lab([d[i], d[i + 1], d[i + 2]]); let best = 1e9;
    for (const p of PAL) { const e = (l[0] - p[0]) ** 2 + (l[1] - p[1]) ** 2 + (l[2] - p[2]) ** 2; if (e < best) best = e; }
    if (best <= 144) good++; n++;
  }
  return { share: +(good / Math.max(1, n)).toFixed(4), pixels: n };
}
const diffShare = (a, b) => {
  if (!a || !b) return 0; const x = rgbOf(a), y = rgbOf(b); if (x.length !== y.length) return 0;
  let ch = 0; for (let i = 0; i < x.length; i += 3) if (Math.max(Math.abs(x[i] - y[i]), Math.abs(x[i + 1] - y[i + 1]), Math.abs(x[i + 2] - y[i + 2])) >= 18) ch++;
  return ch / (x.length / 3);
};

// Layout scan on the engine's report: visible text stays on screen, inside its panel/button, no text over other text;
// phones (< 700 px wide): text >= 14 px, buttons >= 44 px.
function layoutCheck(L) {
  const out = { offscreen: [], overlaps: [], clipped: [], small: [], tinyButtons: [], texts: L.texts.length };
  const mobile = L.w < 700;
  for (const t of L.texts) {
    const lab = t.text;
    if (t.x < -1 || t.y < -1 || t.x + t.w > L.w + 1 || t.y + t.h > L.h + 1) out.offscreen.push(lab);
    if (t.box) { const [bx, by, bw, bh] = t.box; if (t.x < bx - 1 || t.x + t.w > bx + bw + 1 || t.y < by - 2 || t.y + t.h > by + bh + 2) out.clipped.push(lab); }
    if (mobile && t.size < 13.9) out.small.push(lab + '@' + t.size);
  }
  for (let i = 0; i < L.texts.length; i++) for (let j = i + 1; j < L.texts.length; j++) {
    const a = L.texts[i], b = L.texts[j];
    const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
    if (ox > 2 && oy > 3) out.overlaps.push(a.text + ' x ' + b.text);
  }
  if (mobile) for (const b of L.buttons) if (b.w < 43.5 || b.h < 43.5) out.tinyButtons.push((b.name || '?') + ' ' + Math.round(b.w) + 'x' + Math.round(b.h));
  out.ok = !out.offscreen.length && !out.overlaps.length && !out.clipped.length && !out.small.length && !out.tinyButtons.length;
  return out;
}
const btn = (L, name) => { const b = L.buttons.find((x) => x.name === name); return b ? { x: b.x + b.w / 2, y: b.y + b.h / 2 } : null; };

const t0 = Date.now();
const log = (...a) => { if (process.env.QA_VERBOSE !== '0') console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s]`, ...a); };
const rows = [], add = (id, verdict, evidence, how, assumed) => rows.push({ id, verdict, evidence, how, assumed });
const runId = 'run-' + new Date().toISOString().replace(/[:.]/g, '-');
const evRoot = path.join(GAME, 'qa', 'evidence'), outDir = path.join(evRoot, runId);
await mkdir(outDir, { recursive: true });
const server = await serve(ROOT), base = `http://127.0.0.1:${server.address().port}${URLPATH}`;
const errors = [], E = { runId, base: URLPATH, platform: process.platform, chrome: path.basename(CHROME), engine: 'Godot 4.7.2 Web (single-thread)', captures: [], errors };
let br;
try {
  br = await launchChrome(); log('chrome up');
  // ---------- 1. state evidence on desktop (HIGH), phone (LOW, DPR 2) and tablets ----------
  const desk = await openPage(br, base + '?seed=7&q=high', { width: 1280, height: 720, errors });
  const phone = await openPage(br, base + '?seed=7&q=low', { width: 390, height: 844, mobile: true, dpr: 2, errors });
  const tab = await openPage(br, base + '?seed=7&q=low', { width: 768, height: 1024, mobile: false, errors });
  const tabL = await openPage(br, base + '?seed=7&q=low', { width: 1024, height: 768, mobile: false, errors });
  E.gl = await desk.ev(`(()=>{const gl=document.getElementById('canvas').getContext('webgl2');const e=gl&&gl.getExtension('WEBGL_debug_renderer_info');return e?gl.getParameter(e.UNMASKED_RENDERER_WEBGL):'unknown'})()`);
  for (const [tag, pg] of [['desktop', desk], ['mobile', phone], ['tablet', tab], ['tabletL', tabL]]) {
    for (const st of tag === 'tablet' ? ['title', 'play-mid', 'kessan', 'result-win'] : tag === 'tabletL' ? ['title', 'result-win'] : STATES) {
      log(tag, st);
      await pg.ev(`window.__qa.setState(${JSON.stringify(st)}).then(()=>1)`);
      await pg.frames(6);
      await pg.ev('window.__qa.setPausedForScreenshot(true)');
      const file = `${tag}-${st}.jpg`, shot = await pg.shot(path.join(outDir, file));
      const px = await pg.ev('window.__qa.capture(4, true)');
      const layout = layoutCheck(await pg.ev('window.__qa.layout()'));
      const snap = await pg.ev('window.__qa.snapshot()');
      await pg.ev('window.__qa.uiVisible(false)');
      const palette = paletteShare(await pg.ev('window.__qa.capture(10)'));
      await pg.ev('window.__qa.uiVisible(true)');
      await pg.ev('window.__qa.setPausedForScreenshot(false)');
      E.captures.push({ tag, state: st, file, ...shot, pixel: { mean: +px.mean.toFixed(1), stddev: +px.stddev.toFixed(1), colored: +px.colored.toFixed(3), ok: px.stddev > 8 && px.colored > 0.2 }, layout, palette, phase: snap.phase, month: snap.month, stamp: snap.stampVisible, kessan: snap.kessanVisible });
    }
  }
  log('---------- 2. perf');
  const perfOf = async (pg) => {
    await pg.ev('window.__qa.setState("city-full").then(()=>1)'); await pg.frames(30);
    return pg.ev(`new Promise(r=>{let n=0,c=0,t=0,mc=0,sc=0,u=0;const f=()=>{const m=window.__qa.metrics();c=Math.max(c,m.calls);t=Math.max(t,m.triangles);mc=Math.max(mc,m.main_calls);sc=Math.max(sc,m.shadow_calls);u=Math.max(u,m.ui_calls);if(++n>=120)r({calls:c,triangles:t,mainCalls:mc,shadowCalls:sc,uiCalls:u,tier:m.quality,dpr:m.dpr,frames:n});else requestAnimationFrame(f)};requestAnimationFrame(f)})`);
  };
  const lowDesk = await openPage(br, base + '?seed=7&q=low', { width: 1280, height: 720, errors });
  E.perf = { high: await perfOf(desk), low: await perfOf(lowDesk), lowPhone: await perfOf(phone) };
  await desk.close(); await lowDesk.close(); await phone.close(); await tab.close(); await tabL.close();
  log('---------- 3. desktop input');
  const inp = await openPage(br, base + '?seed=7&q=low', { width: 1280, height: 720, errors });
  const I = {};
  await inp.frames(3);
  await inp.key('Enter', 'Enter'); await inp.frames(4);
  I.enterToPlay = (await inp.ev('window.__qa.snapshot()')).phase === 'play';
  const before = await inp.ev('window.__qa.snapshot()');
  const cell = await inp.ev('window.__qa.findBuild("road")');
  await inp.click(cell.screen.x, cell.screen.y); await inp.frames(3);
  const afterPreview = await inp.ev('window.__qa.snapshot()');
  await inp.click(cell.screen.x, cell.screen.y); await inp.frames(3);
  const afterBuild = await inp.ev('window.__qa.snapshot()');
  I.tapPreviewTap = afterPreview.counts.placed === before.counts.placed && !!afterPreview.previewCell && afterBuild.counts.placed === before.counts.placed + 1 && afterBuild.funds < before.funds;
  await inp.key('Digit2', '2'); await inp.frames(3);
  const line = await inp.ev('window.__qa.findLine("res", 4)');
  const beforeDrag = (await inp.ev('window.__qa.snapshot()')).counts.placed;
  if (line) await inp.drag(line.map((c) => ({ x: c.sx, y: c.sy })));
  await inp.frames(3);
  I.dragPaint = (await inp.ev('window.__qa.snapshot()')).counts.placed - beforeDrag;
  const ov = [];
  for (let k = 0; k < 7; k++) { await inp.key('KeyO', 'o'); await inp.frames(3); ov.push((await inp.ev('window.__qa.snapshot()')).overlay); }
  I.overlays = ov; I.overlaysOk = ['use', 'power', 'traffic', 'pollution', 'landvalue', 'crime', 'none'].every((n) => ov.includes(n));
  const mapBtn = btn(await inp.ev('window.__qa.layout()'), 'map');
  if (mapBtn) { await inp.click(mapBtn.x, mapBtn.y); await inp.frames(3); }
  const ls = await inp.ev('window.__qa.snapshot()');
  I.legendShown = ls.legend && ls.overlay === 'use';
  for (let k = 0; k < 3; k++) { await inp.key('KeyO', 'o'); await inp.frames(2); } // use -> power -> traffic -> pollution
  const lp = await inp.ev('window.__qa.snapshot()'); I.legendWind = lp.overlay === 'pollution' && lp.legend && lp.legendWind;
  for (let k = 0; k < 4; k++) { await inp.key('KeyO', 'o'); await inp.frames(2); } // back to none
  await inp.key('KeyM', 'm'); await inp.frames(2); I.mute = (await inp.ev('window.__qa.snapshot()')).muted; await inp.key('KeyM', 'm'); await inp.frames(2); I.unmute = !(await inp.ev('window.__qa.snapshot()')).muted;
  await inp.key('Space', ' '); await inp.frames(2); I.spaceRuns = (await inp.ev('window.__qa.snapshot()')).speed === 'normal';
  await inp.key('KeyF', 'f'); await inp.frames(2); I.fast = (await inp.ev('window.__qa.snapshot()')).speed === 'fast';
  // 決算 must appear when month 12 closes (1年4月 + 12 months = 2年4月), on the real clock at 速い
  let kessan = null; const tK = Date.now();
  while (Date.now() - tK < 25000) { const sn = await inp.ev('window.__qa.snapshot()'); if (sn.kessanVisible) { kessan = { month: sn.month, date: sn.date, ms: Date.now() - tK }; break; } await sleep(30); }
  I.kessan = kessan; I.kessanAt12 = !!kessan && kessan.month === 12;
  if (kessan) {
    const L = await inp.ev('window.__qa.layout()'), k = L.cards.kessan_card;
    if (k) { await inp.click(k[0] + k[2] / 2, k[1] + k[3] / 2); await inp.frames(3); }
    I.kessanTapClose = !(await inp.ev('window.__qa.snapshot()')).kessanVisible;
  }
  await inp.ev('window.__qa.setState("result-loss").then(()=>1)'); await inp.frames(2);
  const tR = performance.now(); await inp.key('KeyR', 'r');
  let rs = null; for (let i = 0; i < 60; i++) { rs = await inp.ev('window.__qa.snapshot()'); if (rs.phase === 'play') break; await inp.frames(1); }
  I.retryMs = Math.round(performance.now() - tR); I.retry = rs.phase === 'play' && rs.month === 0 && I.retryMs < 1000;
  E.inputDesktop = I; await inp.close();
  log('---------- 4. phone touch');
  const tp = await openPage(br, base + '?seed=7&q=low', { width: 390, height: 844, mobile: true, dpr: 2, errors });
  const T = {};
  await tp.frames(3);
  const sb = btn(await tp.ev('window.__qa.layout()'), 'start');
  await tp.tap(sb.x, sb.y); await tp.frames(4);
  T.tapStart = (await tp.ev('window.__qa.snapshot()')).phase === 'play';
  const b0 = await tp.ev('window.__qa.snapshot()'), c0 = await tp.ev('window.__qa.findBuild("road")');
  await tp.tap(c0.screen.x, c0.screen.y); await tp.frames(3); await tp.tap(c0.screen.x, c0.screen.y); await tp.frames(3);
  const b1 = await tp.ev('window.__qa.snapshot()');
  T.tapPreviewTap = b1.counts.placed === b0.counts.placed + 1;
  const rb = btn(await tp.ev('window.__qa.layout()'), 'tool_res');
  await tp.tap(rb.x, rb.y); await tp.frames(3);
  T.toolTap = (await tp.ev('window.__qa.snapshot()')).selectedTool === 'res';
  const tl = await tp.ev('window.__qa.findLine("res", 4)');
  const p0 = (await tp.ev('window.__qa.snapshot()')).counts.placed;
  if (tl) await tp.touchDrag(tl.map((c) => ({ x: c.sx, y: c.sy })));
  await tp.frames(3);
  T.touchDragPaint = (await tp.ev('window.__qa.snapshot()')).counts.placed - p0;
  E.inputPhone = T; await tp.close();
  log('---------- 5. no-text');
  const nt = await openPage(br, base + '?seed=7&q=low', { width: 1280, height: 720, errors });
  await nt.ev('window.__qa.setState("play-mid").then(()=>1)'); await nt.ev('window.__qa.hideText(true)'); await nt.frames(3);
  const L5 = await nt.ev('window.__qa.layout()');
  const marks = L5.buttons.filter((b) => /^(tool_|map|speed_|tax_)/.test(b.name)).map((b) => ({ mark: b.name, icon: b.icon, visible: b.w > 20 && b.h > 20 }));
  E.notextTextsLeft = L5.texts.length;
  const det = () => nt.ev('window.__qa.capture(8)');
  const action = async (name, setup, act) => { await nt.ev(setup); await nt.ev('window.__qa.hideText(true)'); await nt.frames(4); const a = await det(); await nt.ev(act); await nt.frames(40); const b = await det(); const share = diffShare(a, b); return { name, share: +share.toFixed(4), ok: share >= 0.001 }; };
  const actions = [
    await action('overlay-cycle', 'window.__qa.setState("play-mid").then(()=>1)', `(()=>{const L=window.__qa.layout();const b=L.buttons.find(x=>x.name==='map');window.__gc('snapshot');return 1})()`),
  ];
  // the overlay change with a real click on the map button
  { await nt.ev('window.__qa.setState("play-mid").then(()=>1)'); await nt.ev('window.__qa.hideText(true)'); await nt.frames(4); const a = await det(); const mb = btn(await nt.ev('window.__qa.layout()'), 'map'); await nt.click(mb.x, mb.y); await nt.frames(40); const b = await det(); const share = diffShare(a, b); actions[0] = { name: 'overlay-cycle', share: +share.toFixed(4), ok: share >= 0.001 }; }
  actions.push(await action('paint-road', 'window.__qa.setState("play-early").then(()=>1)', '(()=>{const c=window.__qa.findBuild("road");return window.__qa.paint("road",c.x,c.y,Math.min(23,c.x+6),c.y)})()'));
  actions.push(await action('build-coal', 'window.__qa.setState("play-early").then(()=>1)', '(()=>{const c=window.__qa.findBuild("coal");window.__qa.build("coal",c.x,c.y);return 1})()'));
  await nt.ev('window.__qa.setState("result-win").then(()=>1)'); await nt.ev('window.__qa.hideText(true)'); await nt.frames(4); const win = await det();
  await nt.ev('window.__qa.setState("result-loss").then(()=>1)'); await nt.ev('window.__qa.hideText(true)'); await nt.frames(4); const loss = await det();
  const resultDiff = +diffShare(win, loss).toFixed(4);
  await nt.ev('window.__qa.hideText(false)');
  E.notext = { marks, actions, resultDiff, ok: marks.length >= 15 && marks.every((m) => m.icon && m.visible) && actions.every((a) => a.ok) && resultDiff >= 0.01 };
  log('---------- 6. audio');
  E.audio = await nt.ev('window.__gc("audioCheck")');
  log('---------- 7. env API');
  E.env = await nt.ev(`(()=>{const e=window.__env;const o=e.reset(7);const l=e.legalActions();const s=e.step(l.find(a=>a.type==='build'));const st=e.status();return {obs:!!o,legal:l.length,step:!!s&&!!s.hash,status:!!st.hash,ok:!!o&&l.length>100&&!!s.hash&&!!st.hash}})()`);
  log('---------- 8. port check in the browser');
  const pc = await nt.ev('window.__qa.portCheck()');
  const mapsOk = pc.maps.every((d, i) => d === GOLDEN.maps[i].digest);
  const epOk = pc.episodes.map((e) => ({ seed: e.seed, ms: e.ms, ok: e.digest === GOLDEN.suites.informed.find((r) => r.seed === e.seed).digest && e.hash === GOLDEN.suites.informed.find((r) => r.seed === e.seed).hash }));
  E.portBrowser = { maps: pc.maps.length, mapsOk, episodes: epOk, ok: mapsOk && epOk.every((e) => e.ok) };
  await nt.close();
  log('---------- 9. record mode');
  const rec = await openPage(br, base + '?seed=2&record=30&bot=1&q=low', { width: 640, height: 360, errors });
  E.rec = await rec.ev(`(async()=>{const R=window.__rec;const b=R.begin();R.start();let filmed=0,last=null;for(let i=0;i<90;i++){const s=await R.next();if(s.done)break;filmed=s.filmed;last=s.last}
    const info=R.info();const log=R.log();return {filmed,cityMonth:b.cityMonth,last,month:window.__qa.snapshot().month,audioCalls:log.length,seams:info.seams.length,seamTransients:info.seams.map(x=>x.live),ok:filmed>=60&&log.length>5&&info.seams.every(x=>x.live===0)}})()`);
  await rec.close();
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
add('R03', v(I.tapPreviewTap && T.tapPreviewTap && T.toolTap), 'evidence.json input*.tapPreviewTap', `1回目はプレビューのみ・2回目で建設: mouse=${I.tapPreviewTap} touch=${T.tapPreviewTap}, 道具のタップ=${T.toolTap}`, '');
add('R04', v(I.dragPaint >= 3 && T.touchDragPaint >= 3), 'evidence.json dragPaint', `mouse drag ${I.dragPaint} 区画, touch drag ${T.touchDragPaint} 区画`, '');
add('R05', v(I.overlaysOk && I.legendShown && I.legendWind && pair('overlay-pollution') && pair('overlay-landvalue')), 'desktop-overlay-*.jpg + evidence.json overlays', `O key: ${(I.overlays || []).join('>')}; 地図ボタンで凡例=${I.legendShown}, 公害で風の矢印=${I.legendWind}; ` + why('overlay-pollution'), '凡例の読みやすさは未確認');
add('R06', v(I.kessanAt12 && I.kessanTapClose && pair('kessan')), 'evidence.json inputDesktop.kessan + desktop-kessan.jpg', `速いで実時間 ${I.kessan?.ms ?? '-'} ms, month=${I.kessan?.month}, クリックで閉じる=${I.kessanTapClose}; ` + why('kessan'), '');
add('R07', v(pair('city') && cap('desktop', 'city')?.phase === 'city' && cap('desktop', 'city')?.stamp), 'desktop-city.jpg / mobile-city.jpg', why('city'), 'ヒットストップの手応えは未確認');
add('R08', v(pair('result-win') && pair('result-loss') && (E.notext?.resultDiff ?? 0) >= 0.01 && I.retry), 'desktop-result-*.jpg + retry', `勝ち/負けの画面差 ${E.notext?.resultDiff}; R でもう一度 ${I.retryMs} ms`, '');
const layoutAll = (E.captures || []).length >= 28 && (E.captures || []).every((c) => c.layout.ok);
add('R09', v(layoutAll), 'evidence.json captures[].layout', layoutAll ? `11状態×2サイズ＋タブレット 768x1024 の4状態と 1024x768 の2状態で画面外・重なり・はみ出し 0、スマホ文字14px以上・ボタン44px以上` : (E.captures || []).filter((c) => !c.layout.ok).map((c) => c.tag + '-' + c.state + ':' + [...c.layout.offscreen, ...c.layout.overlaps, ...c.layout.clipped, ...c.layout.small, ...c.layout.tinyButtons].slice(0, 2).join(';')).join(', '), '');
add('R10', v(errors.length === 0 && !E.fatal), 'evidence.json errors', errors.length ? errors.slice(0, 3).join(' | ') : (E.fatal ? E.fatal.slice(0, 200) : 'error / exception 0'), '');
const perfOk = P.high && P.low && P.high.calls < 120 && P.high.triangles < 300000 && P.low.calls < 80 && P.low.triangles < 150000 && P.lowPhone?.calls < 80 && P.lowPhone?.triangles < 150000 && (P.low.triangles !== P.high.triangles);
add('R11', v(perfOk), 'evidence.json perf', `HIGH ${P.high?.calls} calls/${P.high?.triangles} tris; LOW ${P.low?.calls}/${P.low?.triangles}; phone LOW ${P.lowPhone?.calls}/${P.lowPhone?.triangles}（3D の本描画＋影。UI の 2D は HIGH ${P.high?.uiCalls} 回）`, 'フレーム時間は qa/bench.json（vsync 解除）');
add('R12', v(E.audio && E.audio.loaded === 15 && E.audio.cues === 12), 'evidence.json audio', `${E.audio?.loaded}/15 loaded (ogg, length > 0.02 s), mix cues ${E.audio?.cues}${E.audio?.short?.length ? ' missing ' + E.audio.short.join(',') : ''}`, '音量バランスは人の耳では未確認');
const palMin = Math.min(...(E.captures || []).filter((c) => c.state !== 'title').map((c) => c.palette.share));
add('R13', v(palMin >= 0.8), 'evidence.json captures[].palette', `盤面の画素（UIを隠して）のパレット ΔE12 以内の最小割合 ${(palMin * 100).toFixed(1)}%`, '写真としての色味は未確認');
add('R14', v(E.notext?.ok), 'evidence.json notext', `marks ${E.notext?.marks?.length} (all with an icon: ${E.notext?.marks?.every((m) => m.icon)}), actions ${(E.notext?.actions || []).map((a) => a.name + ' ' + (a.share * 100).toFixed(2) + '%').join(', ')}`, '');
add('R15', v(E.env?.ok), 'evidence.json env', `legal=${E.env?.legal}`, '');
add('R16', v(E.rec?.ok), 'evidence.json rec', `filmed ${E.rec?.filmed} frames, audio calls ${E.rec?.audioCalls}, seams ${E.rec?.seams} (transients ${(E.rec?.seamTransients || []).join('/')})`, '動画としての編集感は未確認');
add('R17', v(I.mute && I.unmute && I.spaceRuns && I.fast), 'evidence.json inputDesktop', `M=${I.mute}/${I.unmute} Space=${I.spaceRuns} F=${I.fast}`, '');
add('R18', '未確認', `qa/evidence/${runId}/`, '本城直季風ミニチュアに見えるかは機械では判定しない（Opus 見た目レビューで判定）', '人の目では未確認');
add('R19', '未確認', 'project/sound/*.ogg', 'SE と BGM の聞こえ方は機械では判定しない', '人の耳では未確認');
add('R20', v(E.portBrowser?.ok), 'evidence.json portBrowser', `WebAssembly 上で地図 ${E.portBrowser?.maps} seed 一致=${E.portBrowser?.mapsOk}、上手なボット12年 ${(E.portBrowser?.episodes || []).map((e) => 'seed' + e.seed + '=' + e.ok + '(' + e.ms + 'ms)').join(' ')}`, '');

E.rows = rows; E.ms = Date.now() - t0;
await writeFile(path.join(outDir, 'evidence.json'), JSON.stringify(E, null, 1));
const counts = rows.reduce((a, r) => ((a[r.verdict] = (a[r.verdict] || 0) + 1), a), {});
let md = `# 検証ハーネス引き継ぎカード（Godot版）\n\nrunId: \`${runId}\`（${E.gl || 'GL 不明'}、${Math.round(E.ms / 1000)} 秒）\n\n| 要件 | 判定 | 証拠 | どう確かめた | 推測したこと |\n|---|---|---|---|---|\n`;
for (const r of rows) md += `| ${r.id} | ${r.verdict} | ${r.evidence} | ${String(r.how).replaceAll('|', '/')} | ${r.assumed || '—'} |\n`;
md += `\n## 集計\n\n- built: ${counts.built || 0}\n- missing: ${counts.missing || 0}\n- broken: ${counts.broken || 0}\n- 未確認: ${counts['未確認'] || 0}\n\n## 性能（120 フレームの最大値、3D の本描画＋影）\n\n| 段階 | draw calls | triangles | 予算 |\n|---|---|---|---|\n| HIGH 1280x720 | ${P.high?.calls} | ${P.high?.triangles} | < 120 / < 300k |\n| LOW 1280x720 | ${P.low?.calls} | ${P.low?.triangles} | < 80 / < 150k |\n| LOW 390x844 DPR2 | ${P.lowPhone?.calls} | ${P.lowPhone?.triangles} | < 80 / < 150k |\n\nまだ人は遊んでいません。\n`;
await writeFile(path.join(GAME, 'qa', 'handoff.md'), md);
for (const d of await readdir(evRoot)) if (d.startsWith('run-') && d !== runId) await rm(path.join(evRoot, d), { recursive: true, force: true });
console.log(`harness ${runId}: built=${counts.built || 0} missing=${counts.missing || 0} broken=${counts.broken || 0} 未確認=${counts['未確認'] || 0} (${Math.round(E.ms / 1000)} s)`);
for (const r of rows) if (r.verdict === 'broken' || r.verdict === 'missing') console.log(`  ${r.id} ${r.verdict}: ${r.how}`);
if (E.fatal || (counts.broken || 0) + (counts.missing || 0) > 0) process.exit(1);
