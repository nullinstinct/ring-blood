#!/bin/sh
# Check, test and build the game to ring.wasm. Needs Blood in ~/.blood and lld from Homebrew.
set -eu
cd "$(dirname "$0")/.."
PATH="$HOME/.blood/bin:/opt/homebrew/opt/lld/bin:$PATH"; export PATH
blood pkg fetch
blood check
[ "${1:-}" = "--no-test" ] || blood test
blood build ring.main --emit cdylib --target wasm32-unknown-unknown -o ring.wasm
chmod 644 ring.wasm
ls -l ring.wasm | awk '{print $5, "bytes"}'
