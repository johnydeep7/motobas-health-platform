// «تقارير المؤسسة»: which blocks a clinic's own screen shows. Who may write, what is refused, and that the public read
// the clinic's screen uses carries only the list of hidden keys.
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
const tag = `rs${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-17';
const ctx = {};
const call = (base, H, method, p, body) =>
  fetch(base + p, { method, headers: H, body: body === undefined ? undefined : JSON.stringify(body) });
const adminCall = (method, p, body) => call(live, ctx.H, method, p, body);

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
});

after(async () => {
  await prisma.reportSettings.deleteMany({ where: { id: 'reports' } });
  await prisma.auditLog.deleteMany({ where: { entityType: 'ReportSettings' } });
  await prisma.platformAdmin.deleteMany({ where: { email: `${tag}@s.test` } });
  await prisma.$disconnect();
});

test('a site that never saved a switch shows every report', async () => {
  const res = await call(live, J, 'GET', '/public/report-switches');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control') ?? '', /max-age=\d+/);
  assert.deepEqual(await res.json(), { hidden: [] });
});

test('only an administrator can read the panel copy or change a switch', async () => {
  assert.equal((await call(live, J, 'GET', '/platform-admin/manage/report-switches')).status, 401);
  assert.equal((await call(live, J, 'PATCH', '/platform-admin/manage/report-switches', { hidden: ['forecast'] })).status, 401);
  assert.deepEqual(await (await call(live, J, 'GET', '/public/report-switches')).json(), { hidden: [] }, 'a refused write changed nothing');
});

test('he switches two reports off, the clinic screen stops seeing them, and the change is audited', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/report-switches', { hidden: ['forecast', 'peak'] });
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).hidden, ['forecast', 'peak']);
  assert.deepEqual(await (await call(live, J, 'GET', '/public/report-switches')).json(), { hidden: ['forecast', 'peak'] });
  const audit = await prisma.auditLog.findFirst({
    where: { action: 'REPORT_SWITCHES_UPDATED', entityType: 'ReportSettings' },
    orderBy: { createdAt: 'desc' },
  });
  assert.ok(audit, 'the change was audited');
  assert.deepEqual(audit.metadata.to, ['forecast', 'peak']);
});

test('the panel lists every report with the words it shows', async () => {
  const panel = await (await adminCall('GET', '/platform-admin/manage/report-switches')).json();
  assert.equal(panel.keys.length, 7);
  assert.deepEqual(panel.hidden, ['forecast', 'peak']);
  assert.ok(panel.keys.every((row) => row.key && row.label));
});

test('a report that does not exist is refused, and duplicates collapse', async () => {
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/report-switches', { hidden: ['nonsense'] })).status, 400);
  assert.equal((await adminCall('PATCH', '/platform-admin/manage/report-switches', { hidden: 'forecast' })).status, 400);
  assert.deepEqual(
    await (await call(live, J, 'GET', '/public/report-switches')).json(),
    { hidden: ['forecast', 'peak'] },
    'a refused save changed nothing',
  );
  const deduped = await adminCall('PATCH', '/platform-admin/manage/report-switches', { hidden: ['today', 'today'] });
  assert.equal(deduped.status, 200);
  assert.deepEqual((await deduped.json()).hidden, ['today']);
});

test('clearing the list brings every report back', async () => {
  const res = await adminCall('PATCH', '/platform-admin/manage/report-switches', { hidden: [] });
  assert.equal(res.status, 200);
  assert.deepEqual(await (await res.json()).hidden, []);
  assert.deepEqual(await (await call(live, J, 'GET', '/public/report-switches')).json(), { hidden: [] });
});

// ---- Per clinic: the owner's list is the ceiling, and a clinic hides what he left available. ----

async function fixtureOrg(suffix) {
  const password = 'Example-Test-Correct-Password-77';
  const gov = await prisma.governorate.create({ data: { nameAr: `محافظة ${tag}${suffix}` } });
  const district = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: district.id, nameAr: 'مطوبس' } });
  const org = await prisma.organization.create({ data: { name: `عيادة ${tag}${suffix}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع' },
  });
  const owner = await prisma.user.create({
    data: {
      email: `owner-${tag}-${suffix}@test.invalid`,
      displayName: 'مالك',
      passwordHash: await argon2.hash(password),
      status: 'ACTIVE',
    },
  });
  await prisma.organizationMembership.create({
    data: { userId: owner.id, organizationId: org.id, branchId: null, role: 'OWNER', status: 'ACTIVE' },
  });
  const reception = await prisma.user.create({
    data: {
      email: `rec-${tag}-${suffix}@test.invalid`,
      displayName: 'استقبال',
      passwordHash: await argon2.hash(password),
      status: 'ACTIVE',
    },
  });
  await prisma.organizationMembership.create({
    data: { userId: reception.id, organizationId: org.id, branchId: branch.id, role: 'RECEPTION', status: 'ACTIVE' },
  });
  const token = async (email) => await successLogin(email, password);
  return { org, owner, reception, ownerToken: await token(owner.email), receptionToken: await token(reception.email) };
}

async function successLogin(email, password) {
  const res = await fetch(live + '/auth/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ identifier: email, password }),
  });
  assert.ok(res.ok, 'login ' + res.status);
  return (await res.json()).accessToken;
}

test("each clinic hides reports for itself, and the owner's list stays the ceiling", async () => {
  const a = await fixtureOrg('a');
  const b = await fixtureOrg('b');
  const staff = (token) => ({ ...J, authorization: 'Bearer ' + token });
  const read = async (token, orgId) =>
    (await fetch(`${live}/bookings/organizations/${orgId}/report-switches`, { headers: staff(token) })).json();
  const save = (token, orgId, hidden) =>
    fetch(`${live}/bookings/organizations/${orgId}/report-switches`, {
      method: 'PATCH',
      headers: staff(token),
      body: JSON.stringify({ hidden }),
    });

  // Nothing saved anywhere: every clinic sees everything the owner allows.
  assert.deepEqual(await read(a.ownerToken, a.org.id), { hidden: [], locked: [], own: [], aimed: [] });

  // Clinic A hides the forecast. It is gone for A, untouched for B.
  const saved = await save(a.ownerToken, a.org.id, ['forecast']);
  assert.equal(saved.status, 200);
  assert.deepEqual((await saved.json()).hidden, ['forecast']);
  assert.deepEqual((await read(a.ownerToken, a.org.id)).hidden, ['forecast']);
  assert.deepEqual((await read(b.ownerToken, b.org.id)).hidden, [], 'the other clinic still sees it');

  // The owner closes «أوقات الزحمة» from above: it is locked for both, and A keeps its own forecast hidden.
  await adminCall('PATCH', '/platform-admin/manage/report-switches', { hidden: ['peak'] });
  const aAfter = await read(a.ownerToken, a.org.id);
  assert.deepEqual(aAfter.locked, ['peak']);
  assert.deepEqual([...aAfter.hidden].sort(), ['forecast', 'peak']);
  assert.deepEqual((await read(b.ownerToken, b.org.id)).hidden, ['peak'], 'B sees only what the owner closed');

  // A clinic cannot open a report the owner closed.
  const refused = await save(b.ownerToken, b.org.id, ['peak']);
  assert.equal(refused.status, 400);
  assert.match(JSON.stringify(await refused.json()), /مقفول/);

  // A branch member reads the clinic's list but does not change it: the list is the clinic's, not one branch's.
  assert.equal(
    (await fetch(`${live}/bookings/organizations/${a.org.id}/report-switches`, { headers: staff(a.receptionToken) })).status,
    200,
  );
  assert.equal((await save(a.receptionToken, a.org.id, ['stats'])).status, 403);

  // A clinic that saves an empty list is back to exactly what the owner allows.
  const cleared = await save(a.ownerToken, a.org.id, []);
  assert.deepEqual((await cleared.json()).hidden, ['peak']);
  await adminCall('PATCH', '/platform-admin/manage/report-switches', { hidden: [] });
  assert.deepEqual((await read(a.ownerToken, a.org.id)).hidden, []);

  // The owner aims the same switch at one clinic from «يطبّق على: منشأة معينة»: it closes for A alone.
  const aimed = await adminCall('PATCH', `/platform-admin/manage/report-switches/organization/${a.org.id}`, { hidden: ['rates'] });
  assert.equal(aimed.status, 200);
  assert.deepEqual((await aimed.json()).hidden, ['rates']);
  const aAimed = await read(a.ownerToken, a.org.id);
  assert.deepEqual(aAimed.locked, ['rates']);
  assert.deepEqual((await read(b.ownerToken, b.org.id)).locked, [], 'the other clinic is untouched by a per-clinic lock');
  assert.equal((await save(a.ownerToken, a.org.id, ['rates'])).status, 400, 'a clinic cannot open what the owner closed for it');

  const orgIds = [a.org.id, b.org.id];
  await prisma.organizationMembership.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.branch.deleteMany({ where: { organizationId: { in: orgIds } } });
  await prisma.organization.deleteMany({ where: { id: { in: orgIds } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: `owner-${tag}` } } });
  await prisma.user.deleteMany({ where: { email: { startsWith: `rec-${tag}` } } });
});
