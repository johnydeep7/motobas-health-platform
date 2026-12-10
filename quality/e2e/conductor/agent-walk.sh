#!/usr/bin/env bash
# An agent driving the real app on the emulator, one act at a time, reading the screen back between actions, with
# conductor's recorder writing the YAML as it goes. The file it produces is what the app job replays on every run,
# so the flow keeps working with no agent in the loop.
#
# Runs inside the Android emulator step of .github/workflows/app-e2e.yml, where adb sees exactly one device.
# Everything it touches is read-only: it opens screens and reads them, it never books and never signs in.
#
# Usage: agent-walk.sh [apk] [out-flow]
set -uo pipefail

APK="${1:-/tmp/app.apk}"
FLOW="${2:-/tmp/04-home-to-place.recorded.yaml}"
SHOTS="${SHOTS_DIR:-/tmp/shots}"
APP=com.motobas.health
mkdir -p "$SHOTS" "$(dirname "$FLOW")"

step() { printf '\n=== %s\n' "$*"; }
screen() { printf -- '--- the screen right now:\n'; conductor inspect 2>&1 | head -35 || true; }

finish() {
  step "stop the recording and print the flow it wrote"
  conductor flow record finish 2>&1 || true
  if [ -s "$FLOW" ]; then
    printf -- '--- %s:\n' "$FLOW"
    cat "$FLOW"
  else
    echo "the recorder wrote nothing to $FLOW"
  fi
}
trap finish EXIT

step "the device the agent gets"
adb devices
conductor list-devices || true

step "install the shipped APK and wipe its state, so the walk starts where a new patient starts"
adb install -r "$APK" || exit 1
adb shell pm clear "$APP" || true
adb shell settings put global window_animation_scale 0 || true
adb shell settings put global transition_animation_scale 0 || true
adb shell settings put global animator_duration_scale 0 || true

step "start recording"
conductor daemon-start 2>&1 | head -3 || true
conductor flow record start --out "$FLOW" || exit 1

step "1. launch the app"
conductor launch-app "$APP" || exit 1
sleep 6
screen
conductor assert-visible "دليل مطوبس الطبي" --timeout 120000 || exit 1
conductor take-screenshot --output "$SHOTS/rec-01-home.png" || true

step "2. scroll to the directory card at the bottom of the home list"
conductor scroll-until-visible "دليل الأماكن الطبية" --direction down --timeout 60000 || exit 1
screen

step "3. tap the directory button (the second node with that text: the title is the first)"
# Not fatal: on the 320x640 emulator the footer card's button sits at the edge of the screen and the tap is
# flaky until the short-viewport card layout lands (PR #24). The recording still ends up with the steps it got.
conductor tap-on "دليل الأماكن الطبية" --index 1 || true
sleep 5
conductor assert-visible "ابحث في الدليل" --timeout 90000 || echo "the directory did not open this time; the recording ends with the steps it got"
conductor take-screenshot --output "$SHOTS/rec-02-directory.png" || true
screen

step "4. narrow the list with the kind filter, which needs no keyboard"
conductor tap-on "عيادة" || true
sleep 4
conductor take-screenshot --output "$SHOTS/rec-03-directory-clinics.png" || true
screen

# The walk stops here. Step 5 (opening the first place card) did not get through: on this 320x640 emulator the
# card's "كل التفاصيل" line never came into view even after a 60s scroll, so the recorded flow ends at the
# directory with the kind filter applied. The place page itself is covered by 02-clinic-page.yaml.
