#!/usr/bin/env python3
"""Run one command and report how long it took and how much memory it peaked at.

Wall clock is measured around the child; peak RSS is the largest single child process the kernel reported for it
(ru_maxrss of RUSAGE_CHILDREN, in MiB). One process per invocation, so that is the runner's own peak, JVM heap
included when the child is the JVM. Prints one JSON line and exits with the child's status.

Usage: measure.py <command> [args...]
"""
import json
import resource
import subprocess
import sys
import time

if len(sys.argv) < 2:
    sys.exit("usage: measure.py <command> [args...]")

started = time.monotonic()
code = subprocess.call(sys.argv[1:])
wall = time.monotonic() - started
peak_mib = resource.getrusage(resource.RUSAGE_CHILDREN).ru_maxrss / 1024.0

print(json.dumps({
    "command": " ".join(sys.argv[1:]),
    "exit": code,
    "wall_seconds": round(wall, 1),
    "peak_rss_mib": round(peak_mib, 1),
}), flush=True)
sys.exit(code)
