// «وحدات العيادة»: the dental and physiotherapy screens, the two switches that open them, and who may touch them.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { login, TEST_PASSWORD as PW } from './helpers/auth.mjs';
import { restoreSwitches } from './helpers/feature-switches.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `cm${randomUUID().slice(0, 6)}`;
const ctx = {};
const call = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });

/** The row the panel writes when the owner opens a switch: the key, the words it shows, and the state. */
const switchOn = (key) =>
  prisma.featureSwitch.upsert({
    where: { key },
    create: { key, labelAr: key, descriptionAr: 'اختبار الوحدة', isEnabled: true },
    update: { isEnabled: true },
  });

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const org = await prisma.organization.create({ data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع' },
  });
  const other = await prisma.organization.create({ data: { name: `عيادة تانية ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });

  const hash = await argon2.hash(PW);
  const mkUser = async (role) => {
    const user = await prisma.user.create({
      data: { email: `${role}-${tag}@t.test`, displayName: role, passwordHash: hash, status: 'ACTIVE' },
    });
    await prisma.organizationMembership.create({
      data: { userId: user.id, organizationId: org.id, branchId: role === 'OWNER' ? null : branch.id, role, status: 'ACTIVE' },
    });
    return { user, session: await login(API, user.email) };
  };
  Object.assign(ctx, { org, branch, other });
  Object.assign(ctx, { owner: await mkUser('OWNER'), reception: await mkUser('RECEPTION'), doctor: await mkUser('DOCTOR') });
});

after(async () => {
  await restoreSwitches(prisma, ['MODULE_DENTAL', 'MODULE_PHYSIO'])();
  await prisma.dentalCase.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.dentalMaterial.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.dentalProcedureTemplate.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.physioPlan.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.physioPackage.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.organizationMembership.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.branch.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.organization.deleteMany({ where: { id: { in: [ctx.org.id, ctx.other.id] } } });
  await prisma.user.deleteMany({ where: { email: { contains: tag } } });
  await prisma.$disconnect();
});

test('a clinic with no kind and no open module has nothing, and says why', async () => {
  const state = await (await call(ctx.owner.session, 'GET', `/organizations/${ctx.org.id}/modules`)).json();
  assert.deepEqual(state, {
    kind: null,
    dental: { platform: false, clinic: false, open: false },
    physio: { platform: false, clinic: false, open: false },
  });

  const denied = await call(ctx.owner.session, 'GET', `/organizations/${ctx.org.id}/modules/dental/materials`);
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).code, 'MODULE_CLOSED');
});

test('both switches are needed: the platform one alone opens nothing', async () => {
  await switchOn('MODULE_DENTAL');
  const stillShut = await call(ctx.owner.session, 'GET', `/organizations/${ctx.org.id}/modules/dental/materials`);
  assert.equal(stillShut.status, 403);

  // The clinic's own flag without a matching kind is still shut: a module whose kind does not match never opens.
  await prisma.organization.update({ where: { id: ctx.org.id }, data: { moduleDental: true, clinicKind: 'PHYSIO' } });
  const wrongKind = await call(ctx.owner.session, 'GET', `/organizations/${ctx.org.id}/modules/dental/materials`);
  assert.equal(wrongKind.status, 403);

  await prisma.organization.update({ where: { id: ctx.org.id }, data: { clinicKind: 'DENTAL' } });
  const open = await call(ctx.owner.session, 'GET', `/organizations/${ctx.org.id}/modules/dental/materials`);
  assert.equal(open.status, 200);
  assert.deepEqual(await open.json(), []);
});

test('the consumables are counted, used one tap at a time, and never go below zero', async () => {
  const created = await call(ctx.owner.session, 'POST', `/organizations/${ctx.org.id}/modules/dental/materials`, {
    nameAr: 'قفازات',
    unitAr: 'علبة',
    quantity: 3,
    minQuantity: 2,
    unitCost: 45,
  });
  const madeMaterial = await created.json();
  assert.equal(created.status, 201, JSON.stringify(madeMaterial));
  const { id } = madeMaterial;

  const listed = await (await call(ctx.owner.session, 'GET', `/organizations/${ctx.org.id}/modules/dental/materials`)).json();
  assert.equal(listed.length, 1);
  // Three in stock with a low mark of two: the panel is told to warn before it runs out, not after.
  assert.deepEqual(listed[0], { id, nameAr: 'قفازات', unitAr: 'علبة', quantity: 3, minQuantity: 2, unitCost: 45, low: false });

  const used = await call(ctx.reception.session, 'POST', `/organizations/${ctx.org.id}/modules/dental/materials/${id}/use`, {
    quantity: 2,
  });
  const afterUse = await used.json();
  assert.equal(used.status, 201, JSON.stringify(afterUse));
  assert.deepEqual(afterUse, { quantity: 1 });

  const tooMany = await call(ctx.reception.session, 'POST', `/organizations/${ctx.org.id}/modules/dental/materials/${id}/use`, {
    quantity: 5,
  });
  assert.equal(tooMany.status, 400);
  assert.equal((await tooMany.json()).code, 'MATERIAL_NOT_ENOUGH');

  const after = await (await call(ctx.owner.session, 'GET', `/organizations/${ctx.org.id}/modules/dental/materials`)).json();
  assert.equal(after[0].quantity, 1);
  assert.equal(after[0].low, true);
});

test('the money screens are the owner’s and the manager’s: reception takes stock out but does not open the books', async () => {
  const byReception = await call(ctx.reception.session, 'GET', `/organizations/${ctx.org.id}/modules/dental/cases`);
  assert.equal(byReception.status, 403);
  const byDoctor = await call(ctx.doctor.session, 'GET', `/organizations/${ctx.org.id}/modules/dental/materials`);
  assert.equal(byDoctor.status, 403);
  const byOwner = await call(ctx.owner.session, 'GET', `/organizations/${ctx.org.id}/modules/dental/cases`);
  assert.equal(byOwner.status, 200);
});

test('a case carries its own money, and the summary is the sum of what was written', async () => {
  const template = await call(ctx.owner.session, 'POST', `/organizations/${ctx.org.id}/modules/dental/templates`, {
    nameAr: 'حشو ضرس',
    defaultPrice: 400,
    materialCost: 90,
  });
  const madeTemplate = await template.json();
  assert.equal(template.status, 201, JSON.stringify(madeTemplate));
  const { id: templateId } = madeTemplate;

  const created = await call(ctx.owner.session, 'POST', `/organizations/${ctx.org.id}/modules/dental/branches/${ctx.branch.id}/cases`, {
    procedureAr: 'حشو ضرس',
    templateId,
    patientLabel: 'حالة ١',
    price: 400,
    materialCost: 90,
    labCost: 60,
    otherCost: 10,
  });
  const madeCase = await created.json();
  assert.equal(created.status, 201, JSON.stringify(madeCase));
  const { id } = madeCase;

  const cases = await (await call(ctx.owner.session, 'GET', `/organizations/${ctx.org.id}/modules/dental/cases`)).json();
  const row = cases.find((item) => item.id === id);
  assert.equal(row.price, 400);
  assert.equal(row.margin, 240);

  const summary = await (await call(ctx.owner.session, 'GET', `/organizations/${ctx.org.id}/modules/dental/summary`)).json();
  assert.deepEqual(summary, { cases: 1, open: 1, revenue: 400, cost: 160, margin: 240 });

  // A case that belongs to another clinic is not reachable through this one.
  const otherClinic = await call(ctx.owner.session, 'PATCH', `/organizations/${ctx.other.id}/modules/dental/cases/${id}`, { price: 1 });
  assert.equal(otherClinic.status, 403);

  const closed = await call(ctx.owner.session, 'PATCH', `/organizations/${ctx.org.id}/modules/dental/cases/${id}`, { status: 'CLOSED' });
  assert.equal(closed.status, 200);
  const afterClose = await (await call(ctx.owner.session, 'GET', `/organizations/${ctx.org.id}/modules/dental/summary`)).json();
  assert.equal(afterClose.open, 0);
});

test('a physiotherapy plan opened from a package takes the package’s sessions and price, and closes itself at the end', async () => {
  await switchOn('MODULE_PHYSIO');
  await prisma.organization.update({ where: { id: ctx.org.id }, data: { modulePhysio: true, clinicKind: 'PHYSIO' } });

  const pack = await call(ctx.owner.session, 'POST', `/organizations/${ctx.org.id}/modules/physio/packages`, {
    nameAr: '١٠ جلسات',
    sessionsCount: 10,
    price: 2500,
  });
  const madePack = await pack.json();
  assert.equal(pack.status, 201, JSON.stringify(madePack));
  const { id: packageId } = madePack;

  // A hand-written count on a package plan is ignored: two numbers about one course is how a patient hears one of them.
  const plan = await call(ctx.reception.session, 'POST', `/organizations/${ctx.org.id}/modules/physio/branches/${ctx.branch.id}/plans`, {
    patientLabel: 'حالة علاج',
    totalSessions: 4,
    packageId,
  });
  const made = await plan.json();
  assert.equal(plan.status, 201, JSON.stringify(made));
  assert.equal(made.totalSessions, 10);
  assert.equal(made.price, 2500);

  const session = await call(ctx.reception.session, 'POST', `/organizations/${ctx.org.id}/modules/physio/plans/${made.id}/sessions`, {});
  const madeSession = await session.json();
  assert.equal(session.status, 201, JSON.stringify(madeSession));
  const { id: sessionId, number } = madeSession;
  assert.equal(number, 1);

  const marked = await call(
    ctx.reception.session,
    'PATCH',
    `/organizations/${ctx.org.id}/modules/physio/plans/${made.id}/sessions/${sessionId}`,
    {
      attended: true,
    },
  );
  const afterMark = await marked.json();
  assert.equal(marked.status, 200, JSON.stringify(afterMark));
  assert.deepEqual(afterMark, { attended: 1, total: 10, done: false });

  const plans = await (await call(ctx.owner.session, 'GET', `/organizations/${ctx.org.id}/modules/physio/plans`)).json();
  const row = plans.find((item) => item.id === made.id);
  assert.equal(row.done, 1);
  assert.equal(row.totalSessions, 10);
  assert.equal(row.packageName, '١٠ جلسات');
  assert.equal(row.sessions.length, 1);
  assert.ok(row.sessions[0].attendedAt);
});

test('closing the platform switch closes the module for a clinic that had it open', async () => {
  await prisma.featureSwitch.update({ where: { key: 'MODULE_PHYSIO' }, data: { isEnabled: false } });
  const denied = await call(ctx.owner.session, 'GET', `/organizations/${ctx.org.id}/modules/physio/plans`);
  assert.equal(denied.status, 403);
  const state = await (await call(ctx.owner.session, 'GET', `/organizations/${ctx.org.id}/modules`)).json();
  assert.equal(state.physio.open, false);
  assert.equal(state.physio.platform, false);
  assert.equal(state.physio.clinic, true);
});
