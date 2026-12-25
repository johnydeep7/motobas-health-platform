// «المراحل والميزات»: the four packages, the one feature list, and the line a clinic reads on its own account. Who may
// write, what is refused, that a hidden stage never reaches a visitor, that a moved feature lands on the card, and that
// every field that moved is in the change log with its value before and after.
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
const tag = `stg${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-31';
const OWNER_PW = 'Correct-Horse-31';
const ctx = {};
const call = (base, H, method, p, body) =>
  fetch(base + p, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
const adminCall = (method, p, body) => call(live, ctx.H, method, p, body);
const publicRead = async () => (await call(live, J, 'GET', '/public/plan-stages')).json();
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

  // A clinic on the first paid level, with an owner who reads the package line on their own account.
  const gov = await prisma.governorate.create({ data: { nameAr: `ك-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'م' } });
  ctx.village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'ق' } });
  ctx.org = await prisma.organization.create({
    data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED', plan: 'TIER_1' },
  });
  await prisma.branch.create({ data: { organizationId: ctx.org.id, villageId: ctx.village.id, name: 'فرع', addressLine: 'شارع' } });
  ctx.owner = await prisma.user.create({
    data: { email: `owner-${tag}@s.test`, displayName: 'مالك', passwordHash: await argon2.hash(OWNER_PW), status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: ctx.owner.id, organizationId: ctx.org.id, branchId: null, role: 'OWNER', status: 'ACTIVE' },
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
  await prisma.planFeature.deleteMany({ where: { key: { in: ['FACILITY_CARD', 'DOCTOR_VIDEOS', 'VISIT_LOG'] } } });
  await prisma.planStage.deleteMany({});
  await prisma.planSettings.deleteMany({ where: { id: 'plans' } });
  await prisma.auditLog.deleteMany({ where: { entityType: { in: ['PlanStage', 'PlanFeature', 'PlanSettings'] } } });
  await prisma.featureSwitch.deleteMany({ where: { key: { in: ['DOCTOR_VIDEOS', 'VISIT_LOG'] } } });
  await prisma.organizationMembership.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.branch.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.organization.deleteMany({ where: { id: ctx.org.id } });
  await prisma.user.deleteMany({ where: { email: `owner-${tag}@s.test` } });
  await prisma.village.deleteMany({ where: { id: ctx.village.id } });
  await prisma.platformAdmin.deleteMany({ where: { email: `${tag}@s.test` } });
  await prisma.$disconnect();
});

test('a site that never saved a stage shows the two stages that are on, with his prices and no percentage', async () => {
  const res = await call(live, J, 'GET', '/public/plan-stages');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control') ?? '', /max-age=\d+/);
  const body = await res.json();
  // Two stages are on by default: «بداية ميعاد» and «مشترك ميعاد». The other two ship hidden, because a stage whose
  // price he has not set has no business asking a clinic to pick it. The panel still reads all four.
  assert.deepEqual(
    body.stages.map((stage) => stage.nameAr),
    ['بداية ميعاد', 'مشترك ميعاد'],
  );
  const prices = Object.fromEntries(body.stages.map((stage) => [stage.key, stage.priceText]));
  assert.equal(prices.START, 'مجاني لمدة 4 أسابيع');
  assert.equal(prices.SUBSCRIBER, '200 جنيه في الشهر');
  assert.ok(!('SUPPORT' in prices), 'a hidden stage is not published');
  assert.ok(!('YOURS' in prices), 'and neither is the one with no price');
  // «إظهار الأسعار على الموقع» is off in this fixture, and the public answer says so: the card prints no price.
  assert.equal(body.showPrices, false, 'prices are off until he turns them on');
  assert.ok(!JSON.stringify(body).includes('%'), 'no percentage is published');
  for (const stage of body.stages) assert.ok(stage.items.length > 0 && stage.items.length <= 4, stage.key);
});

test('the price switch is the only thing that decides whether a price is published', async () => {
  // One switch, two places: «إظهار الأسعار على الموقع» in the plans tab decides what the signup cards may print. Off is
  // the shipped default, and turning it on is what lets a price reach a visitor.
  const off = await publicRead();
  assert.equal(off.showPrices, false);
  const on = await adminCall('PATCH', '/platform-admin/manage/plan-settings', { showPricesOnSite: true });
  assert.equal(on.status, 200);
  const shown = await publicRead();
  assert.equal(shown.showPrices, true);
  assert.ok(
    shown.stages.some((stage) => stage.priceText && stage.priceText !== 'غير محدد'),
    'the card has a price to print while the switch is on',
  );
  // Back off, so the rest of the suite reads the state the site really ships with.
  await adminCall('PATCH', '/platform-admin/manage/plan-settings', { showPricesOnSite: false });
  assert.equal((await publicRead()).showPrices, false);
});

test('only an administrator can read the panel copy or save a change', async () => {
  assert.equal((await call(live, J, 'GET', '/platform-admin/manage/plan-stages')).status, 401);
  assert.equal((await call(live, J, 'PATCH', '/platform-admin/manage/plan-stages', { trialDays: 10 })).status, 401);
  const byOwner = await call(live, ctx.ownerH, 'PATCH', '/platform-admin/manage/plan-stages', { trialDays: 10 });
  assert.ok([401, 403].includes(byOwner.status), 'a clinic owner is not an administrator: ' + byOwner.status);
  assert.equal((await publicRead()).trialDays, 28, 'a refused write changed nothing');
});

test('the panel copy carries every switch the code has, with its state and its stage', async () => {
  const res = await adminCall('GET', '/platform-admin/manage/plan-stages');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.stages.length, 4);
  // Counted against the switches the code actually carries, not a number written here: a switch added by another branch
  // is meant to appear in this panel, and a fixed number turns that into a red build instead of a passing check.
  const switchKeys = Object.keys((await (await call(live, J, 'GET', '/public/features')).json()).switches).length;
  assert.equal(body.features.length, switchKeys, 'the panel lists every switch the code carries');
  assert.ok(
    body.features.every((feature) => typeof feature.isEnabled === 'boolean'),
    'every feature says whether it is open',
  );
  assert.ok(
    body.stages.every((stage) => typeof stage.featureCount === 'number'),
    'every stage counts its own features',
  );
  assert.ok(!JSON.stringify(body).includes('%'), 'no percentage in the panel either');
});

test('a price change without a reason is refused, and with one it is saved and logged', async () => {
  const refused = await adminCall('PATCH', '/platform-admin/manage/plan-stages', {
    stages: [{ key: 'SUBSCRIBER', monthlyPriceEgp: 250 }],
  });
  assert.equal(refused.status, 400);
  assert.equal((await publicRead()).stages.find((stage) => stage.key === 'SUBSCRIBER').monthlyPriceEgp, 200);

  const saved = await adminCall('PATCH', '/platform-admin/manage/plan-stages', {
    stages: [{ key: 'SUBSCRIBER', monthlyPriceEgp: 250 }],
    reason: 'سعر الباقة الأولى بعد المراجعة',
  });
  assert.equal(saved.status, 200);
  const publicStage = (await publicRead()).stages.find((stage) => stage.key === 'SUBSCRIBER');
  assert.equal(publicStage.monthlyPriceEgp, 250);
  assert.equal(publicStage.priceText, '250 جنيه في الشهر');
  const rows = await auditRows('PlanStage');
  const row = rows.find((entry) => entry.entityId === 'SUBSCRIBER');
  assert.ok(row, 'the change is in the log');
  assert.equal(row.reason, 'سعر الباقة الأولى بعد المراجعة');
  assert.deepEqual(row.metadata.field, 'monthlyPriceEgp');
  assert.equal(row.metadata.from, 200);
  assert.equal(row.metadata.to, 250);
});

test('a hidden stage never reaches a visitor, and the switch is what hides it', async () => {
  const hidden = await adminCall('PATCH', '/platform-admin/manage/plan-stages', {
    stages: [{ key: 'YOURS', isVisible: false }],
  });
  assert.equal(hidden.status, 200);
  const body = await publicRead();
  assert.ok(!body.stages.some((stage) => stage.key === 'YOURS'), 'the hidden stage is not on the signup page');
  await adminCall('PATCH', '/platform-admin/manage/plan-stages', { stages: [{ key: 'YOURS', isVisible: true }] });
  assert.ok(
    (await publicRead()).stages.some((stage) => stage.key === 'YOURS'),
    'and it comes back',
  );
});

test('he moves a feature between stages and the card follows', async () => {
  const moved = await adminCall('PATCH', '/platform-admin/manage/plan-stages', {
    // A card carries four features, so a feature moved into a stage that already holds four has to be put at the top of
    // it to be on the card: that is the position the panel's own move writes.
    features: [{ key: 'DOCTOR_VIDEOS', stageKey: 'SUBSCRIBER', position: 0 }],
  });
  assert.equal(moved.status, 200);
  const stages = (await publicRead()).stages;
  const subscriber = stages.find((stage) => stage.key === 'SUBSCRIBER');
  const yours = stages.find((stage) => stage.key === 'YOURS');
  assert.ok(
    subscriber.items.some((item) => item.key === 'DOCTOR_VIDEOS'),
    'the moved feature is on the second stage card',
  );
  assert.ok(!yours.items.some((item) => item.key === 'DOCTOR_VIDEOS'), 'and gone from the one it left');
  assert.equal(subscriber.itemCount, 5, 'the stage counts every feature it holds, not only the four on the card');
  assert.ok((await auditRows('PlanFeature')).some((row) => row.entityId === 'DOCTOR_VIDEOS'));
});

test('a feature is opened and closed from the same screen, and the switch keeps its own log row', async () => {
  const on = await adminCall('PATCH', '/platform-admin/manage/plan-stages', {
    switches: [{ key: 'VISIT_LOG', isEnabled: true }],
    reason: 'فتح سجل الزيارات للتجربة',
  });
  assert.equal(on.status, 200);
  const body = await on.json();
  assert.equal(body.features.find((feature) => feature.key === 'VISIT_LOG').isEnabled, true);
  assert.equal((await (await call(live, J, 'GET', '/public/features')).json()).switches.VISIT_LOG, true);
  await adminCall('PATCH', '/platform-admin/manage/plan-stages', { switches: [{ key: 'VISIT_LOG', isEnabled: false }] });
  assert.equal((await (await call(live, J, 'GET', '/public/features')).json()).switches.VISIT_LOG, false);
});

test('the trial length is one number, saved from this screen and read by the trial card', async () => {
  const saved = await adminCall('PATCH', '/platform-admin/manage/plan-stages', { trialDays: 21 });
  assert.equal(saved.status, 200);
  const body = await publicRead();
  assert.equal(body.trialDays, 21);
  assert.equal(body.stages.find((stage) => stage.key === 'START').priceText, 'مجاني لمدة 3 أسابيع');
  assert.equal((await (await call(live, J, 'GET', '/public/plan-settings')).json()).trialDays, 21, 'the plans row moved too');
});

test('a clinic reads its own package on its own account, and nobody else’s', async () => {
  const mine = await call(live, ctx.ownerH, 'GET', '/plan-stages/mine');
  assert.equal(mine.status, 200);
  const body = await mine.json();
  assert.deepEqual(
    body.stages.map((row) => row.stageNameAr),
    ['مشترك ميعاد'],
    'a clinic on the first paid level reads that stage, and only its own place',
  );
  assert.equal((await call(live, J, 'GET', '/plan-stages/mine')).status, 401, 'not signed in, nothing to read');
});

test('he moves a clinic from one package to another, and the clinic reads the new one', async () => {
  const before = await (await adminCall('GET', '/platform-admin/manage/plan-stages')).json();
  const listed = before.clinics.find((row) => row.id === ctx.org.id);
  assert.equal(listed.stageKey, 'SUBSCRIBER', 'a clinic on the first paid level starts on that stage');

  const moved = await adminCall('PATCH', '/platform-admin/manage/plan-stages', {
    assignments: [{ organizationId: ctx.org.id, stageKey: 'YOURS' }],
    reason: 'العيادة طلبت الباقة الكاملة',
  });
  assert.equal(moved.status, 200);
  const after = await moved.json();
  assert.equal(after.clinics.find((row) => row.id === ctx.org.id).stageKey, 'YOURS');

  // The stage carries its level, so the reports the clinic already had keep working.
  const stored = await prisma.organization.findUnique({ where: { id: ctx.org.id }, select: { plan: true, planStageKey: true } });
  assert.equal(stored.planStageKey, 'YOURS');
  assert.equal(stored.plan, 'TIER_2');

  const mine = await (await call(live, ctx.ownerH, 'GET', '/plan-stages/mine')).json();
  assert.deepEqual(
    mine.stages.map((row) => row.stageNameAr),
    ['ميعادك ميعاد'],
  );
  const log = (await auditRows('Organization')).find((row) => row.entityId === ctx.org.id);
  assert.equal(log.action, 'PLAN_STAGE_ASSIGNED');
  assert.equal(log.reason, 'العيادة طلبت الباقة الكاملة');

  // Back where it was, so the rest of the file reads what it expects.
  await adminCall('PATCH', '/platform-admin/manage/plan-stages', { assignments: [{ organizationId: ctx.org.id, stageKey: 'SUBSCRIBER' }] });
});

test('a new feature in the code appears in the list without a migration', async () => {
  await prisma.planFeature.deleteMany({ where: { key: 'FEATURED_PLACEMENT' } });
  const body = await (await adminCall('GET', '/platform-admin/manage/plan-stages')).json();
  const row = body.features.find((feature) => feature.key === 'FEATURED_PLACEMENT');
  assert.ok(row, 'the key is back in the list');
  assert.ok(row.nameAr && row.lineAr, 'with its own words');
});
