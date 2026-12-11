// Auth, CSRF, role scoping and staff booking flows. Needs PostgreSQL + `npm run build:api`.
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

const PORT = 4113; const API = `http://127.0.0.1:${PORT}/api/v1`; const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child; const ctx = {};
const phone = () => '+2011' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

async function login(email, password = 'Correct-Horse-9') {
  const r = await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: email, password }) });
  const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]);
  const csrf = cookies.find((c) => c.startsWith('motobas_csrf='))?.split('=')[1];
  return { status: r.status, cookie: cookies.join('; '), csrf };
}
const staff = (s, method, p, body) => fetch(API + p, { method, headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' }, body: body ? JSON.stringify(body) : undefined });

before(async () => {
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false', WEB_ORIGIN: ORIGIN }, stdio: 'ignore' });
  const gov = await prisma.governorate.create({ data: { nameAr: 'ك' } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'م' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'م' } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف', category: 'CONSULTATION' } });
  const org = await prisma.organization.create({ data: { name: 'Org A', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const mkBranch = (name) => prisma.branch.create({ data: { organizationId: org.id, villageId: village.id, name, addressLine: 'x' } });
  const [bA, bB] = [await mkBranch('A'), await mkBranch('B')];
  const hash = await argon2.hash('Correct-Horse-9');
  const mkUser = async (name, role, branchId) => {
    const u = await prisma.user.create({ data: { email: `${name}-${randomUUID().slice(0, 6)}@t.test`, displayName: name, passwordHash: hash, status: 'ACTIVE' } });
    await prisma.organizationMembership.create({ data: { userId: u.id, organizationId: org.id, branchId, role, status: 'ACTIVE' } });
    return u;
  };
  ctx.recA = await mkUser('recA', 'RECEPTION', bA.id);
  ctx.docA = await mkUser('docA', 'DOCTOR', bA.id);
  ctx.mgr = await mkUser('mgr', 'MANAGER', null);
  const doctor = await prisma.doctorProfile.create({ data: { fullName: 'Dr A', userId: ctx.docA.id, verification: 'VERIFIED' } });
  ctx.svcA = await prisma.branchService.create({ data: { branchId: bA.id, medicalServiceId: ms.id, bookingMode: 'REQUEST', doctorId: doctor.id } });
  ctx.svcA2 = await prisma.branchService.create({ data: { branchId: bA.id, medicalServiceId: ms.id, bookingMode: 'REQUEST', durationMinutes: 30 } });
  Object.assign(ctx, { org, bA, bB });
  for (let i = 0; i < 40; i++) { try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
});
after(async () => { child?.kill(); await prisma.$disconnect(); });

const mkReq = async (svc) => (await fetch(API + '/bookings', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() + randomUUID() }, body: JSON.stringify({ branchServiceId: svc.id, mode: 'REQUEST', patientName: 'Pat Ient', patientPhone: phone(), preferredStartAt: new Date(Date.now() + 3 * 86400_000).toISOString(), ...(await consentFor(API)) }) })).json();

test('login: good password works, bad password and unknown user get the same 401', async () => {
  const email = (await prisma.user.findUnique({ where: { id: ctx.recA.id } })).email;
  assert.equal((await login(email)).status, 201);
  assert.equal((await login(email, 'nope-nope-nope')).status, 401);
  assert.equal((await login('nobody@t.test')).status, 401);
});

test('staff write without CSRF token or with bad origin is refused', async () => {
  const email = (await prisma.user.findUnique({ where: { id: ctx.recA.id } })).email;
  const s = await login(email); const b = await mkReq(ctx.svcA2);
  const row = await prisma.booking.findUnique({ where: { publicReference: b.publicReference } });
  const url = `/bookings/organizations/${ctx.org.id}/branches/${ctx.bA.id}/${row.id}/cancel`;
  assert.equal((await staff({ ...s, csrf: '' }, 'POST', url, {})).status, 403);
  const r = await fetch(API + url, { method: 'POST', headers: { 'content-type': 'application/json', cookie: s.cookie, origin: 'http://evil.test', 'x-csrf-token': s.csrf }, body: '{}' });
  assert.equal(r.status, 403);
  assert.equal((await staff(s, 'POST', url, {})).status, 201);
});

test('reception sees own branch, is blocked on another branch; no session = 401', async () => {
  const email = (await prisma.user.findUnique({ where: { id: ctx.recA.id } })).email;
  const s = await login(email);
  const ok = await staff(s, 'GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.bA.id}`); assert.equal(ok.status, 200);
  assert.equal((await staff(s, 'GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.bB.id}`)).status, 403);
  assert.equal((await fetch(API + `/bookings/organizations/${ctx.org.id}/branches/${ctx.bA.id}`)).status, 401);
});

test('doctor only sees bookings of own services and cannot reissue tokens', async () => {
  const email = (await prisma.user.findUnique({ where: { id: ctx.docA.id } })).email;
  const s = await login(email);
  const mine = await mkReq(ctx.svcA); const other = await mkReq(ctx.svcA2);
  const list = await (await staff(s, 'GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.bA.id}?limit=200`)).json();
  const refs = list.bookings.map((b) => b.publicReference);
  assert.ok(refs.includes(mine.publicReference)); assert.ok(!refs.includes(other.publicReference));
  const row = await prisma.booking.findUnique({ where: { publicReference: mine.publicReference } });
  assert.equal((await staff(s, 'POST', `/bookings/organizations/${ctx.org.id}/branches/${ctx.bA.id}/${row.id}/reissue-token`)).status, 403);
});

test('reception reissues a lost token: old token dies, new token works', async () => {
  const email = (await prisma.user.findUnique({ where: { id: ctx.recA.id } })).email;
  const s = await login(email); const b = await mkReq(ctx.svcA2);
  const row = await prisma.booking.findUnique({ where: { publicReference: b.publicReference } });
  const r = await staff(s, 'POST', `/bookings/organizations/${ctx.org.id}/branches/${ctx.bA.id}/${row.id}/reissue-token`);
  assert.equal(r.status, 201); const n = await r.json();
  const look = (tok) => fetch(API + '/bookings/manage/lookup', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ publicReference: b.publicReference, manageToken: tok }) });
  assert.equal((await look(b.manageToken)).status, 401);
  assert.equal((await look(n.manageToken)).status, 201);
});

test('logout revokes the session', async () => {
  const email = (await prisma.user.findUnique({ where: { id: ctx.mgr.id } })).email;
  const s = await login(email);
  assert.equal((await staff(s, 'GET', '/auth/me')).status, 200);
  assert.equal((await staff(s, 'POST', '/auth/logout')).status, 201);
  assert.equal((await staff(s, 'GET', '/auth/me')).status, 401);
});

test('scheduling: manager builds rule + slots, overlap rejected, reception can read slots but not write', async () => {
  const m = await login((await prisma.user.findUnique({ where: { id: ctx.mgr.id } })).email);
  const base = `/organizations/${ctx.org.id}/branches/${ctx.bA.id}/services/${ctx.svcA2.id}/schedule`;
  const day = new Date(Date.now() + 3 * 86400_000); const ds = day.toISOString().slice(0, 10);
  const weekday = new Date(ds + 'T12:00:00Z').getUTCDay();
  const rule = { weekday, startTime: '10:00', endTime: '12:00', effectiveFrom: ds, effectiveTo: ds };
  const r1 = await staff(m, 'POST', base + '/rules', rule); assert.equal(r1.status, 201, await r1.clone().text());
  assert.ok([400, 409].includes((await staff(m, 'POST', base + '/rules', { ...rule, startTime: '11:00', endTime: '13:00' })).status), 'overlapping rule must be rejected');
  const g = await staff(m, 'POST', base + '/slots/generate', { fromDate: ds, toDate: ds }); assert.equal(g.status, 201, await g.clone().text());
  const list = await (await staff(m, 'GET', `${base}/slots?from=${ds}&to=${ds}`)).json();
  assert.ok(Array.isArray(list) && list.length >= 1, 'slots generated');
  const byDate = await (await staff(m, 'GET', `${base}/slots?date=${ds}`)).json();
  assert.equal(byDate.length, list.length, 'single date param returns the same slots');
  assert.equal((await staff(m, 'GET', `${base}/slots`)).status, 400, 'no date params is a 400');
  const rec = await login((await prisma.user.findUnique({ where: { id: ctx.recA.id } })).email);
  assert.equal((await staff(rec, 'GET', `${base}/slots?from=${ds}&to=${ds}`)).status, 200);
  assert.equal((await staff(rec, 'POST', base + '/rules', rule)).status, 403);
  const pub = await (await fetch(API + `/directory/services/${ctx.svcA2.id}/slots?date=${ds}`)).json();
  assert.ok(pub.items.length >= 1, "public slots visible for the service (service is REQUEST mode, so slots may be hidden)");
});

test('bad date format is a 400, not a crash', async () => {
  assert.equal((await fetch(API + `/directory/services/${ctx.svcA2.id}/slots?date=banana`)).status, 400);
  assert.equal((await fetch(API + `/directory/services/${ctx.svcA2.id}/slots?date=2026-02-31`)).status, 400);
});

test('mobile client: bearer token works without cookies/CSRF; browsers never receive the raw token', async () => {
  const email = (await prisma.user.findUnique({ where: { id: ctx.recA.id } })).email;
  const body = JSON.stringify({ identifier: email, password: 'Correct-Horse-9' });
  const web = await (await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body })).json();
  assert.ok(web.csrfToken); assert.equal(web.accessToken, undefined);
  const mob = await (await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json', 'x-client-type': 'mobile' }, body })).json();
  assert.ok(mob.accessToken);
  const auth = { authorization: `Bearer ${mob.accessToken}`, 'content-type': 'application/json' };
  assert.equal((await fetch(API + '/auth/me', { headers: auth })).status, 200);
  assert.equal((await fetch(API + `/bookings/organizations/${ctx.org.id}/branches/${ctx.bA.id}`, { headers: auth })).status, 200);
  assert.equal((await fetch(API + `/bookings/organizations/${ctx.org.id}/branches/${ctx.bB.id}`, { headers: auth })).status, 403);
  assert.equal((await fetch(API + '/auth/me', { headers: { authorization: 'Bearer ' + 'z'.repeat(43) } })).status, 401);
  assert.equal((await fetch(API + '/auth/logout', { method: 'POST', headers: auth })).status, 201);
  assert.equal((await fetch(API + '/auth/me', { headers: auth })).status, 401);
});
