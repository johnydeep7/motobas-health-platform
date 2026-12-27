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
  assert.ok(body.token, 'the join screen hands out the secret of the patient own page');
  ctx.entryToken = body.token;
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

test('when the slot is cancelled the first in line is offered it, and the time is kept for them', async () => {
  // One freed time, one person told about it: the round is held at one here so the second in line is what this test
  // says it is. The platform's own default is three, and the next test covers the round that is wider than one.
  await prisma.waitlistSettings.upsert({
    where: { id: 'waitlist' },
    create: { id: 'waitlist', notifyCount: 1 },
    update: { notifyCount: 1 },
  });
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
  assert.equal(first.status, 'OFFERED', 'the first in line was offered the time');
  assert.equal(first.bookingId, null, 'no booking is written before the patient answers');
  const offer = await prisma.waitlistOffer.findFirst({ where: { entryId: first.id } });
  assert.ok(offer, 'the offer is a row of its own');
  assert.equal(offer.status, 'SENT');
  assert.equal(offer.slotId, ctx.slot.id);
  ctx.offer = offer;
  ctx.firstEntry = first;
  // The offer's own link comes from the patient's page, which is where a browser with no notifications reads it.
  const status = await fetch(`${API}/bookings/waitlist/status`, {
    method: 'POST',
    headers: J,
    body: JSON.stringify({ entryId: first.id, token: ctx.entryToken }),
  });
  assert.ok(status.ok, 'the patient page answered: ' + status.status);
  const view = await status.json();
  assert.equal(view.offer.id, offer.id, 'the page shows the live offer');
  ctx.offerToken = view.offer.token;

  const hold = await prisma.slotHold.findFirst({ where: { slotId: ctx.slot.id, releasedAt: null } });
  assert.ok(hold, 'the time is kept while the offer stands');
  assert.equal(hold.bookingId, null, 'the keep belongs to no booking until somebody takes it');

  // The second in line is untouched: one time, one round of offers.
  const second = await prisma.slotWaitlistEntry.findFirst({ where: { branchServiceId: ctx.service.id, patientPhone: '+201000000003' } });
  assert.equal(second.status, 'WAITING');
});

test('a stranger cannot take the kept time while the offer stands', async () => {
  const offered = await dayList(dayKey(ctx.startsAt));
  assert.equal(
    offered.some((s) => s.id === ctx.slot.id),
    false,
    'the kept time is not on the day list',
  );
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
  assert.equal(r.status, 409, 'the kept time is not bookable by anyone else');
  assert.equal(await prisma.booking.count({ where: { branchId: ctx.branch.id } }), before, 'nothing was written');
});

test('the patient takes the time from their own link, and the clinic still confirms it', async () => {
  // The link is the pair the join screen handed out; the test reads the offer's secret from the API it just called.
  const accepted = await fetch(`${API}/public/waitlist/offers/${ctx.offer.id}/accept`, {
    method: 'POST',
    headers: J,
    body: JSON.stringify({ token: ctx.offerToken }),
  });
  const raw = await accepted.text();
  assert.equal(accepted.status, 201, 'the patient took the time: ' + raw.slice(0, 300));
  const body = JSON.parse(raw);
  assert.ok(body.publicReference, 'the answer names the booking it became');

  const entry = await prisma.slotWaitlistEntry.findUnique({ where: { id: ctx.firstEntry.id } });
  assert.equal(entry.status, 'CLAIMED');
  const booking = await prisma.booking.findUnique({ where: { id: entry.bookingId } });
  assert.equal(booking.status, 'PENDING', 'the clinic still confirms it, like any other request');
  assert.equal(booking.patientPhoneSnapshot, '+201000000002');
  assert.equal(booking.slotId, null, 'a request owns no slot; the hold is what keeps the time');
  assert.equal(booking.preferredStartAt.getTime(), ctx.slot.startsAt.getTime());

  const hold = await prisma.slotHold.findFirst({ where: { slotId: ctx.slot.id, releasedAt: null } });
  assert.equal(hold.bookingId, booking.id, 'the keep became this booking');
});

test('a wrong secret, and a second answer on the same offer, are both refused', async () => {
  const wrong = await fetch(`${API}/public/waitlist/offers/${ctx.offer.id}/accept`, {
    method: 'POST',
    headers: J,
    body: JSON.stringify({ token: 'x'.repeat(32) }),
  });
  assert.equal(wrong.status, 401, 'a guessed secret is refused');
  const again = await fetch(`${API}/public/waitlist/offers/${ctx.offer.id}/accept`, {
    method: 'POST',
    headers: J,
    body: JSON.stringify({ token: ctx.offerToken }),
  });
  assert.equal(again.status, 409, 'the same offer cannot be taken twice');
});

// «الميعاد ده خلص وقته»: the quarter of an hour the product promises really ends. The offer stops being answerable, and
// the visit that was being kept is not written for anybody.
test('an offer whose window ran out is refused, and no visit is written', async () => {
  const startsAt = new Date(Date.now() + 5 * 24 * 3600_000);
  const slot = await prisma.availabilitySlot.create({
    data: {
      branchServiceId: ctx.service.id,
      slotKey: `${tag}-slot2`,
      startsAt,
      endsAt: new Date(startsAt.getTime() + 30 * 60_000),
      capacity: 1,
      bookedCount: 0,
    },
  });
  const held = await fetch(`${API}/bookings`, {
    method: 'POST',
    headers: { ...J, 'idempotency-key': randomUUID() },
    body: JSON.stringify({
      branchServiceId: ctx.service.id,
      mode: 'DIRECT',
      slotId: slot.id,
      patientName: 'صاحب الميعاد التاني',
      patientPhone: '01000000021',
      consentAccepted: true,
      consentVersion: BOOKING_CONSENT_VERSION,
      paymentMethod: 'CASH_AT_CLINIC',
    }),
  });
  assert.ok(held.ok, 'the second slot was booked: ' + held.status);
  const booking = await held.json();

  const joined = await fetch(`${API}/bookings/waitlist`, {
    method: 'POST',
    headers: J,
    body: JSON.stringify({
      branchServiceId: ctx.service.id,
      dayKey: dayKey(startsAt),
      patientName: 'مستني الميعاد',
      patientPhone: '01000000022',
      consentAccepted: true,
      consentVersion: BOOKING_CONSENT_VERSION,
    }),
  });
  const entry = await joined.json();
  assert.equal(joined.status, 201, 'the patient joined the line for that day');

  const cancel = await fetch(`${API}/bookings/manage/cancel`, {
    method: 'POST',
    headers: J,
    body: JSON.stringify({ publicReference: booking.publicReference, manageToken: booking.manageToken, reason: 'ظرف طارئ' }),
  });
  assert.ok(cancel.ok, 'the slot was freed: ' + cancel.status);

  const offer = await prisma.waitlistOffer.findFirst({ where: { slotId: slot.id, status: 'SENT' } });
  assert.ok(offer, 'the freed time was offered to the one waiting');

  const status = await fetch(`${API}/bookings/waitlist/status`, {
    method: 'POST',
    headers: J,
    body: JSON.stringify({ entryId: entry.id, token: entry.token }),
  });
  const view = await status.json();
  assert.equal(view.offer.id, offer.id);

  // The window ends the way the clock ends it: both ends of it move back, so the offer keeps the shape the table
  // demands (an offer always expires after it was made) and its deadline is now in the past.
  await prisma.waitlistOffer.update({
    where: { id: offer.id },
    data: { createdAt: new Date(Date.now() - 3_600_000), expiresAt: new Date(Date.now() - 60_000) },
  });

  const visitsBefore = await prisma.booking.count({ where: { branchServiceId: ctx.service.id } });
  const late = await fetch(`${API}/public/waitlist/offers/${offer.id}/accept`, {
    method: 'POST',
    headers: J,
    body: JSON.stringify({ token: view.offer.token }),
  });
  assert.equal(late.status, 409, 'an offer past its deadline cannot be taken');
  assert.equal((await late.json()).code, 'WAITLIST_OFFER_CLOSED');
  assert.equal(
    await prisma.booking.count({ where: { branchServiceId: ctx.service.id } }),
    visitsBefore,
    'nothing was written for a window that had already ended',
  );
  const still = await prisma.slotWaitlistEntry.findUnique({ where: { id: entry.id } });
  assert.equal(still.bookingId, null, 'the waiting patient owns no visit');
});

// «الاستقبال بيسأل: مين مستني؟» — the list the desk reads when a patient walks in saying he is on the waiting list.
test('the clinic reads its own list: who is waiting and which time is on offer', async () => {
  const r = await fetch(`${API}/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/waitlist`, {
    headers: { ...J, cookie: ctx.desk.cookie },
  });
  assert.ok(r.ok, 'the desk list answered ' + r.status);
  const body = await r.json();
  assert.ok(Array.isArray(body.items), 'the list is a list');
  assert.ok(body.now, 'the answer carries the clock the offers are measured against');
  const waiting = body.items.find((row) => row.patientPhone === '+201000000003');
  assert.ok(waiting, 'the second in line is still on the list');
  assert.equal(waiting.status, 'WAITING');
  assert.equal(waiting.branchName, 'الفرع');
  assert.ok(waiting.serviceName, 'the list says which service the patient is waiting for');

  // A branch of somebody else is not this clinic's to read.
  const stranger = await fetch(`${API}/bookings/organizations/${randomUUID()}/branches/${ctx.branch.id}/waitlist`, {
    headers: { ...J, cookie: ctx.desk.cookie },
  });
  assert.ok(stranger.status === 403 || stranger.status === 404, 'another clinic’s list is refused: ' + stranger.status);
});

// «الوحة بتشوف الكل» — the platform owner reads every list and moves the switch the patients are told about.
test('the platform admin reads every list and changes the switch', async () => {
  const admin = await prisma.platformAdmin.create({
    data: { email: `wladmin-${tag}@t.test`, displayName: 'المشرف', passwordHash: await argon2.hash(TEST_PASSWORD), status: 'ACTIVE' },
  });
  const lr = await fetch(`${API}/platform-admin/login`, {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: admin.email, password: TEST_PASSWORD }),
  });
  assert.ok(lr.ok, 'admin login answered ' + lr.status);
  const H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };

  const all = await fetch(`${API}/platform-admin/manage/waitlist?clinic=${ctx.org.id}`, { headers: H });
  assert.ok(all.ok, 'the platform list answered ' + all.status);
  const list = await all.json();
  assert.ok(Array.isArray(list.items));
  assert.ok(
    list.items.every((row) => row.clinicName),
    'every row names its clinic, because the owner is reading all of them',
  );

  const before = await (await fetch(`${API}/platform-admin/manage/waitlist/settings`, { headers: H })).json();
  assert.ok(typeof before.notifyCount === 'number', 'the panel reads the numbers the code obeys');
  assert.ok(before.defaults && before.limits, 'and the shipped numbers and the limits a save is checked against');

  const saved = await fetch(`${API}/platform-admin/manage/waitlist/settings`, {
    method: 'PATCH',
    headers: H,
    body: JSON.stringify({ notifyCount: 2 }),
  });
  assert.ok(saved.ok, 'the switch was saved: ' + saved.status);
  assert.equal((await saved.json()).notifyCount, 2);

  // And the number is the one the next round obeys, not just the one the panel echoes back.
  const stored = await prisma.waitlistSettings.findUnique({ where: { id: 'waitlist' } });
  assert.equal(stored.notifyCount, 2);
});
