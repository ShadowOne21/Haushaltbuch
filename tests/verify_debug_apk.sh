#!/usr/bin/env bash
# Verify the actual built debug APK, not just source files.
set -euo pipefail
cd "$(dirname "$0")/.."

APK="${1:-app/build/outputs/apk/debug/app-debug.apk}"
test -s "$APK" || { echo "Missing APK: $APK" >&2; exit 1; }
AAPT="${ANDROID_HOME:?ANDROID_HOME is required}/build-tools/35.0.0/aapt"
test -x "$AAPT" || { echo "Android aapt executable is missing" >&2; exit 1; }

badge="$("$AAPT" dump badging "$APK")"
permissions="$("$AAPT" dump permissions "$APK")"

grep -Fq "package: name='com.shadow.haushaltsbuch.plus' versionCode='10' versionName='0.1'" <<<"$badge" \
    || { echo "APK identity/version does not match the development contract" >&2; exit 1; }
grep -Fq "application-label:'Haushaltsbuch'" <<<"$badge" \
    || { echo "Visible app label changed" >&2; exit 1; }
grep -Fq "sdkVersion:'24'" <<<"$badge" \
    || { echo "Minimum supported Android API changed" >&2; exit 1; }
if grep -Fq "android.permission.INTERNET" <<<"$permissions"; then
    echo "OFFLINE POLICY VIOLATION: INTERNET permission exists in built APK" >&2
    exit 1
fi

files="$(unzip -Z -1 "$APK")"
for required in assets/index.html assets/assistant.js assets/finance-facts.js assets/monthly-budget.js assets/category-budget.js assets/savings-goals.js assets/savings-forecast.js assets/fixed-reminders.js; do
    grep -Fxq "$required" <<<"$files" \
        || { echo "Missing bundled offline asset: $required" >&2; exit 1; }
done
if grep -Ei '\.(litertlm|gguf|safetensors|jks|keystore)$' <<<"$files" >/dev/null; then
    echo "PRIVATE MODEL OR KEY FILE WAS BUNDLED INTO APK" >&2
    exit 1
fi
if ! grep -Eq '^classes[0-9]*\.dex$' <<<"$files"; then
    echo "APK has no compiled Android DEX bytecode" >&2
    exit 1
fi

echo "Debug APK verification passed: correct package/version/label, no INTERNET, no model weights or signing keys."
