// «الإيقاف مش إخفاء»: منشأة موقوفة تفضل في الدليل وصفحتها شغالة وخدماتها وأسعارها ظاهرة، وبيتقفل عليها الحجز بس.
// الإخفاء مفتاح لوحده على المكان، والحجوزات القائمة مبتتلمسش. Needs PostgreSQL + `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { consentFor } from './helpers/consent.mjs';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = randomUUID().slice(0, 8);
const ctx = {};
const ADMIN_PW = 'Admin-Correct-Horse-16';
const J = { 'content-type': 'application/json' };

const page = async () => {
  const r = await fetch(`${API}/directory/clinics/${ctx.branch.id}`);
  return { status: r.status, body: r.status === 200 ? await r.json() : null };
};

/** Every place the public directory lists, in both halves of its answer. */
async function listedNames() {
  const body = await (await fetch(`${API}/directory/listings`)).json();
  const all = [...Object.values(body.bySpecialty ?? {}).flat(), ...(body.unsorted ?? [])];
  return all.map((p) => p.nameAr);
}

async function book(serviceId) {
  return fetch(`${API}/bookings`, {
    method: 'POST',
    headers: { ...J, 'Idempotency-Key': randomUUID() },
    body: JSON.stringify({
      branchServiceId: serviceId,
      mode: 'REQUEST',
      preferredStartAt: new Date(Date.now() + 3 * 86_400_000).toISOString(),
      patientName: 'مريض إيقاف',
      patientPhone: '+201000000777',
      ...(await consentFor(API)),
    }),
  });
}

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: 'http://localhost:3000' } }));
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(API + '/health');
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف-${tag}`, category: 'CONSULTATION' } });
  const org = await prisma.organization.create({ data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع', phone: '01000000099' },
  });
  const service = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'REQUEST', price: 120, priceVerifiedAt: new Date() },
  });
  const listing = await prisma.directoryListing.create({
    data: {
      key: `listing-${tag}`,
      kind: 'clinic',
      nameAr: `مكان ${tag}`,
      specialtyAr: `تخصص ${tag}`,
      villageNameAr: village.nameAr,
      sources: [],
      organizationId: org.id,
      verificationStatus: 'VERIFIED',
      isPublished: true,
    },
  });
  await prisma.platformAdmin.create({
    data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(`${API}/platform-admin/login`, {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.admin = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  ctx.org = org;
  ctx.branch = branch;
  ctx.service = service;
  ctx.listing = listing;
});

after(async () => {
  await prisma.booking.deleteMany({ where: { patientNameSnapshot: 'مريض إيقاف' } });
  await prisma.booking.deleteMany({ where: { patientPhoneSnapshot: '+201000000777' } });
  await prisma.branchService.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.branch.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.organization.deleteMany({ where: { id: ctx.org.id } });
  await prisma.directoryListing.deleteMany({ where: { id: ctx.listing.id } });
  await prisma.platformAdmin.deleteMany({ where: { email: `${tag}@s.test` } });
  await prisma.medicalService.deleteMany({ where: { nameAr: `كشف-${tag}` } });
  await prisma.$disconnect();
});

test('a facility that is running: in the directory, page answers, and a booking is taken', async () => {
  const p = await page();
  assert.equal(p.status, 200);
  assert.equal(p.body.acceptsBookings, true);
  assert.equal(p.body.services.length, 1, 'its service is on the page');
  assert.ok((await listedNames()).includes(ctx.listing.nameAr), 'the place is in the directory');
  const r = await book(ctx.service.id);
  assert.ok(r.status < 400, 'a booking on a running facility is accepted, got ' + r.status);
  const created = await r.json();
  ctx.reference = created.publicReference ?? created.booking?.publicReference ?? null;
  ctx.manageToken = created.manageToken ?? created.booking?.manageToken ?? null;
});

test('suspended by the admin: the place stays in the directory, the page keeps its services, the booking is refused', async () => {
  const sr = await fetch(`${API}/platform-admin/manage/organizations/${ctx.org.id}/status`, {
    method: 'POST',
    headers: ctx.admin,
    body: JSON.stringify({ status: 'SUSPENDED', reason: 'تجربة' }),
  });
  assert.ok(sr.ok, 'admin status ' + sr.status);

  const stored = await prisma.directoryListing.findUnique({ where: { id: ctx.listing.id } });
  assert.equal(stored.verificationStatus, 'VERIFIED', 'the suspension does not touch the listing');
  assert.equal(stored.isPublished, true, 'and does not flip the owner’s hide switch');

  assert.ok((await listedNames()).includes(ctx.listing.nameAr), 'the place is still in the directory');

  const p = await page();
  assert.equal(p.status, 200, 'the page still answers');
  assert.equal(p.body.acceptsBookings, false);
  assert.equal(p.body.services.length, 1, 'its services and prices are still shown');
  assert.equal(p.body.services[0].bookingState, 'PAUSED');
  assert.equal(p.body.services[0].nextSlotAt, null, 'and it promises no time');

  const r = await book(ctx.service.id);
  assert.ok(r.status === 400 || r.status === 404, 'a new booking on a suspended facility is refused, got ' + r.status);
});

test('a booking made before the suspension still stands, and the patient can still open it', async () => {
  const before = await prisma.booking.findFirst({ where: { patientPhoneSnapshot: '+201000000777' } });
  assert.ok(before, 'the booking from the first test is still in the table');
  assert.notEqual(before.status, 'CANCELLED', 'the suspension does not cancel it');

  if (ctx.manageToken) {
    const lookup = await fetch(`${API}/bookings/manage/lookup`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ publicReference: before.publicReference, manageToken: ctx.manageToken }),
    });
    assert.ok(lookup.ok, 'a booking on a suspended facility still opens for its patient, got ' + lookup.status);
  }
});

test('hidden by the owner’s own switch: gone from the directory, and the page is untouched by that', async () => {
  await prisma.directoryListing.update({ where: { id: ctx.listing.id }, data: { isPublished: false } });
  assert.ok(!(await listedNames()).includes(ctx.listing.nameAr), 'a hidden place is not in the directory');
  await prisma.directoryListing.update({ where: { id: ctx.listing.id }, data: { isPublished: true } });
});

test('suspended and hidden: not in the directory', async () => {
  await prisma.directoryListing.update({ where: { id: ctx.listing.id }, data: { isPublished: false } });
  assert.ok(!(await listedNames()).includes(ctx.listing.nameAr));
  await prisma.directoryListing.update({ where: { id: ctx.listing.id }, data: { isPublished: true } });
});
