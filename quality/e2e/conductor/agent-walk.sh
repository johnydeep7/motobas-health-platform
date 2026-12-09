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
FLOW="${2:-quality/e2e/flows/app/04-home-to-place.recorded.yaml}"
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
conductor tap-on "دليل الأماكن الطبية" --index 1 || exit 1
sleep 5
conductor assert-visible "ابحث في الدليل" --timeout 90000 || exit 1
conductor take-screenshot --output "$SHOTS/rec-02-directory.png" || true
screen

step "4. narrow the list with the kind filter, which needs no keyboard"
conductor tap-on "عيادة" || true
sleep 4
conductor take-screenshot --output "$SHOTS/rec-03-directory-clinics.png" || true
screen

step "5. open the first place card"
conductor scroll-until-visible "كل التفاصيل" --direction down --timeout 60000 || exit 1
conductor tap-on "كل التفاصيل" || exit 1
sleep 5
conductor assert-visible "صفحة المكان" --timeout 90000 || exit 1
conductor take-screenshot --output "$SHOTS/rec-04-place.png" || true
screen

step "6. read the place page down to its hours"
conductor scroll-until-visible "مواعيد العمل" --direction down --timeout 60000 || true
conductor take-screenshot --output "$SHOTS/rec-05-place-hours.png" || true
screen
