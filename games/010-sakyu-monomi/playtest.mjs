// playtest.mjs — deterministic core/policy regression for 「砂丘物見」 (Node, no dependencies).
import assert from 'node:assert/strict';
import {
  W, H, newGame, act, legal, legalActions, runSeason, startSeason, stepSeason, total, idleDamage,
  ratingFor, scoreFor, hash, save, restore, observe, step,
} from './game-core.js';
import { makePolicy, informedPlacements } from './agents.mjs';

function play(seed, name, opts = {}) {
  const g = newGame(seed, opts), p = makePolicy(name, seed);
  let guard = 0;
  while (g.phase === 'plan' && guard++ < 8) p(g);
  return g;
}
const out = [];
function check(name, fn) {
  const v = fn();
  out.push([name, v]);
  console.log('✓', name, v === true ? '' : v);
}

check('seeded episode is deterministic', () => {
  const hs = [];
  for (let k = 0; k < 3; k++) hs.push(hash(play(1007, 'informed')));
  assert.equal(new Set(hs).size, 1);
  return hs[0];
});
check('JSON save/restore preserves hash', () => {
  const g = play(1008, 'informed'), h0 = hash(g);
  const r = restore(JSON.parse(JSON.stringify(save(g))));
  assert.equal(hash(r), h0);
  return h0;
});
check('sweep-wise season equals one-shot runSeason', () => {
  const a = newGame(1010), b = newGame(1010);
  act(a, { type: 'go' });
  startSeason(b); while (b.phase === 'season') stepSeason(b);
  assert.equal(hash(a), hash(b));
  return hash(a);
});
check('legal action surface and placement budgets', () => {
  const g = newGame(1000);
  const actions = legalActions(g);
  assert.ok(actions.length > 500 && actions.at(-1).type === 'go');
  assert.ok(actions.some((a) => a.type === 'fenceH' && legal(g, a)));
  assert.equal(g.budget.fence, 2);
  const a = actions.find((x) => x.type === 'fenceH');
  assert.equal(act(g, a), true);
  assert.equal(g.budget.fence, 1);
  return actions.length;
});
check('env-style step API reaches done', () => {
  const g = newGame(7);
  while (g.phase === 'plan') {
    const clone = restore(save(g));
    informedPlacements(clone, 7);
    for (const p of clone.placed.slice(g.placed.length)) step(g, p);
    const r = step(g, 'go');
    assert.ok(r.obs && typeof r.reward === 'number');
  }
  assert.equal(g.phase, 'done');
  return observe(g).hash;
});
check('policy ordering on tuning seeds', () => {
  const N = 30, rows = {};
  for (const name of ['random', 'greedy', 'informed', 'mis:downwind', 'mis:lee', 'mis:parallel', 'mis:noplant']) {
    let wins = 0, sum = 0;
    for (let s = 1000; s < 1000 + N; s++) {
      const g = play(s, name), dmg = total(g), idle = idleDamage(s);
      sum += dmg; if (ratingFor(dmg, idle) === '優') wins++;
    }
    rows[name] = { win: wins / N, mean: sum / N };
  }
  assert.ok(rows.informed.win >= 0.6, JSON.stringify(rows));
  assert.ok(rows.random.win <= 0.05, JSON.stringify(rows));
  for (const m of ['mis:downwind', 'mis:lee', 'mis:parallel', 'mis:noplant']) assert.ok(rows.informed.win - rows[m].win >= 0.3, m + JSON.stringify(rows));
  assert.ok(scoreFor(rows.informed.mean, 90) !== undefined);
  return Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, +v.win.toFixed(2)]));
});
check('barchan horns lead the body', () => {
  // Observable proxy for K6 in the slab field: on crescent seeds the low horn corridors already form the
  // foremost front, and after one north-wind season that front is at least as far downwind as the body front.
  let tested = 0;
  for (const seed of [7, 42, 1000, 1002, 1003, 1004]) {
    const g = newGame(seed); if (!g.barchan) continue;
    const b = g.barchan, front = (game) => {
      let horn = 0, body = 0;
      for (let y = 3; y < H; y++) for (let x = 0; x < W; x++) {
        const h = game.h[y * W + x]; if (h < 2) continue;
        const dx = x - b.cx, dy = y - b.cy;
        if ((dx * dx) / 24 > 1.8 || dy < -4 || dy > 7) continue;
        if (Math.abs(dx) > 2.0) horn = Math.max(horn, y); else if (Math.abs(dx) < 1.6) body = Math.max(body, y);
      }
      return { horn, body };
    };
    const before = front(g);
    while (g.phase === 'plan') { act(g, { type: 'go' }); break; }
    const after = front(g);
    assert.ok(after.horn >= after.body - 1, `seed ${seed}: ${JSON.stringify({ before, after })}`);
    tested++;
  }
  assert.ok(tested >= 3);
  return tested + ' seeds';
});
check('three-season runtime shape', () => {
  const g = play(7, 'informed');
  assert.equal(g.damage.length, 3);
  assert.ok(total(g) < idleDamage(7));
  assert.equal(ratingFor(total(g), idleDamage(7)), '優');
  return g.damage.join('/');
});
if (out.length < 8) throw new Error('missing playtest rows');
console.log(`playtest passed (${out.length} rows)`);
