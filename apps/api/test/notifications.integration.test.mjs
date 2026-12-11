// The clinic's in-app bell (staff notifications) and the patient status page.
// Needs PostgreSQL + `npm run build:api`. Run through `npm run test:integration`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as argon2 from 'argon2';
import { consentFor } from './helpers/consent.mjs';

const PORT = 4117; const API = `http://127.0.0.1:${PORT}/api/v1`; const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child; const ctx = {};
const phone = () => '+2012' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

async function login(email, password = 'Correct-Horse-9') {
  const r = await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: email, password }) });
  const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]);
  const csrf = cookies.find((c) => c.startsWith('motobas_csrf='))?.split('=')[1];
  return { status: r.status, cookie: cookies.join('; '), csrf };
}
const staff = (s, method, p, body) => fetch(API + p, { method, headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' }, body: body ? JSON.stringify(body) : method === 'POST' ? '{}' : undefined });

/** A dispatcher wired to the throwaway database, the same way the API process wires it. */
async function makeDispatcher(provider) {
  const { PrismaService } = await import(path.join(root, 'dist/prisma/prisma.service.js'));
  const { MessagingProvider } = await import(path.join(root, 'dist/messaging/messaging.provider.js'));
  const { PushProvider } = await import(path.join(root, 'dist/messaging/push.provider.js'));
  const { OutboxDispatcher } = await import(path.join(root, 'dist/messaging/outbox.dispatcher.js'));
  const { StaffInboxService } = await import(path.join(root, 'dist/inbox/staff-inbox.service.js'));
  const ps = new PrismaService(); const push = new PushProvider();
  Object.defineProperty(push, 'enabled', { get: () => false });
  const inbox = new StaffInboxService(ps);
  return { dispatcher: new OutboxDispatcher(ps, provider ?? new MessagingProvider(), push, undefined, inbox), ps };
}

const mkSlot = (branchServiceId, hours) => prisma.availabilitySlot.create({ data: { branchServiceId, slotKey: randomUUID(), startsAt: new Date(Date.now() + hours * 3_600_000), endsAt: new Date(Date.now() + hours * 3_600_000 + 1_800_000), capacity: 1 } });

async function requestBooking(serviceId, name = 'مريض تجربة') {
  const r = await fetch(API + '/bookings', {
    method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() + randomUUID() },
    body: JSON.stringify({ branchServiceId: serviceId, mode: 'REQUEST', patientName: name, patientPhone: phone(), preferredStartAt: new Date(Date.now() + 72 * 3_600_000).toISOString(), ...(await consentFor(API)) }),
  });
  const body = await r.json();
  assert.ok(body.id, `${r.status} ${JSON.stringify(body)}`);
  return body;
}

async function directBooking(serviceId) {
  const slot = await mkSlot(serviceId, 70);
  const r = await fetch(API + '/bookings', {
    method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() + randomUUID() },
    body: JSON.stringify({ branchServiceId: serviceId, mode: 'DIRECT', slotId: slot.id, patientName: 'مريض مباشر', patientPhone: phone(), ...(await consentFor(API)) }),
  });
  const body = await r.json();
  assert.ok(body.id, `${r.status} ${JSON.stringify(body)}`);
  return { booking: body, slot };
}

const inboxOf = async (s, query = '') => (await staff(s, 'GET', `/staff/notifications${query}`)).json();

before(async () => {
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false', MESSAGING_PROVIDER: 'console', WEB_ORIGIN: ORIGIN }, stdio: 'ignore' });
  const gov = await prisma.governorate.create({ data: { nameAr: 'ك' } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'م' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'م' } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف باطنة', category: 'CONSULTATION' } });
  const org = await prisma.organization.create({ data: { name: 'عيادة النور', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const other = await prisma.organization.create({ data: { name: 'عيادة تانية', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const mkBranch = (organizationId, name) => prisma.branch.create({ data: { organizationId, villageId: village.id, name, addressLine: 'شارع الجمهورية', phone: '01004419520' } });
  const [bA, bB, bOther] = [await mkBranch(org.id, 'الفرع الرئيسي'), await mkBranch(org.id, 'فرع تاني'), await mkBranch(other.id, 'فرع برة')];
  const hash = await argon2.hash('Correct-Horse-9');
  const mkUser = async (name, role, organizationId, branchId) => {
    const u = await prisma.user.create({ data: { email: `${name}-${randomUUID().slice(0, 6)}@t.test`, displayName: name, passwordHash: hash, status: 'ACTIVE' } });
    await prisma.organizationMembership.create({ data: { userId: u.id, organizationId, branchId, role, status: 'ACTIVE' } });
    return u;
  };
  ctx.recA = await mkUser('recA', 'RECEPTION', org.id, bA.id);
  ctx.recB = await mkUser('recB', 'RECEPTION', org.id, bB.id);
  ctx.mgr = await mkUser('mgr', 'MANAGER', org.id, null);
  ctx.outsider = await mkUser('outsider', 'RECEPTION', other.id, bOther.id);
  ctx.svcA = await prisma.branchService.create({ data: { branchId: bA.id, medicalServiceId: ms.id, bookingMode: 'REQUEST', price: 150, currency: 'EGP', priceVerifiedAt: new Date() } });
  ctx.svcA2 = await prisma.branchService.create({ data: { branchId: bA.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', durationMinutes: 30 } });
  // Direct booking with a price: the patient status page has to show what the visit costs.
  ctx.svcPrice = await prisma.branchService.create({ data: { branchId: bA.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', durationMinutes: 30, price: 150, currency: 'EGP', priceVerifiedAt: new Date() } });
  ctx.svcB = await prisma.branchService.create({ data: { branchId: bB.id, medicalServiceId: ms.id, bookingMode: 'REQUEST' } });
  Object.assign(ctx, { org, other, bA, bB, bOther });
  for (let i = 0; i < 40; i++) { try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
});
after(async () => { child?.kill(); await prisma.$disconnect(); });

test('a new booking reaches the branch reception and the clinic-wide manager, not the other branch', async () => {
  const { dispatcher, ps } = await makeDispatcher();
  const b = await requestBooking(ctx.svcA.id, 'محمد علي');
  await dispatcher.dispatchBatch(500);
  await ps.$disconnect();

  const recA = await login((await prisma.user.findUnique({ where: { id: ctx.recA.id } })).email);
  const mine = await inboxOf(recA, `?organizationId=${ctx.org.id}`);
  const item = mine.items.find((i) => i.bookingId === b.id && i.type === 'BOOKING_CREATED');
  assert.ok(item, JSON.stringify(mine));
  assert.equal(item.title, 'طلب حجز جديد');
  assert.ok(item.body.includes('محمد علي') && item.body.includes('كشف باطنة'));
  assert.equal(item.publicReference, b.publicReference);
  assert.equal(item.read, false);
  assert.equal(item.branchId, ctx.bA.id);
  assert.ok(mine.unreadCount >= 1);

  const recB = await login((await prisma.user.findUnique({ where: { id: ctx.recB.id } })).email);
  assert.ok(!(await inboxOf(recB, `?organizationId=${ctx.org.id}`)).items.some((i) => i.bookingId === b.id), 'another branch must not see it');

  const mgr = await login((await prisma.user.findUnique({ where: { id: ctx.mgr.id } })).email);
  assert.ok((await inboxOf(mgr, `?organizationId=${ctx.org.id}`)).items.some((i) => i.bookingId === b.id), 'a clinic-wide manager sees every branch');
});

test('replaying the outbox does not duplicate an item', async () => {
  const { dispatcher, ps } = await makeDispatcher();
  const b = await requestBooking(ctx.svcA.id, 'سعاد فتحي');
  await dispatcher.dispatchBatch(500);
  const before = await prisma.staffNotification.count({ where: { bookingId: b.id } });
  await prisma.notificationOutbox.updateMany({ where: { aggregateId: b.id }, data: { processedAt: null, availableAt: new Date() } });
  await dispatcher.dispatchBatch(500);
  await ps.$disconnect();
  assert.equal(await prisma.staffNotification.count({ where: { bookingId: b.id } }), before);
});

test('unread count, marking one item read, and marking everything read', async () => {
  const { dispatcher, ps } = await makeDispatcher();
  const b = await requestBooking(ctx.svcA.id, 'حسن سيد');
  await dispatcher.dispatchBatch(500);
  await ps.$disconnect();
  const s = await login((await prisma.user.findUnique({ where: { id: ctx.recA.id } })).email);

  const first = await inboxOf(s, `?organizationId=${ctx.org.id}`);
  assert.ok(first.unreadCount >= 1);
  const item = first.items.find((i) => i.bookingId === b.id && i.type === 'BOOKING_CREATED');
  const count = await (await staff(s, 'GET', `/staff/notifications/count?organizationId=${ctx.org.id}`)).json();
  assert.equal(count.unread, first.unreadCount);

  const read = await (await staff(s, 'POST', `/staff/notifications/${item.id}/read`)).json();
  assert.equal(read.read, true);
  assert.equal(read.unreadCount, first.unreadCount - 1);

  const all = await (await staff(s, 'POST', '/staff/notifications/read-all', { organizationId: ctx.org.id })).json();
  assert.equal(all.unreadCount, 0);
  assert.equal((await inboxOf(s, `?organizationId=${ctx.org.id}`)).unreadCount, 0);
  assert.equal((await inboxOf(s, `?organizationId=${ctx.org.id}&unreadOnly=true`)).items.length, 0);
});

test('a cancellation and a reschedule land in the bell, the reschedule carrying the old time', async () => {
  const { dispatcher, ps } = await makeDispatcher();
  const { booking } = await directBooking(ctx.svcA2.id);
  const nextSlot = await mkSlot(ctx.svcA2.id, 74);
  const s = await login((await prisma.user.findUnique({ where: { id: ctx.recA.id } })).email);
  const reschedule = await staff(s, 'POST', `/bookings/organizations/${ctx.org.id}/branches/${ctx.bA.id}/${booking.id}/reschedule`, { slotId: nextSlot.id });
  assert.equal(reschedule.status, 201, JSON.stringify(await reschedule.json()));
  await dispatcher.dispatchBatch(500);

  const afterMove = await inboxOf(s, `?organizationId=${ctx.org.id}`);
  const moved = afterMove.items.find((i) => i.bookingId === booking.id && i.type === 'BOOKING_RESCHEDULED');
  assert.ok(moved, JSON.stringify(afterMove.items.map((i) => i.type)));
  assert.ok(moved.data.previousStartAt, 'the previous time is kept for the patient and the clinic');
  assert.ok(moved.body.includes('كان') && moved.body.includes('بقى'));

  const cancel = await staff(s, 'POST', `/bookings/organizations/${ctx.org.id}/branches/${ctx.bA.id}/${booking.id}/cancel`, { reason: 'المريض مش فاضي' });
  assert.equal(cancel.status, 201);
  await dispatcher.dispatchBatch(500);
  await ps.$disconnect();

  const afterCancel = await inboxOf(s, `?organizationId=${ctx.org.id}`);
  const cancelled = afterCancel.items.find((i) => i.bookingId === booking.id && i.type === 'BOOKING_CANCELLED');
  assert.ok(cancelled, JSON.stringify(afterCancel.items.map((i) => i.type)));
  assert.ok(cancelled.body.includes('المريض مش فاضي'));
});

test('a message that could not be delivered is reported to the clinic', async () => {
  const drain = await makeDispatcher();
  await drain.dispatcher.dispatchBatch(500);
  await drain.ps.$disconnect();

  const b = await requestBooking(ctx.svcA.id, 'كريم فؤاد');
  const { MessagingProvider } = await import(path.join(root, 'dist/messaging/messaging.provider.js'));
  const broken = new MessagingProvider();
  broken.send = async () => { throw new Error('gateway down'); };
  const { dispatcher, ps } = await makeDispatcher(broken);
  await dispatcher.dispatchBatch(500);
  await ps.$disconnect();

  const s = await login((await prisma.user.findUnique({ where: { id: ctx.recA.id } })).email);
  const list = await inboxOf(s, `?organizationId=${ctx.org.id}`);
  const undelivered = list.items.find((i) => i.bookingId === b.id && i.type === 'MESSAGE_UNDELIVERED');
  assert.ok(undelivered, JSON.stringify(list.items.map((i) => `${i.type}:${i.bookingId}`)));
  assert.equal(undelivered.title, 'رسالة ما وصلتش للمريض');
  assert.equal(undelivered.data.failure, 'gateway down');
});

test('the bell needs a session, and a clinic you do not belong to is refused', async () => {
  assert.equal((await fetch(API + '/staff/notifications')).status, 401);
  const s = await login((await prisma.user.findUnique({ where: { id: ctx.outsider.id } })).email);
  assert.equal((await staff(s, 'GET', `/staff/notifications?organizationId=${ctx.org.id}`)).status, 403);
  assert.equal((await staff(s, 'GET', `/staff/notifications?organizationId=${ctx.other.id}`)).status, 200);
});

test('the patient status page shows the price, the reference and every change', async () => {
  const { dispatcher, ps } = await makeDispatcher();
  const { booking, slot } = await directBooking(ctx.svcPrice.id);
  const s = await login((await prisma.user.findUnique({ where: { id: ctx.recA.id } })).email);
  const next = await mkSlot(ctx.svcPrice.id, 76);
  assert.equal((await staff(s, 'POST', `/bookings/organizations/${ctx.org.id}/branches/${ctx.bA.id}/${booking.id}/reschedule`, { slotId: next.id })).status, 201);
  await dispatcher.dispatchBatch(500);
  await ps.$disconnect();

  const lookup = async () => (await (await fetch(API + '/bookings/manage/lookup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ publicReference: booking.publicReference, manageToken: booking.manageToken }) })).json());
  const shown = await lookup();
  assert.equal(shown.publicReference, booking.publicReference);
  assert.equal(shown.status, 'CONFIRMED');
  assert.equal(shown.service.price, 150);
  assert.equal(shown.service.currency, 'EGP');
  assert.equal(shown.service.clinicName, 'الفرع الرئيسي');
  const kinds = shown.history.map((h) => h.kind);
  assert.deepEqual(kinds, ['created', 'rescheduled']);
  const moved = shown.history[1];
  assert.ok(moved.previousStartAt, 'the page can say what the time used to be');
  assert.equal(new Date(moved.previousStartAt).getTime(), new Date(slot.startsAt).getTime());

  assert.equal((await (await fetch(API + '/bookings/manage/cancel', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ publicReference: booking.publicReference, manageToken: booking.manageToken, reason: 'ظرف طارئ' }) })).json()).status, 'CANCELLED');
  const cancelled = await lookup();
  assert.equal(cancelled.status, 'CANCELLED');
  assert.deepEqual(cancelled.history.map((h) => h.kind), ['created', 'rescheduled', 'cancelled']);
  assert.equal(cancelled.history[2].note, 'ظرف طارئ');
  assert.ok(!JSON.stringify(cancelled).includes('مريض مباشر'), 'the public page never carries the patient name');
});
