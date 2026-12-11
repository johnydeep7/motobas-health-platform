// Four fixes from the security review, each proved over HTTP: a stranger can no longer lock a clinic out of its own
// panel, the login and me responses cannot be cached, the 3 MB body parser only exists on the two real photo routes,
// and a requested booking date cannot sit years in the future.
// Needs PostgreSQL + `npm run build:api`.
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

const PORT = 4147; const API = `http://127.0.0.1:${PORT}/api/v1`; const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = randomUUID().slice(0, 8);
const PW = 'Correct-Horse-9';
let child; const ctx = {};

const J = { 'content-type': 'application/json' };
// Every attempt carries its own visitor address, the way the web proxy forwards one, so the per-address tiers can be
// told apart from the account-wide one.
const from = (address) => ({ ...J, 'x-forwarded-for': address });
const loginAs = (email, password, address) => fetch(API + '/auth/login', { method: 'POST', headers: from(address), body: JSON.stringify({ identifier: email, password }) });
const staff = (s, method, p, body) => fetch(API + p, { method, headers: { ...J, cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' }, body: body ? JSON.stringify(body) : undefined });
const session = async (email, password = PW, address = '198.51.100.200') => {
  const r = await loginAs(email, password, address);
  assert.equal(r.status, 201, 'login for ' + email + ' answered ' + r.status);
  const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]);
  return { cookie: cookies.join('; '), csrf: cookies.find((c) => c.startsWith('motobas_csrf='))?.split('=')[1] };
};
const days = (n) => new Date(Date.now() + n * 24 * 60 * 60 * 1000).toISOString();
// A real PNG header followed by padding: enough bytes to be a photo, and a signature the API checks.
const pngBase64 = (bytes) => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(bytes)]).toString('base64');

before(async () => {
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false', WEB_ORIGIN: ORIGIN }, stdio: 'ignore' });
  for (let i = 0; i < 60; i += 1) { try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف-${tag}`, category: 'CONSULTATION' } });
  const clinic = await prisma.organization.create({ data: { name: `Clinic ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({ data: { organizationId: clinic.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع 1' } });
  const svc = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'REQUEST', isActive: true } });
  const hash = await argon2.hash(PW);
  const owner = await prisma.user.create({ data: { email: `owner-${tag}@t.test`, displayName: 'owner', passwordHash: hash, status: 'ACTIVE' } });
  await prisma.organizationMembership.create({ data: { userId: owner.id, organizationId: clinic.id, branchId: null, role: 'OWNER', status: 'ACTIVE' } });
  Object.assign(ctx, { clinic, branch, svc, owner });
});
after(async () => { child?.kill(); await prisma.$disconnect(); });

test('a stranger cannot lock the clinic out of its own panel', async () => {
  const email = ctx.owner.email;
  // The pair tier: eight wrong passwords from one address refuse that address for this account.
  for (let i = 0; i < 8; i += 1) assert.equal((await loginAs(email, 'wrong-password-1', '198.51.100.7')).status, 401);
  const refused = await loginAs(email, 'wrong-password-1', '198.51.100.7');
  assert.equal(refused.status, 429, 'the ninth attempt from the same address is refused');
  assert.match((await refused.json()).message, /from this address/);

  // The point of the fix: the owner's own address is untouched, so the right password still works.
  const owner = await loginAs(email, PW, '198.51.100.8');
  assert.equal(owner.status, 201, 'the clinic can still sign in from anywhere else while an attacker hammers it');

  // The account tier never refuses: many failures spread over many addresses only slow the next attempt down.
  for (let i = 0; i < 12; i += 1) assert.equal((await loginAs(email, 'wrong-password-2', `198.51.100.${20 + i}`)).status, 401);
  const slowed = await loginAs(email, PW, '198.51.100.99');
  assert.equal(slowed.status, 201, 'a distributed attack cannot lock the account either');
});

test('login and me cannot be cached', async () => {
  const r = await loginAs(ctx.owner.email, PW, '198.51.100.150');
  assert.equal(r.status, 201);
  assert.match(r.headers.get('cache-control') ?? '', /no-store/, 'the body carries the CSRF token, so nothing may keep it');
  const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const me = await fetch(API + '/auth/me', { headers: { cookie: cookies } });
  assert.equal(me.status, 200);
  assert.match(me.headers.get('cache-control') ?? '', /no-store/);
});

test('the large body parser exists only on the two photo routes', async () => {
  const big = JSON.stringify({ data: 'x'.repeat(2_000_000), mimeType: 'image/png' });
  const fake = await fetch(API + '/anything/photos', { method: 'POST', headers: J, body: big });
  assert.equal(fake.status, 413, 'a path that only looks like a photo route no longer buys a 3 MB buffer');
  const bookingTooBig = await fetch(API + '/bookings', { method: 'POST', headers: from('198.51.100.170'), body: big });
  assert.equal(bookingTooBig.status, 413, 'and an oversized body is a 413 everywhere, not a bare 500');
  assert.match((await bookingTooBig.json()).message, /too large/);

  // The real route shape still gets the larger parser, which is what it is for: the request reaches the guard.
  const real = await fetch(API + `/organizations/${randomUUID()}/branches/${randomUUID()}/photos`, { method: 'POST', headers: J, body: big });
  assert.equal(real.status, 401, 'the route itself keeps its bigger limit and answers on authentication');

  // And a photo of a few hundred kilobytes still uploads, which the default 100 kB parser would refuse.
  const s = await session(ctx.owner.email, PW, '198.51.100.151');
  const up = await staff(s, 'POST', `/organizations/${ctx.clinic.id}/branches/${ctx.branch.id}/photos`, { data: pngBase64(300 * 1024), mimeType: 'image/png', width: 800, height: 600 });
  assert.equal(up.status, 201);
  const photo = await up.json();
  assert.ok(photo.byteSize > 200_000, 'the whole photo arrived');
});

test('a requested date years away is refused, a date next month is not', async () => {
  const book = async (preferredStartAt, address) => fetch(API + '/bookings', {
    method: 'POST',
    headers: from(address),
    body: JSON.stringify({ branchServiceId: ctx.svc.id, mode: 'REQUEST', patientName: 'مريض تجربة', patientPhone: '01000000777', preferredStartAt, ...(await consentFor(API)) }),
  });

  const far = await book(days(365 * 5), '198.51.100.160');
  assert.equal(far.status, 400);
  assert.match((await far.json()).message, /within 60 days/);

  const soon = await book(days(30), '198.51.100.161');
  assert.equal(soon.status, 201, 'a request a month out is still a request');
  const booking = await soon.json();
  assert.equal(booking.status, 'PENDING');
  assert.match(booking.publicReference, /^MTB-/);
});
