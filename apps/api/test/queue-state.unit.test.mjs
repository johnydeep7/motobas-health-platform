// «الطابور الحي»: the one rule the desk board, the wall screen and the patient's phone all read.
// Run: node --test apps/api/test/queue-state.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQueue, ON_BOARD, QUEUE_STATE_AR } from '../dist/booking/queue-state.js';

const at = (hour) => new Date(`2026-12-27T${String(hour).padStart(2, '0')}:00:00.000Z`);
const now = at(12);
const entry = (id, hour, status) => ({ id, status, startsAt: hour === null ? null : at(hour) });

test('every row is placed by its time, and a row with no time goes last', () => {
  const view = buildQueue([entry('c', 14, 'CONFIRMED'), entry('a', 9, 'CONFIRMED'), entry('n', null, 'CONFIRMED')], now);
  assert.deepEqual(
    view.rows.map((row) => row.entry.id),
    ['a', 'c', 'n'],
  );
  assert.deepEqual(
    view.rows.map((row) => row.position),
    [1, 2, 3],
  );
});

test('the room decides who is now: the last patient checked in, and otherwise the earliest time that has come', () => {
  const checkedIn = buildQueue([entry('a', 9, 'CONFIRMED'), entry('b', 10, 'CHECKED_IN')], now);
  assert.equal(checkedIn.currentId, 'b');
  assert.equal(checkedIn.rows.find((row) => row.entry.id === 'b').state, 'NOW');

  // Nobody in the room: the 10:00 patient's time has come, so the board is on them and not on the 14:00 one.
  const waitingOnly = buildQueue([entry('a', 10, 'CONFIRMED'), entry('b', 14, 'CONFIRMED')], now);
  assert.equal(waitingOnly.currentId, 'a');
  assert.equal(waitingOnly.rows.find((row) => row.entry.id === 'a').state, 'NOW');
  assert.equal(waitingOnly.rows.find((row) => row.entry.id === 'b').state, 'WAITING');
});

test('with nobody due yet there is no «now» at all, instead of a guess', () => {
  const view = buildQueue([entry('a', 14, 'CONFIRMED')], now);
  assert.equal(view.currentId, null);
  assert.equal(view.rows[0].state, 'WAITING');
});

test('a finished visit and a no-show keep their place in the day, and are not in the waiting count', () => {
  const view = buildQueue(
    [entry('a', 9, 'COMPLETED'), entry('b', 10, 'NO_SHOW'), entry('c', 11, 'CHECKED_IN'), entry('d', 12, 'CONFIRMED')],
    now,
  );
  assert.deepEqual(
    view.rows.map((row) => [row.entry.id, row.position, row.state]),
    [
      ['a', null, 'DONE'],
      ['b', null, 'NO_SHOW'],
      ['c', 1, 'NOW'],
      ['d', 2, 'WAITING'],
    ],
  );
  assert.equal(view.done, 1);
  assert.equal(view.noShow, 1);
  assert.equal(view.inProgress, 1);
  // The patient in the room is the one being seen, so only the 12:00 patient is still «waiting».
  assert.equal(view.waiting, 1);
});

test('a booking that is not on the board has no place, and one that is has the people before it counted', () => {
  const view = buildQueue([entry('a', 9, 'CONFIRMED'), entry('b', 10, 'CONFIRMED'), entry('c', 11, 'CONFIRMED')], now);
  // The latest booking whose time has passed is the one being seen, so «c» is «الآن» and the two before it wait.
  assert.deepEqual(view.placeOf('c'), { position: 3, ahead: 2, state: 'NOW' });
  assert.deepEqual(view.placeOf('b'), { position: 2, ahead: 1, state: 'WAITING' });
  assert.deepEqual(view.placeOf('a'), { position: 1, ahead: 0, state: 'WAITING' });
  assert.equal(view.placeOf('gone'), null);
});

test('the board only carries the statuses a day can hold, and every state has one Arabic word', () => {
  assert.deepEqual([...ON_BOARD], ['CONFIRMED', 'CHECKED_IN', 'COMPLETED', 'NO_SHOW']);
  // Compared as sets: the order of an object's keys is not a promise the map makes.
  assert.deepEqual(Object.keys(QUEUE_STATE_AR).sort(), ['DONE', 'NO_SHOW', 'NOW', 'WAITING'].sort());
  assert.equal(QUEUE_STATE_AR.WAITING, 'منتظر');
});
