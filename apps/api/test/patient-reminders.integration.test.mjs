// Free patient reminders (Web Push) and the reception day screen's «وصل».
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
import webPush from 'web-push';
import { consentFor } from './helpers/consent.mjs';

const PORT = 4123; const API = `http://127.0.0.1:${PORT}/api/v1`; const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child; const ctx = {};
const keys = webPush.generateVAPIDKeys();
process.env.WEB_PUSH_PUBLIC_KEY = keys.publicKey;
process.env.WEB_PUSH_PRIVATE_KEY = keys.privateKey;
const phone = () => '+2012' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

async function login(email, password = 'Correct-Horse-9') {
  const r = await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: email, password }) });
  const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]);
  const csrf = cookies.find((c) => c.startsWith('motobas_csrf='))?.split('=')[1];
  return { status: r.status, cookie: cookies.join('; '), csrf };
}
const staff = (s, method, p, body) => fetch(API + p, { method, headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' }, body: body ? JSON.stringify(body) : method === 'POST' ? '{}' : undefined });
const publicPost = (p, body) => fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

const mkSlot = (branchServiceId, hours) => prisma.availabilitySlot.create({ data: { branchServiceId, slotKey: randomUUID(), startsAt: new Date(Date.now() + hours * 3_600_000), endsAt: new Date(Date.now() + hours * 3_600_000 + 1_800_000), capacity: 1 } });

/** A confirmed booking with its management token, the way the booking page creates one. */
async function directBooking(serviceId) {
  const slot = await mkSlot(serviceId, 70);
  const r = await fetch(API + '/bookings', {
    method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() + randomUUID() },
    body: JSON.stringify({ branchServiceId: serviceId, mode: 'DIRECT', slotId: slot.id, patientName: 'مريض تذكير', patientPhone: phone(), ...(await consentFor(API)) }),
  });
  const body = await r.json();
  assert.ok(body.publicReference && body.manageToken, `${r.status} ${JSON.stringify(body)}`);
  return body;
}

async function requestBooking(serviceId) {
  const r = await fetch(API + '/bookings', {
    method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() + randomUUID() },
    body: JSON.stringify({ branchServiceId: serviceId, mode: 'REQUEST', patientName: 'مريض طلب', patientPhone: phone(), preferredStartAt: new Date(Date.now() + 72 * 3_600_000).toISOString(), ...(await consentFor(API)) }),
  });
  const body = await r.json();
  assert.ok(body.publicReference, `${r.status} ${JSON.stringify(body)}`);
  return body;
}

const subscription = () => ({ endpoint: `https://push.example/${randomUUID()}`, keys: { p256dh: 'B' + 'a'.repeat(86), auth: 'b'.repeat(22) } });

before(async () => {
  child = spawn('node', ['dist/main.js'], {
    cwd: root,
    env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', DISABLE_PATIENT_REMINDERS: 'true', DISABLE_AUTOMATION_JOBS: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false', MESSAGING_PROVIDER: 'console', WEB_ORIGIN: ORIGIN, WEB_PUSH_PUBLIC_KEY: keys.publicKey, WEB_PUSH_PRIVATE_KEY: keys.privateKey },
    stdio: 'ignore',
  });
  const gov = await prisma.governorate.create({ data: { nameAr: 'ك' } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'م' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'م' } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف باطنة', category: 'CONSULTATION' } });
  const org = await prisma.organization.create({ data: { name: 'عيادة النور', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const other = await prisma.organization.create({ data: { name: 'عيادة تانية', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({ data: { organizationId: org.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع الجمهورية', phone: '01004419520' } });
  const otherBranch = await prisma.branch.create({ data: { organizationId: other.id, villageId: village.id, name: 'فرع برة', addressLine: 'شارع تاني' } });
  const hash = await argon2.hash('Correct-Horse-9');
  const reception = await prisma.user.create({ data: { email: `rec-${randomUUID().slice(0, 6)}@t.test`, displayName: 'rec', passwordHash: hash, status: 'ACTIVE' } });
  await prisma.organizationMembership.create({ data: { userId: reception.id, organizationId: org.id, branchId: branch.id, role: 'RECEPTION', status: 'ACTIVE' } });
  const outsider = await prisma.user.create({ data: { email: `out-${randomUUID().slice(0, 6)}@t.test`, displayName: 'out', passwordHash: hash, status: 'ACTIVE' } });
  await prisma.organizationMembership.create({ data: { userId: outsider.id, organizationId: other.id, branchId: otherBranch.id, role: 'RECEPTION', status: 'ACTIVE' } });
  const direct = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', durationMinutes: 30 } });
  const request = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'REQUEST' } });
  Object.assign(ctx, { org, branch, otherBranch, reception, outsider, direct, request });
  for (let i = 0; i < 40; i++) { try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
});
after(async () => { child?.kill(); await prisma.$disconnect(); });

test('the browser is told whether this server can send reminders, and with which public key', async () => {
  const r = await fetch(API + '/public/patient-reminders/config');
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.enabled, true);
  assert.equal(body.publicKey, keys.publicKey);
});

test('a subscription needs the booking\'s own management token', async () => {
  const booking = await directBooking(ctx.direct.id);
  const wrong = await publicPost('/public/patient-reminders/subscribe', { publicReference: booking.publicReference, manageToken: 'x'.repeat(48), subscription: subscription() });
  assert.equal(wrong.status, 401);
  const unknown = await publicPost('/public/patient-reminders/subscribe', { publicReference: 'MTB-0000000000', manageToken: booking.manageToken, subscription: subscription() });
  assert.equal(unknown.status, 401);
});

test('an endpoint that is not an https push service is refused', async () => {
  const booking = await directBooking(ctx.direct.id);
  const r = await publicPost('/public/patient-reminders/subscribe', { publicReference: booking.publicReference, manageToken: booking.manageToken, subscription: { endpoint: 'http://insecure.example/push', keys: { p256dh: 'B' + 'a'.repeat(86), auth: 'b'.repeat(22) } } });
  assert.equal(r.status, 400);
});

test('a patient turns reminders on, and the same browser does not become a second row', async () => {
  const booking = await directBooking(ctx.direct.id);
  const sub = subscription();
  const first = await publicPost('/public/patient-reminders/subscribe', { publicReference: booking.publicReference, manageToken: booking.manageToken, subscription: sub });
  assert.equal(first.status, 201, JSON.stringify(await first.json()));
  const again = await publicPost('/public/patient-reminders/subscribe', { publicReference: booking.publicReference, manageToken: booking.manageToken, subscription: sub });
  assert.equal(again.status, 201);
  const rows = await prisma.patientPushSubscription.findMany({ where: { endpoint: sub.endpoint } });
  assert.equal(rows.length, 1);
  const stored = await prisma.booking.findUnique({ where: { publicReference: booking.publicReference }, select: { id: true } });
  assert.equal(rows[0].bookingId, stored.id);
});

test('turning reminders off forgets the browser', async () => {
  const booking = await directBooking(ctx.direct.id);
  const sub = subscription();
  await publicPost('/public/patient-reminders/subscribe', { publicReference: booking.publicReference, manageToken: booking.manageToken, subscription: sub });
  const off = await publicPost('/public/patient-reminders/unsubscribe', { publicReference: booking.publicReference, manageToken: booking.manageToken, endpoint: sub.endpoint });
  assert.equal(off.status, 201);
  assert.equal(await prisma.patientPushSubscription.count({ where: { endpoint: sub.endpoint } }), 0);
});

test('sending is a clean skip with no browser subscribed, on a cancelled booking, and after the same appointment was sent', async () => {
  const { PatientPushService } = await import(path.join(root, 'dist/patient-push/patient-push.service.js'));
  const { PrismaService } = await import(path.join(root, 'dist/prisma/prisma.service.js'));
  const ps = new PrismaService();
  const service = new PatientPushService(ps);
  assert.equal(service.enabled, true);

  const lonely = await directBooking(ctx.direct.id);
  const lonelyRow = await prisma.booking.findUnique({ where: { publicReference: lonely.publicReference }, select: { id: true, confirmedStartAt: true } });
  assert.equal(await service.send(lonelyRow.id, 'EVENING'), 0);

  const booked = await directBooking(ctx.direct.id);
  const row = await prisma.booking.findUnique({ where: { publicReference: booked.publicReference }, select: { id: true, confirmedStartAt: true } });
  await publicPost('/public/patient-reminders/subscribe', { publicReference: booked.publicReference, manageToken: booked.manageToken, subscription: subscription() });
  // Already reminded for this very appointment: nothing is due, so nothing is sent and nothing is retried.
  await prisma.patientPushSubscription.updateMany({ where: { bookingId: row.id }, data: { eveningRemindedFor: row.confirmedStartAt } });
  assert.equal(await service.send(row.id, 'EVENING'), 0);

  await prisma.booking.update({ where: { id: row.id }, data: { status: 'CANCELLED' } });
  assert.equal(await service.send(row.id, 'HOUR'), 0, 'a cancelled booking is not reminded');
  await ps.$disconnect();
});

test('«وصل» marks the patient as arrived, once, and only for a confirmed booking', async () => {
  const booking = await directBooking(ctx.direct.id);
  const id = (await prisma.booking.findUnique({ where: { publicReference: booking.publicReference }, select: { id: true } })).id;
  const s = await login((await prisma.user.findUnique({ where: { id: ctx.reception.id } })).email);
  const base = `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/${id}`;

  const first = await staff(s, 'POST', `${base}/check-in`);
  const firstBody = await first.json();
  assert.equal(first.status, 201, JSON.stringify(firstBody));
  assert.equal(firstBody.status, 'CHECKED_IN');
  const twice = await staff(s, 'POST', `${base}/check-in`);
  const twiceBody = await twice.json();
  assert.equal(twice.status, 201);
  assert.equal(twiceBody.status, 'CHECKED_IN');

  const day = await (await staff(s, 'GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/day?date=${new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date(Date.now() + 70 * 3_600_000))}`)).json();
  const onDay = day.bookings.find((b) => b.id === id);
  assert.ok(onDay, 'the day screen shows the arrival');
  assert.equal(onDay.status, 'CHECKED_IN');

  const pending = await requestBooking(ctx.request.id);
  const pendingId = (await prisma.booking.findUnique({ where: { publicReference: pending.publicReference }, select: { id: true } })).id;
  const refused = await staff(s, 'POST', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/${pendingId}/check-in`);
  assert.equal(refused.status, 409);
});

test('another clinic cannot check a booking in', async () => {
  const booking = await directBooking(ctx.direct.id);
  const id = (await prisma.booking.findUnique({ where: { publicReference: booking.publicReference }, select: { id: true } })).id;
  const s = await login((await prisma.user.findUnique({ where: { id: ctx.outsider.id } })).email);
  const r = await staff(s, 'POST', `/bookings/organizations/${ctx.otherBranch.organizationId}/branches/${ctx.otherBranch.id}/${id}/check-in`);
  assert.ok(r.status === 403 || r.status === 404, `got ${r.status}`);
  assert.notEqual((await prisma.booking.findUnique({ where: { id }, select: { status: true } })).status, 'CHECKED_IN');
});
