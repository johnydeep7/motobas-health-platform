// The one rule every surface reads: does this slot still have a seat a stranger may take, once the times kept for the
// front of a waiting list are counted. Run after `npm run build:api`.
import test from 'node:test';
import assert from 'node:assert/strict';
import { liveHold, liveHoldCount, liveHoldSeatsSql, slotHasRoom, slotSeatsLeft } from '../dist/common/slot-holds.js';

test('a slot with a free seat has room, and a full one does not', () => {
  assert.equal(slotHasRoom({ capacity: 1, bookedCount: 0 }), true);
  assert.equal(slotHasRoom({ capacity: 1, bookedCount: 1 }), false);
  assert.equal(slotSeatsLeft({ capacity: 3, bookedCount: 1 }), 2);
});

test('a seat a live hold is keeping is not a free seat', () => {
  // A hold keeps the whole of a one-seat slot, which is the ordinary case: the time that just came free.
  assert.equal(slotHasRoom({ capacity: 1, bookedCount: 0, _count: { holds: 1 } }), false);
  assert.equal(slotSeatsLeft({ capacity: 1, bookedCount: 0, _count: { holds: 1 } }), 0);
  // A room for several patients keeps only the one seat, and the rest stay bookable.
  assert.equal(slotHasRoom({ capacity: 3, bookedCount: 1, _count: { holds: 1 } }), true);
  assert.equal(slotSeatsLeft({ capacity: 3, bookedCount: 1, _count: { holds: 1 } }), 1);
  assert.equal(slotHasRoom({ capacity: 3, bookedCount: 2, _count: { holds: 1 } }), false);
});

test('a listing that asks for no hold count reads as no holds, and seats never go below zero', () => {
  assert.equal(slotHasRoom({ capacity: 1, bookedCount: 0, _count: null }), true);
  assert.equal(slotSeatsLeft({ capacity: 1, bookedCount: 1, _count: null }), 0);
  // Two holds on a one-seat slot cannot happen (one live hold per slot is a unique index), but the arithmetic is still
  // kept honest rather than handing back a negative number of seats.
  assert.equal(slotSeatsLeft({ capacity: 1, bookedCount: 1, _count: { holds: 1 } }), 0);
});

test('the hold filter asks for holds that are neither released nor past their deadline', () => {
  const now = new Date('2026-12-22T00:00:00Z');
  assert.deepEqual(liveHold(now), { releasedAt: null, expiresAt: { gt: now } });
  assert.deepEqual(liveHoldCount(now), { select: { holds: { where: { releasedAt: null, expiresAt: { gt: now } } } } });
});

test('the SQL rule names the table it is given and checks the clock, so a finished hold stops counting by itself', () => {
  const sql = liveHoldSeatsSql('s', '"public"."slot_holds"');
  assert.match(sql, /FROM "public"\."slot_holds" h/);
  assert.match(sql, /h\.slot_id = s\.id/);
  assert.match(sql, /h\.released_at IS NULL/);
  assert.match(sql, /h\.expires_at > NOW\(\)/);
});
