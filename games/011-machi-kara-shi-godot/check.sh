#!/bin/bash
# check.sh — every gate for 「町から市へ」 Godot version. Run from anywhere; one run at a time (lock), three passes in a row
# before commit. Env: GODOT (Godot 4.7.2 editor binary), PYTHON (python with numpy + Pillow for the glow metric),
# QA_ROOT / QA_PATH / CHROME_BIN (see qa/harness.mjs).
set -euo pipefail
cd "$(dirname "$0")"
exec 9>qa/.check.lock
if command -v flock >/dev/null 2>&1; then
  flock -n 9 || { echo "check.sh already running" >&2; exit 9; }
else # macOS has no flock(1): take the same BSD flock(2) on fd 9 with perl; the lock lives as long as this shell holds fd 9
  perl -MFcntl=:flock -e 'open(my $f, ">&=", 9) or exit 2; flock($f, LOCK_EX | LOCK_NB) or exit 1' || { echo "check.sh already running" >&2; exit 9; }
fi
PY=${PYTHON:-python3}
GODOT=${GODOT:-godot}
"$GODOT" --version | grep -q '^4\.7\.2\.stable' || { echo "needs Godot 4.7.2 (set GODOT)" >&2; exit 5; }
echo "[1/9] GDScript parse (every script)"
"$GODOT" --headless --path project --import >/dev/null 2>&1
for f in $(cd project && find scripts tools -name '*.gd'); do
  if "$GODOT" --headless --path project --check-only --script "res://$f" 2>&1 | grep -E 'SCRIPT ERROR|Parse Error'; then echo "parse error in $f" >&2; exit 2; fi
done
echo "[2/9] Web export (single-thread) from these sources"
"$GODOT" --headless --path project --export-release "Web" ../index.html 2>&1 | { grep -E 'ERROR' || true; }
grep -q 'const GODOT_THREADS_ENABLED = false;' index.html || { echo "export is not the single-thread variant" >&2; exit 6; }
for f in index.html index.js index.wasm index.pck loader/Murecho-Black.woff2; do test -s "$f" || { echo "missing $f" >&2; exit 6; }; done
echo "[3/9] simulation port: bit-exact with the three.js core (13 suites x 24 seeds) + checks 4-6"
"$GODOT" --headless --path project --script res://tools/verify_port.gd -- --report ../qa/port-report.json | grep -E 'ga:|PORT|MISMATCH'
grep -q '"fails": \[\]' qa/port-report.json || { echo "port mismatch" >&2; exit 7; }
echo "[4/9] headless browser evidence harness"
node qa/harness.mjs
echo "[5/9] GPU bench (vsync capped and uncapped)"
node qa/bench-gpu.mjs
echo "[6/9] six verification checks (glow metric inside)"
PYTHON="$PY" node qa/ga-checks.mjs
echo "[7/9] banned-look grep (glow, neon gradients, generic fonts)"
if grep -rnE "glow_enabled ?= ?true|ADDITIVE|blend_add|Oxanium|Russo|Dela Gothic|Noto Sans|Inter\b" project/scripts project/shaders project/web index.html; then
  echo "banned style or font found" >&2; exit 4
fi
echo "[8/9] no home paths in the published folder"
HOMEPAT="/Us""ers/|/ho""me/[a-z]"
# index.js / index.wasm / worklets are the Godot web template (its emscripten file system has a home folder of its own)
if grep -rlE "$HOMEPAT" --exclude-dir=.godot --exclude-dir=evidence --exclude='*.wasm' --exclude='*.pck' --exclude='index.js' --exclude='index.audio*.js' . ; then
  echo "absolute home path found" >&2; exit 8
fi
echo "[9/9] README source coverage"
"$PY" qa/readme_sources.py README.md
echo "ALL CHECKS PASSED"
