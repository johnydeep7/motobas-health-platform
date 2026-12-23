// «أقرب ميعاد» for a whole page of results, in one query.
//
// The search page shows a next available time per service. That used to cost one query per service to find the
// candidate, another to check its seats, and a third for a service whose first candidate was full. This proves the
// single query answers the same thing in the four cases that matter: an open slot, a full first slot with an open one
// behind it, a slot a live hold is keeping, and a slot whose hold has run out.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `slot${randomUUID().slice(0, 8)}`;
const ctx = {};
const inMinutes = (minutes) => new Date(Date.now() + minutes * 60_000);

async function slot(branchServiceId, minutes, seats = {}) {
  return prisma.availabilitySlot.create({
    data: {
      branchServiceId,
      slotKey: `${tag}-${randomUUID()}`,
      startsAt: inMinutes(minutes),
      endsAt: inMinutes(minutes + 20),
      capacity: seats.capacity ?? 1,
      bookedCount: seats.bookedCount ?? 0,
    },
  });
}

/**
 * A hold, placed `from` minutes ago and running out `to` minutes from now. The database refuses a window longer than
 * thirty minutes and refuses one that ends before it starts, so an expired hold has to have been placed in the past.
 */
const hold = (slotId, from, to) =>
  prisma.slotHold.create({
    data: {
      slotId,
      createdAt: inMinutes(from),
      expiresAt: inMinutes(to),
    },
  });

before(async () => {
  ({ api: API } = await startApi({}));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `قرية-${tag}` } });
  const org = await prisma.organization.create({ data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع' },
  });
  ctx.gov = gov;
  ctx.dist = dist;
  ctx.village = village;
  ctx.org = org;
  ctx.branch = branch;

  const service = async (label) => {
    const ms = await prisma.medicalService.create({ data: { nameAr: `كشف ${tag}-${label}`, category: 'CONSULTATION' } });
    const bs = await prisma.branchService.create({
      data: {
        branchId: branch.id,
        medicalServiceId: ms.id,
        bookingMode: 'DIRECT',
        price: 100,
        currency: 'EGP',
      },
    });
    return { ms, bs };
  };

  ctx.a = await service('a');
  ctx.aSlot = await slot(ctx.a.bs.id, 120);
  ctx.b = await service('b');
  await slot(ctx.b.bs.id, 120, { capacity: 1, bookedCount: 1 });
  ctx.bLater = await slot(ctx.b.bs.id, 240);
  ctx.c = await service('c');
  ctx.cSlot = await slot(ctx.c.bs.id, 120);
  await hold(ctx.cSlot.id, 0, 10);
  ctx.d = await service('d');
  ctx.dSlot = await slot(ctx.d.bs.id, 120);
  await hold(ctx.dSlot.id, -30, -20);
});

after(async () => {
  const services = ['a', 'b', 'c', 'd'].map((k) => ctx[k]);
  await prisma.slotHold.deleteMany({ where: { slot: { branchServiceId: { in: services.map((s) => s.bs.id) } } } });
  await prisma.availabilitySlot.deleteMany({ where: { branchServiceId: { in: services.map((s) => s.bs.id) } } });
  await prisma.branchService.deleteMany({ where: { id: { in: services.map((s) => s.bs.id) } } });
  await prisma.medicalService.deleteMany({ where: { id: { in: services.map((s) => s.ms.id) } } });
  await prisma.branch.deleteMany({ where: { id: ctx.branch.id } });
  await prisma.organization.deleteMany({ where: { id: ctx.org.id } });
  await prisma.village.deleteMany({ where: { id: ctx.village.id } });
  await prisma.district.deleteMany({ where: { id: ctx.dist.id } });
  await prisma.governorate.deleteMany({ where: { id: ctx.gov.id } });
  await prisma.$disconnect();
});

async function page() {
  const r = await fetch(`${API}/directory/services?villageId=${ctx.village.id}`);
  assert.equal(r.status, 200);
  const { items } = await r.json();
  return new Map(items.map((item) => [item.medicalService.nameAr.split('-').pop(), item]));
}

test('the card offers the earliest open time of a service', async () => {
  const items = await page();
  assert.equal(new Date(items.get('a').nextSlotAt).getTime(), ctx.aSlot.startsAt.getTime());
});

test('a full first slot is skipped for the open one behind it', async () => {
  const items = await page();
  assert.equal(new Date(items.get('b').nextSlotAt).getTime(), ctx.bLater.startsAt.getTime());
});

test('a slot a live hold is keeping is not offered to anyone else', async () => {
  const items = await page();
  assert.equal(items.get('c').nextSlotAt, null);
});

test('a slot whose hold has run out is offered again', async () => {
  const items = await page();
  assert.equal(new Date(items.get('d').nextSlotAt).getTime(), ctx.dSlot.startsAt.getTime());
});
