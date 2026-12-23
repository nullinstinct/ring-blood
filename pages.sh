#!/bin/sh
# Build the public game into docs/, which GitHub Pages serves. Pushing is a separate step.
set -eu
cd "$(dirname "$0")"
sh game/tools/build.sh --no-test
cp game/web/blood.html game/web/blood.js game/web/blood.css docs/
cp game/web/blood.html docs/index.html
cp game/ring.wasm docs/ring.wasm
sh guard.sh
