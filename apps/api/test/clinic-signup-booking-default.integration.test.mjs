// A clinic that registers itself opens on «تلقائي», and a service it adds without choosing a mode books directly.
//
// The owner reversed the old default on 28 December 2026. From 18 December a self-registered clinic opened on
// «يحتاج تأكيد من العيادة», so a patient chose a day and waited for a confirmation; that is the opposite of the
// product's promise (a real appointment on a published time), so a new facility now books directly. What this
// suite proves:
//   - the organisation a self sign-up creates carries the AUTO policy;
//   - a service the owner adds without choosing a mode lands as a direct booking, not a request;
//   - the owner can still choose «طلب حجز» for one service when that is what the clinic wants;
//   - the admin's «قبول الحجز» switch still works on a self-registered clinic, and a service added afterwards
//     follows the facility, exactly as it did before this default changed;
//   - a facility that never stated a policy is not touched by any of it.
// Needs PostgreSQL + `npm run build:api`. Run through `npm run test:integration`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `sd${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const OWNER_PW = 'Correct-Horse-9';
const ADMIN_PW = 'Admin-Correct-Horse-16';
const ctx = {};

const call = (method, path, body, token) =>
  fetch(API + path, {
    method,
    headers: { ...J, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : method === 'GET' ? undefined : '{}',
  });

async function signUp(name, extra = {}) {
  const identifier = `owner-${randomUUID().slice(0, 8)}@s.test`;
  const res = await call('POST', '/public/clinic-signup', {
    ownerName: 'صاحب العيادة',
    identifier,
    password: OWNER_PW,
    clinicName: name,
    type: 'CLINIC',
    villageId: ctx.village.id,
    addressLine: 'شارع الجمهورية',
    ...extra,
  });
  const text = await res.text();
  assert.equal(res.status, 201, text);
  const body = JSON.parse(text);
  const login = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ identifier, password: OWNER_PW }),
  });
  assert.ok(login.ok, `owner login ${login.status}`);
  const token = (await login.json()).accessToken;
  assert.ok(token);
  const branch = await prisma.branch.findFirst({ where: { organizationId: body.organizationId } });
  assert.ok(branch, 'the sign-up opens a branch');
  return { organizationId: body.organizationId, branchId: branch.id, token };
}

before(async () => {
  ({ api: API } = await startApi({ env: { DISABLE_AUTOMATION_JOBS: 'true' } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  ctx.village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  await prisma.platformAdmin.create({
    data: { email: `adm-${tag}@s.test`, displayName: 'المالك', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const admin = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `adm-${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(admin.ok, 'admin login ' + admin.status);
  ctx.adminToken = (await admin.json()).accessToken;
  ctx.clinic = await signUp(`عيادة تسجيل ${tag}`);
});

after(async () => {
  await prisma.$disconnect();
});

test('a self-registered clinic starts on «تلقائي»', async () => {
  const org = await prisma.organization.findUnique({
    where: { id: ctx.clinic.organizationId },
    select: { bookingAcceptance: true, verificationStatus: true },
  });
  assert.equal(org.verificationStatus, 'PENDING', 'it is still waiting for review');
  assert.equal(org.bookingAcceptance, 'AUTO', 'the facility books directly from the first second');
});

test('a service the owner adds without choosing a mode books directly', async () => {
  const res = await call(
    'POST',
    `/organizations/${ctx.clinic.organizationId}/branches/${ctx.clinic.branchId}/services`,
    {
      serviceName: `كشف باطنة ${tag}`,
      durationMinutes: 20,
      price: 150,
    },
    ctx.clinic.token,
  );
  const text = await res.text();
  assert.equal(res.status, 201, text);
  const created = JSON.parse(text);
  assert.equal(created.bookingMode, 'DIRECT', 'no mode sent means the facility policy, which is now direct');
  assert.equal(created.isActive, false, 'it still waits for the admin to switch it on');
  ctx.firstServiceId = created.id;
});

test('the owner can still choose a request for one service', async () => {
  const res = await call(
    'POST',
    `/organizations/${ctx.clinic.organizationId}/branches/${ctx.clinic.branchId}/services`,
    {
      serviceName: `كشف أطفال ${tag}`,
      bookingMode: 'REQUEST',
      durationMinutes: 15,
    },
    ctx.clinic.token,
  );
  assert.equal(res.status, 201);
  assert.equal((await res.json()).bookingMode, 'REQUEST', 'an explicit choice is respected');
});

test('the admin switch still flips a self-registered clinic, and new services follow the facility', async () => {
  const toConfirm = await call(
    'PATCH',
    `/platform-admin/manage/organizations/${ctx.clinic.organizationId}/booking-acceptance`,
    { acceptance: 'CONFIRM' },
    ctx.adminToken,
  );
  assert.equal(toConfirm.status, 200, JSON.stringify(await toConfirm.clone().json()));
  assert.equal((await toConfirm.json()).servicesChanged, 2, 'both bookable services move');
  const first = await prisma.branchService.findUnique({ where: { id: ctx.firstServiceId }, select: { bookingMode: true } });
  assert.equal(first.bookingMode, 'REQUEST', 'the switch still works');

  const follows = await call(
    'POST',
    `/organizations/${ctx.clinic.organizationId}/branches/${ctx.clinic.branchId}/services`,
    {
      serviceName: `تحاليل ${tag}`,
      durationMinutes: 10,
    },
    ctx.clinic.token,
  );
  assert.equal(follows.status, 201);
  assert.equal((await follows.json()).bookingMode, 'REQUEST', 'a service added after the switch follows the facility');

  const toAuto = await call(
    'PATCH',
    `/platform-admin/manage/organizations/${ctx.clinic.organizationId}/booking-acceptance`,
    { acceptance: 'AUTO' },
    ctx.adminToken,
  );
  assert.equal(toAuto.status, 200);
  assert.equal((await toAuto.json()).servicesChanged, 3, 'all three bookable services move back');
  const again = await call(
    'POST',
    `/organizations/${ctx.clinic.organizationId}/branches/${ctx.clinic.branchId}/services`,
    {
      serviceName: `أشعة ${tag}`,
      durationMinutes: 10,
    },
    ctx.clinic.token,
  );
  assert.equal(again.status, 201);
  assert.equal((await again.json()).bookingMode, 'DIRECT', 'and follows it back');
});

test('a facility that never stated a policy keeps its own services as they are', async () => {
  const org = await prisma.organization.create({ data: { name: `قديمة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: ctx.village.id, name: `Br ${tag}`, addressLine: 'شارع ١' },
  });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف قديم ${tag}`, category: 'CONSULTATION' } });
  const direct = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', durationMinutes: 20 },
  });
  assert.equal(
    (await prisma.organization.findUnique({ where: { id: org.id } })).bookingAcceptance,
    null,
    'nothing is written over an existing facility',
  );
  assert.equal(
    (await prisma.branchService.findUnique({ where: { id: direct.id } })).bookingMode,
    'DIRECT',
    'its instant booking stays instant',
  );

  await prisma.branchService.deleteMany({ where: { branchId: branch.id } });
  await prisma.branch.delete({ where: { id: branch.id } });
  await prisma.organization.delete({ where: { id: org.id } });
  await prisma.medicalService.delete({ where: { id: ms.id } });
});
