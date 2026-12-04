// Clinic page profile: what the clinic publishes about itself (intro, logo, photos, opening hours, map point)
// and the public page that reads it. Needs PostgreSQL + `npm run build:api`.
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

const PORT = 4121; const API = `http://127.0.0.1:${PORT}/api/v1`; const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child; const ctx = {};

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
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف باطنة', category: 'CONSULTATION' } });
  const org = await prisma.organization.create({ data: { name: 'Clinic A', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const otherOrg = await prisma.organization.create({ data: { name: 'Clinic B', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({ data: { organizationId: org.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع 1', phone: '01000000002' } });
  const otherBranch = await prisma.branch.create({ data: { organizationId: otherOrg.id, villageId: village.id, name: 'فرع تاني', addressLine: 'شارع 2' } });
  const pendingBranch = await prisma.branch.create({ data: { organizationId: (await prisma.organization.create({ data: { name: 'Clinic C', type: 'CLINIC' } })).id, villageId: village.id, name: 'مش موثق', addressLine: 'شارع 3' } });
  const hash = await argon2.hash('Correct-Horse-9');
  const mkUser = async (name, organizationId, role, branchId = null) => {
    const u = await prisma.user.create({ data: { email: `${name}-${randomUUID().slice(0, 6)}@t.test`, displayName: name, passwordHash: hash, status: 'ACTIVE' } });
    await prisma.organizationMembership.create({ data: { userId: u.id, organizationId, branchId, role, status: 'ACTIVE' } });
    return u;
  };
  ctx.mgr = await mkUser('mgr', org.id, 'MANAGER');
  ctx.rec = await mkUser('rec', org.id, 'RECEPTION', branch.id);
  ctx.otherMgr = await mkUser('mgrb', otherOrg.id, 'MANAGER');
  const verifiedDoc = await prisma.doctorProfile.create({ data: { fullName: 'دكتور موثق', verification: 'VERIFIED', professionalBio: 'نبذة' } });
  const pendingDoc = await prisma.doctorProfile.create({ data: { fullName: 'دكتور غير موثق', verification: 'PENDING' } });
  ctx.svc = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'REQUEST', doctorId: verifiedDoc.id, price: 150, priceVerifiedAt: new Date() } });
  ctx.hiddenSvc = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'REQUEST', doctorId: pendingDoc.id } });
  Object.assign(ctx, { org, branch, otherOrg, otherBranch, pendingBranch, ms });
  for (let i = 0; i < 40; i++) { try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
});
after(async () => { child?.kill(); await prisma.$disconnect(); });

const profileUrl = () => `/organizations/${ctx.org.id}/branches/${ctx.branch.id}/profile`;

test('clinic saves its page and reads it back unchanged', async () => {
  const s = await login((await prisma.user.findUnique({ where: { id: ctx.mgr.id } })).email);
  const body = {
    organizationDescription: 'عيادة باطنة وأطفال',
    logoUrl: 'https://example.org/logo.png',
    photoUrls: ['https://example.org/1.jpg', 'https://example.org/2.jpg'],
    directions: 'فوق الصيدلية',
    latitude: 31.5204, longitude: 30.95,
    hours: [{ weekday: 0, opensAt: '10:00', closesAt: '14:00' }, { weekday: 0, opensAt: '17:00', closesAt: '21:00' }, { weekday: 1, opensAt: '09:30', closesAt: '13:00' }],
  };
  const r = await staff(s, 'PATCH', profileUrl(), body);
  assert.equal(r.status, 200);
  const saved = await r.json();
  assert.equal(saved.organization.description, body.organizationDescription);
  assert.deepEqual(saved.branch.photoUrls, body.photoUrls);
  assert.equal(saved.branch.hours.length, 3);
  assert.equal(saved.branch.latitude, 31.5204);
  const again = await (await staff(s, 'GET', profileUrl())).json();
  assert.deepEqual(again.branch.hours, saved.branch.hours);
  const audits = await prisma.auditLog.count({ where: { entityId: ctx.branch.id, action: { in: ['BRANCH_PROFILE_UPDATED', 'BRANCH_HOURS_UPDATED'] } } });
  assert.ok(audits >= 2, 'profile edits are audited');
});

test('bad hours, bad links and half a location are refused', async () => {
  const s = await login((await prisma.user.findUnique({ where: { id: ctx.mgr.id } })).email);
  assert.equal((await staff(s, 'PATCH', profileUrl(), { hours: [{ weekday: 2, opensAt: '14:00', closesAt: '10:00' }] })).status, 400);
  assert.equal((await staff(s, 'PATCH', profileUrl(), { hours: [{ weekday: 9, opensAt: '10:00', closesAt: '14:00' }] })).status, 400);
  assert.equal((await staff(s, 'PATCH', profileUrl(), { hours: [{ weekday: 2, opensAt: '10:00', closesAt: '14:00' }, { weekday: 2, opensAt: '10:00', closesAt: '18:00' }] })).status, 400);
  assert.equal((await staff(s, 'PATCH', profileUrl(), { photoUrls: ['http://example.org/1.jpg'] })).status, 400);
  assert.equal((await staff(s, 'PATCH', profileUrl(), { photoUrls: Array.from({ length: 7 }, (_, i) => `https://example.org/${i}.jpg`) })).status, 400);
  assert.equal((await staff(s, 'PATCH', profileUrl(), { latitude: null, longitude: null })).status, 200, 'clearing both is allowed');
  assert.equal((await staff(s, 'PATCH', profileUrl(), { latitude: 31.5 })).status, 400, 'half a location is refused when the branch has none');
  assert.equal((await staff(s, 'PATCH', profileUrl(), { latitude: 31.5, longitude: 30.95 })).status, 200, 'a full pair is accepted');
  assert.equal((await staff(s, 'PATCH', profileUrl(), { latitude: 99, longitude: 30 })).status, 400);
});

test('only the clinic’s managers can edit its page', async () => {
  const rec = await login((await prisma.user.findUnique({ where: { id: ctx.rec.id } })).email);
  assert.equal((await staff(rec, 'GET', profileUrl())).status, 403);
  assert.equal((await staff(rec, 'PATCH', profileUrl(), { directions: 'x' })).status, 403);
  const other = await login((await prisma.user.findUnique({ where: { id: ctx.otherMgr.id } })).email);
  assert.equal((await staff(other, 'GET', profileUrl())).status, 403);
  assert.equal((await staff(other, 'PATCH', profileUrl(), { directions: 'x' })).status, 403);
  assert.equal((await fetch(API + profileUrl())).status, 401);
});

test('public clinic page shows what the clinic published and hides unverified doctors', async () => {
  const pub = await fetch(API + `/directory/clinics/${ctx.branch.id}`);
  assert.equal(pub.status, 200);
  const c = await pub.json();
  assert.equal(c.organization.description, 'عيادة باطنة وأطفال');
  assert.equal(c.photoUrls.length, 2);
  assert.equal(c.hours.length, 3);
  assert.equal(c.doctors.length, 1, 'a PENDING doctor is not listed publicly');
  assert.equal(c.services.length, 1, 'a service of an unverified doctor is not bookable publicly');
  assert.equal(c.services[0].price, '150');
  assert.equal(c.organization.verifiedAt !== undefined, true);
  assert.equal(await (await fetch(API + `/directory/clinics/${ctx.pendingBranch.id}`)).status, 404, 'an unverified clinic has no public page');
  assert.equal((await fetch(API + '/directory/clinics/not-a-uuid')).status, 400);
});

test('clearing a field removes it from the public page', async () => {
  const s = await login((await prisma.user.findUnique({ where: { id: ctx.mgr.id } })).email);
  const r = await staff(s, 'PATCH', profileUrl(), { organizationDescription: '', photoUrls: [], latitude: null, longitude: null, hours: [] });
  assert.equal(r.status, 200);
  const saved = await r.json();
  assert.equal(saved.organization.description, null);
  assert.deepEqual(saved.branch.photoUrls, []);
  assert.equal(saved.branch.latitude, null);
  assert.deepEqual(saved.branch.hours, []);
  const c = await (await fetch(API + `/directory/clinics/${ctx.branch.id}`)).json();
  assert.equal(c.organization.description, null);
  assert.deepEqual(c.photoUrls, []);
  assert.deepEqual(c.hours, []);
});

test('the service page carries the clinic page link and its hours', async () => {
  const s = await login((await prisma.user.findUnique({ where: { id: ctx.mgr.id } })).email);
  await staff(s, 'PATCH', profileUrl(), { hours: [{ weekday: 3, opensAt: '11:00', closesAt: '15:00' }], latitude: 31.4, longitude: 30.9 });
  const d = await (await fetch(API + `/directory/services/${ctx.svc.id}`)).json();
  assert.equal(d.branch.id, ctx.branch.id);
  assert.equal(d.branch.hours.length, 1);
  assert.equal(d.branch.latitude, 31.4);
});
