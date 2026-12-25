// «كود واتساب للحجز»: the switch that keeps the booking path exactly as it was, the six digits a patient sends to the
// clinic's WhatsApp, and the desk's two answers on them. Needs PostgreSQL + `npm run build:api`.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import * as argon2 from 'argon2';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { startApi } from './helpers/server.mjs';
import { login, TEST_PASSWORD as PW } from './helpers/auth.mjs';
import { restoreSwitches } from './helpers/feature-switches.mjs';
import { consentFor } from './helpers/consent.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const J = { 'content-type': 'application/json' };
const tag = () => randomUUID().slice(0, 8);
const phone = () => '+2011' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const dayKey = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(d);
const ctx = {};

const call = (session, method, path, body) =>
  fetch(API + path, {
    method,
    headers: { ...J, cookie: session.cookie, origin: ORIGIN, 'x-csrf-token': session.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });
const post = (path, body, extra = {}) => fetch(API + path, { method: 'POST', headers: { ...J, ...extra }, body: JSON.stringify(body) });

const setSwitch = (isEnabled) =>
  prisma.featureSwitch.upsert({
    where: { key: 'BOOKING_WHATSAPP_CODE' },
    create: { key: 'BOOKING_WHATSAPP_CODE', labelAr: 'كود واتساب قبل تأكيد الحجز', descriptionAr: 'اختبار', isEnabled },
    update: { isEnabled },
  });

const mkSlot = async (startH = 20) =>
  prisma.availabilitySlot.create({
    data: {
      branchServiceId: ctx.service.id,
      slotKey: randomUUID(),
      startsAt: new Date(Date.now() + startH * 3600_000),
      endsAt: new Date(Date.now() + (startH + 0.5) * 3600_000),
      capacity: 1,
    },
  });

const book = async () =>
  post(
    '/bookings',
    {
      branchServiceId: ctx.service.id,
      mode: 'DIRECT',
      patientName: 'مريض اختبار',
      patientPhone: phone(),
      slotId: (await mkSlot()).id,
      ...(await consentFor(API)),
    },
    { 'Idempotency-Key': randomUUID() + randomUUID() },
  );

const staff = (method, path, body) => call(ctx.reception, method, path, body);
const codePath = (bookingId, action) => `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/${bookingId}/${action}`;
const dayReport = (date) =>
  staff('GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/day?date=${date}`).then((r) => r.json());

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(API + '/health');
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  const hash = await argon2.hash(PW);
  const gov = await prisma.governorate.create({ data: { nameAr: `كفر الشيخ-${tag()}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'مطوبس' } });
  const org = await prisma.organization.create({ data: { name: `عيادة كود ${tag()}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع', phone: '+201000000001' },
  });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف', category: 'CONSULTATION' } });
  const service = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', price: 200 },
  });
  const reception = await prisma.user.create({
    data: { email: `rc-${tag()}@t.test`, displayName: 'استقبال', passwordHash: hash, status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: reception.id, organizationId: org.id, branchId: branch.id, role: 'RECEPTION', status: 'ACTIVE' },
  });
  ctx.org = org;
  ctx.branch = branch;
  ctx.service = service;
  ctx.reception = await login(API, reception.email);
});

after(async () => {
  await restoreSwitches(prisma, ['BOOKING_WHATSAPP_CODE'])();
  await prisma.$disconnect();
});

test('with the switch closed the booking answer, the day and the tracking page are exactly what they were', async () => {
  await setSwitch(false);
  const created = await book();
  assert.equal(created.status, 201, await created.clone().text());
  const booking = await created.json();
  assert.equal(booking.status, 'CONFIRMED');
  // The one thing that would tell a patient a new step exists: absent entirely.
  assert.equal('verification' in booking, false);

  const day = await dayReport(dayKey(new Date(Date.now() + 20 * 3600_000)));
  const row = day.bookings.find((b) => b.id === booking.id);
  assert.ok(row, 'the booking is on the day');
  assert.deepEqual(row.code, { required: false });

  const tracked = await (
    await post('/bookings/manage/lookup', { publicReference: booking.publicReference, manageToken: booking.manageToken })
  ).json();
  assert.deepEqual(tracked.code, { required: false });
  // And nothing was written: the table is untouched while the switch is closed.
  assert.equal(await prisma.bookingCode.count({ where: { bookingId: booking.id } }), 0);
});

test('with the switch open the patient gets six digits and one link to the clinic’s own WhatsApp', async () => {
  await setSwitch(true);
  const booking = await (await book()).json();
  assert.match(booking.verification.code, /^\d{6}$/);
  assert.ok(booking.verification.whatsapp, 'a number to receive it');
  assert.ok(booking.verification.whatsapp.url.startsWith('https://wa.me/201000000001?text='));
  assert.ok(decodeURIComponent(booking.verification.whatsapp.url).includes(booking.verification.code));
  assert.ok(decodeURIComponent(booking.verification.whatsapp.url).includes(booking.publicReference));

  // Only the hash is stored: the digits are nowhere in the row.
  const row = await prisma.bookingCode.findUnique({ where: { bookingId: booking.id } });
  assert.ok(row.salt);
  assert.notEqual(row.codeHash, booking.verification.code);
  assert.equal(row.status, 'PENDING');

  const day = await dayReport(dayKey(new Date(Date.now() + 20 * 3600_000)));
  assert.equal(day.bookings.find((b) => b.id === booking.id).code.status, 'PENDING');
});

test('the desk types the digits: a wrong code is counted, the right one confirms, and confirming twice is not an error', async () => {
  await setSwitch(true);
  const booking = await (await book()).json();
  const wrongCode = booking.verification.code === '000000' ? '111111' : '000000';
  const wrong = await staff('POST', codePath(booking.id, 'verify-code'), { code: wrongCode });
  assert.equal(wrong.status, 400);
  assert.equal((await prisma.bookingCode.findUnique({ where: { bookingId: booking.id } })).attempts, 1);

  const right = await staff('POST', codePath(booking.id, 'verify-code'), { code: booking.verification.code });
  const rightText = await right.text();
  assert.equal(right.status, 201, rightText);
  assert.equal(JSON.parse(rightText).verified, true);

  const again = await staff('POST', codePath(booking.id, 'verify-code'), { code: booking.verification.code });
  assert.equal(again.status, 201);
  assert.equal((await again.json()).already, true);

  const day = await dayReport(dayKey(new Date(Date.now() + 20 * 3600_000)));
  assert.equal(day.bookings.find((b) => b.id === booking.id).code.status, 'VERIFIED');
});

test('the attempts ceiling locks the code instead of letting the desk guess all day', async () => {
  await setSwitch(true);
  const booking = await (await book()).json();
  const wrongCode = booking.verification.code === '123456' ? '654321' : '123456';
  const codes = [];
  for (let i = 0; i < 5; i++) codes.push((await staff('POST', codePath(booking.id, 'verify-code'), { code: wrongCode })).status);
  assert.deepEqual(codes, [400, 400, 400, 400, 400]);
  // The sixth try is refused even with the right digits: the code is locked, and the patient asks for a new one.
  const after = await staff('POST', codePath(booking.id, 'verify-code'), { code: booking.verification.code });
  assert.equal(after.status, 409);
});

test('a code past its time cannot be confirmed, and the patient can replace it from their own link', async () => {
  await setSwitch(true);
  const booking = await (await book()).json();
  await prisma.bookingCode.update({ where: { bookingId: booking.id }, data: { expiresAt: new Date(Date.now() - 60_000) } });
  // The patient comes back later, not one second after booking: the replacement is held back for a minute after the
  // last issue, which is the rule that keeps a clinic's WhatsApp from being filled with codes.
  await prisma.bookingEvent.updateMany({
    where: { bookingId: booking.id, eventType: 'BOOKING_CODE_ISSUED' },
    data: { createdAt: new Date(Date.now() - 2 * 60_000) },
  });

  const late = await staff('POST', codePath(booking.id, 'verify-code'), { code: booking.verification.code });
  assert.equal(late.status, 409);

  const fresh = await post('/bookings/manage/code', { publicReference: booking.publicReference, manageToken: booking.manageToken });
  const freshText = await fresh.text();
  assert.equal(fresh.status, 201, freshText);
  const replacement = JSON.parse(freshText);
  assert.match(replacement.code, /^\d{6}$/);
  assert.notEqual(replacement.code, booking.verification.code);

  // The old digits are dead, the new ones work, and the same number cannot ask again a second later.
  assert.equal((await staff('POST', codePath(booking.id, 'verify-code'), { code: booking.verification.code })).status, 400);
  assert.equal((await staff('POST', codePath(booking.id, 'verify-code'), { code: replacement.code })).status, 201);
  const tooSoon = await post('/bookings/manage/code', { publicReference: booking.publicReference, manageToken: booking.manageToken });
  assert.equal(tooSoon.status, 409);
});

test('the desk refuses: the booking is cancelled, the slot goes back, and the code says why', async () => {
  await setSwitch(true);
  const slot = await mkSlot();
  const booking = await (
    await post(
      '/bookings',
      {
        branchServiceId: ctx.service.id,
        mode: 'DIRECT',
        patientName: 'مريض مرفوض',
        patientPhone: phone(),
        slotId: slot.id,
        ...(await consentFor(API)),
      },
      { 'Idempotency-Key': randomUUID() + randomUUID() },
    )
  ).json();
  assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: slot.id } })).bookedCount, 1);

  const rejected = await staff('POST', codePath(booking.id, 'reject-code'), { reason: 'مفيش رسالة على واتساب' });
  assert.equal(rejected.status, 201, await rejected.text());
  const after = await prisma.booking.findUnique({ where: { id: booking.id } });
  assert.equal(after.status, 'CANCELLED');
  assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: slot.id } })).bookedCount, 0);
  const code = await prisma.bookingCode.findUnique({ where: { bookingId: booking.id } });
  assert.equal(code.status, 'REJECTED');
  assert.match(code.rejectionReason, /مفيش رسالة/);
});

test('with the switch closed again the desk cannot confirm a code, and a booking made then has none', async () => {
  await setSwitch(false);
  const booking = await (await book()).json();
  assert.equal('verification' in booking, false);
  const refused = await staff('POST', codePath(booking.id, 'verify-code'), { code: '123456' });
  assert.equal(refused.status, 409);
});

test('the panel reads and writes every word and number of the feature, and the audit log keeps each field', async () => {
  await setSwitch(true);
  const admin = await prisma.platformAdmin.create({
    data: { email: `bc-${tag()}@s.test`, displayName: 'المالك', passwordHash: await argon2.hash(PW), status: 'ACTIVE' },
  });
  const loginResponse = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: admin.email, password: PW }),
  });
  assert.ok(loginResponse.ok, 'admin login ' + loginResponse.status);
  const headers = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await loginResponse.json()).accessToken };
  const adminCall = (method, path, body) => fetch(API + path, { method, headers, body: body ? JSON.stringify(body) : undefined });

  const read = await (await adminCall('GET', '/platform-admin/manage/booking-codes')).json();
  assert.equal(read.isOpen, true);
  assert.equal(read.ttlMinutes, 10);
  assert.equal(read.maxAttempts, 5);
  assert.equal(read.messageIsDefault, true);
  assert.ok(read.placeholders.some((p) => p.key === '{code}'));
  assert.ok(read.stats && typeof read.stats.pendingNow === 'number');

  // A message without the code is refused: the desk could not match it to a booking.
  const refused = await adminCall('PATCH', '/platform-admin/manage/booking-codes', { messageTemplate: 'حجز {reference}' });
  assert.equal(refused.status, 400);

  const saved = await adminCall('PATCH', '/platform-admin/manage/booking-codes', {
    messageTemplate: 'كود {code} لحجز {reference} في {clinic}',
    ttlMinutes: 15,
    maxAttempts: 3,
    receivingPhone: '01099999999',
    reason: 'تجربة',
  });
  const savedText = await saved.text();
  assert.equal(saved.status, 200, savedText);
  const after = JSON.parse(savedText);
  assert.equal(after.changed, 4);
  assert.equal(after.ttlMinutes, 15);
  assert.equal(after.maxAttempts, 3);
  assert.equal(after.receivingPhone, '+201099999999');
  assert.equal(after.messageIsDefault, false);

  const audit = await prisma.auditLog.findMany({
    where: { action: 'BOOKING_CODE_SETTINGS_UPDATED' },
    orderBy: { createdAt: 'desc' },
    take: 4,
  });
  assert.equal(audit.length, 4);
  assert.ok(audit.every((row) => row.reason === 'تجربة'));

  const preview = await (
    await adminCall('POST', '/platform-admin/manage/booking-codes/preview', { messageTemplate: 'كود {code} لـ {name}' })
  ).json();
  assert.match(preview.message, /^كود \d{6} لـ /);

  // The new number and lifetime reach the next booking: the message goes to the panel's number, and the code lives 15 minutes.
  const booking = await (await book()).json();
  assert.ok(booking.verification.whatsapp.url.startsWith('https://wa.me/201099999999?text='));
  const minutes = Math.round((new Date(booking.verification.expiresAt).getTime() - Date.now()) / 60_000);
  assert.ok(minutes >= 14 && minutes <= 15, String(minutes));

  // Back to the shipped words, so the rest of the suite and the live site are not left on a test message.
  const reset = await adminCall('PATCH', '/platform-admin/manage/booking-codes', {
    messageTemplate: '',
    ttlMinutes: null,
    maxAttempts: null,
    receivingPhone: '',
  });
  assert.equal(reset.status, 200);
  const back = await reset.json();
  assert.equal(back.ttlMinutes, 10);
  assert.equal(back.maxAttempts, 5);
  assert.equal(back.receivingPhone, null);
});

test('a booking with no code, a confirmed code and a refused one all answer the desk sensibly', async () => {
  await setSwitch(false);
  const without = await (await book()).json();
  await setSwitch(true);
  const refusedNoCode = await staff('POST', codePath(without.id, 'verify-code'), { code: '123456' });
  assert.equal(refusedNoCode.status, 409);

  const booking = await (await book()).json();
  const verified = await staff('POST', codePath(booking.id, 'verify-code'), { code: booking.verification.code });
  assert.equal(verified.status, 201);
  // A code that is already confirmed cannot be replaced, and a booking that is already cancelled cannot be refused again.
  const replace = await post('/bookings/manage/code', { publicReference: booking.publicReference, manageToken: booking.manageToken });
  assert.equal(replace.status, 409);
  const rejected = await staff('POST', codePath(booking.id, 'reject-code'), {});
  assert.equal(rejected.status, 409);
});

test('the panel lists the codes still waiting, marks the ones that ran out, and drops a code once the desk answers', async () => {
  await setSwitch(true);
  const admin = await prisma.platformAdmin.create({
    data: { email: `bcw-${tag()}@s.test`, displayName: 'المالك', passwordHash: await argon2.hash(PW), status: 'ACTIVE' },
  });
  const loginResponse = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: admin.email, password: PW }),
  });
  assert.ok(loginResponse.ok, 'admin login ' + loginResponse.status);
  const headers = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await loginResponse.json()).accessToken };
  const readPanel = async () => (await fetch(API + '/platform-admin/manage/booking-codes', { headers })).json();
  const rowFor = (panel, reference) => (panel.awaiting ?? []).find((row) => row.reference === reference);

  const before = await readPanel();
  assert.ok(Array.isArray(before.awaiting), 'the panel carries a list, empty or not');

  // A fresh booking is waiting: the panel says who, on which booking, and how long is left — never the digits.
  const booking = await (await book()).json();
  const waiting = await readPanel();
  const row = rowFor(waiting, booking.publicReference);
  assert.ok(row, 'the waiting booking is listed');
  assert.equal(row.expired, false);
  assert.equal(row.attemptsLeft, 5);
  assert.equal(row.bookingStatus, 'CONFIRMED');
  assert.ok(new Date(row.expiresAt).getTime() > Date.now());
  assert.ok(!JSON.stringify(row).includes(booking.verification.code), 'the digits are never in the panel answer');

  // A code whose time has run out stays visible, marked expired, so the owner can see it instead of wondering.
  const stale = await (await book()).json();
  await prisma.bookingCode.update({
    where: { bookingId: stale.id },
    data: { expiresAt: new Date(Date.now() - 60_000) },
  });
  const withStale = rowFor(await readPanel(), stale.publicReference);
  assert.ok(withStale, 'an expired code is still listed for the owner');
  assert.equal(withStale.expired, true);

  // The desk answers, and the booking leaves the list: the panel only carries work that is still open.
  const verified = await staff('POST', codePath(booking.id, 'verify-code'), { code: booking.verification.code });
  assert.equal(verified.status, 201);
  assert.equal(rowFor(await readPanel(), booking.publicReference), undefined);

  // A booking the clinic cancelled is not waiting for anything, so it is not in the list either.
  const cancelled = await (await book()).json();
  await prisma.booking.update({ where: { id: cancelled.id }, data: { status: 'CANCELLED' } });
  assert.equal(rowFor(await readPanel(), cancelled.publicReference), undefined);
  await setSwitch(false);
});
