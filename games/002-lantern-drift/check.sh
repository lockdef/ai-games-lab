#!/usr/bin/env bash
set -e
trap 'echo "CHECK FAILED" >&2; exit 2' ERR

cd "$(dirname "$0")"
for f in *.js *.mjs; do
  node --check "$f"
done
node playtest.mjs
node browser-check.mjs
echo "ALL CHECKS PASSED"
