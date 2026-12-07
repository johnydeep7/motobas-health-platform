set +e
dump() { adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb pull /sdcard/u.xml u.xml >/dev/null 2>&1; }
adb install -r app.apk | tee install.txt
adb shell dumpsys package com.motobas.health | grep -E "versionName|versionCode" | tee version.txt
adb shell settings put global hide_error_dialogs 1
adb logcat -c
adb shell am start -W -n com.motobas.health/.MainActivity | tee start.txt
sleep 40
python3 tap.py "Wait"; sleep 2
python3 tap.py "Wait"; sleep 1
dump; cp u.xml ui-home.xml
adb exec-out screencap -p > s1-home.png
python3 tap_edit.py
sleep 2
adb shell input text "h"
sleep 5
dump; cp u.xml ui-search-one.xml
adb exec-out screencap -p > s2-search-one-char.png
python3 check.py "أماكن من الدليل" | tee search-one-char.txt
adb shell input text "orus"
sleep 4
adb shell input keyevent 4
sleep 3
dump; cp u.xml ui-search-horus.xml
adb exec-out screencap -p > s3-search-horus.png
for i in 1 2 3 4; do
  dump
  if grep -q "كل التفاصيل" u.xml; then python3 tap.py "كل التفاصيل"; echo "tapped details on attempt $i"; break; fi
  adb shell input swipe 540 1600 540 900 300
  sleep 2
done
sleep 8
for i in 1 2 3 4 5 6; do
  dump
  if grep -q "مواعيد العمل" u.xml; then echo "hours card visible after $i dumps"; break; fi
  adb shell input swipe 540 1700 540 900 300
  sleep 2
done
cp u.xml ui-place.xml
adb exec-out screencap -p > s4-place-hours.png
python3 check.py "مواعيد العمل" | tee hours-card.txt
python3 check.py "إلى" | tee hours-times.txt
python3 check.py "Horus Dental Clinic" | tee place-name.txt
python3 check.py "البيانات" | tee place-data.txt
echo "PID_end=$(adb shell pidof com.motobas.health)" | tee pid.txt
adb logcat -d > logcat.txt
grep -iE "FATAL EXCEPTION" logcat.txt | head -30 > fatals.txt
echo "fatals: $(wc -l < fatals.txt)"
