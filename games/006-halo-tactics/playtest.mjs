// playtest.mjs — headless rules tests for 「ハロー・タクティクス」 (node playtest.mjs).
import assert from 'node:assert/strict';
import { createGame, step, drainEvents, botInput, RULES, ENEMY, EX, SLOTS, starsFor, remaining } from './game-core.js';

const run = (g, input, frames) => { const ev = []; for (let i = 0; i < frames && !g.over; i++) { step(g, typeof input === 'function' ? input(g) : input); ev.push(...drainEvents(g)); } return ev; };
// a quiet arena with one hand-placed enemy, for unit-style checks
function arena(type, { aimSlot = 1, x = 0, z = -12 } = {}) {
  const g = createGame(5); g.wave = 99; g.breakT = 99; g.waveQueue = [];
  const d = ENEMY[type];
  g.enemies.push({ id: 1, type, hp: d.hp, maxHp: d.hp, x, z, y: d.fly ? 2.6 : 0, tx: x, tz: z, state: 'tele', t: 0, tele: d.tele, aim: aimSlot, aim2: -1, stagger: 0, broken: false, flash: 0, bob: 0 });
  g.player.ammo = 0; // no shooting back unless a test wants it
  return g;
}
const ticks = s => Math.round(s * 60);
let n = 0; const ok = (name) => { n++; console.log('  ✓ ' + name); };

{ // exposed: full damage
  const g = arena('trooper'); run(g, { fire: true }, ticks(ENEMY.trooper.tele) + 2);
  assert.equal(g.player.hp, RULES.hp - ENEMY.trooper.dmg); ok('peeking when the shot lands = full damage');
}
{ // in cover for a while: 25 % damage
  const g = arena('trooper'); const ev = run(g, {}, ticks(ENEMY.trooper.tele) + 2);
  assert.equal(g.player.hp, RULES.hp - ENEMY.trooper.dmg * RULES.coverTake); assert.ok(ev.some(e => e.type === 'guardHit')); ok('cover cuts damage to 25 % (BA cover effectiveness)');
}
{ // JUST GUARD: peek, then duck inside the last 0.28 s
  const g = arena('trooper'); const c0 = g.cost;
  run(g, { fire: true }, ticks(ENEMY.trooper.tele - 0.15));
  const ev = run(g, {}, ticks(0.3));
  assert.ok(ev.some(e => e.type === 'just'), 'just event'); assert.equal(g.player.hp, RULES.hp);
  assert.ok(g.cost >= c0 + 1, 'cost refund'); assert.ok(g.enemies[0].stagger > 0 || g.enemies[0].state === 'idle'); ok('ducking at the last moment = JUST GUARD (0 dmg, +1 Cost)');
}
{ // ducking too early is a normal guard
  const g = arena('trooper'); run(g, { fire: true }, 5); const ev = run(g, {}, ticks(ENEMY.trooper.tele));
  assert.ok(!ev.some(e => e.type === 'just')); assert.ok(ev.some(e => e.type === 'guardHit')); ok('ducking early is only a normal guard');
}
{ // drone ignores cover, a dash dodges
  const g = arena('drone'); run(g, {}, ticks(ENEMY.drone.tele) + 2);
  assert.equal(g.player.hp, RULES.hp - ENEMY.drone.dmg); ok('drones shoot over cover');
  const h = arena('drone'); run(h, {}, ticks(ENEMY.drone.tele - 0.4)); const ev = run(h, { right: true }, ticks(0.6));
  assert.equal(h.player.hp, RULES.hp); assert.ok(ev.some(e => e.type === 'dodge')); assert.equal(h.player.slot, 2); ok('dashing to the next barricade dodges');
}
{ // EX: cost gate, cut-in freezes the battle, burst breaks a shield, guard reflects
  const g = arena('shield'); g.cost = 2; run(g, { ex: 1 }, 1); assert.equal(g.cutinT, 0); assert.equal(g.cost > 2, true); ok('EX needs enough Cost');
  g.cost = 3; g.prev.ex = 0; const t0 = g.t; const ev = run(g, { ex: 1 }, 2);
  assert.ok(ev.some(e => e.type === 'ex')); assert.equal(g.t, t0); ok('EX cut-in pauses the battle');
  run(g, {}, ticks(RULES.cutin) + 1); assert.equal(g.enemies[0].broken, true); assert.ok(g.enemies[0].hp < ENEMY.shield.hp); ok('Halo Burst breaks shields');
  const s = arena('shield'); s.player.ammo = RULES.mag; run(s, { fire: true }, 30); const armoredDmg = ENEMY.shield.hp - s.enemies[0].hp;
  const t = arena('trooper'); t.player.ammo = RULES.mag; run(t, { fire: true }, 30); const plainDmg = ENEMY.trooper.hp - t.enemies[0].hp;
  assert.ok(armoredDmg < plainDmg * 0.5, `shield front armor ${armoredDmg} vs ${plainDmg}`); ok('shield fronts shrug off gunfire');
  const r = arena('trooper'); r.cost = 4; run(r, { ex: 2 }, ticks(RULES.cutin) + 3); const ev2 = run(r, { fire: true }, ticks(ENEMY.trooper.tele) + 2);
  assert.equal(r.player.hp, RULES.hp); assert.ok(ev2.some(e => e.type === 'reflect')); ok('Halo Guard reflects shots');
  assert.equal(EX.length, 3);
}
{ // reload only in cover
  const g = arena('shield'); g.enemies[0].state = 'idle'; g.enemies[0].wait = 99; g.player.ammo = RULES.mag;
  run(g, { fire: true }, 120); assert.equal(g.player.ammo, 0); run(g, { fire: true }, 120); assert.equal(g.player.ammo, 0);
  run(g, {}, ticks(RULES.reload) + 2); assert.equal(g.player.ammo, RULES.mag); ok('magazine empties and refills only in cover');
}
{ // full runs
  const a = createGame(7), b = createGame(7); run(a, botInput, 60 * 200); run(b, botInput, 60 * 200);
  assert.equal(a.score, b.score); assert.equal(a.t, b.t); ok('deterministic for a seed');
  let wins = 0; const times = [];
  for (const seed of [2, 7, 11, 42, 5, 9]) { const g = createGame(seed); run(g, botInput, 60 * 200); if (g.won) { wins++; times.push(g.t); } assert.ok(g.over); }
  assert.ok(wins >= 3, 'AUTO should clear most seeds'); assert.ok(times.every(t => t > 80 && t < 175), 'a clear takes about 1.5–3 min: ' + times.map(t => t.toFixed(0)));
  ok(`AUTO clears ${wins}/6 seeds in ${times.map(t => t.toFixed(0)).join('/')} s (not perfect, like BA's auto)`);
  const idle = createGame(3); run(idle, {}, 60 * 200); assert.equal(idle.won, false); ok('doing nothing loses');
  const hold = createGame(3); run(hold, { fire: true }, 60 * 200); assert.equal(hold.won, false); ok('just holding fire without ducking loses');
  const g = createGame(1); run(g, botInput, 60 * 3); assert.ok(remaining(g) > 0); assert.deepEqual(starsFor(createGame(1)), [false, false, false]); ok('あと○体 counter and stars');
}
console.log(`playtest passed (${n} checks)`);
