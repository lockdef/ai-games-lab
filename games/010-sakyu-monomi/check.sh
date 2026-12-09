#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
echo "[1/7] JavaScript syntax"
for f in ./*.js ./*.mjs qa/*.mjs; do node --check "$f" >/dev/null; done
echo "[2/7] deterministic playtest"
node playtest.mjs
echo "[3/7] headless browser QA harness"
node qa/harness.mjs
echo "[4/7] glow metric"
python3 qa/glow_metric.py --strict --json qa/glow-report.json qa/evidence/run-*/*.jpg >/dev/null
echo "[5/7] Game-Anything six checks"
node qa/ga-checks.mjs
echo "[6/7] banned-style grep"
if rg -n "linear-gradient|radial-gradient|text-shadow|backdrop-filter|shadowBlur|Oxanium|Russo|Noto Sans|Inter\b" index.html style.css main.js audio.js palette.js game-core.js agents.mjs fx.js sand-material.js playtest.mjs qa/*.mjs README.md 2>/dev/null; then
  echo "banned style/reference found" >&2; exit 4
fi
echo "[7/7] README source coverage"
python3 /home/box/agent-data/workflows/devin-article-to-game-pipeline/readme_sources.py README.md
echo "ALL CHECKS PASSED"
