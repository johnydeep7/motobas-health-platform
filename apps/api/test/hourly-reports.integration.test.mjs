// The hourly report at both levels: a facility's own screen and the owner's platform-wide one.
//
// What this suite proves, against a real database and a running API:
//   - off, both levels answer nothing at all;
//   - on, a facility's report counts only its own bookings, grouped by the Cairo hour they are for;
//   - the branch report narrows to one branch, and the platform-wide one sees every facility;
//   - another facility's owner cannot read this one's report;
//   - the window is bounded, and a report that asks for longer is trimmed to the most recent month and says so.
// Needs PostgreSQL + `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as argon2 from 'argon2';
import { restoreSwitches } from './helpers/feature-switches.mjs';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = `hr${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ctx = {};
let seq = 0;

const post = (p, b, h = {}) => fetch(API + p, { method: 'POST', headers: { ...J, ...h }, body: JSON.stringify(b) });
const get = (p, token) => fetch(API + p, { headers: { authorization: `Bearer ${token}` } });
const login = async (identifier) =>
  (await (await post('/auth/login', { identifier, password: 'Correct-Horse-9' }, { 'x-client-type': 'mobile' })).json()).accessToken;
const { cairoDayKey } = await import(path.join(root, 'dist/booking/booking-analytics.js'));
const keyAgo = (n) => cairoDayKey(new Date(Date.now() - n * 86400_000));

/** A booking for a Cairo wall-clock hour on a Cairo day, stored the way the platform stores it. */
const mk = (svc, key, status, hour, minute = 0) =>
  prisma.booking.create({
    data: {
      publicReference: 'R' + randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase(),
      patientNameSnapshot: 'مريض ' + String(++seq),
      patientPhoneSnapshot: `+2010${String(100000 + seq).padStart(8, '0')}`,
      branchId: svc.branchId,
      branchServiceId: svc.id,
      status,
      mode: 'REQUEST',
      preferredStartAt: new Date(`${key}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+02:00`),
      confirmedStartAt: new Date(`${key}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+02:00`),
      confirmedEndAt: new Date(`${key}T${String(hour + 1).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00+02:00`),
      idempotencyKey: 'k' + ++seq + randomUUID(),
      manageTokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
      manageTokenExpiresAt: new Date(Date.now() + 864e5),
      paymentMethod: 'CASH_AT_CLINIC',
    },
  });

before(async () => {
  ({ api: API } = await startApi({ env: { DISABLE_AUTOMATION_JOBS: 'true' } }));
  const hash = await argon2.hash('Correct-Horse-9');
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف ${tag}`, category: 'CONSULTATION' } });
  const mkOrg = async (name) => {
    const org = await prisma.organization.create({ data: { name: `${name} ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
    const branch = await prisma.branch.create({
      data: { organizationId: org.id, villageId: village.id, name: `Br ${name}`, addressLine: 'شارع ١' },
    });
    const svc = await prisma.branchService.create({
      data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'REQUEST', price: 150 },
    });
    return { org, branch, svc };
  };
  const A = await mkOrg('A');
  const B = await mkOrg('B');
  // «مشترك ميعاد»: the hourly report is sold in that stage, so the facility that reads it sits there. B stays on
  // «بداية ميعاد», which is what the package test below reads.
  await prisma.organization.update({ where: { id: A.org.id }, data: { plan: 'TIER_1', planStageKey: 'SUBSCRIBER' } });
  const second = await prisma.branch.create({
    data: { organizationId: A.org.id, villageId: village.id, name: 'Br A2', addressLine: 'شارع ٢' },
  });
  const secondSvc = await prisma.branchService.create({
    data: { branchId: second.id, medicalServiceId: ms.id, bookingMode: 'REQUEST', price: 100 },
  });
  const member = async (name, org, role) => {
    const u = await prisma.user.create({
      data: { email: `${name}-${tag}@t.test`, displayName: name, passwordHash: hash, status: 'ACTIVE' },
    });
    await prisma.organizationMembership.create({ data: { userId: u.id, organizationId: org.id, role, status: 'ACTIVE' } });
    return u;
  };
  const ownerA = await member('ownerA', A.org, 'OWNER');
  const ownerB = await member('ownerB', B.org, 'OWNER');
  const recA = await member('recA', A.org, 'RECEPTION');
  await prisma.platformAdmin.create({ data: { email: `adm-${tag}@s.test`, displayName: 'A', passwordHash: hash, status: 'ACTIVE' } });

  const today = keyAgo(0);
  const tenDaysAgo = keyAgo(10);
  // Three bookings at 09:00 Cairo today in branch A, one at 17:00 in the facility's second branch, one a fortnight ago.
  await mk(A.svc, today, 'CONFIRMED', 9);
  await mk(A.svc, today, 'COMPLETED', 9);
  await mk(A.svc, today, 'CHECKED_IN', 9, 30);
  await mk(A.svc, today, 'CANCELLED', 17);
  await mk(secondSvc, today, 'CONFIRMED', 13);
  await mk(A.svc, tenDaysAgo, 'COMPLETED', 9);
  await mk(B.svc, today, 'CONFIRMED', 11);
  Object.assign(ctx, { A, B, second, today, tenDaysAgo, adminEmail: `adm-${tag}@s.test` });
  ctx.tok = { ownerA: await login(ownerA.email), ownerB: await login(ownerB.email), recA: await login(recA.email) };
  ctx.admin = (
    await (
      await post('/platform-admin/login', { email: ctx.adminEmail, password: 'Correct-Horse-9' }, { 'x-client-type': 'mobile' })
    ).json()
  ).accessToken;
});

after(async () => {
  await prisma.featureSwitch.updateMany({ where: { key: 'HOURLY_REPORTS' }, data: { isEnabled: false } });
  await prisma.booking.deleteMany({ where: { branchService: { branch: { organization: { name: { contains: tag } } } } } });
  await prisma.branchService.deleteMany({ where: { branch: { organization: { name: { contains: tag } } } } });
  await prisma.branch.deleteMany({ where: { organization: { name: { contains: tag } } } });
  await prisma.organization.deleteMany({ where: { name: { contains: tag } } });
  await prisma.$disconnect();
});

const clinicUrl = (range = '') => `/bookings/organizations/${ctx.A.org.id}/reports/hourly${range}`;
const branchUrl = (range = '') => `/bookings/organizations/${ctx.A.org.id}/branches/${ctx.A.branch.id}/reports/hourly${range}`;
const adminUrl = (range = '') => `/platform-admin/reports/hourly${range}`;
const setSwitch = async (on) =>
  (
    await fetch(API + '/platform-admin/manage/features/HOURLY_REPORTS', {
      method: 'PATCH',
      headers: { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + ctx.admin },
      body: JSON.stringify({ enabled: on }),
    })
  ).status;

test('off, neither level answers anything at all', async () => {
  for (const [url, token] of [
    [clinicUrl(), ctx.tok.ownerA],
    [branchUrl(), ctx.tok.ownerA],
    [adminUrl(), ctx.admin],
  ]) {
    const response = await get(url, token);
    assert.equal(response.status, 200, url);
    assert.deepEqual(await response.json(), { enabled: false }, `${url} says nothing while the switch is off`);
  }
});

test("on, a facility reads its own bookings grouped by the Cairo hour, and nobody else's", async () => {
  assert.equal(await setSwitch(true), 200);
  // An explicit window, so the report covers the booking from ten days ago as well as today's.
  const report = await (await get(clinicUrl(`?from=${keyAgo(10)}&to=${keyAgo(0)}`), ctx.tok.ownerA)).json();
  assert.equal(report.enabled, true);
  assert.equal(report.totals.bookings, 6, "the facility's bookings inside the window: five today and one ten days ago");
  assert.equal(report.byHour.length, 24);
  // 09:00 holds three bookings, 17:00 one that was cancelled, 13:00 one in the second branch, and the tenth-day one at 09:00.
  assert.equal(report.byHour[9].bookings, 4);
  assert.equal(report.byHour[13].bookings, 1);
  // The cancelled one is still a booking in its hour, and it is the active count that says it holds no time.
  assert.equal(report.byHour[17].bookings, 1);
  assert.equal(report.byHour[17].active, 0, 'a cancelled booking holds no hour');
  assert.equal(report.byHour[9].active, 4);
  assert.equal(report.byHour[11].bookings, 0, "the other facility's booking is not in this report");
  assert.equal(report.totals.active, 5);
  assert.equal(report.peak.hour, 9);
});

test('the branch report is one branch, and the platform-wide one sees every facility', async () => {
  const range = `?from=${keyAgo(10)}&to=${keyAgo(0)}`;
  const branch = await (await get(branchUrl(range), ctx.tok.ownerA)).json();
  assert.equal(branch.totals.bookings, 5, 'the second branch is not this branch');
  assert.equal(branch.byHour[13].bookings, 0);
  const platform = await (await get(adminUrl(range), ctx.admin)).json();
  // The shared test database holds other suites' bookings too, so the platform-wide report is at least this test's own.
  assert.ok(platform.byHour[11].bookings >= 1, 'the other facility is in the platform-wide report');
  assert.ok(platform.byHour[9].bookings >= 4, 'and this one is too');
  // And the owner can narrow the platform report to one facility, which is what the panel offers.
  const narrowed = await (await get(adminUrl(`${range}&organizationId=${ctx.A.org.id}`), ctx.admin)).json();
  assert.equal(narrowed.totals.bookings, 6, 'the facility, both its branches, and nothing from the other one');
  assert.equal(narrowed.byHour[11].bookings, 0);
});

test("another facility cannot read this one's report, and a member who cannot manage is refused", async () => {
  const other = await get(clinicUrl(), ctx.tok.ownerB);
  assert.ok(other.status === 403 || other.status === 404, 'another owner: ' + other.status);
  const reception = await get(clinicUrl(), ctx.tok.recA);
  assert.equal(reception.status, 403, 'reports are for an owner or a manager');
});

test('the window is bounded: a year is trimmed to the most recent month and says so', async () => {
  const report = await (await get(clinicUrl(`?from=${keyAgo(365)}&to=${keyAgo(0)}`), ctx.tok.ownerA)).json();
  assert.equal(report.days, 31);
  assert.equal(report.clamped, true);
  assert.equal(report.from, keyAgo(30));
  // A week that holds the tenth-day booking and today counts both, which proves the window is applied and not just echoed.
  const week = await (await get(clinicUrl(`?from=${keyAgo(7)}&to=${keyAgo(0)}`), ctx.tok.ownerA)).json();
  assert.equal(week.days, 8);
  assert.equal(week.clamped, false);
  assert.equal(week.byHour[9].bookings, 3, 'the tenth-day booking is outside this window');
});

test('off again, both levels go quiet', async () => {
  assert.equal(await setSwitch(false), 200);
  assert.deepEqual(await (await get(clinicUrl(), ctx.tok.ownerA)).json(), { enabled: false });
  assert.deepEqual(await (await get(adminUrl(), ctx.admin)).json(), { enabled: false });
  assert.deepEqual(await (await get(branchUrl(), ctx.tok.ownerA)).json(), { enabled: false });
});

// The switches this file opened are put back, so the next file in the shard starts where a fresh install does.
after(restoreSwitches(prisma, ['HOURLY_REPORTS']));

test('the hourly report is sold in «مشترك ميعاد»: a clinic on «بداية ميعاد» does not get it, even with the switch on', async () => {
  await setSwitch(true);
  const free = await get(`/bookings/organizations/${ctx.B.org.id}/reports/hourly`, ctx.tok.ownerB);
  assert.equal(free.status, 200, 'the request is answered, not refused: the screen hides a report it may not show');
  assert.equal((await free.json()).enabled, false, 'a free clinic reads nothing');

  const paid = await get(clinicUrl(), ctx.tok.ownerA);
  assert.equal(paid.status, 200);
  assert.equal((await paid.json()).enabled, true, 'the clinic on «مشترك ميعاد» keeps its report');
});
