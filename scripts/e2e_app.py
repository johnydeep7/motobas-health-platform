"""Drive the installed Motobas APK on an emulator: search, place page, book, confirm."""
import os, re, subprocess, sys, time, xml.etree.ElementTree as ET

OUT = "shots"
os.makedirs(OUT, exist_ok=True)
step = [0]

def sh(cmd):
    return subprocess.run(cmd, shell=True, capture_output=True, text=True).stdout

def dump():
    sh("adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1")
    xml = sh("adb shell cat /sdcard/ui.xml")
    return xml

def nodes(xml):
    try:
        root = ET.fromstring(xml)
    except Exception:
        return []
    out = []
    for n in root.iter('node'):
        out.append(n.attrib)
    return out

def shot(name):
    step[0] += 1
    p = f"{OUT}/{step[0]:02d}-{name}.png"
    subprocess.run(f"adb exec-out screencap -p > {p}", shell=True)
    print("SHOT", p, flush=True)

def tap(x, y):
    sh(f"adb shell input tap {x} {y}")
    time.sleep(1.2)

def center(a):
    m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", a.get('bounds', ''))
    if not m:
        return None
    x1, y1, x2, y2 = map(int, m.groups())
    return (x1 + x2) // 2, (y1 + y2) // 2

def find(xml, needle, cls=None, idx=0):
    hits = [a for a in nodes(xml) if needle in (a.get('text') or '') + (a.get('content-desc') or '')
            and (cls is None or cls in (a.get('class') or ''))]
    return hits[idx] if len(hits) > idx else None

def tap_text(xml, needle, cls=None, idx=0):
    a = find(xml, needle, cls, idx)
    if not a:
        print("MISS", needle, flush=True); return False
    c = center(a)
    print("TAP", needle, c, flush=True)
    tap(*c); return True

def wait_text(needle, tries=12):
    for _ in range(tries):
        x = dump()
        if find(x, needle):
            return x
        time.sleep(1.5)
    return dump()

print("== launch", flush=True)
sh("adb shell monkey -p com.motobas.health -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1")
time.sleep(10)
x = dump(); shot("home")
edits = [a for a in nodes(x) if 'EditText' in (a.get('class') or '')]
if not edits:
    print("NO_SEARCH_FIELD", flush=True); print(x[:3000]); sys.exit(2)
c = center(edits[0]); tap(*c)
sh('adb shell input text "TES"'); time.sleep(3)
x = dump(); shot("search-results")
if not tap_text(x, "[TEST]"):
    print("NO_TEST_SUGGESTION", flush=True); print(x[:4000]); sys.exit(3)
time.sleep(4); x = dump(); shot("place-page")
if not tap_text(x, "كشف بموعد"):
    print("NO_SERVICE_CARD", flush=True); print(x[:4000]); sys.exit(4)
time.sleep(4); x = dump(); shot("booking-screen")
slots = [a for a in nodes(x) if re.search(r"[٠-٩]{1,2}:[٠-٩]{2}", a.get('text') or '')]
if not slots:
    print("NO_SLOTS", flush=True); print(x[:4000]); sys.exit(5)
c = center(slots[0]); print("TAP slot", c, flush=True); tap(*c)
time.sleep(2)
x = dump()
edits = [a for a in nodes(x) if 'EditText' in (a.get('class') or '')]
print("EDIT_FIELDS", len(edits), flush=True)
if len(edits) >= 2:
    tap(*center(edits[0])); sh('adb shell input text "TestApp"'); time.sleep(1)
    tap(*center(edits[1])); sh('adb shell input text "01000009999"'); time.sleep(1)
sh("adb shell input keyevent 111")  # ESC to close keyboard
time.sleep(1)
x = dump(); shot("filled")
if not tap_text(x, "تأكيد"):
    print("NO_SUBMIT", flush=True); print(x[:4000]); sys.exit(6)
time.sleep(6); x = dump(); shot("confirmation")
ok = find(x, "MTB-") or find(x, "تم") or find(x, "تأكد")
print("CONFIRMATION_FOUND", bool(ok), flush=True)
print(x[:4000], flush=True)
sys.exit(0 if ok else 7)
