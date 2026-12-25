// «قواعد المنصة»: the numbers that used to be constants in the code. Who may read and write them, what is refused, and
// that every number that moves is in the change log with its value before and after.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';

let live = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `pr${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
const OWNER_PW = 'Correct-Horse-9';
const ctx = {};
const call = (base, H, method, p, body) =>
  fetch(base + p, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
const adminCall = (method, p, body) => call(live, ctx.H, method, p, body);
const auditRows = () => prisma.auditLog.findMany({ where: { entityType: 'PlatformRule' }, orderBy: { createdAt: 'desc' } });

before(async () => {
  ({ api: live } = await startApi({}));
  await prisma.platformAdmin.create({
    data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(live + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };

  // A clinic owner, to prove the numbers are the administrator's business alone.
  const gov = await prisma.governorate.create({ data: { nameAr: `ك-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'م' } });
  ctx.village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'ق' } });
  ctx.org = await prisma.organization.create({ data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  ctx.user = await prisma.user.create({
    data: { email: `owner-${tag}@s.test`, displayName: 'مالك', passwordHash: await argon2.hash(OWNER_PW), status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: ctx.user.id, organizationId: ctx.org.id, branchId: null, role: 'OWNER', status: 'ACTIVE' },
  });
  const ur = await fetch(live + '/auth/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ identifier: `owner-${tag}@s.test`, password: OWNER_PW }),
  });
  assert.ok(ur.ok, 'owner login ' + ur.status);
  ctx.ownerH = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await ur.json()).accessToken };
});

after(async () => {
  await prisma.platformRule.deleteMany({ where: { id: 'rules' } });
  await prisma.auditLog.deleteMany({ where: { entityType: 'PlatformRule' } });
  await prisma.organizationMembership.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.organization.deleteMany({ where: { id: ctx.org.id } });
  await prisma.user.deleteMany({ where: { email: `owner-${tag}@s.test` } });
  await prisma.village.deleteMany({ where: { id: ctx.village.id } });
  await prisma.platformAdmin.deleteMany({ where: { email: `${tag}@s.test` } });
  await prisma.$disconnect();
});

test('only an administrator may read the rules or change one', async () => {
  assert.equal((await call(live, J, 'GET', '/platform-admin/manage/rules')).status, 401);
  assert.equal((await call(live, J, 'PATCH', '/platform-admin/manage/rules', { sessionHours: 6 })).status, 401);
  const byOwner = await call(live, ctx.ownerH, 'PATCH', '/platform-admin/manage/rules', { sessionHours: 6 });
  assert.ok([401, 403].includes(byOwner.status), 'a clinic owner is not an administrator: ' + byOwner.status);
});

test('a platform that never saved a rule reads the shipped numbers, with their labels and limits', async () => {
  const res = await adminCall('GET', '/platform-admin/manage/rules');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.rules.length, 20);
  assert.equal(body.values.maxActiveBookingsPerPhone, 5);
  assert.equal(body.values.pendingRequestTtlHours, 48);
  assert.equal(body.values.sessionHours, 12);
  assert.equal(body.values.reminderFromMinute, 545);
  const reminder = body.rules.find((rule) => rule.key === 'reminderFromMinute');
  assert.equal(reminder.clock, true);
  assert.equal(reminder.valueClock, '09:05');
  assert.ok(body.rules.every((rule) => rule.label && rule.min <= rule.default && rule.default <= rule.max));
  assert.ok(
    body.rules.every((rule) => rule.isDefault === true),
    'nothing has been saved yet',
  );
});

test('he moves a number, it is in force, and the log carries the before and the after', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/rules', { sessionHours: 8, reason: 'جلسة أقصر للعيادات' });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.values.sessionHours, 8);
  assert.equal(body.changed, 1);

  const rows = await auditRows();
  const row = rows.find((entry) => entry.metadata.field === 'sessionHours');
  assert.ok(row, 'the change is in the log');
  assert.deepEqual([row.metadata.from, row.metadata.to], [12, 8]);
  assert.equal(row.reason, 'جلسة أقصر للعيادات');
  assert.equal(row.actorType, 'ADMIN');
  assert.equal(row.action, 'PLATFORM_RULE_CHANGED');
});

test('a clock rule saves as a minute of the day and reads back as a clock', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/rules', { reminderFromMinute: 8 * 60 });
  assert.equal(res.status, 200);
  const body = await res.json();
  const reminder = body.rules.find((rule) => rule.key === 'reminderFromMinute');
  assert.equal(reminder.value, 480);
  assert.equal(reminder.valueClock, '08:00');
  assert.equal(reminder.isDefault, false);
});

test('a value outside its range, or one that is not a whole number, is refused and nothing moves', async () => {
  const before = await (await adminCall('GET', '/platform-admin/manage/rules')).json();
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/rules', { maxActiveBookingsPerPhone: 0 })).status, 400);
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/rules', { maxActiveBookingsPerPhone: 51 })).status, 400);
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/rules', { sessionHours: 2.5 })).status, 400);
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/rules', { nonsense: 4 })).status, 400);
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/rules', { reminderFromMinute: 2000 })).status, 400);
  const after = await (await adminCall('GET', '/platform-admin/manage/rules')).json();
  assert.deepEqual(after.values, before.values, 'every refusal left the rules exactly as they were');
});

test('two windows that contradict each other are refused by name, and nothing is written', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/rules', {
    reminderFromMinute: 20 * 60,
    reminderToMinute: 8 * 60,
  });
  assert.equal(res.status, 400);
  assert.match((await res.json()).message, /نافذة التذكيرات/);
  const after = await (await adminCall('GET', '/platform-admin/manage/rules')).json();
  assert.equal(after.values.reminderFromMinute, 480, 'the value from the previous save is still the one in force');
});

test('a save that moves nothing writes no row and says so', async () => {
  const countBefore = (await auditRows()).length;
  const res = await adminCall('PATCH', '/platform-admin/manage/rules', { sessionHours: 8 });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).changed, 0);
  assert.equal((await auditRows()).length, countBefore);
});

test('clearing a number puts it back on the shipped value, and the log records the move', async () => {
  const cleared = await adminCall('PATCH', '/platform-admin/manage/rules', { sessionHours: null, reminderFromMinute: null });
  assert.equal(cleared.status, 200);
  const row = (await auditRows()).find((entry) => entry.metadata.field === 'sessionHours');
  assert.deepEqual([row.metadata.from, row.metadata.to], [8, 12], 'the log says what it was and what it became');
  const body = await (await adminCall('GET', '/platform-admin/manage/rules')).json();
  assert.equal(body.values.sessionHours, 12);
  assert.equal(body.values.reminderFromMinute, 545);
  assert.ok(body.rules.every((rule) => rule.isDefault === true));
});

test('the password minimum is one number the panel owns, and it reaches the policy', async () => {
  const saved = await adminCall('PATCH', '/platform-admin/manage/rules', { passwordMinLength: 16, reason: 'سياسة أقوى' });
  assert.equal(saved.status, 200);
  const row = (await auditRows()).find((entry) => entry.metadata.field === 'passwordMinLength');
  assert.ok(row, 'the move is in the log');
  assert.deepEqual([row.metadata.from, row.metadata.to], [12, 16]);

  // The public read is what a form hint is built from, so it has to carry the value in force.
  const pub = await (await call(live, J, 'GET', '/public/platform-rules')).json();
  assert.equal(pub.passwordMinLength, 16);

  // And the rule reaches the policy that every password in the platform goes through.
  const { passwordProblem } = await import('../dist/auth/password-policy.js');
  const twelve = 'Abcdefgh1234';
  assert.ok(passwordProblem(twelve, { email: 'someone@example.com' }, 12) === null, 'twelve letters were fine before');
  assert.match(passwordProblem(twelve, { email: 'someone@example.com' }, 16), /16 حرف/);

  // Back to the shipped value, so the rest of the suite reads the state the site ships with.
  await adminCall('PATCH', '/platform-admin/manage/rules', { passwordMinLength: null });
  assert.equal((await (await call(live, J, 'GET', '/public/platform-rules')).json()).passwordMinLength, 12);
});

test('a rate limit out of range is refused by name, and the saved value stays', async () => {
  const before = (await (await adminCall('GET', '/platform-admin/manage/rules')).json()).values.patientEntryPerHour;
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/rules', { patientEntryPerHour: 0 })).status, 400);
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/rules', { patientEntryPerHour: 501 })).status, 400);
  const after = (await (await adminCall('GET', '/platform-admin/manage/rules')).json()).values.patientEntryPerHour;
  assert.equal(after, before);
});
