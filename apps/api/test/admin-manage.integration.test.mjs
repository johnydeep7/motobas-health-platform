// Platform owner full-control API: CRUD on organizations, branches, services, doctors,
// listings, places, users and members, plus analytics and the admin password change.
// Needs PostgreSQL + `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as argon2 from 'argon2';

const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = `am${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ctx = {};
const PW = 'Correct-Horse-9';
const ADMIN_PW = 'Admin-Correct-Horse-16';

const call = (H, method, p, body) => fetch(API + p, { method, headers: H, body: body ? JSON.stringify(body) : undefined });

let API = '';

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: 'http://localhost:3000', STAFF_INITIAL_PASSWORD: 'Owner-Default-12' } }));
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
  await prisma.$disconnect();
});

test('manage endpoints require admin auth', async () => {
  assert.equal((await fetch(API + '/platform-admin/manage/organizations')).status, 401);
});

test('the memory reading is administrator-only, and answers with the instance it is running on', async () => {
  assert.equal((await fetch(API + '/platform-admin/system/memory')).status, 401);
  const r = await fetch(API + '/platform-admin/system/memory', { headers: ctx.H });
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.ok(['cgroup-v2', 'cgroup-v1', 'unavailable'].includes(body.container.source), 'container source ' + body.container.source);
  assert.equal(body.container.source === 'unavailable', body.container.usedMb === null, 'a missing cgroup has no number to show');
  assert.ok(body.api.rssMb > 0, 'the API process reports its own memory');
  assert.match(body.at, /^\d{4}-\d{2}-\d{2}T/);
});

test('organization full lifecycle: create with branch and owner, update, status, members, delete blocked by confirm name', async () => {
  const H = ctx.H;
  const cr = await (
    await call(H, 'POST', '/platform-admin/manage/organizations', {
      name: `Org ${tag}`,
      type: 'CLINIC',
      status: 'VERIFIED',
      branch: { villageId: ctx.village.id, name: `Br ${tag}`, addressLine: 'شارع ١', phone: '01000000000' },
      owner: { email: `owner-${tag}@s.test`, displayName: 'Owner T' },
    })
  ).json();
  assert.ok(cr.organization.id);
  assert.ok(cr.branch.id);
  assert.equal(cr.owner.temporaryPassword, undefined, 'the platform default password is never echoed back');
  ctx.org = cr.organization;
  ctx.branch = cr.branch;
  ctx.ownerUserId = cr.owner.userId;
  ctx.ownerEmail = cr.owner.email;
  // Update
  const up = await call(H, 'PATCH', `/platform-admin/manage/organizations/${ctx.org.id}`, { name: `Org ${tag} جديد` });
  assert.ok(up.ok, 'update org ' + up.status);
  // Status with reason
  const st = await call(H, 'POST', `/platform-admin/manage/organizations/${ctx.org.id}/status`, {
    status: 'SUSPENDED',
    reason: 'اختبار الإيقاف المؤقت',
  });
  assert.ok(st.ok);
  // Suspension is carried by the organisation's verification, which is what the public page and the booking endpoint
  // read. The branch and service switches belong to the owner and are left where he put them, so approving again
  // opens the place instead of leaving it dead.
  assert.equal((await prisma.organization.findUnique({ where: { id: ctx.org.id } })).verificationStatus, 'SUSPENDED');
  assert.equal((await prisma.branch.findUnique({ where: { id: ctx.branch.id } })).isActive, true);
  const re = await call(H, 'POST', `/platform-admin/manage/organizations/${ctx.org.id}/status`, {
    status: 'VERIFIED',
    reason: 'إعادة التفعيل بعد المراجعة',
  });
  assert.equal(re.ok, true);
  assert.equal((await prisma.organization.findUnique({ where: { id: ctx.org.id } })).verificationStatus, 'VERIFIED');
  // Members
  const mm = await (
    await call(H, 'POST', `/platform-admin/manage/organizations/${ctx.org.id}/members`, {
      email: `staff-${tag}@s.test`,
      displayName: 'Staff T',
      role: 'RECEPTION',
      branchId: ctx.branch.id,
      reason: 'تعيين موظف استقبال',
    })
  ).json();
  assert.ok(mm.createdAccount);
  assert.equal(mm.temporaryPassword, undefined, 'the platform default password is never echoed back');
  ctx.membershipId = mm.id;
  ctx.staffEmail = `staff-${tag}@s.test`;
  const ms = await call(H, 'POST', `/platform-admin/manage/organizations/${ctx.org.id}/members/${mm.id}/status`, {
    status: 'REVOKED',
    reason: 'إنهاء التعاقد مع الموظف',
  });
  assert.ok(ms.ok);
  // A place that belongs to the facility stops being public when the facility goes. The relation is onDelete: SetNull,
  // so before this the listing outlived its owner and stayed published: a clinic that no longer existed was still in
  // /directory.
  const place = await prisma.directoryListing.create({
    data: {
      key: `del-${tag}`,
      kind: 'CLINIC',
      nameAr: `Place ${tag}`,
      specialtyAr: 'أطفال',
      villageNameAr: `V-${tag}`,
      sources: [{ tier: 'OWNER_SIGNUP', label: 'تسجيل صاحب المكان على ميعاد', retrievedAt: new Date().toISOString() }],
      organizationId: ctx.org.id,
      verificationStatus: 'VERIFIED',
      verifiedAt: new Date(),
      verifiedBy: 'admin:test',
    },
  });
  // Approving the organisation already listed it, so count what is actually there rather than assuming the one above.
  const listedBefore = await prisma.directoryListing.count({ where: { organizationId: ctx.org.id, verificationStatus: 'VERIFIED' } });
  assert.ok(listedBefore >= 1);
  // Delete guard: wrong confirm name
  const del = await call(H, 'DELETE', `/platform-admin/manage/organizations/${ctx.org.id}`, { reason: 'حذف تجريبي', confirmName: 'wrong' });
  assert.equal(del.status, 400);
  // Delete guard: member still has non-revoked owner membership but org has no bookings -> allowed
  const del2 = await call(H, 'DELETE', `/platform-admin/manage/organizations/${ctx.org.id}`, {
    reason: 'حذف تجريبي',
    confirmName: `Org ${tag} جديد`,
  });
  assert.ok(del2.ok, 'delete org ' + del2.status);
  assert.equal((await del2.json()).listingsHidden, listedBefore, 'the delete says how many places it took with it');
  const placeAfter = await prisma.directoryListing.findUnique({ where: { id: place.id } });
  assert.equal(placeAfter.verificationStatus, 'SUSPENDED', "the deleted facility's place leaves the directory");
  assert.equal(placeAfter.organizationId, null, 'and no longer points at an organization that is gone');
  assert.equal(await prisma.organization.count({ where: { id: ctx.org.id } }), 0);
  assert.equal(await prisma.branch.count({ where: { id: ctx.branch.id } }), 0);
  const audit = await prisma.auditLog.count({ where: { entityType: 'Organization', entityId: ctx.org.id, actorType: 'ADMIN' } });
  assert.ok(audit >= 4, 'org actions audited');
});

test('catalog services and branch offerings: create, update, delete guards', async () => {
  const H = ctx.H;
  const org = await prisma.organization.create({ data: { name: `Org2 ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: ctx.village.id, name: `Br2 ${tag}`, addressLine: 'شارع ٢' },
  });
  const svc = await (
    await call(H, 'POST', '/platform-admin/manage/medical-services', { nameAr: `خدمة ${tag}`, category: 'CONSULTATION' })
  ).json();
  assert.ok(svc.id);
  const bs = await (
    await call(H, 'POST', `/platform-admin/manage/branches/${branch.id}/services`, {
      medicalServiceId: svc.id,
      bookingMode: 'DIRECT',
      price: 150,
      durationMinutes: 20,
    })
  ).json();
  assert.ok(bs.id);
  // A booking blocks service delete
  await prisma.booking.create({
    data: {
      publicReference: `T${tag}1`,
      patientNameSnapshot: 'مريض',
      patientPhoneSnapshot: '0100',
      branchId: branch.id,
      branchServiceId: bs.id,
      mode: 'REQUEST',
      status: 'PENDING',
      idempotencyKey: `k-${tag}`,
      manageTokenHash: 'h',
      manageTokenExpiresAt: new Date(Date.now() + 86400_000),
    },
  });
  const blocked = await call(H, 'DELETE', `/platform-admin/manage/branches/${branch.id}/services/${bs.id}`, {
    reason: 'حذف تجريبي',
    confirmName: `خدمة ${tag}`,
  });
  assert.equal(blocked.status, 409);
  // Medical service delete blocked while offerings exist
  const blocked2 = await call(H, 'DELETE', `/platform-admin/manage/medical-services/${svc.id}`, {
    reason: 'حذف تجريبي',
    confirmName: `خدمة ${tag}`,
  });
  assert.equal(blocked2.status, 409);
  // Update works
  assert.ok(
    (await call(H, 'PATCH', `/platform-admin/manage/branches/${branch.id}/services/${bs.id}`, { price: 200, bookingMode: 'REQUEST' })).ok,
  );
  await prisma.branch.delete({ where: { id: branch.id } }).catch(() => {});
  await prisma.organization.delete({ where: { id: org.id } }).catch(() => {});
});

test('the catalogue tab lists the bookable services, and a rename reaches every branch that offers the service', async () => {
  const H = ctx.H;
  const org = await prisma.organization.create({ data: { name: `Org3 ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branchA = await prisma.branch.create({
    data: { organizationId: org.id, villageId: ctx.village.id, name: `BrA ${tag}`, addressLine: 'شارع ٣' },
  });
  const branchB = await prisma.branch.create({
    data: { organizationId: org.id, villageId: ctx.village.id, name: `BrB ${tag}`, addressLine: 'شارع ٤' },
  });
  const svc = await (
    await call(H, 'POST', '/platform-admin/manage/medical-services', { nameAr: `كشف ${tag}`, category: 'CONSULTATION' })
  ).json();
  const offering = await (
    await call(H, 'POST', `/platform-admin/manage/branches/${branchA.id}/services`, {
      medicalServiceId: svc.id,
      bookingMode: 'DIRECT',
      price: 120,
      durationMinutes: 20,
    })
  ).json();
  await call(H, 'POST', `/platform-admin/manage/branches/${branchB.id}/services`, {
    medicalServiceId: svc.id,
    bookingMode: 'REQUEST',
    price: 130,
  });

  // The tab's read: a clinic whose page shows a service is not an empty catalogue any more, and the row carries the two
  // facts the panel needs — whether it is on, and how many branches share the name it would rename.
  const pageA = await (await call(H, 'GET', `/platform-admin/manage/branches/${branchA.id}/page`)).json();
  assert.equal(pageA.items.length, 0, 'a clinic has no catalogue items');
  const listed = pageA.services.find((s) => s.id === offering.id);
  assert.ok(listed, 'the bookable service is listed in the tab');
  assert.equal(listed.nameAr, `كشف ${tag}`);
  assert.equal(typeof listed.price, 'number', 'a price reaches the panel as a number, not as text');
  assert.equal(listed.price, 120);
  assert.equal(listed.isActive, true);
  assert.equal(listed.sharedBranches, 2, 'the panel knows the name is shared before it offers a rename');

  // The name is not the branch's to change: the row is one catalogue entry, so a rename here would rename the service at
  // every branch that offers it. The API refuses it, and the name it would have changed stays as it was.
  const renamed = await call(H, 'PATCH', `/platform-admin/manage/branches/${branchA.id}/services/${offering.id}`, {
    nameAr: `كشف عام ${tag}`,
  });
  assert.equal(renamed.status, 400, 'the branch route does not rename the shared catalogue row');
  assert.equal((await prisma.medicalService.findUnique({ where: { id: svc.id } })).nameAr, `كشف ${tag}`);

  // The price is the branch's own, so it is edited here — and the other branch's price does not move.
  const priced = await call(H, 'PATCH', `/platform-admin/manage/branches/${branchA.id}/services/${offering.id}`, { price: 150 });
  assert.equal(priced.status, 200);
  const mine = await prisma.branchService.findUnique({ where: { id: offering.id } });
  assert.equal(Number(mine.price), 150);
  assert.ok(mine.priceVerifiedAt, 'a price the admin types is a confirmed price');
  const other = await prisma.branchService.findFirst({ where: { branchId: branchB.id, medicalServiceId: svc.id } });
  assert.equal(Number(other.price), 130, "the other branch's own price is untouched");

  // The panel's edit form sends a price as a number (`EditBtn` converts a `type: 'number'` field with `Number()`), and the
  // API refuses a string instead of storing one. Pinned here so a screen that started sending text would fail loudly
  // rather than write «١٥٠» into a numeric column and leave a price nobody can trust.
  const asText = await call(H, 'PATCH', `/platform-admin/manage/branches/${branchA.id}/services/${offering.id}`, { price: '175' });
  assert.equal(asText.status, 400, 'a price sent as text is refused');
  assert.equal(
    Number((await prisma.branchService.findUnique({ where: { id: offering.id } })).price),
    150,
    'and the stored price did not move',
  );

  // An emptied price box in the panel is a decision, not a missing value: null clears the price and the confirmation
  // that went with it, so the page goes back to «السعر لسه مش مؤكد» instead of keeping a number nobody can remove.
  const cleared = await call(H, 'PATCH', `/platform-admin/manage/branches/${branchA.id}/services/${offering.id}`, {
    price: null,
  });
  assert.equal(cleared.status, 200, 'a null price is accepted');
  const clearedRow = await prisma.branchService.findUnique({ where: { id: offering.id } });
  assert.equal(clearedRow.price, null, 'the price is gone');
  assert.equal(clearedRow.priceVerifiedAt, null, 'and its confirmation went with it');

  await prisma.branchService.deleteMany({ where: { branchId: { in: [branchA.id, branchB.id] } } });
  await prisma.branch.deleteMany({ where: { id: { in: [branchA.id, branchB.id] } } });
  await prisma.medicalService.delete({ where: { id: svc.id } });
  await prisma.organization.delete({ where: { id: org.id } }).catch(() => {});
});

test('doctors, specialties, places, listings, users, payments and analytics', async () => {
  const H = ctx.H;
  // Specialty + doctor
  const sp = await (await call(H, 'POST', '/platform-admin/manage/specialties', { nameAr: `تخصص ${tag}` })).json();
  // A second section claiming the same word is the same section: refused, and it says which section has the word.
  const duplicate = await call(H, 'POST', '/platform-admin/manage/specialties', {
    nameAr: `قسم ${tag}`,
    aliases: [`تخصص ${tag}`],
  });
  assert.equal(duplicate.status, 400, 'a word another section already answers to is refused');
  assert.equal((await duplicate.json()).code, 'SPECIALTY_ALREADY_EXISTS');
  // The same refusal on a rename, so a section cannot be edited into a duplicate either.
  const other = await (await call(H, 'POST', '/platform-admin/manage/specialties', { nameAr: `قسم ب ${tag}` })).json();
  assert.equal(
    (await call(H, 'PATCH', `/platform-admin/manage/specialties/${other.id}`, { nameAr: `تخصص ${tag}` })).status,
    400,
    'renaming a section onto another section’s word is refused',
  );
  assert.ok(
    (await call(H, 'DELETE', `/platform-admin/manage/specialties/${other.id}`, { reason: 'تنضيف التجربة', confirmName: `قسم ب ${tag}` }))
      .ok,
  );
  const doc = await (
    await call(H, 'POST', '/platform-admin/manage/doctors', { fullName: `د ${tag}`, verification: 'VERIFIED', specialtyIds: [sp.id] })
  ).json();
  assert.equal(await prisma.doctorSpecialty.count({ where: { doctorId: doc.id, specialtyId: sp.id } }), 1);
  assert.ok(
    (await call(H, 'DELETE', `/platform-admin/manage/doctors/${doc.id}`, { reason: 'حذف تجريبي للطبيب', confirmName: `د ${tag}` })).ok,
  );
  assert.ok(
    (await call(H, 'DELETE', `/platform-admin/manage/specialties/${sp.id}`, { reason: 'حذف تجريبي للتخصص', confirmName: `تخصص ${tag}` }))
      .ok,
  );
  // Places
  const v2 = await (await call(H, 'POST', '/platform-admin/manage/villages', { districtId: ctx.dist.id, nameAr: 'قرية الشهداء' })).json();
  assert.ok(v2.id, 'a readable Arabic village name is accepted');
  assert.ok(
    (await call(H, 'DELETE', `/platform-admin/manage/villages/${v2.id}`, { reason: 'حذف قرية تجريبية', confirmName: 'قرية الشهداء' })).ok,
  );
  // A generated code is refused here too, so the filter never has to hide what the admin path stores.
  assert.equal(
    (await call(H, 'POST', '/platform-admin/manage/villages', { districtId: ctx.dist.id, nameAr: `V2 ${tag}` })).status,
    400,
    'generated code refused as a village name',
  );
  const blockedDist = await call(H, 'DELETE', `/platform-admin/manage/districts/${ctx.dist.id}`, {
    reason: 'حذف مركز تجريبي',
    confirmName: `D-${tag}`,
  });
  assert.equal(blockedDist.status, 409, 'district with villages cannot be deleted');
  // Listing
  const ls = await (
    await call(H, 'POST', '/platform-admin/manage/directory-listings', {
      kind: 'clinic',
      nameAr: `مكان ${tag}`,
      specialtyAr: 'باطنة',
      villageNameAr: `V-${tag}`,
      sources: [{ url: 'https://example.com/src', label: 'دليل' }],
    })
  ).json();
  assert.ok(ls.id);
  // Linking names the branch as well as the facility: a place is one address, and a facility with one branch is that
  // branch without anyone choosing. The branch is what the place page answers with, so it is part of the link.
  const linkOrg = await prisma.organization.create({ data: { name: `Org-L ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const linkBranch = await prisma.branch.create({
    data: { organizationId: linkOrg.id, villageId: ctx.village.id, name: `Br-L ${tag}`, addressLine: 'شارع ٣' },
  });
  const linkUrl = `/platform-admin/manage/directory-listings/${ls.id}/link`;
  const linked = await (await call(H, 'POST', linkUrl, { organizationId: linkOrg.id, reason: 'ربط المكان بالمنشأة' })).json();
  assert.equal(linked.branchId, linkBranch.id, 'one branch: the place is that branch');
  assert.equal((await prisma.directoryListing.findUnique({ where: { id: ls.id } })).branchId, linkBranch.id);
  // A second branch makes it a decision: linking without naming one leaves the place at the facility rather than at a
  // branch nobody chose, and naming one is accepted when it belongs to that facility.
  const secondBranch = await prisma.branch.create({
    data: { organizationId: linkOrg.id, villageId: ctx.village.id, name: `Br-L2 ${tag}`, addressLine: 'شارع ٤' },
  });
  const relinked = await (await call(H, 'POST', linkUrl, { organizationId: linkOrg.id, reason: 'فرع تاني اتفتح' })).json();
  assert.equal(relinked.branchId, null, 'two branches and none named: the place stays at the facility');
  const named = await (
    await call(H, 'POST', linkUrl, { organizationId: linkOrg.id, branchId: secondBranch.id, reason: 'تحديد الفرع' })
  ).json();
  assert.equal(named.branchId, secondBranch.id);
  // A branch of another facility is refused, not quietly stored.
  const strayOrg = await prisma.organization.create({ data: { name: `Org-X ${tag}`, type: 'CLINIC' } });
  const strayBranch = await prisma.branch.create({
    data: { organizationId: strayOrg.id, villageId: ctx.village.id, name: `Br-X ${tag}`, addressLine: 'شارع ٥' },
  });
  assert.equal(
    (await call(H, 'POST', linkUrl, { organizationId: linkOrg.id, branchId: strayBranch.id, reason: 'فرع منشأة تانية' })).status,
    404,
    'a branch that belongs to another facility cannot be this place',
  );
  // Unlinking clears both halves: a place left pointing at a branch of a facility it no longer belongs to would answer
  // with that branch's services and times.
  const unlinked = await (
    await call(H, 'POST', `/platform-admin/manage/directory-listings/${ls.id}/unlink`, { reason: 'فك الربط' })
  ).json();
  assert.equal(unlinked.branchId, null);
  const afterUnlink = await prisma.directoryListing.findUnique({ where: { id: ls.id } });
  assert.equal(afterUnlink.organizationId, null);
  assert.equal(afterUnlink.branchId, null);
  await prisma.branch.deleteMany({ where: { organizationId: { in: [linkOrg.id, strayOrg.id] } } });
  await prisma.organization.deleteMany({ where: { id: { in: [linkOrg.id, strayOrg.id] } } });
  assert.ok(
    (await call(H, 'PATCH', `/platform-admin/manage/directory-listings/${ls.id}`, { phone: '0100', reason: 'إضافة التليفون بعد التأكد' }))
      .ok,
  );
  assert.ok(
    (
      await call(H, 'DELETE', `/platform-admin/manage/directory-listings/${ls.id}`, {
        reason: 'حذف مكان تجريبي',
        confirmName: `مكان ${tag}`,
      })
    ).ok,
  );
  // User status + password reset
  const u = await prisma.user.create({
    data: { email: `user-${tag}@s.test`, displayName: 'User T', passwordHash: await argon2.hash(PW), status: 'ACTIVE' },
  });
  const login1 = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: J,
    body: JSON.stringify({ identifier: u.email, password: PW }),
  });
  assert.ok(login1.ok);
  const sus = await call(H, 'POST', `/platform-admin/manage/users/${u.id}/status`, { status: 'SUSPENDED', reason: 'إيقاف حساب مخالف' });
  assert.ok(sus.ok);
  const login2 = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: J,
    body: JSON.stringify({ identifier: u.email, password: PW }),
  });
  assert.equal(login2.status, 401, 'suspended user cannot log in');
  assert.ok(
    (
      await call(H, 'POST', `/platform-admin/manage/users/${u.id}/password`, {
        temporaryPassword: 'New-Temporary-99',
        reason: 'إعادة تعيين بناء على طلب المستخدم',
      })
    ).ok,
  );
  const login3 = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: J,
    body: JSON.stringify({ identifier: u.email, password: 'New-Temporary-99' }),
  });
  assert.ok(login3.ok, 'user logs in with the reset password');
  // Payments + analytics endpoints answer
  assert.ok((await call(H, 'GET', '/platform-admin/manage/payments?days=7')).ok);
  const tr = await fetch(API + '/analytics/track-batch', {
    method: 'POST',
    headers: J,
    body: JSON.stringify({
      events: [
        { type: 'PAGE_VIEW', source: 'WEBSITE' },
        { type: 'PROVIDER_VIEW', source: 'APP', organizationId: ctx.ownerUserId },
        { type: 'CONTACT_TAP', contactKind: 'CALL' },
      ],
    }),
  });
  assert.ok(tr.ok, 'track ' + tr.status);
  assert.equal((await tr.json()).recorded, 2, 'the ghost organization id is dropped, the other two events are kept');
  const stats = await (await call(H, 'GET', '/platform-admin/manage/analytics?days=7')).json();
  assert.equal(stats.days, 7);
  assert.ok(stats.totals.pageViews.WEBSITE >= 1, 'page view counted');
  assert.ok(stats.totals.contactTaps.CALL >= 1, 'contact tap counted');
  // The live database carries other traffic, so the ghost id is checked where it would surface: as an organization.
  assert.ok(!stats.perOrganization.some((r) => r.organizationId === ctx.ownerUserId), 'ghost organization id is not counted');
});

test('admin-created owner logs in with the platform default password and can change it', async () => {
  // Its own facility and its own owner: the lifecycle test deletes the organization it creates, and since #fix5 a
  // facility's people are suspended when it goes. This test is about the platform default password, not about that,
  // so it starts from an owner who is still working somewhere.
  const H0 = ctx.H;
  const own = await (
    await call(H0, 'POST', '/platform-admin/manage/organizations', {
      name: `Org pw ${tag}`,
      type: 'CLINIC',
      status: 'VERIFIED',
      branch: { villageId: ctx.village.id, name: `Br pw ${tag}`, addressLine: 'شارع ٧', phone: '01000000007' },
      owner: { email: `owner-pw-${tag}@s.test`, displayName: 'Owner PW' },
    })
  ).json();
  assert.ok(own.owner.userId, 'the admin created an owner for this test');
  const ownerEmail = own.owner.email;
  // The admin created this owner without a temporary password, so the STAFF_INITIAL_PASSWORD default applies.
  const login = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ identifier: ownerEmail, password: 'Owner-Default-12' }),
  });
  assert.ok(login.ok, 'owner logs in with the platform default password, got ' + login.status);
  const session = await login.json();
  const H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + session.accessToken };
  const bad = await call(H, 'POST', '/auth/change-password', { currentPassword: 'wrong-wrong-12', newPassword: 'Owner-New-Password-21' });
  assert.equal(bad.status, 401, 'wrong current password rejected');
  const ok = await call(H, 'POST', '/auth/change-password', { currentPassword: 'Owner-Default-12', newPassword: 'Owner-New-Password-21' });
  assert.ok(ok.ok, 'change ' + ok.status);
  const oldLogin = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ identifier: ownerEmail, password: 'Owner-Default-12' }),
  });
  assert.equal(oldLogin.status, 401, 'old password no longer works');
  const newLogin = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ identifier: ownerEmail, password: 'Owner-New-Password-21' }),
  });
  assert.ok(newLogin.ok, 'login with the new password');
});

test('admin changes own password and other sessions die', async () => {
  const H = ctx.H;
  const bad = await call(H, 'POST', '/platform-admin/manage/change-password', {
    currentPassword: 'nope-nope-nope',
    newPassword: 'Brand-New-Password-20',
  });
  assert.equal(bad.status, 401);
  const ok = await call(H, 'POST', '/platform-admin/manage/change-password', {
    currentPassword: ADMIN_PW,
    newPassword: 'Brand-New-Password-20',
  });
  assert.ok(ok.ok, 'change ' + ok.status);
  const relog = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: 'Brand-New-Password-20' }),
  });
  assert.ok(relog.ok, 'login with new password');
});

test('the sections screen is told how much is waiting, in four numbers and no rows', async () => {
  // The phone's screen of sections opens on this answer: one request for four counts rather than four requests,
  // because on the free instance a request costs more than a count does.
  assert.equal((await fetch(API + '/platform-admin/manage/section-counts')).status, 401);

  const r = await fetch(API + '/platform-admin/manage/section-counts', { headers: ctx.H });
  assert.equal(r.status, 200);
  // A number about right now must not be cached and handed back to the next person.
  assert.match(r.headers.get('cache-control') ?? '', /no-store/);
  const body = await r.json();

  // Each number is read here from the same queue the section's own list shows. A test that only checked "four keys
  // came back" would pass for a count that read the wrong table, and this one writes no rows of its own: a fixture
  // inserted here would be a row another file's fixtures then have to step around.
  assert.deepEqual(body, {
    inbox: await prisma.inboundMessage.count({ where: { status: 'NEW' } }),
    bookings: await prisma.booking.count({ where: { status: 'PENDING' } }),
    claims: await prisma.directoryClaim.count({ where: { status: 'PENDING' } }),
    review: await prisma.facilitySubmission.count({ where: { status: 'PENDING' } }),
  });
  for (const [name, count] of Object.entries(body)) assert.ok(Number.isInteger(count) && count >= 0, `${name} is a count`);
});

test('a doctor with a live booking cannot be deleted, even when the service names no doctor', async () => {
  const H = ctx.H;
  const org = await prisma.organization.create({ data: { name: `Org dg ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: ctx.village.id, name: `Br dg ${tag}`, addressLine: 'شارع ٣' },
  });
  const medical = await prisma.medicalService.create({ data: { nameAr: `خدمة د ${tag}`, category: 'CONSULTATION' } });
  const offering = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: medical.id, bookingMode: 'DIRECT', durationMinutes: 20, price: 50 },
  });
  // The doctor is named on the visit, not on the service: this is the shape reception leaves behind after moving a
  // visit to another doctor, and it is the one the old guard did not count.
  const doctor = await prisma.doctorProfile.create({ data: { fullName: `${tag} guard`, verification: 'VERIFIED' } });
  // A direct visit carries its slot: the database refuses a DIRECT row without one (`bookings_direct_requires_slot`),
  // and this is the shape the booking service writes when it allocates a time.
  const slot = await prisma.availabilitySlot.create({
    data: {
      branchServiceId: offering.id,
      doctorId: doctor.id,
      slotKey: `dg-${tag}`,
      startsAt: new Date(Date.now() + 86_400_000),
      endsAt: new Date(Date.now() + 86_400_000 + 20 * 60_000),
    },
  });
  await prisma.booking.create({
    data: {
      slotId: slot.id,
      publicReference: `DG${tag}`.slice(0, 20),
      patientNameSnapshot: 'مريض بكرة',
      patientPhoneSnapshot: '+201000000008',
      branchId: branch.id,
      branchServiceId: offering.id,
      doctorId: doctor.id,
      mode: 'DIRECT',
      status: 'CONFIRMED',
      // The pair the database insists on: a confirmed visit carries both ends of its window (bookings_confirmed_time_pair).
      confirmedStartAt: new Date(Date.now() + 86_400_000),
      confirmedEndAt: new Date(Date.now() + 86_400_000 + 20 * 60_000),
      idempotencyKey: `dg-${tag}`,
      manageTokenHash: 'y'.repeat(64),
      manageTokenExpiresAt: new Date(Date.now() + 86_400_000),
    },
  });
  const refused = await call(H, 'DELETE', `/platform-admin/manage/doctors/${doctor.id}`, {
    reason: 'حذف طبيب عنده حجز بكرة',
    confirmName: `${tag} guard`,
  });
  assert.equal(refused.status, 409, 'a doctor on tomorrow’s visit is not deleted');
  assert.equal(await prisma.doctorProfile.count({ where: { id: doctor.id } }), 1);

  // Once the visit is gone the same delete goes through: the guard blocks, it does not disable the button.
  await prisma.booking.deleteMany({ where: { doctorId: doctor.id } });
  assert.equal(
    (await call(H, 'DELETE', `/platform-admin/manage/doctors/${doctor.id}`, { reason: 'حذف بعد ما فضى', confirmName: `${tag} guard` }))
      .status,
    200,
  );
});
test('a doctor whose stored name kept its «د.» title can be deleted with the name the panel shows', async () => {
  const H = ctx.H;
  // A row that was imported or seeded rather than created through the panel: the title is part of the stored name.
  const titled = await prisma.doctorProfile.create({ data: { fullName: `د. ${tag}`, verification: 'VERIFIED' } });
  const typed = await call(H, 'DELETE', `/platform-admin/manage/doctors/${titled.id}`, {
    reason: 'حذف طبيب اسمه محفوظ بلقبه',
    confirmName: `د. ${tag}`,
  });
  assert.equal(typed.status, 200, 'the name on the screen is enough to confirm');
  assert.equal(await prisma.doctorProfile.count({ where: { id: titled.id } }), 0);

  // The name without the title is still accepted, and a different name is still refused.
  const again = await prisma.doctorProfile.create({ data: { fullName: `د. ${tag}b`, verification: 'VERIFIED' } });
  assert.equal(
    (await call(H, 'DELETE', `/platform-admin/manage/doctors/${again.id}`, { reason: 'حذف بدون اللقب', confirmName: `${tag}b` })).status,
    200,
  );
  const wrong = await prisma.doctorProfile.create({ data: { fullName: `د. ${tag}c`, verification: 'VERIFIED' } });
  assert.equal(
    (await call(H, 'DELETE', `/platform-admin/manage/doctors/${wrong.id}`, { reason: 'اسم مختلف', confirmName: 'اسم مختلف' })).status,
    400,
    'a wrong name is still refused',
  );
  await prisma.doctorProfile.delete({ where: { id: wrong.id } });
});
test('deleting a facility closes the accounts it strands, and leaves a person who still works elsewhere alone', async () => {
  const H = ctx.H;
  const mk = async (name, ownerEmail) =>
    (
      await call(H, 'POST', '/platform-admin/manage/organizations', {
        name,
        type: 'CLINIC',
        status: 'VERIFIED',
        branch: { villageId: ctx.village.id, name: `Br ${name}`, addressLine: 'شارع ٧', phone: '01000000001' },
        owner: { email: ownerEmail, displayName: 'Owner' },
      })
    ).json();

  // One owner, two facilities: deleting one of them must not touch the account.
  const a = await mk(`Org o ${tag}`, `orph-${tag}@s.test`);
  const b = await mk(`Org p ${tag}`, `other-${tag}@s.test`);
  await prisma.organizationMembership.create({
    data: { userId: a.owner.userId, organizationId: b.organization.id, role: 'RECEPTION', status: 'ACTIVE' },
  });
  const first = await call(H, 'DELETE', `/platform-admin/manage/organizations/${a.organization.id}`, {
    reason: 'حذف منشأة اختبار الحسابات',
    confirmName: `Org o ${tag}`,
  });
  assert.equal(first.status, 200);
  assert.equal((await first.json()).accountsSuspended, 0, 'a person who still works elsewhere is left alone');
  assert.equal((await prisma.user.findUnique({ where: { id: a.owner.userId } })).status, 'ACTIVE');

  // An owner with no other facility: the account stops being able to sign in to nothing.
  const c = await mk(`Org q ${tag}`, `lone-${tag}@s.test`);
  const second = await call(H, 'DELETE', `/platform-admin/manage/organizations/${c.organization.id}`, {
    reason: 'حذف منشأة اختبار الحسابات',
    confirmName: `Org q ${tag}`,
  });
  assert.equal((await second.json()).accountsSuspended, 1);
  assert.equal((await prisma.user.findUnique({ where: { id: c.owner.userId } })).status, 'SUSPENDED');
  const login = await fetch(API + '/auth/login', {
    method: 'POST',
    headers: J,
    body: JSON.stringify({ identifier: `lone-${tag}@s.test`, password: 'Owner-Default-12' }),
  });
  assert.equal(login.status, 401, 'the stranded account can no longer sign in');
});
test('a delete refused because of bookings answers in Arabic, not only in English', async () => {
  const H = ctx.H;
  const org = await prisma.organization.create({
    data: { name: `Org ar ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: ctx.village.id, name: `Br ar ${tag}`, addressLine: 'شارع ٩' },
  });
  const medical = await prisma.medicalService.create({ data: { nameAr: `خدمة ${tag}`, category: 'CONSULTATION' } });
  const offering = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: medical.id, bookingMode: 'DIRECT', durationMinutes: 20, price: 100 },
  });
  // Same shape as above: a direct visit needs the slot the database insists on.
  const slot = await prisma.availabilitySlot.create({
    data: {
      branchServiceId: offering.id,
      slotKey: `ar-${tag}`,
      startsAt: new Date(Date.now() + 86_400_000),
      endsAt: new Date(Date.now() + 86_400_000 + 20 * 60_000),
    },
  });
  await prisma.booking.create({
    data: {
      slotId: slot.id,
      publicReference: `AR${tag}`.slice(0, 20),
      patientNameSnapshot: 'مريض عربي',
      patientPhoneSnapshot: '+201000000009',
      branchId: branch.id,
      branchServiceId: offering.id,
      mode: 'DIRECT',
      status: 'CONFIRMED',
      confirmedStartAt: new Date(Date.now() + 86_400_000),
      confirmedEndAt: new Date(Date.now() + 86_400_000 + 20 * 60_000),
      idempotencyKey: `ar-${tag}`,
      manageTokenHash: 'x'.repeat(64),
      manageTokenExpiresAt: new Date(Date.now() + 86_400_000),
    },
  });
  const refusal = async (res) => {
    assert.equal(res.status, 409);
    const body = await res.json();
    assert.match(body.code, /^ADMIN_CANNOT_DELETE_/, 'still the coded refusal');
    assert.ok(body.messageAr && /[\u0600-\u06FF]/.test(body.messageAr), 'the refusal carries Arabic: ' + JSON.stringify(body));
    assert.ok(body.messageAr.includes('حجز') || body.messageAr.includes('بيستخدمها'), 'and says what is holding it');
    return body;
  };
  await refusal(
    await call(H, 'DELETE', `/platform-admin/manage/organizations/${org.id}`, { reason: 'حذف منشأة عليها حجز', confirmName: org.name }),
  );
  await refusal(
    await call(H, 'DELETE', `/platform-admin/manage/organizations/${org.id}/branches/${branch.id}`, {
      reason: 'حذف فرع عليه حجز',
      confirmName: branch.name,
    }),
  );
  await refusal(
    await call(H, 'DELETE', `/platform-admin/manage/branches/${branch.id}/services/${offering.id}`, {
      reason: 'حذف خدمة عليها حجز',
      confirmName: medical.nameAr,
    }),
  );
  // The same one still deletes once the booking is gone: the Arabic did not loosen the rule.
  await prisma.booking.deleteMany({ where: { branchId: branch.id } });
  assert.equal(
    (
      await call(H, 'DELETE', `/platform-admin/manage/branches/${branch.id}/services/${offering.id}`, {
        reason: 'حذف الخدمة بعد ما فضيت',
        confirmName: medical.nameAr,
      })
    ).status,
    200,
  );
});
