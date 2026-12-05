#!/bin/sh
set -eu
cd "$(dirname "$0")"
for f in ./*.js ./*.mjs ./qa/*.mjs; do
  [ -e "$f" ] || continue
  node --check "$f"
done
node playtest.mjs
node qa/harness.mjs
echo "ALL CHECKS PASSED"
