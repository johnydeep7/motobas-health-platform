// «حجز حقيقي»: what a public page may count. The rule is one function so the home page's goal cannot drift from it.
// Run: node --test apps/api/test/public-booking.unit.test.mjs (after build:api)
import test from 'node:test';
import assert from 'node:assert/strict';
import { publicBookingWhere, publicConfirmedBookingsSince } from '../dist/common/public-booking.js';

test('a public count never includes a booking marked as a test', () => {
  assert.equal(publicBookingWhere().isTest, false);
});

test('the names the test data used before the flag existed are skipped too', () => {
  const where = publicBookingWhere();
  const words = where.NOT.map((condition) => condition.patientNameSnapshot.contains);
  assert.deepEqual(words, ['اختبار', 'تجريب', 'تجربة', 'تست', 'test', 'demo', 'dummy']);
  // Case does not matter: «Test Patient» and «test» are the same marker.
  assert.ok(where.NOT.every((condition) => condition.patientNameSnapshot.mode === 'insensitive'));
});

test('the rule keeps whatever else the caller asked for', () => {
  const where = publicBookingWhere({ branchId: 'branch-1' });
  assert.equal(where.branchId, 'branch-1');
  assert.equal(where.isTest, false);
  assert.equal(where.NOT.length, 7);
});

test('the month figure counts only the three statuses that mean the visit happened', () => {
  const since = new Date('2026-12-01T00:00:00.000Z');
  const where = publicConfirmedBookingsSince(since);
  assert.deepEqual(where.status.in, ['CONFIRMED', 'CHECKED_IN', 'COMPLETED']);
  assert.deepEqual(where.createdAt, { gte: since });
  assert.equal(where.isTest, false);
  assert.equal(where.NOT.length, 7);
});
