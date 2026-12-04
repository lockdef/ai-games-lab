// Deterministic rule tests for game-core.js (no browser). Run: node playtest.mjs
import assert from 'node:assert/strict';
import { createGame, step, drainEvents, botInput, FEEL, RULES, TICK, ROUND_TIME, LEVEL, rankFor, multiplierFor, nextRank } from './game-core.js';

let passed = 0;
const test = (name, fn) => { fn(); passed++; console.log('ok -', name); };
const idle = { mx: 0, mz: 0, jump: false };
const run = (g, inp, n) => { const evs = []; for (let i = 0; i < n; i++) { step(g, inp); evs.push(...drainEvents(g)); } return evs; };
function quiet(seed = 1) { // no hearts / flames near the start; spot far away
  const g = createGame(seed); g.hearts = []; g.flames = []; g.spot = { x: 100, z: 100, life: 999, max: 999, name: 'x' };
  RULES.heartsInField_ = RULES.heartsInField; return g;
}
const noRefill = fn => { const k = RULES.heartsInField; RULES.heartsInField = 0; try { fn(); } finally { RULES.heartsInField = k; } };

test('jump reaches the designed apex (half-step integrator)', () => noRefill(() => {
  const g = quiet(); let top = 0;
  for (let i = 0; i < 90; i++) { step(g, { mx: 0, mz: 0, jump: true }); top = Math.max(top, g.player.y); }
  assert.ok(Math.abs(top - FEEL.jumpHeight) < 0.06, `apex ${top}`);
  assert.equal(g.player.grounded, true, 'landed again');
}));

test('releasing early cuts the jump (variable height)', () => noRefill(() => {
  const g = quiet(); let top = 0;
  step(g, { mx: 0, mz: 0, jump: true }); for (let i = 0; i < 4; i++) step(g, { mx: 0, mz: 0, jump: true });
  for (let i = 0; i < 80; i++) { step(g, idle); top = Math.max(top, g.player.y); }
  assert.ok(top < FEEL.jumpHeight * 0.75, `short hop ${top}`);
}));

test('double jump works once per airtime and re-arms on landing', () => noRefill(() => {
  const g = quiet();
  const evs = [];
  evs.push(...run(g, { mx: 0, mz: 0, jump: true }, 15));
  evs.push(...run(g, idle, 2));
  evs.push(...run(g, { mx: 0, mz: 0, jump: true }, 3));   // second press -> double jump
  evs.push(...run(g, idle, 2));
  evs.push(...run(g, { mx: 0, mz: 0, jump: true }, 3));   // third press -> nothing
  assert.equal(evs.filter(e => e.type === 'jump').length, 1);
  assert.equal(evs.filter(e => e.type === 'djump').length, 1);
  run(g, idle, 120);
  assert.equal(g.player.grounded, true); assert.equal(g.player.airJumps, 1);
}));

test('jump buffer: a press just before landing still jumps', () => noRefill(() => {
  const g = quiet(); run(g, { mx: 0, mz: 0, jump: true }, 2); run(g, idle, 2); run(g, { mx: 0, mz: 0, jump: true }, 2); run(g, idle, 1); // used double jump
  let n = 0; while (!(g.player.vy < 0 && g.player.y < 0.25) && n++ < 200) step(g, idle);
  const evs = run(g, { mx: 0, mz: 0, jump: true }, 12);
  assert.ok(evs.some(e => e.type === 'jump'), 'buffered jump fired after landing');
}));

test('coyote time: jump allowed shortly after walking off a platform', () => noRefill(() => {
  const g = quiet(); const bed = LEVEL.solids.find(s => s.name === 'bed-a');
  Object.assign(g.player, { x: bed.x, z: bed.z, y: bed.h, vx: 0, vz: 0, vy: 0, grounded: true });
  const dir = { mx: 1, mz: 0, jump: false }; let n = 0;
  while (g.player.grounded && n++ < 200) step(g, dir);
  assert.ok(!g.player.grounded, 'walked off');
  run(g, dir, 3); // ~50 ms after leaving
  const evs = run(g, { mx: 1, mz: 0, jump: true }, 1);
  assert.ok(evs.some(e => e.type === 'jump'), 'coyote jump');
}));

test('acceleration reaches top speed in about 0.1 s and walls block', () => noRefill(() => {
  const g = quiet(); g.player.x = 0; g.player.z = 8;
  run(g, { mx: 0, mz: -1, jump: false }, 7);
  assert.ok(Math.abs(Math.hypot(g.player.vx, g.player.vz) - FEEL.topSpeed) < 0.05);
  run(g, { mx: 0, mz: -1, jump: false }, 120); // into the fountain rim side
  const d = Math.hypot(g.player.x, g.player.z);
  assert.ok(d >= LEVEL.solids[0].r + 0.3 - 1e-6 || g.player.y >= LEVEL.solids[0].h - 0.1, 'did not tunnel into the fountain');
}));

test('picking up hearts fills the draft; posting converts with the multiplier', () => noRefill(() => {
  const g = quiet();
  g.hearts.push({ id: 1, kind: 'low', x: 0, y: 0.75, z: 6, life: Infinity, phase: 0 }, { id: 2, kind: 'gold', x: 0, y: 0.75, z: 6, life: Infinity, phase: 0 });
  const e1 = run(g, idle, 1);
  assert.equal(g.player.stock, 11); assert.equal(e1.filter(e => e.type === 'pickup').length, 2);
  g.combo = 2; g.spot = { x: 0, z: 6, life: 10, max: 14, name: '噴水前' }; g.spotIndex = 0;
  const e2 = run(g, idle, 1); const post = e2.find(e => e.type === 'post');
  assert.ok(post); assert.equal(post.likes, Math.round(11 * RULES.likesPerHeart * 2));
  assert.equal(g.player.stock, 0); assert.equal(g.combo, 3); assert.notEqual(g.spot.name, '噴水前');
}));

test('big draft (15+) gets the まとめ bonus; combo multiplier caps', () => {
  assert.equal(multiplierFor(0, 14), 1); assert.equal(multiplierFor(0, 15), 1.5);
  assert.equal(multiplierFor(99, 1), RULES.comboMax);
});

test('an expiring spot resets the combo and moves', () => noRefill(() => {
  const g = quiet(); g.combo = 4; g.spot = { x: 50, z: 50, life: 0.02, max: 14, name: 'a' };
  const evs = run(g, idle, 3);
  assert.ok(evs.some(e => e.type === 'spotExpire' && e.lostCombo === 4)); assert.equal(g.combo, 0);
}));

test('炎上くん halves the draft, scatters drops, grants i-frames; jumping over avoids it', () => noRefill(() => {
  const g = quiet(); g.player.stock = 9;
  g.flames.push({ id: 9, x: 0.3, z: 6, tx: 0.3, tz: 6, chasing: false, phase: 0 });
  const evs = run(g, idle, 1); const hit = evs.find(e => e.type === 'hit');
  assert.ok(hit); assert.equal(hit.lost, 5); assert.equal(g.player.stock, 4);
  assert.equal(g.hearts.filter(h => h.kind === 'drop').length, 5);
  assert.ok(g.player.invuln > 1.5);
  const again = run(g, idle, 30).filter(e => e.type === 'hit');
  assert.equal(again.length, 0, 'invulnerable');
  // airborne above hit height: no hit
  const g2 = quiet(); g2.player.stock = 4; Object.assign(g2.player, { y: 1.2, vy: 0, grounded: false });
  g2.flames.push({ id: 9, x: 0, z: 6, tx: 0, tz: 6, chasing: false, phase: 0 });
  assert.equal(run(g2, idle, 1).filter(e => e.type === 'hit').length, 0);
}));

test('stomp: falling onto a drone stuns it, bounces her and chains a bonus', () => noRefill(() => {
  const g = quiet(); Object.assign(g.player, { y: 1.0, vy: -3, grounded: false, sinceGround: 1 });
  g.flames.push({ id: 7, x: 0, z: 6, tx: 0, tz: 6, chasing: false, stun: 0, phase: 0 });
  const evs = run(g, idle, 1); const st = evs.find(e => e.type === 'stomp');
  assert.ok(st, 'stomped'); assert.equal(st.bonus, RULES.stompBonus); assert.equal(g.player.stock, RULES.stompBonus);
  assert.ok(g.player.vy > 5, 'bounced'); assert.ok(g.flames[0].stun > 4); assert.equal(evs.filter(e => e.type === 'hit').length, 0);
  // stunned drones are harmless even at ground level
  Object.assign(g.player, { y: 0, vy: 0, grounded: true, invuln: 0 });
  assert.equal(run(g, idle, 5).filter(e => e.type === 'hit').length, 0);
  // a second drone in the same airtime pays double
  const g2 = quiet(); g2.stompChain = 1; Object.assign(g2.player, { y: 1.0, vy: -3, grounded: false });
  g2.flames.push({ id: 8, x: 0, z: 6, tx: 0, tz: 6, chasing: false, stun: 0, phase: 0 });
  assert.equal(run(g2, idle, 1).find(e => e.type === 'stomp').bonus, RULES.stompBonus * 2);
}));

test('risky post near a live drone pays x1.3 and blows drones back', () => noRefill(() => {
  const g = quiet(); g.player.stock = 10; g.player.invuln = 99;
  g.flames.push({ id: 5, x: 2.0, z: 6, tx: 2.0, tz: 6, chasing: false, stun: 0, phase: 0 });
  g.spot = { x: 0, z: 6, life: 10, max: 14, name: 'x' }; g.spotIndex = 0;
  const post = run(g, idle, 1).find(e => e.type === 'post');
  assert.ok(post.risky); assert.equal(post.likes, Math.round(10 * RULES.likesPerHeart * RULES.riskMul));
  assert.ok(Math.hypot(g.flames[0].x - g.player.x, g.flames[0].z - g.player.z) >= RULES.clearR - 0.01); assert.ok(g.flames[0].stun > 1);
  assert.deepEqual(nextRank(0), { at: 800, need: 800, title: 'じわバズ', id: 'C' }); assert.equal(nextRank(7000), null);
}));

test('drops expire after their life', () => noRefill(() => {
  const g = quiet(); g.hearts.push({ id: 3, kind: 'drop', x: 10, y: 0.7, z: 0, life: 0.5, phase: 0 });
  run(g, idle, 40); assert.equal(g.hearts.length, 0);
}));

test('field keeps 16 hearts; flames grow over time', () => {
  const g = createGame(3); g.flames.length = 0;
  for (let i = 0; i < 60 * 80; i++) { step(g, idle); drainEvents(g); if (g.player.invuln <= 0) g.player.invuln = 99; }
  assert.equal(g.hearts.filter(h => h.life === Infinity).length, RULES.heartsInField);
  assert.ok(g.flames.length >= 2);
});

test('round ends at 150 s with warnings and a rank', () => {
  const g = createGame(5); const evs = [];
  while (!g.over) { step(g, idle); evs.push(...drainEvents(g)); }
  assert.ok(Math.abs(g.t - ROUND_TIME) < TICK * 1.5);
  assert.deepEqual(evs.filter(e => e.type === 'warn').map(e => e.left), [30, 10]);
  assert.ok(evs.at(-1).type === 'end' && evs.at(-1).rank.title);
});

test('autopilot rounds are deterministic, finite and land in the rank table', () => {
  const scores = [];
  for (const seed of [1, 2, 5, 11]) {
    const play = () => { const g = createGame(seed), inp = { mx: 0, mz: 0, jump: false }; while (!g.over) { botInput(g, inp); step(g, inp); drainEvents(g); } return g; };
    const a = play(), b = play();
    assert.equal(a.likes, b.likes, 'same seed same result');
    assert.ok(Number.isFinite(a.player.x) && Number.isFinite(a.likes));
    scores.push(a.likes);
  }
  assert.ok(Math.max(...scores) >= 1500, 'a competent route scores: ' + scores);
  assert.ok(Math.max(...scores) < 6000, 'S rank still needs a human: ' + scores);
  console.log('   bot scores', scores.join(', '), '->', scores.map(s => rankFor(s).title).join(', '));
});

console.log(`playtest: ${passed} tests passed`);
