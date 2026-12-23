// When a free patient reminder is due. Pure logic, no database: the job only asks this function.
// Run: node --test apps/api/test/patient-reminder-window.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cairoHour,
  cairoMinuteOfDay,
  reminderDecision,
  WARM_FROM_MINUTE,
  EVENING_TO_MINUTE,
} from '../dist/patient-push/reminder-window.js';

// 18:00 in Cairo (UTC+2 in winter): inside the evening slot, inside the keep-alive warm window.
const now = new Date('2026-12-10T16:00:00Z');
const ahead = (hours) => new Date(now.getTime() + hours * 3_600_000);
const at = (iso) => new Date(iso);
const kind = (start, when, minute) => reminderDecision(start, when, minute).kind;
const reason = (start, when, minute) => reminderDecision(start, when, minute).reason;

test('the evening before, for a morning appointment', () => {
  assert.equal(kind(ahead(14), now, 18 * 60), 'EVENING');
});

test('the last stretch before the appointment, inside the warm window', () => {
  assert.equal(kind(ahead(1), now, 18 * 60), 'HOUR');
  assert.equal(kind(at('2026-12-11T07:30:00Z'), at('2026-12-11T07:00:00Z'), 9 * 60 + 10), 'HOUR');
});

test('the last stretch wins when both windows would apply', () => {
  assert.equal(kind(ahead(1.4), now, 18 * 60), 'HOUR');
});

test('the evening reminder never runs past 19:30 Cairo, before the monitors pause', () => {
  assert.equal(kind(ahead(14), now, EVENING_TO_MINUTE - 1), 'EVENING');
  assert.equal(kind(ahead(14), now, EVENING_TO_MINUTE), null);
  assert.equal(reason(ahead(14), now, EVENING_TO_MINUTE), 'not-due');
});

test('an hour reminder waits for the instance to be warm at 09:05', () => {
  const tenAm = at('2026-12-11T08:00:00Z');
  const justBefore = at('2026-12-11T07:00:00Z');
  assert.equal(kind(tenAm, justBefore, WARM_FROM_MINUTE - 1), null);
  assert.equal(reason(tenAm, justBefore, WARM_FROM_MINUTE - 1), 'quiet-hours');
  assert.equal(kind(tenAm, justBefore, WARM_FROM_MINUTE), 'HOUR');
});

test('nothing is sent while the instance sleeps, except what the boot pass may still rescue', () => {
  assert.equal(kind(ahead(10), now, 23 * 60), null);
  assert.equal(kind(ahead(10), now, 4 * 60), null);
  assert.equal(kind(ahead(0.5), now, 23 * 60), null, 'an hour reminder outside the warm window waits for the boot pass');
});

test('a reminder that became too close is a documented skip, never a send', () => {
  assert.equal(kind(ahead(0.3), now, 18 * 60), null);
  assert.equal(reason(ahead(0.3), now, 18 * 60), 'too-close');
  assert.equal(kind(ahead(0.1), now, 10 * 60), null);
});

test('an appointment that has started, or is far away, is not a reminder', () => {
  assert.equal(kind(now, now, 18 * 60), null);
  assert.equal(kind(new Date(now.getTime() - 3_600_000), now, 18 * 60), null);
  assert.equal(kind(ahead(25), now, 18 * 60), null);
});

test('the clock is the clinic clock, not the server clock', () => {
  assert.equal(cairoHour(new Date('2026-12-10T18:00:00Z')), 20);
  assert.equal(cairoHour(new Date('2026-12-10T22:30:00Z')), 0);
  assert.equal(cairoHour(new Date('2026-12-10T05:00:00Z')), 7);
  assert.equal(cairoMinuteOfDay(new Date('2026-12-10T07:05:00Z')), WARM_FROM_MINUTE);
  assert.equal(cairoMinuteOfDay(new Date('2026-12-10T18:00:00Z')), 20 * 60);
});
