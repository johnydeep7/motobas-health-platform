// The one reading the free 512 MB container cannot otherwise give: how much of it the merged service is using.
// Run: node --test apps/api/test/system-memory.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readContainerMemory, systemMemory } from '../dist/common/system-memory.js';

const MB = 1024 * 1024;
const files = (map) => (path) => {
  if (!(path in map)) throw new Error('ENOENT ' + path);
  return map[path];
};

test('cgroup v2: used, peak and ceiling come back in megabytes', () => {
  const read = files({
    '/sys/fs/cgroup/memory.current': String(339 * MB),
    '/sys/fs/cgroup/memory.peak': String(385 * MB),
    '/sys/fs/cgroup/memory.max': String(512 * MB),
  });
  assert.deepEqual(readContainerMemory(read), { usedMb: 339, peakMb: 385, limitMb: 512, source: 'cgroup-v2' });
});

test('cgroup v1 is read when v2 is not there, and an unlimited ceiling is not a reading', () => {
  const read = files({
    '/sys/fs/cgroup/memory/memory.usage_in_bytes': String(420 * MB),
    '/sys/fs/cgroup/memory/memory.max_usage_in_bytes': String(470 * MB),
    '/sys/fs/cgroup/memory/memory.limit_in_bytes': '9223372036854771712',
  });
  assert.deepEqual(readContainerMemory(read), { usedMb: 420, peakMb: 470, limitMb: null, source: 'cgroup-v1' });
});

test('a container with no readable cgroup says so instead of inventing a number', () => {
  assert.deepEqual(readContainerMemory(files({})), { usedMb: null, peakMb: null, limitMb: null, source: 'unavailable' });
});

test('"max" is a ceiling of none, not zero', () => {
  const read = files({ '/sys/fs/cgroup/memory.current': String(200 * MB), '/sys/fs/cgroup/memory.max': 'max' });
  const reading = readContainerMemory(read);
  assert.equal(reading.limitMb, null);
  assert.equal(reading.usedMb, 200);
});

test('the report carries the headroom, the API heap and the uptime the rollback decision needs', () => {
  const read = files({
    '/sys/fs/cgroup/memory.current': String(400 * MB),
    '/sys/fs/cgroup/memory.peak': String(430 * MB),
    '/sys/fs/cgroup/memory.max': String(512 * MB),
  });
  const report = systemMemory(read);
  assert.equal(report.container.headroomMb, 112);
  assert.equal(report.container.usedMb, 400);
  assert.ok(report.api.rssMb > 0, 'the API process reports its own memory');
  assert.ok(report.api.heapUsedMb > 0);
  assert.ok(report.api.heapUsedMb <= report.api.heapTotalMb, 'used heap cannot exceed the heap it was given');
  assert.ok(report.uptimeSeconds >= 0);
  assert.match(report.at, /^\d{4}-\d{2}-\d{2}T/);
});

test('no ceiling means no headroom to claim', () => {
  const read = files({ '/sys/fs/cgroup/memory.current': String(300 * MB) });
  assert.equal(systemMemory(read).container.headroomMb, null);
});
