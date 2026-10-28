#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
test_directory="$(mktemp -d)"
trap 'rm -rf "$test_directory"' EXIT
javac -encoding UTF-8 -d "$test_directory" \
  app/src/main/java/com/shadow/haushaltsbuch/ModelFileRecovery.java \
  tests/jvm/ModelFileRecoveryTest.java
java -cp "$test_directory" ModelFileRecoveryTest
