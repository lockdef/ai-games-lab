#!/usr/bin/env bash
set -u
cd "$(dirname "$0")"

fail() {
  echo "CHECK FAILED: $1" >&2
  exit 2
}

echo "1/4 Syntax checks"
for file in ./*.js; do
  node --check "$file" >/dev/null || fail "node --check $file"
done
echo "  syntax OK"

echo "2/4 AI playtest"
node playtest.js --runs=80 --quiet || fail "playtest.js"

echo "3/4 Simulation smoke test (200,000 steps)"
if ! node <<'NODE'
'use strict';
const Core = require('./game-core.js');
const DT = 1 / 60;
let totalSteps = 0;
let seed = 424242;
let state = Core.createGame(seed);

while (totalSteps < 200000) {
  const wave = Math.sin(totalSteps * 0.011) + Math.sin(totalSteps * 0.0043) * 0.5;
  const input = totalSteps % 997 < 120
    ? { targetX: Core.WIDTH * (0.5 + wave * 0.42) }
    : { move: Math.sign(wave) };
  Core.step(state, input, DT);
  totalSteps += 1;

  if (!Number.isFinite(state.time) || !Number.isFinite(state.player.x) || !Number.isFinite(state.score)) {
    throw new Error(`non-finite state at smoke step ${totalSteps}`);
  }
  if (state.obstacles.length > 500) {
    throw new Error(`obstacle leak: ${state.obstacles.length} active at step ${totalSteps}`);
  }
  if (state.gameOver) {
    seed += 1337;
    state = Core.createGame(seed);
  }
}
console.log(`  smoke OK (${totalSteps} steps)`);
NODE
then
  fail "simulation smoke test"
fi

echo "4/4 Headless browser check"
if command -v google-chrome >/dev/null 2>&1 || command -v chromium >/dev/null 2>&1 || command -v chromium-browser >/dev/null 2>&1; then
  node browser-check.js || fail "browser-check.js"
else
  echo "  skipped (Chrome/Chromium not found)"
fi

echo "ALL CHECKS PASSED"
