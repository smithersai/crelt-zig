#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
test -s zig-out/bin/crelt.wasm
scratch=$(mktemp -d /tmp/crelt-reference.XXXXXXXX)
trap 'rm -rf -- "$scratch"' EXIT
for version in 1.0.6 1.0.7; do
  npm install --prefix "$scratch/$version" --ignore-scripts --no-audit --no-fund --no-package-lock "crelt@$version"
  node tests/compare.mjs "$scratch/$version" "$version"
done
