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

test('recording a period closes an earlier active one and stores what was agreed', async () => {
  const created = [];
  const prisma = {
    organization: { findUnique: async () => ({ id: 'org1' }) },
    clinicSubscription: {
      updateMany: async () => ({ count: 1 }),
      create: async ({ data }) => {
        created.push(data);
        return { id: 'new', ...data };
      },
    },
    $transaction: async (fn) => fn(prisma),
  };
  const service = new SubscriptionsService(prisma);
  const row = await service.record('admin1', {
    organizationId: 'org1',
    stageKey: ' BASIC ',
    startsAt: '2027-01-01T00:00:00Z',
    endsAt: '2027-02-01T00:00:00Z',
    amountEgp: 249,
    graceDays: 7,
    noteAr: '  ',
  });
  assert.equal(row.stageKey, 'BASIC');
  assert.equal(row.amountEgp, 249);
  assert.equal(row.noteAr, null);
  assert.equal(created[0].createdBy, 'admin1');
});

test('recording refuses a period that ends before it starts, and an unknown clinic', async () => {
  const prisma = {
    organization: { findUnique: async () => null },
    clinicSubscription: { updateMany: async () => ({ count: 0 }), create: async () => ({}) },
    $transaction: async (fn) => fn(prisma),
  };
  const service = new SubscriptionsService(prisma);
  await assert.rejects(
    () => service.record('a', { organizationId: 'o', stageKey: 'S', startsAt: '2027-02-01T00:00:00Z', endsAt: '2027-01-01T00:00:00Z' }),
    /بعد البداية/,
  );
  await assert.rejects(
    () => service.record('a', { organizationId: 'o', stageKey: 'S', startsAt: '2027-01-01T00:00:00Z', endsAt: '2027-02-01T00:00:00Z' }),
    /مش موجودة/,
  );
});

test('markPaid writes the date only, and end closes the period', async () => {
  const updates = [];
  const prisma = {
    clinicSubscription: {
      findUnique: async () => ({ id: 's1' }),
      update: async ({ data }) => {
        updates.push(data);
        return { id: 's1', ...data };
      },
    },
  };
  const service = new SubscriptionsService(prisma);
  await service.markPaid('s1', '2027-01-02T10:00:00Z');
  assert.equal(updates[0].paidAt.toISOString(), '2027-01-02T10:00:00.000Z');
  await service.end('s1');
  assert.deepEqual(updates[1], { status: 'ENDED' });
});

test('list and arrears return the clinic name beside each period', async () => {
  const row = {
    id: 's1',
    organizationId: 'o1',
    stageKey: 'BASIC',
    status: 'GRACE',
    startsAt: new Date(),
    endsAt: new Date(),
    graceDays: 7,
    graceUntil: null,
    amountEgp: 249,
    paidAt: null,
    noteAr: null,
    organization: { id: 'o1', name: 'عيادة' },
  };
  const prisma = { clinicSubscription: { findMany: async () => [row] } };
  const service = new SubscriptionsService(prisma);
  const list = await service.list();
  assert.equal(list[0].organizationName, 'عيادة');
  const arrears = await service.arrears();
  assert.equal(arrears[0].status, 'GRACE');
});
