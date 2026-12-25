// «ملف المنشأة»: one facility's source, status history, usage and audit timeline.
//
// What is proved here: the file names where the facility came from (the panel added it, it signed itself up, or it
// claimed its place), the status history is read off the log with what came before it, the bookings are counted, and
// no patient data crosses the line — the fixture booking's name and phone must not appear anywhere in the answer.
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
const tag = `ff${randomUUID().slice(0, 8)}`;
/** When this file started, so the cleanup below can only ever remove what this file put in the queue. */
const startedAt = new Date();
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-16';
const ctx = {};
let API = '';

const call = (H, method, p, body) => fetch(API + p, { method, headers: H, body: body ? JSON.stringify(body) : undefined });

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
    data: { email: `${tag}@s.test`, displayName: `${tag} admin`, passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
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
  // The booking and the status changes here queue staff notifications. Left in the queue they are picked up by whichever
  // test drains the outbox next, and that test then never sees its own push — which is exactly how the hardening suite's
  // «new booking pushes to staff devices» started failing once this file joined its shard. Only this file's rows go.
  await prisma.notificationOutbox.deleteMany({ where: { processedAt: null, createdAt: { gte: startedAt } } });
  await prisma.$disconnect();
});

test('the file needs the admin session', async () => {
  const org = await prisma.organization.create({ data: { name: `NoAuth ${tag}`, type: 'CLINIC' } });
  assert.equal((await fetch(API + `/platform-admin/manage/organizations/${org.id}/file`)).status, 401);
});

test('a facility the panel added: source, status history, usage and timeline in one answer', async () => {
  const cr = await call(ctx.H, 'POST', '/platform-admin/manage/organizations', {
    name: `Added ${tag}`,
    type: 'CLINIC',
    status: 'UNVERIFIED',
    branch: { villageId: ctx.village.id, name: `Br ${tag}`, addressLine: 'شارع ١', phone: '01000000000' },
  });
  // The body is read once and kept: a message argument that awaits `cr.text()` runs whether or not the assertion
  // passes, and it takes the body with it, so the `cr.json()` after it throws «Body has already been read».
  const crBody = await cr.text();
  assert.ok(cr.ok, 'create ' + cr.status + ' ' + crBody);
  const org = JSON.parse(crBody).organization;
  const branchId = (await prisma.branch.findFirst({ where: { organizationId: org.id }, select: { id: true } })).id;

  // A booking, so the count is a real count and the patient fixture is something the answer has to leave out.
  const med = await prisma.medicalService.create({ data: { nameAr: `كشف ${tag}`, category: 'CONSULTATION' } });
  const svc = await prisma.branchService.create({
    data: { branchId, medicalServiceId: med.id, bookingMode: 'REQUEST', durationMinutes: 30 },
  });
  const PATIENT = `Patient-${tag}`;
  const PHONE = '01000000001';
  await prisma.booking.create({
    data: {
      publicReference: `R${randomUUID().slice(0, 10)}`,
      patientNameSnapshot: PATIENT,
      patientPhoneSnapshot: PHONE,
      branchId,
      branchServiceId: svc.id,
      mode: 'REQUEST',
      idempotencyKey: `k-${tag}`,
      manageTokenHash: `h-${tag}`,
      manageTokenExpiresAt: new Date(Date.now() + 86_400_000),
    },
  });

  const vr = await call(ctx.H, 'POST', `/platform-admin/manage/organizations/${org.id}/status`, {
    status: 'VERIFIED',
    reason: `تأكيد ${tag}`,
  });
  const vrBody = await vr.text();
  assert.ok(vr.ok, 'verify ' + vr.status + ' ' + vrBody);

  const r = await fetch(API + `/platform-admin/manage/organizations/${org.id}/file`, { headers: ctx.H });
  assert.equal(r.status, 200);
  const file = await r.json();

  assert.equal(file.source.kind, 'ADMIN', 'the panel created it');
  assert.equal(file.organization.createdAt.slice(0, 10), new Date().toISOString().slice(0, 10));
  assert.equal(file.counts.bookings, 1, 'the booking is counted');
  assert.ok(file.counts.lastBookingAt, 'and dated');

  const statuses = file.status.history.map((s) => s.status);
  assert.deepEqual(statuses, ['UNVERIFIED', 'VERIFIED']);
  assert.equal(file.status.history[1].previous, 'UNVERIFIED');
  assert.equal(file.status.history[1].reason, `تأكيد ${tag}`);
  assert.equal(file.status.current, 'VERIFIED');
  assert.equal(file.lastEdit.action, 'ORGANIZATION_STATUS_VERIFIED');

  const actions = file.timeline.map((t) => t.action);
  assert.ok(actions.includes('ORGANIZATION_CREATED'), 'creation is on the timeline');
  assert.ok(actions.includes('ORGANIZATION_STATUS_VERIFIED'), 'the decision is on the timeline');
  assert.equal(file.timeline[0].action, 'ORGANIZATION_STATUS_VERIFIED', 'newest first');
  assert.equal(file.lastEdit.by.kind, 'ADMIN');

  // The one rule that must never bend: the file carries no patient data.
  const raw = JSON.stringify(file);
  assert.ok(!raw.includes(PATIENT), 'no patient name');
  assert.ok(!raw.includes(PHONE), 'no patient phone');
  assert.ok(!/patient/i.test(raw), 'no patient field at all');
});

test('a facility that signed itself up, and one that claimed its place, are told apart', async () => {
  const self = await prisma.organization.create({ data: { name: `Self ${tag}`, type: 'CLINIC', verificationStatus: 'PENDING' } });
  await prisma.auditLog.create({
    data: { actorType: 'USER', action: 'CLINIC_SELF_SIGNUP', entityType: 'Organization', entityId: self.id },
  });
  const claimer = await prisma.organization.create({ data: { name: `Claimed ${tag}`, type: 'CLINIC', verificationStatus: 'PENDING' } });
  const listing = await prisma.directoryListing.create({
    data: { key: `k-${tag}`, kind: 'CLINIC', nameAr: `Place ${tag}`, specialtyAr: 'أسنان', villageNameAr: `V-${tag}`, sources: [] },
  });
  await prisma.directoryClaim.create({
    data: { listingId: listing.id, organizationId: claimer.id, contactName: `Owner ${tag}`, status: 'PENDING' },
  });

  const r = await fetch(API + '/platform-admin/manage/organizations/summary', { headers: ctx.H });
  assert.equal(r.status, 200);
  const rows = await r.json();
  const of = (id) => rows.find((row) => row.id === id);
  assert.equal(of(self.id).source, 'SELF');
  assert.equal(of(claimer.id).source, 'CLAIM');
  assert.equal(of(claimer.id).claimStatus, 'PENDING');
  assert.equal(of(self.id).bookings, 0);
  assert.equal(of(self.id).lastBookingAt, null);

  const fr = await fetch(API + `/platform-admin/manage/organizations/${claimer.id}/file`, { headers: ctx.H });
  const file = await fr.json();
  assert.equal(file.source.kind, 'CLAIM');
  assert.equal(file.source.claim.place, `Place ${tag}`);
  assert.equal(file.status.current, 'PENDING');
});
