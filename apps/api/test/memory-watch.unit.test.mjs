// The memory watchdog: it must write nothing on a quiet day and one line when the total steps.
// Run: node --test apps/api/test/memory-watch.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { startMemoryWatch } from '../dist/common/memory-watch.js';

const report = (usedMb, threads = 11) => ({
  container: {
    usedMb,
    peakMb: usedMb,
    limitMb: 512,
    source: 'cgroup-v2',
    headroomMb: 512 - usedMb,
    breakdown: { anonMb: usedMb - 20, fileMb: 20, kernelMb: 1 },
  },
  api: {
    rssMb: usedMb - 30,
    heapUsedMb: 60,
    heapTotalMb: 62,
    externalMb: 5,
    arrayBuffersMb: 0.3,
    v8: { totalHeapMb: 62, codeMb: 2, mallocedMb: 1, peakMallocedMb: 78, externalMb: 5 },
    process: { rssMb: usedMb - 30, pssMb: usedMb - 32, anonymousMb: usedMb - 60, privateDirtyMb: usedMb - 60, swapMb: 0, threads },
  },
  uptimeSeconds: 120,
  node: 'v22.24.0',
  at: new Date().toISOString(),
});

/** Run the watchdog over a fixed sequence of readings and collect what it logged. */
async function run(readings, options = {}) {
  const lines = [];
  const logger = { warn: (line) => lines.push(line) };
  let index = 0;
  const stop = startMemoryWatch(logger, { everyMs: 5, ...options }, () => report(readings[Math.min(index++, readings.length - 1)]));
  await new Promise((resolve) => setTimeout(resolve, 60));
  stop();
  return lines;
}

test('a flat day writes nothing', async () => {
  assert.deepEqual(await run([300, 302, 301, 303]), []);
});

test('a step of the size that killed the box writes one line with the split', async () => {
  const lines = await run([300, 340, 341]);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /used=340MB delta=40MB/);
  assert.match(lines[0], /container\(anon=/);
  assert.match(lines[0], /threads=11/);
});

test('a drop writes nothing: memory coming back is not an event', async () => {
  assert.deepEqual(await run([347, 287, 279]), []);
});

test('above the alert threshold every sample is written, even without a jump', async () => {
  const lines = await run([470, 471, 472]);
  assert.ok(lines.length >= 3, 'every sample above the threshold is written');
  assert.ok(lines.every((line) => /used=47\dMB/.test(line)));
});
