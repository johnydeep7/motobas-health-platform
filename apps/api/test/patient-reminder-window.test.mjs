// When a free patient reminder is due. Pure logic, no database: the job only asks this function.
// Run: node --test apps/api/test/patient-reminder-window.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { cairoHour, reminderKindFor } from '../dist/patient-push/reminder-window.js';

// 20:00 in Cairo (UTC+2 in winter), the hour the evening reminder is meant to arrive.
const now = new Date('2026-12-10T18:00:00Z');
const ahead = (hours) => new Date(now.getTime() + hours * 3_600_000);

test('the evening before, for a morning appointment', () => {
  assert.equal(reminderKindFor(ahead(14), now, 20), 'EVENING');
});

test('the last stretch before the appointment', () => {
  assert.equal(reminderKindFor(ahead(1), now, 20), 'HOUR');
  assert.equal(reminderKindFor(ahead(0.5), now, 9), 'HOUR');
});

test('the last stretch wins when both windows would apply', () => {
  assert.equal(reminderKindFor(ahead(1.4), now, 20), 'HOUR');
});

test('nothing is sent while the town sleeps', () => {
  assert.equal(reminderKindFor(ahead(10), now, 23), null);
  assert.equal(reminderKindFor(ahead(10), now, 4), null);
  assert.equal(reminderKindFor(ahead(0.5), now, 23), 'HOUR', 'a visit about to start is still worth a word');
});

test('an appointment that has started, or is far away, is not a reminder', () => {
  assert.equal(reminderKindFor(now, now, 20), null);
  assert.equal(reminderKindFor(new Date(now.getTime() - 3_600_000), now, 20), null);
  assert.equal(reminderKindFor(ahead(25), now, 20), null);
});

test('a five minute warning is too late to be useful', () => {
  assert.equal(reminderKindFor(ahead(0.05), now, 20), null);
});

test('the clock is the clinic clock, not the server clock', () => {
  assert.equal(cairoHour(new Date('2026-12-10T18:00:00Z')), 20);
  assert.equal(cairoHour(new Date('2026-12-10T22:30:00Z')), 0);
  assert.equal(cairoHour(new Date('2026-12-10T05:00:00Z')), 7);
});
