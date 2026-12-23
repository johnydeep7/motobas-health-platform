// The platform admin's own bookings list: find any booking, cancel it so its time comes back, delete one
// that no longer holds a time. Needs PostgreSQL with migrations applied, and `npm run build:api`.
// Run: DATABASE_URL=... node --test apps/api/test/admin-bookings.integration.test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as argon2 from 'argon2';
import { consentFor } from './helpers/consent.mjs';

const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = `ab${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
const ctx = {};

const call = (H, method, p, body, extra) =>
  fetch(API + p, { method, headers: { ...H, ...(extra ?? {}) }, body: body ? JSON.stringify(body) : undefined });
const phone = () => '+2011' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const hours = (h) => new Date(Date.now() + h * 3600_000);
const mkSlot = (capacity = 1, startH = 72) =>
  prisma.availabilitySlot.create({
    data: { branchServiceId: ctx.service.id, slotKey: randomUUID(), startsAt: hours(startH), endsAt: hours(startH + 0.5), capacity },
  });
const book = async (slotId, name = 'مريض اختبار') =>
  call(
    J,
    'POST',
    '/bookings',
    { branchServiceId: ctx.service.id, mode: 'DIRECT', patientName: name, patientPhone: phone(), slotId, ...(await consentFor(API)) },
    { 'Idempotency-Key': randomUUID() + randomUUID() },
  );

let API = '';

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
  await prisma.platformAdmin.create({
    data: { email: `${tag}@s.test`, displayName: 'Admin', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  ctx.org = await prisma.organization.create({ data: { name: `Clinic ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: ctx.org.id, villageId: village.id, name: `Branch ${tag}`, addressLine: 'شارع الاختبار' },
  });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف ${tag}`, category: 'CONSULTATION' } });
  ctx.service = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT' } });
});

after(async () => {
  await prisma.$disconnect();
});

test('the admin bookings list needs an administrator', async () => {
  assert.equal((await fetch(API + '/platform-admin/manage/bookings')).status, 401);
});

test('the admin finds any booking by reference, patient phone and clinic', async () => {
  const slot = await mkSlot();
  const created = await (await book(slot.id, 'سارة محمود')).json();
  const list = await (
    await call(ctx.H, 'GET', `/platform-admin/manage/bookings?search=${encodeURIComponent(created.publicReference)}`)
  ).json();
  assert.equal(list.count, 1);
  const row = list.bookings[0];
  assert.equal(row.id, created.id);
  assert.equal(row.patientNameSnapshot, 'سارة محمود');
  assert.equal(row.clinic.name, `Clinic ${tag}`);
  assert.equal(row.branch.name, `Branch ${tag}`);
  assert.equal(row.service, `كشف ${tag}`);
  // The patient's phone and the clinic name find it too.
  const byPhone = await (
    await call(ctx.H, 'GET', `/platform-admin/manage/bookings?search=${encodeURIComponent(row.patientPhoneSnapshot)}`)
  ).json();
  assert.ok(byPhone.bookings.some((b) => b.id === created.id));
  const byClinic = await (
    await call(ctx.H, 'GET', `/platform-admin/manage/bookings?search=${encodeURIComponent(`Clinic ${tag}`)}&organizationId=${ctx.org.id}`)
  ).json();
  assert.ok(byClinic.bookings.some((b) => b.id === created.id));
  // The view itself is audited, without patient data in the entry.
  const audit = await prisma.auditLog.findFirst({ where: { action: 'BOOKINGS_ADMIN_VIEWED' }, orderBy: { createdAt: 'desc' } });
  assert.ok(audit);
  assert.equal(JSON.stringify(audit.metadata).includes('سارة محمود'), false, 'no patient name in the audit entry');
});

test('the admin cancels a booking and the time is bookable again', async () => {
  const slot = await mkSlot(1, 96);
  const created = await (await book(slot.id, 'مريض الإلغاء')).json();
  assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: slot.id } })).bookedCount, 1);
  const cancel = await call(ctx.H, 'POST', `/platform-admin/manage/bookings/${created.id}/cancel`, { reason: 'طلب المريض إلغاء الموعد' });
  assert.ok(cancel.ok, 'cancel ' + cancel.status);
  assert.equal((await cancel.json()).status, 'CANCELLED');
  assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: slot.id } })).bookedCount, 0, 'the slot capacity came back');
  // Someone else can take the same time straight away.
  assert.equal((await book(slot.id, 'مريض تاني')).status, 201);
  const audit = await prisma.auditLog.findFirst({ where: { action: 'BOOKING_CANCELLED', entityId: created.id } });
  assert.equal(audit.actorType, 'ADMIN');
  assert.ok(audit.metadata.platformAdminId);
  const event = await prisma.bookingEvent.findFirst({ where: { bookingId: created.id, eventType: 'BOOKING_CANCELLED' } });
  assert.equal(event.actorUserId, null, 'an administrator is not a staff user');
  assert.ok(event.actorPlatformAdminId, 'the booking event names the administrator who cancelled');
  // A reason shorter than five characters is refused, like every other guarded admin action.
  const slot2 = await mkSlot(1, 120);
  const second = await (await book(slot2.id)).json();
  assert.equal((await call(ctx.H, 'POST', `/platform-admin/manage/bookings/${second.id}/cancel`, { reason: 'لا' })).status, 400);
});

test('deleting is refused while the booking holds a time or took money, and works after cancelling', async () => {
  const slot = await mkSlot(1, 144);
  const created = await (await book(slot.id, 'مريض الحذف')).json();
  const confirmed = await call(ctx.H, 'DELETE', `/platform-admin/manage/bookings/${created.id}`, {
    reason: 'حجز تجربة اتساب',
    confirmName: created.publicReference,
  });
  assert.equal(confirmed.status, 409, 'a confirmed booking cannot be deleted before it is cancelled');
  assert.ok(await prisma.booking.findUnique({ where: { id: created.id } }), 'still there');

  const wrongName = await call(ctx.H, 'DELETE', `/platform-admin/manage/bookings/${created.id}`, {
    reason: 'حجز تجربة اتساب',
    confirmName: 'MTB-WRONG',
  });
  assert.equal(wrongName.status, 400);

  await call(ctx.H, 'POST', `/platform-admin/manage/bookings/${created.id}/cancel`, { reason: 'تنظيف حجز تجربة' });
  const paid = await prisma.payment.create({
    data: {
      bookingId: created.id,
      provider: 'paymob',
      destination: 'CLINIC',
      amountCents: 15000,
      currency: 'EGP',
      status: 'PAID',
      expiresAt: hours(1),
      paidAt: new Date(),
    },
  });
  const withMoney = await call(ctx.H, 'DELETE', `/platform-admin/manage/bookings/${created.id}`, {
    reason: 'حجز تجربة اتساب',
    confirmName: created.publicReference,
  });
  assert.equal(withMoney.status, 409, 'a booking with a recorded payment is kept');
  await prisma.payment.delete({ where: { id: paid.id } });
  const pending = await prisma.payment.create({
    data: {
      bookingId: created.id,
      provider: 'paymob',
      destination: 'CLINIC',
      amountCents: 15000,
      currency: 'EGP',
      status: 'PENDING',
      expiresAt: hours(1),
    },
  });
  const withPending = await call(ctx.H, 'DELETE', `/platform-admin/manage/bookings/${created.id}`, {
    reason: 'حجز تجربة اتساب',
    confirmName: created.publicReference,
  });
  assert.equal(withPending.status, 409, 'a pending payment keeps the booking too, until it fails');
  await prisma.payment.delete({ where: { id: pending.id } });

  const deleted = await call(ctx.H, 'DELETE', `/platform-admin/manage/bookings/${created.id}`, {
    reason: 'حجز تجربة اتساب',
    confirmName: created.publicReference,
  });
  assert.ok(deleted.ok, 'delete ' + deleted.status);
  assert.equal(await prisma.booking.findUnique({ where: { id: created.id } }), null);
  assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: slot.id } })).bookedCount, 0);
  const audit = await prisma.auditLog.findFirst({ where: { action: 'BOOKING_DELETED', entityId: created.id } });
  assert.equal(audit.actorType, 'ADMIN');
  assert.equal(audit.metadata.publicReference, created.publicReference);
  assert.equal(audit.metadata.patientName, 'مريض الحذف');
});

test('status and date filters narrow the list, and a bad status is refused', async () => {
  const slot = await mkSlot(1, 168);
  const created = await (await book(slot.id)).json();
  await call(ctx.H, 'POST', `/platform-admin/manage/bookings/${created.id}/cancel`, { reason: 'اختبار الفلاتر' });
  const cancelled = await (
    await call(ctx.H, 'GET', `/platform-admin/manage/bookings?status=CANCELLED&organizationId=${ctx.org.id}&limit=200`)
  ).json();
  assert.ok(cancelled.bookings.some((b) => b.id === created.id));
  assert.ok(cancelled.bookings.every((b) => b.status === 'CANCELLED'));
  const confirmedOnly = await (
    await call(ctx.H, 'GET', `/platform-admin/manage/bookings?status=CONFIRMED&organizationId=${ctx.org.id}&limit=200`)
  ).json();
  assert.equal(
    confirmedOnly.bookings.some((b) => b.id === created.id),
    false,
  );
  const today = new Date().toISOString().slice(0, 10);
  const far = new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10);
  const inRange = await (
    await call(ctx.H, 'GET', `/platform-admin/manage/bookings?from=${today}&to=${far}&organizationId=${ctx.org.id}&limit=200`)
  ).json();
  assert.ok(inRange.bookings.some((b) => b.id === created.id));
  const outside = await (
    await call(ctx.H, 'GET', `/platform-admin/manage/bookings?from=${far}&organizationId=${ctx.org.id}&limit=200`)
  ).json();
  assert.equal(
    outside.bookings.some((b) => b.id === created.id),
    false,
  );
  assert.equal((await call(ctx.H, 'GET', '/platform-admin/manage/bookings?status=NOPE')).status, 400);
});
