#!/bin/sh
# Build the public game into docs/, which GitHub Pages serves. Pushing is a separate step.
set -eu
cd "$(dirname "$0")"
sh game/tools/build.sh --no-test
cp game/web/blood.html game/web/blood.js game/web/blood.css docs/
cp game/ring.wasm docs/ring.wasm

sh home/build.sh
rm -rf docs/home
cp -R home/site docs/home
build=$(cat docs/ring.wasm docs/home/menu.wasm docs/blood.* home/page.html | shasum -a 256 | cut -c1-10)
sed "s/@BUILD@/$build/" home/page.html >docs/index.html
sh guard.sh
