// main.js — browser shell, input, UI, quality tiers, QA states and deterministic record mode.
import * as THREE from 'three';
import {
  W, H, N, T, B, P, TOOLS, idx, inB, newGame, step as coreStep, act, paint, costOf, paintCost, legal,
  legalActions, observe, save, restore, hash, resultOf, dateOf, windOf, taxEffect, playEpisode, makeEnv,
} from './game-core.js';
import { informed, randomPolicy, landUsePlan } from './agents.mjs';
import PALETTE, { OVERLAY_RAMPS } from './palette.js';
import { CityRenderer } from './city-render.js';
import { createTiltShiftComposer } from './tiltshift.js';
import { CityFX } from './fx.js';
import { CityAudio, renderOffline } from './audio.js';

const qs = new URLSearchParams(location.search);
const initialSeed = Math.max(1, parseInt(qs.get('seed') || '7', 10) || 7);
const REC = Math.max(0, parseInt(qs.get('record') || '0', 10) || 0);
const BOT = qs.get('bot') === '1' || REC > 0;
const canvas = document.getElementById('c');
const errBox = document.getElementById('err');
const dom = Object.fromEntries([
  'popLayer','titleScreen','howScreen','startBtn','howBtn','closeHow','soundBtn','soundLabel','hud','dateText','fundsText','approvalText','popText','goalText','goalFill','rciR','rciC','rciI','windArrow','windText','townCard','timeCard','moneyCard','townName','rankChip','flowLabel','flowText','mapState','advisor','advisorText','ticker','tickerText','previewPanel','previewTool','previewCost','previewEffect','overlayLegend','overlayName','legendSteps','legendWind','toolBar','taxDown','taxUp','taxText','pauseBtn','normalBtn','fastBtn','mapBtn','kessanCard','kessanTitle','kessanHint','kessanIncome','kessanUpkeep','kessanNet','kessanPop','voiceLines','cityStamp','resultScreen','rankStamp','resultTitle','resultPop','resultApproval','resultCityYear','resultFunds','resultNote','againBtn','newTownBtn',
].map((id) => [id, document.getElementById(id)]));
const toolButtons = Object.fromEntries([...document.querySelectorAll('[data-tool]')].map((el) => [el.dataset.tool, el]));
function fail(e) { console.error(e); errBox.textContent = '読み込みエラー: ' + (e?.message || e); errBox.classList.remove('hidden'); }
addEventListener('error', (e) => fail(e.error || e.message));

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const comma = (n) => Math.round(n).toLocaleString('ja-JP');
function fundsFormat(v) {
  const sign = v < 0 ? '−' : '', a = Math.abs(Math.round(v));
  if (a >= 10000) {
    const oku = Math.floor(a / 10000), man = a % 10000;
    return `${sign}${oku}億${man ? comma(man) + '万' : ''}円`;
  }
  return `${sign}${comma(a)}万円`;
}
const TOOL_ORDER = ['road', 'res', 'com', 'ind', 'coal', 'hydro', 'park', 'police', 'doze'];
const TOOL_EFFECT = {
  road: 'つなぐ', res: '人が住む・働き口が要る', com: '住宅の近くで育つ', ind: '働き口・煙が出る',
  coal: '安いが煙', hydro: '高いがきれい・川だけ', park: '地価を上げる', police: '治安', doze: '取り壊す',
};
const PROBLEM_LINE = {
  power: '電力が足りません。発電所を建ててください', traffic: '交通渋滞がひどくなっています', pollution: '公害が広がっています',
  crime: '犯罪が増えています', tax: '税金が高いという声が出ています', jobs: '働き口が足りません', housing: '住宅地が足りません',
};
const OVERLAY_ORDER = ['use', 'power', 'traffic', 'pollution', 'landvalue', 'crime', 'none'];
const OVERLAY_NAME = { use: '用途', power: '電力', traffic: '交通', pollution: '公害', landvalue: '地価', crime: '治安' };
const ADVISOR = [
  'まず道路から。県道につなげましょう',
  '発電所を建てないと町は育ちません',
  '冬は北西の風で煙が南東へ。工業地は海側へ',
];

let seed = initialSeed;
let game = newGame(seed);
let uiPhase = 'title';
let selectedTool = 'road';
let speedMode = 'pause';
let monthAcc = 0, uiTime = 0, lastNow = 0;
let hoverCell = null, previewCell = null, dragRect = null;
let overlayName = 'none';
let playerActions = 0, resultData = null, resultShown = false, qaHoldCards = false;
let closeupMode = false, closeupTarget = null;
let previousProblems = new Set();
let timers = [];
let botTimer = -1, botGhostOn = false, botDoneForMonth = true, botPlanCache = null, botPolicy = null;
let recDirector = null, titleTown = null, tickerLine = '', tickerUntil = 0, tickerNext = 0;
let pausedForShot = false;

function schedule(fn, delay) { timers.push({ at: uiTime + delay, fn }); }
function runTimers() {
  for (let i = 0; i < timers.length; i++) if (timers[i].at <= uiTime) { const f = timers.splice(i--, 1)[0].fn; f(); }
}

async function boot() {
  await Promise.all([
    document.fonts.load('40px Murecho-Black', '町から市へ市制施行'),
    document.fonts.load('24px ZenKakuGothicNew-Medium', '鷺ノ浦町人口資金'),
    document.fonts.load('24px AzeretMono-SemiBold', '0123456789'),
  ]).catch(() => {});

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.info.autoReset = false;
  renderer.setSize(innerWidth, innerHeight, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(PALETTE.sora);
  scene.fog = new THREE.Fog(PALETTE.sora, 100, 220);
  const camera = new THREE.PerspectiveCamera(25, 1, 1, 400);
  scene.add(camera);

  // Key light = the sun from the west-south-west in the afternoon (physical units since r155); sky fill from 空.
  // visual2: a lower, warmer afternoon sun (elevation ~31 deg, longer shadows) and a cooler sky fill, so lit and shaded faces
  // differ in hue as well as value (Town to City / Dorfromantik; Sakurai #010: paint the light, not the material).
  const hemi = new THREE.HemisphereLight(new THREE.Color('#b8cad6'), new THREE.Color(PALETTE.konkuri), 1.05); // cool sky, grey ground bounce
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe3bd, 3.7);
  sun.position.set(-31, 20, 11.5);
  sun.castShadow = true;
  sun.shadow.camera.left = -26; sun.shadow.camera.right = 26; sun.shadow.camera.top = 26; sun.shadow.camera.bottom = -26;
  sun.shadow.camera.near = 5; sun.shadow.camera.far = 95; sun.shadow.normalBias = 0.03; sun.shadow.bias = -0.0004; sun.shadow.radius = 2.5;
  scene.add(sun, sun.target);

  const qParam = (qs.get('q') || 'auto').toLowerCase();
  const quality = { tier: qParam === 'low' ? 'low' : 'high', auto: qParam !== 'high' && qParam !== 'low', acc: 0, frames: 0 };
  const city = new CityRenderer(scene);
  const fx = new CityFX(THREE, scene);
  const audio = new CityAudio(seed);
  const { composer, tilt } = createTiltShiftComposer(renderer, scene, camera);

  // Honjo's high oblique view: from the south-south-west, pitch ~50 deg, a slightly long lens (FOV 25).
  const AZ = THREE.MathUtils.degToRad(14), PITCH = THREE.MathUtils.degToRad(47), CLOSE_PITCH = THREE.MathUtils.degToRad(40);
  const cam = { target: new THREE.Vector3(0, 0, 0), dist: 70, fitDist: 70, zoom: 1, pitch: PITCH, closeDist: 19 };
  const camDir = (pitch) => new THREE.Vector3(-Math.sin(AZ) * Math.cos(pitch), Math.sin(pitch), Math.cos(AZ) * Math.cos(pitch));
  const _p = new THREE.Vector3();
  // UI rects the board must not sit under (corner clusters, tool bar, title/result card), CSS px with a 6 px margin.
  const shown = (el) => el && !el.closest('.hidden') && el.getClientRects().length > 0; // offsetParent is null for position:fixed elements
  function blockers() {
    const out = [], root = document.documentElement.style, card = uiPhase === 'title' ? dom.titleScreen.querySelector('.titleCard') : uiPhase === 'result' ? dom.resultScreen.querySelector('.resultCard') : null;
    for (const el of [dom.townCard, dom.timeCard, dom.moneyCard, dom.toolBar, card]) if (shown(el)) { const r = el.getBoundingClientRect(); out.push({ l: r.left - 6, t: r.top - 6, r: r.right + 6, b: r.bottom + 6 }); }
    // --hudB / --hudBR: the lowest card edge on the left / right half (the advisor hangs under the left, legend and 決算 under the right)
    const cards = [dom.townCard, dom.timeCard, dom.moneyCard].filter(shown).map((el) => el.getBoundingClientRect()), w2 = innerWidth / 2;
    if (cards.length) {
      root.setProperty('--hudB', Math.round(Math.max(...cards.filter((r) => r.left < w2).map((r) => r.bottom)) + 2) + 'px');
      root.setProperty('--hudBR', Math.round(Math.max(...cards.filter((r) => r.right > w2).map((r) => r.bottom)) + 2) + 'px');
    }
    if (shown(dom.toolBar)) root.setProperty('--toolH', Math.round(dom.toolBar.getBoundingClientRect().height) + 'px');
    return out;
  }
  function placeCamera(target, dist, pitch) {
    camera.position.copy(target).addScaledVector(camDir(pitch), dist);
    camera.lookAt(target); camera.updateMatrixWorld();
  }
  // Fit the board's land (the sea rows may run under the tool bar) as large as it goes without any UI cluster over it:
  // the board's outline stays on screen and outside every cluster, and no cluster corner falls inside the board.
  // The corner clusters leave the middle of the top edge free, so the board's far edge can rise between them.
  function refit() {
    const w = innerWidth, h = innerHeight, rects = blockers();
    camera.aspect = w / Math.max(1, h);
    // the board's land as a polygon: the north edge, then down the east side, the shore column by column (stepped, 0.3 of
    // a tile of water shown), and up the west side. The sea rows below the shore may run under the tool bar.
    const shore = []; for (let x = 0; x < W; x++) { let y = 0; while (y < H && game.base[idx(x, y)] !== B.SEA) y++; shore.push(Math.min(12, y - H / 2 + 0.3)); }
    const quad = [[-12, -12], [12, -12]];
    for (let x = W - 1; x >= 0; x--) quad.push([x - W / 2 + 1, shore[x]], [x - W / 2, shore[x]]);
    const edge = [];
    for (let k = 0; k < quad.length; k++) { const a = quad[k], b = quad[(k + 1) % quad.length], n = Math.max(2, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2)); for (let t = 0; t < n; t++) edge.push([a[0] + (b[0] - a[0]) * t / n, a[1] + (b[1] - a[1]) * t / n]); }
    const proj = (x, z) => { _p.set(x, 0, z).project(camera); return [(_p.x * 0.5 + 0.5) * w, (-_p.y * 0.5 + 0.5) * h]; };
    const inside = (pt, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < (xj - xi) * (pt[1] - yi) / (yj - yi) + xi) c = !c; } return c; };
    const fits = (d) => {
      placeCamera(_p.set(0, 0, 0), d, PITCH);
      for (const [x, z] of edge) { const [sx, sy] = proj(x, z); if (sx < 6 || sx > w - 6 || sy < 6 || sy > h - 6) return false; for (const r of rects) if (sx > r.l && sx < r.r && sy > r.t && sy < r.b) return false; }
      const poly = quad.map(([x, z]) => proj(x, z));
      for (const r of rects) for (const pt of [[r.l, r.t], [r.r, r.t], [r.r, r.b], [r.l, r.b]]) if (inside(pt, poly)) return false;
      return true;
    };
    let best = { d: 400, ox: 0, oy: 0, cy: h / 2 };
    const titleLike = uiPhase === 'title' || uiPhase === 'result';
    const card = rects.length && titleLike && w > 760 && w > h ? rects[rects.length - 1] : null; // landscape only; in portrait the card is a bottom blocker
    const cx = card ? (card.r + w) / 2 : w / 2; // beside the title/result card on wide screens
    // the free band between the top and bottom clusters; when the board is width-bound (phones) it sits in the band's middle
    const topB = Math.max(6, ...rects.filter((r) => r.b < h / 2).map((r) => r.b)), botB = Math.min(h - 6, ...rects.filter((r) => r.t > h / 2).map((r) => r.t));
    const mid = (topB + botB) / 2;
    for (let k = 0; k <= 40; k++) { // try vertical centres 1.25% of the height apart; keep the closest fit (ties: nearest the band's middle)
      const cy = h * (0.25 + 0.0125 * k);
      camera.setViewOffset(w, h, Math.round(w / 2 - cx), Math.round(h / 2 - cy), w, h); camera.updateProjectionMatrix();
      let lo = 12, hi = 400;
      if (!fits(hi)) continue;
      for (let it = 0; it < 22; it++) { const d = (lo + hi) / 2; if (fits(d)) hi = d; else lo = d; }
      const better = hi < best.d * 0.99 || (hi < best.d * 1.01 && Math.abs(cy - mid) < Math.abs(best.cy - mid));
      if (better) best = { d: hi, ox: Math.round(w / 2 - cx), oy: Math.round(h / 2 - cy), cy };
    }
    camera.setViewOffset(w, h, best.ox, best.oy, w, h); camera.updateProjectionMatrix();
    cam.fitDist = best.d; cam.ox = best.ox; cam.oy = best.oy; cam.oyNow = closeupMode ? 0 : best.oy;
    placeCamera(cam.target, cam.dist, cam.pitch);
  }
  function applyQuality() {
    const low = quality.tier === 'low';
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, low ? 1.5 : 2));
    composer.setPixelRatio(renderer.getPixelRatio());
    sun.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048);
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    city.setQuality(low);
    tilt.setQuality(low);
    resize();
  }
  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    composer.setSize(innerWidth, innerHeight);
    refit();
  }
  applyQuality(); resize(); addEventListener('resize', resize);

  function updateCamera(dt, snap = false) {
    const k = snap ? 1 : 1 - Math.exp(-dt * 5);
    const close = closeupMode && closeupTarget;
    const wantDist = close ? cam.closeDist : cam.fitDist * cam.zoom, wantPitch = close ? CLOSE_PITCH : PITCH;
    const focus = close ? closeupTarget : cam.target;
    cam.dist += (wantDist - cam.dist) * k; cam.pitch += (wantPitch - cam.pitch) * k;
    // the fit's vertical view offset frames the whole board between the clusters; a close-up is centred instead
    const oyT = close ? 0 : (cam.oy || 0);
    if (Math.abs(oyT - (cam.oyNow ?? oyT)) > 0.5) {
      cam.oyNow += (oyT - cam.oyNow) * k;
      camera.setViewOffset(innerWidth, innerHeight, cam.ox || 0, Math.round(cam.oyNow), innerWidth, innerHeight); camera.updateProjectionMatrix();
    }
    if (close) cam.target.lerp(closeupTarget, k);
    const shake = fx.shake, vshake = fx.shakeVertical;
    const sx = shake ? Math.sin(uiTime * 77) * shake * 0.35 : 0, sy = vshake ? Math.sin(uiTime * 91) * vshake * 0.28 : 0;
    camera.position.copy(cam.target).addScaledVector(camDir(cam.pitch), cam.dist);
    camera.position.x += sx; camera.position.y += sy;
    camera.lookAt(cam.target.x + sx * 0.4, cam.target.y + sy * 0.2, cam.target.z);
    // aerial perspective: the land past the board fades into the haze, so the board (where you build) has the most contrast
    // (Sakurai #030: stress what you can touch; Dorfromantik: check the value structure)
    scene.fog.near = cam.dist + (close ? 30 : 6);
    scene.fog.far = cam.dist + (close ? 140 : 72);
    tilt.strength = close ? 26 : 30; // visual2: the fit is ~1.3x closer, so K 40 -> 30 keeps the board's near and far rows in the sharp band
    tilt.update(camera, focus, dt, snap);
  }
  function renderFrame(dt = 1 / 60) {
    renderer.info.reset();
    composer.render(dt);
  }

  function ghostColor(tool) {
    if (tool === 'res') return PALETTE.zoneRes;
    if (tool === 'com') return PALETTE.zoneCom;
    if (tool === 'ind') return PALETTE.zoneInd;
    if (tool === 'road') return PALETTE.namari;
    if (tool === 'doze') return PALETTE.shu;
    return PALETTE.shikkui;
  }
  function compassVector(dx, dy) {
    const ns = dy > 0 ? '南' : dy < 0 ? '北' : '', ew = dx > 0 ? '東' : dx < 0 ? '西' : '';
    return ns + ew || '北';
  }
  function windEffectLine() {
    const [dx, dy, name] = windOf(game);
    return `煙は${compassVector(dx, dy)}へ（${name}の風）`;
  }
  function toolCells(tool, x, y) {
    if (tool === 'coal') return [{ x, y }, { x: x + 1, y }, { x, y: y + 1 }, { x: x + 1, y: y + 1 }].filter((c) => inB(c.x, c.y));
    return [{ x, y }];
  }
  function updateGhost() {
    if (uiPhase !== 'play' && uiPhase !== 'kessan' && uiPhase !== 'city') { city.setGhost([]); return; }
    let cells = [];
    if (dragRect) {
      const xs = Math.min(dragRect.x0, dragRect.x1), xe = Math.max(dragRect.x0, dragRect.x1), ys = Math.min(dragRect.y0, dragRect.y1), ye = Math.max(dragRect.y0, dragRect.y1);
      for (let y = ys; y <= ye; y++) for (let x = xs; x <= xe; x++) if (inB(x, y)) cells.push({ x, y, valid: Number.isFinite(costOf(game, selectedTool, x, y)) && costOf(game, selectedTool, x, y) <= game.funds, color: ghostColor(selectedTool) });
    } else if (hoverCell && inB(hoverCell.x, hoverCell.y)) {
      const valid = legal(game, { type: 'build', tool: selectedTool, x: hoverCell.x, y: hoverCell.y });
      cells = toolCells(selectedTool, hoverCell.x, hoverCell.y).map((c) => ({ ...c, valid, color: ghostColor(selectedTool) }));
      if ((selectedTool === 'ind' || selectedTool === 'coal') && valid) {
        const [dx, dy] = windOf(game);
        for (let k = 1; k <= 3; k++) {
          const x = hoverCell.x + dx * k, y = hoverCell.y + dy * k;
          if (inB(x, y)) cells.push({ x, y, valid: true, color: PALETTE.smoke });
        }
      }
    }
    if (game.month === 0 && playerActions === 0 && !dragRect) { // the end of the 県道 at the river: start building here
      const ey = (game.edgeRoad / W) | 0;
      let ex = game.edgeRoad % W; while (ex + 1 < W && game.t[idx(ex + 1, ey)] === T.ROAD) ex++;
      cells.push({ x: ex, y: ey, valid: true, color: PALETTE.powerOn });
    }
    city.setGhost(cells);
    updatePreviewPanel();
  }
  function updatePreviewPanel(forceText = null) {
    if (!hoverCell || uiPhase === 'title' || uiPhase === 'result') { dom.previewPanel.classList.add('hidden'); return; }
    let cost = NaN, n = 1;
    if (dragRect) {
      const pc = paintCost(game, selectedTool, dragRect.x0, dragRect.y0, dragRect.x1, dragRect.y1);
      cost = pc.cost; n = pc.n;
    } else cost = costOf(game, selectedTool, hoverCell.x, hoverCell.y);
    const label = TOOLS[selectedTool]?.label || selectedTool;
    let effect = TOOL_EFFECT[selectedTool] || '';
    if (selectedTool === 'ind' || selectedTool === 'coal') effect += '・' + windEffectLine();
    if (!Number.isFinite(cost)) effect = '置けません';
    else if (cost > game.funds) effect = '資金不足';
    dom.previewTool.textContent = label;
    dom.previewCost.textContent = Number.isFinite(cost) ? `${comma(cost)}万円${n > 1 ? '・' + n + '区画' : ''}` : '—';
    dom.previewEffect.textContent = forceText || effect;
    dom.previewPanel.classList.remove('hidden');
    placePreview(hoverCell.x + (selectedTool === 'coal' ? 0.5 : 0), hoverCell.y + (selectedTool === 'coal' ? 0.5 : 0));
  }
  // The preview tag sits just above the ghost lot (ISLANDERS shows the result where you are about to place),
  // kept inside the screen and off the UI clusters; when there is no room above, it goes below the lot.
  function placePreview(x, y) {
    const p = city.tilePos(x, y, 0.15).project(camera), w = innerWidth, h = innerHeight;
    const sx = (p.x * 0.5 + 0.5) * w, sy = (-p.y * 0.5 + 0.5) * h, el = dom.previewPanel;
    const pw = el.offsetWidth || 220, ph = el.offsetHeight || 34, lift = matchMedia('(pointer: coarse)').matches ? 64 : 26;
    const rects = [dom.townCard, dom.timeCard, dom.moneyCard, dom.toolBar, dom.advisor].filter(shown).map((e) => e.getBoundingClientRect());
    const hit = (l, t) => rects.some((r) => l < r.right + 4 && l + pw > r.left - 4 && t < r.bottom + 4 && t + ph > r.top - 4);
    let left = clamp(sx - pw / 2, 8, w - pw - 8), top = sy - lift - ph;
    if (top < 8 || hit(left, top)) top = sy + 22;
    if (top + ph > h - 8 || hit(left, top)) { top = clamp(sy - lift - ph, 8, h - ph - 8); }
    el.style.left = Math.round(left + pw / 2) + 'px'; el.style.top = Math.round(top + ph) + 'px';
  }
  function showTaxPreview() {
    const now = taxEffect(game.tax), before = taxEffect(game.tax + (game.tax > 0 && arguments[0] < 0 ? 1 : game.tax < 20 && arguments[0] > 0 ? -1 : 0));
    const d = Math.round(now - before);
    dom.previewPanel.classList.remove('hidden');
    dom.previewTool.textContent = '税率';
    dom.previewCost.textContent = `${game.tax}%`;
    dom.previewEffect.textContent = `需要 ${d >= 0 ? '＋' : '−'}${Math.abs(d)}`;
    const r = dom.moneyCard.getBoundingClientRect(), el = dom.previewPanel; // the answer appears under the buttons you pressed
    el.style.left = Math.round(clamp(r.left + r.width / 2, el.offsetWidth / 2 + 8, innerWidth - el.offsetWidth / 2 - 8)) + 'px'; el.style.top = Math.round(r.bottom + 8 + el.offsetHeight) + 'px';
    schedule(() => updateGhost(), 1.5);
  }

  function formatDate() { const d = dateOf(game.month); return `${d.year}年${d.mon}月`; }
  function updateHud() {
    dom.dateText.textContent = formatDate();
    dom.fundsText.textContent = fundsFormat(game.funds);
    dom.approvalText.textContent = `${Math.round(game.approval)}%`;
    dom.popText.textContent = `${comma(game.pop)}人`;
    const left = Math.max(0, P.goalPop - game.pop), city = game.cityMonth >= 0;
    dom.goalText.textContent = city ? '市制施行済み' : `市まで あと${comma(left)}人`;
    dom.goalFill.style.width = `${clamp(game.pop / P.goalPop * 100, 0, 100).toFixed(1)}%`;
    dom.townName.textContent = city ? '鷺ノ浦市' : '鷺ノ浦町'; // the town card is renamed the month it becomes a city
    dom.rankChip.textContent = city ? '市' : '町'; dom.rankChip.classList.toggle('city', city);
    // this fiscal year's income minus upkeep so far (construction excluded); right after 決算, last year's
    const y = game.year && (game.year.income || game.year.upkeep) ? game.year : game.lastYear, net = y ? y.income - y.upkeep : 0;
    dom.flowLabel.textContent = y === game.year || !y ? '今年度の収支' : '前年度の収支';
    dom.flowText.textContent = (net > 0 ? '＋' : net < 0 ? '' : '±') + fundsFormat(net);
    dom.flowText.classList.toggle('minus', net < 0);
    const setValve = (el, v, max) => { // demand meter on the zone tool: up from the middle = wanted, down = surplus
      const half = (el.parentElement.clientHeight || 40) / 2, hgt = v ? Math.max(1.5, Math.sqrt(clamp(Math.abs(v) / max, 0, 1)) * (half - 1)) : 0;
      el.classList.toggle('surplus', v < 0);
      if (v >= 0) { el.style.bottom = half + 'px'; el.style.top = 'auto'; } else { el.style.top = half + 'px'; el.style.bottom = 'auto'; }
      el.style.height = hgt.toFixed(1) + 'px';
    };
    setValve(dom.rciR, game.valve.r, P.valveR); setValve(dom.rciC, game.valve.c, P.valveCI); setValve(dom.rciI, game.valve.i, P.valveCI);
    const [dx, dy, wname] = windOf(game);
    dom.windText.textContent = `${wname}の風`;
    const deg = -Math.atan2(dx, dy) * 180 / Math.PI;
    dom.windArrow.style.transform = `rotate(${deg}deg)`;
    dom.legendWind.style.transform = `rotate(${deg}deg)`;
    dom.taxText.textContent = `税率 ${game.tax}%`;
    updateTicker();
  }
  function updateTicker() {
    let line = '';
    if (game.problems.length) line = PROBLEM_LINE[game.problems[0].k] || '';
    if (!line) {
      const vals = [['住宅地が足りません', game.valve.r], ['商業地が足りません', game.valve.c], ['工業地が足りません', game.valve.i]].sort((a, b) => b[1] - a[1]);
      if (vals[0][1] > 350) line = vals[0][0];
    }
    // a message shows for 6 s when it changes and again every 30 s while it lasts (a line that never leaves becomes wallpaper)
    if (line !== tickerLine) { tickerLine = line; tickerUntil = uiTime + 6; tickerNext = uiTime + 30; }
    else if (line && uiTime >= tickerNext) { tickerUntil = uiTime + 6; tickerNext = uiTime + 30; }
    dom.tickerText.textContent = line;
    dom.ticker.classList.toggle('hidden', !line || uiTime > tickerUntil || uiPhase === 'title' || uiPhase === 'result' || uiPhase === 'kessan' || uiPhase === 'city' || !dom.advisor.classList.contains('hidden') || !dom.previewPanel.classList.contains('hidden')); // one voice at a time
  }
  function updateAdvisor() {
    if (playerActions < ADVISOR.length && game.month <= 3 && uiPhase !== 'title') {
      dom.advisorText.textContent = ADVISOR[playerActions];
      dom.advisor.classList.remove('hidden');
    } else dom.advisor.classList.add('hidden');
  }
  function updateOverlayLegend() {
    if (overlayName === 'none') { dom.overlayLegend.classList.add('hidden'); return; }
    dom.overlayName.textContent = OVERLAY_NAME[overlayName];
    dom.legendSteps.innerHTML = '';
    let colors;
    if (overlayName === 'power') colors = [PALETTE.powerOff, '#566378', '#73806d', '#a99b62', PALETTE.powerOn];
    else if (overlayName === 'use') colors = [PALETTE.wakanae, PALETTE.zoneRes, PALETTE.zoneCom, PALETTE.zoneInd, PALETTE.namari];
    else colors = OVERLAY_RAMPS[overlayName] || OVERLAY_RAMPS.pollution;
    for (const c of colors) { const i = document.createElement('i'); i.style.background = c; dom.legendSteps.appendChild(i); }
    dom.overlayLegend.classList.toggle('pollution', overlayName === 'pollution');
    dom.overlayLegend.classList.remove('hidden');
  }
  function setOverlay(name) {
    overlayName = name;
    dom.mapState.textContent = OVERLAY_NAME[name] || 'なし';
    city.setOverlay(name);
    updateOverlayLegend();
    audio.play('ui_tick');
  }
  function cycleOverlay() {
    const i = OVERLAY_ORDER.indexOf(overlayName);
    setOverlay(OVERLAY_ORDER[(i + 1) % OVERLAY_ORDER.length]);
  }

  function syncAfterChange(events = []) {
    city.noteEvents(events);
    city.sync(game);
    updateHud(); updateGhost();
  }
  function soundForTool(tool) {
    if (tool === 'road') return 'place_road';
    if (tool === 'res' || tool === 'com' || tool === 'ind') return 'place_zone';
    if (tool === 'doze') return 'bulldoze';
    return 'place_plant';
  }
  function performBuild(tool, x, y) {
    if (!legal(game, { type: 'build', tool, x, y })) return false;
    const c = costOf(game, tool, x, y);
    if (!act(game, { type: 'build', tool, x, y })) return false;
    playerActions++;
    city.noteBuild(x, y);
    city.sync(game);
    const p = city.tilePos(x, y, 0.08);
    fx.spawnPlacement(p.x, p.y, p.z, tool === 'coal');
    fx.popup(dom.popLayer, `−${comma(c)}万円`, clamp((x + 0.5) / W, 0.05, 0.95), clamp((y + 0.5) / H, 0.05, 0.9));
    audio.play(soundForTool(tool));
    updateAdvisor(); updateHud(); updateGhost();
    return true;
  }
  function performPaint(tool, x0, y0, x1, y1) {
    const before = new Set();
    const xs = Math.min(x0, x1), xe = Math.max(x0, x1), ys = Math.min(y0, y1), ye = Math.max(y0, y1);
    for (let y = ys; y <= ye; y++) for (let x = xs; x <= xe; x++) if (game.t[idx(x, y)]) before.add(idx(x, y));
    const n = paint(game, tool, x0, y0, x1, y1);
    if (!n) return 0;
    playerActions += n;
    let cx = 0, cy = 0, cn = 0;
    for (let y = ys; y <= ye; y++) for (let x = xs; x <= xe; x++) {
      const i = idx(x, y);
      if (game.t[i] && !before.has(i)) { city.noteBuild(x, y); cx += x; cy += y; cn++; }
    }
    city.sync(game);
    if (cn) {
      const p = city.tilePos(cx / cn, cy / cn, 0.08);
      fx.spawnPlacement(p.x, p.y, p.z, false);
    }
    audio.play(soundForTool(tool));
    updateAdvisor(); updateHud();
    return n;
  }

  function enterPhase(name) {
    uiPhase = name;
    dom.titleScreen.classList.toggle('hidden', name !== 'title');
    dom.howScreen.classList.add('hidden');
    dom.hud.classList.toggle('hidden', name === 'title' || name === 'result');
    dom.toolBar.classList.toggle('hidden', name === 'title' || name === 'result');
    dom.resultScreen.classList.toggle('hidden', name !== 'result');
    if (name !== 'result') { dom.kessanCard.classList.add('hidden'); dom.cityStamp.classList.add('hidden'); }
    refit();
    if (name === 'title') audio.scene('title');
    if (name === 'play') audio.scene('play');
    if (name === 'result') audio.scene('result');
    updateAdvisor(); updateTicker();
  }
  function resetRun(s = seed, toTitle = false) {
    seed = s >>> 0 || 1;
    game = newGame(seed);
    monthAcc = 0; uiTime = 0; timers = []; hoverCell = null; previewCell = null; dragRect = null; tickerLine = '';
    speedMode = 'pause'; selectedTool = 'road'; playerActions = 0; resultData = null; resultShown = false; qaHoldCards = false;
    closeupMode = false; closeupTarget = null; previousProblems = new Set(); botPlanCache = null; botPolicy = BOT ? informed(s) : null; botDoneForMonth = !BOT; botTimer = -1;
    overlayName = 'none'; city.setOverlay('none'); updateOverlayLegend();
    for (const [tool, el] of Object.entries(toolButtons)) el.classList.toggle('selected', tool === selectedTool);
    cam.target.set(0, 0, 0); cam.zoom = 1;
    fx.reset(seed); fx.clearTransients();
    dom.kessanCard.classList.add('hidden'); dom.cityStamp.classList.add('hidden');
    city.sync(game);
    if (toTitle && !REC) { // the title shows what this town can become (display only; はじめる re-syncs the real empty game)
      if (!titleTown || titleTown.seed !== seed) titleTown = playEpisode(seed, informed(seed));
      city.sync(titleTown);
    }
    updateHud(); updateGhost();
    enterPhase(toTitle ? 'title' : 'play');
    setSpeed('pause');
    cam.dist = cam.fitDist; cam.pitch = PITCH; updateCamera(0, true);
    return game;
  }
  function startGame() {
    audio.unlock();
    if (uiPhase === 'title') resetRun(seed, false);
    enterPhase('play');
    audio.play('ui_tick');
  }
  function setSpeed(mode) {
    speedMode = mode;
    dom.pauseBtn.classList.toggle('selected', mode === 'pause');
    dom.normalBtn.classList.toggle('selected', mode === 'normal');
    dom.fastBtn.classList.toggle('selected', mode === 'fast');
    updateHud();
  }
  function cycleSpeed() { setSpeed(speedMode === 'pause' ? 'normal' : speedMode === 'normal' ? 'fast' : 'pause'); }
  function selectTool(tool) {
    if (!TOOLS[tool]) return;
    selectedTool = tool;
    for (const [k, el] of Object.entries(toolButtons)) el.classList.toggle('selected', k === tool);
    previewCell = null; audio.play('ui_tick'); updateGhost();
  }
  function changeTax(d) {
    const nt = clamp(game.tax + d, 0, 20);
    if (nt === game.tax) return;
    act(game, { type: 'tax', v: nt });
    audio.play('ui_tick'); updateHud(); showTaxPreview(d);
  }

  function showKessan(permanent = false) {
    const y = game.lastYear || { income: 0, upkeep: 0, net: 0, pop: game.pop };
    dom.kessanIncome.textContent = fundsFormat(y.income);
    dom.kessanUpkeep.textContent = fundsFormat(y.upkeep);
    dom.kessanNet.textContent = (y.net > 0 ? '＋' : '') + fundsFormat(y.net);
    dom.kessanTitle.textContent = `${dateOf(game.month).year - 1}年度 決算`;
    dom.kessanHint.textContent = matchMedia('(pointer: fine)').matches ? 'クリックで閉じる' : 'タップで閉じる';
    const prev = game.month >= 13 ? game.popHist[game.month - 13] ?? 0 : 0, dp = y.pop - prev; // the year's change (Sakurai: goal in front of the player)
    dom.kessanPop.textContent = `${comma(y.pop)}人（${dp >= 0 ? '＋' : '−'}${comma(Math.abs(dp))}）`;
    const voices = game.problems.slice(0, 2).map((p) => PROBLEM_LINE[p.k]).filter(Boolean);
    dom.voiceLines.innerHTML = voices.length ? voices.map((v) => `<div>${v}</div>`).join('') : '<div>特になし</div>';
    dom.kessanCard.classList.remove('hidden');
    uiPhase = 'kessan';
    audio.play('kessan');
    if (!permanent && !qaHoldCards) schedule(() => {
      dom.kessanCard.classList.add('hidden');
      if (uiPhase === 'kessan') uiPhase = 'play';
    }, 1.5);
  }
  function hideKessan() {
    dom.kessanCard.classList.add('hidden');
    if (uiPhase === 'kessan') uiPhase = 'play';
    audio.play('ui_tick');
  }
  function showCityMoment(permanent = false) {
    dom.cityStamp.classList.remove('hidden');
    uiPhase = 'city';
    fx.cityMoment();
    audio.play('city_fanfare');
    if (!permanent) schedule(() => {
      dom.cityStamp.classList.add('hidden');
      if (uiPhase === 'city') uiPhase = 'play';
    }, 1.9);
  }
  function showResult() {
    if (resultShown) return;
    resultShown = true;
    resultData = resultOf(game);
    const bankrupt = game.end === 'bankrupt';
    dom.rankStamp.textContent = bankrupt ? '財政破綻' : resultData.rank;
    dom.rankStamp.classList.toggle('loss', resultData.rank === '不可' || bankrupt);
    dom.rankStamp.classList.toggle('long', bankrupt);
    dom.resultTitle.textContent = bankrupt ? `${formatDate()}までの記録` : '12年の記録';
    dom.resultPop.textContent = `${comma(resultData.pop)}人`;
    dom.resultApproval.textContent = `${resultData.approval}%`;
    dom.resultCityYear.textContent = resultData.cityYear ? `${resultData.cityYear}年` : '—';
    dom.resultFunds.textContent = fundsFormat(resultData.funds);
    dom.resultNote.textContent = game.end === 'bankrupt' ? '決算で資金が不足' : '人口5万は市の第一条件';
    enterPhase('result');
    audio.play(resultData.rank === '優' || resultData.rank === '良' ? 'result_good' : 'result_bad');
    if (game.end === 'bankrupt') fx.bankruptcy();
  }
  function handleMonthEvents(events) {
    audio.play('month_tick');
    city.noteEvents(events);
    city.sync(game);
    let ups = 0;
    for (const e of events) {
      if (e.k === 'up' && ups < 3) { audio.play('build_up'); ups++; }
      if (e.k === 'city') showCityMoment();
      if (e.k === 'kessan' && (!REC || game.month === 12 || game.over)) showKessan(); // the video shows the first card only (and the last)
    }
    const nowKeys = new Set(game.problems.map((p) => p.k));
    for (const k of nowKeys) if (!previousProblems.has(k)) { audio.play('alert'); break; }
    previousProblems = nowKeys;
    updateAdvisor(); updateHud(); updateGhost();
    if (game.over) schedule(() => showResult(), game.end === 'bankrupt' ? 0.45 : 0.8);
  }

  function monthDuration() {
    if (REC) return 1.0;
    return speedMode === 'fast' ? 0.6 : 2.0;
  }
  function chooseBotCell() {
    botPlanCache ||= landUsePlan(game, false);
    const ry = (game.edgeRoad / W) | 0;
    let best = null, bs = 1e9;
    for (let i = 0; i < N; i++) {
      const k = botPlanCache[i];
      if (!k || game.t[i]) continue;
      const x = i % W, y = (i / W) | 0, tool = k === 'plant' ? 'coal' : k;
      if (!TOOLS[tool] || !Number.isFinite(costOf(game, tool, x, y))) continue;
      const score = Math.hypot(x - 5, y - ry) + (k === 'road' ? -2 : 0);
      if (score < bs) { bs = score; best = { x, y, tool }; }
    }
    return best;
  }
  // Record bot: the informed policy decides the month's builds at once (same order as playEpisode: act, then step);
  // the screen shows them like a player would — tool lit, a ~0.45 s ghost on the first lot, then the pop, dust and sound.
  let botPending = [];
  function updateBot(dt) {
    if (!BOT || game.over || uiPhase === 'title' || uiPhase === 'result') return;
    if (botDoneForMonth) return;
    if (botTimer < 0) {
      const n0 = game.events.length;
      (botPolicy ||= informed(seed))(game);
      botPending = game.events.slice(n0).filter((e) => e.k === 'build');
      const e = botPending[0];
      if (e) {
        for (const [k, el] of Object.entries(toolButtons)) el.classList.toggle('selected', k === e.tool);
        const cells = toolCells(e.tool, e.x, e.y).map((c) => ({ ...c, valid: true, color: ghostColor(e.tool) }));
        city.setGhost(cells);
        dom.previewTool.textContent = TOOLS[e.tool].label;
        dom.previewCost.textContent = `${comma(TOOLS[e.tool].cost)}万円${botPending.length > 1 ? '・' + botPending.length + '区画' : ''}`;
        dom.previewEffect.textContent = TOOL_EFFECT[e.tool] + (e.tool === 'ind' || e.tool === 'coal' ? '・' + windEffectLine() : '');
        dom.previewPanel.classList.remove('hidden');
        placePreview(e.x + (e.tool === 'coal' ? 0.5 : 0), e.y + (e.tool === 'coal' ? 0.5 : 0));
        botGhostOn = true;
      }
      botTimer = e ? 0.45 : 0;
    }
    botTimer -= dt;
    if (botTimer <= 0) {
      botDoneForMonth = true; botTimer = -1;
      if (botPending.length) {
        const e = botPending[0];
        playerActions += 1; updateAdvisor();
        city.noteEvents(botPending);
        audio.play(soundForTool(e.tool));
        const p = city.tilePos(e.x + (e.tool === 'coal' ? 0.5 : 0), e.y + (e.tool === 'coal' ? 0.5 : 0), 0.08);
        fx.spawnPlacement(p.x, p.y, p.z, e.tool === 'coal');
      }
      botPending = [];
      if (botGhostOn) { botGhostOn = false; dom.previewPanel.classList.add('hidden'); city.setGhost([]); }
      city.sync(game); updateHud();
    }
  }
  function monthFloat() { return game.month + monthAcc / Math.max(0.001, monthDuration()); }
  function updateSimulation(rawDt) {
    if (pausedForShot) return;
    const dt = fx.hitstop > 0 ? rawDt * 0.2 : rawDt;
    updateBot(rawDt);
    if ((uiPhase === 'play' || uiPhase === 'kessan' || uiPhase === 'city') && speedMode !== 'pause' && !game.over) {
      monthAcc += dt;
      const dur = monthDuration();
      if (monthAcc >= dur) {
        monthAcc -= dur;
        if (BOT) { botDoneForMonth = false; botTimer = -1; }
        const eventsBefore = game.events;
        coreStep(game);
        handleMonthEvents(game.events || eventsBefore);
        if (BOT) { botDoneForMonth = false; botTimer = -1; }
      }
    }
    if (REC && recDirector) recDirector(monthFloat());
  }

  // --- pointer input: tap-preview-tap, drag paint, pan and pinch/wheel zoom ---
  const pointers = new Map();
  let pointerStart = null, draggingPaint = false, panning = false, pinch = null;
  const paintable = (tool) => tool === 'road' || tool === 'res' || tool === 'com' || tool === 'ind';
  function panBy(dx, dy) {
    const scale = cam.dist * 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, innerHeight);
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0); right.y = 0; right.normalize();
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1); up.y = 0; up.normalize();
    cam.target.addScaledVector(right, -dx * scale);
    cam.target.addScaledVector(up, dy * scale);
    const lim = 12 * Math.max(0, 1 - 1 / Math.max(1, 1 / cam.zoom)) + 4;
    cam.target.x = clamp(cam.target.x, -lim, lim); cam.target.z = clamp(cam.target.z, -lim, lim);
  }
  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    canvas.setPointerCapture?.(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button });
    if (pointers.size === 2) {
      const ps = [...pointers.values()];
      pinch = { d: Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y), zoom: cam.zoom };
      pointerStart = null; draggingPaint = false; panning = false;
      return;
    }
    const cell = city.pick(e.clientX, e.clientY, camera);
    pointerStart = { x: e.clientX, y: e.clientY, cell, button: e.button, panX: cam.target.x, panZ: cam.target.z };
    draggingPaint = false; panning = false;
  });
  canvas.addEventListener('pointermove', (e) => {
    if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { ...pointers.get(e.pointerId), x: e.clientX, y: e.clientY });
    if (pinch && pointers.size >= 2) {
      const ps = [...pointers.values()];
      const d = Math.hypot(ps[0].x - ps[1].x, ps[0].y - ps[1].y);
      cam.zoom = clamp(pinch.zoom * pinch.d / Math.max(20, d), 0.35, 1.25);
      return;
    }
    const cell = city.pick(e.clientX, e.clientY, camera);
    if (!pointerStart) { hoverCell = cell && !cell.outside ? { x: cell.x, y: cell.y } : null; updateGhost(); return; }
    const dx = e.clientX - pointerStart.x, dy = e.clientY - pointerStart.y, moved = Math.hypot(dx, dy);
    if (!draggingPaint && !panning && moved > 9) {
      if (pointerStart.button === 1 || pointerStart.button === 2 || !paintable(selectedTool)) panning = true;
      else if (pointerStart.cell && !pointerStart.cell.outside && paintable(selectedTool)) {
        draggingPaint = true;
        dragRect = { x0: pointerStart.cell.x, y0: pointerStart.cell.y, x1: pointerStart.cell.x, y1: pointerStart.cell.y };
      } else panning = true;
    }
    if (draggingPaint && cell) {
      dragRect.x1 = cell.x; dragRect.y1 = cell.y;
      hoverCell = { x: cell.x, y: cell.y }; updateGhost();
    } else if (panning) panBy(dx - (pointerStart.lastDx || 0), dy - (pointerStart.lastDy || 0));
    else if (cell && !cell.outside) { hoverCell = { x: cell.x, y: cell.y }; updateGhost(); }
    pointerStart.lastDx = dx; pointerStart.lastDy = dy;
  });
  canvas.addEventListener('pointerup', (e) => {
    pointers.delete(e.pointerId);
    if (pinch) { if (pointers.size < 2) pinch = null; return; }
    const cell = city.pick(e.clientX, e.clientY, camera);
    if (draggingPaint && dragRect) {
      performPaint(selectedTool, dragRect.x0, dragRect.y0, dragRect.x1, dragRect.y1);
      dragRect = null; draggingPaint = false; pointerStart = null; updateGhost();
      return;
    }
    if (panning) { panning = false; pointerStart = null; return; }
    if (cell && !cell.outside && pointerStart?.cell && Math.abs(cell.x - pointerStart.cell.x) <= 0 && Math.abs(cell.y - pointerStart.cell.y) <= 0) {
      const samePreview = previewCell && previewCell.x === cell.x && previewCell.y === cell.y;
      if (samePreview || selectedTool === 'doze') {
        if (performBuild(selectedTool, cell.x, cell.y)) previewCell = null;
      } else previewCell = { x: cell.x, y: cell.y };
      hoverCell = { x: cell.x, y: cell.y };
      updateGhost();
    } else if (cell && !cell.outside) {
      hoverCell = { x: cell.x, y: cell.y }; previewCell = { x: cell.x, y: cell.y }; updateGhost();
    }
    pointerStart = null;
  });
  canvas.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); pointerStart = null; draggingPaint = false; panning = false; pinch = null; dragRect = null; updateGhost(); });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    cam.zoom = clamp(cam.zoom * (e.deltaY > 0 ? 1.09 : 0.92), 0.35, 1.25);
  }, { passive: false });

  function keyHandler(e) {
    if (e.repeat) return;
    if (e.code === 'Enter' && uiPhase === 'title') startGame();
    else if (e.code === 'Space' && uiPhase !== 'title') { setSpeed(speedMode === 'pause' ? 'normal' : 'pause'); e.preventDefault(); }
    else if (e.code === 'KeyF' && uiPhase !== 'title') cycleSpeed();
    else if (e.code === 'KeyM') { audio.toggleMute(); updateSoundLabel(); }
    else if ((e.code === 'KeyO' || e.code === 'Digit0') && uiPhase !== 'title') cycleOverlay(); // 0 too: after 1-9 the map key reads as the number row's 0
    else if (e.code === 'KeyR' && uiPhase === 'result') restartSame();
    else if (/^Digit[1-9]$/.test(e.code) && uiPhase !== 'title') selectTool(TOOL_ORDER[Number(e.code.slice(5)) - 1]);
    else if (e.code === 'Escape') { if (!dom.howScreen.classList.contains('hidden')) dom.howScreen.classList.add('hidden'); else if (uiPhase === 'kessan') hideKessan(); }
  }
  addEventListener('keydown', keyHandler);

  function updateSoundLabel() {
    dom.soundLabel.textContent = audio.muted ? '音 なし' : '音 あり';
    const waves = document.getElementById('soundWaves');
    if (waves) waves.style.opacity = audio.muted ? '0.18' : '1';
  }
  dom.startBtn.addEventListener('click', startGame);
  dom.howBtn.addEventListener('click', () => { dom.howScreen.classList.remove('hidden'); audio.play('ui_tick'); });
  dom.closeHow.addEventListener('click', () => { dom.howScreen.classList.add('hidden'); audio.play('ui_tick'); });
  dom.soundBtn.addEventListener('click', () => { audio.unlock(); audio.toggleMute(); updateSoundLabel(); });
  for (const [tool, el] of Object.entries(toolButtons)) el.addEventListener('click', () => selectTool(tool));
  dom.taxDown.addEventListener('click', () => changeTax(-1));
  dom.taxUp.addEventListener('click', () => changeTax(1));
  dom.pauseBtn.addEventListener('click', () => setSpeed('pause'));
  dom.normalBtn.addEventListener('click', () => setSpeed('normal'));
  dom.fastBtn.addEventListener('click', () => setSpeed('fast'));
  dom.mapBtn.addEventListener('click', cycleOverlay);
  dom.kessanCard.addEventListener('click', hideKessan);
  function restartSame() { resetRun(seed, false); enterPhase('play'); audio.play('ui_tick'); }
  function restartNew() { resetRun((seed * 48271 + 97) % 2147483646 + 1, false); enterPhase('play'); audio.play('ui_tick'); }
  dom.againBtn.addEventListener('click', restartSame);
  dom.newTownBtn.addEventListener('click', restartNew);

  function frame(now, doRender = true) {
    if (!REC) requestAnimationFrame(frame);
    const rawDt = Math.min(0.06, Math.max(0.001, (now - (lastNow || now)) / 1000 || 1 / 60));
    lastNow = now;
    uiTime += rawDt;
    runTimers();
    updateSimulation(rawDt);
    if (uiPhase !== 'title') updateTicker();
    city.update(game, fx.hitstop > 0 ? rawDt * 0.25 : rawDt, camera);
    fx.update(rawDt);
    updateCamera(rawDt);
    if (doRender) renderFrame(rawDt);
    audio.drive({ popRatio: game.pop / P.goalPop, playing: uiPhase !== 'title' && uiPhase !== 'result' });
    if (quality.auto) {
      quality.acc += rawDt; quality.frames++;
      if (quality.acc >= 2) {
        const avgMs = quality.acc / quality.frames * 1000;
        if (quality.tier === 'high' && avgMs > 18.5) { quality.tier = 'low'; applyQuality(); }
        quality.acc = 0; quality.frames = 0;
      }
    }
  }

  // --- QA API: every state is produced by the real simulation core ---
  function simulateTo(s, policyMaker, target) {
    const g = newGame(s), pol = policyMaker ? policyMaker(s) : null;
    let guard = 0;
    while (!g.over && g.month < target && guard++ < 500) { if (pol) pol(g); coreStep(g); }
    return g;
  }
  function installGame(g, speed = 'pause') {
    game = g; seed = g.seed;
    resultData = null; resultShown = false; qaHoldCards = false;
    dom.kessanCard.classList.add('hidden'); dom.cityStamp.classList.add('hidden'); dom.resultScreen.classList.add('hidden');
    monthAcc = 0; hoverCell = null; previewCell = null; dragRect = null; closeupMode = false; closeupTarget = null; tickerLine = '';
    enterPhase('play'); setOverlay('none'); setSpeed(speed); city.sync(game); updateHud(); updateGhost();
  }
  function densestStreet() { // the densest mixed street: R lvl 3-4 next to a C block
    let best = null, bs = -1;
    for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
      let s = 0;
      for (let yy = y - 2; yy <= y + 2; yy++) for (let xx = x - 2; xx <= x + 2; xx++) {
        const j = idx(xx, yy), t = game.t[j], l = game.lvl[j];
        if (t === T.RES && l >= 3) s += 2; else if (t === T.COM && l >= 2) s += 2.5; else if (t === T.ROAD) s += 0.4; else if (t) s += 0.6;
      }
      if (s > bs) { bs = s; best = { x, y }; }
    }
    return best;
  }
  function findLegalCell(tool = 'road') {
    const ex = game.edgeRoad % W, ey = (game.edgeRoad / W) | 0;
    let best = null, bd = 1e9;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (!legal(game, { type: 'build', tool, x, y })) continue;
      const d = Math.hypot(x - ex - 3, y - ey) + Math.hypot(x - W / 2, y - H / 2) * 0.15;
      if (d < bd) { bd = d; best = { x, y }; }
    }
    return best;
  }
  window.__game = {
    ready: true, renderer: 'webgl2', quality,
    get calls() { return renderer.info.render.calls }, get triangles() { return renderer.info.render.triangles }, get programs() { return renderer.info.programs?.length || 0 },
  };
  window.__env = makeEnv(seed);
  window.__fx = fx;
  window.__tilt = tilt; window.__composer = composer; window.__three = { renderer, scene, camera, cam, blockers };
  window.__qa = {
    setSeed(n) { resetRun(n, false); return observe(game); },
    async setState(name) {
      fx.clearTransients(); dom.howScreen.classList.add('hidden');
      if (name === 'title') { resetRun(initialSeed, true); }
      else if (name === 'play-early') {
        installGame(simulateTo(initialSeed, informed, 3), 'pause');
        selectTool('road');
        hoverCell = findLegalCell('road') || { x: 4, y: 10 }; previewCell = { ...hoverCell }; updateGhost();
      } else if (name === 'play-mid') {
        installGame(simulateTo(initialSeed, informed, 52), 'normal');
        hoverCell = null; updateGhost();
      } else if (name === 'overlay-pollution' || name === 'overlay-landvalue') {
        installGame(simulateTo(initialSeed, informed, 64), 'normal');
        setOverlay(name === 'overlay-pollution' ? 'pollution' : 'landvalue');
      } else if (name === 'kessan') {
        installGame(simulateTo(initialSeed, informed, 36), 'pause');
        qaHoldCards = true; showKessan(true);
      } else if (name === 'city') {
        const g = simulateTo(2, informed, 96);
        installGame(g, 'normal'); showCityMoment(true);
      } else if (name === 'city-full' || name === 'closeup') {
        installGame(playEpisode(2, informed(2)), 'pause');
        resultShown = true; // the full town is a performance/look state, not the result card
        dom.resultScreen.classList.add('hidden'); uiPhase = 'play';
        if (name === 'closeup') { const best = densestStreet(); if (best) { closeupTarget = city.tilePos(best.x, best.y, 0); closeupMode = true; } }
      } else if (name === 'result-win' || name === 'result-loss') {
        const g = name === 'result-win' ? playEpisode(2, informed(2)) : playEpisode(1, randomPolicy(1));
        installGame(g, 'pause'); resultShown = false; showResult();
      }
      updateCamera(1 / 60, true); renderFrame(1 / 60);
      return this.snapshot();
    },
    cellScreen(x, y) { return city.cellScreen(x, y, camera); },
    findLine(tool = 'road', n = 4) { // n free cells in a row near the 県道, for the drag-paint input test
      const ey = (game.edgeRoad / W) | 0;
      for (const dy of [2, -2, 3, -3, 4, -4, 5, -5]) { const y = ey + dy; if (y < 0 || y >= H) continue;
        for (let x = 1; x + n <= W; x++) { let ok = true; for (let k = 0; k < n; k++) if (!legal(game, { type: 'build', tool, x: x + k, y })) { ok = false; break; }
          if (ok) return Array.from({ length: n }, (_, k) => ({ x: x + k, y, ...city.cellScreen(x + k, y, camera) })); } }
      return null;
    },
    build(tool, x, y) { selectTool(tool); return performBuild(tool, x, y); },
    paint(tool, x0, y0, x1, y1) { selectTool(tool); return performPaint(tool, x0, y0, x1, y1); },
    findBuild(tool = 'road') {
      const c = findLegalCell(tool);
      return c ? { ...c, screen: city.cellScreen(c.x, c.y, camera) } : null;
    },
    captureDetailed(step = 8) {
      renderFrame(1 / 60);
      const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const p = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p);
      const out = [];
      for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
        const i = (y * w + x) * 4; out.push(p[i], p[i + 1], p[i + 2]);
      }
      return { width: Math.ceil(w / step), height: Math.ceil(h / step), data: out };
    },
    capturePixels() {
      renderFrame(1 / 60);
      const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const p = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, p);
      const stepN = Math.max(4, Math.floor(w * h / 24000));
      let sum = 0, sq = 0, colored = 0, n = 0;
      for (let pi = 0; pi < w * h; pi += stepN) {
        const i = pi * 4, lum = (p[i] + p[i + 1] + p[i + 2]) / 3; n++;
        sum += lum; sq += lum * lum;
        if (Math.max(p[i], p[i + 1], p[i + 2]) - Math.min(p[i], p[i + 1], p[i + 2]) > 18) colored++;
      }
      const mean = sum / n;
      return { mean, stddev: Math.sqrt(Math.max(0, sq / n - mean * mean)), colored: colored / n, width: w, height: h };
    },
    setPausedForScreenshot(v) { pausedForShot = !!v; },
    hideTextCss() {
      const st = document.createElement('style'); st.id = 'qaHideText';
      st.textContent = '*,*::before,*::after{-webkit-text-fill-color:transparent!important;color:transparent!important}svg text{fill:transparent!important}';
      document.head.appendChild(st); return true;
    },
    unhideTextCss() { document.getElementById('qaHideText')?.remove(); return true; },
    snapshot() {
      return { phase: uiPhase, month: game.month, date: formatDate(), pop: game.pop, funds: game.funds, tax: game.tax, speed: speedMode,
        counts: { placed: game.placed }, selectedTool, hoverCell, previewCell, overlay: overlayName, muted: audio.muted,
        transientCount: fx.transientCount(), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, quality: quality.tier,
        hash: hash(game), result: resultData, cityMonth: game.cityMonth, over: game.over, end: game.end || null };
    },
    metrics() { return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, programs: renderer.info.programs?.length || 0, quality: quality.tier, dpr: renderer.getPixelRatio() }; },
    transientCount() { return fx.transientCount(); },
  };

  // --- deterministic record mode (fixed-step capture; no page-owned rAF while REC) ---
  // Highlight edit of one informed-bot run: the first year in full (roads, plant, zones, the first 決算), the 公害 overlay
  // with the wind arrow, the 地価 overlay, short growth beats, the 市制施行 moment, a push-in on the densest street,
  // the last months and the result. Months outside the ranges are simulated but not filmed (film:false).
  if (REC) {
    const alog = [];
    let vt = 0, filmed = 0, started = false, done = false, resultHold = 0, lastFilm = true, recCityMonth = -1, ranges = [];
    const virtualTimers = [], seams = [], seamInfo = [];
    const realSetTimeout = window.setTimeout.bind(window);
    const keepMonth = (mf) => ranges.some(([a, b]) => mf >= a && mf < b);
    function markSeam(kind) {
      fx.clearTransients();
      seams.push(filmed);
      seamInfo.push({ kind, at: filmed, simT: +vt.toFixed(3), live: fx.transientCount() });
    }
    const cues = [];
    recDirector = (mf) => { for (const c of cues) if (!c.done && mf >= c.at) { c.done = true; c.fn(); } };
    window.__rec = {
      begin() {
        const pre = playEpisode(seed, informed(seed));
        recCityMonth = pre.cityMonth;
        const cm = recCityMonth > 0 ? recCityMonth : 96;
        ranges = [[0, 15], [26, 29.5], [40, 43.5], [52, 54.5], [64, 66.5], [76, 78.5], [cm - 2.5, cm + 4], [100, 106], [116, 118.5], [130, 132.5], [138, P.months + 1]];
        cues.push({ at: 26.3, fn: () => setOverlay('pollution') }, { at: 29.4, fn: () => setOverlay('none') }, { at: 40.3, fn: () => setOverlay('landvalue') }, { at: 43.4, fn: () => setOverlay('none') },
          { at: 99.6, fn: () => { const b = densestStreet(); if (b) { closeupTarget = city.tilePos(b.x, b.y, 0); closeupMode = true; } } },
          { at: 105.6, fn: () => { closeupMode = false; cam.target.set(0, 0, 0); } });
        vt = 0; filmed = 0; lastFilm = true; lastNow = 0;
        window.setTimeout = (fn, ms = 0) => { virtualTimers.push({ at: vt + ms / 1000, fn }); return virtualTimers.length; };
        audio.now = () => filmed / REC;
        audio.log = alog;
        audio.scene('title', true);
        return { ok: true, cityMonth: recCityMonth, ranges };
      },
      start() { started = true; startGame(); setSpeed('fast'); },
      step(render = true) {
        const dtv = 1 / REC;
        vt += dtv;
        const mf = monthFloat();
        let film = started ? keepMonth(mf) : true;
        if (uiPhase === 'result') film = true;
        if (film !== lastFilm) { markSeam(film ? 'in' : 'out'); lastFilm = film; }
        audio.recFilm = film; // one-shots in cut months are not logged (they would pile up on the seam)
        for (const a of document.getAnimations()) { a.pause(); a.currentTime = (a.currentTime || 0) + 1000 * dtv; }
        frame(vt * 1000, render !== false);
        for (let i = 0; i < virtualTimers.length; i++) if (virtualTimers[i].at <= vt) { const f = virtualTimers.splice(i--, 1)[0].fn; f(); }
        if (film) filmed++;
        if (uiPhase === 'result') { resultHold += dtv; if (resultHold > 5) done = true; }
        return { film, filmed, t: +(filmed / REC).toFixed(4), simT: +vt.toFixed(4), state: uiPhase, phase: uiPhase, month: game.month, done, transientCount: fx.transientCount(), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
      },
      get audioLog() { return alog; },
      get done() { return done; },
      seams,
      seamInfo,
      _restoreSetTimeout() { window.setTimeout = realSetTimeout; },
    };
  }
  // Offline mixdown: replay a record-mode audio log through the same audio.js and sound/mix.json (OfflineAudioContext).
  window.__mixdown = async (log, seconds) => {
    const wav = await renderOffline(log, seconds);
    let bin = ''; const u8 = new Uint8Array(wav);
    for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return btoa(bin);
  };

  resetRun(seed, true);
  const wanted = qs.get('state');
  if (wanted) await window.__qa.setState(wanted);
  if (!REC) requestAnimationFrame(frame);
}
boot().catch(fail);
