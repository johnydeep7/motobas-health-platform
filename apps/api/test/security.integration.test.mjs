// Security events (failed logins, refusals) and the administrator's second factor.
//
// Two API instances are started: the first with the rate limiter relaxed, so the sign-in flow can be exercised without
// tripping it, and the second with the real limits, to prove a refused request is recorded. Needs PostgreSQL and
// `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as argon2 from 'argon2';

const PORT = 4157; const API = `http://127.0.0.1:${PORT}/api/v1`;
const LIMIT_PORT = 4158; const LIMIT_API = `http://127.0.0.1:${LIMIT_PORT}/api/v1`;
const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })) });
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const totp = await import(path.join(root, 'dist/common/totp.js'));
const tag = `sc${randomUUID().slice(0, 8)}`;
const J = { 'content-type': 'application/json' };
const children = [];
const ctx = {};
const ADMIN_PW = 'Admin-Correct-Horse-16';

const start = async (port, env = {}) => {
  const child = spawn('node', ['dist/main.js'], {
    cwd: root,
    env: {
      ...process.env, API_PORT: String(port), DISABLE_BOOKING_EXPIRY_JOB: 'true', DISABLE_OUTBOX_DISPATCHER: 'true',
      DISABLE_AUTOMATION_JOBS: 'true', OTP_REQUIRED: 'false', WEB_ORIGIN: 'http://localhost:3000',
      // Events are buffered for a few seconds in production; the test asks for a flush it can wait for.
      SECURITY_EVENT_FLUSH_MS: '120',
      ...env,
    },
    stdio: 'ignore',
  });
  children.push(child);
  for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${port}/api/v1/health`); return child; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  return child;
};

const post = (base, p, body, headers = J) => fetch(base + p, { method: 'POST', headers, body: JSON.stringify(body ?? {}) });
const get = (base, p, token) => fetch(base + p, { headers: token ? { authorization: `Bearer ${token}` } : {} });

/** Mobile login returns a bearer token, which keeps these calls out of the cookie/CSRF path the browser uses. */
const adminLogin = (base, email, password) => post(base, '/platform-admin/login', { email, password }, { ...J, 'x-client-type': 'mobile' });
const adminLoginTotp = (base, challenge, code) => post(base, '/platform-admin/login/totp', { challenge, code }, { ...J, 'x-client-type': 'mobile' });

/** The event log is written from a buffer, so give the flush a moment rather than sleeping a fixed second. */
async function waitForEvents(where, minimum, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  let total = 0;
  while (Date.now() < deadline) {
    const rows = await prisma.securityEvent.findMany({ where });
    total = rows.reduce((n, r) => n + r.count, 0);
    if (total >= minimum) return total;
    await new Promise((r) => setTimeout(r, 120));
  }
  return total;
}

const code = (secret, offset = 0) => totp.hotp(secret, totp.counterAt(Date.now()) + offset);

/**
 * Pretends the last accepted code was thirty seconds ago. Without it a test that needs a code would have to wait for
 * the next window, because the whole point of the counter is that one window's code cannot be presented twice.
 */
const nextWindow = () => prisma.platformAdmin.update({ where: { id: ctx.admin.id }, data: { totpLastCounter: null } });

before(async () => {
  await start(PORT, { RATE_LIMIT_MULTIPLIER: '1000' });
  await start(LIMIT_PORT, { RATE_LIMIT_MULTIPLIER: '1' });
  ctx.admin = await prisma.platformAdmin.create({
    data: { email: `${tag}@security.test`, displayName: 'Sec', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
});
after(async () => {
  children.forEach((c) => c.kill());
  await prisma.platformAdminRecoveryCode.deleteMany({ where: { adminId: ctx.admin.id } });
  await prisma.platformAdminLoginChallenge.deleteMany({ where: { adminId: ctx.admin.id } });
  await prisma.platformAdminSession.deleteMany({ where: { adminId: ctx.admin.id } });
  await prisma.platformAdmin.deleteMany({ where: { id: ctx.admin.id } });
  await prisma.$disconnect();
});

test('without a second factor the administrator signs in with the password alone', async () => {
  const r = await adminLogin(API, ctx.admin.email, ADMIN_PW);
  assert.equal(r.status, 201);
  const body = await r.json();
  assert.equal(body.totpRequired, undefined, 'an account with no confirmed enrolment is never asked for a code');
  assert.ok(body.accessToken, 'a session was issued');
  assert.equal(body.admin.email, ctx.admin.email);
});

test('failed administrator logins are counted, and a wrong password is still just a 401', async () => {
  const r = await adminLogin(API, ctx.admin.email, 'Wrong-Password-123');
  assert.equal(r.status, 401);
  const seen = await waitForEvents({ kind: 'ADMIN_LOGIN_FAILED', route: '/api/v1/platform-admin/login' }, 1);
  assert.ok(seen >= 1, `expected the failure to be recorded, saw ${seen}`);
});

test('the security status reports the counts, the thresholds from ops/security-watch.json and the factor state', async () => {
  const login = await (await adminLogin(API, ctx.admin.email, ADMIN_PW)).json();
  const r = await get(API, '/platform-admin/security/status', login.accessToken);
  assert.equal(r.status, 200);
  const status = await r.json();
  // The thresholds come from the file both this API and the GitHub Actions watch read.
  assert.equal(status.thresholds.ADMIN_LOGIN_FAILED, 5);
  assert.equal(status.windowMinutes, 15);
  assert.ok(status.counts.ADMIN_LOGIN_FAILED >= 1, 'the failure from the previous test is in the window');
  assert.deepEqual(status.totp, { enabled: false, enabledAt: null, pending: false, recoveryCodesLeft: 0 });
  assert.ok(Array.isArray(status.tripped));
});

test('enrolment hands out a secret and, only after a working code, ten recovery codes', async () => {
  const login = await (await adminLogin(API, ctx.admin.email, ADMIN_PW)).json();
  const start = await post(API, '/platform-admin/security/totp/start', {}, { ...J, authorization: `Bearer ${login.accessToken}` });
  assert.equal(start.status, 201);
  const enrolment = await start.json();
  assert.match(enrolment.otpauthUri, /^otpauth:\/\/totp\//);
  assert.ok(enrolment.manualEntry.length > 10);

  // Still nothing enforced: the half-finished enrolment must not lock the owner out.
  const meanwhile = await (await adminLogin(API, ctx.admin.email, ADMIN_PW)).json();
  assert.equal(meanwhile.totpRequired, undefined, 'a pending enrolment does not change the sign-in yet');

  const wrong = await post(API, '/platform-admin/security/totp/confirm', { code: '000000' }, { ...J, authorization: `Bearer ${login.accessToken}` });
  assert.equal(wrong.status, 401, 'a code that does not match the secret is refused');
  assert.equal(await prisma.platformAdminRecoveryCode.count({ where: { adminId: ctx.admin.id } }), 0, 'no codes before confirmation');

  const confirm = await post(API, '/platform-admin/security/totp/confirm', { code: code(enrolment.secret) }, { ...J, authorization: `Bearer ${login.accessToken}` });
  assert.equal(confirm.status, 201);
  const confirmed = await confirm.json();
  assert.equal(confirmed.recoveryCodes.length, 10);
  assert.equal(await prisma.platformAdminRecoveryCode.count({ where: { adminId: ctx.admin.id } }), 10);
  ctx.secret = enrolment.secret;
  ctx.recoveryCodes = confirmed.recoveryCodes;
});

test('once enrolled, the password alone buys only a challenge and a wrong code is refused', async () => {
  await nextWindow();
  const first = await adminLogin(API, ctx.admin.email, ADMIN_PW);
  const body = await first.json();
  assert.equal(body.totpRequired, true);
  assert.ok(body.challenge && body.challenge.length >= 32);
  assert.equal(body.accessToken, undefined, 'no session before the second factor');
  assert.equal(await prisma.platformAdminSession.count({ where: { adminId: ctx.admin.id, revokedAt: null } }) > 0, true);

  const wrong = await adminLoginTotp(API, body.challenge, '000000');
  assert.equal(wrong.status, 401);
  assert.equal((await wrong.json()).accessToken, undefined);

  const right = await adminLoginTotp(API, body.challenge, code(ctx.secret));
  assert.equal(right.status, 201);
  const session = await right.json();
  assert.ok(session.accessToken);
  assert.equal((await get(API, '/platform-admin/security/status', session.accessToken)).status, 200);
});

test('a code cannot be replayed: the counter it matched is remembered', async () => {
  await nextWindow();
  const login = await (await adminLogin(API, ctx.admin.email, ADMIN_PW)).json();
  const used = code(ctx.secret);
  const ok = await adminLoginTotp(API, login.challenge, used);
  assert.equal(ok.status, 201);
  const again = await (await adminLogin(API, ctx.admin.email, ADMIN_PW)).json();
  const replay = await adminLoginTotp(API, again.challenge, used);
  assert.equal(replay.status, 401, 'the same code in the same window is not accepted twice');
});

test('a recovery code signs in once and then stops working', async () => {
  const login = await (await adminLogin(API, ctx.admin.email, ADMIN_PW)).json();
  const recovery = ctx.recoveryCodes[0];
  const first = await adminLoginTotp(API, login.challenge, recovery);
  assert.equal(first.status, 201);
  assert.ok((await first.json()).accessToken);
  assert.equal(await prisma.platformAdminRecoveryCode.count({ where: { adminId: ctx.admin.id, usedAt: { not: null } } }), 1);

  const second = await (await adminLogin(API, ctx.admin.email, ADMIN_PW)).json();
  const reuse = await adminLoginTotp(API, second.challenge, recovery);
  assert.equal(reuse.status, 401, 'a used recovery code is dead');
});

test('a recovery code is still a recovery code when its digits add up to six', async () => {
  // Base32 recovery codes carry letters, but a few hundred of them per thousand also carry exactly six digits, and one
  // of those used to be read as an authenticator code and refused. This row is such a code, stored the way enrolment
  // stores one.
  const code = '2A3B4-5C6D7';
  const digest = createHash('sha256').update(totp.normalizeRecoveryCode(code)).digest('hex');
  await prisma.platformAdminRecoveryCode.create({ data: { adminId: ctx.admin.id, codeHash: digest } });

  const login = await (await adminLogin(API, ctx.admin.email, ADMIN_PW)).json();
  const first = await adminLoginTotp(API, login.challenge, code);
  assert.equal(first.status, 201, 'a recovery code with six digits in it signs in');
  assert.ok((await first.json()).accessToken);

  const again = await (await adminLogin(API, ctx.admin.email, ADMIN_PW)).json();
  assert.equal((await adminLoginTotp(API, again.challenge, code)).status, 401, 'and it is single use like any other');
});

test('recovery codes can be reissued, and the old list dies with it', async () => {
  // A session is opened with one recovery code, and the reissue is authorised by another: both are single use.
  const login = await (await adminLogin(API, ctx.admin.email, ADMIN_PW)).json();
  const session = await (await adminLoginTotp(API, login.challenge, ctx.recoveryCodes[1])).json();
  const r = await post(API, '/platform-admin/security/recovery-codes', { code: ctx.recoveryCodes[2] }, { ...J, authorization: `Bearer ${session.accessToken}` });
  assert.equal(r.status, 201);
  const fresh = (await r.json()).recoveryCodes;
  assert.equal(fresh.length, 10);
  assert.equal(fresh.some((c) => ctx.recoveryCodes.includes(c)), false, 'the new list is a new list');

  const login2 = await (await adminLogin(API, ctx.admin.email, ADMIN_PW)).json();
  assert.equal((await adminLoginTotp(API, login2.challenge, ctx.recoveryCodes[3])).status, 401, 'an old code is refused');
  const login3 = await (await adminLogin(API, ctx.admin.email, ADMIN_PW)).json();
  assert.equal((await adminLoginTotp(API, login3.challenge, fresh[0])).status, 201, 'a new code works');
  ctx.recoveryCodes = fresh.slice(1);
});

test('turning it off needs a working code, and then the password alone is enough again', async () => {
  const login = await (await adminLogin(API, ctx.admin.email, ADMIN_PW)).json();
  const session = await (await adminLoginTotp(API, login.challenge, ctx.recoveryCodes[0])).json();
  const wrong = await post(API, '/platform-admin/security/totp/disable', { code: 'ZZZZZ-ZZZZZ' }, { ...J, authorization: `Bearer ${session.accessToken}` });
  assert.equal(wrong.status, 401, 'a session alone cannot remove the factor');
  assert.notEqual(await prisma.platformAdmin.findUnique({ where: { id: ctx.admin.id }, select: { totpEnabledAt: true } }).then((a) => a.totpEnabledAt), null);

  const off = await post(API, '/platform-admin/security/totp/disable', { code: ctx.recoveryCodes[1] }, { ...J, authorization: `Bearer ${session.accessToken}` });
  assert.equal(off.status, 201);
  const after = await (await adminLogin(API, ctx.admin.email, ADMIN_PW)).json();
  assert.equal(after.totpRequired, undefined);
  assert.ok(after.accessToken);
  assert.equal(await prisma.platformAdminRecoveryCode.count({ where: { adminId: ctx.admin.id } }), 0);
});

test('a refused request is recorded as a security event', async () => {
  // The second instance enforces the real limits: /auth/login allows 8 per quarter hour per address.
  let refused = 0;
  for (let i = 0; i < 12; i++) {
    const r = await post(LIMIT_API, '/auth/login', { identifier: `${tag}@nobody.test`, password: 'Wrong-Password-123' });
    if (r.status === 429) refused += 1;
  }
  assert.ok(refused >= 1, 'the limiter answered 429 at least once');
  const seen = await waitForEvents({ kind: 'RATE_LIMITED', route: '/api/v1/auth/login' }, 1);
  assert.ok(seen >= 1, `expected the refusal to be recorded, saw ${seen}`);
});
