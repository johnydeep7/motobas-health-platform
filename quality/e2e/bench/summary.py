#!/usr/bin/env python3
"""Print the comparison table from the JSON lines measure.py left in a directory."""
import json
import os
import sys

out = sys.argv[1] if len(sys.argv) > 1 else "/tmp/bench"
LABELS = [
    ("JVM Maestro CLI, three flows", "jvm.json"),
    ("maestro-runner, same three flows", "runner.json"),
    ("JVM Maestro CLI, start only", "jvm-boot.json"),
    ("maestro-runner, start only", "runner-boot.json"),
]

rows = []
for label, name in LABELS:
    path = os.path.join(out, name)
    if not os.path.exists(path):
        continue
    with open(path) as fh:
        lines = [l for l in fh if l.strip().startswith("{")]
    if not lines:
        continue
    d = json.loads(lines[-1])
    rows.append((label, d["wall_seconds"], d["peak_rss_mib"], d["exit"]))

print(f"{'runner':34} {'wall s':>8} {'peak MiB':>9} {'exit':>5}")
for label, wall, mem, code in rows:
    print(f"{label:34} {wall:8.1f} {mem:9.1f} {code:5d}")

runs = {label: (wall, mem) for label, wall, mem, _ in rows}
jvm = runs.get("JVM Maestro CLI, three flows")
free = runs.get("maestro-runner, same three flows")
if jvm and free:
    print()
    print(f"three flows: {jvm[0] / free[0]:.1f}x faster on maestro-runner, "
          f"{jvm[1] / free[1]:.1f}x less peak memory")
