#!/bin/sh
set -u
cd "$(dirname "$0")"

check_js() {
  for file in audio.js browser-check.mjs game-core.js input.js juice.js main.js palette.js paper.js playtest.mjs scene.js ui.js; do
    node --check "$file" || exit 2
  done
  echo "syntax checks passed"
}

check_js
node playtest.mjs || exit 2
node browser-check.mjs || exit 2
echo "ALL CHECKS PASSED"
