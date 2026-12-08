#!/usr/bin/env python3
"""Drives the Motobas APK on the Android emulator the CI runner already booted.

The runner provides `adb` with exactly one device. This script installs the APK, opens the app and walks the two
things the release is about: the place page with its catalogue, offers, photos and availability, and a clinic-wide
owner signing in to the staff screens. Every step saves a screenshot under /tmp/shots and prints what the UI tree
says, so a failing run still explains itself.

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
        fh.write(subprocess.run(["adb", "exec-out", "screencap", "-p"], capture_output=True, timeout=120).stdout)
    print(f"screenshot {path} ({os.path.getsize(path)} bytes)")
    return path


def tree():
    """Every node's text and content description with its bounds, from the current screen."""
    adb("shell", "uiautomator", "dump", "/sdcard/ui.xml")
    r = adb("shell", "cat", "/sdcard/ui.xml")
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
        nodes.append({"text": text, "desc": desc, "x": (x1 + x2) // 2, "y": (y1 + y2) // 2, "box": (x1, y1, x2, y2)})
    return nodes


def texts():
    return [n["text"] or n["desc"] for n in tree()]


def dismiss_system_dialog():
    """A software-emulated device throws 'System UI isn't responding' dialogs; 'Wait' keeps the app alive."""
    for needle in ("isn't responding", "not responding", "Responding"):
        for n in tree():
            if needle in (n["text"] or ""):
                for want in ("Wait", "انتظار"):
                    w = find(tree(), want)
                    if w:
                        adb("shell", "input", "tap", str(w["x"]), str(w["y"]))
                        print("dismissed a system dialog with", want)
                        time.sleep(3)
                        return True
    return False


def wait_for(predicate, what, tries=60, pause=3.0):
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


def find(nodes, needle):
    for n in nodes:
        if needle in (n["text"] or "") or needle in (n["desc"] or ""):
            return n
    return None


def tap(needle, what=None, tries=30, pause=3.0):
    what = what or needle
    node = wait_for(lambda ns: find(ns, needle), what, tries=tries, pause=pause)
    if not node:
        return False
    adb("shell", "input", "tap", str(node["x"]), str(node["y"]))
    time.sleep(3.0)
    return True


def type_into(label, value):
    if not tap(label, f"field {label}"):
        return False
    adb("shell", "input", "text", value.replace(" ", "%s"))
    time.sleep(0.6)
    return True


def swipe_up(times=1):
    for _ in range(times):
        adb("shell", "input", "swipe", "540", "1600", "540", "700", "300")
        time.sleep(1.0)


def expect(needle, what, tries=40, pause=3.0):
    ok = wait_for(lambda ns: find(ns, needle), what, tries=tries, pause=pause)
    return bool(ok)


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
    for setting in ("hide_error_dialogs 1", "window_animation_scale 0", "transition_animation_scale 0", "animator_duration_scale 0"):
        adb("shell", "settings", "put", "global", *setting.split())
    adb("shell", "monkey", "-p", PKG, "-c", "android.intent.category.LAUNCHER", "1")
    # A software-emulated (TCG) device is slow to draw the first frame; give it room.
    time.sleep(45)
    shot("01-home.png")
    expect("ابحث", "the search field", tries=40)
    # The first call after the free server slept can take a minute; the app says so itself.
    if not expect("بيانات العيادة", "a service result with its clinic button", tries=45, pause=3.0):
        print("no results yet; tapping the children category to force a query")
        tap("أطفال", "the children category chip", tries=6)
        if not expect("بيانات العيادة", "a service result with its clinic button", tries=40, pause=3.0):
            print("trying a retry tap on the retry button")
            tap("إعادة المحاولة", "retry", tries=3)
            expect("بيانات العيادة", "a service result with its clinic button", tries=40, pause=3.0)

    tap("بيانات العيادة", "the clinic page button")
    expect("الخدمات والحجز", "the place page services heading", tries=30)
    shot("02-place-top.png")
    print("place page says:", texts()[:30])

    # The offers band and the photo strip sit above the catalogue; the catalogue itself needs a scroll.
    swipe_up(2)
    shot("03-place-catalogue.png")
    print("catalogue area says:", texts()[:30])
    found_items = any(t in ("متوفر", "غير متوفر") for t in texts())
    if not found_items:
        swipe_up(2)
        shot("04-place-catalogue-more.png")
        found_items = any(t in ("متوفر", "غير متوفر") for t in texts())
    if found_items:
        print("availability badges are on screen")
    else:
        FAILURES.append("no availability badge on the place page")
    swipe_up(3)
    shot("05-place-hours.png")

    # Staff: the same account shape that used to be refused, a member with no branch.
    tap("الفريق", "the staff tab")
    expect("دخول الموظفين", "the staff sign-in screen", tries=20)
    shot("06-staff-login.png")
    if not EMAIL or not PASSWORD:
        FAILURES.append("no owner credentials in the environment")
    else:
        type_into("البريد أو الموبايل", EMAIL)
        type_into("كلمة المرور", PASSWORD)
        shot("07-staff-filled.png")
        tap("دخول", "the sign-in button")
        if expect("الحجوزات", "the staff bookings screen after signing in", tries=30, pause=3.0):
            shot("08-staff-signed-in.png")
            print("staff screen says:", texts()[:25])
            if any("مش مربوط بفرع" in t for t in texts()):
                FAILURES.append("the clinic-wide owner was still told the account is not linked to a branch")
            if tap("مواعيد العمل", "the hours screen", tries=10):
                expect("مواعيد العمل", "the hours editor", tries=15)
                shot("09-staff-hours.png")
                print("hours screen says:", texts()[:25])
            else:
                FAILURES.append("the hours screen is not reachable for this account")
            if tap("حجز تليفون", "the phone booking screen", tries=8):
                expect("حجز تليفون", "the phone booking form", tries=15)
                shot("10-staff-phone-booking.png")

    print("\nFAILURES:" if FAILURES else "\nall checks passed")
    for f in FAILURES:
        print(" -", f)
    return 1 if FAILURES else 0


if __name__ == "__main__":
    sys.exit(main())
