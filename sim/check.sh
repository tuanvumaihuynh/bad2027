#!/bin/sh
# Node with native TypeScript support runs the same layout and roster as the page.
# The wasm the page loads must be the one this source builds.
set -eu
cd "$(dirname "$0")"
fresh="$(mktemp -d)"
trap 'rm -rf "$fresh"' EXIT
sh build.sh "$fresh/sim.wasm"
if ! cmp "$fresh/sim.wasm" ../web/public/sim.wasm; then
    echo "web/public/sim.wasm does not match sim/src: run sh sim/build.sh and commit it" >&2
    exit 1
fi
pids=""
for suite in check balance human roster rules tired usual defence lines touch net versus legs aim drill feints turned saves serves; do
    node "$suite.mjs" &
    pids="$pids $!"
done
status=0
for pid in $pids; do
    wait "$pid" || status=1
done
exit "$status"
