#!/bin/sh
# Tests the simulation, then builds it for the web app.
set -eu
cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH"
blood test
blood build smash_sim --target wasm32-unknown-unknown --release --opt 2 --emit cdylib -o ../web/public/sim.wasm
