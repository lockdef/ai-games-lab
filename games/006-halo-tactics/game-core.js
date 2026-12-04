// game-core.js — deterministic rules for 「ハロー・タクティクス」 (fixed 60 Hz, no DOM, no three.js).
// Design sources (README / knowledge/design/cover-shooter-ex-cost.md):
//  * BA battle loop, re-thought for one player: units fight from cover, the player's only lever is WHEN to spend a
//    time-regenerating Cost on EX skills (bluearchive.wiki "Combat basics" §Cost; kamigame バトルシステム).
//  * cover reduces damage instead of blocking it (wiki: cover effectiveness 0–75 %), we use 75 % at the barricade.
//  * Sakurai (knowledge/design/sakurai-principles-applied.md): risk and reward side by side — staying out until the
//    last moment of an enemy's telegraph and ducking then = JUST GUARD (0 damage, +1 Cost, enemy staggers);
//    every enemy is one phrase; "あと○体" is always shown; R = instant retry.
export const TICK = 1 / 60;
export const ROUND_TIME = 180;
export const SLOTS = [-4.2, 0, 4.2];       // three barricades
export const COVER_Z = -1.3;
export const RULES = {
  hp: 100, mag: 12, fireCd: 0.16, dmg: 4, reload: 0.9, peekTime: 0.1, dashTime: 0.24,
  costMax: 10, costStart: 3, costRegen: 1 / 2.1, justWindow: 0.28, coverTake: 0.25, cutin: 0.55,
  waveHeal: 12, waveBreak: 1.6,
};
export const EX = [
  { key: '1', id: 'burst', name: 'ハロー・バースト', cost: 3, desc: '一番密集した所に爆発。盾を壊す。3体以上で+1' },
  { key: '2', id: 'guard', name: 'ハロー・ガード', cost: 4, desc: '5秒間ノーダメージ＆弾を跳ね返す' },
  { key: '3', id: 'strike', name: 'スカイ・ハロー', cost: 6, desc: '全体に光の柱。大ダメージ＋スタン' },
];
// one phrase per enemy (Sakurai: 敵は一言で言えるように)
export const ENEMY = {
  trooper: { hp: 44, speed: 3.2, dmg: 12, tele: 0.75, idle: [1.3, 2.3], stopZ: [-11.5, -7.5], phrase: 'まるロボ — 赤い線が出たら撃ってくる' },
  drone:   { hp: 26, speed: 4.2, dmg: 10, tele: 1.05, idle: [1.6, 2.4], stopZ: [-10.5, -7], fly: true, phrase: 'ハチドローン — 上から撃つ。遮蔽が効かない、横に避けろ' },
  shield:  { hp: 90, speed: 1.5, dmg: 16, tele: 1.0, idle: [2.2, 3.0], stopZ: [-7, -5.6], armor: 0.3, phrase: 'タテロボ — 正面は硬い。バーストで崩せ' },
  boss:    { hp: 900, speed: 1.2, dmg: 22, tele: 1.25, idle: [2.6, 3.2], stopZ: [-13, -13], armor: 1, phrase: 'ビッグまるロボ — 2列なぎ払い。空いてる遮蔽へ' },
};
export const WAVES = [
  ['trooper', 'trooper', 'trooper', 'trooper'],
  ['trooper', 'drone', 'trooper', 'trooper', 'drone', 'trooper'],
  ['shield', 'trooper', 'trooper', 'shield', 'trooper', 'drone', 'trooper'],
  ['drone', 'shield', 'trooper', 'drone', 'trooper', 'shield', 'drone', 'trooper', 'trooper'],
  ['boss', 'trooper', 'trooper', 'drone'],
];

function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function createGame(seed = 1) {
  return {
    seed, rand: rng(seed), t: 0, timeLeft: ROUND_TIME, over: false, won: false, events: [],
    player: { slot: 1, x: SLOTS[1], dashT: 0, dashFrom: 1, peek: false, peekT: 0, lastDuck: -9, ammo: RULES.mag, reloadT: 0, fireCd: 0, hp: RULES.hp, shieldT: 0, hurtT: 0, target: -1 },
    cost: RULES.costStart, cutinT: 0, pendingEx: null, strikeT: 0,
    wave: 0, waveQueue: [], spawnT: 0, breakT: 1.0, enemies: [], nextId: 1,
    stats: { kills: 0, just: 0, dodges: 0, hits: 0, shots: 0, ex: 0, dmgTaken: 0, maxCluster: 0 },
    prev: { left: false, right: false, ex: 0 }, score: 0,
  };
}
const emit = (g, type, o = {}) => g.events.push({ type, ...o });
export function drainEvents(g) { const e = g.events; g.events = []; return e; }
export const alive = g => g.enemies.filter(e => e.hp > 0);
export const remaining = g => alive(g).length + g.waveQueue.length;
export const exposed = p => p.peek || p.peekT > 0 || p.dashT > 0;

function spawn(g, type) {
  const d = ENEMY[type], r = g.rand;
  const x = type === 'boss' ? 0 : (r() * 2 - 1) * 7;
  const e = { id: g.nextId++, type, hp: d.hp, maxHp: d.hp, x, z: -25, y: d.fly ? 2.6 : 0,
    tx: type === 'boss' ? 0 : Math.max(-7, Math.min(7, x + (r() * 2 - 1) * 3)), tz: d.stopZ[0] + r() * (d.stopZ[1] - d.stopZ[0]),
    state: 'move', t: 0, aim: 1, aim2: -1, stagger: 0, broken: false, flash: 0, bob: r() * 6 };
  g.enemies.push(e); emit(g, 'spawn', { id: e.id, kind: type });
}

function pickTarget(g) {
  const p = g.player; let best = null, bs = 1e9;
  for (const e of g.enemies) {
    if (e.hp <= 0 || e.z < -18) continue;
    let s = Math.abs(e.x - p.x) * 0.6 + Math.abs(e.z) * 0.25;
    if (e.state === 'tele') s -= 4;                 // shoot whoever is about to fire
    if (e.type === 'drone') s -= 2;
    if (e.id === p.target) s -= 6;                  // a clicked focus target sticks
    if (s < bs) { bs = s; best = e; }
  }
  return best;
}

function damageEnemy(g, e, dmg, src) {
  if (e.hp <= 0) return;
  let d = dmg;
  const armor = ENEMY[e.type].armor;
  if (armor && !e.broken && src === 'gun') d *= armor;
  e.hp -= d; e.flash = 0.12;
  emit(g, 'ehit', { id: e.id, x: e.x, y: e.y, z: e.z, dmg: Math.round(d), src, armored: armor && !e.broken && src === 'gun' && e.type !== 'boss' });
  if (e.hp <= 0) {
    e.hp = 0; e.state = 'dead'; e.t = 0; g.stats.kills++; g.score += e.type === 'boss' ? 3000 : 100;
    g.cost = Math.min(RULES.costMax, g.cost + 0.25);
    emit(g, 'kill', { id: e.id, x: e.x, y: e.y, z: e.z, kind: e.type });
  }
}

function useEx(g, idx) {
  const ex = EX[idx]; if (!ex || g.cost < ex.cost || g.cutinT > 0 || g.over) return false;
  g.cost -= ex.cost; g.cutinT = RULES.cutin; g.pendingEx = idx; g.stats.ex++;
  emit(g, 'ex', { idx, id: ex.id, name: ex.name });
  return true;
}
function resolveEx(g, idx) {
  const id = EX[idx].id, al = alive(g).filter(e => e.z > -18);
  if (id === 'burst') {
    let best = null, bn = -1;
    for (const c of al) { const n = al.filter(o => Math.hypot(o.x - c.x, o.z - c.z) < 3.4).length; if (n > bn) { bn = n; best = c; } }
    const cx = best ? best.x : g.player.x, cz = best ? best.z : -10;
    let n = 0;
    for (const e of al) if (Math.hypot(e.x - cx, e.z - cz) < 3.4) { n++; e.broken = true; e.stagger = 0.8; damageEnemy(g, e, e.type === 'boss' ? 90 : 60, 'ex'); }
    g.stats.maxCluster = Math.max(g.stats.maxCluster, n);
    if (n >= 3) g.cost = Math.min(RULES.costMax, g.cost + 1);   // ギュッとしてパッと: clustering pays back
    emit(g, 'burst', { x: cx, z: cz, n, bonus: n >= 3 });
  } else if (id === 'guard') {
    g.player.shieldT = 5; emit(g, 'guard');
  } else if (id === 'strike') {
    g.strikeT = 0.01; emit(g, 'strikeStart');
    for (const e of al) { e.stagger = 1.6; if (e.state === 'tele') { e.state = 'idle'; e.t = 0; } damageEnemy(g, e, e.type === 'boss' ? 150 : 80, 'ex'); }
    emit(g, 'strike', { ids: al.map(e => e.id) });
  }
}

function enemyFire(g, e) {
  const p = g.player, d = ENEMY[e.type];
  const hitSlot = p.dashT > 0 ? -1 : p.slot;
  const targeted = hitSlot === e.aim || hitSlot === e.aim2;
  emit(g, 'eshot', { id: e.id, x: e.x, y: e.y, z: e.z, aim: e.aim, aim2: e.aim2 });
  if (!targeted) { g.stats.dodges++; emit(g, 'dodge', { id: e.id }); return; }
  if (p.shieldT > 0) { emit(g, 'reflect', { id: e.id }); damageEnemy(g, e, 20, 'reflect'); return; }
  const ignoresCover = !!d.fly;
  const inCover = !exposed(p) && !ignoresCover;
  const just = inCover && g.t - p.lastDuck <= RULES.justWindow;
  if (just) {
    g.stats.just++; g.score += 150; g.cost = Math.min(RULES.costMax, g.cost + 1); e.stagger = 0.7;
    emit(g, 'just', { id: e.id, x: p.x }); return;
  }
  let dmg = d.dmg * (inCover ? RULES.coverTake : 1);
  p.hp -= dmg; p.hurtT = 0.35; g.stats.dmgTaken += dmg;
  emit(g, inCover ? 'guardHit' : 'hurt', { dmg: Math.round(dmg), x: p.x, big: e.type === 'boss' });
  if (p.hp <= 0) { p.hp = 0; finish(g, false); }
}

function finish(g, won) {
  if (g.over) return;
  g.over = true; g.won = won;
  if (won) g.score += Math.round(g.timeLeft) * 20 + Math.round(g.player.hp) * 10;
  emit(g, won ? 'win' : 'lose', { stars: starsFor(g) });
}
export function starsFor(g) {
  return [g.won, g.won && g.player.hp >= RULES.hp * 0.5, g.stats.just >= 5];
}

export function step(g, input = {}) {
  if (g.over) return;
  const p = g.player;
  // edge-triggered inputs
  const left = !!input.left, right = !!input.right, exk = input.ex | 0;
  const pressL = left && !g.prev.left, pressR = right && !g.prev.right, pressEx = exk && exk !== g.prev.ex;
  g.prev.left = left; g.prev.right = right; g.prev.ex = exk;
  if (input.target != null) p.target = input.target;
  if (pressEx) useEx(g, exk - 1);

  // EX cut-in: the battle freezes for a beat (BA pauses on EX), then the skill lands
  if (g.cutinT > 0) {
    g.cutinT -= TICK;
    if (g.cutinT <= 0) { g.cutinT = 0; const i = g.pendingEx; g.pendingEx = null; resolveEx(g, i); }
    return;
  }
  g.t += TICK; g.timeLeft -= TICK;
  if (g.timeLeft <= 0) { g.timeLeft = 0; finish(g, false); return; }
  g.cost = Math.min(RULES.costMax, g.cost + RULES.costRegen * TICK);
  if (g.strikeT > 0) { g.strikeT += TICK; if (g.strikeT > 1.2) g.strikeT = 0; }

  // movement between barricades
  if (p.dashT > 0) { p.dashT -= TICK; const k = 1 - Math.max(0, p.dashT) / RULES.dashTime; p.x = SLOTS[p.dashFrom] + (SLOTS[p.slot] - SLOTS[p.dashFrom]) * (1 - (1 - k) * (1 - k)); if (p.dashT <= 0) { p.dashT = 0; p.x = SLOTS[p.slot]; emit(g, 'arrive', { slot: p.slot }); } }
  else if (pressL || pressR) {
    const ns = Math.max(0, Math.min(2, p.slot + (pressL ? -1 : 1)));
    if (ns !== p.slot) { p.dashFrom = p.slot; p.slot = ns; p.dashT = RULES.dashTime; p.peek = false; p.peekT = 0; emit(g, 'dash', { from: p.dashFrom, to: ns }); }
  }
  // peek (fire held) / duck
  const want = !!input.fire && p.dashT <= 0;
  if (want && !p.peek) { p.peek = true; p.peekT = 0; emit(g, 'peek'); }
  if (!want && p.peek) { p.peek = false; p.lastDuck = g.t; emit(g, 'duck'); }
  if (p.shieldT > 0) { p.shieldT -= TICK; if (p.shieldT <= 0) { p.shieldT = 0; emit(g, 'guardEnd'); } }
  if (p.hurtT > 0) p.hurtT -= TICK;
  p.fireCd -= TICK;
  if (p.peek && p.dashT <= 0) {
    if (p.ammo > 0 && p.fireCd <= 0) {
      const tg = pickTarget(g);
      if (tg) { p.ammo--; p.fireCd = RULES.fireCd; g.stats.shots++; emit(g, 'shoot', { id: tg.id, x: tg.x, y: tg.y, z: tg.z }); damageEnemy(g, tg, RULES.dmg, 'gun'); g.stats.hits++; }
      if (p.ammo === 0) emit(g, 'empty');
    }
  } else if (p.dashT <= 0 && p.ammo < RULES.mag) {
    p.reloadT += TICK;
    if (p.reloadT >= RULES.reload) { p.reloadT = 0; p.ammo = RULES.mag; emit(g, 'reload'); }
  }
  if (p.peek) p.reloadT = 0;

  // waves
  if (!alive(g).length && !g.waveQueue.length) {
    if (g.wave >= WAVES.length) { finish(g, true); return; }
    g.breakT -= TICK;
    if (g.breakT <= 0) {
      if (g.wave > 0) { p.hp = Math.min(RULES.hp, p.hp + RULES.waveHeal); }
      g.waveQueue = WAVES[g.wave].slice(); g.wave++; g.spawnT = 0; g.breakT = RULES.waveBreak;
      emit(g, 'wave', { n: g.wave, total: WAVES.length, boss: WAVES[g.wave - 1].includes('boss') });
    }
  }
  if (g.waveQueue.length) { g.spawnT -= TICK; if (g.spawnT <= 0) { spawn(g, g.waveQueue.shift()); g.spawnT = 1.1; } }
  const boss = g.enemies.find(e => e.type === 'boss' && e.hp > 0);
  if (boss && boss.state !== 'move') { boss.summon = (boss.summon ?? 7) - TICK; if (boss.summon <= 0) { boss.summon = 8; if (alive(g).length < 4) { spawn(g, 'trooper'); if (g.rand() < 0.5) spawn(g, 'drone'); } } }

  // enemies
  for (const e of g.enemies) {
    e.flash = Math.max(0, e.flash - TICK);
    if (e.state === 'dead') { e.t += TICK; continue; }
    const d = ENEMY[e.type];
    if (e.stagger > 0) { e.stagger -= TICK; if (e.state === 'tele') { e.state = 'idle'; e.t = 0; } continue; }
    e.t += TICK;
    if (e.state === 'move') {
      const dx = e.tx - e.x, dz = e.tz - e.z, l = Math.hypot(dx, dz);
      if (l < 0.1) { e.state = 'idle'; e.t = 0; e.wait = d.idle[0] + g.rand() * (d.idle[1] - d.idle[0]) * 0.6; }
      else { const s = Math.min(l, d.speed * TICK); e.x += dx / l * s; e.z += dz / l * s; }
    } else if (e.state === 'idle') {
      if (e.t >= (e.wait ?? 1.5)) {
        // stagger telegraphs so two never land on the same frame
        const busy = g.enemies.some(o => o !== e && o.state === 'tele' && o.tele - o.t < 0.35 && o.tele - o.t > -0.1 && o.hp > 0);
        if (!busy) {
          e.state = 'tele'; e.t = 0; e.tele = d.tele; e.aim = g.player.dashT > 0 ? g.player.slot : g.player.slot; e.aim2 = -1;
          if (e.type === 'boss') { e.aim2 = e.aim === 0 ? 1 : e.aim === 2 ? 1 : (g.rand() < 0.5 ? 0 : 2); }
          emit(g, 'tele', { id: e.id, aim: e.aim, aim2: e.aim2, kind: e.type });
        } else e.t -= 0.3;
      }
    } else if (e.state === 'tele') {
      if (e.t >= e.tele) { enemyFire(g, e); if (g.over) return; e.state = 'idle'; e.t = 0; e.wait = d.idle[0] + g.rand() * (d.idle[1] - d.idle[0]); }
    }
  }
  g.enemies = g.enemies.filter(e => e.state !== 'dead' || e.t < 1.2);
}

// AUTO (BA has an AUTO toggle): the playtest bot doubles as the in-game auto-battle.
export function botInput(g) {
  const p = g.player, al = alive(g);
  const input = { left: false, right: false, fire: true, ex: 0 };
  let threat = null, tl = 9;
  for (const e of al) if (e.state === 'tele') { const rem = e.tele - e.t; if ((e.aim === p.slot || e.aim2 === p.slot) && rem < tl) { tl = rem; threat = e; } }
  if (threat) {
    const d = ENEMY[threat.type];
    if (d.fly || threat.type === 'boss') {
      if (tl < 0.6 && p.dashT <= 0 && p.shieldT <= 0) {
        const free = [0, 1, 2].filter(s => s !== threat.aim && s !== threat.aim2).sort((a, b) => Math.abs(a - p.slot) - Math.abs(b - p.slot))[0];
        if (free != null) { if (free < p.slot) input.left = (g.t * 60 | 0) % 2 === 0; else input.right = (g.t * 60 | 0) % 2 === 0; }
      }
    } else if (tl < 0.2 && p.shieldT <= 0) input.fire = false;   // duck at the last moment = JUST GUARD
  }
  if (p.ammo === 0 || (p.ammo < 4 && !threat)) input.fire = false;
  if (p.ammo === 0 && p.reloadT === 0 && p.peek) input.fire = false;
  const front = al.filter(e => e.z > -18);
  const clusterBest = Math.max(0, ...front.map(c => front.filter(o => Math.hypot(o.x - c.x, o.z - c.z) < 3.4).length));
  const shields = front.some(e => e.type === 'shield' && !e.broken);
  if (g.cutinT <= 0 && (g.t * 60 | 0) % 20 === 0) {
    if (g.cost >= 6 && front.length >= 4) input.ex = 3;
    else if (g.cost >= 3 && (clusterBest >= 3 || shields)) input.ex = 1;
    else if (g.cost >= 7 && front.some(e => e.type === 'boss')) input.ex = 2;
  }
  return input;
}
