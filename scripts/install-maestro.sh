#!/usr/bin/env bash
set -euo pipefail

version=2.14.0
expected=8ec4d45b57d8fe1cabac5063fba93fe8badd1b0768a01918be2c192b28b96500
tool_dir="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/segue-maestro-$version"
mkdir -p "$tool_dir"
curl --retry 3 --fail --silent --show-error --location \
  "https://github.com/mobile-dev-inc/Maestro/releases/download/cli-$version/maestro.zip" \
  --output "$tool_dir/maestro.zip"
printf '%s  %s\n' "$expected" "$tool_dir/maestro.zip" | shasum -a 256 --check
unzip -q -o "$tool_dir/maestro.zip" -d "$tool_dir"
printf '%s\n' "$tool_dir/maestro/bin" >> "${GITHUB_PATH:?This script runs on GitHub Actions}"
