// The facility's own page: catalogue items, offers and uploaded photos, shaped by the place's type, editable by the
// facility and by the admin, and public on /directory/clinics/:branchId. Needs PostgreSQL + `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { login, TEST_PASSWORD as PW } from './helpers/auth.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = randomUUID().slice(0, 8);
const ADMIN_PW = 'Admin-Correct-Horse-16';
const ctx = {};

const TINY_JPEG_B64 = [
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxO',
  'UlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09P',
  'T09PT09PT0//wAARCABAAEADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAT/xAAVEAEBAAAAAAAAAAAAAAAAAAAAE//E',
  'ABcBAQEBAQAAAAAAAAAAAAAAAAABAwX/xAAVEQEBAAAAAAAAAAAAAAAAAAAAEv/aAAwDAQACEQMRAD8AimTVzJjmykmTVzJhKSZN',
  'XMmEpJk1cyYSrmTVzJo1lJMmrmTCUkyauZMJSTJq5kwlXMmrmTRtKSZNXMmEpJk1cyYSkmTVzJhKuZNXMmjaUkyauZMJSTJq5kwl',
  'JMmrmTCX/9k=',
].join('');

const staff = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });
const publicPage = async () => (await fetch(API + `/directory/clinics/${ctx.branchA.id}`)).json();
const pageUrl = (orgId, branchId) => `/organizations/${orgId}/branches/${branchId}`;
const ymd = (offsetDays) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف-${tag}`, category: 'CONSULTATION' } });
  const clinic = await prisma.organization.create({
    data: { name: `Clinic ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED', description: 'عيادة تجربة' },
  });
  const pharmacy = await prisma.organization.create({
    data: { name: `Pharmacy ${tag}`, type: 'PHARMACY', verificationStatus: 'VERIFIED' },
  });
  const branchA = await prisma.branch.create({
    data: { organizationId: clinic.id, villageId: village.id, name: 'فرع العيادة', addressLine: 'شارع 1', phone: '01000000011' },
  });
  const branchB = await prisma.branch.create({
    data: { organizationId: pharmacy.id, villageId: village.id, name: 'فرع الصيدلية', addressLine: 'شارع 2' },
  });
  const svc = await prisma.branchService.create({
    data: { branchId: branchA.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', price: 100, priceVerifiedAt: new Date(), isActive: true },
  });
  // The clinic published its hours from the schedule screen only: no free-text opening hours at all.
  await prisma.scheduleRule.create({
    data: { branchServiceId: svc.id, weekday: 1, startTime: '09:00', endTime: '13:00', effectiveFrom: new Date('2026-01-01T00:00:00Z') },
  });
  const hash = await argon2.hash(PW);
  const mkUser = async (name, organizationId, role, branchId = null) => {
    const u = await prisma.user.create({
      data: { email: `${name}-${tag}@t.test`, displayName: name, passwordHash: hash, status: 'ACTIVE' },
    });
    await prisma.organizationMembership.create({ data: { userId: u.id, organizationId, branchId, role, status: 'ACTIVE' } });
    return u;
  };
  ctx.ownerA = await mkUser('owner-a', clinic.id, 'OWNER');
  ctx.ownerB = await mkUser('owner-b', pharmacy.id, 'OWNER');
  ctx.recA = await mkUser('rec-a', clinic.id, 'RECEPTION', branchA.id);
  await prisma.platformAdmin.create({
    data: { email: `admin-${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `admin-${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.adminH = { 'content-type': 'application/json', 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  Object.assign(ctx, { clinic, pharmacy, branchA, branchB, svc, ms });
});
after(async () => {
  await prisma.$disconnect();
});

test('the facility adds an item and controls availability and visibility', async () => {
  const s = await login(API, ctx.ownerA.email);
  const created = await staff(s, 'POST', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/items`, {
    nameAr: 'جهاز قياس ضغط',
    categoryAr: 'أجهزة',
    price: 120,
  });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  let page = await (await staff(s, 'GET', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/page`)).json();
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].price, 120);
  assert.equal(page.items[0].isAvailable, true);

  let pub = await publicPage();
  assert.equal(pub.facility.items.length, 1, 'a visible item reaches the public page');
  assert.equal(pub.facility.items[0].isAvailable, true);

  assert.equal((await staff(s, 'PATCH', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/items/${id}`, { isAvailable: false })).status, 200);
  pub = await publicPage();
  assert.equal(pub.facility.items[0].isAvailable, false, 'the patient sees «غير متوفر»');

  assert.equal((await staff(s, 'PATCH', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/items/${id}`, { isVisible: false })).status, 200);
  pub = await publicPage();
  assert.equal(pub.facility.items.length, 0, 'a hidden item is gone from the public page');
  page = await (await staff(s, 'GET', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/page`)).json();
  assert.equal(page.items.length, 1, 'the facility still sees it in its own screen');

  assert.equal((await staff(s, 'PATCH', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/items/${id}`, { price: -5 })).status, 400);
  assert.equal((await staff(s, 'POST', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/items`, { nameAr: 'x' })).status, 400);
  assert.equal((await staff(s, 'DELETE', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/items/${id}`)).status, 200);
  assert.equal((await publicPage()).facility.items.length, 0);
});

test('an offer shows while it is running and drops off on its own', async () => {
  const s = await login(API, ctx.ownerA.email);
  const base = `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/offers`;
  const expired = await (await staff(s, 'POST', base, { titleAr: 'عرض قديم', endsOn: ymd(-2) })).json();
  const running = await (await staff(s, 'POST', base, { titleAr: 'خصم 10% على التحاليل', details: 'طول الأسبوع', endsOn: ymd(3) })).json();
  const future = await (await staff(s, 'POST', base, { titleAr: 'عرض الشهر الجاي', startsOn: ymd(5) })).json();
  let pub = await publicPage();
  assert.deepEqual(
    pub.facility.offers.map((o) => o.titleAr),
    ['خصم 10% على التحاليل'],
    'only the running offer is public',
  );
  assert.equal(pub.facility.offers[0].details, 'طول الأسبوع');
  assert.equal(
    (await staff(s, 'POST', base, { titleAr: 'غلط', startsOn: ymd(2), endsOn: ymd(1) })).status,
    400,
    'an offer cannot end before it starts',
  );
  assert.equal((await staff(s, 'PATCH', `${base}/${running.id}`, { isVisible: false })).status, 200);
  pub = await publicPage();
  assert.equal(pub.facility.offers.length, 0, 'a hidden offer disappears');
  assert.ok(expired.id && future.id);
  assert.equal((await staff(s, 'DELETE', `${base}/${expired.id}`)).status, 200);
});

test('a photo uploads, is served publicly with caching, and only to its own branch', async () => {
  const s = await login(API, ctx.ownerA.email);
  const base = `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/photos`;
  const up = await staff(s, 'POST', base, { data: TINY_JPEG_B64, mimeType: 'image/jpeg', width: 64, height: 64 });
  assert.equal(up.status, 201);
  const photo = await up.json();
  assert.ok(photo.url.startsWith(`/directory/branches/${ctx.branchA.id}/photos/`));
  const served = await fetch(API + photo.url);
  assert.equal(served.status, 200);
  assert.equal(served.headers.get('content-type'), 'image/jpeg');
  assert.match(served.headers.get('cache-control') ?? '', /immutable/);
  assert.ok((await served.arrayBuffer()).byteLength > 100, 'the bytes come back');
  const pub = await publicPage();
  assert.equal(pub.facility.photos.length, 1, 'the uploaded photo is on the public page');
  assert.equal(pub.facility.photos[0].url, photo.url);
  assert.equal(
    (await fetch(API + `/directory/branches/${ctx.branchB.id}/photos/${photo.id}`)).status,
    404,
    'another branch cannot read it',
  );
  assert.equal((await staff(s, 'POST', base, { data: TINY_JPEG_B64, mimeType: 'image/png' })).status, 400, 'the bytes must match the type');
  assert.equal((await staff(s, 'POST', base, { data: 'AAAA', mimeType: 'image/gif' })).status, 400);
  assert.equal((await staff(s, 'DELETE', `${base}/${photo.id}`)).status, 200);
  assert.equal((await fetch(API + photo.url)).status, 404);
});

test('a facility cannot touch another facility’s page', async () => {
  const sA = await login(API, ctx.ownerA.email);
  const { id } = await (await staff(sA, 'POST', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/items`, { nameAr: 'تحليل سكر' })).json();
  const sB = await login(API, ctx.ownerB.email);
  assert.equal((await staff(sB, 'GET', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/page`)).status, 403);
  assert.equal((await staff(sB, 'PATCH', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/items/${id}`, { price: 1 })).status, 403);
  assert.equal((await staff(sB, 'DELETE', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/items/${id}`)).status, 403);
  assert.equal(
    (await staff(sB, 'POST', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/photos`, { data: TINY_JPEG_B64, mimeType: 'image/jpeg' })).status,
    403,
  );
  // A receptionist runs bookings, not the page.
  const rec = await login(API, ctx.recA.email);
  assert.equal((await staff(rec, 'POST', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/items`, { nameAr: 'حاجة' })).status, 403);
  assert.equal((await staff(rec, 'GET', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/page`)).status, 403);
  assert.equal((await fetch(API + `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/page`)).status, 401);
});

test('published schedule hours reach the page as separate windows even with no free-text hours', async () => {
  // A second bookable shift on the same weekday must not be flattened across the break.
  await prisma.scheduleRule.create({
    data: {
      branchServiceId: ctx.svc.id,
      weekday: 1,
      startTime: '17:00',
      endTime: '21:00',
      effectiveFrom: new Date('2026-01-01T00:00:00Z'),
    },
  });
  const c = await publicPage();
  assert.deepEqual(c.hours, [], 'the clinic never filled the free-text hours');
  assert.equal(c.facility.hasPublishedSchedule, true);
  assert.deepEqual(c.facility.publishedHours, [
    { weekday: 1, opensAt: '09:00', closesAt: '13:00' },
    { weekday: 1, opensAt: '17:00', closesAt: '21:00' },
  ]);
});

test('the admin edits and deletes any facility’s items, and every change is audited', async () => {
  const H = ctx.adminH;
  const page = await (await fetch(API + `/platform-admin/manage/branches/${ctx.branchB.id}/page`, { headers: H })).json();
  assert.ok(Array.isArray(page.items));
  const created = await fetch(API + `/platform-admin/manage/branches/${ctx.branchB.id}/items`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ nameAr: 'كمامة طبية', price: 5, categoryAr: 'مستلزمات' }),
  });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  assert.equal(
    (
      await fetch(API + `/platform-admin/manage/branches/${ctx.branchB.id}/items/${id}`, {
        method: 'PATCH',
        headers: H,
        body: JSON.stringify({ isAvailable: false }),
      })
    ).status,
    200,
  );
  const del = await fetch(API + `/platform-admin/manage/branches/${ctx.branchB.id}/items/${id}`, {
    method: 'DELETE',
    headers: H,
    body: JSON.stringify({ reason: 'عنصر تجربة' }),
  });
  assert.equal(del.status, 200);
  const audits = await prisma.auditLog.count({ where: { entityId: id, actorType: 'ADMIN' } });
  assert.ok(audits >= 2, 'admin changes land in the audit log');
  const staffAudits = await prisma.auditLog.count({
    where: { action: 'FACILITY_ITEM_CREATED', actorType: 'USER', metadata: { path: ['branchId'], equals: ctx.branchA.id } },
  });
  assert.ok(staffAudits >= 1, 'facility changes land in the audit log too');
  assert.equal(
    (
      await fetch(API + `/platform-admin/manage/branches/${ctx.branchB.id}/items`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ nameAr: 'x' }),
      })
    ).status,
    401,
  );
});

test('the panel orders a branch’s catalogue in one write, and refuses a list that went stale', async () => {
  const H = ctx.adminH;
  // A branch of its own, so the order it asserts is the order it created rather than rows another test added.
  const org = await prisma.organization.create({
    data: { name: `Order ${tag}`, type: 'LABORATORY', verificationStatus: 'VERIFIED' },
  });
  const branch = await prisma.branch.create({
    data: {
      organizationId: org.id,
      villageId: (await prisma.village.findFirstOrThrow({ where: { nameAr: `V-${tag}` } })).id,
      name: 'فرع الترتيب',
      addressLine: 'شارع 3',
    },
  });
  const create = async (nameAr) => {
    const r = await fetch(API + `/platform-admin/manage/branches/${branch.id}/items`, {
      method: 'POST',
      headers: H,
      body: JSON.stringify({ nameAr }),
    });
    assert.equal(r.status, 201);
    return (await r.json()).id;
  };
  const first = await create('تحليل أول');
  const second = await create('تحليل تاني');
  const third = await create('تحليل تالت');
  const order = async (ids) =>
    fetch(API + `/platform-admin/manage/branches/${branch.id}/items/reorder`, {
      method: 'POST',
      headers: H,
      body: JSON.stringify({ ids }),
    });
  const positions = async () =>
    (await prisma.facilityItem.findMany({ where: { branchId: branch.id }, orderBy: { position: 'asc' }, select: { id: true } })).map(
      (row) => row.id,
    );

  assert.deepEqual(await positions(), [first, second, third], 'a new item is appended to the end');
  const moved = await order([third, first, second]);
  assert.equal(moved.status, 201);
  assert.deepEqual(await positions(), [third, first, second]);
  // The catalogue the lab's own screen and the public page read is the same order the panel just wrote.
  const page = await (await fetch(API + `/platform-admin/manage/branches/${branch.id}/page`, { headers: H })).json();
  assert.deepEqual(
    page.items.map((i) => i.id),
    [third, first, second],
  );
  const audit = await prisma.auditLog.findFirst({
    where: { action: 'FACILITY_ITEMS_REORDERED', entityId: third, actorType: 'ADMIN' },
  });
  assert.ok(audit, 'a reorder is an admin change and lands in the log');

  // A list that no longer matches the branch is refused rather than half-applied: a screen someone else changed
  // meanwhile would otherwise renumber the rows it does not know about.
  assert.equal((await order([first, second])).status, 409);
  assert.equal((await order([first, second, third, randomUUID()])).status, 409);
  assert.equal((await order([first, first, second])).status, 409);
  assert.deepEqual(await positions(), [third, first, second], 'a refused order changes nothing');

  const anonymous = await fetch(API + `/platform-admin/manage/branches/${branch.id}/items/reorder`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ids: [first, second, third] }),
  });
  assert.equal(anonymous.status, 401);
});

test('the page is shaped by the place’s type: a pharmacy leads with products', async () => {
  const clinicPage = await publicPage();
  assert.equal(clinicPage.facility.shape, 'SERVICES');
  const H = ctx.adminH;
  await fetch(API + `/platform-admin/manage/branches/${ctx.branchB.id}/items`, {
    method: 'POST',
    headers: H,
    body: JSON.stringify({ nameAr: 'فيتامين د', price: 90, categoryAr: 'فيتامينات' }),
  });
  const pharmacyPage = await (await fetch(API + `/directory/clinics/${ctx.branchB.id}`)).json();
  assert.equal(pharmacyPage.organization.type, 'PHARMACY');
  assert.equal(pharmacyPage.facility.shape, 'PRODUCTS', 'a pharmacy page is shaped as a product catalogue');
  assert.equal(pharmacyPage.facility.items.length, 1);
  assert.equal(pharmacyPage.facility.items[0].price, 90);
  assert.equal(pharmacyPage.services.length, 0, 'a pharmacy with no bookable services is still a public page');
});

test('an empty page returns empty lists instead of inventing content', async () => {
  const empty = await prisma.organization.create({
    data: { name: `Empty ${tag}`, type: 'MEDICAL_COMPLEX', verificationStatus: 'VERIFIED' },
  });
  const b = await prisma.branch.create({
    data: {
      organizationId: empty.id,
      villageId: (await prisma.village.findFirstOrThrow({ where: { nameAr: `V-${tag}` } })).id,
      name: 'فرع فاضي',
      addressLine: 'شارع 3',
    },
  });
  const page = await (await fetch(API + `/directory/clinics/${b.id}`)).json();
  assert.deepEqual(page.facility.items, []);
  assert.deepEqual(page.facility.offers, []);
  assert.deepEqual(page.facility.photos, []);
  assert.deepEqual(page.facility.publishedHours, []);
  assert.equal(page.facility.hasPublishedSchedule, false);
  assert.equal(page.facility.shape, 'DEPARTMENTS');
});
