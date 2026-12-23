#!/bin/sh
# Writes page.html and site/. Everything but menu.wasm is checked in.
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:/opt/homebrew/opt/lld/bin:$PATH"
blood pkg fetch >/dev/null
blood run
(cd menu && blood build menu --emit cdylib --target wasm32-unknown-unknown -o ../site/menu.wasm)
chmod 644 site/menu.wasm
# Blood's own browser host for its UI library, unchanged.
host=../.blood/pkgs/$(sed -n '/name: "ui.web"/,/hash:/s/.*blake3:\([0-9a-f]*\).*/\1/p' ../package.lock)/js
for f in window render abi trap; do cp -f "$host/$f.js" site/lib/; done
chmod 644 site/lib/*
ls -l site/menu.wasm | awk '{print $5, "bytes"}'
