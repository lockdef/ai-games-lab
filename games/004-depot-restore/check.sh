#!/bin/sh
set -eu
cd "$(dirname "$0")"
for f in *.js *.mjs; do
  node --check "$f"
done
node playtest.mjs
node browser-check.mjs
echo "ALL CHECKS PASSED"
