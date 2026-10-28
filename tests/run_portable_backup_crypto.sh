#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
test_directory="$(mktemp -d)"
trap 'rm -rf "$test_directory"' EXIT
javac -encoding UTF-8 -d "$test_directory" \
  tests/jvm/android/os/Build.java \
  tests/jvm/android/util/Base64.java \
  app/src/main/java/com/shadow/haushaltsbuch/PortableBackup.java \
  tests/jvm/PortableBackupCryptoTest.java
java -cp "$test_directory" PortableBackupCryptoTest
