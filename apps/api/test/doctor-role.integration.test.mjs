// The doctor role: a booking belongs to a doctor, a doctor sees his own book and nothing else, reception can hand a
// visit to another doctor, the income number comes from one place, and a patient can rate the visit.
// Needs PostgreSQL + `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { login, TEST_PASSWORD as PW } from './helpers/auth.mjs';
import { consentFor } from './helpers/consent.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const ctx = {};
const call = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });
const phone = () => '+2011' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `د-${randomUUID().slice(0, 8)}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'مطوبس' } });
  const org = await prisma.organization.create({ data: { name: 'عيادة الأطباء', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع' },
  });
  const hash = await argon2.hash(PW);
  const mkUser = async (name, role) => {
    const u = await prisma.user.create({
      data: { email: `${name}-${randomUUID().slice(0, 6)}@t.test`, displayName: name, passwordHash: hash, status: 'ACTIVE' },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: u.id,
        organizationId: org.id,
        branchId: role === 'RECEPTION' || role === 'DOCTOR' ? branch.id : null,
        role,
        status: 'ACTIVE',
      },
    });
    return u;
  };
  const owner = await mkUser('owner', 'OWNER');
  const reception = await mkUser('reception', 'RECEPTION');
  const userA = await mkUser('doctor-a', 'DOCTOR');
  const userB = await mkUser('doctor-b', 'DOCTOR');
  const doctorA = await prisma.doctorProfile.create({
    data: { userId: userA.id, fullName: 'سارة أحمد', verification: 'VERIFIED', organizationLinks: { create: { branchId: branch.id } } },
  });
  const doctorB = await prisma.doctorProfile.create({
    data: { userId: userB.id, fullName: 'كريم فؤاد', verification: 'VERIFIED', organizationLinks: { create: { branchId: branch.id } } },
  });
  const svc = await prisma.medicalService.create({ data: { nameAr: `كشف-${randomUUID().slice(0, 6)}`, category: 'CONSULTATION' } });
  // The service's own doctor is the default the public booking lands on.
  const offering = await prisma.branchService.create({
    data: {
      branchId: branch.id,
      medicalServiceId: svc.id,
      bookingMode: 'DIRECT',
      doctorId: doctorA.id,
      price: 150,
      priceVerifiedAt: new Date(),
      isActive: true,
    },
  });
  Object.assign(ctx, { org, branch, owner, reception, userA, userB, doctorA, doctorB, offering });
  ctx.ownerSession = await login(API, owner.email);
  ctx.receptionSession = await login(API, reception.email);
  ctx.aSession = await login(API, userA.email);
  ctx.bSession = await login(API, userB.email);
});

after(async () => {
  await prisma.$disconnect();
});

const slotFor = (serviceId, hoursAhead = 48) =>
  prisma.availabilitySlot.create({
    data: {
      branchServiceId: serviceId,
      slotKey: randomUUID(),
      startsAt: new Date(Date.now() + hoursAhead * 3600_000),
      endsAt: new Date(Date.now() + (hoursAhead + 0.5) * 3600_000),
    },
  });
const book = async (slotId, name = 'منى حسن') => {
  const r = await fetch(API + '/bookings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      branchServiceId: ctx.offering.id,
      mode: 'DIRECT',
      patientName: name,
      patientPhone: phone(),
      slotId,
      ...(await consentFor(API)),
    }),
  });
  if (r.status !== 201) throw new Error(`booking failed: ${r.status} ${await r.text()}`);
  return r.json();
};

test('a public booking lands on the service default doctor', async () => {
  const slot = await slotFor(ctx.offering.id);
  const booking = await book(slot.id);
  const row = await prisma.booking.findUnique({ where: { id: booking.id }, select: { doctorId: true } });
  assert.equal(row.doctorId, ctx.doctorA.id);
});

test("each doctor sees his own bookings and never the other doctor's", async () => {
  const slot = await slotFor(ctx.offering.id);
  const booking = await book(slot.id, 'مريض دكتورة سارة');
  const a = await call(ctx.aSession, 'GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}`);
  assert.equal(a.status, 200);
  const aList = (await a.json()).bookings;
  assert.ok(
    aList.some((b) => b.id === booking.id),
    'doctor A sees his own booking',
  );
  const b = await call(ctx.bSession, 'GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}`);
  const bList = (await b.json()).bookings;
  assert.ok(!bList.some((x) => x.id === booking.id), "doctor B never sees doctor A's booking");

  // His own page reads the same book: what is ahead of him is his, and it is not on the other doctor's page.
  const aOwn = (await (await call(ctx.aSession, 'GET', '/me/doctor/bookings?filter=upcoming')).json()).bookings;
  const bOwn = (await (await call(ctx.bSession, 'GET', '/me/doctor/bookings?filter=upcoming')).json()).bookings;
  assert.ok(aOwn.some((i) => i.id === booking.id));
  assert.ok(!bOwn.some((i) => i.id === booking.id));
  const aSummary = await (await call(ctx.aSession, 'GET', '/me/doctor/summary')).json();
  assert.equal(aSummary.doctor.fullName, 'سارة أحمد');
});

test('a doctor taken off the clinic team stops seeing his bookings and his day at once', async () => {
  // A doctor of his own here, so revoking his membership cannot touch the doctors the other tests read.
  const hash = await argon2.hash(PW);
  const user = await prisma.user.create({
    data: { email: `doctor-c-${randomUUID().slice(0, 6)}@t.test`, displayName: 'دكتور ج', passwordHash: hash, status: 'ACTIVE' },
  });
  const membership = await prisma.organizationMembership.create({
    data: { userId: user.id, organizationId: ctx.org.id, branchId: ctx.branch.id, role: 'DOCTOR', status: 'ACTIVE' },
  });
  const doctor = await prisma.doctorProfile.create({
    data: {
      userId: user.id,
      fullName: 'دكتور ج',
      verification: 'VERIFIED',
      organizationLinks: { create: { branchId: ctx.branch.id } },
    },
  });
  const service = await prisma.branchService.create({
    data: {
      branchId: ctx.branch.id,
      medicalServiceId: ctx.offering.medicalServiceId,
      bookingMode: 'DIRECT',
      doctorId: doctor.id,
      price: 150,
      priceVerifiedAt: new Date(),
      isActive: true,
    },
  });
  const slot = await slotFor(service.id);
  const r = await fetch(API + '/bookings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      branchServiceId: service.id,
      mode: 'DIRECT',
      patientName: 'مريض دكتور ج',
      patientPhone: phone(),
      slotId: slot.id,
      ...(await consentFor(API)),
    }),
  });
  assert.equal(r.status, 201);
  const booking = await r.json();
  const session = await login(API, user.email);

  // While he is on the team: his list and his day carry his own booking.
  const before = await call(session, 'GET', '/me/doctor/bookings?filter=upcoming');
  assert.equal(before.status, 200);
  assert.ok((await before.json()).bookings.some((b) => b.id === booking.id));
  // The summary reads one day: ask for the day the appointment actually falls on.
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(slot.startsAt));
  const dayBefore = await (await call(session, 'GET', `/me/doctor/summary?date=${day}`)).json();
  assert.equal(dayBefore.today.items.length, 1, 'his day carries his own booking');
  assert.ok(
    dayBefore.patients.some((p) => p.name === 'مريض دكتور ج'),
    'his summary carries his own patient',
  );

  // Taken off the team, with his session left open on purpose: the read has to refuse, not only the next sign-in.
  await prisma.organizationMembership.update({ where: { id: membership.id }, data: { status: 'REVOKED', revokedAt: new Date() } });
  const after = await call(session, 'GET', '/me/doctor/bookings?filter=upcoming');
  assert.equal(after.status, 200);
  assert.deepEqual((await after.json()).bookings, []);
  const dayAfter = await (await call(session, 'GET', `/me/doctor/summary?date=${day}`)).json();
  assert.deepEqual(dayAfter.today.items, []);
  assert.deepEqual(dayAfter.patients, []);
  assert.equal(dayAfter.numbers.month.booked, 0);

  // Another clinic's doctor never sees a booking that is not his, whatever the team says.
  const other = await call(ctx.bSession, 'GET', '/me/doctor/bookings?filter=upcoming');
  assert.ok(!(await other.json()).bookings.some((b) => b.id === booking.id));

  // Back on the team: the same booking returns.
  await prisma.organizationMembership.update({ where: { id: membership.id }, data: { status: 'ACTIVE', revokedAt: null } });
  const again = await call(session, 'GET', '/me/doctor/bookings?filter=upcoming');
  assert.ok((await again.json()).bookings.some((b) => b.id === booking.id));
});

test('reception hands the visit to another doctor, and both books follow', async () => {
  const slot = await slotFor(ctx.offering.id);
  const booking = await book(slot.id, 'مريض هيتحول');
  const r = await call(
    ctx.receptionSession,
    'PATCH',
    `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/${booking.id}/doctor`,
    { doctorId: ctx.doctorB.id },
  );
  assert.equal(r.status, 200);
  const row = await prisma.booking.findUnique({ where: { id: booking.id }, select: { doctorId: true } });
  assert.equal(row.doctorId, ctx.doctorB.id);

  const aList = (await (await call(ctx.aSession, 'GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}`)).json())
    .bookings;
  const bList = (await (await call(ctx.bSession, 'GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}`)).json())
    .bookings;
  assert.ok(!aList.some((b) => b.id === booking.id));
  assert.ok(bList.some((b) => b.id === booking.id));
  // The move is in the booking's own history, not only in the current row.
  const events = await prisma.bookingEvent.findMany({ where: { bookingId: booking.id, eventType: 'BOOKING_DOCTOR_ASSIGNED' } });
  assert.equal(events.length, 1);
});

test('a doctor cannot reassign, and a doctor of another branch cannot be picked', async () => {
  const slot = await slotFor(ctx.offering.id);
  const booking = await book(slot.id);
  const denied = await call(ctx.aSession, 'PATCH', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/${booking.id}/doctor`, {
    doctorId: ctx.doctorB.id,
  });
  assert.equal(denied.status, 403);

  const stranger = await prisma.doctorProfile.create({ data: { fullName: 'دكتور فرع تاني' } });
  const wrong = await call(
    ctx.receptionSession,
    'PATCH',
    `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/${booking.id}/doctor`,
    { doctorId: stranger.id },
  );
  assert.equal(wrong.status, 400);
});

test('income is one number from one setting: per visit, then a share', async () => {
  // Two visits that already happened: a booking is made for a future slot, then the visit is closed the way the clinic
  // closes one, with the time moved back so it sits in the past.
  for (const name of ['مريض الدخل', 'مريض تاني']) {
    const slot = await slotFor(ctx.offering.id, 30);
    const b = await book(slot.id, name);
    await prisma.booking.update({
      where: { id: b.id },
      data: {
        status: 'COMPLETED',
        confirmedStartAt: new Date(Date.now() - 3 * 3600_000),
        confirmedEndAt: new Date(Date.now() - 2.5 * 3600_000),
      },
    });
  }

  const perVisit = await (await call(ctx.aSession, 'GET', '/me/doctor/summary')).json();
  assert.equal(perVisit.numbers.income.basis, 'PER_VISIT');
  assert.equal(perVisit.numbers.income.amount, perVisit.numbers.income.revenue);
  assert.ok(perVisit.numbers.income.completedVisits >= 1);
  // The figure can be read as arithmetic: every visit here costs 150, so the visit price is that one number.
  assert.equal(perVisit.numbers.income.unitPrice, 150);
  assert.equal(perVisit.numbers.income.averagePrice, 150);
  assert.equal(perVisit.numbers.income.amount, perVisit.numbers.income.unitPrice * perVisit.numbers.income.completedVisits);

  await prisma.doctorProfile.update({ where: { id: ctx.doctorA.id }, data: { incomeBasis: 'SHARE', incomeSharePercent: 40 } });
  const share = await (await call(ctx.aSession, 'GET', '/me/doctor/summary')).json();
  assert.equal(share.numbers.income.basis, 'SHARE');
  assert.equal(share.numbers.income.amount, Math.round((share.numbers.income.revenue * 40) / 100));
  assert.equal(share.numbers.income.unitPrice, 150, 'the visit price is still reported under a share');
  await prisma.doctorProfile.update({ where: { id: ctx.doctorA.id }, data: { incomeBasis: 'PER_VISIT', incomeSharePercent: null } });
});

test('a patient rates the visit, the doctor answers, and nobody else can', async () => {
  const slot = await slotFor(ctx.offering.id, 24);
  const booking = await book(slot.id, 'أحمد محمود');
  // The visit happened: the clinic closed it, and its time is in the past.
  await prisma.booking.update({
    where: { id: booking.id },
    data: {
      status: 'COMPLETED',
      confirmedStartAt: new Date(Date.now() - 2 * 3600_000),
      confirmedEndAt: new Date(Date.now() - 1.5 * 3600_000),
    },
  });

  const before = await (await call(ctx.aSession, 'GET', '/me/doctor/summary')).json();
  assert.equal(before.reviews.count, 0);

  const rated = await fetch(API + '/bookings/manage/review', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      publicReference: booking.publicReference,
      manageToken: booking.manageToken,
      rating: 5,
      comment: 'دكتورة محترمة والانتظار قصير',
    }),
  });
  if (rated.status !== 201) throw new Error(`review failed: ${rated.status} ${await rated.text()}`);
  const review = await rated.json();
  assert.equal(review.patientLabel, 'أحمد م.');

  // The same visit cannot be rated twice.
  const again = await fetch(API + '/bookings/manage/review', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ publicReference: booking.publicReference, manageToken: booking.manageToken, rating: 3 }),
  });
  assert.equal(again.status, 409);

  const after = await (await call(ctx.aSession, 'GET', '/me/doctor/summary')).json();
  assert.equal(after.reviews.count, 1);
  assert.equal(after.reviews.average, 5);

  const reply = await call(ctx.aSession, 'PATCH', `/me/doctor/reviews/${review.id}/reply`, { text: 'شكرًا ليك، ونورتنا.' });
  assert.equal(reply.status, 200);
  const otherDoctor = await call(ctx.bSession, 'PATCH', `/me/doctor/reviews/${review.id}/reply`, { text: 'مش تبعي' });
  assert.equal(otherDoctor.status, 403);
});

test('the platform admin can take a review down, and it leaves every list and average', async () => {
  const review = await prisma.visitReview.findFirst({ where: { doctorId: ctx.doctorA.id }, select: { id: true } });
  assert.ok(review, 'a review exists from the test above');
  const admin = await prisma.platformAdmin.create({
    data: { email: `adm-${randomUUID().slice(0, 6)}@t.test`, displayName: 'A', passwordHash: await argon2.hash(PW), status: 'ACTIVE' },
  });
  const token = (
    await (
      await fetch(API + '/platform-admin/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-client-type': 'mobile' },
        body: JSON.stringify({ email: admin.email, password: PW }),
      })
    ).json()
  ).accessToken;
  const manage = (path, method, body) =>
    fetch(API + path, {
      method,
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

  const hidden = await manage(`/platform-admin/manage/reviews/${review.id}/hide`, 'POST', { reason: 'كلام خارج الموضوع' });
  assert.equal(hidden.status, 201, await hidden.text());

  const clinic = await (await call(ctx.ownerSession, 'GET', `/organizations/${ctx.org.id}/reviews`)).json();
  assert.ok(!clinic.items.some((r) => r.id === review.id), 'the clinic no longer sees it');
  const doctorSummary = await (await call(ctx.aSession, 'GET', '/me/doctor/summary')).json();
  assert.ok(!doctorSummary.reviews.items.some((r) => r.id === review.id), 'the doctor no longer sees it');
  const audit = await prisma.auditLog.findFirst({ where: { action: 'VISIT_REVIEW_HIDDEN', entityId: review.id } });
  assert.ok(audit, 'the decision is in the audit log with its reason');
  assert.equal(audit.reason, 'كلام خارج الموضوع');

  const back = await manage(`/platform-admin/manage/reviews/${review.id}/unhide`, 'POST', {});
  assert.equal(back.status, 201);
  const after = await (await call(ctx.ownerSession, 'GET', `/organizations/${ctx.org.id}/reviews`)).json();
  assert.ok(
    after.items.some((r) => r.id === review.id),
    'putting it back restores it',
  );
});

test('the clinic reads what patients said, per doctor, and only its own', async () => {
  const owner = await call(ctx.ownerSession, 'GET', `/organizations/${ctx.org.id}/reviews`);
  assert.equal(owner.status, 200);
  const body = await owner.json();
  assert.ok(body.count >= 1, 'the clinic sees the review written above');
  assert.ok(body.average !== null);
  const mine = body.doctors.find((d) => d.id === ctx.doctorA.id);
  assert.ok(mine, 'the per-doctor summary names doctor A');
  assert.ok(mine.count >= 1);
  assert.equal(mine.fullName, 'سارة أحمد');
  // A receptionist and a doctor are not the people this screen is for.
  assert.equal((await call(ctx.receptionSession, 'GET', `/organizations/${ctx.org.id}/reviews`)).status, 403);
  assert.equal((await call(ctx.aSession, 'GET', `/organizations/${ctx.org.id}/reviews`)).status, 403);
});

test('a doctor added from the team screen lands linked to a profile', async () => {
  const email = `new-doctor-${randomUUID().slice(0, 6)}@t.test`;
  const r = await call(ctx.ownerSession, 'POST', `/organizations/${ctx.org.id}/members`, {
    email,
    displayName: 'دكتور جديد',
    role: 'DOCTOR',
    branchId: ctx.branch.id,
    temporaryPassword: 'Temp-Password-9',
  });
  if (r.status !== 201) throw new Error(`member failed: ${r.status} ${await r.text()}`);
  const body = await r.json();
  assert.ok(body.doctorProfileId, 'the member lands with a doctor profile');
  const session = await login(API, email, 'Temp-Password-9');
  assert.equal(session.status, 201);
  const me = await call(session, 'GET', '/me/doctor');
  assert.equal(me.status, 200);
  assert.equal((await me.json()).fullName, 'دكتور جديد');
  const summary = await call(session, 'GET', '/me/doctor/summary');
  assert.equal(summary.status, 200);
  assert.equal((await summary.json()).today.items.length, 0, 'his own day starts empty, not with the clinic book');
});
