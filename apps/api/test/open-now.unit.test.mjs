// «مفتوح دلوقتي» and the Cairo clock behind it: the three answers, the overnight window, and the day boundary.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cairoClock, cairoDate, cairoDayStart, openStateNow } from '../dist/directory/open-now.js';
import { bookableWindows, dayState, toPublicHours } from '../dist/directory/listing-hours.js';

/** One stored row per day, in the shape the API reads from the database. */
const hours = (rows) => toPublicHours(rows, null, null);

test('the clock is Cairo wall time, weekday included', () => {
  // 2026-12-11 10:30 in Cairo (UTC+2 in winter).
  const { weekday, minutes } = cairoClock(new Date('2026-12-11T08:30:00Z'));
  assert.equal(weekday, 5, 'Friday');
  assert.equal(minutes, 10 * 60 + 30);
  // Egypt's summer time is UTC+3, and the same instant is an hour later on the wall.
  const summer = cairoClock(new Date('2026-07-15T08:30:00Z'));
  assert.equal(summer.minutes, 11 * 60 + 30);
});

test('the day starts at Cairo midnight, not UTC midnight', () => {
  assert.equal(cairoDayStart(new Date('2026-12-11T08:30:00Z')).toISOString(), '2026-12-10T22:00:00.000Z');
  assert.equal(
    cairoDayStart(new Date('2026-12-10T22:30:00Z')).toISOString(),
    '2026-12-10T22:00:00.000Z',
    'just after midnight is the same day',
  );
  assert.equal(cairoDayStart(new Date('2026-07-15T08:30:00Z')).toISOString(), '2026-07-14T21:00:00.000Z', 'summer time');
});

test('open, closed and unknown are three different answers', () => {
  const days = hours([
    { weekday: 5, isClosed: false, opensAt: '09:00', closesAt: '14:00', endsNextDay: false },
    { weekday: 6, isClosed: true, opensAt: null, closesAt: null, endsNextDay: false },
  ]).days;
  // Friday 2026-12-11: inside the window, before it, and on a day nobody published.
  assert.equal(openStateNow(days, new Date('2026-12-11T08:00:00Z')), 'OPEN');
  assert.equal(openStateNow(days, new Date('2026-12-11T06:00:00Z')), 'CLOSED');
  assert.equal(openStateNow(days, new Date('2026-12-10T09:00:00Z')), 'UNKNOWN', 'Thursday was never published');
  assert.equal(openStateNow(days, new Date('2026-12-12T09:00:00Z')), 'CLOSED', 'Saturday is published as closed');
});

test('a pharmacy open past midnight is still open in the early hours', () => {
  const days = hours([
    { weekday: 5, isClosed: false, opensAt: '08:00', closesAt: '01:00', endsNextDay: true },
    { weekday: 6, isClosed: true, opensAt: null, closesAt: null, endsNextDay: false },
  ]).days;
  // 00:30 on Saturday, Cairo time: Friday's window is still running.
  assert.equal(openStateNow(days, new Date('2026-12-11T22:30:00Z')), 'OPEN');
  // 01:30 on Saturday: it has just closed.
  assert.equal(openStateNow(days, new Date('2026-12-11T23:30:00Z')), 'CLOSED');
});

test('a place with no published hours has no open state at all', () => {
  assert.equal(openStateNow(null, new Date()), null);
  assert.equal(openStateNow([], new Date()), null);
});

test("the day is Cairo's day, not the UTC date of Cairo midnight", () => {
  // 22:30 UTC on 10 December is 00:30 on 11 December in Cairo: the day a patient is living in.
  assert.equal(cairoDate(new Date('2026-12-10T22:30:00Z')), '2026-12-11');
  assert.equal(cairoDate(new Date('2026-12-11T09:00:00Z')), '2026-12-11');
  // Just before Cairo midnight it is still the same Cairo day.
  assert.equal(cairoDate(new Date('2026-12-11T21:59:00Z')), '2026-12-11');
});

test('a day nobody published is UNKNOWN and yields no bookable window', () => {
  const days = hours([
    { weekday: 5, isClosed: false, opensAt: '09:00', closesAt: '14:00', endsNextDay: false },
    { weekday: 6, isClosed: true, opensAt: null, closesAt: null, endsNextDay: false },
  ]).days;
  assert.equal(days[5].state, 'OPEN');
  assert.equal(days[6].state, 'CLOSED');
  assert.equal(days[0].state, 'UNKNOWN', 'Sunday was never published');
  assert.deepEqual(bookableWindows(days[5]), [{ opensAt: '09:00', closesAt: '14:00', endsNextDay: false }]);
  assert.deepEqual(bookableWindows(days[0]), [], 'an open day with no windows offers nothing, never the whole day');
  assert.deepEqual(bookableWindows(days[6]), []);
  assert.deepEqual(bookableWindows(undefined), []);
});

test('a day that says it is open but carries no window still offers nothing', () => {
  // The shape a stale or hand-built payload can carry: closed false, no window, no state.
  const bare = { weekday: 5, closed: false, windows: [] };
  assert.equal(dayState(bare), 'UNKNOWN');
  assert.deepEqual(bookableWindows(bare), [], 'no midnight, no all-day: nothing bookable');
  // And one that claims OPEN without a window is held to the same rule.
  assert.deepEqual(bookableWindows({ weekday: 5, closed: false, state: 'OPEN', windows: [] }), []);
});
