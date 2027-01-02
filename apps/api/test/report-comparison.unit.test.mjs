// «عن الفترة اللي قبلها»: the comparison, on its own.
//
// The page prints a percentage beside a figure only when there is an earlier period long enough for that percentage to
// mean something. These tests hold the two rules that make it honest: the earlier window is exactly as long as this one
// and never overlaps it, and below five visits the answer is «no comparison» rather than a number off a base of one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PREVIOUS_PERIOD_MIN_VISITS, buildPeriodComparison, previousWindow } from '../dist/reports/patient-reports.js';

test('the earlier window is the same length and ends the day before this one starts', () => {
  const before = previousWindow({ from: '2026-12-01', to: '2026-12-30' });
  assert.deepEqual(before, { from: '2026-11-01', to: '2026-11-30' });
});

test('the earlier window never overlaps the current one, even across a month boundary', () => {
  const before = previousWindow({ from: '2026-03-01', to: '2026-03-31' });
  assert.deepEqual(before, { from: '2026-01-29', to: '2026-02-28' });
  assert.ok(before.to < '2026-03-01');
});

test('one day of a single day window is the day before it', () => {
  assert.deepEqual(previousWindow({ from: '2026-12-24', to: '2026-12-24' }), { from: '2026-12-23', to: '2026-12-23' });
});

test('an earlier period with fewer visits than the minimum is not compared at all', () => {
  const figures = { visits: 40, patients: 30 };
  const thin = { window: { from: '2026-11-01', to: '2026-11-30' }, visits: PREVIOUS_PERIOD_MIN_VISITS - 1, patients: 3 };
  assert.equal(buildPeriodComparison(figures, thin), null);
});

test('an empty earlier period is null, not «+300%» off a base of nothing', () => {
  const empty = { window: { from: '2026-11-01', to: '2026-11-30' }, visits: 0, patients: 0 };
  assert.equal(buildPeriodComparison({ visits: 40, patients: 30 }, empty), null);
});

test('exactly the minimum number of visits is compared', () => {
  const enough = { window: { from: '2026-11-01', to: '2026-11-30' }, visits: PREVIOUS_PERIOD_MIN_VISITS, patients: 5 };
  const comparison = buildPeriodComparison({ visits: 10, patients: 9 }, enough);
  assert.notEqual(comparison, null);
  assert.equal(comparison.window.from, '2026-11-01');
});

test('more visits reads as «أعلى بـ…», fewer as «أقل بـ…», and the percentage is unsigned', () => {
  const window = { from: '2026-11-01', to: '2026-11-30' };
  const up = buildPeriodComparison({ visits: 12, patients: 11 }, { window, visits: 10, patients: 10 });
  assert.equal(up.visits.direction, 'up');
  assert.equal(up.visits.pct, 20);
  assert.equal(up.visits.text, 'أعلى بـ20% من الفترة اللي قبلها');

  const down = buildPeriodComparison({ visits: 8, patients: 8 }, { window, visits: 10, patients: 10 });
  assert.equal(down.visits.direction, 'down');
  assert.equal(down.visits.pct, 20);
  assert.equal(down.visits.text, 'أقل بـ20% من الفترة اللي قبلها');
});

test('the same count is «زي الفترة اللي قبلها», not «+0%»', () => {
  const window = { from: '2026-11-01', to: '2026-11-30' };
  const flat = buildPeriodComparison({ visits: 10, patients: 10 }, { window, visits: 10, patients: 10 });
  assert.equal(flat.visits.direction, 'flat');
  assert.equal(flat.visits.text, 'زي الفترة اللي قبلها');
});

test('a percentage is rounded to a whole number, never a long decimal in a chip', () => {
  const window = { from: '2026-11-01', to: '2026-11-30' };
  const comparison = buildPeriodComparison({ visits: 7, patients: 7 }, { window, visits: 9, patients: 9 });
  assert.equal(comparison.visits.pct, 22);
  assert.match(comparison.visits.text, /^أقل بـ\d+% من الفترة اللي قبلها$/);
});
