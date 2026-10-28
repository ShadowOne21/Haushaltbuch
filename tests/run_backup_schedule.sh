#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
javac -encoding UTF-8 -d "$dir" \
    app/src/main/java/com/shadow/haushaltsbuch/BackupSchedule.java \
    tests/jvm/BackupScheduleTest.java
java -cp "$dir" com.shadow.haushaltsbuch.BackupScheduleTest
