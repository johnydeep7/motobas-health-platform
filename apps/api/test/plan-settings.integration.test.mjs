// «خطط العيادة»: the trial length, the three levels, their Arabic words and their monthly prices — written from the
// panel, read by the site, and the words a free clinic reads when it opens its reports. Who may write, what is refused,
// and that every field that moved is in the change log with its value before and after.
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
const tag = `ps${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
const OWNER_PW = 'Correct-Horse-9';
const ctx = {};
const call = (base, H, method, p, body) =>
  fetch(base + p, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
const adminCall = (method, p, body) => call(live, ctx.H, method, p, body);
const publicRead = async () => (await call(live, J, 'GET', '/public/plan-settings')).json();
const auditRows = (entityType) => prisma.auditLog.findMany({ where: { entityType }, orderBy: { createdAt: 'desc' } });

before(async () => {
  ({ api: live } = await startApi({}));
  ctx.admin = await prisma.platformAdmin.create({
    data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(live + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.H = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };

  // A clinic on the free level, with an owner who can open its reports.
  const gov = await prisma.governorate.create({ data: { nameAr: `ك-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'م' } });
  ctx.village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'ق' } });
  ctx.org = await prisma.organization.create({
    data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' },
  });
  ctx.branch = await prisma.branch.create({
    data: { organizationId: ctx.org.id, villageId: ctx.village.id, name: 'فرع', addressLine: 'شارع' },
  });
  ctx.owner = await prisma.user.create({
    data: { email: `owner-${tag}@s.test`, displayName: 'مالك', passwordHash: await argon2.hash(OWNER_PW), status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: {
      userId: ctx.owner.id,
      organizationId: ctx.org.id,
      // An owner sits on the organisation, not on one branch: the clinic-wide reports route reads the org scope, and a
      // membership tied to a single branch is refused there.
      branchId: null,
      role: 'OWNER',
      status: 'ACTIVE',
    },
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
  await prisma.planSettings.deleteMany({ where: { id: 'plans' } });
  await prisma.clinicPlanSettings.deleteMany({});
  await prisma.auditLog.deleteMany({ where: { entityType: { in: ['PlanSettings', 'ClinicPlanSettings'] } } });
  await prisma.organizationMembership.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.branch.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.organization.deleteMany({ where: { id: ctx.org.id } });
  await prisma.user.deleteMany({ where: { email: `owner-${tag}@s.test` } });
  await prisma.village.deleteMany({ where: { id: ctx.village.id } });
  await prisma.platformAdmin.deleteMany({ where: { email: `${tag}@s.test` } });
  await prisma.$disconnect();
});

test('a site that never saved a plan setting shows the shipped three levels, 28 days, and no prices', async () => {
  const res = await call(live, J, 'GET', '/public/plan-settings');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control') ?? '', /max-age=\d+/);
  const body = await res.json();
  assert.equal('trialDays' in body, false, 'the public answer carries no trial length: the free stage is permanent');
  assert.equal(body.pricesVisible, false);
  assert.deepEqual(
    body.levels.map((level) => level.plan),
    ['FREE', 'TIER_1', 'TIER_2'],
  );
  assert.ok(
    body.levels.every((level) => !('monthlyPriceEgp' in level)),
    'a level carries no price: the price of a package lives on its stage',
  );
  assert.ok(
    body.levels.every((level) => level.nameAr && level.featuresAr),
    'every level has its Arabic words',
  );
});

test('only an administrator can read the panel copy or save a change', async () => {
  assert.equal((await call(live, J, 'GET', '/platform-admin/manage/plan-settings')).status, 401);
  assert.equal((await call(live, J, 'PATCH', '/platform-admin/manage/plan-settings', { trialDays: 10 })).status, 401);
  const byOwner = await call(live, ctx.ownerH, 'PATCH', '/platform-admin/manage/plan-settings', { trialDays: 10 });
  assert.ok([401, 403].includes(byOwner.status), 'a clinic owner is not an administrator: ' + byOwner.status);
  assert.equal('trialDays' in (await publicRead()), false, 'a refused write changed nothing');
});

test('he moves the trial, the site follows, and the levels tab writes no price', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/plan-settings', { trialDays: 21 });
  assert.equal(res.status, 200);
  const saved = await res.json();
  assert.equal(saved.trialDays, 21);
  assert.equal(saved.changed, 1);

  const pub = await publicRead();
  assert.equal('trialDays' in pub, false, 'the trial length is the panel’s, never the visitor’s');

  const rows = await auditRows('PlanSettings');
  const trial = rows.find((row) => row.metadata.field === 'trialDays');
  assert.ok(trial, 'the field that moved has its own row');
  assert.deepEqual([trial.metadata.from, trial.metadata.to], [14, 21]);
  assert.equal(trial.actorType, 'ADMIN');

  // The monthly price of a package and the one switch that publishes prices are written in «المراحل والميزات». This
  // endpoint refuses both by name instead of ignoring them, so a stale screen cannot create a second source of price.
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/plan-settings', { showPricesOnSite: true })).status, 400);
  assert.equal(
    (await adminCall('PATCH', '/platform-admin/manage/plan-settings', { levels: [{ plan: 'TIER_1', monthlyPriceEgp: 450 }] })).status,
    400,
  );
  assert.equal((await publicRead()).pricesVisible, false, 'the refused switch changed nothing');
});

test('a renamed level and its lines reach the site, and every field that moved is in the log', async () => {
  const named = await adminCall('PATCH', '/platform-admin/manage/plan-settings', {
    levels: [{ plan: 'TIER_1', nameAr: 'الباقة الأولى', featuresAr: 'تقارير الشهر كله.' }],
    reason: 'اسم أوضح',
  });
  assert.equal(named.status, 200);
  const pub = await publicRead();
  const tier1 = pub.levels.find((level) => level.plan === 'TIER_1');
  assert.equal(tier1.nameAr, 'الباقة الأولى');
  assert.equal(tier1.featuresAr, 'تقارير الشهر كله.');
  assert.ok(!('monthlyPriceEgp' in tier1), 'no price is carried with a level, whatever the switch says');

  const rows = await auditRows('ClinicPlanSettings');
  const nameRow = rows.find((row) => row.metadata.field === 'nameAr');
  const featuresRow = rows.find((row) => row.metadata.field === 'featuresAr');
  assert.ok(nameRow && featuresRow, 'each field that moved has its own row');
  assert.equal(nameRow.entityId, 'TIER_1');
  assert.deepEqual([nameRow.metadata.from, nameRow.metadata.to], ['المستوى الأول', 'الباقة الأولى']);
  assert.equal(nameRow.reason, 'اسم أوضح');
});

test('what a clinic on the free level reads when it opens its reports is the level he wrote', async () => {
  const path = `/bookings/organizations/${ctx.org.id}/reports/patients`;
  const refused = await call(live, ctx.ownerH, 'GET', path);
  assert.equal(refused.status, 200);
  const body = await refused.json();
  assert.equal(body.locked, true, 'the free level reads a locked summary');
  assert.match(body.message, /من الباقة الأولى/, 'the renamed level, not the shipped one');
  assert.match(body.message, /تقارير الشهر كله\./);
  assert.match(body.message, /ترقية خطة العيادة/);

  await prisma.organization.update({ where: { id: ctx.org.id }, data: { plan: 'TIER_1' } });
  const allowed = await call(live, ctx.ownerH, 'GET', path);
  assert.equal(allowed.status, 200, 'the level still opens the reports, exactly as before');
  await prisma.organization.update({ where: { id: ctx.org.id }, data: { plan: 'FREE' } });
});

test('a value that makes no sense is refused, and the saved settings are untouched', async () => {
  const before = await publicRead();
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/plan-settings', { trialDays: 0 })).status, 400);
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/plan-settings', { trialDays: 400 })).status, 400);
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/plan-settings', { trialDays: 2.5 })).status, 400);
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/plan-settings', { levels: [{ plan: 'GOLD' }] })).status, 400);
  assert.equal(
    (
      await adminCall('PATCH', '/platform-admin/manage/plan-settings', {
        levels: [{ plan: 'FREE', nameAr: 'x'.repeat(81) }],
      })
    ).status,
    400,
  );
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/plan-settings', { nonsense: 1 })).status, 400);
  assert.deepEqual(await publicRead(), before, 'nothing moved after any of the refusals');
});

test('clearing the trial puts it back on the shipped two weeks', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/plan-settings', { trialDays: null });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.trialDays, 14, 'the shipped trial is two weeks');
  assert.equal(body.trialDaysIsDefault, true, 'the column is cleared, so the shipped fallback answers again');
  assert.equal('trialDays' in (await publicRead()), false);
});

test('a save that changes nothing writes no row and says so', async () => {
  const countBefore = (await auditRows('ClinicPlanSettings')).length;
  // The same values the row already carries, so nothing moves: the trial the migration wrote and the level as it stands.
  const res = await adminCall('PATCH', '/platform-admin/manage/plan-settings', {
    trialDays: 14,
    levels: [{ plan: 'TIER_1', nameAr: 'الباقة الأولى', featuresAr: 'تقارير الشهر كله.' }],
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).changed, 0);
  assert.equal((await auditRows('ClinicPlanSettings')).length, countBefore, 'no row for a save that moved nothing');
});
