// «تقارير المرضى»: the routes, the roles and the filters.
//
// The report is the clinic's own visits. These tests prove who may read it, that the search, the age range and the tag
// narrow the same read, that a visit without a birth date or a sex is counted «غير محدد» rather than dropped, and that
// every read is in the audit log.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { login, TEST_PASSWORD as PW } from './helpers/auth.mjs';

const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `pr${randomUUID().slice(0, 8)}`;
const ctx = {};
let API = '';

const call = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'مطوبس' } });
  // The clinic is on the first level: the reports are what that level opens, and the plan itself has its own test file.
  const org = await prisma.organization.create({
    data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED', plan: 'TIER_1' },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع' },
  });
  const hash = await argon2.hash(PW);
  const mkUser = async (name, role) => {
    const u = await prisma.user.create({
      data: { email: `${name}-${randomUUID().slice(0, 6)}@t.test`, displayName: name, passwordHash: hash, status: 'ACTIVE' },
    });
    await prisma.organizationMembership.create({
      data: { userId: u.id, organizationId: org.id, branchId: role === 'OWNER' ? null : branch.id, role, status: 'ACTIVE' },
    });
    return u;
  };
  const owner = await mkUser('owner', 'OWNER');
  const manager = await mkUser('manager', 'MANAGER');
  const doctorUser = await mkUser('doctor', 'DOCTOR');
  const doctor = await prisma.doctorProfile.create({
    data: {
      userId: doctorUser.id,
      fullName: 'سارة أحمد',
      verification: 'VERIFIED',
      organizationLinks: { create: { branchId: branch.id } },
    },
  });
  const svc = await prisma.medicalService.create({ data: { nameAr: `كشف-${tag}`, category: 'CONSULTATION' } });
  const offering = await prisma.branchService.create({
    data: {
      branchId: branch.id,
      medicalServiceId: svc.id,
      bookingMode: 'DIRECT',
      doctorId: doctor.id,
      price: 150,
      priceVerifiedAt: new Date(),
      isActive: true,
    },
  });
  const tagRow = await prisma.diagnosisTag.create({ data: { nameAr: `وسم ${tag}` } });

  // Three visits that happened: a young male with a tag, an adult female, and one with nothing written about the patient.
  const at = (daysAgo) => new Date(Date.now() - daysAgo * 86_400_000);
  // A direct booking needs its slot, and a confirmed time needs a later end: the database enforces both, so the fixture
  // writes a booking the way the product does instead of a row that only looks like one.
  const visit = async (over) => {
    const start = at(2);
    const slot = await prisma.availabilitySlot.create({
      data: {
        branchServiceId: offering.id,
        slotKey: randomUUID(),
        startsAt: start,
        endsAt: new Date(start.getTime() + 30 * 60_000),
      },
      select: { id: true },
    });
    return prisma.booking.create({
      data: {
        publicReference: `MTB-${randomUUID().slice(0, 8).toUpperCase()}`,
        patientNameSnapshot: 'منى حسن',
        patientPhoneSnapshot: '+2010' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'),
        branchId: branch.id,
        branchServiceId: offering.id,
        doctorId: doctor.id,
        status: 'COMPLETED',
        mode: 'DIRECT',
        source: 'WEBSITE',
        slotId: slot.id,
        confirmedStartAt: start,
        confirmedEndAt: new Date(start.getTime() + 30 * 60_000),
        idempotencyKey: randomUUID(),
        manageTokenHash: randomUUID(),
        manageTokenExpiresAt: at(-1),
        ...over,
      },
      select: { id: true },
    });
  };
  const young = await visit({ patientNameSnapshot: 'طفل صغير', patientBirthDate: new Date('2020-05-01T00:00:00Z'), patientGender: 'MALE' });
  await prisma.visitNote.create({
    data: { bookingId: young.id, doctorId: doctor.id, branchId: branch.id, bodyAr: 'ملاحظة', diagnosisTagId: tagRow.id },
  });
  await visit({ patientNameSnapshot: 'منى حسن', patientBirthDate: new Date('1985-07-14T00:00:00Z'), patientGender: 'FEMALE' });
  await visit({ patientNameSnapshot: 'بلا بيانات' });

  Object.assign(ctx, { org, branch, offering, tagRow, young });
  ctx.ownerSession = await login(API, owner.email);
  ctx.managerSession = await login(API, manager.email);
  ctx.doctorSession = await login(API, doctorUser.email);
});

after(async () => {
  await prisma.$disconnect();
});

const base = () => `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/reports/patients`;
// The report keeps at most a year, counted back from its last day: a window that ends far in the future would leave the
// visits outside it, so the window ends today like the page's own.
const qs = `from=2026-01-01&to=${new Date().toISOString().slice(0, 10)}`;

/** One read, read once: the body is taken as text so a failure can print what the server actually said. */
async function read(url) {
  const r = await call(ctx.ownerSession, 'GET', url);
  const text = await r.text();
  assert.equal(r.status, 200, `GET ${url} -> ${r.status}: ${text.slice(0, 400)}`);
  return JSON.parse(text);
}

test('the owner reads the report: visits, patients, and the missing facts counted as «غير محدد»', async () => {
  // What the fixture wrote, read straight from the table: if the report is empty, this says which side is empty.
  const written = await prisma.booking.count({ where: { branchId: ctx.branch.id, status: 'COMPLETED' } });
  const report = await read(`${base()}?${qs}`);
  assert.equal(written, 3, `the fixture wrote ${written} visits`);
  assert.ok(report.totals.visits >= 3, `visits counted: ${report.totals.visits}`);
  assert.ok(report.totals.genderUnknown >= 1, 'the visit with no sex is counted, not dropped');
  assert.ok(report.totals.ageUnknown >= 1, 'the visit with no birth date is counted, not dropped');
  assert.equal(report.byGender.male + report.byGender.female + report.byGender.unknown, report.totals.visits);
  const audit = await prisma.auditLog.findMany({ where: { action: 'PATIENT_REPORT_VIEWED' } });
  assert.ok(audit.length >= 1, 'reading the report is in the audit log');
});

test('the search, the age range and the tag each narrow the same read', async () => {
  const all = await read(`${base()}?${qs}`);
  const byName = await read(`${base()}?${qs}&q=${encodeURIComponent('طفل')}`);
  assert.ok(byName.totals.visits < all.totals.visits, `the search narrows ${all.totals.visits} to ${byName.totals.visits}`);
  assert.ok(byName.rows.every((row) => row.patientName.includes('طفل')));

  const young = await read(`${base()}?${qs}&minAge=0&maxAge=10`);
  assert.ok(young.totals.visits >= 1);
  assert.ok(young.rows.every((row) => row.age === null || row.age <= 10));

  const tagged = await read(`${base()}?${qs}&tagId=${ctx.tagRow.id}`);
  assert.equal(tagged.totals.visits, 1);
  assert.equal(tagged.rows[0].diagnosisTag, ctx.tagRow.nameAr);
});

test('a manager reads it, a doctor does not, and nobody without a session does', async () => {
  assert.equal((await call(ctx.managerSession, 'GET', `${base()}?from=2026-01-01&to=2030-01-01`)).status, 200);
  assert.equal((await call(ctx.doctorSession, 'GET', `${base()}?from=2026-01-01&to=2030-01-01`)).status, 403);
  assert.equal((await fetch(API + base())).status, 401);
});

test('another clinic does not read this one', async () => {
  const other = await prisma.organization.create({ data: { name: `عيادة تانية ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const r = await call(ctx.ownerSession, 'GET', `/bookings/organizations/${other.id}/reports/patients`);
  assert.equal(r.status, 403);
});

test('a clinic on the free plan reads its own real numbers for the month, locked, and the sentence says where the rest opens', async () => {
  await prisma.organization.update({ where: { id: ctx.org.id }, data: { plan: 'FREE' } });
  const r = await call(ctx.ownerSession, 'GET', `${base()}?from=2026-01-01&to=2030-01-01`);
  assert.equal(r.status, 200, await r.clone().text());
  const body = await r.json();
  assert.equal(body.locked, true);
  assert.match(body.message, /المستوى الأول/, 'the lock names the level the reports start at: ' + JSON.stringify(body));
  assert.equal(typeof body.summary.visits, 'number');
  assert.equal(typeof body.summary.noShows, 'number');
  assert.ok(body.summary.avgWaitMinutes === null || typeof body.summary.avgWaitMinutes === 'number');
  assert.match(body.summary.month, /^\d{4}-\d{2}$/);
  // The locked answer carries no visits list: the numbers are the clinic's own, the rows stay behind the plan.
  assert.equal(body.rows, undefined);
  const org = await prisma.organization.findUnique({ where: { id: ctx.org.id }, select: { verificationStatus: true } });
  assert.equal(org.verificationStatus, 'VERIFIED');

  // «متوسط الانتظار»: a visit checked in and then closed this month gives a real number; the count is the clinic's own.
  const now = new Date();
  const started = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 9));
  const seenSlot = await prisma.availabilitySlot.create({
    data: {
      branchServiceId: ctx.offering.id,
      slotKey: randomUUID(),
      startsAt: started,
      endsAt: new Date(started.getTime() + 30 * 60_000),
    },
    select: { id: true },
  });
  const seen = await prisma.booking.create({
    data: {
      slotId: seenSlot.id,
      publicReference: `MTB-${randomUUID().slice(0, 8).toUpperCase()}`,
      patientNameSnapshot: 'منى حسن',
      patientPhoneSnapshot: '+2010' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'),
      branchId: ctx.branch.id,
      branchServiceId: ctx.offering.id,
      status: 'COMPLETED',
      mode: 'DIRECT',
      source: 'WEBSITE',
      confirmedStartAt: started,
      confirmedEndAt: new Date(started.getTime() + 30 * 60_000),
      idempotencyKey: randomUUID(),
      manageTokenHash: randomUUID(),
      manageTokenExpiresAt: new Date(now.getTime() + 86_400_000),
    },
    select: { id: true },
  });
  await prisma.bookingEvent.createMany({
    data: [
      { bookingId: seen.id, eventType: 'BOOKING_CHECKED_IN', createdAt: new Date(started.getTime()) },
      { bookingId: seen.id, eventType: 'BOOKING_COMPLETED', createdAt: new Date(started.getTime() + 20 * 60_000) },
    ],
  });
  const again = await (await call(ctx.ownerSession, 'GET', `${base()}?from=2026-01-01&to=2030-01-01`)).json();
  assert.equal(again.locked, true);
  assert.ok(again.summary.visits >= 1, 'the visit counted in this month');
  assert.equal(again.summary.avgWaitMinutes, 20, 'the wait is the real minutes from check-in to closing');
  await prisma.organization.update({ where: { id: ctx.org.id }, data: { plan: 'TIER_1' } });
});
