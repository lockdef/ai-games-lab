// playtest.mjs — headless rules tests for 「ミルフィ・スカイカービング」 (node playtest.mjs).
import assert from 'node:assert/strict';
import { staffGhost, poseAt, timeAt, createRecorder, record, finishRecording, loadBest, saveBest } from './ghost.js';
import { createGame, step, drainEvents, botInput, RULES, LAPS, MEDALS, medalFor, starsFor, buildTrack, sample, toWorld } from './game-core.js';

const track = buildTrack();
const ticks = s => Math.round(s * 60);
const run = (g, input, frames) => { const ev = []; for (let i = 0; i < frames && !g.over; i++) { step(g, typeof input === 'function' ? input(g) : input); ev.push(...drainEvents(g)); } return ev; };
const raceReady = () => { const g = createGame(1, track); run(g, {}, ticks(RULES.countdown) + 2); return g; };
let n = 0; const ok = name => { n++; console.log('  ✓ ' + name); };

{ // track sanity: closed, ~1.1 km, gentle enough curvature for the board
  assert.ok(track.length > 900 && track.length < 1400, 'length ' + track.length);
  const a = toWorld(track, 0, 0), b = toWorld(track, track.length - 0.01, 0);
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 2, 'closed loop');
  let maxK = 0; for (let i = 0; i < track.N; i++) maxK = Math.max(maxK, Math.abs(track.k[i]));
  assert.ok(1 / maxK > 15, 'min radius ' + (1 / maxK).toFixed(1)); ok(`closed course ${track.length.toFixed(0)} m, min radius ${(1 / maxK).toFixed(0)} m`);
}
{ // countdown: nothing moves, then GO
  const g = createGame(1, track); const ev = run(g, { steer: 1 }, ticks(RULES.countdown) - 5);
  assert.equal(g.p.s, 0); assert.equal(g.phase, 'countdown'); assert.ok(ev.some(e => e.type === 'count'));
  const ev2 = run(g, {}, 10); assert.ok(ev2.some(e => e.type === 'go')); assert.equal(g.phase, 'race'); ok('countdown holds the board, then GO');
}
{ // start boost only inside the window
  const g = createGame(1, track); run(g, {}, ticks(RULES.countdown - 0.25)); const ev = run(g, { drift: true }, ticks(0.4));
  assert.ok(ev.some(e => e.type === 'boost' && e.start), 'rocket start'); assert.ok(g.stats.startBoost);
  const h = createGame(1, track); const ev2 = run(h, { drift: true }, ticks(RULES.countdown) + 3);
  assert.ok(!ev2.some(e => e.type === 'boost'), 'holding from the start gives nothing'); ok('rocket start only when pressed just before GO');
}
{ // auto-forward to base speed
  const g = raceReady(); run(g, {}, ticks(3)); assert.ok(Math.abs(g.p.speed - RULES.baseSpeed) < 0.5, 'speed ' + g.p.speed); ok('board accelerates to base speed without input');
}
{ // drift tiers and boost lengths
  for (const [hold, tier] of [[0.3, 0], [0.8, 1], [1.5, 2], [2.3, 3]]) {
    const g = raceReady(); run(g, {}, ticks(1.5));
    run(g, { steer: 1, drift: true }, 1); run(g, gg => { gg.p.d = 0; gg.p.yaw = 0; return { steer: 0.2, drift: true }; }, ticks(hold)); // hold the line so only the charge is tested
    const ev = run(g, { steer: 0 }, 2);
    if (tier) { const b = ev.find(e => e.type === 'boost'); assert.ok(b, 'boost after ' + hold); assert.equal(b.tier, tier); assert.ok(Math.abs(g.p.boostT - RULES.boostTime[tier]) < 0.1); }
    else assert.ok(!ev.some(e => e.type === 'boost'), 'too short = no boost');
  }
  ok('drift charges blue → orange → pink; longer charge = longer boost');
}
{ // boost raises the speed cap
  const g = raceReady(); run(g, {}, ticks(2)); g.p.boostT = 1; run(g, {}, ticks(0.8)); assert.ok(g.p.speed > RULES.baseSpeed + 5); ok('boost lifts speed above the base cap');
}
{ // wall bump throws away the charge (risk)
  const g = raceReady(); run(g, {}, ticks(1));
  run(g, { steer: -1, drift: true }, 1); const ev = run(g, { steer: -1, drift: true }, ticks(3));
  const b = ev.find(e => e.type === 'bump'); assert.ok(b, 'bump'); assert.equal(g.p.tier, 0); assert.ok(Math.abs(g.p.d) <= RULES.halfWidth - RULES.boardHalf + 1e-6); ok('hitting the wall cancels the drift charge and keeps the board on the track');
}
{ // rings: passing through gives a small boost and combo
  const g = raceReady(); const r = g.rings[0]; g.p.d = r.d; g.p.yaw = 0;
  const ev = run(g, gg => ({ steer: 0 }), ticks(6));
  const got = ev.filter(e => e.type === 'ring'); assert.ok(got.length >= 1 && got[0].i === 0, 'first ring'); assert.ok(g.ringsGot >= 1); ok('flying through a ring counts it and adds combo');
}
{ // AUTO driver finishes 3 laps faster than gold, drifting matters
  const g = createGame(1, track); const ev = run(g, botInput, ticks(240));
  assert.ok(g.over, 'finished'); assert.equal(g.laps.length, LAPS);
  const h = createGame(1, track); run(h, gg => ({ ...botInput(gg), drift: false }), ticks(240));
  assert.ok(h.over); assert.ok(g.raceT + 4 < h.raceT, `drift line ${g.raceT.toFixed(1)} vs no-drift ${h.raceT.toFixed(1)}`);
  assert.equal(medalFor(g.raceT), 'gold'); assert.notEqual(medalFor(h.raceT), 'gold');
  assert.deepEqual(starsFor(g).slice(0, 2), [true, true]);
  assert.ok(ev.some(e => e.type === 'finish'));
  ok(`AUTO finishes in ${g.raceT.toFixed(2)} s (gold ≤ ${MEDALS.gold}); without drifting ${h.raceT.toFixed(2)} s (rings ${g.ringsGot}/${g.ringsTotal}, bumps ${g.stats.bumps})`);
}
{ // determinism
  const a = createGame(9, track), b = createGame(9, track); run(a, botInput, ticks(30)); run(b, botInput, ticks(30));
  assert.equal(a.p.s, b.p.s); assert.equal(a.ringsGot, b.ringsGot); ok('same seed + same input = same race');
}
{ // ghost: staff ghost = AUTO run, pose/time lookups agree, PB round-trips through storage
  const gh = staffGhost(1, track);
  assert.ok(gh.time > 80 && gh.time < 95, 'staff time ' + gh.time); assert.equal(gh.laps.length, LAPS);
  const mid = poseAt(gh, gh.time / 2); assert.ok(Math.abs(timeAt(gh, mid.s) - gh.time / 2) < 0.15, 'timeAt(poseAt(t)) ≈ t');
  const bytes = JSON.stringify(gh).length; assert.ok(bytes < 60000, 'ghost size ' + bytes);
  // racing the same AUTO line: live gap stays ~0
  const g = createGame(1, track), rec = createRecorder(); let maxGap = 0;
  for (let i = 0; i < ticks(40); i++) { step(g, botInput(g)); drainEvents(g); record(rec, g); if (g.phase === 'race' && g.raceT > 1) maxGap = Math.max(maxGap, Math.abs(g.raceT - timeAt(gh, g.p.s))); }
  assert.ok(maxGap < 0.2, 'gap vs identical run ' + maxGap);
  const mem = new Map(), store = { getItem: k => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  saveBest(finishRecording(rec, g), store); assert.ok(loadBest(store)?.t.length > 300, 'PB round-trip');
  ok(`ghost: staff run ${gh.time.toFixed(2)} s, ${(bytes / 1024).toFixed(1)} KB, live gap vs same line ≤ ${maxGap.toFixed(3)} s`);
}
console.log(`playtest passed: ${n} checks`);
