set +e
adb install -r app.apk | tee install.txt
adb shell dumpsys package com.motobas.health | grep -E "versionName|versionCode" | tee version.txt
adb shell settings put global hide_error_dialogs 1
adb logcat -c
adb shell am start -W -n com.motobas.health/.MainActivity | tee start.txt
sleep 40
python3 tap.py "Wait"; sleep 2
python3 tap.py "Wait"; sleep 1
adb exec-out screencap -p > s1-home.png
adb shell uiautomator dump /sdcard/u.xml >/dev/null; adb pull /sdcard/u.xml ui-home.xml >/dev/null
python3 tap.py "دليل الأماكن الطبية"
sleep 25
for i in 1 2 3 4 5; do
  adb shell uiautomator dump /sdcard/u.xml >/dev/null; adb pull /sdcard/u.xml ui-directory.xml >/dev/null
  if grep -q "مكان في مطوبس" ui-directory.xml; then echo "directory loaded on attempt $i"; break; fi
  if grep -q "إعادة المحاولة" ui-directory.xml; then python3 tap.py "إعادة المحاولة"; fi
  sleep 15
done
adb exec-out screencap -p > s2-directory.png
python3 tap_edit.py
sleep 2
adb shell input text "h"
sleep 4
adb exec-out screencap -p > s3-search-one-char.png
adb shell uiautomator dump /sdcard/u.xml >/dev/null; adb pull /sdcard/u.xml ui-search-one.xml >/dev/null
python3 check.py "مكان بالفلتر ده من" | tee search-one-char.txt
adb shell input text "orus"
sleep 4
adb exec-out screencap -p > s4-search-horus.png
adb shell uiautomator dump /sdcard/u.xml >/dev/null; adb pull /sdcard/u.xml ui-search-horus.xml >/dev/null
python3 tap.py "كل التفاصيل"
sleep 8
adb exec-out screencap -p > s5-place-top.png
for i in 1 2 3 4 5; do
  adb shell uiautomator dump /sdcard/u.xml >/dev/null; adb pull /sdcard/u.xml ui-place.xml >/dev/null
  if grep -q "مواعيد العمل" ui-place.xml; then echo "hours card on screen after $i dumps"; break; fi
  adb shell input swipe 540 1600 540 700 300
  sleep 2
done
adb exec-out screencap -p > s6-place-hours.png
python3 check.py "مواعيد العمل" | tee hours-card.txt
python3 check.py "إلى" | tee hours-times.txt
python3 check.py "Horus Dental Clinic" | tee place-name.txt
echo "PID_end=$(adb shell pidof com.motobas.health)" | tee pid.txt
adb logcat -d > logcat.txt
grep -iE "FATAL EXCEPTION" logcat.txt | head -30 > fatals.txt
echo "fatals: $(wc -l < fatals.txt)"
