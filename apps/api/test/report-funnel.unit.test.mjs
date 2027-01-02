// «مسار الحجز»: the four rows, on their own.
//
// The funnel answers «من كل اللي بدأوا يحجزوا، كام وصل الكرسي» - so the tests hold two things: every booking in the
// window is in the first row whatever became of it, and a booking that never reached «اتأكد» is never quietly counted
// as if it had.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildBookingFunnel } from '../dist/reports/patient-reports.js';

const step = (funnel, key) => funnel.steps.find((s) => s.key === key);

test('a window with no bookings is null, not four rows of zero', () => {
  assert.equal(buildBookingFunnel({}), null);
  assert.equal(buildBookingFunnel({ COMPLETED: 0, NO_SHOW: 0 }), null);
});

test('the first row counts every booking, including the ones that never got confirmed', () => {
  const funnel = buildBookingFunnel({ COMPLETED: 6, CONFIRMED: 2, PENDING: 1, CANCELLED: 3, EXPIRED: 1, REJECTED: 1 });
  assert.equal(funnel.started, 14);
  assert.equal(step(funnel, 'started').count, 14);
  assert.equal(step(funnel, 'started').pct, 100);
});

test('«اتأكد» leaves out pending, cancelled, expired and rejected', () => {
  const funnel = buildBookingFunnel({
    COMPLETED: 6,
    CONFIRMED: 2,
    CHECKED_IN: 1,
    NO_SHOW: 1,
    PENDING: 4,
    CANCELLED: 3,
    EXPIRED: 1,
    REJECTED: 1,
  });
  // 6 completed + 2 confirmed + 1 checked in + 1 no-show = 10 of 19
  assert.equal(step(funnel, 'confirmed').count, 10);
  assert.equal(step(funnel, 'confirmed').pct, 53);
});

test('«حضَر» is the completed visits only, and «ما جاش» is the no-shows only', () => {
  const funnel = buildBookingFunnel({ COMPLETED: 6, CONFIRMED: 2, CHECKED_IN: 1, NO_SHOW: 1 });
  assert.equal(step(funnel, 'attended').count, 6);
  assert.equal(step(funnel, 'noShow').count, 1);
  assert.equal(step(funnel, 'attended').pct, 60);
  assert.equal(step(funnel, 'noShow').pct, 10);
});

test('the rows are always the same four, in the same order', () => {
  const funnel = buildBookingFunnel({ COMPLETED: 3 });
  assert.deepEqual(
    funnel.steps.map((s) => s.key),
    ['started', 'confirmed', 'attended', 'noShow'],
  );
  assert.deepEqual(
    funnel.steps.map((s) => s.labelAr),
    ['حجز بدأ', 'اتأكد', 'حضَر', 'ما جاش'],
  );
});

test('a status the funnel does not know is still counted in the total', () => {
  const funnel = buildBookingFunnel({ COMPLETED: 1, SOMETHING_NEW: 3 });
  assert.equal(funnel.started, 4);
  assert.equal(step(funnel, 'confirmed').count, 1);
});

test('shares are whole numbers that add up to the rows they came from', () => {
  const funnel = buildBookingFunnel({ COMPLETED: 1, CONFIRMED: 1, CANCELLED: 1 });
  for (const row of funnel.steps) {
    assert.equal(Number.isInteger(row.pct), true);
    assert.ok(row.pct >= 0 && row.pct <= 100);
  }
  assert.equal(step(funnel, 'attended').pct, 33);
  assert.equal(step(funnel, 'confirmed').pct, 67);
});
