#!/bin/sh
# Build the server's gate, then test the server against a real database in memory.
set -eu
cd "$(dirname "$0")"
PATH="$HOME/.blood/bin:/opt/homebrew/opt/lld/bin:$PATH"; export PATH
blood build gate.main --emit cdylib --target wasm32-unknown-unknown -o gate.wasm
node --no-warnings test.mjs
