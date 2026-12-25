import test from 'node:test';
import assert from 'node:assert/strict';
import { publishedHoursFromRules } from '../dist/facility/published-hours.js';

test('published hours preserve separate shifts for the public clinic schedule', () => {
  assert.deepEqual(
    publishedHoursFromRules([
      { weekday: 2, startTime: '17:00', endTime: '21:00' },
      { weekday: 0, startTime: '10:00', endTime: '14:00' },
      { weekday: 2, startTime: '09:00', endTime: '12:00' },
    ]),
    [
      { weekday: 0, opensAt: '10:00', closesAt: '14:00' },
      { weekday: 2, opensAt: '09:00', closesAt: '12:00' },
      { weekday: 2, opensAt: '17:00', closesAt: '21:00' },
    ],
  );
});

test('published hours merge overlapping, touching and duplicate service windows without inventing gaps', () => {
  assert.deepEqual(
    publishedHoursFromRules([
      { weekday: 1, startTime: '09:00', endTime: '12:00' },
      { weekday: 1, startTime: '11:00', endTime: '13:00' },
      { weekday: 1, startTime: '13:00', endTime: '14:00' },
      { weekday: 1, startTime: '09:00', endTime: '12:00' },
      { weekday: 1, startTime: '17:00', endTime: '20:00' },
    ]),
    [
      { weekday: 1, opensAt: '09:00', closesAt: '14:00' },
      { weekday: 1, opensAt: '17:00', closesAt: '20:00' },
    ],
  );
});
