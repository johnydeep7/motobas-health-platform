// The patient record behind a booking: one record per phone, created on the first booking and reused by every later
// one, so the app's saved details and the clinic's lists describe one person and not a new row per visit.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { consentFor } from './helpers/consent.mjs';

const PORT = 4162;
const API = `http://127.0.0.1:${PORT}/api/v1`;
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const H = { 'content-type': 'application/json' };
let child; let direct; let request;
const phone = () => '+2012' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const hours = (h) => new Date(Date.now() + h * 3600_000);

const mkSlot = (capacity = 2, startH = 72) => prisma.availabilitySlot.create({ data: { branchServiceId: direct.id, slotKey: randomUUID(), startsAt: hours(startH), endsAt: hours(startH + 0.5), capacity } });
const book = async (body) => fetch(API + '/bookings', { method: 'POST', headers: { ...H, 'Idempotency-Key': randomUUID() + randomUUID() }, body: JSON.stringify({ ...body, ...(await consentFor(API)) }) });

before(async () => {
  child = spawn('node', ['dist/main.js'], {
    cwd: root,
    env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false' },
    stdio: 'ignore',
  });
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${randomUUID().slice(0, 6)}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'مطوبس' } });
  const org = await prisma.organization.create({ data: { name: `Patient Clinic ${randomUUID().slice(0, 6)}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({ data: { organizationId: org.id, villageId: village.id, name: 'Main', addressLine: 'شارع ١' } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف', category: 'CONSULTATION' } });
  direct = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT' } });
  request = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'REQUEST' } });
  for (let i = 0; i < 60; i++) {
    try { const r = await fetch(API + '/health'); if (r.status < 500) break; } catch { /* keep waiting */ }
    await new Promise((r) => setTimeout(r, 500));
  }
});

after(async () => { child?.kill(); await prisma.$disconnect(); });

test('the first booking from a number creates one patient record, and the booking points at it', async () => {
  const p = phone();
  const slot = await mkSlot();
  const res = await book({ branchServiceId: direct.id, mode: 'DIRECT', patientName: 'منى محمد', patientPhone: p, slotId: slot.id });
  assert.equal(res.status, 201, 'booking ' + res.status);
  const created = await res.json();
  const profiles = await prisma.patientProfile.findMany({ where: { phone: p } });
  assert.equal(profiles.length, 1);
  assert.equal(profiles[0].fullName, 'منى محمد');
  const booking = await prisma.booking.findUnique({ where: { id: created.id } });
  assert.equal(booking.patientProfileId, profiles[0].id);
  assert.equal(booking.patientPhoneSnapshot, p, 'the booking still carries its own snapshot');
});

test('a second booking from the same number reuses the record, and the record keeps the name it was made with', async () => {
  const p = phone();
  const first = await book({ branchServiceId: direct.id, mode: 'DIRECT', patientName: 'أحمد سعيد', patientPhone: p, slotId: (await mkSlot()).id });
  assert.equal(first.status, 201);
  const second = await book({ branchServiceId: direct.id, mode: 'DIRECT', patientName: 'سارة سعيد', patientPhone: p, slotId: (await mkSlot()).id });
  assert.equal(second.status, 201);
  const profiles = await prisma.patientProfile.findMany({ where: { phone: p } });
  assert.equal(profiles.length, 1, 'one person, one record');
  assert.equal(profiles[0].fullName, 'أحمد سعيد', 'the record is not rewritten by a family member booking from the same phone');
  const bookings = await prisma.booking.findMany({ where: { patientProfileId: profiles[0].id }, orderBy: { createdAt: 'asc' } });
  assert.equal(bookings.length, 2, 'both visits belong to the one record');
  assert.deepEqual(bookings.map((b) => b.patientNameSnapshot), ['أحمد سعيد', 'سارة سعيد'], 'each visit keeps the name it was booked under');
});

test('two bookings from one number at the same moment still leave one record', async () => {
  const p = phone();
  const slots = await Promise.all([mkSlot(1), mkSlot(1)]);
  const results = await Promise.all(slots.map((slot) => book({ branchServiceId: direct.id, mode: 'DIRECT', patientName: 'توأم', patientPhone: p, slotId: slot.id })));
  assert.deepEqual(results.map((r) => r.status), [201, 201], 'both slots are free, so both bookings are made');
  assert.equal(await prisma.patientProfile.count({ where: { phone: p } }), 1, 'the advisory lock keeps it to one record');
});

test('a request booking from the same number lands on the same record as a direct one', async () => {
  const p = phone();
  const direct1 = await book({ branchServiceId: direct.id, mode: 'DIRECT', patientName: 'نفس الشخص', patientPhone: p, slotId: (await mkSlot()).id });
  assert.equal(direct1.status, 201);
  const requested = await book({ branchServiceId: request.id, mode: 'REQUEST', patientName: 'نفس الشخص', patientPhone: p, preferredStartAt: hours(96).toISOString() });
  assert.equal(requested.status, 201, 'request booking ' + requested.status);
  const profiles = await prisma.patientProfile.findMany({ where: { phone: p } });
  assert.equal(profiles.length, 1);
  assert.equal(await prisma.booking.count({ where: { patientProfileId: profiles[0].id } }), 2);
});

test('a refused booking does not leave a patient record behind', async () => {
  const p = phone();
  const taken = await mkSlot(1);
  await book({ branchServiceId: direct.id, mode: 'DIRECT', patientName: 'الأول', patientPhone: p, slotId: taken.id });
  const refused = await book({ branchServiceId: direct.id, mode: 'DIRECT', patientName: 'التاني', patientPhone: p, slotId: taken.id });
  assert.equal(refused.status, 409, 'the slot is full');
  const profiles = await prisma.patientProfile.findMany({ where: { phone: p } });
  assert.equal(profiles.length, 1, 'only the booking that was made has a record');
  assert.equal(await prisma.booking.count({ where: { patientProfileId: profiles[0].id } }), 1);
});
