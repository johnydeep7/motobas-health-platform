// Day report + statistics/forecast: scope, privacy, numbers.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as argon2 from 'argon2';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const J = { 'content-type': 'application/json' };
const ctx = {};
const post = (p, b, h = {}) => fetch(API + p, { method: 'POST', headers: { ...J, ...h }, body: JSON.stringify(b) });
const login = async (identifier) =>
  (await (await post('/auth/login', { identifier, password: 'Correct-Horse-9' }, { 'x-client-type': 'mobile' })).json()).accessToken;
const get = (p, t) => fetch(API + p, { headers: { authorization: `Bearer ${t}` } });
const { cairoDayKey, buildAnalytics } = await import(path.join(root, 'dist/booking/booking-analytics.js'));
const keyAgo = (n) => cairoDayKey(new Date(Date.now() - n * 86400_000));
let seq = 0;
const mk = (svc, key, status, phone, hourUtc = 8) =>
  prisma.booking.create({
    data: {
      publicReference: 'R' + randomUUID().replace(/-/g, '').slice(0, 12).toUpperCase(),
      patientNameSnapshot: 'مريض ' + phone.slice(-4),
      patientPhoneSnapshot: phone,
      branchId: svc.branchId,
      branchServiceId: svc.id,
      status,
      mode: 'REQUEST',
      preferredStartAt: new Date(`${key}T${String(hourUtc).padStart(2, '0')}:00:00Z`),
      confirmedStartAt: new Date(`${key}T${String(hourUtc).padStart(2, '0')}:00:00Z`),
      confirmedEndAt: new Date(`${key}T${String(hourUtc).padStart(2, '0')}:30:00Z`),
      idempotencyKey: 'k' + ++seq + randomUUID(),
      manageTokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
      manageTokenExpiresAt: new Date(Date.now() + 864e5),
      paymentMethod: 'CASH_AT_CLINIC',
    },
  });

before(async () => {
  ({ api: API } = await startApi({ stdio: 'inherit' }));
  const tag = randomUUID().slice(0, 6);
  const hash = await argon2.hash('Correct-Horse-9');
  const gov = await prisma.governorate.create({ data: { nameAr: `ك-${randomUUID().slice(0, 8)}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'م' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'ق' } });
  const msD = await prisma.medicalService.create({ data: { nameAr: 'كشف ' + tag, category: 'CONSULTATION' } });
  const msE = await prisma.medicalService.create({ data: { nameAr: 'متابعة ' + tag, category: 'CONSULTATION' } });
  const user = (n) => prisma.user.create({ data: { email: `${n}-${tag}@s.test`, displayName: n, passwordHash: hash, status: 'ACTIVE' } });
  const mkOrg = async (n) => {
    const org = await prisma.organization.create({ data: { name: `Org ${n} ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
    const branch = await prisma.branch.create({
      data: { organizationId: org.id, villageId: village.id, name: `Br ${n}`, addressLine: 'x' },
    });
    return { org, branch };
  };
  const A = await mkOrg('A'),
    B = await mkOrg('B');
  const doc = async (n, branch, ms) => {
    const u = await user(n);
    const d = await prisma.doctorProfile.create({ data: { userId: u.id, fullName: 'د. ' + n, verification: 'PENDING' } });
    const svc = await prisma.branchService.create({
      data: { branchId: branch.id, medicalServiceId: ms.id, doctorId: d.id, bookingMode: 'DIRECT', durationMinutes: 30 },
    });
    return { u, svc };
  };
  const d1 = await doc('d1', A.branch, msD),
    d2 = await doc('d2', A.branch, msE);
  const dB = await doc('dB', B.branch, msD);
  const role = async (n, org, branch, r) => {
    const u = await user(n);
    await prisma.organizationMembership.create({
      data: { userId: u.id, organizationId: org.id, branchId: branch, role: r, status: 'ACTIVE' },
    });
    return u;
  };
  await prisma.organizationMembership.create({
    data: { userId: d1.u.id, organizationId: A.org.id, branchId: A.branch.id, role: 'DOCTOR', status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: d2.u.id, organizationId: A.org.id, branchId: A.branch.id, role: 'DOCTOR', status: 'ACTIVE' },
  });
  const ownerA = await role('ownerA', A.org, null, 'OWNER'),
    recA = await role('recA', A.org, A.branch.id, 'RECEPTION'),
    ownerB = await role('ownerB', B.org, null, 'OWNER');
  await prisma.platformAdmin.create({ data: { email: `adm-${tag}@s.test`, displayName: 'A', passwordHash: hash, status: 'ACTIVE' } });
  // 28 days of history for doctor 1 (2 a day), 1 returning patient every day
  for (let i = 1; i <= 28; i++) {
    const k = keyAgo(i);
    await mk(d1.svc, k, 'COMPLETED', '+201000000000');
    await mk(
      d1.svc,
      k,
      i % 7 === 0 ? 'NO_SHOW' : i % 5 === 0 ? 'CANCELLED' : 'COMPLETED',
      `+2010${String(100000 + i).padStart(8, '0')}`,
      10,
    );
  }
  const y = keyAgo(1);
  await mk(d2.svc, y, 'COMPLETED', '+201200000001');
  await mk(d2.svc, y, 'CANCELLED', '+201200000002');
  await mk(dB.svc, y, 'COMPLETED', '+201300000001');
  Object.assign(ctx, { tag, A, B, d1, d2, dB, ownerA, recA, ownerB, y, adminEmail: `adm-${tag}@s.test` });
  ctx.tok = {
    ownerA: await login(ownerA.email),
    recA: await login(recA.email),
    ownerB: await login(ownerB.email),
    d1: await login(d1.u.email),
    d2: await login(d2.u.email),
  };
  ctx.tok.admin = (
    await (
      await post('/platform-admin/login', { email: ctx.adminEmail, password: 'Correct-Horse-9' }, { 'x-client-type': 'mobile' })
    ).json()
  ).accessToken;
});
after(async () => {
  await prisma.$disconnect();
});

const dayUrl = (c, date) => `/bookings/organizations/${c.A.org.id}/branches/${c.A.branch.id}/day?date=${date}`;

test('day report: counts and full details for the clinic, nothing from other clinics', async () => {
  const r = await get(dayUrl(ctx, ctx.y), ctx.tok.recA);
  assert.equal(r.status, 200);
  const d = await r.json();
  assert.equal(d.totals.bookings, 4);
  assert.equal(d.totals.activeBookings, 3);
  assert.equal(d.totals.distinctPatients, 3);
  assert.equal(d.totals.byStatus.CANCELLED, 1);
  const b = d.bookings[0];
  for (const k of [
    'publicReference',
    'patientNameSnapshot',
    'patientPhoneSnapshot',
    'status',
    'service',
    'doctor',
    'confirmedStartAt',
    'branch',
    'payment',
    'paymentMethod',
  ])
    assert.ok(k in b, k);
  assert.ok(!JSON.stringify(d).includes('+201300000001'), 'clinic B patient must not appear');
  assert.equal((await get(dayUrl(ctx, ctx.y), ctx.tok.ownerB)).status, 403, 'another clinic owner');
  assert.equal((await get(dayUrl(ctx, 'nonsense'), ctx.tok.recA)).status, 400);
  assert.equal((await get(dayUrl(ctx, '2026-02-30'), ctx.tok.recA)).status, 400);
  assert.equal((await fetch(API + dayUrl(ctx, ctx.y))).status, 401);
  const empty = await (await get(dayUrl(ctx, '2020-01-01'), ctx.tok.recA)).json();
  assert.equal(empty.totals.bookings, 0);
});

test('a doctor sees only their own patients; clinic-wide view needs clinic-wide OWNER or MANAGER', async () => {
  const d1 = await (await get(dayUrl(ctx, ctx.y), ctx.tok.d1)).json();
  assert.equal(d1.totals.bookings, 2);
  assert.ok(!JSON.stringify(d1).includes('+201200000001'));
  const d2 = await (await get(dayUrl(ctx, ctx.y), ctx.tok.d2)).json();
  assert.equal(d2.totals.bookings, 2);
  assert.ok(!JSON.stringify(d2).includes('+201000000000'));
  const clinic = `/bookings/organizations/${ctx.A.org.id}/day?date=${ctx.y}`;
  assert.equal((await (await get(clinic, ctx.tok.ownerA)).json()).totals.bookings, 4);
  assert.equal((await get(clinic, ctx.tok.recA)).status, 403);
  assert.equal((await get(clinic, ctx.tok.d1)).status, 403);
  assert.equal((await get(clinic, ctx.tok.ownerB)).status, 403);
});

test('platform admin sees every clinic or one clinic; audit log holds counts, not patient data', async () => {
  assert.equal(
    (await fetch(`${API}/platform-admin/reports/day?date=${ctx.y}`, { headers: { authorization: 'Bearer ' + 'z'.repeat(43) } })).status,
    401,
  );
  assert.equal(
    (await fetch(`${API}/platform-admin/reports/day?date=${ctx.y}`, { headers: { authorization: `Bearer ${ctx.tok.ownerA}` } })).status,
    401,
    'a clinic owner token is not an admin token',
  );
  const all = await (await get(`/platform-admin/reports/day?date=${ctx.y}`, ctx.tok.admin)).json();
  assert.ok(all.totals.bookings >= 5);
  assert.ok(all.byBranch.length >= 2);
  const one = await (await get(`/platform-admin/reports/day?date=${ctx.y}&organizationId=${ctx.B.org.id}`, ctx.tok.admin)).json();
  assert.equal(one.totals.bookings, 1);
  assert.equal(one.bookings[0].clinic.id, ctx.B.org.id);
  const log = await prisma.auditLog.findFirst({
    where: { action: 'BOOKINGS_DAY_VIEWED', actorType: 'ADMIN' },
    orderBy: { createdAt: 'desc' },
  });
  assert.ok(log && !JSON.stringify(log.metadata).includes('+20'));
});

test('analytics: numbers, forecast, privacy and honesty about thin data', async () => {
  const r = await get(`/bookings/organizations/${ctx.A.org.id}/branches/${ctx.A.branch.id}/analytics?days=28`, ctx.tok.d1);
  assert.equal(r.status, 200);
  const text = await r.text();
  const a = JSON.parse(text);
  assert.ok(!text.includes('+20') && !text.includes('مريض'), 'aggregates carry no phone or patient name');
  assert.equal(a.daily.length, 28);
  assert.equal(a.totals.bookings, 54);
  const no = [7, 14, 21].length;
  assert.equal(a.totals.byStatus.NO_SHOW, no);
  const canc = [5, 10, 15, 20, 25].length;
  assert.equal(a.totals.byStatus.CANCELLED, canc);
  assert.equal(a.rates.noShowPct, Math.round((no / (54 - canc)) * 1000) / 10);
  assert.equal(a.rates.cancelPct, Math.round((canc / 54) * 1000) / 10);
  // Each percentage says what it was divided by, so the screen can print the base under the figure.
  assert.equal(a.rates.bases.cancel, a.totals.bookings);
  assert.equal(a.rates.bases.expired, a.totals.bookings);
  assert.equal(a.rates.bases.noShow, a.totals.bookings - canc - (a.totals.byStatus.EXPIRED ?? 0));
  assert.equal(a.totals.returningPatients + a.totals.newPatients, a.totals.distinctPatients);
  assert.ok(a.totals.returningPatients <= 1);
  assert.equal(a.forecast.items.length, 7);
  assert.equal(a.forecast.confidence, 'medium');
  assert.ok(a.forecast.items.every((f) => typeof f.expected === 'number'));
  assert.ok(a.hours.some((h) => h.bookings > 0) && a.services.length >= 1 && a.insights.length >= 1);
  // doctor 1 cannot see doctor 2 numbers: doctor 2 has a single day of data, so the forecast must be withheld
  const thin = await (await get(`/bookings/organizations/${ctx.A.org.id}/branches/${ctx.A.branch.id}/analytics`, ctx.tok.d2)).json();
  assert.equal(thin.forecast.confidence, 'insufficient');
  assert.ok(thin.forecast.items.every((f) => f.expected === null));
  assert.match(thin.insights[0], /قليلة/);
  assert.equal((await get(`/bookings/organizations/${ctx.A.org.id}/branches/${ctx.A.branch.id}/analytics`, ctx.tok.ownerB)).status, 403);
  assert.equal((await get(`/bookings/organizations/${ctx.A.org.id}/analytics`, ctx.tok.recA)).status, 403);
  assert.equal((await get(`/platform-admin/reports/analytics`, ctx.tok.admin)).status, 200);
});

test('buildAnalytics is deterministic: weekday forecast = average of the same weekday in the previous 4 weeks', () => {
  const now = new Date('2026-11-26T09:00:00Z'); // Thursday
  const rows = [];
  for (const w of [1, 2, 3, 4])
    for (let n = 0; n < w * 2; n++)
      rows.push({
        status: 'COMPLETED',
        at: new Date(now.getTime() + 86400_000 - w * 7 * 86400_000),
        service: 's',
        phone: 'p' + n,
        createdAt: now,
      });
  for (let i = 0; i < 30; i++)
    rows.push({ status: 'COMPLETED', at: new Date(now.getTime() - (i + 1) * 3600_000 * 24), service: 's', phone: 'q' + i, createdAt: now });
  const a = buildAnalytics(rows, 28, now);
  const fri = a.forecast.items[0];
  assert.equal(fri.date, '2026-11-27');
  assert.ok(fri.expected >= 5 && fri.high >= fri.low);
  assert.equal(buildAnalytics([], 28, now).forecast.confidence, 'insufficient');
});

test('admin login still works while a stale staff session cookie is present (was blocked by the CSRF check, with no CORS headers)', async () => {
  const r = await post(
    '/platform-admin/login',
    { email: ctx.adminEmail, password: 'Correct-Horse-9' },
    { cookie: 'motobas_session=stale-session-value-0123456789abcdef', origin: 'http://localhost:3000', 'x-client-type': 'mobile' },
  );
  assert.equal(r.status, 201);
  const bad = await post(
    '/platform-admin/login',
    { email: ctx.adminEmail, password: 'wrong-password' },
    { cookie: 'motobas_session=stale-session-value-0123456789abcdef', origin: 'http://localhost:3000' },
  );
  assert.equal(bad.status, 401);
});
