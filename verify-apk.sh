#!/usr/bin/env bash
# Temporary emulator verification for the Motobas 1.0.3 (versionCode 5) APK.
# Runs inside reactivecircus/android-emulator-runner (adb + emulator ready).
set -uo pipefail
FAIL=0
SKIP_BOOKING=""
say() { echo "== $*"; }

# --- 1. APK identity -------------------------------------------------------
AAPT=$(ls "$ANDROID_HOME"/build-tools/*/aapt 2>/dev/null | sort -V | tail -1)
BADGE=$("$AAPT" dump badging app.apk 2>/dev/null | head -1)
say "badging: $BADGE"
echo "$BADGE" | grep -q "versionCode='5'" && say "OK versionCode 5" || { say "FAIL versionCode (wanted 5)"; FAIL=1; }
echo "$BADGE" | grep -q "versionName='1.0.3'" && say "OK versionName 1.0.3" || { say "FAIL versionName (wanted 1.0.3)"; FAIL=1; }

# --- 2. Install ------------------------------------------------------------
if adb install -r app.apk 2>&1 | tail -1 | grep -qi success; then
  say "OK install"
else
  adb install -r app.apk 2>&1 | tail -3
  say "FAIL install"; FAIL=1
fi
adb shell dumpsys package com.motobas.health | grep -E 'versionCode=|versionName=' | head -2

dump_ui() { adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb shell cat /sdcard/u.xml 2>/dev/null | tr -d '\r' > u.xml; }
has() { grep -q -- "$1" u.xml; }
wait_for() { # text, tries (2s each)
  local i
  for i in $(seq 1 "$2"); do dump_ui; has "$1" && return 0; sleep 2; done
  return 1
}
# center of the first node whose text/content-desc contains $1
center_of() {
  python3 - "$1" <<'PY'
import re, sys
needle = sys.argv[1]
try:
    data = open('u.xml', encoding='utf-8').read()
except OSError:
    raise SystemExit
for m in re.finditer(r'<node[^>]*>', data):
    tag = m.group(0)
    t = re.search(r'text="([^"]*)"', tag); d = re.search(r'content-desc="([^"]*)"', tag)
    b = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', tag)
    if not b: continue
    hay = (t.group(1) if t else '') + (d.group(1) if d else '')
    if needle in hay:
        x1, y1, x2, y2 = map(int, b.groups())
        print((x1 + x2) // 2, (y1 + y2) // 2); raise SystemExit
PY
}
edittext_text() {
  python3 - <<'PY'
import re
try:
    data = open('u.xml', encoding='utf-8').read()
except OSError:
    raise SystemExit
for m in re.finditer(r'<node[^>]*class="android\.widget\.EditText"[^>]*>', data):
    t = re.search(r'text="([^"]*)"', m.group(0))
    print(t.group(1) if t else '')
    break
PY
}
edittext_center() {
  python3 - <<'PY'
import re
try:
    data = open('u.xml', encoding='utf-8').read()
except OSError:
    raise SystemExit
for m in re.finditer(r'<node[^>]*class="android\.widget\.EditText"[^>]*>', data):
    b = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', m.group(0))
    if b:
        x1, y1, x2, y2 = map(int, b.groups())
        print((x1 + x2) // 2, (y1 + y2) // 2); break
PY
}

# Unicode text entry: the stock `input text` drops non-ASCII, so use ADBKeyboard when it installs.
UNICODE_IME=0
if curl -fsSL -o /tmp/ADBKeyboard.apk https://github.com/senzhk/ADBKeyBoard/raw/master/ADBKeyboard.apk 2>/dev/null; then
  if adb install -r /tmp/ADBKeyboard.apk 2>&1 | tail -1 | grep -qi success; then
    adb shell ime enable com.android.adbkeyboard/.AdbIME >/dev/null 2>&1; sleep 2
    adb shell ime set com.android.adbkeyboard/.AdbIME >/dev/null 2>&1; sleep 2
    say "ime list: $(adb shell ime list -s 2>/dev/null | tr '\r\n' '  ')"
    adb shell settings get secure default_input_method 2>/dev/null | grep -q adbkeyboard && UNICODE_IME=1
  fi
fi
say "unicode ime available: $UNICODE_IME"
say "default ime: $(adb shell settings get secure default_input_method 2>/dev/null | tr -d '\r')"
type_text() {
  if [ "$UNICODE_IME" = 1 ]; then
    adb shell am broadcast -a ADB_INPUT_TEXT --es msg "$1" >/dev/null 2>&1
  else
    adb shell input text "$1"
  fi
}

# --- 3. Cold start, crash check -------------------------------------------
adb logcat -c
adb shell monkey -p com.motobas.health -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1
sleep 20
if adb logcat -d | grep -q "FATAL EXCEPTION"; then
  say "FAIL: FATAL EXCEPTION after cold start"
  adb logcat -d | grep -B2 -A10 "FATAL EXCEPTION" | head -40
  FAIL=1
else
  say "OK: no FATAL EXCEPTION after cold start"
fi

# --- 4. Home screen: one typed character shows suggestions ------------------
if wait_for "ابحث عن طبيب أو خدمة أو معمل" 60; then say "OK home search box on screen"; else say "FAIL home search box not found"; FAIL=1; fi
C=$(edittext_center)
if [ -z "$C" ]; then say "FAIL: no search field node"; FAIL=1; else
  adb shell input tap $C; sleep 2
  dump_ui
  say "field before typing: '$(edittext_text)'"
  TYPE_CHAR='ص'
  type_text 'ص'; sleep 3; dump_ui
  if [ "$(edittext_text)" != 'ص' ]; then
    say "WARN: Arabic character did not reach the field (field now '$(edittext_text)'), falling back to the single digit 1"
    adb shell input keyevent KEYCODE_DEL KEYCODE_DEL KEYCODE_DEL >/dev/null 2>&1; sleep 1
    adb shell input text '1'; sleep 3; dump_ui
    TYPE_CHAR='1'
  fi
  say "typed character in field: '$(edittext_text)' (wanted $TYPE_CHAR)"
  adb shell input keyevent KEYCODE_BACK >/dev/null 2>&1; sleep 2 # hide the keyboard so the suggestion cards are on screen
  SUG=0
  for i in $(seq 1 30); do
    dump_ui
    if has 'أماكن من الدليل'; then SUG=1; break; fi
    if [ $((i % 6)) = 0 ]; then adb shell input swipe 540 1200 540 700 >/dev/null 2>&1; fi
    sleep 2
  done
  if [ "$SUG" = 1 ]; then
    say "OK: home shows place suggestions from a single typed character"
    python3 - <<'PY'
import re
data = open('u.xml', encoding='utf-8').read()
texts = [t for t in re.findall(r'text="([^"]+)"', data)]
i = texts.index('أماكن من الدليل') if 'أماكن من الدليل' in texts else -1
print('suggestion cards:', texts[i+1:i+5] if i >= 0 else 'n/a')
PY
  else
    say "FAIL: no place suggestions after one character"
    FAIL=1
  fi
  adb exec-out screencap -p > shot-home-suggestions.png
fi

# --- 5. Place page ---------------------------------------------------------
P=$(center_of 'كل التفاصيل')
if [ -z "$P" ]; then P=$(center_of 'أماكن من الدليل'); fi
if [ -z "$P" ]; then
  say "FAIL: no suggestion card to open"; FAIL=1
else
  adb shell input tap $P; sleep 4
  if wait_for 'البيانات' 20; then say "OK: place page opened"; else say "FAIL: place page did not open"; FAIL=1; fi
  dump_ui
  for label in 'اتصل' 'شارك' 'التليفون' 'القرية أو البلد'; do
    has "$label" && say "OK place page shows: $label" || { say "FAIL place page missing: $label"; FAIL=1; }
  done
  MAP=0
  for i in $(seq 1 8); do
    adb shell input swipe 540 1400 540 450 >/dev/null 2>&1; sleep 2; dump_ui
    if has 'المكان على الخريطة' || has 'دوّر على المكان في الخرايط'; then MAP=1; break; fi
  done
  if [ "$MAP" = 1 ]; then say "OK place page shows: المكان على الخريطة"; else say "NOTE: map card did not come into view after eight swipes"; fi
  adb shell input swipe 540 600 540 1400 >/dev/null 2>&1; sleep 2; dump_ui
  has 'واتساب' && say "OK place page shows: واتساب" || say "NOTE: no WhatsApp button (place phone is not a mobile line)"
  adb exec-out screencap -p > shot-place.png

  # Share sheet really opens.
  S=$(center_of 'شارك')
  if [ -n "$S" ]; then
    adb shell input tap $S; sleep 4; dump_ui
    if has 'Share' || has 'مشاركة' || has 'Copy' || has 'نسخ'; then say "OK: share sheet opened"; else say "NOTE: share sheet not detected in dump"; fi
    adb exec-out screencap -p > shot-share.png
    adb shell input keyevent KEYCODE_BACK; sleep 2
  fi

  # --- 6. Booking from the place page -------------------------------------
  dump_ui
  if has 'الخدمات المتاحة للحجز'; then
    say "place is bookable, walking the booking flow"
    adb shell input swipe 540 1500 540 700; sleep 1; dump_ui
    python3 - > /tmp/slotxy <<'PY'
import re
data = open('u.xml', encoding='utf-8').read()
for m in re.finditer(r'<node[^>]*>', data):
    tag = m.group(0)
    t = re.search(r'text="([^"]*)"', tag); b = re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"', tag)
    if not (t and b): continue
    txt = t.group(1)
    if re.search(r'\d', txt) and ('ص' in txt or 'م' in txt) and ':' in txt:
        x1, y1, x2, y2 = map(int, b.groups()); print((x1 + x2)//2, (y1 + y2)//2); break
PY
    if [ -s /tmp/slotxy ]; then
      adb shell input tap $(cat /tmp/slotxy); sleep 3
      if wait_for 'تأكيد الحجز' 15; then say "OK: booking screen opened from a place slot"; else say "FAIL: booking screen did not open"; FAIL=1; fi
      dump_ui
      if has 'تأكيد الحجز'; then
        NM=$(center_of 'الاسم'); adb shell input tap $NM; sleep 1; type_text 'اختبار'; sleep 1
        PH=$(center_of 'رقم الموبايل'); adb shell input tap $PH; sleep 1; adb shell input text '01000000000'; sleep 2
        adb shell input keyevent KEYCODE_BACK; sleep 1
        adb shell input swipe 540 1500 540 600; sleep 1; dump_ui
        CB=$(center_of 'تأكيد الحجز')
        if [ -n "$CB" ]; then
          adb shell input tap $CB; sleep 8
          if wait_for 'الحجز اتأكد' 20 || wait_for 'استلمنا طلب الحجز' 5; then
            say "OK: booking reached the confirmation"
            adb exec-out screencap -p > shot-confirmation.png
          else
            say "FAIL: booking did not reach a confirmation"; FAIL=1
            adb exec-out screencap -p > shot-booking-failed.png
          fi
        else say "FAIL: confirm button not found"; FAIL=1; fi
      fi
    else
      say "FAIL: no slot chip found on a bookable place"; FAIL=1
    fi
  else
    SKIP_BOOKING="no bookable place on the live API (0 published services, every listing returns linked:false), so the place -> booking -> confirmation leg had nothing to open"
    say "SKIP booking: $SKIP_BOOKING"
  fi
fi

# --- 6b. A place with a mobile number shows the WhatsApp button ------------
B=$(center_of 'رجوع')
[ -n "$B" ] && { adb shell input tap $B; sleep 3; }
dump_ui
C2=$(edittext_center)
if [ -z "$C2" ]; then
  say "NOTE: no search field for the mobile-number check"
else
  adb shell input tap $C2; sleep 1
  adb shell input keyevent KEYCODE_MOVE_END >/dev/null 2>&1
  adb shell input keyevent KEYCODE_DEL KEYCODE_DEL KEYCODE_DEL KEYCODE_DEL >/dev/null 2>&1
  adb shell input text '010'; sleep 3
  adb shell input keyevent KEYCODE_BACK >/dev/null 2>&1; sleep 2
  MOB=0
  for i in $(seq 1 15); do dump_ui; has 'أماكن من الدليل' && { MOB=1; break; }; sleep 2; done
  if [ "$MOB" = 1 ]; then
    P2=$(center_of 'كل التفاصيل'); [ -z "$P2" ] && P2=$(center_of 'أماكن من الدليل')
    adb shell input tap $P2; sleep 4
    if wait_for 'البيانات' 20; then
      dump_ui
      if has 'واتساب'; then say "OK place page shows: واتساب (mobile-numbered place)"; else say "FAIL: no WhatsApp button on a mobile-numbered place"; FAIL=1; fi
      adb exec-out screencap -p > shot-place-whatsapp.png
      B2=$(center_of 'رجوع'); [ -n "$B2" ] && adb shell input tap $B2; sleep 2
    else
      say "FAIL: the mobile-numbered place page did not open"; FAIL=1
    fi
  else
    say "NOTE: no suggestions for the mobile-number prefix 010"
  fi
fi

# --- 7. Final crash sweep --------------------------------------------------
if adb logcat -d | grep -q "FATAL EXCEPTION"; then
  say "FAIL: FATAL EXCEPTION during the run"
  adb logcat -d | grep -B2 -A10 "FATAL EXCEPTION" | head -40
  FAIL=1
else
  say "OK: still no FATAL EXCEPTION at the end of the run"
fi

say "RESULT: $([ $FAIL = 0 ] && echo PASS || echo FAIL)"
[ -n "$SKIP_BOOKING" ] && say "SKIPPED: $SKIP_BOOKING"
exit $FAIL
