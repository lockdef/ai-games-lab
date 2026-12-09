#!/bin/bash
# check.sh — every gate for 「町から市へ」. Run from anywhere; one run at a time (lock), three passes in a row before commit.
# Env: PYTHON (python with numpy + Pillow for the glow metric), QA_ROOT / QA_PATH / CHROME_BIN (see qa/harness.mjs).
set -euo pipefail
cd "$(dirname "$0")"
exec 9>qa/.check.lock
if command -v flock >/dev/null 2>&1; then
  flock -n 9 || { echo "check.sh already running" >&2; exit 9; }
else # macOS has no flock(1): take the same BSD flock(2) on fd 9 with perl; the lock lives as long as this shell holds fd 9
  perl -MFcntl=:flock -e 'open(my $f, ">&=", 9) or exit 2; flock($f, LOCK_EX | LOCK_NB) or exit 1' || { echo "check.sh already running" >&2; exit 9; }
fi
PY=${PYTHON:-python3}
echo "[1/8] JavaScript syntax"
for f in ./*.js ./*.mjs qa/*.mjs design/*.mjs; do node --check "$f"; done
echo "[2/8] deterministic playtest (24 seeds)"
node playtest.mjs
echo "[3/8] headless browser evidence harness"
node qa/harness.mjs
echo "[4/8] GPU bench (vsync capped and uncapped)"
node qa/bench-gpu.mjs
echo "[5/8] glow metric (strict)"
"$PY" qa/glow_metric.py --strict --json qa/glow-report.json qa/evidence/run-*/*.jpg >/dev/null
echo "[6/8] six verification checks"
PYTHON="$PY" node qa/ga-checks.mjs
echo "[7/8] banned-look grep"
if grep -nE "linear-gradient|radial-gradient|text-shadow|backdrop-filter|shadowBlur|Oxanium|Russo|Dela Gothic|Noto Sans|Inter\b" index.html style.css ./*.js ./*.mjs qa/*.mjs; then
  echo "banned style or font found" >&2; exit 4
fi
echo "[8/8] README source coverage"
"$PY" qa/readme_sources.py README.md
echo "ALL CHECKS PASSED"
