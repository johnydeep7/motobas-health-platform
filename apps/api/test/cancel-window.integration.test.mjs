// «الإلغاء قبل الميعاد»: the patient's own cancel window, per clinic, enforced by the server.
//
// What this suite proves:
//   - a clinic that never chose a window gets two hours, and a cancel inside it is refused with an Arabic reason and the
//     clinic's phone number;
//   - the same cancel outside the window goes through;
//   - the admin panel sets a clinic's own window and the refusal follows it (six hours is six hours, not two);
//   - clearing it puts the clinic back on the default;
//   - the clinic itself can always cancel, including inside the window, because the rule is the patient's door only;
//   - the patient's own page is told the window and why it is closed, so the reason is never a surprise after a press;
//   - a request the clinic has not confirmed yet can still be withdrawn inside the window;
//   - the value is validated and audited, and no other clinic moves.
// Needs PostgreSQL + `npm run build:api`. Run through `npm run test:integration`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import { login, TEST_PASSWORD } from './helpers/auth.mjs';
import { consentFor } from './helpers/consent.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `cw${randomUUID().slice(0, 8)}`;
const ctx = {};
const J = { 'content-type': 'application/json' };
const ORIGIN = 'http://localhost:3000';

const call = (method, path, body, token = ctx.adminToken) =>
  fetch(API + path, {
    method,
    headers: { ...J, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : method === 'GET' ? undefined : '{}',
  });

/** A clinic with one bookable service, and slots at the given number of hours from now. */
async function makeClinic(name) {
  const org = await prisma.organization.create({ data: { name: `${name} ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: ctx.villageId, name: `فرع ${name}`, addressLine: 'شارع ١', phone: '+201000000123' },
  });
  const svc = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: ctx.serviceId, bookingMode: 'DIRECT', durationMinutes: 20 },
  });
  return { org, branch, svc };
}

const slotAt = async (svcId, hours) => {
  const t = new Date(Date.now() + hours * 3_600_000);
  return prisma.availabilitySlot.create({
    data: {
      branchServiceId: svcId,
      slotKey: randomUUID(),
      startsAt: t,
      endsAt: new Date(t.getTime() + 1_800_000),
      capacity: 1,
      bookedCount: 0,
    },
  });
};

/** A confirmed booking at a given distance from now, made the way a patient makes one. */
async function bookAt(svcId, hours, name = 'مريض الاختبار') {
  const slot = await slotAt(svcId, hours);
  const r = await fetch(API + '/bookings', {
    method: 'POST',
    headers: { ...J, 'Idempotency-Key': randomUUID() + randomUUID() },
    body: JSON.stringify({
      branchServiceId: svcId,
      mode: 'DIRECT',
      patientName: name,
      patientPhone: '+2010' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'),
      slotId: slot.id,
      ...(await consentFor(API)),
    }),
  });
  const body = await r.json();
  assert.equal(r.status, 201, `booking at +${hours}h: ${r.status} ${JSON.stringify(body)}`);
  const row = await prisma.booking.findUnique({ where: { publicReference: body.publicReference } });
  assert.equal(row.status, 'CONFIRMED');
  return { ...body, id: row.id };
}

const patientCancel = (b, reason) =>
  fetch(API + '/bookings/manage/cancel', {
    method: 'POST',
    headers: J,
    body: JSON.stringify({ publicReference: b.publicReference, manageToken: b.manageToken, reason }),
  });

before(async () => {
  ({ api: API } = await startApi({ env: { DISABLE_AUTOMATION_JOBS: 'true', CHANGE_CUTOFF_HOURS: '' } }));
  const hash = await argon2.hash(TEST_PASSWORD);
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف ${tag}`, category: 'CONSULTATION' } });
  // The fixtures read the village and the service off the context, so they are set before the clinics are made.
  Object.assign(ctx, { villageId: village.id, serviceId: ms.id });
  const A = await makeClinic('A');
  const B = await makeClinic('B');

  // The clinic's own people: an owner who cancels from the desk, and the platform admin who sets the window.
  const owner = await prisma.user.create({
    data: { email: `own-${tag}@s.test`, displayName: 'صاحب العيادة', passwordHash: hash, status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: owner.id, organizationId: A.org.id, branchId: null, role: 'OWNER', status: 'ACTIVE' },
  });
  const admin = await prisma.platformAdmin.create({
    data: { email: `adm-${tag}@s.test`, displayName: 'المالك', passwordHash: hash, status: 'ACTIVE' },
  });
  const adminLogin = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: admin.email, password: TEST_PASSWORD }),
  });
  const adminBody = await adminLogin.json();
  assert.ok(adminBody.accessToken, `admin login: ${adminLogin.status} ${JSON.stringify(adminBody)}`);
  Object.assign(ctx, { A, B, owner, admin, adminToken: adminBody.accessToken });
});

after(async () => {
  const orgs = [ctx.A.org.id, ctx.B.org.id];
  // Booking has no direct branch relation: the service is what carries the branch, so every delete goes through it.
  const serviceScope = { branch: { organizationId: { in: orgs } } };
  await prisma.booking.deleteMany({ where: { branchService: serviceScope } });
  await prisma.availabilitySlot.deleteMany({ where: { branchService: serviceScope } });
  await prisma.branchService.deleteMany({ where: { branch: { organizationId: { in: orgs } } } });
  await prisma.organizationMembership.deleteMany({ where: { organizationId: { in: orgs } } });
  await prisma.branch.deleteMany({ where: { organizationId: { in: orgs } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgs } } });
  await prisma.platformAdmin.deleteMany({ where: { email: `adm-${tag}@s.test` } });
  await prisma.user.deleteMany({ where: { email: `own-${tag}@s.test` } });
  await prisma.$disconnect();
});

test('a clinic that never chose a window gets two hours, and the refusal is Arabic with its number', async () => {
  const late = await bookAt(ctx.A.svc.id, 1);
  const refused = await patientCancel(late);
  assert.equal(refused.status, 409);
  const body = await refused.json();
  assert.equal(body.code, 'TOO_LATE_TO_CHANGE');
  assert.equal(body.hours, 2);
  assert.equal(body.clinicPhone, '+201000000123');
  assert.match(body.message, /ساعتين/);
  assert.match(body.message, /201000000123/, 'the patient is told how to reach the clinic');
  assert.equal((await prisma.booking.findUnique({ where: { id: late.id } })).status, 'CONFIRMED', 'nothing was cancelled');

  const inTime = await bookAt(ctx.A.svc.id, 5);
  assert.equal((await patientCancel(inTime)).status, 201);
  assert.equal((await prisma.booking.findUnique({ where: { id: inTime.id } })).status, 'CANCELLED');
});

test("the patient's page carries the window and says why the door is closed", async () => {
  const late = await bookAt(ctx.A.svc.id, 1);
  const look = await (
    await fetch(API + '/bookings/manage/lookup', {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ publicReference: late.publicReference, manageToken: late.manageToken }),
    })
  ).json();
  assert.equal(look.cancellation.cutoffHours, 2);
  assert.equal(look.cancellation.canCancel, false);
  assert.match(look.cancellation.reasonAr, /ساعتين/);

  const inTime = await bookAt(ctx.A.svc.id, 8);
  const open = await (
    await fetch(API + '/bookings/manage/lookup', {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ publicReference: inTime.publicReference, manageToken: inTime.manageToken }),
    })
  ).json();
  assert.equal(open.cancellation.canCancel, true);
  assert.equal(open.cancellation.reasonAr, null);
});

test('the admin panel sets the clinic’s own window and the refusal follows it', async () => {
  const set = await call('PATCH', `/platform-admin/manage/organizations/${ctx.A.org.id}/cancel-cutoff`, {
    hours: 6,
    reason: 'العيادة عايزة ٦ ساعات',
  });
  assert.equal(set.status, 200, JSON.stringify(await set.clone().json()));
  assert.equal((await set.json()).effectiveHours, 6);
  assert.equal((await prisma.organization.findUnique({ where: { id: ctx.A.org.id } })).cancelCutoffHours, 6);

  // Two hours out is inside a six-hour window now, so the same booking that was cancellable on the default is refused.
  const late = await bookAt(ctx.A.svc.id, 2);
  const refused = await patientCancel(late);
  assert.equal(refused.status, 409);
  const body = await refused.json();
  assert.equal(body.hours, 6);
  assert.match(body.message, /6 ساعات|٦ ساعات/);

  const inTime = await bookAt(ctx.A.svc.id, 9);
  assert.equal((await patientCancel(inTime)).status, 201);

  // The other clinic is untouched: it still runs on the default of two hours, so three hours out is inside its door.
  const other = await bookAt(ctx.B.svc.id, 3);
  assert.equal((await patientCancel(other)).status, 201);

  const audit = await prisma.auditLog.findFirst({
    where: { action: 'ORGANIZATION_CANCEL_CUTOFF_UPDATED', entityId: ctx.A.org.id },
    orderBy: { createdAt: 'desc' },
  });
  assert.ok(audit, 'the change is in the audit log');
  assert.equal(audit.metadata.cancelCutoffHours, 6);
});

test('clearing the window puts the clinic back on the default', async () => {
  const clear = await call('PATCH', `/platform-admin/manage/organizations/${ctx.A.org.id}/cancel-cutoff`, { hours: null });
  assert.equal(clear.status, 200);
  assert.equal((await clear.json()).effectiveHours, 2);
  assert.equal((await prisma.organization.findUnique({ where: { id: ctx.A.org.id } })).cancelCutoffHours, null);

  const late = await bookAt(ctx.A.svc.id, 1);
  const body = await (await patientCancel(late)).json();
  assert.equal(body.hours, 2);
});

test('the clinic itself can always cancel, including inside the window', async () => {
  const late = await bookAt(ctx.A.svc.id, 1);
  const ownerSession = await login(API, ctx.owner.email);
  const res = await fetch(API + `/bookings/organizations/${ctx.A.org.id}/branches/${ctx.A.branch.id}/${late.id}/cancel`, {
    method: 'POST',
    headers: { ...J, cookie: ownerSession.cookie, origin: ORIGIN, 'x-csrf-token': ownerSession.csrf ?? '' },
    body: JSON.stringify({ reason: 'المريض اتصل والعيادة ألغت' }),
  });
  assert.equal(res.status, 201, `staff cancel: ${res.status} ${JSON.stringify(await res.clone().json())}`);
  assert.equal((await prisma.booking.findUnique({ where: { id: late.id } })).status, 'CANCELLED');
});

test('a request the clinic has not confirmed can still be withdrawn inside the window', async () => {
  // A request asks for a time instead of taking a slot, so it has no confirmed appointment to be late for: the patient can
  // always withdraw it, and the time it asked for goes back to the clinic's list.
  const soon = new Date(Date.now() + 1 * 3_600_000).toISOString();
  // A service that asks the clinic first, because a direct service refuses a request outright.
  const requestOnly = await prisma.branchService.create({
    data: { branchId: ctx.B.branch.id, medicalServiceId: ctx.serviceId, bookingMode: 'REQUEST', durationMinutes: 20 },
  });
  const r = await fetch(API + '/bookings', {
    method: 'POST',
    headers: { ...J, 'Idempotency-Key': randomUUID() + randomUUID() },
    body: JSON.stringify({
      branchServiceId: requestOnly.id,
      mode: 'REQUEST',
      patientName: 'صاحب الطلب',
      patientPhone: '+2010' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'),
      preferredStartAt: soon,
      ...(await consentFor(API)),
    }),
  });
  const body = await r.json();
  assert.equal(r.status, 201, JSON.stringify(body));
  const row = await prisma.booking.findUnique({ where: { publicReference: body.publicReference } });
  assert.equal(row.status, 'PENDING');
  const cancelled = await patientCancel({ ...body });
  assert.equal(cancelled.status, 201, 'a request is not an appointment: the patient can always withdraw it');
  assert.equal((await prisma.booking.findUnique({ where: { id: row.id } })).status, 'CANCELLED');
});

test('the window is validated and needs the admin', async () => {
  assert.equal((await call('PATCH', `/platform-admin/manage/organizations/${ctx.A.org.id}/cancel-cutoff`, { hours: 200 })).status, 400);
  assert.equal((await call('PATCH', `/platform-admin/manage/organizations/${ctx.A.org.id}/cancel-cutoff`, { hours: -1 })).status, 400);
  assert.equal((await call('PATCH', `/platform-admin/manage/organizations/${ctx.A.org.id}/cancel-cutoff`, { hours: 2.5 })).status, 400);
  assert.equal((await call('PATCH', `/platform-admin/manage/organizations/${randomUUID()}/cancel-cutoff`, { hours: 3 })).status, 404);
  const anonymous = await fetch(API + `/platform-admin/manage/organizations/${ctx.A.org.id}/cancel-cutoff`, {
    method: 'PATCH',
    headers: J,
    body: JSON.stringify({ hours: 3 }),
  });
  assert.ok([401, 403].includes(anonymous.status), `anonymous: ${anonymous.status}`);
});
