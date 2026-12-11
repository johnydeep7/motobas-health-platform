// Integration tests (need PostgreSQL with migrations applied, and `npm run build:api`).
// Run: DATABASE_URL=... node --test apps/api/test/booking.integration.test.mjs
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

const PORT = 4111;
const API = `http://127.0.0.1:${PORT}/api/v1`;
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child; let svc; let dispatcher; let sent = []; let services = {};
const H = { 'content-type': 'application/json' };
const post = (p, body, extra = {}) => fetch(API + p, { method: 'POST', headers: { ...H, ...extra }, body: JSON.stringify(body) });
const phone = () => '+2010' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const hours = (h) => new Date(Date.now() + h * 3600_000);

before(async () => {
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false' }, stdio: 'inherit' });
  const gov = await prisma.governorate.create({ data: { nameAr: 'كفر الشيخ' } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'مطوبس' } });
  const org = await prisma.organization.create({ data: { name: 'Test Clinic', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({ data: { organizationId: org.id, villageId: village.id, name: 'Main', addressLine: 'x' } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف', category: 'CONSULTATION' } });
  for (const mode of ['DIRECT', 'REQUEST']) services[mode] = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: mode } });
  for (let i = 0; i < 40; i++) { /* wait for server */
    try { const r = await fetch(API + '/health'); if (r.status < 500) break; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  const { BookingService } = await import(path.join(root, 'dist/booking/booking.service.js'));
  const { PrismaService } = await import(path.join(root, 'dist/prisma/prisma.service.js'));
  const { OtpService } = await import(path.join(root, 'dist/messaging/otp.service.js'));
  const { MessagingProvider } = await import(path.join(root, 'dist/messaging/messaging.provider.js'));
  const { OutboxDispatcher } = await import(path.join(root, 'dist/messaging/outbox.dispatcher.js'));
  const { StaffInboxService } = await import(path.join(root, 'dist/inbox/staff-inbox.service.js'));
  const { PushProvider } = await import(path.join(root, "dist/messaging/push.provider.js"));
  const ps = new PrismaService(); const prov = new MessagingProvider();
  sent = []; prov.send = async (m) => { sent.push(m); };
  svc = new BookingService(ps, new OtpService(ps, prov));
  dispatcher = new OutboxDispatcher(ps, prov, new PushProvider(), undefined, new StaffInboxService(ps));
});
after(async () => { child?.kill(); await prisma.$disconnect(); });

const mkSlot = (capacity = 1, startH = 48) => prisma.availabilitySlot.create({ data: { branchServiceId: services.DIRECT.id, slotKey: randomUUID(), startsAt: hours(startH), endsAt: hours(startH + 0.5), capacity } });
const book = async (slotId, p = phone(), key = randomUUID() + randomUUID()) => post('/bookings', { branchServiceId: services.DIRECT.id, mode: 'DIRECT', patientName: 'Test Patient', patientPhone: p, slotId, ...(await consentFor(API)) }, { 'Idempotency-Key': key });

test('direct booking confirms and returns one-time token', async () => {
  const slot = await mkSlot();
  const r = await book(slot.id);
  assert.equal(r.status, 201);
  const b = await r.json();
  assert.equal(b.status, 'CONFIRMED'); assert.ok(b.manageToken);
});

test('concurrent bookings of a capacity-1 slot: exactly one wins', async () => {
  const slot = await mkSlot(1);
  const res = await Promise.all(Array.from({ length: 8 }, () => book(slot.id)));
  const codes = res.map((r) => r.status).sort();
  assert.equal(codes.filter((c) => c === 201).length, 1, codes.join());
  assert.equal(codes.filter((c) => c === 409).length, 7, codes.join());
  assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: slot.id } })).bookedCount, 1);
});

test('idempotency replay returns same booking, no extra slot use', async () => {
  const slot = await mkSlot(2); const p = phone(); const key = 'k'.repeat(20);
  const a = await (await book(slot.id, p, key)).json(); const b = await (await book(slot.id, p, key)).json();
  assert.equal(a.id, b.id); assert.equal(b.replayed, true);
  assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: slot.id } })).bookedCount, 1);
});

test('manage token lasts until 7 days after a far-future appointment', async () => {
  const slot = await mkSlot(1, 24 * 20);
  const b = await (await book(slot.id)).json();
  const exp = new Date(b.manageTokenExpiresAt).getTime();
  assert.ok(exp >= slot.startsAt.getTime() + 6.9 * 86400_000, 'token must outlive the appointment');
});

test('public cancel frees slot; wrong token rejected', async () => {
  const slot = await mkSlot(1);
  const b = await (await book(slot.id)).json();
  assert.equal((await post('/bookings/manage/cancel', { publicReference: b.publicReference, manageToken: 'x'.repeat(40) })).status, 401);
  assert.equal((await post('/bookings/manage/cancel', { publicReference: b.publicReference, manageToken: b.manageToken })).status, 201);
  assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: slot.id } })).bookedCount, 0);
  assert.equal((await post('/bookings/manage/cancel', { publicReference: b.publicReference, manageToken: b.manageToken })).status, 409);
});

test('per-phone active booking limit stops slot hoarding', async () => {
  const p = phone(); const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await book((await mkSlot()).id, p)).status);
  assert.deepEqual(codes, [201, 201, 201, 201, 201, 429, 429]);
});

test('request booking gets expiry; stale pending expires, fresh stays', async () => {
  const mk = async () => (await post('/bookings', { branchServiceId: services.REQUEST.id, mode: 'REQUEST', patientName: 'Req Patient', patientPhone: phone(), preferredStartAt: hours(72).toISOString(), ...(await consentFor(API)) }, { 'Idempotency-Key': randomUUID() + randomUUID() })).json();
  const a = await mk(); const b = await mk();
  const rowA = await prisma.booking.findUnique({ where: { publicReference: a.publicReference } });
  assert.ok(rowA.expiresAt);
  await prisma.booking.update({ where: { id: rowA.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  assert.ok((await svc.expireStalePending()) >= 1);
  assert.equal((await prisma.booking.findUnique({ where: { id: rowA.id } })).status, 'EXPIRED');
  assert.equal((await prisma.booking.findUnique({ where: { publicReference: b.publicReference } })).status, 'PENDING');
});

test('wrong mode for service is rejected', async () => {
  const r = await post('/bookings', { branchServiceId: services.REQUEST.id, mode: 'DIRECT', patientName: 'X Y', patientPhone: phone(), slotId: randomUUID(), ...(await consentFor(API)) }, { 'Idempotency-Key': randomUUID() + randomUUID() });
  assert.ok([400, 409].includes(r.status));
});

test('outbox dispatcher sends booking confirmation once and marks processed', async () => {
  const slot = await mkSlot(); const p = phone();
  const b = await (await book(slot.id, p)).json();
  sent.length = 0;
  await dispatcher.dispatchBatch(500);
  const mine = sent.filter((m) => m.to === p);
  assert.equal(mine.length, 1); assert.ok(mine[0].text.includes(b.publicReference));
  sent.length = 0; await dispatcher.dispatchBatch(500);
  assert.equal(sent.filter((m) => m.to === p).length, 0);
});

test('OTP flow: required, wrong code rejected, token single-use, resend gap enforced', async () => {
  const PORT2 = 4112; const api2 = `http://127.0.0.1:${PORT2}/api/v1`;
  let out = '';
  const c2 = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT2), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'true', MESSAGING_PROVIDER: 'console' } });
  c2.stdout.on('data', (d) => { out += d; }); c2.stderr.on('data', (d) => { out += d; });
  try {
    for (let i = 0; i < 40; i++) { try { await fetch(api2 + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
    const p = phone(); const slot = await mkSlot(3);
    const call = (u, body, h = {}) => fetch(api2 + u, { method: 'POST', headers: { ...H, ...h }, body: JSON.stringify(body) });
    const mkBook = async (tok) => call('/bookings', { branchServiceId: services.DIRECT.id, mode: 'DIRECT', patientName: 'Otp Patient', patientPhone: p, slotId: slot.id, verificationToken: tok, ...(await consentFor(API)) }, { 'Idempotency-Key': randomUUID() + randomUUID() });
    assert.equal((await mkBook(undefined)).status, 400, 'booking without verification must be refused');
    assert.equal((await call('/bookings/otp/request', { phone: p })).status, 201);
    assert.equal((await call('/bookings/otp/request', { phone: p })).status, 429, 'resend gap');
    await new Promise((r) => setTimeout(r, 300));
    const code = /to=\S+ .*?(\d{6})/.exec(out)?.[1]; assert.ok(code, 'code logged by console provider');
    const wrong = code === '000000' ? '111111' : '000000';
    assert.equal((await call('/bookings/otp/verify', { phone: p, code: wrong })).status, 401);
    const v = await call('/bookings/otp/verify', { phone: p, code }); assert.equal(v.status, 201);
    const { verificationToken } = await v.json();
    assert.equal((await mkBook('x'.repeat(43))).status, 401, 'wrong token');
    assert.equal((await mkBook(verificationToken)).status, 201);
    assert.equal((await mkBook(verificationToken)).status, 401, 'token is single use');
  } finally { c2.kill(); }
});
