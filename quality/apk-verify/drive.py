#!/usr/bin/env python3
"""Drives the Motobas APK on the Android emulator the CI runner already booted.

The runner provides `adb` with exactly one device. This script installs the APK, opens the app and walks the two
things the release is about: the place page with its catalogue, offers, photos and availability, and a clinic-wide
owner signing in to the staff screens. Every step saves a screenshot under /tmp/shots and prints what the UI tree
says, so a failing run still explains itself.

The runner has no hardware accelerator, so the emulator runs on TCG (software emulation). Everything here is paced
for that: generous waits, system dialogs dismissed rather than obeyed, and text typed in small chunks.

Usage: python3 drive.py [--apk /tmp/app.apk]
"""
import os
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET

PKG = "com.motobas.health"
SHOTS = "/tmp/shots"
EMAIL = os.environ.get("MOTOBAS_OWNER_EMAIL", "")
PASSWORD = os.environ.get("MOTOBAS_OWNER_PASSWORD", "")
FAILURES = []
SEEN = []


def sh(*args, timeout=120, check=False):
    r = subprocess.run(args, capture_output=True, text=True, timeout=timeout)
    if check and r.returncode != 0:
        raise RuntimeError(f"{' '.join(args)} failed: {r.stderr.strip() or r.stdout.strip()}")
    return r


def adb(*args, **kw):
    return sh("adb", *args, **kw)


def shot(name):
    os.makedirs(SHOTS, exist_ok=True)
    path = os.path.join(SHOTS, name)
    with open(path, "wb") as fh:
        fh.write(subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=180).stdout)
    print(f"screenshot {path} ({os.path.getsize(path)} bytes)")
    return path


def tree():
    """Every visible node's text, content description, class and centre, from the current screen."""
    adb("shell", "uiautomator", "dump", "/sdcard/ui.xml", timeout=180)
    r = adb("shell", "cat", "/sdcard/ui.xml", timeout=120)
    try:
        root = ET.fromstring(r.stdout)
    except ET.ParseError:
        return []
    nodes = []
    for n in root.iter("node"):
        text = (n.get("text") or "").strip()
        desc = (n.get("content-desc") or "").strip()
        bounds = n.get("bounds") or ""
        m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", bounds)
        if not (text or desc) or not m:
            continue
        x1, y1, x2, y2 = map(int, m.groups())
        nodes.append({
            "text": text,
            "desc": desc,
            "cls": n.get("class") or "",
            "x": (x1 + x2) // 2,
            "y": (y1 + y2) // 2,
        })
    return nodes


def texts(nodes=None):
    nodes = tree() if nodes is None else nodes
    return [n["text"] or n["desc"] for n in nodes]


def find(nodes, needle):
    for n in nodes:
        if needle in (n["text"] or "") or needle in (n["desc"] or ""):
            return n
    return None


def dismiss_system_dialog():
    """A software-emulated device throws 'System UI isn't responding' dialogs; 'Wait' keeps the app alive."""
    nodes = tree()
    if not any("responding" in (n["text"] or "") for n in nodes):
        return False
    for want in ("Wait", "انتظار"):
        w = find(nodes, want)
        if w:
            adb("shell", "input", "tap", str(w["x"]), str(w["y"]))
            print("dismissed a system dialog with", want)
            time.sleep(3)
            return True
    return False


def wait_for(predicate, what, tries=40, pause=3.0):
    for i in range(tries):
        nodes = tree()
        hit = predicate(nodes)
        if hit:
            return hit
        if i % 3 == 0:
            dismiss_system_dialog()
        time.sleep(pause)
    FAILURES.append(f"never saw {what}")
    print(f"MISSING: {what}. Screen says: {texts()[:25]}")
    shot(f"missing-{re.sub(r'[^a-z0-9]+', '-', what.lower())[:40]}.png")
    return None


def tap_node(node, what, pause=3.0):
    adb("shell", "input", "tap", str(node["x"]), str(node["y"]))
    print(f"tapped {what}")
    time.sleep(pause)


def tap(needle, what=None, tries=25, pause=3.0):
    what = what or needle
    node = wait_for(lambda ns: find(ns, needle), what, tries=tries, pause=pause)
    if not node:
        return False
    tap_node(node, what)
    return True


def swipe_up(times=1, pause=2.0):
    for _ in range(times):
        adb("shell", "input", "swipe", "540", "1500", "540", "650", "300")
        time.sleep(pause)


def collect(swipes=4, pause=2.0):
    """Read the screen, then keep scrolling and reading, so assertions do not depend on one viewport."""
    out = []
    for i in range(swipes + 1):
        out.extend(texts())
        if i < swipes:
            swipe_up(1, pause)
    SEEN.extend(out)
    return out


def edit_fields(nodes):
    return [n for n in nodes if "EditText" in n["cls"]]


def type_ascii(text, chunk=4, pause=1.2):
    """`adb shell input text` only carries ASCII, and drops characters on a slow device, so send it in pieces."""
    for i in range(0, len(text), chunk):
        adb("shell", "input", "text", text[i:i + chunk].replace(" ", "%s"))
        time.sleep(pause)


def fill_field(index, value, label):
    nodes = tree()
    fields = edit_fields(nodes)
    if len(fields) <= index:
        FAILURES.append(f"no {label} field on screen")
        print(f"MISSING: the {label} field. Screen says: {texts(nodes)[:20]}")
        return False
    node = fields[index]
    tap_node(node, f"the {label} field", pause=2.0)
    type_ascii(value)
    time.sleep(1.0)
    print(f"{label} field now reads: {[n['text'] for n in edit_fields(tree())]}")
    return True


def expect(needle, what, tries=30, pause=3.0):
    return bool(wait_for(lambda ns: find(ns, needle), what, tries=tries, pause=pause))


def check(haystack, needle, what):
    if any(needle in t for t in haystack):
        print(f"ok: {what}")
        return True
    FAILURES.append(what)
    print(f"MISSING: {what}")
    return False


def main():
    apk = "/tmp/app.apk"
    if "--apk" in sys.argv:
        apk = sys.argv[sys.argv.index("--apk") + 1]
    print("device:", adb("shell", "getprop", "ro.product.model").stdout.strip())
    # On a software-emulated (TCG) device dexopt is the expensive part of an install, so ask for verify-only
    # compilation when the image allows it, and push the APK instead of streaming it.
    adb("root", timeout=120)
    time.sleep(3)
    print("dexopt:", adb("shell", "setprop", "pm.dexopt.install", "verify").stdout.strip())
    print("install:", adb("install", "-r", "--no-streaming", apk, timeout=2400).stdout.strip())

    # A fresh install leaves no data behind, so this is the first open the user would see.
    adb("shell", "pm", "clear", PKG)
    # Software emulation is slow enough that Android raises its own ANR dialogs over the app; hide them so the
    # screenshots show the app rather than a system dialog, and keep the driver's own 'Wait' taps as a fallback.
    for setting in ("hide_error_dialogs 1", "window_animation_scale 0", "transition_animation_scale 0",
                    "animator_duration_scale 0"):
        adb("shell", "settings", "put", "global", *setting.split())
    adb("shell", "monkey", "-p", PKG, "-c", "android.intent.category.LAUNCHER", "1")
    time.sleep(40)
    shot("01-home.png")
    expect("ابحث عن طبيب", "the search field", tries=40)
    print("home says:", texts()[:20])

    # Filter to the children category with a chip: the search box cannot take Arabic from `adb input text`.
    tap("أطفال", "the children category chip", tries=15)
    if not wait_for(lambda ns: find(ns, "بيانات العيادة"), "a service result with its clinic button", tries=30):
        print("no result yet; tapping the retry button the app shows after a cold server start")
        tap("إعادة المحاولة", "retry", tries=5)
        wait_for(lambda ns: find(ns, "بيانات العيادة"), "a service result with its clinic button", tries=30)

    # The clinic card can sit below the fold; scroll until its button is on screen.
    button = None
    for _ in range(4):
        nodes = tree()
        button = find(nodes, "بيانات العيادة")
        if button:
            break
        swipe_up(1, 2.0)
    if not button:
        FAILURES.append("the place page button never came on screen")
        print("no بيانات العيادة button. Screen says:", texts()[:30])
        shot("missing-place-button.png")
    else:
        tap_node(button, "the place page button", pause=4.0)
        expect("الخدمات والحجز", "the place page services heading", tries=30)
        shot("02-place-top.png")
        print("place page says:", texts()[:30])
        page = collect(swipes=5, pause=2.0)
        shot("03-place-catalogue.png")
        print("place page after scrolling says:", page[:40])
        check(page, "خصم", "the offers band shows the clinic's offer")
        check(page, "متابعة نمو الطفل", "the catalogue lists the first catalogue item")
        check(page, "تطعيمات الأطفال", "the catalogue lists the second catalogue item")
        check(page, "150", "the first catalogue item shows its price")
        check(page, "200", "the second catalogue item shows its price")
        check(page, "متوفر", "an available badge is shown")
        check(page, "غير متوفر", "a not-available badge is shown")
        check(page, "كشف عام", "the services list shows the bookable service")
        swipe_up(3, 2.0)
        shot("04-place-hours.png")
        hours = collect(swipes=3, pause=2.0)
        check(hours, "مواعيد", "the hours section is on the place page")

    # Staff: the same account shape that used to be refused, a member with no branch.
    tap("الفريق", "the staff tab", tries=15)
    expect("دخول الموظفين", "the staff sign-in screen", tries=25)
    shot("05-staff-login.png")
    if not EMAIL or not PASSWORD:
        FAILURES.append("no owner credentials in the environment")
    else:
        fill_field(0, EMAIL, "email")
        adb("shell", "input", "keyevent", "4")  # close the keyboard so the second field keeps its place
        time.sleep(2)
        fill_field(1, PASSWORD, "password")
        adb("shell", "input", "keyevent", "4")
        time.sleep(2)
        shot("06-staff-filled.png")
        print("sign-in screen says:", texts()[:20])
        tap("دخول", "the sign-in button", tries=10, pause=6.0)
        if expect("الحجوزات", "the staff bookings screen after signing in", tries=40):
            shot("07-staff-signed-in.png")
            print("staff screen says:", texts()[:25])
            if any("مش مربوط بفرع" in t for t in texts()):
                FAILURES.append("the clinic-wide owner was still told the account is not linked to a branch")
            if tap("مواعيد العمل", "the hours screen", tries=12):
                expect("مواعيد العمل", "the hours editor", tries=20)
                shot("08-staff-hours.png")
                print("hours screen says:", texts()[:25])
            else:
                FAILURES.append("the hours screen is not reachable for this account")
            if tap("حجز تليفون", "the phone booking screen", tries=10):
                expect("حجز تليفون", "the phone booking form", tries=20)
                shot("09-staff-phone-booking.png")
            else:
                FAILURES.append("the phone booking screen is not reachable for this account")

    print("\nFAILURES:" if FAILURES else "\nall checks passed")
    for f in FAILURES:
        print(" -", f)
    return 1 if FAILURES else 0


if __name__ == "__main__":
    sys.exit(main())
