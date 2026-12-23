// The organisation-wide booking switch, against a real database and a running API.
//
// What this suite proves:
//   - the switch changes every service of that facility that takes bookings, in one call;
//   - a contact-only service is left alone, because «تلقائي» is about bookings and not about phone-only services;
//   - no other facility moves;
//   - the change is audited the same way a per-service change is;
//   - the facility's policy is what a service added later inherits;
//   - an unknown facility, an unknown value and an anonymous caller are refused.
// Needs PostgreSQL + `npm run build:api`. Run through `npm run test:integration`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { TEST_PASSWORD } from './helpers/auth.mjs';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `ba${randomUUID().slice(0, 8)}`;
const ctx = {};
const J = { 'content-type': 'application/json' };

const call = (method, path, body, token = ctx.token) =>
  fetch(API + path, {
    method,
    headers: { ...J, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : method === 'GET' ? undefined : '{}',
  });

before(async () => {
  ({ api: API } = await startApi({ env: { DISABLE_AUTOMATION_JOBS: 'true' } }));
  const hash = await argon2.hash(TEST_PASSWORD);
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف ${tag}`, category: 'CONSULTATION' } });
  const mkOrg = async (name) => {
    const org = await prisma.organization.create({ data: { name: `${name} ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
    const branch = await prisma.branch.create({
      data: { organizationId: org.id, villageId: village.id, name: `Br ${name}`, addressLine: 'شارع ١' },
    });
    return { org, branch };
  };
  const A = await mkOrg('A');
  const B = await mkOrg('B');
  const direct = await prisma.branchService.create({
    data: { branchId: A.branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', durationMinutes: 20 },
  });
  const contact = await prisma.branchService.create({
    data: { branchId: A.branch.id, medicalServiceId: ms.id, bookingMode: 'CONTACT_ONLY' },
  });
  const other = await prisma.branchService.create({
    data: { branchId: B.branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', durationMinutes: 20 },
  });
  const admin = await prisma.platformAdmin.create({
    data: {
      email: `adm-${tag}@s.test`,
      displayName: 'المالك',
      passwordHash: hash,
      status: 'ACTIVE',
    },
  });
  const login = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: admin.email, password: TEST_PASSWORD }),
  });
  const body = await login.json();
  assert.ok(body.accessToken, `admin login: ${login.status} ${JSON.stringify(body)}`);
  Object.assign(ctx, { A, B, direct, contact, other, ms, admin, token: body.accessToken });
});

after(async () => {
  const orgs = [ctx.A.org.id, ctx.B.org.id];
  await prisma.branchService.deleteMany({ where: { branch: { organizationId: { in: orgs } } } });
  await prisma.branch.deleteMany({ where: { organizationId: { in: orgs } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgs } } });
  await prisma.medicalService.delete({ where: { id: ctx.ms.id } });
  await prisma.auditLog.deleteMany({
    where: { entityType: 'Organization', entityId: { in: orgs }, action: 'ORGANIZATION_BOOKING_ACCEPTANCE_UPDATED' },
  });
  await prisma.platformAdmin.delete({ where: { id: ctx.admin.id } });
  await prisma.$disconnect();
});

const modeOf = async (id) => (await prisma.branchService.findUnique({ where: { id }, select: { bookingMode: true } })).bookingMode;

test('the switch turns every bookable service of one facility into requests, and nothing else moves', async () => {
  const r = await call('PATCH', `/platform-admin/manage/organizations/${ctx.A.org.id}/booking-acceptance`, { acceptance: 'CONFIRM' });
  const body = await r.json();
  assert.equal(r.status, 200, JSON.stringify(body));
  assert.equal(body.acceptance, 'CONFIRM');
  assert.equal(body.servicesChanged, 1, 'one bookable service, not the contact-only one');

  assert.equal(await modeOf(ctx.direct.id), 'REQUEST');
  assert.equal(await modeOf(ctx.contact.id), 'CONTACT_ONLY', 'a phone-only service is not turned into an online one');
  assert.equal(await modeOf(ctx.other.id), 'DIRECT', 'the other facility is untouched');
  assert.equal((await prisma.organization.findUnique({ where: { id: ctx.A.org.id } })).bookingAcceptance, 'CONFIRM');

  const audit = await prisma.auditLog.findFirst({
    where: { action: 'ORGANIZATION_BOOKING_ACCEPTANCE_UPDATED', entityId: ctx.A.org.id },
    orderBy: { createdAt: 'desc' },
  });
  assert.ok(audit, 'the change is audited');
  assert.equal(audit.entityType, 'Organization');
  assert.deepEqual(audit.metadata ?? {}, {
    platformAdminId: ctx.admin.id,
    acceptance: 'CONFIRM',
    bookingMode: 'REQUEST',
    servicesChanged: 1,
    name: ctx.A.org.name,
  });
});

test('switching back to automatic confirms instantly again, and a service added later follows the facility', async () => {
  const r = await call('PATCH', `/platform-admin/manage/organizations/${ctx.A.org.id}/booking-acceptance`, { acceptance: 'AUTO' });
  assert.equal(r.status, 200);
  assert.equal(await modeOf(ctx.direct.id), 'DIRECT');
  assert.equal(await modeOf(ctx.contact.id), 'CONTACT_ONLY');
  assert.equal(await modeOf(ctx.other.id), 'DIRECT');

  // The policy is what a new service inherits, so a facility that chose «تلقائي» does not quietly grow request-only services.
  const created = await call('POST', `/platform-admin/manage/branches/${ctx.A.branch.id}/services`, {
    medicalServiceId: ctx.ms.id,
    durationMinutes: 15,
  });
  const body = await created.json();
  assert.equal(created.status, 201, JSON.stringify(body));
  assert.equal(body.bookingMode, 'DIRECT', 'the new service follows the facility policy');
  await prisma.branchService.delete({ where: { id: body.id } });
});

test('a facility with no stated policy is left exactly as its services are', async () => {
  const current = await modeOf(ctx.other.id);
  assert.equal((await prisma.organization.findUnique({ where: { id: ctx.B.org.id } })).bookingAcceptance, null, 'nothing was ever set');
  assert.equal(current, 'DIRECT');
});

test('an unknown facility, an unknown value and an anonymous caller are refused', async () => {
  const unknown = await call('PATCH', `/platform-admin/manage/organizations/${randomUUID()}/booking-acceptance`, { acceptance: 'AUTO' });
  assert.equal(unknown.status, 404);
  const bad = await call('PATCH', `/platform-admin/manage/organizations/${ctx.A.org.id}/booking-acceptance`, { acceptance: 'MAYBE' });
  assert.equal(bad.status, 400);
  const anonymous = await fetch(API + `/platform-admin/manage/organizations/${ctx.A.org.id}/booking-acceptance`, {
    method: 'PATCH',
    headers: J,
    body: JSON.stringify({ acceptance: 'AUTO' }),
  });
  assert.equal(anonymous.status, 401);
});
