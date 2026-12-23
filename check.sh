#!/bin/sh
# The one command: check, test, build the game and the tools, then replay every saved recording.
set -eu
cd "$(dirname "$0")"
export PATH="$PWD/bin:$HOME/.blood/bin:/opt/homebrew/opt/lld/bin:$PATH"
mkdir -p bin
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

sh guard.sh

# Blood commands run one at a time: together in one workspace they can cancel each other.
blood pkg fetch
blood check

# Lint warnings in our own code may only go down. Lower the number in lint-max when they do.
ours='^((pages|plays|server|crowd|game|tape|replay|attack|home)/|(ring|pages|plays|gate|crowd|tape|replay|attack|home|menu)\.)'
warnings=$(blood lint 2>&1 | grep 'lint\[' | grep -cE "$ours" || true)
allowed=$(cat lint-max)
echo "lint: $warnings of $allowed"
[ "$warnings" -le "$allowed" ] || { echo "too many warnings. Run: blood lint"; exit 1; }

blood test
(cd game && blood build ring.main --emit cdylib --target wasm32-unknown-unknown -o ring.wasm)
chmod 644 game/ring.wasm
blood build replay.main --release -o bin/replay
blood build attack.main --release -o bin/attack
sh server/build.sh

for f in blood.js blood.css blood.html; do
  cmp -s "game/web/$f" "docs/$f" || { echo "docs/$f is old. Run: sh pages.sh"; exit 1; }
done
diff -rq -x menu.wasm home/site docs/home || { echo "docs/home is old. Run: sh pages.sh"; exit 1; }
sed 's/build [0-9a-f]\{10\}</build @BUILD@</' docs/index.html | cmp -s - home/page.html || { echo "docs/index.html is old. Run: sh pages.sh"; exit 1; }

# Random players, with new seeds every time, in four parts at once.
root=$PWD
seed=$(date +%s)
pids=
for part in 0 1 2 3; do
  first=$(((seed + part * 1000003) % 1000000000))
  (cd "$work" && "$root/bin/attack" 6 "$first" >"attack$part.log" 2>&1) &
  pids="$pids $!"
done

bin/replay replay/saved/*.tape
# The browser build must agree with the native one, so record a fresh run with it and replay that too.
node replay/fake.cjs "$work/fresh.tape" game/ring.wasm 30
bin/replay "$work/fresh.tape"
node game/tools/scores.cjs | tail -1

part=0
broken=0
for pid in $pids; do
  if ! wait "$pid"; then
    broken=1
    mkdir -p bin/broken
    cp "$work"/attack-*.tape bin/broken/ 2>/dev/null || true
    grep -v '^seed' "$work/attack$part.log" || true
    grep '^seed' "$work/attack$part.log" | tail -1
  fi
  part=$((part + 1))
done
[ $broken = 0 ] || { echo "attack: broke the game. Run: bin/attack 1 SEED"; exit 1; }
echo "attack: 24 random players, nothing broke"
echo "all good"
