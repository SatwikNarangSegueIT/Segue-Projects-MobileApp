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
curl --fail --silent --retry 8 --retry-connrefused http://127.0.0.1:8123/login >/dev/null
export MAESTRO_CLI_NO_ANALYTICS=1

run_flow() {
  local log="${RUNNER_TEMP:-${TMPDIR:-/tmp}}/segue-maestro-${1}.log"
  maestro --device "$2" test .maestro/workspace.yaml 2>&1 | tee "$log" || {
    tail -22 "$log" | while IFS= read -r line; do
      clean_line=$(printf '%s' "$line" | sed -E $'s/\x1b\\[[0-9;]*[[:alpha:]]//g')
      if [ -n "$clean_line" ]; then report_failure "$clean_line"; fi
    done
    tail -20 "$fixture_log" | while IFS= read -r line; do
      report_failure "Test workspace: $line"
    done
    return 1
  }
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
      const phone = Object.values(data.devices).flat().find(device => device.name.startsWith("iPhone"));
      if (!phone) process.exit(1);
      console.log(phone.udid);
    ')
    xcrun simctl boot "$device_id"
    xcrun simctl bootstatus "$device_id" -b
    xcrun simctl install "$device_id" "ios/build/Build/Products/Release-iphonesimulator/SegueProject.app"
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
