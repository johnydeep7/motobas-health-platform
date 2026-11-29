// Doctor profile/schedule endpoint and admin branch/service activation catalog.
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

const PORT = 4117; const API = `http://127.0.0.1:${PORT}/api/v1`;
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const J = { 'content-type': 'application/json' };
let child; const ctx = {};
const login = async (identifier) => (await (await fetch(API + '/auth/login', { method: 'POST', headers: { ...J, 'x-client-type': 'mobile' }, body: JSON.stringify({ identifier, password: 'Correct-Horse-9' }) })).json()).accessToken;
const A = (t, extra = {}) => ({ headers: { authorization: `Bearer ${t}`, ...J }, ...extra });

before(async () => {
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false' }, stdio: 'inherit' });
  for (let i = 0; i < 40; i++) { try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  const tag = randomUUID().slice(0, 6);
  const gov = await prisma.governorate.create({ data: { nameAr: 'ك' } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'م' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'قرية الاختبار' } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف باطنة', category: 'CONSULTATION' } });
  const spec = await prisma.specialty.create({ data: { nameAr: 'باطنة-' + tag } });
  const org = await prisma.organization.create({ data: { name: 'Org S ' + tag, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({ data: { organizationId: org.id, villageId: village.id, name: 'Branch S ' + tag, addressLine: 'x', isActive: false } });
  const hash = await argon2.hash('Correct-Horse-9');
  const docUser = await prisma.user.create({ data: { email: `doc-${tag}@s.test`, displayName: 'د. اختبار', passwordHash: hash, status: 'ACTIVE' } });
  const otherUser = await prisma.user.create({ data: { email: `oth-${tag}@s.test`, displayName: 'no doctor', passwordHash: hash, status: 'ACTIVE' } });
  const doctor = await prisma.doctorProfile.create({ data: { userId: docUser.id, fullName: 'د. اختبار', verification: 'PENDING', specialties: { create: { specialtyId: spec.id } } } });
  await prisma.doctorOrganizationLink.create({ data: { doctorId: doctor.id, branchId: branch.id } });
  const svc = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, doctorId: doctor.id, bookingMode: 'DIRECT', durationMinutes: 30, isActive: false } });
  await prisma.scheduleRule.create({ data: { branchServiceId: svc.id, weekday: 1, startTime: '10:00', endTime: '12:00', effectiveFrom: new Date('2026-01-01') } });
  const soon = new Date(Date.now() + 86_400_000);
  await prisma.availabilitySlot.create({ data: { branchServiceId: svc.id, doctorId: doctor.id, slotKey: 'k-' + tag, startsAt: soon, endsAt: new Date(soon.getTime() + 1800_000), capacity: 2, bookedCount: 1 } });
  const adminEmail = `adm-${tag}@s.test`;
  await prisma.platformAdmin.create({ data: { email: adminEmail, displayName: 'A', passwordHash: hash, status: 'ACTIVE' } });
  Object.assign(ctx, { tag, org, branch, svc, doctor, docUser, otherUser, adminEmail });
});
after(async () => { child.kill(); await prisma.$disconnect(); });

test('doctor sees own profile, specialties, services, rules and upcoming slots; bio edit is audited', async () => {
  const t = await login(ctx.docUser.email);
  const r = await fetch(API + '/me/doctor', A(t)); assert.equal(r.status, 200);
  const b = await r.json();
  assert.equal(b.fullName, 'د. اختبار'); assert.equal(b.verification, 'PENDING');
  assert.equal(b.services.length, 1); assert.equal(b.services[0].schedules[0].startTime, '10:00');
  assert.equal(b.upcomingSlots.length, 1); assert.equal(b.upcomingSlots[0].bookedCount, 1);
  assert.equal(b.specialties.length, 1);
  const p = await fetch(API + '/me/doctor', A(t, { method: 'PATCH', body: JSON.stringify({ professionalBio: '  خبرة عشر سنوات  ' }) })); assert.equal(p.status, 200);
  assert.equal((await prisma.doctorProfile.findUnique({ where: { id: ctx.doctor.id } })).professionalBio, 'خبرة عشر سنوات');
  assert.equal(await prisma.auditLog.count({ where: { action: 'DOCTOR_BIO_UPDATED', entityId: ctx.doctor.id } }), 1);
  assert.equal((await fetch(API + '/me/doctor', A(t, { method: 'PATCH', body: JSON.stringify({ professionalBio: 'x'.repeat(1501) }) }))).status, 400);
});

test('a user with no doctor profile gets 404, anonymous gets 401', async () => {
  assert.equal((await fetch(API + '/me/doctor', A(await login(ctx.otherUser.email)))).status, 404);
  assert.equal((await fetch(API + '/me/doctor')).status, 401);
});

test('admin catalog lists inactive branch/service with canActivate; service activation is blocked until the doctor is verified', async () => {
  const l = await (await fetch(API + '/platform-admin/login', { method: 'POST', headers: { ...J, 'x-client-type': 'mobile' }, body: JSON.stringify({ email: ctx.adminEmail, password: 'Correct-Horse-9' }) })).json();
  const t = l.accessToken;
  assert.equal((await fetch(API + '/platform-admin/branches')).status, 401);
  const cat = await (await fetch(API + '/platform-admin/branches?filter=inactive', A(t))).json();
  const br = cat.branches.find((x) => x.id === ctx.branch.id);
  assert.ok(br); assert.equal(br.isActive, false); assert.equal(br.canActivate, true);
  assert.equal(br.services[0].canActivate, false); // branch inactive
  const act = (url, active, reason = 'مراجعة الاختبار') => fetch(API + url, A(t, { method: 'POST', body: JSON.stringify({ active, reason }) }));
  const base = `/platform-admin/organizations/${ctx.org.id}/branches/${ctx.branch.id}`;
  assert.equal((await act(base + '/activation', true)).status, 201);
  assert.equal((await act(`${base}/services/${ctx.svc.id}/activation`, true)).status, 400); // doctor not verified
  await prisma.doctorProfile.update({ where: { id: ctx.doctor.id }, data: { verification: 'VERIFIED' } });
  const cat2 = await (await fetch(API + '/platform-admin/branches', A(t))).json();
  assert.equal(cat2.branches.find((x) => x.id === ctx.branch.id).services[0].canActivate, true);
  assert.equal((await act(`${base}/services/${ctx.svc.id}/activation`, true)).status, 201);
  assert.equal((await prisma.branchService.findUnique({ where: { id: ctx.svc.id } })).isActive, true);
  assert.equal((await act(base + '/activation', false)).status, 201); // deactivating branch cascades
  assert.equal((await prisma.branchService.findUnique({ where: { id: ctx.svc.id } })).isActive, false);
  assert.equal((await act(base + '/activation', true, 'x')).status, 400); // reason too short
});
