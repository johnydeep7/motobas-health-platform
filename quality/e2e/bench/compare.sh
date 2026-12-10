#!/usr/bin/env bash
# The same three app flows, the same emulator, the same installed app, run twice: once with the JVM Maestro CLI and
# once with maestro-runner. Wall clock and peak memory for each, then a comparison table.
#
# Runs inside the Android emulator step of .github/workflows/app-e2e.yml (benchmark input). This is one sample on a
# shared CI runner, not a lab benchmark: read it as "what the swap costs here", not as a spec sheet.
set -uo pipefail

APK="${1:-/tmp/app.apk}"
OUT="${BENCH_OUT:-/tmp/bench}"
FLOWS=quality/e2e/flows/app
mkdir -p "$OUT"
export PATH="$HOME/.maestro/bin:$PATH"
export MAESTRO_RUNNER_NO_UPDATE_CHECK=1

echo "=== what each runner is"
maestro --version 2>&1 | head -2 || true
maestro-runner --version 2>&1 | head -3 || true

echo "=== install the APK once, so neither runner pays for the download"
adb install -r "$APK" || exit 1
adb shell pm clear com.motobas.health || true

echo "=== start-up cost before any flow runs"
python3 quality/e2e/bench/measure.py maestro --version > "$OUT/jvm-boot.json" 2>/dev/null || true
python3 quality/e2e/bench/measure.py maestro-runner --version > "$OUT/runner-boot.json" 2>/dev/null || true
cat "$OUT/jvm-boot.json" "$OUT/runner-boot.json" 2>/dev/null || true

echo "=== warm-up, so the first timed run is not the one that wakes the free API"
python3 quality/e2e/bench/measure.py maestro-runner test "$FLOWS/01-home.yaml" --output "$OUT/warmup" > "$OUT/warmup.json" 2>&1 || true
tail -2 "$OUT/warmup.json"

echo "=== JVM path: Maestro CLI on $FLOWS"
python3 quality/e2e/bench/measure.py maestro test --format JUNIT --output "$OUT/jvm.xml" "$FLOWS" > "$OUT/jvm.json" 2> "$OUT/jvm.err"
tail -20 "$OUT/jvm.err"

echo "=== free path: maestro-runner on the same flows"
python3 quality/e2e/bench/measure.py maestro-runner test "$FLOWS" --format junit --output "$OUT/runner.xml" > "$OUT/runner.json" 2> "$OUT/runner.err"
tail -20 "$OUT/runner.err"

echo "=== the comparison"
python3 quality/e2e/bench/summary.py "$OUT"
