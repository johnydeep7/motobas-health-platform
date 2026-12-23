// «أنا صاحب المكان»: a name and a phone number make a request the owner decides, and nothing else.
//
// What this suite proves, against a real database and a running API:
//   - a claim lands as a pending row with the name and phone, no account and no organisation;
//   - one place holds one open claim at a time, so the queue does not fill with the same place;
//   - a wrong number is refused, and a place that is not public is not claimable;
//   - the owner's decision is recorded with who made it, and a decided claim cannot be decided again;
//   - the queue the owner already reads shows it.
// Needs PostgreSQL + `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { createHash, randomUUID } from 'node:crypto';
import { hashIp } from '../dist/common/security-events.js';
import * as argon2 from 'argon2';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `dc${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-18';
const ctx = {};

const call = (H, method, p, body) => fetch(API + p, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
const claim = (listingId, body) => call(J, 'POST', `/directory/listings/${listingId}/claim`, body);

before(async () => {
  ({ api: API } = await startApi({ env: { DISABLE_AUTOMATION_JOBS: 'true', PUBLIC_DIRECTORY_ENABLED: 'true' } }));
  await prisma.platformAdmin.create({
    data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const login = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(login.ok, 'admin login ' + login.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await login.json()).accessToken };
  const add = (suffix, data = {}) =>
    prisma.directoryListing.create({
      data: {
        key: `${tag}-${suffix}`,
        kind: 'PHARMACY',
        nameAr: `صيدلية ${suffix} ${tag}`,
        specialtyAr: 'صيدلية',
        villageNameAr: 'مطوبس',
        phone: '01000000009',
        sources: [],
        verificationStatus: 'VERIFIED',
        ...data,
      },
    });
  ctx.place = await add('a');
  ctx.other = await add('b');
  ctx.rejected = await add('c', { verificationStatus: 'REJECTED' });
});

after(async () => {
  const listings = [ctx.place.id, ctx.other.id, ctx.rejected.id, ctx.hashed?.id].filter(Boolean);
  await prisma.directoryClaim.deleteMany({ where: { listingId: { in: listings } } });
  await prisma.directoryListing.deleteMany({ where: { key: { startsWith: tag } } });
  await prisma.$disconnect();
});

test('a name and a phone number are a request, not a takeover', async () => {
  const response = await claim(ctx.place.id, { name: 'أحمد صاحب الصيدلية', phone: '01001234567', message: 'الرقم اللي على الصفحة قديم.' });
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.equal(body.status, 'RECEIVED');
  assert.ok(body.messageAr.includes('هنشوف'));
  const row = await prisma.directoryClaim.findFirst({ where: { listingId: ctx.place.id } });
  assert.equal(row.status, 'PENDING');
  assert.equal(row.contactName, 'أحمد صاحب الصيدلية');
  assert.ok(row.contactPhone.includes('1001234567'), 'the phone is stored normalised');
  assert.equal(row.organizationId, null, 'no account and no organisation: it is a request');
  assert.equal(row.userId, null);
  assert.equal(row.message, 'الرقم اللي على الصفحة قديم.');
  assert.equal(row.submittedPlacePhone, '01000000009', 'the place phone at the time of the claim is kept with it');
  // And nothing about the place changed.
  const place = await prisma.directoryListing.findUnique({ where: { id: ctx.place.id } });
  assert.equal(place.verificationStatus, 'VERIFIED');
  assert.equal(place.organizationId, null);
});

// The address in the column has to be a salted hash. The bare digest it used to be was not a pseudonym: an IPv4
// address has about four billion values, so anyone with a dump of this table could hash every address in seconds and
// read the column back. The salt (SECURITY_EVENT_SALT) is what stops that, and it is the same helper the security log
// and the clinic sign-up already use.
test('the visitor address is stored as a salted hash, not as a digest of the address', async () => {
  const address = '203.0.113.7';
  ctx.hashed = await prisma.directoryListing.create({
    data: {
      key: `${tag}-hashed`,
      kind: 'PHARMACY',
      nameAr: `صيدلية ${tag}`,
      specialtyAr: 'صيدلية',
      villageNameAr: 'مطوبس',
      phone: '01000000009',
      sources: [],
      verificationStatus: 'VERIFIED',
    },
  });
  // A chain with only a public address in it, so the address the API keys on is known here.
  const response = await fetch(`${API}/directory/listings/${ctx.hashed.id}/claim`, {
    method: 'POST',
    headers: { ...J, 'x-forwarded-for': address },
    body: JSON.stringify({ name: 'صاحب المكان', phone: '01001234569' }),
  });
  assert.equal(response.status, 201, await response.text());
  const row = await prisma.directoryClaim.findFirst({ where: { listingId: ctx.hashed.id } });
  assert.equal(row.ipHash, hashIp(address), 'the column is keyed with the shared salted helper');
  assert.notEqual(row.ipHash, createHash('sha256').update(address).digest('hex'), 'not a plain digest of the address');
  assert.notEqual(row.ipHash, createHash('sha256').update(address).digest('hex').slice(0, 32));
  assert.equal(row.ipHash.length, 32);
  assert.ok(!row.ipHash.includes(address), 'the address itself is not in the value');
});

test('one place holds one open claim, so the queue does not fill with the same place', async () => {
  const again = await claim(ctx.place.id, { name: 'حد تاني', phone: '01009999999' });
  assert.equal(again.status, 201);
  assert.equal((await again.json()).status, 'ALREADY_PENDING');
  assert.equal(await prisma.directoryClaim.count({ where: { listingId: ctx.place.id } }), 1);
});

test('a wrong number is refused, and a place that is not public is not claimable', async () => {
  const bad = await claim(ctx.other.id, { name: 'اسم', phone: '123' });
  assert.equal(bad.status, 400);
  assert.equal((await bad.json()).messageAr, 'اكتب رقم موبايل صحيح.', 'the patient is told what to fix, in Arabic');
  const noName = await claim(ctx.other.id, { name: '', phone: '01001234567' });
  assert.equal(noName.status, 400);
  const rejected = await claim(ctx.rejected.id, { name: 'اسم', phone: '01001234567' });
  assert.equal(rejected.status, 404);
  const missing = await claim(randomUUID(), { name: 'اسم', phone: '01001234567' });
  assert.equal(missing.status, 404);
  assert.equal(await prisma.directoryClaim.count({ where: { listingId: ctx.other.id } }), 0);
});

test('a patient who happens to be signed in can still send a claim', async () => {
  // A browser with a session cookie (a patient, a clinic owner, or the owner himself signed in as admin) is not an
  // attack: the claim endpoint reads no cookie, so the CSRF guard must leave it alone.
  // The claim endpoint allows five an hour per address and the counter lives in the database, so the earlier tests in
  // this file have already spent most of it. This check is about the CSRF guard, not about the budget.
  await prisma.rateLimitCounter.deleteMany({ where: { key: { contains: 'directory-claim' } } });
  const place = await prisma.directoryListing.create({
    data: {
      key: `${tag}-signed-in`,
      kind: 'PHARMACY',
      nameAr: `صيدلية ${tag}`,
      specialtyAr: 'صيدلية',
      villageNameAr: 'مطوبس',
      phone: '01000000009',
      sources: [],
      verificationStatus: 'VERIFIED',
    },
  });
  const response = await fetch(`${API}/directory/listings/${place.id}/claim`, {
    method: 'POST',
    headers: { ...J, origin: 'http://localhost:3000', cookie: 'motobas_session=a-session-that-is-still-open' },
    body: JSON.stringify({ name: 'منى صاحبة المكان', phone: '01001234568' }),
  });
  assert.equal(response.status, 201);
  assert.equal((await response.json()).status, 'RECEIVED');
});

test('the owner sees the request and decides it once', async () => {
  const queue = await (await fetch(`${API}/platform-admin/manage/directory-claims?status=PENDING`, { headers: ctx.H })).json();
  const mine = queue.items.find((c) => c.listing.id === ctx.place.id);
  assert.ok(mine, 'the request is in the queue the owner already reads');
  assert.equal(mine.contactName, 'أحمد صاحب الصيدلية');
  assert.equal(mine.organization, null, 'there is no organisation to verify: this is a claim on a place');

  const decided = await call(ctx.H, 'POST', `/platform-admin/manage/directory-claims/${mine.id}/decision`, {
    approve: true,
    note: 'اتصلت بيه وأكد إنه صاحبها.',
  });
  assert.equal(decided.status, 201);
  assert.equal((await decided.json()).status, 'APPROVED');
  const row = await prisma.directoryClaim.findUnique({ where: { id: mine.id } });
  assert.ok(row.decidedAt);
  assert.ok(row.decidedBy, 'the decision names who made it');
  // A decided claim is not decided again.
  const twice = await call(ctx.H, 'POST', `/platform-admin/manage/directory-claims/${mine.id}/decision`, { approve: false });
  assert.equal(twice.status, 400);
  // And the place still publishes exactly as it was.
  const place = await prisma.directoryListing.findUnique({ where: { id: ctx.place.id } });
  assert.equal(place.verificationStatus, 'VERIFIED');
});
