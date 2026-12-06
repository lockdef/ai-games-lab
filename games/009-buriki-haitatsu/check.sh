#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
echo "[1/5] JavaScript syntax"
for f in ./*.js ./*.mjs qa/*.mjs; do node --check "$f" >/dev/null; done
echo "[2/5] deterministic playtest"
node playtest.mjs
echo "[3/5] banned-style grep"
if rg -n "linear-gradient|radial-gradient|text-shadow|backdrop-filter|shadowBlur|Oxanium|Russo|Noto Sans|Inter" index.html style.css main.js audio.js litho.js game-core.js playtest.mjs README.md 2>/dev/null; then
  echo "banned style/reference found" >&2; exit 4
fi
echo "[4/5] Blender QA gate"
node - <<'NODE'
const fs=require('fs'),path=require('path');
const files=fs.readdirSync('blender/qa').filter(f=>/^qa_.*\.json$/.test(f));
if(files.length<9) throw new Error('missing Blender QA JSON files');
for(const f of files){const d=JSON.parse(fs.readFileSync(path.join('blender/qa',f),'utf8'));if(d.pass!==true)throw new Error(f+' pass!=true')}
console.log('  ✓ Blender QA JSON pass true:',files.length,'files');
NODE
echo "[5/5] headless browser QA harness"
node qa/harness.mjs
echo "ALL CHECKS PASSED"
