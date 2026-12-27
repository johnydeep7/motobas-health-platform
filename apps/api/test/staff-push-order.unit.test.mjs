// The staff push is a clinic surface, not a patient message: a booking whose outbox row cannot deliver a patient
// message (MESSAGING_PROVIDER unset or none, and the WhatsApp switch off, the production default) must still reach the
// clinic's phone.
// Run: node --test apps/api/test/staff-push-order.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { OutboxDispatcher } from '../dist/messaging/outbox.dispatcher.js';

const bookingId = '0b1d0000-0000-4000-8000-000000000001';

/** A dispatcher wired to stubs: one BOOKING_CREATED outbox row, one active owner with one registered device. */
function makeDispatcher({ canDeliver = false, source = 'WEBSITE' } = {}) {
  const calls = { push: [], messages: [], updates: [], undelivered: 0, inbox: 0 };
  const item = {
    id: 'row-1',
    eventKey: `booking-created:${bookingId}`,
    eventType: 'BOOKING_CREATED',
    aggregateType: 'BOOKING',
    aggregateId: bookingId,
    attemptCount: 0,
  };
  const tx = {
    $queryRaw: async () => [{ id: item.id }],
    notificationOutbox: { updateMany: async () => ({ count: 1 }) },
  };
  const prisma = {
    $transaction: async (fn) => fn(tx),
    notificationOutbox: {
      findUnique: async () => item,
      update: async ({ data }) => {
        calls.updates.push(data);
        return item;
      },
    },
    booking: {
      findUnique: async () => ({
        id: bookingId,
        mode: 'REQUEST',
        source,
        branchId: 'branch-1',
        publicReference: 'MTB-1',
        patientPhoneSnapshot: '+201200000000',
        confirmedStartAt: null,
        branchService: { doctor: null, branch: { organizationId: 'org-1', organization: { name: 'عيادة النور' } } },
      }),
    },
    organizationMembership: { findMany: async () => [{ userId: 'user-1' }] },
    deviceToken: { findMany: async () => [{ token: 'ExponentPushToken[device1]' }], deleteMany: async () => ({ count: 0 }) },
  };
  const provider = {
    canDeliver,
    send: async (m) => {
      calls.messages.push(m);
    },
  };
  const push = {
    enabled: true,
    send: async (messages) => {
      calls.push.push(...messages);
      return [];
    },
  };
  const heartbeat = { beat: () => {} };
  const inbox = {
    recordFromOutbox: async () => {
      calls.inbox += 1;
      return true;
    },
    recordUndelivered: async () => {
      calls.undelivered += 1;
      return true;
    },
  };
  return { dispatcher: new OutboxDispatcher(prisma, provider, push, heartbeat, inbox), calls };
}

test('a booking with no patient messaging channel still pushes to the clinic phone', async () => {
  const { dispatcher, calls } = makeDispatcher({ canDeliver: false });
  await dispatcher.dispatchBatch();
  assert.equal(calls.push.length, 1, 'the staff push must be attempted even with no messaging channel');
  assert.equal(calls.push[0].to, 'ExponentPushToken[device1]');
  assert.deepEqual(calls.push[0].data, { type: 'booking', bookingId });
  assert.equal(calls.messages.length, 0, 'no patient message can leave without a channel');
  assert.equal(calls.undelivered, 1, 'the clinic still gets the "message did not arrive" item');
  const last = calls.updates.at(-1);
  assert.equal(last.lastError, 'WHATSAPP_HELD', 'the row is held for the WhatsApp switch, not written off');
  assert.equal(last.processedAt, undefined, 'held: it keeps its place for the day the switch is turned on');
  assert.ok(last.availableAt, 'parked, so the dispatcher does not pick it up on every pass');
});

test('a reception booking pushes too: the source does not decide who hears about it', async () => {
  const { dispatcher, calls } = makeDispatcher({ canDeliver: false, source: 'PHONE' });
  await dispatcher.dispatchBatch();
  assert.equal(calls.push.length, 1);
});

test('with a working channel the push still goes out exactly once', async () => {
  const { dispatcher, calls } = makeDispatcher({ canDeliver: true });
  await dispatcher.dispatchBatch();
  assert.equal(calls.push.length, 1, 'moved above the gate must not duplicate the push');
  assert.equal(calls.messages.length, 1);
  assert.equal(calls.updates.at(-1).lastError, null);
});
