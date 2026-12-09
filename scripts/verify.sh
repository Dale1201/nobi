#!/usr/bin/env bash
# CI runs e2e on slow 3-core runners, so the shards run at once, then again under extra load.
set -euo pipefail
cd "$(dirname "$0")/.."

pnpm typecheck
pnpm lint
pnpm test
pnpm exec electron-vite build

shards() {
  local pids=() failed=0
  for n in 1 2 3; do
    CI=1 pnpm exec playwright test --shard="$n/3" --output="test-results/shard$n" "$@" \
      >"test-results/shard$n.log" 2>&1 &
    pids+=($!)
  done
  for n in 1 2 3; do
    if ! wait "${pids[$((n - 1))]}"; then
      echo "Shard $n failed ($*): see test-results/shard$n.log"
      failed=1
    fi
  done
  return $failed
}

mkdir -p test-results
shards
shards --workers=5
echo 'All checks passed.'
