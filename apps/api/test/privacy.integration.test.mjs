// The right to erasure, on both sides of the platform:
//   1. a patient with no account wipes their name and number off a booking using the management token they already have,
//   2. a staff member deletes their own account, and is refused when that would leave a clinic without an owner.
// Needs PostgreSQL with migrations applied, and `npm run build:api`.
// Run: DATABASE_URL=... node --test apps/api/test/privacy.integration.test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import argon2 from 'argon2';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { consentFor } from './helpers/consent.mjs';

const PORT = 4121;
const API = `http://127.0.0.1:${PORT}/api/v1`;
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const H = { 'content-type': 'application/json' };
let child; const ctx = {};
const phone = () => '+2012' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const hours = (h) => new Date(Date.now() + h * 3600_000);
const key = () => randomUUID() + randomUUID();
const post = (p, body, extra = {}) => fetch(API + p, { method: 'POST', headers: { ...H, ...extra }, body: JSON.stringify(body) });
const get = (p, bearer) => fetch(API + p, { headers: bearer ? { authorization: `Bearer ${bearer}` } : {} });
const del = (p, bearer) => fetch(API + p, { method: 'DELETE', headers: bearer ? { authorization: `Bearer ${bearer}` } : {} });

before(async () => {
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false' }, stdio: 'inherit' });
  for (let i = 0; i < 40; i += 1) {
    try { const r = await fetch(API + '/health'); if (r.status < 500) break; } catch { /* server still starting */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  const gov = await prisma.governorate.create({ data: { nameAr: 'كفر الشيخ' } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'مطوبس' } });
  ctx.villageId = village.id;
  ctx.org = await prisma.organization.create({ data: { name: 'Privacy Clinic', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  ctx.branch = await prisma.branch.create({ data: { organizationId: ctx.org.id, villageId: village.id, name: 'Main', addressLine: 'x' } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف', category: 'CONSULTATION' } });
  ctx.service = await prisma.branchService.create({ data: { branchId: ctx.branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT' } });
});
after(async () => { child?.kill(); await prisma.$disconnect(); });

const mkSlot = async (startH = 48) => prisma.availabilitySlot.create({ data: { branchServiceId: ctx.service.id, slotKey: randomUUID(), startsAt: hours(startH), endsAt: hours(startH + 0.5), capacity: 1 } });
const book = async (p = phone(), name = 'Test Patient') => {
  const slot = await mkSlot();
  const r = await post('/bookings', { branchServiceId: ctx.service.id, mode: 'DIRECT', patientName: name, patientPhone: p, slotId: slot.id, ...(await consentFor(API)) }, { 'Idempotency-Key': key() });
  assert.equal(r.status, 201);
  return { ...(await r.json()), phone: p, name };
};
const erase = (b, token = b.manageToken) => post('/bookings/manage/erase', { publicReference: b.publicReference, manageToken: token });

// ---------- the patient ----------

test('erasing needs the management token and leaves the appointment in place', async () => {
  const b = await book();
  assert.equal((await erase(b, 'x'.repeat(40))).status, 401, 'a wrong token must not erase anything');
  const before = await prisma.booking.findUnique({ where: { publicReference: b.publicReference } });
  assert.equal(before.patientNameSnapshot, 'Test Patient', 'nothing changes on a refused call');

  const r = await erase(b);
  assert.equal(r.status, 201);
  const body = await r.json();
  assert.equal(body.erased, true);
  assert.equal(body.alreadyErased, false);

  const row = await prisma.booking.findUnique({ where: { publicReference: b.publicReference } });
  assert.equal(row.patientNameSnapshot, 'محذوف');
  assert.notEqual(row.patientPhoneSnapshot, b.phone, 'the number is gone');
  assert.match(row.patientPhoneSnapshot, /^X[0-9a-f]{12}$/, 'a placeholder that is not a phone number');
  assert.equal(row.status, before.status, 'the appointment itself is untouched');
  assert.equal(row.confirmedStartAt?.getTime(), before.confirmedStartAt?.getTime(), 'the time is untouched');
  assert.equal(row.publicReference, before.publicReference, 'the clinic can still find it by reference');
  assert.ok(row.slotId, 'the slot is still held, so the clinic still expects someone');
});

test('the patient profile and every message surface lose the name and the number', async () => {
  const b = await book();
  const row = await prisma.booking.findUnique({ where: { publicReference: b.publicReference } });
  const profile = await prisma.patientProfile.create({ data: { fullName: 'Test Patient', phone: b.phone } });
  await prisma.booking.update({ where: { id: row.id }, data: { patientProfileId: profile.id } });
  const note = await prisma.staffNotification.create({ data: {
    organizationId: ctx.org.id, branchId: ctx.branch.id, bookingId: row.id, type: 'BOOKING_CREATED', eventKey: `test:${row.id}`,
    data: { bookingId: row.id, patientName: 'Test Patient', publicReference: row.publicReference, serviceName: 'كشف', when: null },
  } });
  await prisma.notificationLog.create({ data: { bookingId: row.id, channel: 'WHATSAPP', eventType: 'BOOKING_CREATED', destinationMasked: '*******' + b.phone.slice(-3) } });
  await prisma.consentRecord.create({ data: { phone: b.phone, purpose: 'SERVICE_MESSAGES', channel: 'WHATSAPP', state: 'GRANTED', policyVersion: '1', source: 'APP' } });

  assert.equal((await erase(b)).status, 201);

  assert.equal(await prisma.patientProfile.count({ where: { id: profile.id } }), 0, 'the patient profile is deleted');
  const scrubbed = await prisma.staffNotification.findUnique({ where: { id: note.id } });
  assert.equal(scrubbed.data.patientName, 'محذوف', 'the clinic bell keeps the item without the name');
  assert.equal(scrubbed.data.publicReference, row.publicReference, 'the rest of the item is intact');
  const log = await prisma.notificationLog.findFirst({ where: { bookingId: row.id } });
  assert.equal(log.destinationMasked, '—');
  assert.equal(await prisma.consentRecord.count({ where: { phone: b.phone } }), 0, 'consent rows for that number go too');
});

test('a queued reminder cannot go out after the number is gone', async () => {
  const b = await book();
  const row = await prisma.booking.findUnique({ where: { publicReference: b.publicReference } });
  assert.ok(await prisma.notificationOutbox.count({ where: { aggregateId: row.id, processedAt: null } }) > 0, 'a confirmation is queued at booking time');
  assert.equal((await erase(b)).status, 201);
  assert.equal(await prisma.notificationOutbox.count({ where: { aggregateId: row.id, processedAt: null } }), 0, 'the queue is cleared');

  const { isDeliverablePhone } = await import(path.join(root, 'dist/booking/phone.js'));
  assert.equal(isDeliverablePhone(row.patientPhoneSnapshot), true, 'the real number was deliverable');
  const after = await prisma.booking.findUnique({ where: { publicReference: b.publicReference } });
  assert.equal(isDeliverablePhone(after.patientPhoneSnapshot), false, 'the placeholder is never messaged');
});

test('erasing twice is safe and says so', async () => {
  const b = await book();
  assert.equal((await erase(b)).status, 201);
  const second = await erase(b);
  assert.equal(second.status, 201);
  assert.equal((await second.json()).alreadyErased, true);
});

test('one patient erasing does not touch another booking', async () => {
  const mine = await book();
  const other = await book();
  assert.equal((await erase(mine)).status, 201);
  const row = await prisma.booking.findUnique({ where: { publicReference: other.publicReference } });
  assert.equal(row.patientNameSnapshot, 'Test Patient');
  assert.equal(row.patientPhoneSnapshot, other.phone);
});

// ---------- the staff member ----------

async function staffUser(role, orgId, password = 'Passw0rd!12345') {
  const user = await prisma.user.create({ data: { email: `staff-${randomUUID()}@example.test`, displayName: 'Staff Member', status: 'ACTIVE', passwordHash: await argon2.hash(password) } });
  await prisma.organizationMembership.create({ data: { userId: user.id, organizationId: orgId, role, status: 'ACTIVE' } });
  const login = await post('/auth/login', { identifier: user.email, password }, { 'X-Client-Type': 'mobile' });
  assert.equal(login.status, 201);
  return { user, token: (await login.json()).accessToken };
}

test('a sole owner with a live booking is refused, in words the app can show', async () => {
  const live = await book(); // CONFIRMED, two days out, in this clinic
  const owner = await staffUser('OWNER', ctx.org.id);

  const impact = await get('/auth/account/deletion-impact', owner.token);
  assert.equal(impact.status, 200);
  const body = await impact.json();
  assert.equal(body.canDelete, false);
  assert.equal(body.blockers[0].code, 'SOLE_OWNER_WITH_LIVE_BOOKINGS');
  assert.match(body.blockers[0].message, /مالك/);
  assert.match(body.blockers[0].message, /حجز/);

  const refused = await del('/auth/account', owner.token);
  assert.equal(refused.status, 409);
  const reason = await refused.json();
  assert.equal(reason.code, 'SOLE_OWNER_WITH_LIVE_BOOKINGS');
  assert.ok(reason.message.length > 20, 'the app shows this sentence to the person');
  assert.equal(await prisma.user.count({ where: { id: owner.user.id } }), 1, 'nothing was deleted');
  assert.equal((await prisma.booking.findUnique({ where: { publicReference: live.publicReference } })).status, 'CONFIRMED', 'the live booking is untouched');
});

test('once the clinic has a second owner the account can go, and everything that identifies it goes with it', async () => {
  const owner = await staffUser('OWNER', ctx.org.id);
  const coOwner = await staffUser('OWNER', ctx.org.id);
  assert.ok(coOwner.token);

  const impact = await (await get('/auth/account/deletion-impact', owner.token)).json();
  assert.equal(impact.canDelete, true, 'a second owner means the clinic is never orphaned');

  const done = await del('/auth/account', owner.token);
  assert.equal(done.status, 200);
  assert.equal((await done.json()).deleted, true);

  assert.equal(await prisma.user.count({ where: { id: owner.user.id } }), 0, 'the user is gone');
  assert.equal(await prisma.organizationMembership.count({ where: { userId: owner.user.id } }), 0, 'the membership is gone');
  assert.equal(await prisma.authSession.count({ where: { userId: owner.user.id } }), 0, 'the sessions are gone');
  assert.equal(await prisma.refreshToken.count({ where: { userId: owner.user.id } }), 0, 'the refresh tokens are gone');
  assert.equal((await get('/auth/account/deletion-impact', owner.token)).status, 401, 'the old token stops working');

  const audit = await prisma.auditLog.findFirst({ where: { entityType: 'USER', entityId: owner.user.id, action: 'USER_ACCOUNT_DELETED' } });
  assert.ok(audit, 'the clinic can still see that an account was deleted');
  assert.equal(audit.actorUserId, null, 'the audit row holds no link to a person');
  assert.equal(JSON.stringify(audit.metadata).includes('@example.test'), false, 'and no email in it');
});

test('staff who are not owners delete straight away', async () => {
  const reception = await staffUser('RECEPTION', ctx.org.id);
  const impact = await (await get('/auth/account/deletion-impact', reception.token)).json();
  assert.equal(impact.canDelete, true);
  assert.equal((await del('/auth/account', reception.token)).status, 200);
  assert.equal(await prisma.user.count({ where: { id: reception.user.id } }), 0);
});

test('a doctor account goes without taking the doctor profile or the clinic bookings with it', async () => {
  const doctor = await staffUser('DOCTOR', ctx.org.id);
  const profile = await prisma.doctorProfile.create({ data: { userId: doctor.user.id, fullName: 'Dr Test', verification: 'VERIFIED' } });
  assert.equal((await del('/auth/account', doctor.token)).status, 200);
  const kept = await prisma.doctorProfile.findUnique({ where: { id: profile.id } });
  assert.ok(kept, 'the doctor profile stays with the clinic');
  assert.equal(kept.userId, null, 'it is simply no longer tied to a login');
});

test('deleting an account needs a session', async () => {
  assert.equal((await del('/auth/account')).status, 401);
  assert.equal((await get('/auth/account/deletion-impact')).status, 401);
});
