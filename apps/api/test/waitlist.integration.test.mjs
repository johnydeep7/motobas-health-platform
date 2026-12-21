// «قايمة الانتظار»: المريض يسيب اسمه ورقمه ليوم كامل، وأول ميعاد يفضى في اليوم ده يروح له تلقائي.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { BOOKING_CONSENT_VERSION } from '../dist/booking/booking-consent.js';

let API = '';
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const tag = `wl${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ctx = {};

/** A Cairo day key a few days ahead, so the slot is always in the future. */
const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

before(async () => {
  ({ api: API } = await startApi({}));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  ctx.org = await prisma.organization.create({ data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  ctx.branch = await prisma.branch.create({ data: { organizationId: ctx.org.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع' } });
  const svc = await prisma.medicalService.create({ data: { nameAr: `كشف-${tag}`, category: 'CONSULTATION' } });
  ctx.service = await prisma.branchService.create({ data: { branchId: ctx.branch.id, medicalServiceId: svc.id, bookingMode: 'DIRECT' } });
  ctx.startsAt = new Date(Date.now() + 3 * 24 * 3600_000);
  ctx.endsAt = new Date(ctx.startsAt.getTime() + 30 * 60_000);
  ctx.slot = await prisma.availabilitySlot.create({ data: {
    branchServiceId: ctx.service.id, slotKey: `${tag}-slot`, startsAt: ctx.startsAt, endsAt: ctx.endsAt, capacity: 1, bookedCount: 0,
  } });
  // The appointment that holds the slot, booked the way a patient books it, so the test holds its management token.
  const made = await fetch(`${API}/bookings`, { method: 'POST', headers: { ...J, 'idempotency-key': randomUUID() }, body: JSON.stringify({
    branchServiceId: ctx.service.id, mode: 'DIRECT', slotId: ctx.slot.id, patientName: 'صاحب الميعاد', patientPhone: '01000000001',
    consentAccepted: true, consentVersion: BOOKING_CONSENT_VERSION, paymentMethod: 'CASH_AT_CLINIC',
  }) });
  assert.ok(made.ok, 'the booking was created: ' + made.status);
  ctx.booking = await made.json();
});

after(async () => {
  await prisma.slotWaitlistEntry.deleteMany({ where: { branchServiceId: ctx.service.id } });
  await prisma.booking.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.availabilitySlot.deleteMany({ where: { branchServiceId: ctx.service.id } });
  await prisma.branchService.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.branch.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.organization.deleteMany({ where: { id: ctx.org.id } });
  await prisma.$disconnect();
});

test('a patient can join the waiting list for a full day, and is told their place', async () => {
  const r = await fetch(`${API}/bookings/waitlist`, { method: 'POST', headers: J, body: JSON.stringify({
    branchServiceId: ctx.service.id, dayKey: dayKey(ctx.startsAt), patientName: 'والدة أحمد', patientPhone: '01000000002',
    consentAccepted: true, consentVersion: BOOKING_CONSENT_VERSION,
  }) });
  const raw = await r.text();
  assert.equal(r.status, 201, `waitlist join answered ${r.status}: ${raw.slice(0, 400)}`);
  const body = JSON.parse(raw);
  assert.equal(body.position, 1);
  const entry = await prisma.slotWaitlistEntry.findUnique({ where: { id: body.id } });
  assert.equal(entry.status, 'WAITING');
  assert.equal(entry.patientPhone, '+201000000002');
});

test('a second patient queues behind the first, and a day key that is not a day is refused', async () => {
  const r = await fetch(`${API}/bookings/waitlist`, { method: 'POST', headers: J, body: JSON.stringify({
    branchServiceId: ctx.service.id, dayKey: dayKey(ctx.startsAt), patientName: 'أب تاني', patientPhone: '01000000003',
    consentAccepted: true, consentVersion: BOOKING_CONSENT_VERSION,
  }) });
  assert.equal((await r.json()).position, 2);
  const bad = await fetch(`${API}/bookings/waitlist`, { method: 'POST', headers: J, body: JSON.stringify({
    branchServiceId: ctx.service.id, dayKey: 'بكرة', patientName: 'اسم', patientPhone: '01000000004', consentAccepted: true, consentVersion: BOOKING_CONSENT_VERSION,
  }) });
  assert.equal(bad.status, 400);
});

test('when the slot is cancelled the first in line gets it, as a request the clinic still confirms', async () => {
  const cancel = await fetch(`${API}/bookings/manage/cancel`, { method: 'POST', headers: J, body: JSON.stringify({
    publicReference: ctx.booking.publicReference, manageToken: ctx.booking.manageToken, reason: 'ظرف طارئ',
  }) });
  assert.ok(cancel.ok, 'the patient cancelled: ' + cancel.status);

  const first = await prisma.slotWaitlistEntry.findFirst({ where: { branchServiceId: ctx.service.id, dayKey: dayKey(ctx.startsAt) }, orderBy: { createdAt: 'asc' } });
  assert.equal(first.status, 'CLAIMED', 'the first in line was handed the slot');
  assert.ok(first.bookingId, 'the hand-over points at the booking it made');

  const handed = await prisma.booking.findUnique({ where: { id: first.bookingId } });
  assert.equal(handed.patientNameSnapshot, 'والدة أحمد');
  assert.equal(handed.patientPhoneSnapshot, '+201000000002');
  assert.equal(handed.status, 'PENDING', 'the clinic still confirms it, exactly like any other request');
  // The freed time is what it asks for; it holds no slot, because a request never reserves one.
  assert.equal(handed.slotId, null);
  assert.equal(handed.preferredStartAt.getTime(), ctx.slot.startsAt.getTime());
  assert.match(handed.operationalNote ?? '', /قايمة الانتظار/);

  // The second in line is untouched: one slot, one patient.
  const second = await prisma.slotWaitlistEntry.findFirst({ where: { branchServiceId: ctx.service.id, patientPhone: '+201000000003' } });
  assert.equal(second.status, 'WAITING');
});
