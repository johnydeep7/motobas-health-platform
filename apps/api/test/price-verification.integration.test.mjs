// A price the clinic types is a price the clinic confirmed.
//
// Every page that prints a price to a patient goes through one gate: `common/patient-price.ts` hands out a number only
// when `priceVerifiedAt` is set. Nothing in the app used to set it — the clinic's own save cleared it and no screen ever
// filled it again — so a clinic could type 100 EGP and patients still read «مش مؤكد»، the Google checklist item for
// prices could never complete, and online payment refused every service with "Set and verify the price".
//
// These tests pin the rule from both ends: the clinic's save confirms, the platform admin can take the confirmation
// away and give it back, and a price the admin types is confirmed too.
//
// Run: DATABASE_URL=... node --test apps/api/test/price-verification.integration.test.mjs (needs migrations + build:api)
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { login, TEST_PASSWORD } from './helpers/auth.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const ADMIN_PW = 'Admin-Correct-Horse-16';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const ctx = {};

const staff = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });
const admin = (method, p, body) =>
  fetch(API + p, { method, headers: { ...ctx.adminH, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
const publicService = async (id) =>
  (await (await fetch(API + `/directory/clinics/${ctx.branch.id}`)).json()).services.find((s) => s.id === id);
const seoField = async (s, key) => {
  const body = await (await staff(s, 'GET', `/organizations/${ctx.org.id}/branches/${ctx.branch.id}/page`)).json();
  return body.seo.fields.find((f) => f.key === key);
};

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  const suffix = randomUUID().slice(0, 8);
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${suffix}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${suffix}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${suffix}` } });
  const org = await prisma.organization.create({
    data: { name: `Price Clinic ${suffix}`, type: 'CLINIC', verificationStatus: 'VERIFIED' },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع الجمهورية', phone: '01000000000' },
  });
  const user = await prisma.user.create({
    data: { email: `price-${suffix}@t.test`, displayName: 'owner', passwordHash: await argon2.hash(TEST_PASSWORD), status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({ data: { userId: user.id, organizationId: org.id, role: 'OWNER', status: 'ACTIVE' } });

  const adminEmail = `price-admin-${suffix}@s.test`;
  await prisma.platformAdmin.create({
    data: { email: adminEmail, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: adminEmail, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.adminH = { 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  Object.assign(ctx, { org, branch, user });
});

after(async () => {
  await prisma.$disconnect();
});

test('a price the clinic saves reaches patients, and the Google checklist stops calling it missing', async () => {
  const s = await login(API, ctx.user.email);
  const created = await staff(s, 'POST', `/organizations/${ctx.org.id}/branches/${ctx.branch.id}/services`, {
    serviceName: `كشف أطفال ${randomUUID().slice(0, 6)}`,
    durationMinutes: 20,
    price: 100,
    bookingMode: 'REQUEST',
  });
  assert.ok(created.ok, 'create ' + created.status);
  const svc = await created.json();
  ctx.serviceId = svc.id;

  const row = await prisma.branchService.findUnique({ where: { id: svc.id }, select: { price: true, priceVerifiedAt: true } });
  assert.equal(Number(row.price), 100);
  assert.ok(row.priceVerifiedAt, 'the clinic stated the price, so it is confirmed');

  // A new service waits for the platform admin to activate it, and an inactive one is not on the page Google reads, so
  // the checklist only counts it once it is on. Activation is not what makes the price readable: the flag is.
  await prisma.branchService.update({ where: { id: svc.id }, data: { isActive: true } });
  assert.equal((await seoField(s, 'prices')).done, true, 'the price is no longer a missing Google field');

  const page = await publicService(svc.id);
  assert.equal(page.price, 100, 'the patient reads the clinic’s own number');
  // The clinic page carries the stamp itself; the place page carries the yes/no it adds up to.
  assert.ok(page.priceVerifiedAt, 'the clinic page marks the price as confirmed');
});

test('the clinic changing its price confirms the new number too', async () => {
  const s = await login(API, ctx.user.email);
  const r = await staff(s, 'PATCH', `/organizations/${ctx.org.id}/branches/${ctx.branch.id}/services/${ctx.serviceId}`, {
    price: 120,
    durationMinutes: 20,
    bookingMode: 'REQUEST',
  });
  assert.equal(r.status, 200);
  const row = await prisma.branchService.findUnique({ where: { id: ctx.serviceId }, select: { price: true, priceVerifiedAt: true } });
  assert.equal(Number(row.price), 120);
  assert.ok(row.priceVerifiedAt, 'a price the clinic just typed is a price the clinic just confirmed');
  assert.equal((await publicService(ctx.serviceId)).price, 120);
});

test('the platform admin can take the confirmation away and give it back', async () => {
  const s = await login(API, ctx.user.email);
  const off = await admin('PATCH', `/platform-admin/manage/branches/${ctx.branch.id}/services/${ctx.serviceId}`, { priceVerified: false });
  assert.equal(off.status, 200);
  const hidden = await publicService(ctx.serviceId);
  assert.equal(hidden.price, null, 'no page hands out a price the platform took back');
  assert.equal(hidden.priceVerifiedAt, null);
  assert.equal((await seoField(s, 'prices')).done, false);

  const on = await admin('PATCH', `/platform-admin/manage/branches/${ctx.branch.id}/services/${ctx.serviceId}`, { priceVerified: true });
  assert.equal(on.status, 200);
  const shown = await publicService(ctx.serviceId);
  assert.equal(shown.price, 120);
  assert.ok(shown.priceVerifiedAt, 'the price is confirmed again');
});

test('a price the platform admin types is confirmed without a second step', async () => {
  const r = await admin('PATCH', `/platform-admin/manage/branches/${ctx.branch.id}/services/${ctx.serviceId}`, { price: 150 });
  assert.equal(r.status, 200);
  const row = await prisma.branchService.findUnique({ where: { id: ctx.serviceId }, select: { price: true, priceVerifiedAt: true } });
  assert.equal(Number(row.price), 150);
  assert.ok(row.priceVerifiedAt, 'the admin typing a price is the admin confirming it');
  assert.equal((await publicService(ctx.serviceId)).price, 150);
});
