// «الماكينة التجارية»: سجل بس. المرحلة اللي خلصت تدخل فترة السماح، واللي خلصت أيام سماحها تتعلّق.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SubscriptionsService } from '../dist/subscriptions/subscriptions.service.js';

const DAY = 86_400_000;

function fakePrisma({ active = [], grace = [] } = {}) {
  const calls = { updateMany: [] };
  return {
    calls,
    clinicSubscription: {
      findMany: async ({ where }) => (where.status === 'ACTIVE' ? active : grace),
      updateMany: async ({ where, data }) => {
        calls.updateMany.push({ where, data });
        if (where.id) return { count: 1 };
        return { count: grace.length };
      },
    },
  };
}

test('an active period that reached its end moves to grace for the agreed days', async () => {
  const now = new Date('2027-01-10T00:00:00Z');
  const endsAt = new Date('2027-01-09T00:00:00Z');
  const prisma = fakePrisma({ active: [{ id: 'a', endsAt, graceDays: 7 }], grace: [] });
  const service = new SubscriptionsService(prisma);
  const result = await service.sweep(now);
  assert.equal(result.movedToGrace, 1);
  const call = prisma.calls.updateMany.find((c) => c.where.id === 'a');
  assert.equal(call.data.status, 'GRACE');
  assert.equal(call.data.graceUntil.toISOString(), new Date(endsAt.getTime() + 7 * DAY).toISOString());
});

test('a grace period past its grace days is suspended', async () => {
  const now = new Date('2027-01-20T00:00:00Z');
  const prisma = fakePrisma({ active: [], grace: [{ id: 'g' }] });
  const service = new SubscriptionsService(prisma);
  const result = await service.sweep(now);
  assert.equal(result.suspended, 1);
  assert.deepEqual(prisma.calls.updateMany.at(-1).data, { status: 'SUSPENDED' });
});

test('reminders flag the 7, 3 and 1 day marks and leave other days alone', async () => {
  const now = new Date('2027-01-10T00:00:00Z');
  const rows = [7, 5, 3, 1].map((days) => ({
    id: `s${days}`,
    organizationId: 'o',
    stageKey: 'BASIC',
    endsAt: new Date(now.getTime() + days * DAY),
    organization: { id: 'o', name: 'عيادة' },
  }));
  const prisma = { clinicSubscription: { findMany: async () => rows } };
  const service = new SubscriptionsService(prisma);
  const out = await service.reminders(now);
  assert.deepEqual(
    out.map((r) => [r.daysLeft, r.reminder]),
    [
      [7, true],
      [5, false],
      [3, true],
      [1, true],
    ],
  );
});
