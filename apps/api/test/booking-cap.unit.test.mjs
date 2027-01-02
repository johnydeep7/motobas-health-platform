// «سقف الحجوزات في الباقة المجانية»: the pure rule — when it applies, where the margin ends, and what each action does.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingCapStatus, checkBookingCap } from '../dist/common/clinic-limits.js';

const caps = (over = {}) => ({ freeBookingsPerMonth: 300, freeBookingsOveragePercent: 10, freeBookingCapAction: 'STOP', ...over });

test('a paid stage has no cap at all', () => {
  const status = bookingCapStatus('SUBSCRIBER', 9999, caps());
  assert.equal(status.applies, false);
  assert.equal(checkBookingCap(status).allowed, true);
});

test('the margin: inside the cap and inside the margin the booking goes through, past it STOP refuses', () => {
  const under = bookingCapStatus('START', 299, caps());
  assert.equal(under.overCap, false);
  assert.equal(under.overLimit, false);
  assert.equal(checkBookingCap(under).allowed, true);

  const atCap = bookingCapStatus('START', 300, caps());
  assert.equal(atCap.overCap, true, 'at 300 the panel warns');
  assert.equal(atCap.overLimit, false, 'but the 10% margin still lets bookings in');
  assert.equal(checkBookingCap(atCap).allowed, true);

  const atLimit = bookingCapStatus('START', 330, caps());
  assert.equal(atLimit.limit, 330);
  assert.equal(atLimit.overLimit, true);
  const refused = checkBookingCap(atLimit);
  assert.equal(refused.allowed, false);
  assert.match(refused.messageAr, /كلمها/);
});

test('«تنبيه بس» lets the booking through even past the margin, and the status still says it is over', () => {
  const status = bookingCapStatus('START', 400, caps({ freeBookingCapAction: 'WARN' }));
  assert.equal(status.overLimit, true);
  assert.equal(checkBookingCap(status).allowed, true);
  assert.equal(status.action, 'WARN');
});

test('a cap the panel set to zero stops from the first booking, and no margin means no margin', () => {
  const status = bookingCapStatus('START', 0, caps({ freeBookingsPerMonth: 0, freeBookingsOveragePercent: 0 }));
  assert.equal(status.limit, 0);
  assert.equal(status.overLimit, true);
  assert.equal(checkBookingCap(status).allowed, false);
});
