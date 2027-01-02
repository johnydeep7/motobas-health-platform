// «خطة العيادة»: what a clinic pays for, who may change it, and what it opens.
//
// The plan is its own control. It opens the clinic's reports and data from the first level up, and it never stands in
// for a patient's agreement: the switches that decide what may be collected on a patient are a separate list. These
// tests prove the change is administrator-only, that it lands in the audit log with what it was before and the reason
// typed, that a value outside the three is refused, and that free closes the reports on the server.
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
const tag = `cp${randomUUID().slice(0, 8)}`;
const ctx = {};
let API = '';
const ADMIN_PW = 'Admin-Correct-Horse-16';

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
  const org = await prisma.organization.create({
    data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع' },
  });
  const hash = await argon2.hash(PW);
  const owner = await prisma.user.create({
    data: { email: `cp-owner-${tag}@t.test`, displayName: 'owner', passwordHash: hash, status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: owner.id, organizationId: org.id, branchId: null, role: 'OWNER', status: 'ACTIVE' },
  });
  await prisma.platformAdmin.create({
    data: { email: `cp-${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `cp-${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = {
    'content-type': 'application/json',
    'x-client-type': 'mobile',
    authorization: 'Bearer ' + (await lr.json()).accessToken,
  };
  ctx.ownerSession = await login(API, owner.email);
  Object.assign(ctx, { org, branch });
});

after(async () => {
  await prisma.$disconnect();
});

const planUrl = () => `/platform-admin/manage/organizations/${ctx.org.id}/plan`;
const reportUrl = () => `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/reports/patients?from=2026-01-01&to=2030-01-01`;

test('a new clinic starts on the free plan, and the admin list carries it', async () => {
  const org = await prisma.organization.findUnique({ where: { id: ctx.org.id }, select: { plan: true } });
  assert.equal(org.plan, 'FREE');
  const r = await fetch(API + '/platform-admin/manage/organizations', { headers: ctx.H });
  assert.equal(r.status, 200);
  const list = await r.json();
  const rows = Array.isArray(list) ? list : list.items;
  const mine = rows.find((o) => o.id === ctx.org.id);
  assert.equal(mine.plan, 'FREE', 'the card can show what the clinic is on');
});

test('only an administrator changes a plan', async () => {
  const anon = await fetch(API + planUrl(), {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ plan: 'TIER_1' }),
  });
  assert.equal(anon.status, 401);
  // The clinic's own owner cannot move itself up either: this is the platform's control, not the clinic's.
  const owner = await call(ctx.ownerSession, 'PATCH', planUrl(), { plan: 'TIER_1' });
  assert.notEqual(owner.status, 200, 'a clinic owner cannot set its own plan');
});

test('the free plan closes the reports on the server, and the first level opens them', async () => {
  const closed = await call(ctx.ownerSession, 'GET', reportUrl());
  assert.equal(closed.status, 200);
  const locked = await closed.json();
  assert.equal(locked.locked, true, 'the free plan reads a locked summary, not the report');
  assert.match(locked.message, /المستوى الأول/);

  const up = await fetch(API + planUrl(), {
    method: 'PATCH',
    headers: ctx.H,
    body: JSON.stringify({ plan: 'TIER_1', reason: 'اتفقت مع العيادة على المستوى الأول' }),
  });
  assert.equal(up.status, 200);
  assert.equal((await up.json()).plan, 'TIER_1');

  const open = await call(ctx.ownerSession, 'GET', reportUrl());
  assert.equal(open.status, 200);
  const report = await open.json();
  assert.equal(report.totals.visits, 0, 'a clinic with no visits still reads a report, empty');
});

test('every plan change is in the audit log with what it was before and the reason typed', async () => {
  const row = await prisma.auditLog.findFirst({
    where: { action: 'ORGANIZATION_PLAN_CHANGED', entityType: 'Organization', entityId: ctx.org.id },
    orderBy: { createdAt: 'desc' },
  });
  assert.ok(row, 'the change is audited');
  assert.equal(row.actorType, 'ADMIN');
  assert.equal(row.reason, 'اتفقت مع العيادة على المستوى الأول');
  assert.equal(row.metadata.from, 'FREE');
  assert.equal(row.metadata.to, 'TIER_1');
  assert.ok(row.metadata.platformAdminId, 'the audit names the administrator who did it');
});

test('a plan outside the three is refused, and the plan stays where it was', async () => {
  const r = await fetch(API + planUrl(), {
    method: 'PATCH',
    headers: ctx.H,
    body: JSON.stringify({ plan: 'GOLD' }),
  });
  assert.equal(r.status, 400);
  const org = await prisma.organization.findUnique({ where: { id: ctx.org.id }, select: { plan: true } });
  assert.equal(org.plan, 'TIER_1');
});

test('going back to free closes the reports again and keeps the clinic listed', async () => {
  const r = await fetch(API + planUrl(), { method: 'PATCH', headers: ctx.H, body: JSON.stringify({ plan: 'FREE' }) });
  assert.equal(r.status, 200);
  const closed = await call(ctx.ownerSession, 'GET', reportUrl());
  assert.equal(closed.status, 200);
  assert.equal((await closed.json()).locked, true, 'free reads the locked summary again, not the report');
  const org = await prisma.organization.findUnique({
    where: { id: ctx.org.id },
    select: { plan: true, verificationStatus: true },
  });
  assert.equal(org.plan, 'FREE');
  assert.equal(org.verificationStatus, 'VERIFIED', 'free is not a suspension: the clinic stays listed');
});

test('a clinic that does not exist has no plan to change', async () => {
  const r = await fetch(API + `/platform-admin/manage/organizations/${randomUUID()}/plan`, {
    method: 'PATCH',
    headers: ctx.H,
    body: JSON.stringify({ plan: 'TIER_1' }),
  });
  assert.equal(r.status, 404);
});

test('the whole-clinic report route answers to the plan too', async () => {
  const whole = () => `/bookings/organizations/${ctx.org.id}/reports/patients?from=2026-01-01&to=${new Date().toISOString().slice(0, 10)}`;
  await prisma.organization.update({ where: { id: ctx.org.id }, data: { plan: 'FREE' } });
  const locked = await call(ctx.ownerSession, 'GET', whole());
  assert.equal(locked.status, 200);
  assert.equal((await locked.json()).locked, true);

  await prisma.organization.update({ where: { id: ctx.org.id }, data: { plan: 'TIER_1' } });
  const open = await call(ctx.ownerSession, 'GET', whole());
  assert.equal(open.status, 200);
  assert.equal((await open.json()).totals.visits, 0);
});
