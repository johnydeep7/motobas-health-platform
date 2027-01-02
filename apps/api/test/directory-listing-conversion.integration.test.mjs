// «حوّل المكان لمنشأة»: one directory place becomes an organisation, a branch and one default service, and the place is
// linked to them. What this file proves is the part that matters before 159 places are converted: the place inherits its
// review decision instead of being re-checked, the default service can never be booked, a place with no village row is
// refused instead of guessed, and a second run writes nothing.
// Needs PostgreSQL + `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';

const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `cv${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-16';
const ctx = {};
const made = { listings: [], organizations: [] };
let API = '';
let n = 0;

const call = (H, method, p, body) => fetch(API + p, { method, headers: H, body: body ? JSON.stringify(body) : undefined });

/** One place in the directory, in the village this file created unless the test says otherwise. */
async function newListing(over = {}) {
  const r = await call(ctx.H, 'POST', '/platform-admin/manage/directory-listings', {
    kind: 'CLINIC',
    nameAr: `مكان ${tag} ${++n}`,
    specialtyAr: 'باطنة',
    villageNameAr: `V-${tag}`,
    sources: [{ url: 'https://example.com/src', label: 'دليل' }],
    ...over,
  });
  assert.ok(r.ok, `listing create ${r.status}`);
  const listing = await r.json();
  made.listings.push(listing.id);
  return listing;
}

const organizationCount = () => prisma.organization.count();

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: 'http://localhost:3000' } }));
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(API + '/health');
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  await prisma.platformAdmin.create({
    data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  ctx.gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  ctx.dist = await prisma.district.create({ data: { governorateId: ctx.gov.id, nameAr: `D-${tag}` } });
  ctx.village = await prisma.village.create({ data: { districtId: ctx.dist.id, nameAr: `V-${tag}` } });
});

after(async () => {
  // Everything this file made, by the tag in its name: the places, then the facilities that came out of them.
  const orgs = await prisma.organization.findMany({ where: { name: { contains: tag } }, select: { id: true } });
  const orgIds = orgs.map((o) => o.id);
  if (orgIds.length) {
    const branches = await prisma.branch.findMany({ where: { organizationId: { in: orgIds } }, select: { id: true } });
    const branchIds = branches.map((b) => b.id);
    await prisma.branchService.deleteMany({ where: { branchId: { in: branchIds } } });
    await prisma.directoryListing.updateMany({ where: { organizationId: { in: orgIds } }, data: { organizationId: null, branchId: null } });
    await prisma.branch.deleteMany({ where: { id: { in: branchIds } } });
    await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  }
  await prisma.directoryListing.deleteMany({ where: { nameAr: { contains: tag } } });
  await prisma.medicalService.deleteMany({
    where: { nameAr: { in: ['كشف', 'تحليل طبي', 'طلب من الصيدلية'] }, description: { contains: 'الخدمة الافتراضية' } },
  });
  await prisma.$disconnect();
});

test('one place becomes a facility: organisation, branch, one contact-only service, and the link', async () => {
  const listing = await newListing({ addressText: 'شارع ١', phone: '+20 10 33523359', latitude: 31.1234567, longitude: 30.7654321 });
  // The owner confirmed the place; the facility that comes out of it must inherit that, not make a new decision.
  assert.ok(
    (
      await call(ctx.H, 'POST', `/platform-admin/directory-listings/${listing.id}/review`, {
        decision: 'VERIFIED',
        reason: 'الأماكن اتأكدت بقرار المالك',
      })
    ).ok,
  );
  const before = await organizationCount();
  const r = await call(ctx.H, 'POST', `/platform-admin/manage/directory-listings/${listing.id}/convert`, {
    reason: 'كل مكان في الدليل يبقى منشأة',
  });
  assert.ok(r.ok, 'convert ' + r.status);
  const out = await r.json();
  assert.equal(out.status, 'CONVERTED');
  assert.equal(await organizationCount(), before + 1, 'exactly one organisation');

  const org = await prisma.organization.findUnique({
    where: { id: out.organizationId },
    select: { name: true, type: true, verificationStatus: true, verifiedAt: true, specialtyAr: true, bookingAcceptance: true },
  });
  assert.equal(org.name, listing.nameAr);
  assert.equal(org.type, 'CLINIC');
  assert.equal(org.verificationStatus, 'VERIFIED', 'the review decision is inherited from the place');
  assert.ok(org.verifiedAt, 'an inherited verification carries its date');
  assert.equal(org.specialtyAr, 'باطنة');
  assert.equal(org.bookingAcceptance, 'CONFIRM', 'a new facility takes requests, never instant appointments');

  const branch = await prisma.branch.findUnique({
    where: { id: out.branchId },
    select: { villageId: true, addressLine: true, phone: true, latitude: true, longitude: true, name: true },
  });
  assert.equal(branch.villageId, ctx.village.id);
  assert.equal(branch.addressLine, 'شارع ١');
  assert.equal(branch.phone, '+201033523359', 'spaces go, the number stays whole');
  assert.equal(Number(branch.latitude), 31.123457, 'six decimals');
  assert.equal(branch.name, listing.nameAr);

  const service = await prisma.branchService.findUnique({
    where: { id: out.serviceId },
    select: { bookingMode: true, medicalService: { select: { nameAr: true, category: true } } },
  });
  assert.equal(service.bookingMode, 'CONTACT_ONLY', 'the default service can never be booked');
  assert.equal(service.medicalService.nameAr, 'كشف');
  assert.equal(service.medicalService.category, 'CONSULTATION');

  const linked = await prisma.directoryListing.findUnique({ where: { id: listing.id }, select: { organizationId: true, branchId: true } });
  assert.equal(linked.organizationId, out.organizationId);
  assert.equal(linked.branchId, out.branchId);

  // The audit line has to say the confirmation was inherited: a later reader must not think somebody checked it again.
  const audit = await prisma.auditLog.findFirst({
    where: { action: 'DIRECTORY_LISTING_CONVERTED', entityId: listing.id },
    select: { metadata: true },
  });
  assert.equal(audit.metadata.verification, 'INHERITED_FROM_LISTING');
  assert.equal(audit.metadata.booking, 'CONTACT_ONLY');
  made.organizations.push(out.organizationId);
});

test('converting the same place twice writes nothing the second time', async () => {
  const [first] = made.listings;
  const before = await organizationCount();
  const r = await call(ctx.H, 'POST', `/platform-admin/manage/directory-listings/${first}/convert`, {
    reason: 'إعادة تشغيل آمنة',
  });
  assert.ok(r.ok);
  const out = await r.json();
  assert.equal(out.status, 'ALREADY');
  assert.equal(await organizationCount(), before, 'no second facility for the same place');
});

test('a place that already belongs to a facility (a lab the owner set up himself) is left exactly as it is', async () => {
  // The case the whole conversion has to survive: the place was linked to a facility that already existed, so it has an
  // organisation and a branch but no default service. Converting it again must not make a second facility, a second
  // branch, or a second place in the directory.
  const listing = await newListing({ kind: 'LAB', specialtyAr: 'معمل تحاليل' });
  const org = await prisma.organization.create({
    data: { name: `معمل ${tag}`, type: 'LABORATORY', verificationStatus: 'VERIFIED', verifiedAt: new Date() },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: ctx.village.id, name: `فرع المعمل ${tag}`, addressLine: 'شارع المعمل' },
  });
  assert.ok(
    (
      await call(ctx.H, 'POST', `/platform-admin/manage/directory-listings/${listing.id}/link`, {
        organizationId: org.id,
        reason: 'المعمل اتفتح من اللوحة',
      })
    ).ok,
  );

  const before = await organizationCount();
  const r = await call(ctx.H, 'POST', `/platform-admin/manage/directory-listings/${listing.id}/convert`, {
    reason: 'كل مكان يبقى منشأة',
  });
  assert.ok(r.ok, 'convert ' + r.status);
  const out = await r.json();
  assert.equal(out.status, 'ALREADY');
  assert.equal(out.organizationId, org.id, 'the facility it already had, not a new one');
  assert.equal(out.branchId, branch.id);
  assert.equal(await organizationCount(), before, 'no second facility');
  assert.equal(await prisma.branch.count({ where: { organizationId: org.id } }), 1, 'no second branch');
  assert.equal(await prisma.branchService.count({ where: { branchId: branch.id } }), 0, 'and nothing added to it either');
  assert.equal(await prisma.directoryListing.count({ where: { nameAr: listing.nameAr } }), 1, 'the directory still holds one place');
  made.organizations.push(org.id);
});

test('a place whose village has no row is refused, and nothing is created for it', async () => {
  const listing = await newListing({ villageNameAr: `مفيش-${tag}` });
  const before = await organizationCount();
  const r = await call(ctx.H, 'POST', `/platform-admin/manage/directory-listings/${listing.id}/convert`, {
    reason: 'مكان في قرية مش مسجلة',
  });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).code, 'ADMIN_LISTING_VILLAGE_MISSING');
  assert.equal(await organizationCount(), before, 'a refused place leaves nothing behind');
});

test('a health unit says it is a health unit, and a place with no address is filed under its village', async () => {
  const listing = await newListing({ kind: 'FAMILY_HEALTH_UNIT', specialtyAr: 'طب الأسرة' });
  const r = await call(ctx.H, 'POST', `/platform-admin/manage/directory-listings/${listing.id}/convert`, {
    reason: 'وحدات صحية تبقى منشآت',
    villageId: ctx.village.id,
  });
  assert.ok(r.ok, 'convert ' + r.status);
  const out = await r.json();
  assert.equal(out.addressFallback, true);
  const org = await prisma.organization.findUnique({ where: { id: out.organizationId }, select: { type: true, description: true } });
  assert.equal(org.type, 'CLINIC');
  assert.match(org.description, /وحدة صحية/);
  const branch = await prisma.branch.findUnique({ where: { id: out.branchId }, select: { addressLine: true, phone: true } });
  assert.equal(branch.addressLine, `V-${tag}`, 'no address published: the village is the address');
  assert.equal(branch.phone, null);
});

test('the dry run counts what a batch would do, and writes nothing', async () => {
  await newListing();
  await newListing({ kind: 'PHARMACY', specialtyAr: 'صيدلية' });
  const before = await organizationCount();
  const r = await call(ctx.H, 'POST', '/platform-admin/manage/directory-listings/convert', {
    reason: 'معاينة قبل التحويل',
    dryRun: true,
  });
  assert.ok(r.ok, 'dry run ' + r.status);
  const out = await r.json();
  assert.equal(out.dryRun, true);
  assert.ok(out.ready >= 2, 'the two places just added are ready');
  assert.equal(out.organizations, out.ready);
  assert.equal(out.branches, out.ready);
  assert.equal(out.services, out.ready);
  assert.ok(Array.isArray(out.villagesNeeded));
  assert.ok(out.rows.length > 0);
  assert.equal(await organizationCount(), before, 'a dry run writes nothing');
});

test('a batch converts the next places, skips what is already a facility, and reports every place', async () => {
  const done = made.listings[0];
  const fresh = await newListing();
  const stuck = await newListing({ villageNameAr: `مفيش-${tag}` });

  // By id, so the assertion is about these places and not about whatever else the shared test database holds.
  const byId = await call(ctx.H, 'POST', '/platform-admin/manage/directory-listings/convert', {
    reason: 'دفعة بأسماء محددة',
    ids: [done, fresh.id, stuck.id],
  });
  assert.ok(byId.ok, 'batch by ids ' + byId.status);
  const picked = await byId.json();
  assert.equal(picked.dryRun, false);
  assert.equal(picked.considered, 3);
  assert.equal(picked.converted, 1, 'the one place that was still information only');
  assert.equal(picked.already, 1, 'the place converted earlier is not converted twice');
  assert.deepEqual(picked.needsVillage, [`مفيش-${tag}`]);
  assert.deepEqual(picked.failed, []);
  assert.equal(picked.organizations, picked.converted);
  assert.ok(Array.isArray(picked.rows));

  // And the plain batch the panel runs: the next places by village and name, a limited number of them.
  const r = await call(ctx.H, 'POST', '/platform-admin/manage/directory-listings/convert', {
    reason: 'الدفعة الأولى من التحويل',
    limit: 2,
  });
  assert.ok(r.ok, 'batch ' + r.status);
  const out = await r.json();
  assert.equal(out.considered, 2, 'the batch takes the number it was given');
  assert.deepEqual(out.failed, []);
  assert.equal(out.organizations, out.converted);
  assert.equal(out.branches, out.converted);
  assert.equal(out.services, out.converted);
});
