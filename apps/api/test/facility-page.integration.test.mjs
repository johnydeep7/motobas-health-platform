// The facility's own page: catalogue items, offers and uploaded photos, shaped by the place's type, editable by the
// facility and by the admin, and public on /directory/clinics/:branchId. Needs PostgreSQL + `npm run build:api`.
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

const PORT = 4141; const API = `http://127.0.0.1:${PORT}/api/v1`; const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = randomUUID().slice(0, 8);
const PW = 'Correct-Horse-9';
const ADMIN_PW = 'Admin-Correct-Horse-16';
let child; const ctx = {};

const TINY_JPEG_B64 = [
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAA0JCgsKCA0LCgsODg0PEyAVExISEyccHhcgLikxMC4pLSwzOko+MzZGNywtQFdBRkxO',
  'UlNSMj5aYVpQYEpRUk//2wBDAQ4ODhMREyYVFSZPNS01T09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09P',
  'T09PT09PT0//wAARCABAAEADASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAT/xAAVEAEBAAAAAAAAAAAAAAAAAAAAE//E',
  'ABcBAQEBAQAAAAAAAAAAAAAAAAABAwX/xAAVEQEBAAAAAAAAAAAAAAAAAAAAEv/aAAwDAQACEQMRAD8AimTVzJjmykmTVzJhKSZN',
  'XMmEpJk1cyYSrmTVzJo1lJMmrmTCUkyauZMJSTJq5kwlXMmrmTRtKSZNXMmEpJk1cyYSkmTVzJhKuZNXMmjaUkyauZMJSTJq5kwl',
  'JMmrmTCX/9k=',
].join('');

async function login(email, password = PW) {
  const r = await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: email, password }) });
  const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]);
  const csrf = cookies.find((c) => c.startsWith('motobas_csrf='))?.split('=')[1];
  return { status: r.status, cookie: cookies.join('; '), csrf };
}
const staff = (s, method, p, body) => fetch(API + p, { method, headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' }, body: body ? JSON.stringify(body) : undefined });
const publicPage = async () => (await fetch(API + `/directory/clinics/${ctx.branchA.id}`)).json();
const pageUrl = (orgId, branchId) => `/organizations/${orgId}/branches/${branchId}`;
const ymd = (offsetDays) => { const d = new Date(); d.setUTCDate(d.getUTCDate() + offsetDays); return d.toISOString().slice(0, 10); };

before(async () => {
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false', WEB_ORIGIN: ORIGIN }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف-${tag}`, category: 'CONSULTATION' } });
  const clinic = await prisma.organization.create({ data: { name: `Clinic ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED', description: 'عيادة تجربة' } });
  const pharmacy = await prisma.organization.create({ data: { name: `Pharmacy ${tag}`, type: 'PHARMACY', verificationStatus: 'VERIFIED' } });
  const branchA = await prisma.branch.create({ data: { organizationId: clinic.id, villageId: village.id, name: 'فرع العيادة', addressLine: 'شارع 1', phone: '01000000011' } });
  const branchB = await prisma.branch.create({ data: { organizationId: pharmacy.id, villageId: village.id, name: 'فرع الصيدلية', addressLine: 'شارع 2' } });
  const svc = await prisma.branchService.create({ data: { branchId: branchA.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', price: 100, priceVerifiedAt: new Date(), isActive: true } });
  // The clinic published its hours from the schedule screen only: no free-text opening hours at all.
  await prisma.scheduleRule.create({ data: { branchServiceId: svc.id, weekday: 1, startTime: '09:00', endTime: '13:00', effectiveFrom: new Date('2026-01-01T00:00:00Z') } });
  const hash = await argon2.hash(PW);
  const mkUser = async (name, organizationId, role, branchId = null) => {
    const u = await prisma.user.create({ data: { email: `${name}-${tag}@t.test`, displayName: name, passwordHash: hash, status: 'ACTIVE' } });
    await prisma.organizationMembership.create({ data: { userId: u.id, organizationId, branchId, role, status: 'ACTIVE' } });
    return u;
  };
  ctx.ownerA = await mkUser('owner-a', clinic.id, 'OWNER');
  ctx.ownerB = await mkUser('owner-b', pharmacy.id, 'OWNER');
  ctx.recA = await mkUser('rec-a', clinic.id, 'RECEPTION', branchA.id);
  await prisma.platformAdmin.create({ data: { email: `admin-${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' } });
  const lr = await fetch(API + '/platform-admin/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-client-type': 'mobile' }, body: JSON.stringify({ email: `admin-${tag}@s.test`, password: ADMIN_PW }) });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.adminH = { 'content-type': 'application/json', 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  Object.assign(ctx, { clinic, pharmacy, branchA, branchB, svc, ms });
});
after(async () => { child?.kill(); await prisma.$disconnect(); });

test('the facility adds an item and controls availability and visibility', async () => {
  const s = await login(ctx.ownerA.email);
  const created = await staff(s, 'POST', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/items`, { nameAr: 'جهاز قياس ضغط', categoryAr: 'أجهزة', price: 120 });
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
  const s = await login(ctx.ownerA.email);
  const base = `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/offers`;
  const expired = await (await staff(s, 'POST', base, { titleAr: 'عرض قديم', endsOn: ymd(-2) })).json();
  const running = await (await staff(s, 'POST', base, { titleAr: 'خصم 10% على التحاليل', details: 'طول الأسبوع', endsOn: ymd(3) })).json();
  const future = await (await staff(s, 'POST', base, { titleAr: 'عرض الشهر الجاي', startsOn: ymd(5) })).json();
  let pub = await publicPage();
  assert.deepEqual(pub.facility.offers.map((o) => o.titleAr), ['خصم 10% على التحاليل'], 'only the running offer is public');
  assert.equal(pub.facility.offers[0].details, 'طول الأسبوع');
  assert.equal((await staff(s, 'POST', base, { titleAr: 'غلط', startsOn: ymd(2), endsOn: ymd(1) })).status, 400, 'an offer cannot end before it starts');
  assert.equal((await staff(s, 'PATCH', `${base}/${running.id}`, { isVisible: false })).status, 200);
  pub = await publicPage();
  assert.equal(pub.facility.offers.length, 0, 'a hidden offer disappears');
  assert.ok(expired.id && future.id);
  assert.equal((await staff(s, 'DELETE', `${base}/${expired.id}`)).status, 200);
});

test('a photo uploads, is served publicly with caching, and only to its own branch', async () => {
  const s = await login(ctx.ownerA.email);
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
  assert.equal((await fetch(API + `/directory/branches/${ctx.branchB.id}/photos/${photo.id}`)).status, 404, 'another branch cannot read it');
  assert.equal((await staff(s, 'POST', base, { data: TINY_JPEG_B64, mimeType: 'image/png' })).status, 400, 'the bytes must match the type');
  assert.equal((await staff(s, 'POST', base, { data: 'AAAA', mimeType: 'image/gif' })).status, 400);
  assert.equal((await staff(s, 'DELETE', `${base}/${photo.id}`)).status, 200);
  assert.equal((await fetch(API + photo.url)).status, 404);
});

test('a facility cannot touch another facility’s page', async () => {
  const sA = await login(ctx.ownerA.email);
  const { id } = await (await staff(sA, 'POST', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/items`, { nameAr: 'تحليل سكر' })).json();
  const sB = await login(ctx.ownerB.email);
  assert.equal((await staff(sB, 'GET', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/page`)).status, 403);
  assert.equal((await staff(sB, 'PATCH', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/items/${id}`, { price: 1 })).status, 403);
  assert.equal((await staff(sB, 'DELETE', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/items/${id}`)).status, 403);
  assert.equal((await staff(sB, 'POST', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/photos`, { data: TINY_JPEG_B64, mimeType: 'image/jpeg' })).status, 403);
  // A receptionist runs bookings, not the page.
  const rec = await login(ctx.recA.email);
  assert.equal((await staff(rec, 'POST', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/items`, { nameAr: 'حاجة' })).status, 403);
  assert.equal((await staff(rec, 'GET', `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/page`)).status, 403);
  assert.equal((await fetch(API + `${pageUrl(ctx.clinic.id, ctx.branchA.id)}/page`)).status, 401);
});

test('published schedule hours reach the page even with no free-text hours', async () => {
  const c = await publicPage();
  assert.deepEqual(c.hours, [], 'the clinic never filled the free-text hours');
  assert.equal(c.facility.hasPublishedSchedule, true);
  assert.deepEqual(c.facility.publishedHours, [{ weekday: 1, opensAt: '09:00', closesAt: '13:00' }]);
});

test('the admin edits and deletes any facility’s items, and every change is audited', async () => {
  const H = ctx.adminH;
  const page = await (await fetch(API + `/platform-admin/manage/branches/${ctx.branchB.id}/page`, { headers: H })).json();
  assert.ok(Array.isArray(page.items));
  const created = await fetch(API + `/platform-admin/manage/branches/${ctx.branchB.id}/items`, { method: 'POST', headers: H, body: JSON.stringify({ nameAr: 'كمامة طبية', price: 5, categoryAr: 'مستلزمات' }) });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  assert.equal((await fetch(API + `/platform-admin/manage/branches/${ctx.branchB.id}/items/${id}`, { method: 'PATCH', headers: H, body: JSON.stringify({ isAvailable: false }) })).status, 200);
  const del = await fetch(API + `/platform-admin/manage/branches/${ctx.branchB.id}/items/${id}`, { method: 'DELETE', headers: H, body: JSON.stringify({ reason: 'عنصر تجربة' }) });
  assert.equal(del.status, 200);
  const audits = await prisma.auditLog.count({ where: { entityId: id, actorType: 'ADMIN' } });
  assert.ok(audits >= 2, 'admin changes land in the audit log');
  const staffAudits = await prisma.auditLog.count({ where: { action: 'FACILITY_ITEM_CREATED', actorType: 'USER', metadata: { path: ['branchId'], equals: ctx.branchA.id } } });
  assert.ok(staffAudits >= 1, 'facility changes land in the audit log too');
  assert.equal((await fetch(API + `/platform-admin/manage/branches/${ctx.branchB.id}/items`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ nameAr: 'x' }) })).status, 401);
});

test('the page is shaped by the place’s type: a pharmacy leads with products', async () => {
  const clinicPage = await publicPage();
  assert.equal(clinicPage.facility.shape, 'SERVICES');
  const H = ctx.adminH;
  await fetch(API + `/platform-admin/manage/branches/${ctx.branchB.id}/items`, { method: 'POST', headers: H, body: JSON.stringify({ nameAr: 'فيتامين د', price: 90, categoryAr: 'فيتامينات' }) });
  const pharmacyPage = await (await fetch(API + `/directory/clinics/${ctx.branchB.id}`)).json();
  assert.equal(pharmacyPage.organization.type, 'PHARMACY');
  assert.equal(pharmacyPage.facility.shape, 'PRODUCTS', 'a pharmacy page is shaped as a product catalogue');
  assert.equal(pharmacyPage.facility.items.length, 1);
  assert.equal(pharmacyPage.facility.items[0].price, 90);
  assert.equal(pharmacyPage.services.length, 0, 'a pharmacy with no bookable services is still a public page');
});

test('an empty page returns empty lists instead of inventing content', async () => {
  const empty = await prisma.organization.create({ data: { name: `Empty ${tag}`, type: 'MEDICAL_COMPLEX', verificationStatus: 'VERIFIED' } });
  const b = await prisma.branch.create({ data: { organizationId: empty.id, villageId: (await prisma.village.findFirstOrThrow({ where: { nameAr: `V-${tag}` } })).id, name: 'فرع فاضي', addressLine: 'شارع 3' } });
  const page = await (await fetch(API + `/directory/clinics/${b.id}`)).json();
  assert.deepEqual(page.facility.items, []);
  assert.deepEqual(page.facility.offers, []);
  assert.deepEqual(page.facility.photos, []);
  assert.deepEqual(page.facility.publishedHours, []);
  assert.equal(page.facility.hasPublishedSchedule, false);
  assert.equal(page.facility.shape, 'DEPARTMENTS');
});
