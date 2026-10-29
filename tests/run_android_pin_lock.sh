#!/usr/bin/env bash
# CI-only script: enroll and clear a PIN on the disposable Android emulator.
# NEVER run on an actual device, as it changes the device credential.
set -euo pipefail
if [[ "${CI:-}" != "true" ]] || ! adb devices | grep -Eq '^emulator-[0-9]+[[:space:]]+device$'; then
  echo "PIN test requires a disposable GitHub CI emulator" >&2
  exit 1
fi
PIN="2468"
trap 'adb shell locksettings clear --old "$PIN" >/dev/null || true' EXIT
adb shell locksettings set-pin "$PIN"
# Explicitly execute just the PIN test; no-PIN test is in the other job.
gradle --no-daemon :app:connectedDebugAndroidTest --stacktrace \
  -Pandroid.testInstrumentationRunnerArguments.class=com.shadow.haushaltsbuch.AppLockWithPinInstrumentedTest
