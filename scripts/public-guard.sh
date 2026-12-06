#!/bin/bash
# Run before every commit/push in this PUBLIC repo. Fails if sensitive material is tracked or staged.
# Owner-name patterns live OUTSIDE the repo (default /home/box/agent-data/name-guard.txt) so this file does not contain them.
cd "$(dirname "$0")/.." || exit 2
fail=0
T=$(git ls-files | rg -i '\.(vrm|vrma|fbx|unitypackage)$|(^|/)private-assets/|\.env$|local\.env$|\.pyc$' || true)
[ -n "$T" ] && { echo "TRACKED private/binary files:"; echo "$T"; fail=1; }
H=$(git grep -n -I -i -E 'https?://[a-z0-9-]+(\.[a-z0-9-]+)*\.ts\.net|cursor\.com/canvas/store-|/[U]sers/[A-Za-z]|/cursor/stores/|ghp_[A-Za-z0-9]{20}|github_pat_|sk-[A-Za-z0-9]{20}' -- . ':!shared/vendor' ':!scripts/public-guard.sh' || true)
[ -n "$H" ] && { echo "SENSITIVE strings:"; echo "$H" | cut -c1-200; fail=1; }
G=${NAME_GUARD:-/home/box/agent-data/name-guard.txt}
if [ -f "$G" ]; then N=$(git grep -n -I -i -F -f "$G" -- . ':!shared/vendor' ':!scripts/public-guard.sh' || true); [ -n "$N" ] && { echo "OWNER NAME found:"; echo "$N" | cut -c1-160; fail=1; }; fi
W=${WORDING_GUARD:-/home/box/agent-data/wording-guard.txt}
if [ -f "$W" ]; then B=$(git grep -n -I -F -f "$W" -- . ':!shared/vendor' ':!scripts/public-guard.sh' || true); [ -n "$B" ] && { echo "BANNED WORDING (owner 2026-12-07, see wording-guard.txt):"; echo "$B" | cut -c1-160; fail=1; }; fi
[ $fail = 0 ] && echo "public guard: clean"; exit $fail
