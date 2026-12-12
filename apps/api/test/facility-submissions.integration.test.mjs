// A facility edits its own data, and the owner approves it before anything publishes.
//
// With FACILITY_REVIEW off nothing here changes the staff screens: the profile saves straight to the live rows, exactly
// as it always did. With it on, an edit becomes a request, the owner can correct any field, and only his approval writes
// to the live rows — which are the only thing a public page reads.
// Needs PostgreSQL + `npm run build:api`.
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

const PORT = 4171; const API = `http://127.0.0.1:${PORT}/api/v1`; const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = `sb${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-16';
let child; const ctx = {};

async function login(identifier, password = 'Correct-Horse-9') {
  const r = await fetch(API + '/auth/login', { method: 'POST', headers: J, body: JSON.stringify({ identifier, password }) });
  const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]);
  const csrf = cookies.find((c) => c.startsWith('motobas_csrf='))?.split('=')[1];
  return { status: r.status, cookie: cookies.join('; '), csrf };
}
const staff = (s, method, p, body) => fetch(API + p, { method, headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' }, body: body ? JSON.stringify(body) : undefined });
const admin = (method, p, body) => fetch(API + p, { method, headers: { ...ctx.adminH }, body: body ? JSON.stringify(body) : undefined });

before(async () => {
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', DISABLE_AUTOMATION_JOBS: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false', WEB_ORIGIN: ORIGIN }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await prisma.platformAdmin.create({ data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' } });
  const lr = await fetch(API + '/platform-admin/login', { method: 'POST', headers: { ...J, 'x-client-type': 'mobile' }, body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }) });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.adminH = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };

  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const org = await prisma.organization.create({ data: { name: `Org ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const otherOrg = await prisma.organization.create({ data: { name: `Other ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({ data: { organizationId: org.id, villageId: village.id, name: `Br ${tag}`, addressLine: 'شارع ١', phone: '01000000003' } });
  const otherBranch = await prisma.branch.create({ data: { organizationId: otherOrg.id, villageId: village.id, name: `Other br ${tag}`, addressLine: 'شارع ٢' } });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف ${tag}`, category: 'CONSULTATION' } });
  const service = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'REQUEST', price: 150 } });
  const hash = await argon2.hash('Correct-Horse-9');
  const owner = await prisma.user.create({ data: { email: `owner-${tag}@t.test`, displayName: 'Owner', passwordHash: hash, status: 'ACTIVE' } });
  await prisma.organizationMembership.create({ data: { userId: owner.id, organizationId: org.id, role: 'OWNER', status: 'ACTIVE' } });
  Object.assign(ctx, { org, otherOrg, branch, otherBranch, service });
  ctx.owner = await login(`owner-${tag}@t.test`);
  assert.ok(ctx.owner.status === 200 || ctx.owner.status === 201, 'owner login ' + ctx.owner.status);
});

after(async () => {
  child?.kill();
  await prisma.featureSwitch.updateMany({ where: { key: 'FACILITY_REVIEW' }, data: { isEnabled: false } });
  await prisma.facilitySubmission.deleteMany({ where: { organizationId: { in: [ctx.org.id, ctx.otherOrg.id] } } });
  await prisma.branchHours.deleteMany({ where: { branchId: { in: [ctx.branch.id, ctx.otherBranch.id] } } });
  await prisma.branchService.deleteMany({ where: { id: ctx.service.id } });
  await prisma.branch.deleteMany({ where: { id: { in: [ctx.branch.id, ctx.otherBranch.id] } } });
  await prisma.organization.deleteMany({ where: { id: { in: [ctx.org.id, ctx.otherOrg.id] } } });
  await prisma.$disconnect();
});

const profileUrl = (orgId = ctx.org.id, branchId = ctx.branch.id) => `/organizations/${orgId}/branches/${branchId}/profile`;
const submissionUrl = (orgId = ctx.org.id, branchId = ctx.branch.id) => `${profileUrl(orgId, branchId)}-submission`;

test('with the review switch off the panel saves exactly as it does today, and submitting is refused', async () => {
  const save = await staff(ctx.owner, 'PATCH', profileUrl(), { addressLine: 'عنوان مباشر من غير مراجعة' });
  assert.ok(save.ok, 'live save ' + save.status);
  assert.equal((await prisma.branch.findUnique({ where: { id: ctx.branch.id } })).addressLine, 'عنوان مباشر من غير مراجعة');
  const refused = await staff(ctx.owner, 'POST', submissionUrl(), { branch: { addressLine: 'مش المفروض يوصل' } });
  assert.equal(refused.status, 400, 'no submissions while review is off');
  const state = await (await staff(ctx.owner, 'GET', submissionUrl())).json();
  assert.equal(state.review, false);
  assert.equal(state.pending, null);
});

test('with it on, an edit becomes a request and the live page does not change', async () => {
  await admin('PATCH', '/platform-admin/manage/features/FACILITY_REVIEW', { enabled: true });
  const live = await staff(ctx.owner, 'PATCH', profileUrl(), { addressLine: 'محاولة تعديل مباشر' });
  assert.equal(live.status, 400, 'the live save is refused while review is on');
  assert.equal((await prisma.branch.findUnique({ where: { id: ctx.branch.id } })).addressLine, 'عنوان مباشر من غير مراجعة', 'nothing was published');

  const sent = await staff(ctx.owner, 'POST', submissionUrl(), {
    organization: { name: `Org ${tag} الجديد`, description: 'تعريف جديد للعيادة' },
    branch: { addressLine: 'شارع الجمهورية، أمام المسجد', phone: '01000000009', latitude: 31.52, longitude: 30.95, hours: [{ weekday: 0, opensAt: '10:00', closesAt: '14:00' }] },
    services: [{ id: ctx.service.id, price: 200, durationMinutes: 30 }],
    note: 'المواعيد اتغيرت من أول الشهر',
  });
  assert.ok(sent.ok, 'submit ' + sent.status);
  const body = await sent.json();
  assert.equal(body.status, 'PENDING');

  // Still nothing public: the branch row is untouched and the public page shows the old address.
  const branch = await prisma.branch.findUnique({ where: { id: ctx.branch.id } });
  assert.equal(branch.addressLine, 'عنوان مباشر من غير مراجعة');
  const pub = await (await fetch(`${API}/directory/clinics/${ctx.branch.id}`)).json();
  assert.equal(pub.addressLine, 'عنوان مباشر من غير مراجعة');

  const state = await (await staff(ctx.owner, 'GET', submissionUrl())).json();
  assert.equal(state.review, true);
  assert.equal(state.pending.id, body.id);
  assert.equal(state.pending.note, 'المواعيد اتغيرت من أول الشهر');

  // A second submission replaces the first rather than queueing a second request for the same branch.
  const again = await (await staff(ctx.owner, 'POST', submissionUrl(), { branch: { addressLine: 'شارع الجمهورية، أمام المسجد الكبير' } })).json();
  assert.equal(again.id, body.id, 'one open request per branch');
  assert.equal(await prisma.facilitySubmission.count({ where: { branchId: ctx.branch.id, status: 'PENDING' } }), 1);
});

test('the owner sees the request beside the live values, corrects a field, and approving publishes his copy', async () => {
  const queue = await (await admin('GET', '/platform-admin/manage/profile-submissions?status=PENDING')).json();
  const row = queue.items.find((r) => r.branchId === ctx.branch.id);
  assert.ok(row, 'the request is in the queue');
  assert.equal(row.live.branch.addressLine, 'عنوان مباشر من غير مراجعة', 'the live values come with the row');
  assert.equal(row.payload.branch.addressLine, 'شارع الجمهورية، أمام المسجد الكبير');

  // He corrects the address before approving: his words are what go live.
  const corrected = await admin('PATCH', `/platform-admin/manage/profile-submissions/${row.id}`, {
    branch: { addressLine: 'شارع الجمهورية، أمام المسجد الكبير (تعديل الإدارة)' },
    organization: { name: `Org ${tag} المعتمد` },
  });
  assert.ok(corrected.ok, 'correct ' + corrected.status);

  const approved = await admin('POST', `/platform-admin/manage/profile-submissions/${row.id}/approve`, { reason: 'البيانات صحيحة بعد التعديل' });
  assert.ok(approved.ok, 'approve ' + approved.status);

  const branch = await prisma.branch.findUnique({ where: { id: ctx.branch.id } });
  assert.equal(branch.addressLine, 'شارع الجمهورية، أمام المسجد الكبير (تعديل الإدارة)', 'the corrected copy published');
  assert.equal(branch.phone, '01000000009');
  assert.equal(Number(branch.latitude), 31.52);
  const org = await prisma.organization.findUnique({ where: { id: ctx.org.id } });
  assert.equal(org.name, `Org ${tag} المعتمد`);
  const hours = await prisma.branchHours.findMany({ where: { branchId: ctx.branch.id } });
  assert.equal(hours.length, 1);
  assert.equal(hours[0].opensAt, '10:00');

  // And it is what a patient now reads.
  const pub = await (await fetch(`${API}/directory/clinics/${ctx.branch.id}`)).json();
  assert.equal(pub.addressLine, 'شارع الجمهورية، أمام المسجد الكبير (تعديل الإدارة)');

  const state = await (await staff(ctx.owner, 'GET', submissionUrl())).json();
  assert.equal(state.pending, null);
  assert.equal(state.lastDecision.status, 'APPROVED');
  assert.equal(state.lastDecision.changed, true, 'the facility is told the owner changed something');

  const audit = await prisma.auditLog.count({ where: { entityType: 'FacilitySubmission', entityId: row.id } });
  assert.ok(audit >= 3, 'sent, corrected and approved are all in the audit log');
});

test('rejecting leaves the page exactly as it was and tells the facility why', async () => {
  const sent = await (await staff(ctx.owner, 'POST', submissionUrl(), { branch: { addressLine: 'عنوان مرفوض' } })).json();
  const rejected = await admin('POST', `/platform-admin/manage/profile-submissions/${sent.id}/reject`, { reason: 'العنوان مش واضح، اكتب الشارع ورقم العقار' });
  assert.ok(rejected.ok, 'reject ' + rejected.status);

  const branch = await prisma.branch.findUnique({ where: { id: ctx.branch.id } });
  assert.equal(branch.addressLine, 'شارع الجمهورية، أمام المسجد الكبير (تعديل الإدارة)', 'a rejection publishes nothing');
  const state = await (await staff(ctx.owner, 'GET', submissionUrl())).json();
  assert.equal(state.lastDecision.status, 'REJECTED');
  assert.match(state.lastDecision.reason, /العنوان مش واضح/);
});

test('nobody else can send or approve: not another clinic, not a stranger', async () => {
  const foreign = await staff(ctx.owner, 'POST', submissionUrl(ctx.otherOrg.id, ctx.otherBranch.id), { branch: { addressLine: 'محاولة من عيادة تانية' } });
  assert.ok(foreign.status === 403 || foreign.status === 404, `another clinic is refused (${foreign.status})`);
  assert.equal((await fetch(`${API}/platform-admin/manage/profile-submissions`)).status, 401);
  const pending = await prisma.facilitySubmission.findFirst({ where: { branchId: ctx.branch.id } });
  const id = pending?.id ?? randomUUID();
  assert.equal((await fetch(`${API}/platform-admin/manage/profile-submissions/${id}/approve`, { method: 'POST', headers: J, body: '{}' })).status, 401);
});
