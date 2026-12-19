#!/usr/bin/env bash
set -euo pipefail

report_failure() {
  printf '::error title=Device smoke test::%s\n' "${1//%/%25}"
}

trap 'report_failure "Device smoke command failed at line $LINENO."' ERR

fixture_log="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/segue-workspace.log"
SEGUE_FIXTURE_TRACE=1 node tests/workspace-fixture.cjs > "$fixture_log" 2>&1 &
fixture_pid=$!
trap 'kill "$fixture_pid" 2>/dev/null || true' EXIT
curl --fail --silent --retry 8 --retry-connrefused http://127.0.0.1:8123/__fixture/health >/dev/null
export MAESTRO_CLI_NO_ANALYTICS=1

run_flow() {
  local log="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/segue-maestro-${1}.log"
  if maestro --device "$2" test .maestro/workspace.yaml 2>&1 | tee "$log"; then
    return
  fi
  if [[ "$1" == ios ]] && ! grep -q 'Flow workspace' "$log"; then
    echo 'Retrying iOS automation after the driver failed to start.'
    if maestro --device "$2" test .maestro/workspace.yaml 2>&1 | tee -a "$log"; then
      return
    fi
  fi
  sed -E $'s/\x1b\\[[0-9;]*[[:alpha:]]//g' "$log" |
    grep -Ei 'exception|error|failed|could not|timed out' | grep -vE '^[[:space:]]+at ' |
    tail -5 | while IFS= read -r line; do report_failure "$line"; done || true
  tail -5 "$fixture_log" | while IFS= read -r line; do
    report_failure "Test workspace: $line"
  done
  return 1
}

case "${1:-}" in
  android)
    adb reverse tcp:8123 tcp:8123
    adb install android/app/build/outputs/apk/release/app-release.apk
    run_flow android "$(adb get-serialno)"
    ;;
  ios)
    device_id=$(xcrun simctl list devices available -j | node -e '
      const data = JSON.parse(require("node:fs").readFileSync(0, "utf8"));
      const runtimes = Object.entries(data.devices).sort(([a], [b]) => b.localeCompare(a, undefined, { numeric: true }));
      const phone = runtimes.flatMap(([, devices]) => devices).find(device => device.name.startsWith("iPhone"));
      if (!phone) process.exit(1);
      console.log(phone.udid);
    ')
    xcrun simctl boot "$device_id"
    xcrun simctl bootstatus "$device_id" -b
    xcrun simctl install "$device_id" "ios/build/Build/Products/Release-iphonesimulator/SegueProject.app"
    xcrun simctl launch "$device_id" com.segueit.projects
    for attempt in {1..30}; do
      if grep -qx 'GET /api/auth/me' "$fixture_log"; then break; fi
      sleep 1
    done
    if ! grep -qx 'GET /api/auth/me' "$fixture_log"; then
      report_failure 'The iOS app launched but did not reach the local workspace.'
      exit 1
    fi
    run_flow ios "$device_id"
    ;;
  *)
    echo 'Specify android or ios.' >&2
    exit 2
    ;;
esac

curl --fail-with-body --silent --show-error http://127.0.0.1:8123/__fixture/verify || {
  report_failure 'The test workspace did not record refresh, task completion, and sign-out.'
  exit 1
}
