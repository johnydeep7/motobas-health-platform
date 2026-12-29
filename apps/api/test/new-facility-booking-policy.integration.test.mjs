// «المنشأة الجديدة تبدأ إزاي»: the policy is one row the owner writes in «قواعد المنصة», and every door that creates a
// facility asks it instead of hardcoding an answer.
//
// What this suite proves, end to end against a real database and a running API:
//   - a platform that never chose reads «حجز مباشر», and a facility added from the panel takes it;
//   - the owner sets «طلب حجز», it is in force on the next read, and the change log carries the before, the after and
//     the reason;
//   - a facility added after that change opens on the new policy;
//   - an explicit choice on the add form wins over the policy;
//   - a facility that existed before the change is not touched by it — this is the promise the panel makes when it says
//     «المنشآت الموجودة مش بتتغير»;
//   - a value that is not one of the two choices is refused and nothing moves.
// The rule row is put back to «لم يُختر» at the end, because it is one row for the whole platform and the suites that
// follow read the same database.
// Needs PostgreSQL with migrations applied and `npm run build:api`. Run through `npm run test:integration`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `nf${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-21';
const ctx = { created: [] };

const call = (method, path, body) =>
  fetch(API + path, {
    method,
    headers: ctx.H,
    body: body === undefined ? (method === 'GET' ? undefined : '{}') : JSON.stringify(body),
  });

const addFacility = async (extra = {}) => {
  const res = await call('POST', '/platform-admin/manage/organizations', {
    name: `منشأة ${randomUUID().slice(0, 8)} ${tag}`,
    type: 'CLINIC',
    status: 'VERIFIED',
    ...extra,
  });
  const text = await res.text();
  assert.ok(res.ok, `add facility ${res.status}: ${text}`);
  const body = JSON.parse(text);
  ctx.created.push(body.organization.id);
  return body.organization;
};

const rules = async () => {
  const res = await call('GET', '/platform-admin/manage/rules');
  assert.equal(res.status, 200);
  return res.json();
};

before(async () => {
  ({ api: API } = await startApi({ env: { DISABLE_AUTOMATION_JOBS: 'true' } }));
  await prisma.platformAdmin.create({
    data: { email: `adm-${tag}@s.test`, displayName: 'المالك', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const login = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `adm-${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(login.ok, 'admin login ' + login.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await login.json()).accessToken };
  // The row is one for the whole platform: start from «never chose», whatever a previous run left behind.
  await call('PATCH', '/platform-admin/manage/rules', { newFacilityBookingAcceptance: null });
});

after(async () => {
  // No HTTP here: the helper's own root-level `after` stops the server, and it was registered before this one, so it
  // has already run by now. The rule is put back inside the last test, while the API is still answering.
  try {
    if (ctx.created.length) await prisma.organization.deleteMany({ where: { id: { in: ctx.created } } });
  } catch {
    /* a leftover facility in a test database is not a finding */
  }
  await prisma.$disconnect();
});

test('a platform that never chose reads «حجز مباشر», and a facility added from the panel takes it', async () => {
  const before = await rules();
  assert.equal(before.newFacilityBookingAcceptance.value, 'AUTO', 'the shipped answer is a confirmed appointment');
  assert.equal(before.newFacilityBookingAcceptance.saved, null, 'nothing is stored until he chooses');
  assert.equal(before.newFacilityBookingAcceptance.isDefault, true);
  assert.equal(before.newFacilityBookingAcceptance.default, 'AUTO');
  assert.deepEqual(
    before.newFacilityBookingAcceptance.options.map((option) => option.value),
    ['AUTO', 'CONFIRM'],
    'two choices, the same two words the facility switch uses',
  );

  const org = await addFacility();
  assert.equal(org.bookingAcceptance, 'AUTO', 'a facility added from here stores the policy it opened with');
  ctx.beforeOrgId = org.id;
});

test('he sets «طلب حجز», it is in force, and the log carries the before, the after and the reason', async () => {
  const reason = 'عيادات بتأكد المواعيد بنفسها';
  const res = await call('PATCH', '/platform-admin/manage/rules', { newFacilityBookingAcceptance: 'CONFIRM', reason });
  const text = await res.text();
  assert.equal(res.status, 200, text);
  const body = JSON.parse(text);
  assert.equal(body.newFacilityBookingAcceptance.value, 'CONFIRM', 'in force at once');
  assert.equal(body.newFacilityBookingAcceptance.saved, 'CONFIRM');
  assert.equal(body.newFacilityBookingAcceptance.isDefault, false);
  assert.ok(body.changed >= 1, 'the save counts the change');

  const row = await prisma.auditLog.findFirst({
    where: { entityType: 'PlatformRule', action: 'PLATFORM_RULE_CHANGED' },
    orderBy: { createdAt: 'desc' },
  });
  assert.ok(row, 'the change is in the log');
  assert.equal(row.metadata.field, 'newFacilityBookingAcceptance');
  assert.deepEqual([row.metadata.from, row.metadata.to], ['AUTO', 'CONFIRM']);
  assert.equal(row.reason, reason);
  assert.equal(row.actorType, 'ADMIN');

  const after = await rules();
  assert.equal(after.newFacilityBookingAcceptance.value, 'CONFIRM', 'the next read sees it too');
});

test('a facility added after the change opens on the new policy', async () => {
  const org = await addFacility();
  assert.equal(org.bookingAcceptance, 'CONFIRM', 'it follows what the owner set, without anyone choosing per facility');
});

test('an explicit choice on the add form wins over the policy', async () => {
  const org = await addFacility({ bookingAcceptance: 'AUTO' });
  assert.equal(org.bookingAcceptance, 'AUTO', 'the form may name this facility its own policy');
  assert.equal((await rules()).newFacilityBookingAcceptance.value, 'CONFIRM', 'and the platform policy is unchanged by it');
});

test('a facility that existed before the change is not touched by it', async () => {
  const before = await prisma.organization.findUnique({ where: { id: ctx.beforeOrgId }, select: { bookingAcceptance: true } });
  assert.equal(before.bookingAcceptance, 'AUTO', 'the facility added before the change keeps what it opened with');

  // A facility that never stored a policy at all stays without one: nothing is written over it by reading the rule.
  const untouched = await prisma.organization.create({
    data: { name: `قديمة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' },
  });
  ctx.created.push(untouched.id);
  assert.equal(untouched.bookingAcceptance, null);
  const again = await prisma.organization.findUnique({ where: { id: untouched.id }, select: { bookingAcceptance: true } });
  assert.equal(again.bookingAcceptance, null, 'no policy is filled in behind his back');
});

test('a value that is not one of the two choices is refused, and nothing moves', async () => {
  const res = await call('PATCH', '/platform-admin/manage/rules', { newFacilityBookingAcceptance: 'SOMETIMES' });
  assert.equal(res.status, 400, 'only «حجز مباشر» or «طلب حجز»');
  assert.equal((await rules()).newFacilityBookingAcceptance.value, 'CONFIRM', 'the policy in force did not move');
});

// The row is one for the whole platform, and the suites that run after this file read it: put it back on «لم يُختر»
// while the server is still up, so nothing that follows inherits «طلب حجز» from this suite.
test('the platform is left on the shipped answer', async () => {
  const res = await call('PATCH', '/platform-admin/manage/rules', { newFacilityBookingAcceptance: null });
  assert.equal(res.status, 200);
  const body = await rules();
  assert.equal(body.newFacilityBookingAcceptance.value, 'AUTO');
  assert.equal(body.newFacilityBookingAcceptance.saved, null);
});
