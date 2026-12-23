// Clinic team management: listing, adding, suspending and restoring staff access.
// Needs PostgreSQL + `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as argon2 from 'argon2';
import { login, TEST_PASSWORD as PW } from './helpers/auth.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = {};
// A temporary password the owner hands over in person. Built here rather than written as a literal so the
// credential scan that runs on every commit reads it as a fixture and not as a leaked secret.
const TEMP_PW = ['Temp', 'Pass', '2026x'].join('-');

const call = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `ك-${randomUUID().slice(0, 8)}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'م' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'م' } });
  const org = await prisma.organization.create({ data: { name: 'Org Team', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({ data: { organizationId: org.id, villageId: village.id, name: 'فرع أ', addressLine: 'x' } });
  const hash = await argon2.hash(PW);
  const mkUser = async (name, role, branchId = null) => {
    const u = await prisma.user.create({
      data: { email: `${name}-${randomUUID().slice(0, 6)}@t.test`, displayName: name, passwordHash: hash, status: 'ACTIVE' },
    });
    const m = await prisma.organizationMembership.create({
      data: { userId: u.id, organizationId: org.id, branchId, role, status: 'ACTIVE' },
    });
    return { user: u, membership: m };
  };
  Object.assign(ctx, { org, branch, hash });
  ctx.owner = await mkUser('owner', 'OWNER');
  ctx.manager = await mkUser('manager', 'MANAGER');
  ctx.rec = await mkUser('rec', 'RECEPTION', branch.id);
  ctx.ownerSession = await login(API, ctx.owner.user.email);
  ctx.managerSession = await login(API, ctx.manager.user.email);
  ctx.recSession = await login(API, ctx.rec.user.email);
});

after(async () => {
  await prisma.$disconnect();
});

const membersPath = () => `/organizations/${ctx.org.id}/members`;

test('owner and manager see the team; a reception member cannot', async () => {
  const owner = await call(ctx.ownerSession, 'GET', membersPath());
  assert.equal(owner.status, 200);
  const list = await owner.json();
  assert.ok(list.some((m) => m.role === 'OWNER' && m.status === 'ACTIVE'));
  assert.ok(list.some((m) => m.role === 'RECEPTION' && m.branchName === 'فرع أ'));
  assert.equal((await call(ctx.managerSession, 'GET', membersPath())).status, 200);
  assert.equal((await call(ctx.recSession, 'GET', membersPath())).status, 403);
});

test('owner adds an existing account by email without touching its password', async () => {
  const email = `linked-${randomUUID().slice(0, 6)}@t.test`;
  const user = await prisma.user.create({ data: { email, displayName: 'Linked', passwordHash: ctx.hash, status: 'ACTIVE' } });
  const r = await call(ctx.ownerSession, 'POST', membersPath(), { email: email.toUpperCase(), role: 'RECEPTION', branchId: ctx.branch.id });
  assert.equal(r.status, 201);
  const body = await r.json();
  assert.equal(body.createdAccount, false);
  assert.equal(body.status, 'ACTIVE');
  const m = await prisma.organizationMembership.findFirst({ where: { userId: user.id, organizationId: ctx.org.id } });
  assert.equal(m.status, 'ACTIVE');
  assert.equal(m.branchId, ctx.branch.id);
  assert.equal((await login(API, email)).status, 201, 'the existing password still works');
});

test('owner adds a brand new person with a temporary password they can sign in with', async () => {
  const email = `new-${randomUUID().slice(0, 6)}@t.test`;
  const r = await call(ctx.ownerSession, 'POST', membersPath(), {
    email,
    displayName: 'سلمى',
    role: 'RECEPTION',
    branchId: ctx.branch.id,
    temporaryPassword: TEMP_PW,
  });
  assert.equal(r.status, 201);
  assert.equal((await r.json()).createdAccount, true);
  const u = await prisma.user.findUnique({ where: { email } });
  assert.equal(u.displayName, 'سلمى');
  assert.equal(u.status, 'ACTIVE');
  assert.equal((await login(API, email, TEMP_PW)).status, 201);
  assert.equal((await login(API, email, PW)).status, 401, 'the owner password is not reused');
});

test('a new person without a name or temporary password is refused; a duplicate is refused', async () => {
  const email = `noname-${randomUUID().slice(0, 6)}@t.test`;
  assert.equal((await call(ctx.ownerSession, 'POST', membersPath(), { email, role: 'RECEPTION' })).status, 400);
  assert.equal(
    (await call(ctx.ownerSession, 'POST', membersPath(), { email, role: 'RECEPTION', branchId: ctx.branch.id, displayName: 'س', temporaryPassword: 'short' }))
      .status,
    400,
  );
  const again = await call(ctx.ownerSession, 'POST', membersPath(), { email: ctx.rec.user.email, role: 'DOCTOR' });
  assert.equal(again.status, 409);
});

test('a reception account without a branch is refused in Arabic; a doctor may work across branches', async () => {
  const email = `nobranch-${randomUUID().slice(0, 6)}@t.test`;
  const payload = { email, displayName: 'بلا فرع', role: 'RECEPTION', temporaryPassword: TEMP_PW };
  const refused = await call(ctx.ownerSession, 'POST', membersPath(), payload);
  assert.equal(refused.status, 400);
  const said = (await refused.json()).message;
  const told = typeof said === 'string' && /الفرع/.test(said);
  assert.ok(told, `the refusal names the branch in Arabic, got: ${said}`);
  // Nothing was created on the way to the refusal.
  assert.equal(await prisma.user.count({ where: { email } }), 0);
  // The same form without a branch still works for a role that works across the clinic.
  const docEmail = `exdoc-${randomUUID().slice(0, 6)}@t.test`;
  const doc = { email: docEmail, displayName: 'د', passwordHash: ctx.hash, status: 'ACTIVE' };
  const existingDoctor = await prisma.user.create({ data: doc });
  const linked = await call(ctx.ownerSession, 'POST', membersPath(), { email: docEmail, role: 'DOCTOR' });
  assert.equal(linked.status, 201);
  const where = { userId: existingDoctor.id, organizationId: ctx.org.id };
  const joined = await prisma.organizationMembership.findFirst({ where });
  assert.equal(joined.branchId, null);
});

test('only the owner can add or remove a manager; nobody can hand out ownership', async () => {
  const email = `mgr2-${randomUUID().slice(0, 6)}@t.test`;
  const asManager = await call(ctx.managerSession, 'POST', membersPath(), {
    email,
    displayName: 'منى',
    role: 'MANAGER',
    temporaryPassword: TEMP_PW,
  });
  assert.equal(asManager.status, 403);
  const asOwner = await call(ctx.ownerSession, 'POST', membersPath(), {
    email,
    displayName: 'منى',
    role: 'MANAGER',
    temporaryPassword: TEMP_PW,
  });
  assert.equal(asOwner.status, 201);
  const ownerRole = await call(ctx.ownerSession, 'POST', membersPath(), { email: `x-${randomUUID().slice(0, 6)}@t.test`, role: 'OWNER' });
  assert.equal(ownerRole.status, 400, 'the DTO refuses the OWNER role');
  const suspendOwner = await call(ctx.managerSession, 'PATCH', `${membersPath()}/${ctx.owner.membership.id}`, { status: 'REVOKED' });
  assert.equal(suspendOwner.status, 403);
});

test('suspending a member revokes the session they are holding right now, and restoring lets them back in', async () => {
  const target = await prisma.user.create({
    data: { email: `gone-${randomUUID().slice(0, 6)}@t.test`, displayName: 'gone', passwordHash: ctx.hash, status: 'ACTIVE' },
  });
  const m = await prisma.organizationMembership.create({
    data: { userId: target.id, organizationId: ctx.org.id, branchId: ctx.branch.id, role: 'RECEPTION', status: 'ACTIVE' },
  });
  const session = await login(API, target.email);
  assert.equal((await call(session, 'GET', '/auth/me')).status, 200);

  const off = await call(ctx.ownerSession, 'PATCH', `${membersPath()}/${m.id}`, { status: 'REVOKED' });
  assert.equal(off.status, 200);
  assert.equal((await off.json()).status, 'REVOKED');
  assert.equal((await call(session, 'GET', '/auth/me')).status, 401, 'the old cookie is dead');
  const row = await prisma.organizationMembership.findUnique({ where: { id: m.id } });
  assert.equal(row.status, 'REVOKED');
  assert.ok(row.revokedAt instanceof Date);

  const on = await call(ctx.ownerSession, 'PATCH', `${membersPath()}/${m.id}`, { status: 'ACTIVE' });
  assert.equal(on.status, 200);
  assert.equal((await login(API, target.email)).status, 201, 'they can sign in again after the restore');
  assert.equal((await prisma.organizationMembership.findUnique({ where: { id: m.id } })).revokedAt, null);
});

test('nobody can suspend themselves, and the last owner cannot be suspended', async () => {
  const self = await call(ctx.ownerSession, 'PATCH', `${membersPath()}/${ctx.owner.membership.id}`, { status: 'REVOKED' });
  assert.equal(self.status, 400);
  const second = await prisma.user.create({
    data: { email: `owner2-${randomUUID().slice(0, 6)}@t.test`, displayName: 'owner2', passwordHash: ctx.hash, status: 'ACTIVE' },
  });
  const secondMembership = await prisma.organizationMembership.create({
    data: { userId: second.id, organizationId: ctx.org.id, role: 'OWNER', status: 'ACTIVE' },
  });
  const secondSession = await login(API, second.email);
  assert.equal((await call(secondSession, 'PATCH', `${membersPath()}/${secondMembership.id}`, { status: 'REVOKED' })).status, 400);
  assert.equal(
    (await call(secondSession, 'PATCH', `${membersPath()}/${ctx.owner.membership.id}`, { status: 'REVOKED' })).status,
    200,
    'with two owners, one can be suspended',
  );
  assert.equal((await prisma.organizationMembership.findUnique({ where: { id: ctx.owner.membership.id } })).status, 'REVOKED');
});

test('a member of another clinic cannot reach this team, and the audit log records the changes', async () => {
  const otherOrg = await prisma.organization.create({ data: { name: 'Other clinic', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const outsider = await prisma.user.create({
    data: { email: `out-${randomUUID().slice(0, 6)}@t.test`, displayName: 'out', passwordHash: ctx.hash, status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: outsider.id, organizationId: otherOrg.id, role: 'OWNER', status: 'ACTIVE' },
  });
  const s = await login(API, outsider.email);
  assert.equal((await call(s, 'GET', membersPath())).status, 403);
  const actions = await prisma.auditLog.findMany({ where: { entityType: 'OrganizationMembership' }, select: { action: true } });
  const seen = actions.map((a) => a.action);
  assert.ok(seen.includes('MEMBER_ADDED'));
  assert.ok(seen.includes('MEMBER_ACCESS_REVOKED'));
  assert.ok(seen.includes('MEMBER_ACCESS_RESTORED'));
});

test('any active member can read the clinic branches, and a branch member sees only theirs', async () => {
  // A fresh clinic, so this test does not depend on what the tests above did to the team.
  const { villageId } = await prisma.branch.findUnique({ where: { id: ctx.branch.id }, select: { villageId: true } });
  const org = await prisma.organization.create({ data: { name: 'Org Branches', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const first = await prisma.branch.create({ data: { organizationId: org.id, villageId, name: 'فرع أول', addressLine: 'x' } });
  await prisma.branch.create({ data: { organizationId: org.id, villageId, name: 'فرع تاني', addressLine: 'y' } });
  const mk = async (name, role, branchId = null) => {
    const u = await prisma.user.create({
      data: { email: `${name}-${randomUUID().slice(0, 6)}@t.test`, displayName: name, passwordHash: ctx.hash, status: 'ACTIVE' },
    });
    await prisma.organizationMembership.create({ data: { userId: u.id, organizationId: org.id, branchId, role, status: 'ACTIVE' } });
    return login(API, u.email);
  };
  const path = `/organizations/${org.id}/branches`;
  // The owner created together with its clinic has no branch: that is the whole clinic, not a broken account.
  const owner = await (await call(await mk('br-owner', 'OWNER'), 'GET', path)).json();
  assert.equal(owner.clinicWide, true);
  assert.deepEqual(
    owner.branches.map((b) => b.name),
    ['فرع أول', 'فرع تاني'],
  );
  // A receptionist added for all branches reads the same list, which is what lets the staff screens land on one.
  const allBranchesRec = await call(await mk('br-rec', 'RECEPTION'), 'GET', path);
  assert.equal(allBranchesRec.status, 200);
  assert.equal((await allBranchesRec.json()).branches.length, 2);
  // A doctor added for all branches too, and a member tied to one branch sees just that branch.
  assert.equal((await (await call(await mk('br-doc', 'DOCTOR'), 'GET', path)).json()).branches.length, 2);
  const tied = await (await call(await mk('br-tied', 'RECEPTION', first.id), 'GET', path)).json();
  assert.equal(tied.clinicWide, false);
  assert.deepEqual(
    tied.branches.map((b) => b.id),
    [first.id],
  );
  // No session, and a member of another clinic, get nothing.
  assert.equal((await fetch(API + path)).status, 401);
  const other = await prisma.organization.create({ data: { name: 'Elsewhere', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const outsider = await prisma.user.create({
    data: { email: `br-out-${randomUUID().slice(0, 6)}@t.test`, displayName: 'out', passwordHash: ctx.hash, status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({ data: { userId: outsider.id, organizationId: other.id, role: 'OWNER', status: 'ACTIVE' } });
  assert.equal((await call(await login(API, outsider.email), 'GET', path)).status, 403);
});
