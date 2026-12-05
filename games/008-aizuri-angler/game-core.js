// game-core.js — 「藍摺り夕釣り」の決定論コア。DOM・three.js に依存しない。
// 1セッション = 実時間180秒 = 16:30→19:00（ゲーム内150分）。
export const SESSION_SECONDS = 180;
export const START_MINUTES = 16 * 60 + 30;
export const END_MINUTES = 19 * 60;
export const MINUTES_PER_SECOND = (END_MINUTES - START_MINUTES) / SESSION_SECONDS;
export const DUSK_START = 17 * 60 + 35;
export const DUSK_END = 18 * 60 + 20;

export const RULES = {
  aimRate: 1.45,
  chargeRate: 1 / 1.05,
  minPower: 0.16,
  castMin: 0.68,
  castSpan: 0.34,
  nearDist: 6.2,
  strikeEasy: 0.9,
  strikeRare: 0.6,
  firstMinuteBonus: 0.25,
  dangerLine: 0.82,
  slackLine: 0.18,
  okLow: 0.34,
  okHigh: 0.74,
  reelTension: 0.43,
  releaseTension: 0.31,
  reelRate: 3.0,
  lineOutRate: 1.25,
  noticeTime: 1.05,
  caughtTime: 2.15,
};

export const SPECIES = [
  { id: 'haze', name: 'ハゼ', rare: false, duskOnly: false, behavior: 'steady', power: 0.48, stamina: 30, min: 8, max: 16, points: 30, weight: 34, shadow: 'small', window: 0.95, flavor: '湾の底を這う小さな本命。' },
  { id: 'kiss', name: 'シロギス', rare: false, duskOnly: false, behavior: 'steady', power: 0.56, stamina: 38, min: 15, max: 25, points: 55, weight: 24, shadow: 'small', window: 0.9, flavor: '砂地を泳ぐ、白銀の細身。' },
  { id: 'aji', name: 'アジ', rare: false, duskOnly: false, behavior: 'dart', power: 0.68, stamina: 48, min: 18, max: 32, points: 75, weight: 20, shadow: 'medium', window: 0.86, flavor: '群れで回る、夕餉の魚。' },
  { id: 'mebaru', name: 'メバル', rare: false, duskOnly: false, duskBias: 3.4, behavior: 'steady', power: 0.74, stamina: 56, min: 16, max: 28, points: 95, weight: 13, shadow: 'medium', window: 0.84, flavor: '薄暮に目が利く、岩場の住人。' },
  { id: 'kurodai', name: 'クロダイ', rare: false, duskOnly: false, duskBias: 1.7, behavior: 'shake', power: 0.98, stamina: 78, min: 30, max: 55, points: 150, weight: 9, shadow: 'large', window: 0.78, flavor: '黒い影は強く、首を振る。' },
  { id: 'suzuki', name: 'スズキ', rare: true, duskOnly: true, behavior: 'dive', power: 1.16, stamina: 96, min: 50, max: 80, points: 260, weight: 8.0, shadow: 'large', window: 0.62, flavor: '夕マヅメだけに起つ、湾の主。' },
  { id: 'oosuzuki', name: '大スズキ（ランカー）', rare: true, duskOnly: true, veryRare: true, behavior: 'dive', power: 1.38, stamina: 126, min: 75, max: 96, points: 520, weight: 1.6, shadow: 'large', window: 0.56, flavor: '時合に一度、大きな時化のような魚。' },
];
export const speciesById = Object.fromEntries(SPECIES.map(s => [s.id, s]));

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function lerp(a, b, t) { return a + (b - a) * t; }
function emit(g, type, data = {}) { g.events.push({ type, ...data }); }

export function timeMinutes(g) { return START_MINUTES + g.clock * MINUTES_PER_SECOND; }
export function timeText(g) {
  const m = Math.floor(timeMinutes(g));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
export function isDusk(g) { const m = timeMinutes(g); return m >= DUSK_START && m <= DUSK_END; }
export function dusk01(g) {
  const m = timeMinutes(g);
  if (m < DUSK_START - 18 || m > DUSK_END + 20) return 0;
  const up = clamp((m - (DUSK_START - 18)) / 18, 0, 1);
  const down = clamp(((DUSK_END + 20) - m) / 20, 0, 1);
  return Math.min(up, down);
}

function makeShadows(rand) {
  const out = [];
  for (let i = 0; i < 12; i++) {
    const large = i >= 8;
    out.push({
      id: i,
      x: -18 + rand() * 36,
      z: 9 + rand() * 30,
      kind: large ? 'large' : (i % 3 === 0 ? 'medium' : 'small'),
      vx: (rand() - 0.5) * 0.34,
      vz: (rand() - 0.5) * 0.12,
      phase: rand() * Math.PI * 2,
      active: !(large && i >= 10), // 大きな魚影の一部は夕マヅメに現れる
      rareShadow: i >= 10,
      cooldown: 0,
    });
  }
  return out;
}

export function createGame(seed = 1) {
  const rand = mulberry32(seed || 1);
  const g = {
    seed, rand, clock: 0, phase: 'title', events: [],
    aim: 0, power: 0, charging: false, needRelease: false,
    castT: 0, castDur: 0, float: { x: 0, z: 0 }, castFrom: { x: 0, z: 2.5 }, castTo: { x: 0, z: 20 },
    wait: null, bite: null, fight: null, noticeT: 0, noticeReason: '', caughtT: 0,
    catches: [], escaped: 0, emptyStrikes: 0, baitLost: 0, lineBreaks: 0, bara: 0,
    shadows: makeShadows(rand), casts: 0, lastCatch: null, points: 0,
    prevAction: false, over: false, result: null,
  };
  return g;
}

function nearestShadow(g, x, z) {
  let best = null, bd = Infinity;
  for (const s of g.shadows) {
    if (!s.active) continue;
    if (s.rareShadow && !isDusk(g)) continue;
    const d = Math.hypot(s.x - x, s.z - z);
    if (d < bd) { bd = d; best = s; }
  }
  return { shadow: best, dist: bd };
}

function chooseSpecies(g, near) {
  const dusk = isDusk(g);
  const nearKind = near.shadow && near.dist < RULES.nearDist ? near.shadow.kind : null;
  let total = 0;
  const rows = [];
  for (const sp of SPECIES) {
    if (sp.duskOnly && !dusk) continue;
    let w = sp.weight;
    if (!sp.duskOnly && dusk && sp.duskBias) w *= sp.duskBias;
    if (nearKind) {
      if (sp.shadow === nearKind) w *= 2.3;
      else if (sp.shadow === 'small' && nearKind === 'large') w *= 0.25;
      else if (sp.shadow === 'large' && nearKind === 'small') w *= 0.15;
    }
    if (sp.rare) {
      let rareNear = false;
      for (const sh of g.shadows) {
        if (sh.active && sh.rareShadow && Math.hypot(sh.x - g.float.x, sh.z - g.float.z) < RULES.nearDist + 1.8) rareNear = true;
      }
      if (!rareNear) w *= 0.16;
      else w *= 2.4;
      if (near.dist > RULES.nearDist) w *= 0.45;
    }
    rows.push([sp, w]); total += w;
  }
  let r = g.rand() * total;
  for (const [sp, w] of rows) { r -= w; if (r <= 0) return sp; }
  return rows[rows.length - 1][0];
}

function enterAim(g) {
  g.phase = 'aim'; g.power = 0; g.charging = false; g.needRelease = true;
  g.wait = null; g.bite = null; g.fight = null;
  emit(g, 'aim');
}
function startCast(g) {
  const power = Math.max(RULES.minPower, g.power);
  const dist = 8 + power * 29;
  const x = clamp(g.aim * 15 * (0.55 + power * 0.45), -19, 19);
  g.castFrom.x = 0; g.castFrom.z = 2.4;
  g.castTo.x = x; g.castTo.z = dist;
  g.float.x = x; g.float.z = dist;
  g.castT = 0; g.castDur = RULES.castMin + power * RULES.castSpan;
  g.phase = 'cast'; g.charging = false; g.casts++;
  emit(g, 'cast', { power, x, z: dist });
}
function finishCast(g) {
  const near = nearestShadow(g, g.float.x, g.float.z);
  const closeness = clamp(1 - near.dist / 15, 0, 1);
  const dusk = isDusk(g);
  let biteAt = 3.1 + g.rand() * 5.8 - closeness * 2.35 - (dusk ? 0.65 : 0);
  biteAt = clamp(biteAt, 1.35, 7.6);
  const nibbles = [];
  const nNib = g.rand() < 0.34 ? 0 : g.rand() < 0.72 ? 1 : 2;
  for (let i = 0; i < nNib; i++) nibbles.push(biteAt - (0.65 + i * (0.55 + g.rand() * 0.75)));
  nibbles.sort((a, b) => a - b);
  g.wait = { t: 0, biteAt, nibbles, nextNibble: 0, nibbleUntil: -1, species: null, nearDist: near.dist, rippleSeed: g.rand() * 100 };
  g.phase = 'waiting';
  emit(g, 'splash', { x: g.float.x, z: g.float.z, power: 1 });
  emit(g, 'wait', { near: near.dist < RULES.nearDist, dist: near.dist });
}
function enterBite(g) {
  const near = nearestShadow(g, g.float.x, g.float.z);
  const sp = chooseSpecies(g, near); // アタリが起きた瞬間の時刻で選ぶ（時合限定を厳密にする）
  g.wait.species = sp;
  const early = g.clock < 60 ? RULES.firstMinuteBonus : 0;
  g.bite = { species: sp, t: 0, window: sp.window + early, biteMinutes: timeMinutes(g) };
  g.phase = 'bite';
  emit(g, 'bite', { species: sp.id, rare: sp.rare, window: g.bite.window });
}
function notice(g, reason, type) {
  g.phase = 'notice'; g.noticeT = RULES.noticeTime; g.noticeReason = reason;
  emit(g, type, { reason });
}
function emptyStrike(g) {
  g.emptyStrikes++;
  for (const s of g.shadows) {
    if (s.active && Math.hypot(s.x - g.float.x, s.z - g.float.z) < 10) {
      s.active = false; s.cooldown = 7 + g.rand() * 8; s.dart = 1;
    }
  }
  notice(g, '空アワセ', 'emptyStrike');
}
function baitTaken(g) { g.baitLost++; notice(g, 'エサを取られた', 'baitLost'); }
function lineBreak(g) { g.lineBreaks++; notice(g, '糸切れ', 'lineBreak'); }
function barashi(g) { g.bara++; notice(g, 'バラした', 'barashi'); }

function behaviorPull(sp, t, randPhase) {
  if (sp.behavior === 'steady') return sp.power * (0.66 + 0.18 * Math.sin(t * 1.7 + randPhase));
  if (sp.behavior === 'dart') {
    const burst = Math.max(0, Math.sin(t * 2.8 + randPhase)) ** 3;
    return sp.power * (0.42 + 0.75 * burst);
  }
  if (sp.behavior === 'shake') return sp.power * (0.55 + 0.32 * Math.sin(t * 8.5 + randPhase) ** 2 + 0.16 * Math.sin(t * 1.1));
  // dive: deep steady pull with a jump-like slackening beat
  const jump = Math.max(0, Math.sin(t * 1.45 + randPhase)) ** 8;
  return sp.power * (0.78 - 0.34 * jump + 0.18 * Math.sin(t * 0.9));
}
function enterFight(g, sp, biteMinutes = timeMinutes(g)) {
  const dist = Math.max(9, g.float.z * 0.72 + 4 + g.rand() * 3);
  g.fight = {
    species: sp, biteMinutes, t: 0, tension: 0.38, line: dist, startLine: dist,
    stamina: sp.stamina, maxStamina: sp.stamina, dangerT: 0, slackT: 0,
    runDir: g.rand() < 0.5 ? -1 : 1, runT: 0, randPhase: g.rand() * Math.PI * 2,
    shake: 0, rodHelp: 0,
  };
  g.phase = 'fight';
  emit(g, 'hook', { species: sp.id, rare: sp.rare });
}
function catchFish(g) {
  const f = g.fight, sp = f.species;
  const q = g.rand();
  const size = +(sp.min + (sp.max - sp.min) * (0.18 + 0.72 * q)).toFixed(1);
  const sizeBonus = Math.round((size - sp.min) / Math.max(1, sp.max - sp.min) * sp.points * 0.35);
  const pts = sp.points + sizeBonus;
  const rec = { species: sp.id, name: sp.name, size, points: pts, time: timeText(g), biteMinutes: f.biteMinutes, rare: sp.rare, flavor: sp.flavor };
  g.catches.push(rec); g.points += pts; g.lastCatch = rec;
  g.phase = 'caught'; g.caughtT = RULES.caughtTime; g.fight = null;
  emit(g, 'caught', rec);
}
function endSession(g) {
  if (g.over) return;
  g.over = true; g.phase = 'result';
  const n = g.catches.length;
  const maxSize = g.catches.reduce((a, c) => Math.max(a, c.size), 0);
  const rares = g.catches.filter(c => c.rare).length;
  const tsuNuke = n >= 10;
  const points = g.points + (tsuNuke ? 300 : 0);
  const rank = n === 0 ? 'ボウズ' : points >= 1250 ? '達人' : points >= 850 ? '名人' : points >= 420 ? '釣り人' : '見習い';
  g.result = { count: n, points, basePoints: g.points, maxSize, rares, tsuNuke, rank, catches: g.catches.slice() };
  emit(g, 'result', g.result);
}

export function step(g, input = {}, dt = 1 / 60) {
  if (g.over) { g.prevAction = !!input.action; return g; }
  dt = Math.min(0.05, Math.max(0, dt || 0));
  const pressed = !!input.action && !g.prevAction;
  const released = !input.action && g.prevAction;
  const steer = clamp(input.steer || 0, -1, 1);
  if (g.phase !== 'title') g.clock += dt;

  // fish shadows drift slowly; scared shadows return later at another place
  for (const s of g.shadows) {
    if (!s.active) {
      s.cooldown -= dt;
      if (s.cooldown <= 0) {
        s.active = true; s.dart = 0; s.x = -18 + g.rand() * 36; s.z = 9 + g.rand() * 30;
      }
      continue;
    }
    if (s.rareShadow && !isDusk(g)) continue;
    s.phase += dt;
    s.x += (s.vx + Math.sin(s.phase * 0.7) * 0.05) * dt;
    s.z += s.vz * dt;
    if (s.x < -20 || s.x > 20) s.vx *= -1;
    if (s.z < 8 || s.z > 40) s.vz *= -1;
  }

  if (g.clock >= SESSION_SECONDS) { endSession(g); g.prevAction = !!input.action; return g; }

  switch (g.phase) {
    case 'title':
      if (pressed) { enterAim(g); emit(g, 'start'); }
      break;
    case 'aim': {
      g.aim = clamp(g.aim + steer * RULES.aimRate * dt, -1, 1);
      if (g.needRelease) {
        if (!input.action) g.needRelease = false;
      } else if (pressed) {
        g.charging = true; g.power = RULES.minPower; emit(g, 'charge');
      }
      if (g.charging && input.action) g.power = clamp(g.power + RULES.chargeRate * dt, RULES.minPower, 1);
      if (g.charging && released) startCast(g);
      break;
    }
    case 'cast':
      g.castT += dt;
      if (g.castT >= g.castDur) finishCast(g);
      break;
    case 'waiting': {
      const w = g.wait; w.t += dt;
      while (w.nextNibble < w.nibbles.length && w.t >= w.nibbles[w.nextNibble]) {
        w.nibbleUntil = w.t + 0.36; w.nextNibble++;
        emit(g, 'nibble', { index: w.nextNibble });
      }
      if (pressed) { emptyStrike(g); break; }
      if (w.t >= w.biteAt) enterBite(g);
      break;
    }
    case 'bite': {
      const b = g.bite; b.t += dt;
      if (pressed) enterFight(g, b.species, b.biteMinutes);
      else if (b.t >= b.window) baitTaken(g);
      break;
    }
    case 'fight': {
      const f = g.fight, sp = f.species;
      f.t += dt; f.runT += dt;
      if (f.runT > 1.0 + 0.7 * Math.abs(Math.sin(f.randPhase))) {
        f.runT = 0;
        if (g.rand() < (sp.behavior === 'dart' ? 0.72 : 0.34)) f.runDir *= -1;
      }
      const rawPull = Math.max(0.12, behaviorPull(sp, f.t, f.randPhase));
      const against = steer !== 0 && Math.sign(steer) === -f.runDir;
      f.rodHelp = against ? 1 : 0;
      const pull = rawPull * (against ? 0.76 : 1);
      const reeling = !!input.action;
      if (reeling) f.tension += (RULES.reelTension + pull * 0.23) * dt;
      else f.tension -= RULES.releaseTension * dt;
      f.tension += (pull - 0.55) * 0.18 * dt;
      f.tension = clamp(f.tension, 0, 1);

      const ok = f.tension >= RULES.okLow && f.tension <= RULES.okHigh;
      const exhausted = f.stamina <= 0;
      if (reeling) {
        let rate = RULES.reelRate * (ok ? 1 : f.tension > RULES.okHigh ? 0.34 : 0.58);
        if (exhausted) rate *= 1.45;
        f.line -= rate * dt;
      } else {
        const out = Math.max(0, pull - f.tension * 0.75) * RULES.lineOutRate;
        f.line += out * dt;
      }
      f.line = clamp(f.line, 0, 46);
      if (ok) f.stamina -= (4.3 + pull * 4.2 + (against ? 1.5 : 0)) * dt;
      else if (f.tension < RULES.okLow) f.stamina -= 0.7 * dt;
      else f.stamina -= 1.1 * dt;
      f.stamina = Math.max(0, f.stamina);

      if (f.tension >= RULES.dangerLine) f.dangerT += dt; else f.dangerT = Math.max(0, f.dangerT - dt * 1.8);
      if (f.tension <= RULES.slackLine) f.slackT += dt; else f.slackT = Math.max(0, f.slackT - dt * 1.35);
      const dangerLimit = sp.rare ? 0.9 : 1.12;
      const slackLimit = sp.rare ? 1.55 : 1.8;
      if (f.dangerT >= dangerLimit) { lineBreak(g); break; }
      if (f.slackT >= slackLimit) { barashi(g); break; }
      if (f.stamina <= 0 && f.line <= 1.1) catchFish(g);
      break;
    }
    case 'notice':
      g.noticeT -= dt;
      if (g.noticeT <= 0) enterAim(g);
      break;
    case 'caught':
      g.caughtT -= dt;
      if (g.caughtT <= 0) enterAim(g);
      break;
  }
  g.prevAction = !!input.action;
  return g;
}

export function drainEvents(g) { const e = g.events; g.events = []; return e; }

export function snapshot(g) {
  return {
    phase: g.phase,
    time: timeText(g),
    minutes: +timeMinutes(g).toFixed(2),
    dusk: isDusk(g),
    aim: +g.aim.toFixed(3), power: +g.power.toFixed(3),
    tension: g.fight ? +g.fight.tension.toFixed(3) : null,
    line: g.fight ? +g.fight.line.toFixed(2) : null,
    stamina: g.fight ? +g.fight.stamina.toFixed(2) : null,
    fish: g.fight?.species?.id || g.bite?.species?.id || g.wait?.species?.id || null,
    catches: g.catches.length,
    points: g.points,
    emptyStrikes: g.emptyStrikes,
    baitLost: g.baitLost,
    lineBreaks: g.lineBreaks,
    bara: g.bara,
    noticeReason: g.phase === 'notice' ? g.noticeReason : '',
    muted: undefined,
  };
}

// QA用の状態設置。表示だけを偽装するのではなく、通常の遷移関数を通して各局面を作る。
export function installState(g, name) {
  g.events = [];
  if (name === 'title') { g.phase = 'title'; g.clock = 0; return { state: name }; }
  if (g.phase === 'title' || g.phase === 'result') { g.phase = 'aim'; g.needRelease = false; }
  const resetToAim = () => { g.phase = 'aim'; g.power = 0.55; g.aim = 0.1; g.charging = false; g.needRelease = false; };
  const makeWaiting = () => {
    resetToAim(); startCast(g); g.castT = g.castDur; finishCast(g);
    return g;
  };
  switch (name) {
    case 'cast-aim':
      resetToAim(); g.charging = true; g.power = 0.55; break;
    case 'waiting':
      makeWaiting(); break;
    case 'nibble': {
      makeWaiting();
      g.wait.nibbles = [0.04]; g.wait.biteAt = 3.8; g.wait.nextNibble = 0; g.wait.t = 0;
      step(g, {}, 0.1);
      break;
    }
    case 'bite': {
      makeWaiting(); g.wait.t = g.wait.biteAt; enterBite(g); g.bite.t = 0.08;
      break;
    }
    case 'fight': {
      makeWaiting(); enterFight(g, speciesById.kurodai); g.fight.tension = 0.58; g.fight.line = 19; g.fight.stamina = 48;
      break;
    }
    case 'linebreak': {
      makeWaiting(); enterFight(g, speciesById.kurodai); g.fight.tension = 0.95; g.fight.dangerT = 1.1;
      step(g, { action: true }, 0.12);
      break;
    }
    case 'caught': {
      makeWaiting(); enterFight(g, speciesById.aji); g.fight.stamina = 0; g.fight.line = 0.8;
      step(g, { action: true }, 0.05); g.caughtT = RULES.caughtTime;
      break;
    }
    case 'night': {
      g.clock = (18 * 60 + 52 - START_MINUTES) / MINUTES_PER_SECOND;
      makeWaiting();
      g.clock = (18 * 60 + 52 - START_MINUTES) / MINUTES_PER_SECOND;
      g.events = [];
      break;
    }
    case 'dusk': {
      g.clock = (17 * 60 + 50 - START_MINUTES) / MINUTES_PER_SECOND;
      makeWaiting();
      g.clock = (17 * 60 + 50 - START_MINUTES) / MINUTES_PER_SECOND;
      g.events = [];
      break;
    }
    case 'result': {
      g.catches = [
        { species: 'haze', name: 'ハゼ', size: 13.8, points: 35, time: '16:48', rare: false, flavor: speciesById.haze.flavor },
        { species: 'aji', name: 'アジ', size: 26.4, points: 91, time: '17:12', rare: false, flavor: speciesById.aji.flavor },
        { species: 'suzuki', name: 'スズキ', size: 63.5, points: 324, time: '17:53', rare: true, flavor: speciesById.suzuki.flavor },
      ];
      g.points = g.catches.reduce((a, c) => a + c.points, 0);
      g.clock = SESSION_SECONDS; endSession(g);
      break;
    }
    default: throw new Error('unknown QA state: ' + name);
  }
  return { state: name };
}

// --- bots for playtest.mjs ---
function pressPulse(bot, g) {
  // one-frame press pulses are represented by alternating held/released frames
  bot.pulse = !bot.pulse;
  return bot.pulse;
}
export function makeCompetentBot() {
  const mem = { pulse: false, castPower: 0.55, fightHold: true };
  return function competentInput(g) {
    if (g.phase === 'title') return { action: pressPulse(mem, g) };
    if (g.phase === 'aim') {
      if (g.needRelease) return { action: false };
      let target = null, bd = Infinity;
      for (const s of g.shadows) {
        if (!s.active || (s.rareShadow && !isDusk(g))) continue;
        // 魚影は画面に見えている情報なので、上手いbotは夕マヅメの大物影を優先する。
        const kindScore = s.rareShadow ? -24 : s.kind === 'large' ? -9 : s.kind === 'medium' ? -4 : 0;
        const score = kindScore + Math.abs(s.z - 23) * 0.35 + Math.abs(s.x) * 0.18;
        if (score < bd) { bd = score; target = s; }
      }
      const desiredPower = target ? clamp((target.z - 8) / 29, 0.22, 0.95) : 0.55;
      const desiredAim = target ? clamp(target.x / (15 * (0.55 + desiredPower * 0.45)), -1, 1) : 0;
      const steer = clamp((desiredAim - g.aim) * 5, -1, 1);
      mem.castPower = desiredPower;
      if (!g.charging && !mem.casting) { mem.casting = true; return { action: true, steer }; }
      if (g.charging && g.power >= desiredPower) { mem.casting = false; return { action: false, steer }; }
      return { action: !!mem.casting, steer };
    }
    if (g.phase === 'bite') return { action: true };
    if (g.phase === 'fight') {
      const f = g.fight;
      if (!f) return {};
      if (f.tension > 0.73) mem.fightHold = false;
      else if (f.tension < 0.49 || (f.stamina <= 0 && f.tension < 0.68)) mem.fightHold = true;
      return { action: mem.fightHold, steer: -f.runDir };
    }
    return { action: false };
  };
}
export function makeNoviceBot() {
  const comp = makeCompetentBot();
  const mem = { fightHold: true };
  return function noviceInput(g) {
    if (g.phase === 'bite') return { action: !!(g.bite && g.bite.t >= 0.45) };
    if (g.phase === 'fight') {
      const f = g.fight;
      if (!f) return {};
      if (f.tension > 0.73) mem.fightHold = false;
      else if (f.tension < 0.49 || (f.stamina <= 0 && f.tension < 0.68)) mem.fightHold = true;
      return { action: mem.fightHold, steer: 0 };
    }
    return comp(g);
  };
}
export function makeRandomBot(seed = 99) {
  const rand = mulberry32(seed);
  return function randomInput(g) {
    if (g.phase === 'title' || g.phase === 'aim') return { action: rand() < 0.08, steer: rand() * 2 - 1 };
    if (g.phase === 'bite' || g.phase === 'waiting') return { action: rand() < 0.025 };
    if (g.phase === 'fight') return { action: rand() < 0.5, steer: rand() < 0.5 ? -1 : 1 };
    return { action: rand() < 0.02 };
  };
}
export function makeNibbleStrikeBot() {
  const comp = makeCompetentBot();
  return function nibbleStrikeInput(g) {
    if (g.phase === 'waiting') {
      const w = g.wait;
      if (w && (w.t <= w.nibbleUntil || w.t >= w.biteAt - 0.04)) return { action: true };
      return { action: false };
    }
    return comp(g);
  };
}
