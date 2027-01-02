// «مفيش مواعيد» مش «مفيش حجز».
//
// A direct service that has published nothing has no time to offer, and the page sends the patient to «اطلب حجز» instead
// of a phone number. This suite proves the API agrees with that page:
//   - with no open time, a REQUEST is accepted on a DIRECT service and lands as a pending request;
//   - the moment the service has an open time, the same request is refused with BOOKING_SERVICE_MODE_ONLY, so a crafted
//     link cannot turn an instant booking into a request;
//   - a time that exists but is full is not a time to take, so the request still goes through.
// Needs PostgreSQL + `npm run build:api`. Run through `npm run test:integration`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { consentFor } from './helpers/consent.mjs';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const H = { 'content-type': 'application/json' };
const tag = `rf${randomUUID().slice(0, 8)}`;
const phone = () => '+2012' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const ctx = {};

const post = (p, body, extra = {}) => fetch(API + p, { method: 'POST', headers: { ...H, ...extra }, body: JSON.stringify(body) });

/** A request for a day ahead, the way the booking page sends one. */
async function requestBooking() {
  return post(
    '/bookings',
    {
      branchServiceId: ctx.service.id,
      mode: 'REQUEST',
      patientName: 'مريض اختبار',
      patientPhone: phone(),
      preferredStartAt: new Date(Date.now() + 26 * 3600_000).toISOString(),
      ...(await consentFor(API)),
    },
    { 'Idempotency-Key': randomUUID() + randomUUID() },
  );
}

before(async () => {
  ({ api: API } = await startApi({ env: { DISABLE_AUTOMATION_JOBS: 'true' } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const org = await prisma.organization.create({
    data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED', bookingAcceptance: 'AUTO' },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع ١' },
  });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف ${tag}`, category: 'CONSULTATION' } });
  ctx.service = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', durationMinutes: 20, isActive: true },
  });
});

after(async () => {
  await prisma.$disconnect();
});

test('a direct service with nothing published takes a request', async () => {
  const r = await requestBooking();
  const text = await r.text();
  assert.equal(r.status, 201, text);
  const body = JSON.parse(text);
  assert.equal(body.status, 'PENDING', 'a request is not a confirmed appointment');
  assert.equal(body.mode, 'REQUEST');
});

test('once the service has an open time, the request is refused and the time is what to take', async () => {
  await prisma.availabilitySlot.create({
    data: {
      branchServiceId: ctx.service.id,
      slotKey: randomUUID(),
      startsAt: new Date(Date.now() + 48 * 3600_000),
      endsAt: new Date(Date.now() + 48.5 * 3600_000),
      capacity: 1,
    },
  });
  const r = await requestBooking();
  const text = await r.text();
  assert.equal(r.status, 400, text);
  const body = JSON.parse(text);
  assert.equal(body.code, 'BOOKING_SERVICE_MODE_ONLY', 'a published time keeps its own rule');
  assert.equal(body.mode, 'DIRECT');
});

test('a time that exists but is full is not a time to take, so the request still goes through', async () => {
  await prisma.availabilitySlot.updateMany({
    where: { branchServiceId: ctx.service.id },
    data: { bookedCount: 1 },
  });
  const r = await requestBooking();
  const text = await r.text();
  assert.equal(r.status, 201, text);
  assert.equal(JSON.parse(text).mode, 'REQUEST');
});
