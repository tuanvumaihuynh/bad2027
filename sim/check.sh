#!/bin/sh
# Node with native TypeScript support runs the same layout and roster as the page.
set -eu
cd "$(dirname "$0")"
sh build.sh
pids=""
for suite in check balance human roster tired; do
    node "$suite.mjs" &
    pids="$pids $!"
done
status=0
for pid in $pids; do
    wait "$pid" || status=1
done
exit "$status"
