"""Drive the installed Motobas APK on an emulator: open a bookable service, book a slot, reach the confirmation."""
import os, re, subprocess, sys, time, xml.etree.ElementTree as ET

OUT = "shots"
os.makedirs(OUT, exist_ok=True)
step = [0]

def sh(cmd):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True).stdout

def dump():
    sh("adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1")
    return sh("adb shell cat /sdcard/ui.xml")

def nodes(xml):
    try:
        root = ET.fromstring(xml)
    except Exception:
        return []
    return [n.attrib for n in root.iter('node')]

def shot(name):
    step[0] += 1
    p = f"{OUT}/{step[0]:02d}-{name}.png"
    subprocess.run(f"adb exec-out screencap -p > {p}", shell=True)
    print("SHOT", p, flush=True)

def center(a):
    m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", a.get('bounds', ''))
    if not m:
        return None
    x1, y1, x2, y2 = map(int, m.groups())
    return (x1 + x2) // 2, (y1 + y2) // 2

def tap(x, y):
    sh(f"adb shell input tap {x} {y}")
    time.sleep(1.5)

def find(xml, needle, idx=0):
    hits = [a for a in nodes(xml) if needle in ((a.get('text') or '') + (a.get('content-desc') or ''))]
    return hits[idx] if len(hits) > idx else None

def dismiss_anr(xml):
    for word in ("Wait", "انتظار"):
        a = find(xml, word)
        if a:
            print("ANR dismiss", word, flush=True)
            tap(*center(a)); return True
    return False

def settle(needle, tries=14, label=""):
    for i in range(tries):
        x = dump()
        if "isn't responding" in x or "لا يستجيب" in x:
            dismiss_anr(x); time.sleep(4); continue
        if find(x, needle):
            return x
        time.sleep(2)
    return dump()

print("== launch", flush=True)
sh("adb shell monkey -p com.motobas.health -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1")
time.sleep(20)
x = settle("كشف بموعد", 10)
shot("home")

if not find(x, "كشف بموعد"):
    print("NO_SERVICE_CARD", flush=True); print(x[:4000]); sys.exit(2)
tap(*center(find(x, "كشف بموعد")))
x = settle("احجز موعد", 10)
shot("service-screen")
if not find(x, "احجز موعد"):
    print("NO_BOOK_BUTTON", flush=True); print(x[:4000]); sys.exit(3)
tap(*center(find(x, "احجز موعد")))
x = settle(":", 10)  # slot chips look like ٠٩:٠٠
time.sleep(2); x = dump()
shot("booking-screen")
def slot_nodes(xml):
    return [a for a in nodes(xml) if re.search(r"[٠-٩0-9]{1,2}:[٠-٩0-9]{2}", a.get('text') or '')]
slots = slot_nodes(x)
if not slots:
    chip = find(x, "بكرة")
    print("TAP_TOMORROW", bool(chip), flush=True)
    if chip:
        tap(*center(chip)); time.sleep(3); x = dump(); shot("tomorrow")
        slots = slot_nodes(x)
if not slots:
    print("NO_SLOTS", flush=True); print(x[:4000]); sys.exit(4)
tap(*center(slots[0]))
time.sleep(2); x = dump()
edits = [a for a in nodes(x) if 'EditText' in (a.get('class') or '')]
print("EDIT_FIELDS", len(edits), flush=True)
if len(edits) >= 2:
    tap(*center(edits[0])); sh('adb shell input text "TestApp"'); time.sleep(1)
    sh("adb shell input keyevent 111"); time.sleep(1)
    x2 = dump()
    edits2 = [a for a in nodes(x2) if 'EditText' in (a.get('class') or '')]
    if len(edits2) >= 2:
        tap(*center(edits2[1])); sh('adb shell input text "01000009971"'); time.sleep(1)
    sh("adb shell input keyevent 111"); time.sleep(1)
for _ in range(2):
    sh("adb shell input swipe 540 1900 540 600 400"); time.sleep(1)
x = dump(); shot("filled")
btn = find(x, "تأكيد")
if not btn:
    print("NO_SUBMIT", flush=True); print(x[:4000]); sys.exit(5)
tap(*center(btn))
x = settle("MTB-", 12)
shot("confirmation")
ok = find(x, "MTB-") or find(x, "تم") or find(x, "تأكد")
print("CONFIRMATION_FOUND", bool(ok), flush=True)
print(x[:4000], flush=True)
sys.exit(0 if ok else 6)
