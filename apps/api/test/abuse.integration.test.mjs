// Bot protection on the public booking form: the silent challenge, the three tiers it sorts callers into, and the
// per-service hourly ceiling that no address rotation gets around.
// Needs PostgreSQL with migrations applied, and `npm run build:api`.
// Run: DATABASE_URL=... node --test apps/api/test/abuse.integration.test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { consentFor } from './helpers/consent.mjs';

const PORT = 4119;
const API = `http://127.0.0.1:${PORT}/api/v1`;
const SERVICE_CEILING = 20; // high enough that the other tests never touch it, low enough to exercise it
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child; const ctx = {};
const J = { 'content-type': 'application/json' };
const phone = () => '+2011' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const hours = (h) => new Date(Date.now() + h * 3600_000);
const key = () => randomUUID() + randomUUID();

/** Solves a challenge the way the booking page does. */
const solve = (token, difficulty) => {
  for (let nonce = 0; ; nonce += 1) {
    const digest = createHash('sha256').update(`${token}.${nonce}`).digest();
    const whole = difficulty >> 3;
    const rest = difficulty & 7;
    let ok = true;
    for (let i = 0; i < whole; i += 1) if (digest[i] !== 0) { ok = false; break; }
    if (ok && rest !== 0 && (digest[whole] >> (8 - rest)) !== 0) ok = false;
    if (ok) return String(nonce);
  }
};
const challenge = async () => (await fetch(API + '/bookings/challenge')).json();
const answered = async () => { const c = await challenge(); return { 'x-motobas-challenge': c.token, 'x-motobas-solution': solve(c.token, c.difficulty) }; };
const mkSlot = (serviceId, capacity = 1, startH = 48) => prisma.availabilitySlot.create({ data: { branchServiceId: serviceId, slotKey: randomUUID(), startsAt: hours(startH), endsAt: hours(startH + 0.5), capacity } });
const book = async (serviceId, slotId, extra = {}) => fetch(API + '/bookings', {
  method: 'POST',
  headers: { ...J, 'Idempotency-Key': key(), ...extra },
  body: JSON.stringify({ branchServiceId: serviceId, mode: 'DIRECT', patientName: 'Test Patient', patientPhone: phone(), slotId, ...(await consentFor(API)) }),
});

before(async () => {
  child = spawn('node', ['dist/main.js'], {
    cwd: root,
    env: {
      ...process.env,
      API_PORT: String(PORT),
      DISABLE_BOOKING_EXPIRY_JOB: 'true',
      DISABLE_OUTBOX_DISPATCHER: 'true',
      OTP_REQUIRED: 'false',
      RATE_LIMIT_MULTIPLIER: '1', // the limits have to bite here, unlike the other suites
      BOOKINGS_PER_SERVICE_PER_HOUR: String(SERVICE_CEILING),
      CHALLENGE_SECRET: 'test-challenge-secret-0123456789',
    },
    stdio: 'inherit',
  });
  const gov = await prisma.governorate.create({ data: { nameAr: 'كفر الشيخ' } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'مطوبس' } });
  const org = await prisma.organization.create({ data: { name: 'Abuse Clinic', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({ data: { organizationId: org.id, villageId: village.id, name: 'Main', addressLine: 'x' } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف', category: 'CONSULTATION' } });
  ctx.main = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT' } });
  ctx.ceiling = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT' } });
  for (let i = 0; i < 40; i += 1) {
    try { const r = await fetch(API + '/health'); if (r.status < 500) break; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 500));
  }
});
after(async () => { child?.kill(); await prisma.$disconnect(); });

test('the challenge endpoint hands out a signed, short-lived puzzle', async () => {
  const c = await challenge();
  assert.match(c.token, /^v1\.\d+\.\d+\.[\w-]+\.[\w-]+$/);
  assert.ok(c.difficulty >= 1 && c.difficulty <= 30);
  assert.ok(c.expiresInMs > 0 && c.expiresInMs <= 300_000);
  assert.notEqual((await challenge()).token, c.token, 'every challenge is distinct');
});

test('a script that books in a loop is refused, and a solved challenge lifts the ceiling', async () => {
  const slot = await mkSlot(ctx.main.id, 60);
  // No challenge at all: the shape of a script hammering the endpoint.
  const codes = [];
  for (let i = 0; i < 9; i += 1) {
    const r = await book(ctx.main.id, slot.id);
    codes.push(r.status);
    if (r.status === 429) {
      const body = await r.json();
      assert.equal(body.statusCode, 429);
      assert.ok(body.retryAfterSeconds > 0);
      assert.ok(body.messageAr.length > 0);
    }
  }
  assert.deepEqual(codes.slice(0, 8), Array(8).fill(201), `first eight book: ${codes.join()}`);
  assert.equal(codes[8], 429, `the ninth is refused: ${codes.join()}`);

  // The same address, this time answering the challenge the page answers: it books again.
  const answer = await answered();
  const lifted = await book(ctx.main.id, slot.id, answer);
  assert.equal(lifted.status, 201);
  const created = await lifted.json();
  const audit = await prisma.auditLog.findFirst({ where: { entityId: created.id, action: 'BOOKING_CREATED' } });
  assert.equal(audit.metadata.clientTier, 'VERIFIED');

  // That answer is spent: presenting it again is a plain attempt, and plain attempts are exhausted.
  const replay = await book(ctx.main.id, slot.id, answer);
  assert.equal(replay.status, 429);
});

test('an unsolved or forged challenge is not an error: it books on the tighter limits', async () => {
  const slot = await mkSlot(ctx.main.id, 10);
  const c = await challenge();
  const wrong = await book(ctx.main.id, slot.id, { 'x-motobas-challenge': c.token, 'x-motobas-solution': '0' });
  // Either it books as a plain attempt (tier PLAIN) or the plain ceiling is already spent; never a 4xx about the challenge.
  assert.ok([201, 429].includes(wrong.status), `unexpected ${wrong.status}`);
  if (wrong.status === 201) {
    const created = await wrong.json();
    const audit = await prisma.auditLog.findFirst({ where: { entityId: created.id, action: 'BOOKING_CREATED' } });
    assert.equal(audit.metadata.clientTier, 'PLAIN');
  }
  const forged = await book(ctx.main.id, slot.id, { 'x-motobas-challenge': 'v1.1.16.abc.deadbeef', 'x-motobas-solution': '1' });
  assert.ok([201, 429].includes(forged.status), `unexpected ${forged.status}`);
});

test('a request shaped like the patient app still books, without any challenge', async () => {
  const slot = await mkSlot(ctx.main.id, 10);
  const byUserAgent = await book(ctx.main.id, slot.id, { 'user-agent': 'okhttp/4.12.0' });
  assert.equal(byUserAgent.status, 201, 'the shipped APK identifies itself by its HTTP stack');
  const created = await byUserAgent.json();
  const audit = await prisma.auditLog.findFirst({ where: { entityId: created.id, action: 'BOOKING_CREATED' } });
  assert.equal(audit.metadata.clientTier, 'APP');

  const byHeader = await book(ctx.main.id, slot.id, { 'x-client-type': 'mobile' });
  assert.equal(byHeader.status, 201, 'X-Client-Type: mobile is the marker the app already sends at login');
});

test('one service cannot take more than its hourly ceiling of created bookings, whatever the caller proves', async () => {
  const slot = await mkSlot(ctx.ceiling.id, 60);
  for (let i = 0; i < SERVICE_CEILING; i += 1) {
    const r = await book(ctx.ceiling.id, slot.id, await answered());
    assert.equal(r.status, 201, `booking ${i + 1} of the ceiling`);
  }
  // A brand new challenge and a fresh address: the ceiling counts created bookings, not callers.
  const over = await fetch(API + '/bookings', {
    method: 'POST',
    headers: { ...J, 'Idempotency-Key': key(), 'x-forwarded-for': '198.51.100.200', ...(await answered()) },
    body: JSON.stringify({ branchServiceId: ctx.ceiling.id, mode: 'DIRECT', patientName: 'Test Patient', patientPhone: phone(), slotId: slot.id, ...(await consentFor(API)) }),
  });
  assert.equal(over.status, 429);
  const body = await over.json();
  assert.match(body.messageAr, /حجوزات كتير/);
  assert.equal(await prisma.booking.count({ where: { branchServiceId: ctx.ceiling.id } }), SERVICE_CEILING, 'nothing was created over the ceiling');
});

test('a challenge that has already expired is treated as no challenge, not as an error', async () => {
  const { issueChallenge, verifyChallenge } = await import(path.join(root, 'dist/booking/booking-challenge.js'));
  const expired = issueChallenge(Date.now() - 10 * 60_000);
  const answer = solve(expired.token, expired.difficulty);
  const check = verifyChallenge(expired.token, answer);
  assert.equal(check.ok, false);
  assert.equal(check.reason, 'expired');
});
