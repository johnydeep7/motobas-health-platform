// «هل دي عيادتك؟ استلم الصفحة»: claiming a directory place creates the same pending organisation a clinic sign-up
// creates, and only an admin approval links the place (and fills a phone number it never had). Nothing is published by
// the claim itself, and a place can only carry one open claim.
// Run: DATABASE_URL=... node --test apps/api/test/directory-claim.integration.test.mjs (needs migrations + build:api)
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

const PORT = 4181;
const API = `http://127.0.0.1:${PORT}/api/v1`;
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = `dc${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const PW = 'Correct-Horse-9';
const ADMIN_PW = 'Admin-Correct-Horse-16';
let child; const ctx = {};

const call = (H, method, p, body) => fetch(API + p, { method, headers: H, body: body ? JSON.stringify(body) : undefined });

function claimBody(overrides = {}) {
  return {
    ownerName: 'صاحب المكان', identifier: `owner-${randomUUID().slice(0, 8)}@s.test`, password: PW,
    clinicName: 'عيادة النور', type: 'CLINIC', villageId: ctx.village.id, addressLine: 'شارع الجمهورية',
    ...overrides,
  };
}

async function newListing(extra = {}) {
  return prisma.directoryListing.create({ data: {
    key: `${tag}-${randomUUID().slice(0, 8)}`, kind: 'CLINIC', nameAr: `مكان ${tag}`, specialtyAr: 'باطنة',
    villageNameAr: `V-${tag}`, addressText: 'شارع الجمهورية', phone: null, sources: [], verificationStatus: 'VERIFIED',
    ...extra,
  } });
}

before(async () => {
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false', WEB_ORIGIN: 'http://localhost:3000' }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await prisma.platformAdmin.create({ data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' } });
  const lr = await fetch(API + '/platform-admin/login', { method: 'POST', headers: { ...J, 'x-client-type': 'mobile' }, body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }) });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  ctx.gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  ctx.dist = await prisma.district.create({ data: { governorateId: ctx.gov.id, nameAr: `D-${tag}` } });
  ctx.village = await prisma.village.create({ data: { districtId: ctx.dist.id, nameAr: `V-${tag}` } });
});

after(async () => { child?.kill(); await prisma.$disconnect(); });

test('a claim creates a pending organisation and nothing is linked or published yet', async () => {
  ctx.listing = await newListing();
  const res = await call(J, 'POST', '/public/clinic-signup', claimBody({ directoryListingId: ctx.listing.id, phone: '01000000001', specialtyAr: 'باطنة', claimMessage: 'العيادة بتاعتي' }));
  const text = await res.text();
  assert.equal(res.status, 201, text);
  const body = JSON.parse(text);
  assert.equal(body.claim, true);
  assert.equal(body.status, 'PENDING_REVIEW');

  const org = await prisma.organization.findUnique({ where: { id: body.organizationId }, select: { verificationStatus: true } });
  assert.equal(org.verificationStatus, 'PENDING', 'a claim never verifies its own organisation');
  const listing = await prisma.directoryListing.findUnique({ where: { id: ctx.listing.id } });
  assert.equal(listing.organizationId, null, 'the place is not linked until an admin approves');
  assert.equal(listing.phone, null, 'the claimed phone is not written before approval');

  const claim = await prisma.directoryClaim.findFirst({ where: { listingId: ctx.listing.id } });
  assert.ok(claim);
  assert.equal(claim.status, 'PENDING');
  assert.equal(claim.organizationId, body.organizationId);
  assert.equal(claim.submittedPlacePhone, '01000000001');
  assert.equal(claim.specialtyAr, 'باطنة');
  assert.equal(claim.message, 'العيادة بتاعتي');
  assert.ok(claim.ipHash.length > 0, 'the request address is stored only as a hash');
  assert.ok(!claim.ipHash.includes('.'), 'no raw address is stored');
  ctx.claimOrgId = body.organizationId;
  ctx.claimId = claim.id;
});

test('the claim shows up in the admin queue with the place it is for', async () => {
  const res = await call(ctx.H, 'GET', '/platform-admin/manage/directory-claims?status=PENDING');
  assert.equal(res.status, 200);
  const data = await res.json();
  const row = data.items.find((i) => i.id === ctx.claimId);
  assert.ok(row, 'the pending claim is listed');
  assert.equal(row.listing.id, ctx.listing.id);
  assert.equal(row.organization.id, ctx.claimOrgId);
  assert.equal(row.contactName, 'صاحب المكان');
  assert.ok((data.counts.PENDING ?? 0) >= 1);
});

test('a second claim on the same place is refused while the first is open', async () => {
  const res = await call(J, 'POST', '/public/clinic-signup', claimBody({ directoryListingId: ctx.listing.id }));
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.match(body.messageAr, /تحت المراجعة/);
});

test('an unknown place is refused', async () => {
  const res = await call(J, 'POST', '/public/clinic-signup', claimBody({ directoryListingId: randomUUID() }));
  assert.equal(res.status, 400);
});

test('a place that already has an owner cannot be claimed', async () => {
  const org = await prisma.organization.create({ data: { name: `مالك ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const owned = await newListing({ organizationId: org.id, phone: '01000000009' });
  const res = await call(J, 'POST', '/public/clinic-signup', claimBody({ directoryListingId: owned.id }));
  assert.equal(res.status, 409);
  assert.match((await res.json()).messageAr, /صاحبه/);
});

test('approving the organisation links the place, fills its missing phone, and closes the claim', async () => {
  const res = await call(ctx.H, 'POST', `/platform-admin/manage/organizations/${ctx.claimOrgId}/status`, { status: 'VERIFIED', reason: 'الطلب اتأكد بالتليفون والمكان بتاعه' });
  const text = await res.text();
  assert.equal(res.status, 201, text);
  const body = JSON.parse(text);
  assert.equal(body.verificationStatus, 'VERIFIED');
  assert.equal(body.claim.linked, true);
  assert.equal(body.claim.phoneFilled, true);

  const listing = await prisma.directoryListing.findUnique({ where: { id: ctx.listing.id } });
  assert.equal(listing.organizationId, ctx.claimOrgId, 'the place now belongs to the organisation');
  assert.equal(listing.phone, '01000000001', 'the phone the claimant gave fills the empty field');

  const claim = await prisma.directoryClaim.findUnique({ where: { id: ctx.claimId } });
  assert.equal(claim.status, 'APPROVED');
  assert.ok(claim.decidedAt);
  assert.equal(claim.decidedBy, (await prisma.platformAdmin.findFirst({ where: { email: `${tag}@s.test` } })).id);

  const audit = await prisma.auditLog.findFirst({ where: { action: 'DIRECTORY_CLAIM_APPROVED', entityId: ctx.listing.id }, orderBy: { createdAt: 'desc' } });
  assert.ok(audit, 'the approval is audited');
  assert.equal(audit.metadata.linked, true);
});

test('the place page is now the clinic page: the public directory links it', async () => {
  const res = await fetch(API + `/directory/listings/${ctx.listing.id}/booking`);
  assert.equal(res.status, 200);
  const booking = await res.json();
  assert.equal(booking.linked, true);
  assert.equal(booking.organization.id, ctx.claimOrgId);
});

test('rejecting a claim closes the organisation and leaves the place unlinked', async () => {
  const listing = await newListing({ phone: '01000000005' });
  const created = await (await call(J, 'POST', '/public/clinic-signup', claimBody({ directoryListingId: listing.id }))).json();
  const res = await call(ctx.H, 'POST', `/platform-admin/manage/organizations/${created.organizationId}/status`, { status: 'REJECTED', reason: 'مش صاحب المكان' });
  const text = await res.text();
  assert.equal(res.status, 201, text);
  assert.equal(JSON.parse(text).claim.linked, false);
  const after = await prisma.directoryListing.findUnique({ where: { id: listing.id } });
  assert.equal(after.organizationId, null);
  assert.equal(after.phone, '01000000005', 'an existing phone is never overwritten by a claim');
  const claim = await prisma.directoryClaim.findFirst({ where: { listingId: listing.id } });
  assert.equal(claim.status, 'REJECTED');
  const org = await prisma.organization.findUnique({ where: { id: created.organizationId }, select: { verificationStatus: true } });
  assert.equal(org.verificationStatus, 'REJECTED');
});

test('the review page approval path settles a claim the same way', async () => {
  const listing = await newListing();
  const created = await (await call(J, 'POST', '/public/clinic-signup', claimBody({ directoryListingId: listing.id, phone: '01000000007' }))).json();
  const res = await call(ctx.H, 'POST', `/platform-admin/organizations/${created.organizationId}/review`, { decision: 'VERIFIED', reason: 'اتأكد من صاحب المكان' });
  assert.equal(res.status, 201, await res.text());
  const linked = await prisma.directoryListing.findUnique({ where: { id: listing.id } });
  assert.equal(linked.organizationId, created.organizationId);
  assert.equal(linked.phone, '01000000007');
  const claim = await prisma.directoryClaim.findFirst({ where: { listingId: listing.id } });
  assert.equal(claim.status, 'APPROVED');
});
