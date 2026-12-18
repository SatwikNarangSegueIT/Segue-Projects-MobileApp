#!/usr/bin/env bash
set -euo pipefail

node tests/workspace-fixture.cjs &
fixture_pid=$!
trap 'kill "$fixture_pid" 2>/dev/null || true' EXIT
curl --fail --silent --retry 8 --retry-connrefused http://127.0.0.1:8123/login >/dev/null
export MAESTRO_CLI_NO_ANALYTICS=1

case "${1:-}" in
  android)
    adb reverse tcp:8123 tcp:8123
    adb install android/app/build/outputs/apk/release/app-release.apk
    maestro --device "$(adb get-serialno)" test .maestro/workspace.yaml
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
    maestro --device "$device_id" test .maestro/workspace.yaml
    ;;
  *)
    echo 'Specify android or ios.' >&2
    exit 2
    ;;
esac
