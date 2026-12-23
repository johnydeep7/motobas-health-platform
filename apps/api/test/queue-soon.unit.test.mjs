// «فاضل ٣ على دورك»: who gets told, in which order, and that a branch's own list is what counts.
// Run: node --test apps/api/test/queue-soon.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { queueSoonTargets } from '../dist/patient-push/reminder-window.js';

const at = (branchId, minute) => ({ branchId, minute });

test('the first three turns of a branch are the ones told, in the clinic own order', () => {
  const rows = [at('a', 1), at('a', 2), at('a', 3), at('a', 4), at('a', 5)];
  assert.deepEqual(
    queueSoonTargets(rows).map((r) => r.minute),
    [1, 2, 3],
  );
});

test('each branch counts on its own: a busy branch does not use up a quiet one share', () => {
  const rows = [at('a', 1), at('a', 2), at('a', 3), at('a', 4), at('b', 9), at('b', 10)];
  assert.deepEqual(
    queueSoonTargets(rows).map((r) => `${r.branchId}${r.minute}`),
    ['a1', 'a2', 'a3', 'b9', 'b10'],
  );
});

test('a short list is all of it, and an empty day is nothing', () => {
  assert.deepEqual(
    queueSoonTargets([at('a', 1)]).map((r) => r.minute),
    [1],
  );
  assert.deepEqual(queueSoonTargets([]), []);
});

test('the limit is a parameter, not a magic number buried in the job', () => {
  const rows = [at('a', 1), at('a', 2), at('a', 3), at('a', 4)];
  assert.deepEqual(
    queueSoonTargets(rows, 1).map((r) => r.minute),
    [1],
  );
});
