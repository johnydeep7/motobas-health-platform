// The hourly report's grouping: the hour a booking really sits in, the empty hours that stay empty, the peak, and the
// window that is never wider than a month.
// Run: node --test apps/api/test/hourly-report.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { HOURLY_MAX_DAYS, buildHourlyReport, clampWindow } from '../dist/reports/hourly-report.js';

/** A booking at a Cairo wall-clock time, as the database holds it (UTC). */
const at = (day, hour, minute = 0) => new Date(`${day}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+02:00`);
const row = (day, hour, status = 'CONFIRMED', minute = 0) => ({ status, at: at(day, hour, minute) });

test('every hour is listed, and an hour with nothing stays a zero instead of disappearing', () => {
  const report = buildHourlyReport(
    [row('2026-12-10', 9), row('2026-12-10', 9), row('2026-12-11', 17)],
    { from: '2026-12-10', to: '2026-12-11' },
    false,
  );
  assert.equal(report.byHour.length, 24);
  assert.equal(report.byHour[9].bookings, 2);
  assert.equal(report.byHour[17].bookings, 1);
  assert.equal(report.byHour[3].bookings, 0, 'a quiet hour is a zero, not a gap');
  assert.equal(report.byHour[9].active, 2, 'both still hold their time');
  assert.equal(report.totals.bookings, 3);
});

test('a booking counts in the Cairo hour it is for, and one outside the window counts nowhere', () => {
  // 23:30 Cairo on the 10th is 21:30 UTC: the hour is the Cairo one, and the day is the Cairo day.
  const report = buildHourlyReport(
    [row('2026-12-10', 23, 'CONFIRMED', 30), row('2026-12-01', 10)],
    { from: '2026-12-10', to: '2026-12-10' },
    false,
  );
  assert.equal(report.byHour[23].bookings, 1);
  assert.equal(report.byHour[21].bookings, 0, 'the UTC hour is not what a manager reads');
  assert.equal(report.totals.bookings, 1, 'the booking outside the window is not counted');
});

test('only the statuses that still hold a time are counted, and cancelled ones are not', () => {
  const report = buildHourlyReport(
    [row('2026-12-10', 9, 'CANCELLED'), row('2026-12-10', 9, 'NO_SHOW'), row('2026-12-10', 9, 'COMPLETED')],
    { from: '2026-12-10', to: '2026-12-10' },
    false,
  );
  assert.equal(report.totals.bookings, 3, 'every booking in the window is a booking');
  assert.equal(report.totals.active, 1, 'only the completed one still holds the time');
  assert.equal(report.byHour[9].bookings, 3, 'every booking in the hour is counted');
  assert.equal(report.byHour[9].active, 1, 'and only the completed one still holds its time');
});

test('the peak is the fullest single weekday-and-hour cell, and the grid only carries cells with traffic', () => {
  const rows = [row('2026-12-12', 11), row('2026-12-12', 11), row('2026-12-12', 11), row('2026-12-13', 11)];
  const report = buildHourlyReport(rows, { from: '2026-12-12', to: '2026-12-13' }, false);
  assert.equal(report.cells.length, 2, 'two cells with traffic, and nothing for the 166 empty ones');
  assert.deepEqual(report.peak, { weekday: 6, hour: 11, n: 3 }, '2026-12-12 is a Saturday');
  assert.equal(report.max, 3);
  assert.equal(report.byWeekday[6].bookings, 3);
  assert.equal(report.byWeekday[0].bookings, 1);
});

test('a report with nothing in it says nothing rather than inventing a peak', () => {
  const report = buildHourlyReport([], { from: '2026-12-10', to: '2026-12-16' }, false);
  assert.equal(report.peak, null);
  assert.equal(report.max, 0);
  assert.equal(
    report.byHour.every((h) => h.bookings === 0 && h.active === 0),
    true,
  );
  assert.equal(report.days, 7);
});

test('the window is the last week when nobody dated it, and never more than a month', () => {
  const now = new Date('2026-12-12T09:00:00+02:00');
  assert.deepEqual(clampWindow({}, now), { from: '2026-12-06', to: '2026-12-12', clamped: false });
  const long = clampWindow({ from: '2026-01-01', to: '2026-12-12' }, now);
  assert.equal(long.to, '2026-12-12');
  assert.equal(long.from, '2026-11-12', 'a year is trimmed to the most recent month');
  assert.equal(long.clamped, true);
  // Swapped dates are read the way they were meant, and a future end stops at today so the window is not half empty.
  assert.deepEqual(clampWindow({ from: '2026-12-12', to: '2026-12-01' }, now), { from: '2026-12-01', to: '2026-12-12', clamped: false });
  assert.deepEqual(clampWindow({ from: '2026-12-10', to: '2027-01-30' }, now), { from: '2026-12-10', to: '2026-12-12', clamped: true });
  // Rubbish in the address is treated as nobody dating it.
  assert.deepEqual(clampWindow({ from: 'yesterday', to: '12/12/2026' }, now), { from: '2026-12-06', to: '2026-12-12', clamped: false });
  assert.equal(HOURLY_MAX_DAYS, 31);
});

test('the report carries the truncation it was given, so a capped read never looks complete', () => {
  assert.equal(buildHourlyReport([], { from: '2026-12-10', to: '2026-12-10' }, true).truncated, true);
  assert.equal(buildHourlyReport([], { from: '2026-12-10', to: '2026-12-10' }, false).truncated, false);
});
