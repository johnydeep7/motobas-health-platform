// «قايمة الانتظار»: المريض يسيب اسمه ورقمه ليوم كامل، وأول ميعاد يفضى في اليوم ده يروح له تلقائي.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { BOOKING_CONSENT_VERSION } from '../dist/booking/booking-consent.js';
import { login, TEST_PASSWORD } from './helpers/auth.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `wl${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ctx = {};
/** The desk, signed in the way a browser is. */
const staff = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { ...J, cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });
/** What a patient's booking page reads for a day. */
const dayList = async (date) => {
  const r = await fetch(`${API}/directory/services/${ctx.service.id}/slots?date=${date}`);
  assert.ok(r.ok, `the day list answered ${r.status}`);
  return (await r.json()).items;
};

/** A Cairo day key a few days ahead, so the slot is always in the future. */
const dayKey = (d) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  ctx.org = await prisma.organization.create({ data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  ctx.branch = await prisma.branch.create({
    data: { organizationId: ctx.org.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع' },
  });
  const svc = await prisma.medicalService.create({ data: { nameAr: `كشف-${tag}`, category: 'CONSULTATION' } });
  ctx.service = await prisma.branchService.create({ data: { branchId: ctx.branch.id, medicalServiceId: svc.id, bookingMode: 'DIRECT' } });
  ctx.startsAt = new Date(Date.now() + 3 * 24 * 3600_000);
  ctx.endsAt = new Date(ctx.startsAt.getTime() + 30 * 60_000);
  ctx.slot = await prisma.availabilitySlot.create({
    data: {
      branchServiceId: ctx.service.id,
      slotKey: `${tag}-slot`,
      startsAt: ctx.startsAt,
      endsAt: ctx.endsAt,
      capacity: 1,
      bookedCount: 0,
    },
  });
  // The appointment that holds the slot, booked the way a patient books it, so the test holds its management token.
  const made = await fetch(`${API}/bookings`, {
    method: 'POST',
    headers: { ...J, 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      branchServiceId: ctx.service.id,
      mode: 'DIRECT',
      slotId: ctx.slot.id,
      patientName: 'صاحب الميعاد',
      patientPhone: '01000000001',
      consentAccepted: true,
      consentVersion: BOOKING_CONSENT_VERSION,
      paymentMethod: 'CASH_AT_CLINIC',
    }),
  });
  assert.ok(made.ok, 'the booking was created: ' + made.status);
  ctx.booking = await made.json();
  // The desk account this file confirms with: a receptionist of the same clinic, signed in over HTTP.
  const deskUser = await prisma.user.create({
    data: { email: `desk-${tag}@t.test`, displayName: 'الاستقبال', passwordHash: await argon2.hash(TEST_PASSWORD), status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: deskUser.id, organizationId: ctx.org.id, branchId: ctx.branch.id, role: 'RECEPTION', status: 'ACTIVE' },
  });
  ctx.desk = await login(API, deskUser.email);
});

after(async () => {
  await prisma.slotHold.deleteMany({ where: { slot: { branchServiceId: ctx.service.id } } });
  await prisma.slotWaitlistEntry.deleteMany({ where: { branchServiceId: ctx.service.id } });
  await prisma.booking.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.availabilitySlot.deleteMany({ where: { branchServiceId: ctx.service.id } });
  await prisma.branchService.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.branch.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.organization.deleteMany({ where: { id: ctx.org.id } });
  await prisma.$disconnect();
});

test('a patient can join the waiting list for a full day, and is told their place', async () => {
  const r = await fetch(`${API}/bookings/waitlist`, {
    method: 'POST',
    headers: J,
    body: JSON.stringify({
      branchServiceId: ctx.service.id,
      dayKey: dayKey(ctx.startsAt),
      patientName: 'والدة أحمد',
      patientPhone: '01000000002',
      consentAccepted: true,
      consentVersion: BOOKING_CONSENT_VERSION,
    }),
  });
  const raw = await r.text();
  assert.equal(r.status, 201, `waitlist join answered ${r.status}: ${raw.slice(0, 400)}`);
  const body = JSON.parse(raw);
  assert.equal(body.position, 1);
  const entry = await prisma.slotWaitlistEntry.findUnique({ where: { id: body.id } });
  assert.equal(entry.status, 'WAITING');
  assert.equal(entry.patientPhone, '+201000000002');
});

test('a second patient queues behind the first, and a day key that is not a day is refused', async () => {
  const r = await fetch(`${API}/bookings/waitlist`, {
    method: 'POST',
    headers: J,
    body: JSON.stringify({
      branchServiceId: ctx.service.id,
      dayKey: dayKey(ctx.startsAt),
      patientName: 'أب تاني',
      patientPhone: '01000000003',
      consentAccepted: true,
      consentVersion: BOOKING_CONSENT_VERSION,
    }),
  });
  assert.equal((await r.json()).position, 2);
  const bad = await fetch(`${API}/bookings/waitlist`, {
    method: 'POST',
    headers: J,
    body: JSON.stringify({
      branchServiceId: ctx.service.id,
      dayKey: 'بكرة',
      patientName: 'اسم',
      patientPhone: '01000000004',
      consentAccepted: true,
      consentVersion: BOOKING_CONSENT_VERSION,
    }),
  });
  assert.equal(bad.status, 400);
});

test('when the slot is cancelled the first in line gets it, as a request the clinic still confirms', async () => {
  const cancel = await fetch(`${API}/bookings/manage/cancel`, {
    method: 'POST',
    headers: J,
    body: JSON.stringify({
      publicReference: ctx.booking.publicReference,
      manageToken: ctx.booking.manageToken,
      reason: 'ظرف طارئ',
    }),
  });
  assert.ok(cancel.ok, 'the patient cancelled: ' + cancel.status);

  const first = await prisma.slotWaitlistEntry.findFirst({
    where: { branchServiceId: ctx.service.id, dayKey: dayKey(ctx.startsAt) },
    orderBy: { createdAt: 'asc' },
  });
  assert.equal(first.status, 'CLAIMED', 'the first in line was handed the slot');
  assert.ok(first.bookingId, 'the hand-over points at the booking it made');
  ctx.handedBookingId = first.bookingId;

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

test('the freed time is kept for the first in line: not offered to anyone, and refused if they try', async () => {
  const hold = await prisma.slotHold.findFirst({ where: { slotId: ctx.slot.id, releasedAt: null } });
  assert.ok(hold, 'the hand-over kept the time for the person it was handed to');
  assert.equal(hold.bookingId, ctx.handedBookingId);
  // Fifteen minutes, to the second: the deadline is written by the application and the row's creation time by the
  // database, so the two clocks are allowed a few milliseconds of disagreement, not a different window.
  assert.ok(Math.abs(hold.expiresAt.getTime() - hold.createdAt.getTime() - 15 * 60_000) < 5000, 'kept for a quarter of an hour, no more');

  // The patient's own day list no longer offers the time, so nobody picks it and is refused afterwards.
  const offered = await dayList(dayKey(ctx.startsAt));
  assert.equal(
    offered.some((s) => s.id === ctx.slot.id),
    false,
    'the kept time is not on the day list',
  );

  // A stranger who still holds the id is refused, and no booking is written.
  const before = await prisma.booking.count({ where: { branchId: ctx.branch.id } });
  const r = await fetch(`${API}/bookings`, {
    method: 'POST',
    headers: { ...J, 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      branchServiceId: ctx.service.id,
      mode: 'DIRECT',
      slotId: ctx.slot.id,
      patientName: 'واحد تاني',
      patientPhone: '01000000009',
      consentAccepted: true,
      consentVersion: BOOKING_CONSENT_VERSION,
      paymentMethod: 'CASH_AT_CLINIC',
    }),
  });
  const refused = await r.text();
  assert.equal(r.status, 409, 'the kept time is not bookable by anyone else: ' + refused.slice(0, 300));
  assert.equal(await prisma.booking.count({ where: { branchId: ctx.branch.id } }), before, 'nothing was written');

  // The request itself is a normal request the whole time: pending, and owning no slot.
  const request = await prisma.booking.findUnique({ where: { id: ctx.handedBookingId } });
  assert.equal(request.status, 'PENDING');
  assert.equal(request.slotId, null);
});

test('when the quarter of an hour runs out the time goes back to everyone, and the request stays in the list', async () => {
  const hold = await prisma.slotHold.findFirst({ where: { slotId: ctx.slot.id, releasedAt: null } });
  // Shorten this one hold so the test does not wait fifteen minutes. The database still refuses a window that ends
  // before it starts or runs past half an hour, so this is the real clock being moved, not the rule being skipped.
  await prisma.slotHold.update({ where: { id: hold.id }, data: { expiresAt: new Date(hold.createdAt.getTime() + 1000) } });
  await new Promise((resolve) => setTimeout(resolve, 1200));

  // Bookable by anyone again, without anything having swept the table: the deadline is part of every query.
  const offered = await dayList(dayKey(ctx.startsAt));
  assert.ok(
    offered.some((s) => s.id === ctx.slot.id),
    'the time is on the day list again',
  );
  const r = await fetch(`${API}/bookings`, {
    method: 'POST',
    headers: { ...J, 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      branchServiceId: ctx.service.id,
      mode: 'DIRECT',
      slotId: ctx.slot.id,
      patientName: 'واحد تاني',
      patientPhone: '01000000009',
      consentAccepted: true,
      consentVersion: BOOKING_CONSENT_VERSION,
      paymentMethod: 'CASH_AT_CLINIC',
    }),
  });
  const raw = await r.text();
  assert.equal(r.status, 201, 'a stranger took the time after the keep ran out: ' + raw.slice(0, 300));
  ctx.strangerBooking = JSON.parse(raw);

  // The sweeper only tidies the record afterwards: the row says released, and why.
  const { BookingService } = await import('../dist/booking/booking.service.js');
  const swept = await new BookingService(prisma, {}).releaseExpiredSlotHolds();
  assert.ok(swept >= 1, 'the sweeper marked the finished hold');
  const after = await prisma.slotHold.findUnique({ where: { id: hold.id } });
  assert.ok(after.releasedAt, 'the hold is marked released');
  assert.equal(after.releaseReason, 'EXPIRED');

  // The request is still there, still pending: the clinic can still call the patient and confirm another time.
  const request = await prisma.booking.findUnique({ where: { id: ctx.handedBookingId } });
  assert.equal(request.status, 'PENDING');
  assert.equal(request.slotId, null);
  assert.equal(request.expiresAt.getTime() > Date.now(), true, 'the request keeps its own deadline, not the keep window');
});

test('the desk confirms the person in line into the time kept for them, and the keep becomes their booking', async () => {
  // The stranger who took the time gives it up, so it is freed again with the next person in line waiting for the day.
  const cancel = await fetch(`${API}/bookings/manage/cancel`, {
    method: 'POST',
    headers: J,
    body: JSON.stringify({
      publicReference: ctx.strangerBooking.publicReference,
      manageToken: ctx.strangerBooking.manageToken,
      reason: 'مش هقدر أجي',
    }),
  });
  assert.ok(cancel.ok, 'the stranger cancelled: ' + cancel.status);
  const second = await prisma.slotWaitlistEntry.findFirst({ where: { branchServiceId: ctx.service.id, patientPhone: '+201000000003' } });
  assert.equal(second.status, 'CLAIMED', 'the second in line was handed the time');
  const hold = await prisma.slotHold.findFirst({ where: { slotId: ctx.slot.id, releasedAt: null } });
  assert.ok(hold, 'the time is kept for them');
  assert.equal(hold.bookingId, second.bookingId);

  // The desk picks exactly that time for exactly that request.
  const confirmed = await staff(
    ctx.desk,
    'POST',
    `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/${second.bookingId}/confirm`,
    { slotId: ctx.slot.id },
  );
  const confirmedRaw = await confirmed.text();
  assert.equal(confirmed.status, 201, 'the desk confirmed the request into its kept time: ' + confirmedRaw.slice(0, 400));

  const booking = await prisma.booking.findUnique({ where: { id: second.bookingId } });
  assert.equal(booking.status, 'CONFIRMED');
  assert.equal(booking.slotId, ctx.slot.id, 'the kept time is now the booking own seat');
  const slot = await prisma.availabilitySlot.findUnique({ where: { id: ctx.slot.id } });
  assert.equal(slot.bookedCount, 1, 'the seat is taken exactly once, not twice');

  const after = await prisma.slotHold.findUnique({ where: { id: hold.id } });
  assert.ok(after.releasedAt, 'the keep ended when the booking took the seat');
  assert.equal(after.releaseReason, 'CONFIRMED');

  // And the day list now hides it for the real reason: it is booked.
  const offered = await dayList(dayKey(ctx.startsAt));
  assert.equal(
    offered.some((s) => s.id === ctx.slot.id),
    false,
  );
});
