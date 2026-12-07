// Clinic team management: listing, adding, suspending and restoring staff access.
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

const PORT = 4117; const API = `http://127.0.0.1:${PORT}/api/v1`; const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let child; const ctx = {};
const PW = 'Correct-Horse-9';

async function login(email, password = PW) {
  const r = await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: email, password }) });
  const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]);
  const csrf = cookies.find((c) => c.startsWith('motobas_csrf='))?.split('=')[1];
  return { status: r.status, cookie: cookies.join('; '), csrf };
}
const call = (s, method, p, body) => fetch(API + p, { method, headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' }, body: body ? JSON.stringify(body) : undefined });

before(async () => {
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false', WEB_ORIGIN: ORIGIN }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  const gov = await prisma.governorate.create({ data: { nameAr: 'ك' } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'م' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'م' } });
  const org = await prisma.organization.create({ data: { name: 'Org Team', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({ data: { organizationId: org.id, villageId: village.id, name: 'فرع أ', addressLine: 'x' } });
  const hash = await argon2.hash(PW);
  const mkUser = async (name, role, branchId = null) => {
    const u = await prisma.user.create({ data: { email: `${name}-${randomUUID().slice(0, 6)}@t.test`, displayName: name, passwordHash: hash, status: 'ACTIVE' } });
    const m = await prisma.organizationMembership.create({ data: { userId: u.id, organizationId: org.id, branchId, role, status: 'ACTIVE' } });
    return { user: u, membership: m };
  };
  Object.assign(ctx, { org, branch, hash });
  ctx.owner = await mkUser('owner', 'OWNER');
  ctx.manager = await mkUser('manager', 'MANAGER');
  ctx.rec = await mkUser('rec', 'RECEPTION', branch.id);
  ctx.ownerSession = await login(ctx.owner.user.email);
  ctx.managerSession = await login(ctx.manager.user.email);
  ctx.recSession = await login(ctx.rec.user.email);
});

after(async () => { child?.kill(); await prisma.$disconnect(); });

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
  assert.equal((await login(email)).status, 201, 'the existing password still works');
});

test('owner adds a brand new person with a temporary password they can sign in with', async () => {
  const email = `new-${randomUUID().slice(0, 6)}@t.test`;
  const r = await call(ctx.ownerSession, 'POST', membersPath(), { email, displayName: 'سلمى', role: 'RECEPTION', temporaryPassword: 'Temp-Pass-1234' });
  assert.equal(r.status, 201);
  assert.equal((await r.json()).createdAccount, true);
  const u = await prisma.user.findUnique({ where: { email } });
  assert.equal(u.displayName, 'سلمى');
  assert.equal(u.status, 'ACTIVE');
  assert.equal((await login(email, 'Temp-Pass-1234')).status, 201);
  assert.equal((await login(email, PW)).status, 401, 'the owner password is not reused');
});

test('a new person without a name or temporary password is refused; a duplicate is refused', async () => {
  const email = `noname-${randomUUID().slice(0, 6)}@t.test`;
  assert.equal((await call(ctx.ownerSession, 'POST', membersPath(), { email, role: 'RECEPTION' })).status, 400);
  assert.equal((await call(ctx.ownerSession, 'POST', membersPath(), { email, role: 'RECEPTION', displayName: 'س', temporaryPassword: 'short' })).status, 400);
  const again = await call(ctx.ownerSession, 'POST', membersPath(), { email: ctx.rec.user.email, role: 'DOCTOR' });
  assert.equal(again.status, 409);
});

test('only the owner can add or remove a manager; nobody can hand out ownership', async () => {
  const email = `mgr2-${randomUUID().slice(0, 6)}@t.test`;
  const asManager = await call(ctx.managerSession, 'POST', membersPath(), { email, displayName: 'منى', role: 'MANAGER', temporaryPassword: 'Temp-Pass-1234' });
  assert.equal(asManager.status, 403);
  const asOwner = await call(ctx.ownerSession, 'POST', membersPath(), { email, displayName: 'منى', role: 'MANAGER', temporaryPassword: 'Temp-Pass-1234' });
  assert.equal(asOwner.status, 201);
  const ownerRole = await call(ctx.ownerSession, 'POST', membersPath(), { email: `x-${randomUUID().slice(0, 6)}@t.test`, role: 'OWNER' });
  assert.equal(ownerRole.status, 400, 'the DTO refuses the OWNER role');
  const suspendOwner = await call(ctx.managerSession, 'PATCH', `${membersPath()}/${ctx.owner.membership.id}`, { status: 'REVOKED' });
  assert.equal(suspendOwner.status, 403);
});

test('suspending a member revokes the session they are holding right now, and restoring lets them back in', async () => {
  const target = await prisma.user.create({ data: { email: `gone-${randomUUID().slice(0, 6)}@t.test`, displayName: 'gone', passwordHash: ctx.hash, status: 'ACTIVE' } });
  const m = await prisma.organizationMembership.create({ data: { userId: target.id, organizationId: ctx.org.id, branchId: ctx.branch.id, role: 'RECEPTION', status: 'ACTIVE' } });
  const session = await login(target.email);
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
  assert.equal((await login(target.email)).status, 201, 'they can sign in again after the restore');
  assert.equal((await prisma.organizationMembership.findUnique({ where: { id: m.id } })).revokedAt, null);
});

test('nobody can suspend themselves, and the last owner cannot be suspended', async () => {
  const self = await call(ctx.ownerSession, 'PATCH', `${membersPath()}/${ctx.owner.membership.id}`, { status: 'REVOKED' });
  assert.equal(self.status, 400);
  const second = await prisma.user.create({ data: { email: `owner2-${randomUUID().slice(0, 6)}@t.test`, displayName: 'owner2', passwordHash: ctx.hash, status: 'ACTIVE' } });
  const secondMembership = await prisma.organizationMembership.create({ data: { userId: second.id, organizationId: ctx.org.id, role: 'OWNER', status: 'ACTIVE' } });
  const secondSession = await login(second.email);
  assert.equal((await call(secondSession, 'PATCH', `${membersPath()}/${secondMembership.id}`, { status: 'REVOKED' })).status, 400);
  assert.equal((await call(secondSession, 'PATCH', `${membersPath()}/${ctx.owner.membership.id}`, { status: 'REVOKED' })).status, 200, 'with two owners, one can be suspended');
  assert.equal((await prisma.organizationMembership.findUnique({ where: { id: ctx.owner.membership.id } })).status, 'REVOKED');
});

test('a member of another clinic cannot reach this team, and the audit log records the changes', async () => {
  const otherOrg = await prisma.organization.create({ data: { name: 'Other clinic', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const outsider = await prisma.user.create({ data: { email: `out-${randomUUID().slice(0, 6)}@t.test`, displayName: 'out', passwordHash: ctx.hash, status: 'ACTIVE' } });
  await prisma.organizationMembership.create({ data: { userId: outsider.id, organizationId: otherOrg.id, role: 'OWNER', status: 'ACTIVE' } });
  const s = await login(outsider.email);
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
    const u = await prisma.user.create({ data: { email: `${name}-${randomUUID().slice(0, 6)}@t.test`, displayName: name, passwordHash: ctx.hash, status: 'ACTIVE' } });
    await prisma.organizationMembership.create({ data: { userId: u.id, organizationId: org.id, branchId, role, status: 'ACTIVE' } });
    return login(u.email);
  };
  const path = `/organizations/${org.id}/branches`;
  // The owner created together with its clinic has no branch: that is the whole clinic, not a broken account.
  const owner = await (await call(await mk('br-owner', 'OWNER'), 'GET', path)).json();
  assert.equal(owner.clinicWide, true);
  assert.deepEqual(owner.branches.map((b) => b.name), ['فرع أول', 'فرع تاني']);
  // A receptionist added for all branches reads the same list, which is what lets the staff screens land on one.
  const allBranchesRec = await call(await mk('br-rec', 'RECEPTION'), 'GET', path);
  assert.equal(allBranchesRec.status, 200);
  assert.equal((await allBranchesRec.json()).branches.length, 2);
  // A doctor added for all branches too, and a member tied to one branch sees just that branch.
  assert.equal((await (await call(await mk('br-doc', 'DOCTOR'), 'GET', path)).json()).branches.length, 2);
  const tied = await (await call(await mk('br-tied', 'RECEPTION', first.id), 'GET', path)).json();
  assert.equal(tied.clinicWide, false);
  assert.deepEqual(tied.branches.map((b) => b.id), [first.id]);
  // No session, and a member of another clinic, get nothing.
  assert.equal((await fetch(API + path)).status, 401);
  const other = await prisma.organization.create({ data: { name: 'Elsewhere', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const outsider = await prisma.user.create({ data: { email: `br-out-${randomUUID().slice(0, 6)}@t.test`, displayName: 'out', passwordHash: ctx.hash, status: 'ACTIVE' } });
  await prisma.organizationMembership.create({ data: { userId: outsider.id, organizationId: other.id, role: 'OWNER', status: 'ACTIVE' } });
  assert.equal((await call(await login(outsider.email), 'GET', path)).status, 403);
});
