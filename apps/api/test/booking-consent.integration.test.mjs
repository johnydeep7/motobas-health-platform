// The patient's agreement to the booking notice.
//
// A public booking needs no patient account, so there is no account to hang a consent on: the agreement belongs to the
// booking. This suite checks the whole promise: the notice is served before there is any booking, a booking cannot be
// created without agreeing to the current text, the record names the version and keeps the exact text that was on
// screen, a replay does not double it, a staff phone booking carries none, and the clinic (and the platform owner) can
// produce it later.
// Needs PostgreSQL with migrations applied, and `npm run build:api`.
// Run: DATABASE_URL=... node --test apps/api/test/booking-consent.integration.test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import * as argon2 from 'argon2';
import { createHash, randomUUID } from 'node:crypto';
import { login, TEST_PASSWORD } from './helpers/auth.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-16';
const ctx = {};
const phone = () => '+2015' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const hours = (h) => new Date(Date.now() + h * 3600_000);
const key = () => randomUUID() + randomUUID();
const post = (p, body, extra = {}) => fetch(API + p, { method: 'POST', headers: { ...J, ...extra }, body: JSON.stringify(body) });
const staff = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { ...J, cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });
const notice = () => fetch(API + '/bookings/consent').then((r) => r.json());
const mkSlot = (serviceId, h = 48) =>
  prisma.availabilitySlot.create({
    data: { branchServiceId: serviceId, slotKey: randomUUID(), startsAt: hours(h), endsAt: hours(h + 0.5), capacity: 1 },
  });
const bookBody = (serviceId, slotId, extra = {}) => ({
  branchServiceId: serviceId,
  mode: 'DIRECT',
  patientName: 'مريض الموافقة',
  patientPhone: phone(),
  slotId,
  ...extra,
});

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));

  const gov = await prisma.governorate.create({ data: { nameAr: `كفر الشيخ-${randomUUID().slice(0, 8)}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'مطوبس' } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف', category: 'CONSULTATION' } });
  const mkClinic = async (name) => {
    const org = await prisma.organization.create({ data: { name, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
    const branch = await prisma.branch.create({ data: { organizationId: org.id, villageId: village.id, name: 'Main', addressLine: 'x' } });
    const service = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT' } });
    return { org, branch, service };
  };
  Object.assign(ctx, await mkClinic('Consent Clinic'), await mkClinic('Other Clinic').then((o) => ({ other: o })));

  const reception = await prisma.user.create({
    data: {
      email: `consent-${randomUUID().slice(0, 6)}@t.test`,
      displayName: 'Reception',
      passwordHash: await argon2.hash(TEST_PASSWORD),
      status: 'ACTIVE',
    },
  });
  await prisma.organizationMembership.create({
    data: { userId: reception.id, organizationId: ctx.org.id, branchId: ctx.branch.id, role: 'RECEPTION', status: 'ACTIVE' },
  });
  ctx.reception = reception;

  await prisma.platformAdmin.create({
    data: {
      email: `consent-admin-${randomUUID().slice(0, 6)}@s.test`,
      displayName: 'A',
      passwordHash: await argon2.hash(ADMIN_PW),
      status: 'ACTIVE',
    },
  });
  const adminEmail = (await prisma.platformAdmin.findFirst({ where: { displayName: 'A' }, orderBy: { createdAt: 'desc' } })).email;
  const lr = await post('/platform-admin/login', { email: adminEmail, password: ADMIN_PW }, { 'x-client-type': 'mobile' });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.admin = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
});
after(async () => {
  await prisma.$disconnect();
});

test('the notice is served to anyone, before there is any booking', async () => {
  const r = await fetch(API + '/bookings/consent');
  assert.equal(r.status, 200);
  assert.match(r.headers.get('cache-control') ?? '', /no-store/);
  const n = await r.json();
  // A same-day rewrite needs a suffix: the version names the words, so two texts on one day cannot share it.
  assert.match(n.version, /^\d{4}-\d{2}-\d{2}(\.\d+)?$/);
  assert.equal(n.privacyPath, '/privacy');
  assert.ok(n.points.length >= 4, 'the notice says what is collected, why, who sees it and how to erase it');
  assert.match(n.text, /اسمك ورقم موبايلك/);
  // Version 2.0 says the booking needs no account, keeps the data 24 months, and points at the erase page by name.
  assert.match(n.text, /من غير حساب/);
  assert.match(n.text, /٢٤ شهر/);
  assert.match(n.text, /تمسح اسمك ورقمك/);
  assert.match(n.text, /حذف بياناتك/);
  assert.match(n.agreeLabel, /موافق/);
  // Version ٢٫٣: the booking is free and any fee is said before confirming, and the cancellation window is the
  // clinic's with two hours as the shipped default. The birth date and gender are named again, as optional: the
  // notice says the booking goes through without them.
  assert.match(n.text, /الحجز مجاني/);
  assert.match(n.text, /قبل ما تأكد الحجز/);
  assert.match(n.text, /الافتراضي ساعتين/);
  assert.match(n.text, /تاريخ الميلاد والنوع اختياريين/, 'the birth date and gender are optional and said to be');
  assert.match(n.text, /والحجز بيمشي من غيرهم/, 'and the notice says the booking goes through without them');
  // One canonical string: every point appears in it, in order, so the stored snapshot is what the page showed.
  for (const point of n.points) assert.ok(n.text.includes(point), point);
});

test('a public booking without the agreement is refused and creates nothing', async () => {
  const slot = await mkSlot(ctx.service.id);
  const before = await prisma.booking.count();
  const r = await post('/bookings', bookBody(ctx.service.id, slot.id), { 'Idempotency-Key': key() });
  assert.equal(r.status, 400);
  const body = await r.json();
  assert.equal(body.code, 'CONSENT_REQUIRED');
  assert.equal(await prisma.booking.count(), before, 'no booking was created');
  assert.equal(await prisma.bookingConsent.count({ where: { booking: { branchServiceId: ctx.service.id } } }), 0);
  // An unchecked box is not an agreement either.
  const no = await post(
    '/bookings',
    bookBody(ctx.service.id, slot.id, { consentAccepted: false, consentVersion: (await notice()).version }),
    { 'Idempotency-Key': key() },
  );
  assert.equal(no.status, 400);
  assert.equal((await no.json()).code, 'CONSENT_REQUIRED');
});

test('an agreement to an older version of the text is refused, and says which version is current', async () => {
  const slot = await mkSlot(ctx.service.id);
  const r = await post('/bookings', bookBody(ctx.service.id, slot.id, { consentAccepted: true, consentVersion: '2020-01-01' }), {
    'Idempotency-Key': key(),
  });
  assert.equal(r.status, 400);
  const body = await r.json();
  assert.equal(body.code, 'CONSENT_VERSION_MISMATCH');
  assert.equal(body.currentVersion, (await notice()).version);
  assert.equal(await prisma.booking.count({ where: { branchServiceId: ctx.service.id, slotId: slot.id } }), 0);
});

test('the agreement is stored with the booking: the version, the exact text, and when', async () => {
  const n = await notice();
  const slot = await mkSlot(ctx.service.id);
  const started = Date.now();
  const r = await post('/bookings', bookBody(ctx.service.id, slot.id, { consentAccepted: true, consentVersion: n.version }), {
    'Idempotency-Key': key(),
  });
  assert.equal(r.status, 201, await r.clone().text());
  const created = await r.json();
  const row = await prisma.bookingConsent.findUnique({ where: { bookingId: created.id } });
  assert.ok(row, 'the agreement is on the booking');
  assert.equal(row.version, n.version);
  assert.equal(row.textAr, n.text, 'the stored text is exactly what was served to the page');
  assert.equal(row.textSha256, createHash('sha256').update(n.text, 'utf8').digest('hex'));
  assert.ok(row.acceptedAt.getTime() >= started - 1000 && row.acceptedAt.getTime() <= Date.now() + 1000);
  // The booking's own event trail names the version too, so an audit read does not need the consent table.
  const event = await prisma.bookingEvent.findFirst({ where: { bookingId: created.id, eventType: 'BOOKING_CREATED' } });
  assert.equal(event.metadata.consentVersion, n.version);
});

test('an idempotent replay returns the same booking and does not add a second agreement', async () => {
  const n = await notice();
  const slot = await mkSlot(ctx.service.id);
  const k = key();
  const body = bookBody(ctx.service.id, slot.id, { consentAccepted: true, consentVersion: n.version });
  const first = await (await post('/bookings', body, { 'Idempotency-Key': k })).json();
  const again = await post('/bookings', body, { 'Idempotency-Key': k });
  assert.equal(again.status, 201);
  assert.equal((await again.json()).id, first.id);
  assert.equal(await prisma.bookingConsent.count({ where: { bookingId: first.id } }), 1);
});

test('a phone booking without the receptionist attesting the patient agreed is refused', async () => {
  const session = await login(API, ctx.reception.email, TEST_PASSWORD);
  const slot = await mkSlot(ctx.service.id);
  const before = await prisma.booking.count();
  const r = await staff(session, 'POST', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/phone-booking`, {
    branchServiceId: ctx.service.id,
    slotId: slot.id,
    patientName: 'مريض تليفون',
    patientPhone: phone(),
  });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).code, 'CONSENT_REQUIRED');
  assert.equal(await prisma.booking.count(), before, 'no booking was created');
  const unchecked = await staff(session, 'POST', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/phone-booking`, {
    branchServiceId: ctx.service.id,
    slotId: slot.id,
    patientName: 'مريض تليفون',
    patientPhone: phone(),
    consentAttested: false,
  });
  assert.equal(unchecked.status, 400);
});

test('a phone booking records the receptionist attestation: who took it, the same notice, and when', async () => {
  const n = await notice();
  const session = await login(API, ctx.reception.email, TEST_PASSWORD);
  const slot = await mkSlot(ctx.service.id);
  const started = Date.now();
  const r = await staff(session, 'POST', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/phone-booking`, {
    branchServiceId: ctx.service.id,
    slotId: slot.id,
    patientName: 'مريض تليفون',
    patientPhone: phone(),
    consentAttested: true,
  });
  assert.equal(r.status, 201, await r.clone().text());
  const created = await r.json();
  const row = await prisma.bookingConsent.findUnique({ where: { bookingId: created.id } });
  assert.ok(row, 'the phone booking carries an agreement too');
  assert.equal(row.channel, 'PHONE');
  assert.equal(row.attestedByUserId, ctx.reception.id, 'and names the person who took it');
  assert.equal(row.version, n.version);
  assert.equal(row.textAr, n.text);
  assert.ok(row.acceptedAt.getTime() >= started - 1000 && row.acceptedAt.getTime() <= Date.now() + 1000);

  const read = await staff(session, 'GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/${created.id}/consent`);
  assert.equal(read.status, 200);
  const body = await read.json();
  assert.equal(body.consent.channel, 'PHONE');
  assert.equal(body.consent.attestedBy.id, ctx.reception.id);
});

test('the clinic can produce the agreement later, and only for its own bookings', async () => {
  const n = await notice();
  const slot = await mkSlot(ctx.service.id);
  const created = await (
    await post('/bookings', bookBody(ctx.service.id, slot.id, { consentAccepted: true, consentVersion: n.version }), {
      'Idempotency-Key': key(),
    })
  ).json();
  const session = await login(API, ctx.reception.email, TEST_PASSWORD);

  const read = await staff(session, 'GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/${created.id}/consent`);
  assert.equal(read.status, 200);
  const body = await read.json();
  assert.equal(body.publicReference, created.publicReference);
  assert.equal(body.consent.version, n.version);
  assert.equal(body.consent.textAr, n.text);
  assert.equal(body.consent.channel, 'WEBSITE');
  assert.equal(body.consent.attestedBy, null, 'the patient agreed on the page, so no staff member attested it');
  assert.ok(body.consent.acceptedAt);

  // A booking that belongs to another clinic is not visible through this clinic's staff session.
  const otherSlot = await mkSlot(ctx.other.service.id);
  const otherBooking = await (
    await post('/bookings', bookBody(ctx.other.service.id, otherSlot.id, { consentAccepted: true, consentVersion: n.version }), {
      'Idempotency-Key': key(),
    })
  ).json();
  const crossed = await staff(session, 'GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/${otherBooking.id}/consent`);
  assert.equal(crossed.status, 404);
  assert.equal(
    (await fetch(API + `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/${created.id}/consent`)).status,
    401,
    'no session, no record',
  );
});

test('the platform owner can produce it too, for any booking on the platform', async () => {
  const n = await notice();
  const slot = await mkSlot(ctx.service.id);
  const created = await (
    await post('/bookings', bookBody(ctx.service.id, slot.id, { consentAccepted: true, consentVersion: n.version }), {
      'Idempotency-Key': key(),
    })
  ).json();
  const read = await fetch(API + `/platform-admin/manage/bookings/${created.id}/consent`, { headers: ctx.admin });
  assert.equal(read.status, 200);
  assert.equal((await read.json()).consent.version, n.version);
  assert.equal((await fetch(API + `/platform-admin/manage/bookings/${created.id}/consent`)).status, 401);
});

test('erasing the patient keeps the agreement, which names no one', async () => {
  const n = await notice();
  const slot = await mkSlot(ctx.service.id);
  const created = await (
    await post('/bookings', bookBody(ctx.service.id, slot.id, { consentAccepted: true, consentVersion: n.version }), {
      'Idempotency-Key': key(),
    })
  ).json();
  const erased = await post('/bookings/manage/erase', { publicReference: created.publicReference, manageToken: created.manageToken });
  assert.equal(erased.status, 201);
  const row = await prisma.bookingConsent.findUnique({ where: { bookingId: created.id } });
  assert.ok(row, 'the record of what the patient agreed to survives the erasure');
  assert.ok(!row.textAr.includes(created.publicReference), 'and it carries nothing about the person');
});
