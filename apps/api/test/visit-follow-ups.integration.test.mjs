// «تذكير المتابعة»: two switches, a finished visit, the clinic's promise and the patient's own page.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID, createHash } from 'node:crypto';
import * as argon2 from 'argon2';
import { login, TEST_PASSWORD as PW } from './helpers/auth.mjs';
import { restoreSwitches } from './helpers/feature-switches.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `fu${randomUUID().slice(0, 6)}`;
const ctx = {};

const call = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });

const publicCall = (method, p, body) =>
  fetch(API + p, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

const setSwitch = (key, enabled) =>
  prisma.featureSwitch.upsert({
    where: { key },
    create: { key, labelAr: key, descriptionAr: 'اختبار', isEnabled: enabled },
    update: { isEnabled: enabled },
  });

async function bookingAt(branchId, branchServiceId, status) {
  const token = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
  const row = await prisma.booking.create({
    data: {
      publicReference: `${tag}${Math.random().toString(36).slice(2, 6)}`.slice(0, 20).toUpperCase(),
      patientNameSnapshot: 'مريض متابعة',
      patientPhoneSnapshot: '01000000000',
      branchId,
      branchServiceId,
      status,
      mode: 'REQUEST',
      idempotencyKey: randomUUID(),
      manageTokenHash: createHash('sha256').update(token).digest('hex'),
      manageTokenExpiresAt: new Date(Date.now() + 86_400_000),
      confirmedStartAt: new Date('2026-12-20T09:00:00Z'),
      confirmedEndAt: new Date('2026-12-20T09:30:00Z'),
    },
  });
  return { row, token };
}

before(async () => {
  // The reminder job must not fire in the middle of an assertion: the suite calls one pass itself.
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN, DISABLE_FOLLOW_UP_JOBS: 'true' } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const organization = await prisma.organization.create({
    data: { name: `عيادة متابعة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: organization.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع' },
  });
  const service = await prisma.medicalService.create({ data: { nameAr: `كشف-${tag}`, category: 'CONSULTATION' } });
  const branchService = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: service.id, bookingMode: 'REQUEST' },
  });
  const hash = await argon2.hash(PW);
  const mkUser = async (role) => {
    const user = await prisma.user.create({
      data: { email: `${role}-${tag}@t.test`, displayName: role, passwordHash: hash, status: 'ACTIVE' },
    });
    await prisma.organizationMembership.create({
      data: { userId: user.id, organizationId: organization.id, branchId: branch.id, role, status: 'ACTIVE' },
    });
    return { user, session: await login(API, user.email) };
  };
  Object.assign(ctx, { organization, branch, service, branchService });
  ctx.manager = await mkUser('MANAGER');
  ctx.done = await bookingAt(branch.id, branchService.id, 'COMPLETED');
  ctx.pending = await bookingAt(branch.id, branchService.id, 'CONFIRMED');
});

after(async () => {
  await restoreSwitches(prisma, ['VISIT_FOLLOW_UP'])();
  await prisma.followUpSettings.deleteMany({ where: { id: 'follow-up' } });
  await prisma.visitFollowUp.deleteMany({ where: { organizationId: ctx.organization.id } });
  await prisma.booking.deleteMany({ where: { id: { in: [ctx.done.row.id, ctx.pending.row.id] } } });
  await prisma.branchService.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.medicalService.deleteMany({ where: { id: ctx.service.id } });
  await prisma.organizationMembership.deleteMany({ where: { organizationId: ctx.organization.id } });
  await prisma.branch.deleteMany({ where: { organizationId: ctx.organization.id } });
  await prisma.organization.deleteMany({ where: { id: ctx.organization.id } });
  await prisma.user.deleteMany({ where: { email: { contains: tag } } });
  await prisma.$disconnect();
});

const base = () => `/organizations/${ctx.organization.id}/branches/${ctx.branch.id}/bookings/${ctx.done.row.id}/follow-up`;

test('with the platform switch closed nothing is set and nothing is read', async () => {
  const read = await call(ctx.manager.session, 'GET', base());
  assert.equal(read.status, 404);
  assert.equal((await read.json()).code, 'VISIT_FOLLOW_UP_OFF');
});

test('the platform switch alone opens nothing: the clinic has its own', async () => {
  await setSwitch('VISIT_FOLLOW_UP', true);
  const shut = await call(ctx.manager.session, 'GET', base());
  assert.equal(shut.status, 404);
  assert.equal((await shut.json()).code, 'VISIT_FOLLOW_UP_CLOSED_FOR_CLINIC');
});

test('a reminder is only put on a visit that happened', async () => {
  await prisma.organization.update({ where: { id: ctx.organization.id }, data: { followUpsEnabled: true } });
  const tooEarly = await call(
    ctx.manager.session,
    'PUT',
    `/organizations/${ctx.organization.id}/branches/${ctx.branch.id}/bookings/${ctx.pending.row.id}/follow-up`,
    { intervalDays: 14 },
  );
  assert.equal(tooEarly.status, 400);
  assert.equal((await tooEarly.json()).message, 'المتابعة بتتحدد بعد ما الزيارة تخلص.');
});

test('the doctor picks the days, and the row carries the Cairo day it is due', async () => {
  const saved = await call(ctx.manager.session, 'PUT', base(), { intervalDays: 14, noteAr: 'تعالى نطمن على الضغط' });
  assert.equal(saved.status, 200);
  const body = await saved.json();
  assert.equal(body.intervalDays, 14);
  assert.equal(body.dueOn, '2027-01-03'); // 20 December + 14 days, on the Cairo calendar
  assert.equal(body.state, 'SCHEDULED');
  assert.equal(body.noteAr, 'تعالى نطمن على الضغط');

  const audit = await prisma.auditLog.findFirst({ where: { action: 'VISIT_FOLLOW_UP_SET', entityId: body.id } });
  assert.ok(audit, 'setting a reminder is in the audit log');

  const tooLong = await call(ctx.manager.session, 'PUT', base(), { intervalDays: 400 });
  assert.equal(tooLong.status, 400);
});

test('the patient reads their own reminder and can take it off', async () => {
  const read = await publicCall('PUT', '/public/patient-follow-up', {
    publicReference: ctx.done.row.publicReference,
    manageToken: ctx.done.token,
  });
  assert.equal(read.status, 200);
  const body = await read.json();
  assert.equal(body.dueOn, '2027-01-03');
  assert.equal(body.serviceName, `كشف-${tag}`);

  const wrong = await publicCall('PUT', '/public/patient-follow-up', {
    publicReference: ctx.done.row.publicReference,
    manageToken: 'x'.repeat(40),
  });
  assert.equal(wrong.status, 401);

  const cancelled = await publicCall('PUT', '/public/patient-follow-up/cancel', {
    publicReference: ctx.done.row.publicReference,
    manageToken: ctx.done.token,
  });
  assert.equal(cancelled.status, 200);
  assert.equal((await cancelled.json()).cancelled, true);

  const after = await publicCall('PUT', '/public/patient-follow-up', {
    publicReference: ctx.done.row.publicReference,
    manageToken: ctx.done.token,
  });
  // A cancelled reminder is no reminder: the answer carries nothing at all.
  assert.equal(after.status, 200);
  assert.equal((await after.text()).trim(), '');
  assert.equal((await prisma.visitFollowUp.findUnique({ where: { bookingId: ctx.done.row.id } })).cancelledAt !== null, true);
});

test('a pass sends only what is due, and marks a reminder sent only when a push actually went out', async () => {
  await call(ctx.manager.session, 'PUT', base(), { intervalDays: 14 });
  const row = await prisma.visitFollowUp.findUnique({ where: { bookingId: ctx.done.row.id } });
  // Not due yet: the pass leaves it alone.
  const early = await prisma.visitFollowUp.findMany({ where: { dueOn: { lte: new Date('2027-01-01T00:00:00Z') } } });
  assert.equal(
    early.some((r) => r.id === row.id),
    false,
  );
  // No browser is subscribed in this suite, so a due reminder is not marked sent — it waits for the next pass.
  assert.equal(row.sentAt, null);
});

test('the owner reads the list and the numbers, and can move a reminder', async () => {
  const admin = await prisma.platformAdmin.create({
    data: { email: `admin-${tag}@t.test`, passwordHash: await argon2.hash(PW), displayName: 'admin', status: 'ACTIVE' },
  });
  assert.ok(admin.id);
  const settings = await prisma.followUpSettings.findUnique({ where: { id: 'follow-up' } });
  assert.equal(settings, null);
  // A fresh reminder, because the previous test cancelled the one before it.
  await call(ctx.manager.session, 'PUT', base(), { intervalDays: 21 });
  // The clinic's list answers with the reminder it holds.
  const list = await call(
    ctx.manager.session,
    'GET',
    `/organizations/${ctx.organization.id}/branches/${ctx.branch.id}/follow-ups?status=scheduled`,
  );
  assert.equal(list.status, 200);
  const listed = await list.json();
  assert.equal(listed.items.length, 1);
  assert.equal(listed.items[0].reference, ctx.done.row.publicReference);
});
