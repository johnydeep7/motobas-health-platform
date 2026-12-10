// Password management for clinic and staff accounts: the admin sets a password (typed or generated), the account's
// sessions end, every change is audited without the password, and the owner chooses their own at the next sign-in.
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

const PORT = 4141; const API = `http://127.0.0.1:${PORT}/api/v1`; const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tag = `pw${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const ADMIN_PW = 'Admin-Correct-Horse-16';
/** The platform default that new clinic accounts start with (the owner's own single password in production). */
const SHARED_PW = 'Owner-Default-12';
const OWNER_TYPED = 'Clinic-Own-2026';
let child; const ctx = {};

const call = (H, method, p, body) => fetch(API + p, { method, headers: H, body: body ? JSON.stringify(body) : undefined });

/** A browser-style sign-in: cookies plus the CSRF token the page would send back. */
async function signIn(identifier, password) {
  const r = await fetch(API + '/auth/login', { method: 'POST', headers: J, body: JSON.stringify({ identifier, password }) });
  const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]);
  const csrf = cookies.find((c) => c.startsWith('motobas_csrf='))?.split('=')[1];
  return { status: r.status, body: await r.json().catch(() => ({})), cookie: cookies.join('; '), csrf };
}
const asStaff = (s, method, p, body) => fetch(API + p, { method, headers: { ...J, cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' }, body: body ? JSON.stringify(body) : undefined });

/** A phone-style sign-in, which is what gives us an access token and a refresh token to revoke. */
async function signInMobile(identifier, password) {
  const r = await fetch(API + '/auth/login', { method: 'POST', headers: { ...J, 'x-client-type': 'mobile' }, body: JSON.stringify({ identifier, password }) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}

const setPassword = (userId, body) => call(ctx.admin, 'POST', `/platform-admin/manage/users/${userId}/password`, body);

before(async () => {
  child = spawn('node', ['dist/main.js'], { cwd: root, env: { ...process.env, API_PORT: String(PORT), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true', RATE_LIMIT_MULTIPLIER: '1000', OTP_REQUIRED: 'false', WEB_ORIGIN: ORIGIN, STAFF_INITIAL_PASSWORD: SHARED_PW }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) { try { await fetch(API + '/health'); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  await prisma.platformAdmin.create({ data: { email: `admin-${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' } });
  const lr = await fetch(API + '/platform-admin/login', { method: 'POST', headers: { ...J, 'x-client-type': 'mobile' }, body: JSON.stringify({ email: `admin-${tag}@s.test`, password: ADMIN_PW }) });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.admin = { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  // A clinic approved by the admin, with the owner account the approval flow hands a password to.
  const created = await (await call(ctx.admin, 'POST', '/platform-admin/manage/organizations', {
    name: `Clinic ${tag}`, type: 'CLINIC', status: 'VERIFIED',
    branch: { villageId: village.id, name: `Br ${tag}`, addressLine: 'شارع ١' },
    owner: { email: `owner-${tag}@s.test`, displayName: 'Owner One' },
  })).json();
  ctx.org = created.organization; ctx.branch = created.branch;
  ctx.ownerId = created.owner.userId; ctx.ownerEmail = created.owner.email;
  const member = await (await call(ctx.admin, 'POST', `/platform-admin/manage/organizations/${ctx.org.id}/members`, {
    email: `staff-${tag}@s.test`, displayName: 'Staff One', role: 'RECEPTION', branchId: ctx.branch.id, reason: 'تعيين موظف استقبال', temporaryPassword: 'Staff-Own-1234',
  })).json();
  ctx.staffId = member.userId; ctx.staffEmail = `staff-${tag}@s.test`;
});

after(async () => { child?.kill(); await prisma.$disconnect(); });

const auditRows = (userId) => prisma.auditLog.findMany({ where: { entityType: 'User', entityId: userId, action: 'USER_PASSWORD_SET' }, orderBy: { createdAt: 'asc' } });

test('the password action needs the platform admin', async () => {
  assert.equal((await call(J, 'POST', `/platform-admin/manage/users/${ctx.ownerId}/password`, { mode: 'generate', reason: 'بدون صلاحية' })).status, 401);
});

test('a typed password works on the account and is never echoed back', async () => {
  const r = await setPassword(ctx.ownerId, { mode: 'typed', temporaryPassword: OWNER_TYPED, reason: 'تسليم باسورد المالك بعد التوثيق' });
  assert.equal(r.status, 201);
  const body = await r.json();
  assert.equal(body.reset, true);
  assert.equal(body.generated, false);
  assert.equal(body.password, undefined, 'a typed password never comes back from the server');
  assert.equal(body.passwordChangeRequired, true);

  const good = await signIn(ctx.ownerEmail, OWNER_TYPED);
  assert.equal(good.status, 201, 'the password the admin typed is the one that logs in');
  assert.equal(good.body.user.passwordChangeRequired, true, 'and the panel is told to ask for a new one');
  assert.equal((await signIn(ctx.ownerEmail, SHARED_PW)).status, 401, 'the old password stops working at once');
});

test('a generated password is shown once, and only its hash is stored', async () => {
  const r = await setPassword(ctx.ownerId, { mode: 'generate', reason: 'باسورد جديد للمالك من الإدارة' });
  assert.equal(r.status, 201);
  const body = await r.json();
  assert.equal(body.generated, true);
  assert.match(body.password, /^[A-Za-z0-9!@#$%*\-_=+?]{20,}$/);
  assert.match(body.password, /[a-z]/); assert.match(body.password, /[A-Z]/); assert.match(body.password, /[0-9]/); assert.match(body.password, /[!@#$%*\-_=+?]/);

  const stored = await prisma.user.findUnique({ where: { id: ctx.ownerId }, select: { passwordHash: true } });
  assert.ok(stored.passwordHash.startsWith('$argon2'), 'the password is stored as an argon2 hash');
  assert.notEqual(stored.passwordHash, body.password);
  assert.equal(stored.passwordHash.includes(body.password), false);

  assert.equal((await signIn(ctx.ownerEmail, body.password)).status, 201, 'the generated password is the one that logs in');

  // Nothing in the admin's own listing gives it back later.
  const users = await (await call(ctx.admin, 'GET', '/platform-admin/manage/users')).text();
  assert.equal(users.includes(body.password), false, 'the users list never carries a password');

  const [row] = await auditRows(ctx.ownerId);
  assert.ok(row, 'the change is audited');
  assert.equal(row.actorType, 'ADMIN');
  assert.equal(JSON.stringify(row).includes(body.password), false, 'the audit row never carries the password');
});

test('a weak typed password is refused with the rule stated, and nothing changes', async () => {
  const before = await prisma.user.findUnique({ where: { id: ctx.staffId }, select: { passwordHash: true } });
  const short = await setPassword(ctx.staffId, { mode: 'typed', temporaryPassword: 'short', reason: 'محاولة باسورد قصير' });
  assert.equal(short.status, 400);
  assert.match((await short.json()).message, /12 حرف على الأقل/);

  const repeated = await setPassword(ctx.staffId, { mode: 'typed', temporaryPassword: 'aaaaaaaaaaaa', reason: 'محاولة باسورد ضعيف' });
  assert.equal(repeated.status, 400);
  assert.match((await repeated.json()).message, /نفس الحرف/);

  const guessable = await setPassword(ctx.staffId, { mode: 'typed', temporaryPassword: 'Password1234', reason: 'محاولة كلمة شائعة' });
  assert.equal(guessable.status, 400);

  const after = await prisma.user.findUnique({ where: { id: ctx.staffId }, select: { passwordHash: true } });
  assert.equal(after.passwordHash, before.passwordHash, 'a refused password leaves the stored hash alone');
  assert.equal((await signIn(ctx.staffEmail, 'Staff-Own-1234')).status, 201, 'the account keeps working with its password');
});

test('setting a password ends every open session of that account', async () => {
  assert.equal((await signInMobile(ctx.ownerEmail, OWNER_TYPED)).status, 401, 'the password from two changes ago is gone');
  const { password } = await (await setPassword(ctx.ownerId, { mode: 'generate', reason: 'باسورد للاختبار' })).json();
  const live = await signInMobile(ctx.ownerEmail, password);
  assert.equal(live.status, 201);
  const bearer = { authorization: `Bearer ${live.body.accessToken}` };
  assert.equal((await fetch(API + '/auth/me', { headers: bearer })).status, 200, 'the session works before the change');

  const changed = await (await setPassword(ctx.ownerId, { mode: 'generate', reason: 'تغيير الباسورد من الإدارة' })).json();
  assert.equal((await fetch(API + '/auth/me', { headers: bearer })).status, 401, 'the open browser/app session is dead');
  const refreshed = await fetch(API + '/auth/refresh', { method: 'POST', headers: J, body: JSON.stringify({ refreshToken: live.body.refreshToken }) });
  assert.equal(refreshed.status, 401, 'the refresh token cannot bring it back');
  assert.ok(changed.password);
  ctx.ownerPassword = changed.password;
});

test('the owner changes their own password, and the first-sign-in prompt clears', async () => {
  const session = await signIn(ctx.ownerEmail, ctx.ownerPassword);
  assert.equal(session.status, 201);
  assert.equal(session.body.user.passwordChangeRequired, true);

  const wrong = await asStaff(session, 'POST', '/auth/change-password', { currentPassword: 'not-my-password', newPassword: 'My-Own-Pass-2026' });
  assert.equal(wrong.status, 401);

  const weak = await asStaff(session, 'POST', '/auth/change-password', { currentPassword: ctx.ownerPassword, newPassword: 'short' });
  assert.equal(weak.status, 400);
  assert.match((await weak.json()).message, /12 حرف على الأقل/);

  const same = await asStaff(session, 'POST', '/auth/change-password', { currentPassword: ctx.ownerPassword, newPassword: ctx.ownerPassword });
  assert.equal(same.status, 400);

  const done = await asStaff(session, 'POST', '/auth/change-password', { currentPassword: ctx.ownerPassword, newPassword: 'My-Own-Pass-2026' });
  assert.equal(done.status, 201);
  const me = await (await asStaff(session, 'GET', '/auth/me')).json();
  assert.equal(me.user.passwordChangeRequired, false, 'the prompt is gone once the owner chose their own');
  assert.equal((await signIn(ctx.ownerEmail, 'My-Own-Pass-2026')).status, 201);
  assert.equal((await signIn(ctx.ownerEmail, ctx.ownerPassword)).status, 401);
});

test('every change is audited with the admin, the account and the time, and never the password', async () => {
  const rows = await auditRows(ctx.ownerId);
  assert.ok(rows.length >= 4, `expected the audited changes, found ${rows.length}`);
  for (const row of rows) {
    assert.equal(row.actorType, 'ADMIN');
    assert.ok(row.createdAt instanceof Date);
    assert.equal(row.metadata.platformAdminId, (await prisma.platformAdmin.findFirst({ where: { email: `admin-${tag}@s.test` }, select: { id: true } })).id);
    assert.equal(row.metadata.account, ctx.ownerEmail, 'the row says which account it was');
    assert.ok(['TYPED', 'GENERATED'].includes(row.metadata.source));
    assert.equal(row.metadata.sessionsRevoked, true);
    assert.doesNotMatch(JSON.stringify(row), /\$argon2/, 'no hash either');
  }
  // The staff account was never changed: the refusals left no audit row behind.
  assert.equal((await auditRows(ctx.staffId)).length, 0);
});
