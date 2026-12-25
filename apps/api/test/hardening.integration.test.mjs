// Refresh tokens, push groundwork, Redis rate limit, state machine, concurrency and admin bearer auth.
// Needs PostgreSQL + `npm run build:api`. The Redis test runs only when TEST_REDIS_URL is set.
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
import { consentFor } from './helpers/consent.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ctx = {};
const J = { 'content-type': 'application/json' };
// The rate-limit tests need two instances of one configuration against one database, so each call starts its
// own server and the caller keeps the handle. Nothing here shares a server with another file.
const start = async (env = {}) => startApi({ stdio: 'inherit', reuse: false, env: { TRUST_PROXY: 'true', ...env } });
const mobileLogin = (identifier, password = 'Correct-Horse-9') =>
  fetch(API + '/auth/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ identifier, password }),
  });
const refresh = (refreshToken) => fetch(API + '/auth/refresh', { method: 'POST', headers: J, body: JSON.stringify({ refreshToken }) });
const me = (t) => fetch(API + '/auth/me', { headers: { authorization: `Bearer ${t}` } });

before(async () => {
  ({ api: API } = await startApi({ stdio: 'inherit', env: { TRUST_PROXY: 'true' } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `ك-${randomUUID().slice(0, 8)}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'م' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'م' } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف', category: 'CONSULTATION' } });
  const org = await prisma.organization.create({ data: { name: 'Org H', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({ data: { organizationId: org.id, villageId: village.id, name: 'H', addressLine: 'x' } });
  const hash = await argon2.hash('Correct-Horse-9');
  const rec = await prisma.user.create({
    data: { email: `rec-${randomUUID().slice(0, 6)}@h.test`, displayName: 'rec', passwordHash: hash, status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: rec.id, organizationId: org.id, branchId: branch.id, role: 'RECEPTION', status: 'ACTIVE' },
  });
  const svc = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'REQUEST', durationMinutes: 30 },
  });
  Object.assign(ctx, { rec, org, branch, svc, hash });
});
after(async () => {
  await prisma.$disconnect();
});

test('booking state machine: terminal states stay terminal, illegal edges rejected', async () => {
  const { canTransition, assertTransition } = await import(path.join(root, 'dist/booking/booking.state.js'));
  assert.ok(canTransition('PENDING', 'CONFIRMED') && canTransition('CONFIRMED', 'CANCELLED'));
  for (const t of ['CANCELLED', 'EXPIRED', 'COMPLETED', 'NO_SHOW', 'REJECTED'])
    for (const to of ['PENDING', 'CONFIRMED', 'CANCELLED']) assert.equal(canTransition(t, to), false, `${t}->${to}`);
  assert.equal(canTransition('PENDING', 'COMPLETED'), false);
  assert.throws(() => assertTransition('CANCELLED', 'CONFIRMED'), /Illegal booking transition/);
});

test('mobile login returns access + refresh; web login never returns a refresh token', async () => {
  const email = ctx.rec.email;
  const m = await (await mobileLogin(email)).json();
  assert.ok(m.accessToken && m.refreshToken && m.refreshToken !== m.accessToken);
  assert.equal((await me(m.accessToken)).status, 200);
  const web = await (
    await fetch(API + '/auth/login', {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ identifier: email, password: 'Correct-Horse-9' }),
    })
  ).json();
  assert.equal(web.refreshToken, undefined);
  assert.equal(web.accessToken, undefined);
});

test('refresh rotates tokens; reuse of an old refresh token revokes the whole family', async () => {
  const a = await (await mobileLogin(ctx.rec.email)).json();
  const r1 = await refresh(a.refreshToken);
  assert.equal(r1.status, 201);
  const b = await r1.json();
  assert.notEqual(b.refreshToken, a.refreshToken);
  assert.equal((await me(a.accessToken)).status, 401, 'old access session is revoked on rotation');
  assert.equal((await me(b.accessToken)).status, 200);
  const replay = await refresh(a.refreshToken);
  assert.equal(replay.status, 401);
  assert.equal((await me(b.accessToken)).status, 401, 'family revoked after replay');
  assert.equal((await refresh(b.refreshToken)).status, 401);
});

test('concurrent refresh with the same token: exactly one succeeds', async () => {
  const a = await (await mobileLogin(ctx.rec.email)).json();
  const rs = await Promise.all([refresh(a.refreshToken), refresh(a.refreshToken), refresh(a.refreshToken)]);
  assert.equal(rs.filter((r) => r.status === 201).length, 1);
});

test('logout with bearer revokes the refresh family; expired/unknown refresh tokens are refused', async () => {
  const a = await (await mobileLogin(ctx.rec.email)).json();
  const out = await fetch(API + '/auth/logout', {
    method: 'POST',
    headers: { ...J, authorization: `Bearer ${a.accessToken}` },
    body: '{}',
  });
  assert.equal(out.status, 201);
  assert.equal((await refresh(a.refreshToken)).status, 401);
  assert.equal((await refresh('x'.repeat(64))).status, 401);
  const c = await (await mobileLogin(ctx.rec.email)).json();
  await prisma.refreshToken.updateMany({
    where: { userId: ctx.rec.id, revokedAt: null },
    data: { expiresAt: new Date(Date.now() - 1000) },
  });
  assert.equal((await refresh(c.refreshToken)).status, 401);
});

test('disabled user cannot refresh', async () => {
  const u = await prisma.user.create({
    data: { email: `d-${randomUUID().slice(0, 6)}@h.test`, displayName: 'd', passwordHash: ctx.hash, status: 'ACTIVE' },
  });
  const a = await (await mobileLogin(u.email)).json();
  await prisma.user.update({ where: { id: u.id }, data: { status: 'SUSPENDED' } });
  assert.equal((await refresh(a.refreshToken)).status, 401);
});

test('device registration validates the token format and requires auth', async () => {
  const a = await (await mobileLogin(ctx.rec.email)).json();
  const reg = (token, auth = true) =>
    fetch(API + '/devices', {
      method: 'POST',
      headers: { ...J, ...(auth ? { authorization: `Bearer ${a.accessToken}` } : {}) },
      body: JSON.stringify({ token, platform: 'android' }),
    });
  assert.equal((await reg('ExponentPushToken[abcDEF123_-x]', false)).status, 401);
  assert.equal((await reg('not-a-token-at-all')).status, 400);
  assert.equal((await reg('ExponentPushToken[abcDEF123_-x]')).status, 204);
  assert.equal((await reg('ExponentPushToken[abcDEF123_-x]')).status, 204, 'idempotent');
  assert.equal(await prisma.deviceToken.count({ where: { token: 'ExponentPushToken[abcDEF123_-x]' } }), 1);
});

test('new booking pushes to staff devices without patient data', async () => {
  const token = `ExponentPushToken[${randomUUID().replace(/-/g, '')}]`;
  await prisma.deviceToken.create({ data: { userId: ctx.rec.id, token, platform: 'android' } });
  const b = await (
    await fetch(API + '/bookings', {
      method: 'POST',
      headers: { ...J, 'idempotency-key': randomUUID() + randomUUID() },
      body: JSON.stringify({
        branchServiceId: ctx.svc.id,
        mode: 'REQUEST',
        preferredStartAt: new Date(Date.now() + 72 * 3600_000).toISOString(),
        patientName: 'مريض سري',
        patientPhone: '+2010' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'),
        ...(await consentFor(API)),
      }),
    })
  ).json();
  assert.ok(b.id, JSON.stringify(b));
  const { PrismaService } = await import(path.join(root, 'dist/prisma/prisma.service.js'));
  const { MessagingProvider } = await import(path.join(root, 'dist/messaging/messaging.provider.js'));
  const { PushProvider } = await import(path.join(root, 'dist/messaging/push.provider.js'));
  const { OutboxDispatcher } = await import(path.join(root, 'dist/messaging/outbox.dispatcher.js'));
  const { StaffInboxService } = await import(path.join(root, 'dist/inbox/staff-inbox.service.js'));
  const ps = new PrismaService();
  const prov = new MessagingProvider();
  const push = new PushProvider();
  const pushed = [];
  prov.send = async () => {};
  Object.defineProperty(push, 'enabled', { get: () => true });
  push.send = async (m) => {
    pushed.push(...m);
    return m.some((x) => x.to === token) ? [] : [];
  };
  // The queue belongs to every test in this shard, and a batch is capped: drain it pass by pass until this file's own
  // push arrives, instead of assuming this booking sits inside the first fifty rows. A claim also pushes a row's
  // availability forward, so the next pass reaches rows this one did not.
  const dispatcher = new OutboxDispatcher(ps, prov, push, undefined, new StaffInboxService(ps));
  for (let pass = 0; pass < 10 && !pushed.some((m) => m.to === token); pass++) {
    if ((await dispatcher.dispatchBatch(50)) === 0) break;
  }
  const mine = pushed.filter((m) => m.to === token);
  assert.equal(mine.length, 1);
  assert.ok(!JSON.stringify(mine[0]).includes('مريض سري') && !JSON.stringify(mine[0]).includes('0555'));
  await ps.$disconnect();
});

test('two staff members confirming one pending request into different slots: exactly one wins, one slot used', async () => {
  const r = await fetch(API + '/bookings', {
    method: 'POST',
    headers: { ...J, 'idempotency-key': randomUUID() + randomUUID() },
    body: JSON.stringify({
      branchServiceId: ctx.svc.id,
      mode: 'REQUEST',
      preferredStartAt: new Date(Date.now() + 72 * 3600_000).toISOString(),
      patientName: 'Pat Test',
      patientPhone: '+2010' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'),
      ...(await consentFor(API)),
    }),
  });
  const created = await r.json();
  assert.ok(created.id, r.status + JSON.stringify(created));
  const row = await prisma.booking.findUnique({ where: { id: created.id } });
  const mk = (h) =>
    prisma.availabilitySlot.create({
      data: {
        branchServiceId: ctx.svc.id,
        slotKey: randomUUID(),
        startsAt: new Date(Date.now() + h * 3600_000),
        endsAt: new Date(Date.now() + (h + 0.5) * 3600_000),
        capacity: 1,
      },
    });
  const [s1, s2] = [await mk(60), await mk(61)];
  const login = async () => {
    const x = await fetch(API + '/auth/login', {
      method: 'POST',
      headers: { ...J, 'x-client-type': 'mobile' },
      body: JSON.stringify({ identifier: ctx.rec.email, password: 'Correct-Horse-9' }),
    });
    return (await x.json()).accessToken;
  };
  const [t1, t2] = [await login(), await login()];
  const url = `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/${row.id}/confirm`;
  const go = (t, s) =>
    fetch(API + url, { method: 'POST', headers: { ...J, authorization: `Bearer ${t}` }, body: JSON.stringify({ slotId: s.id }) });
  const rs = await Promise.all([go(t1, s1), go(t2, s2)]);
  assert.deepEqual(rs.map((x) => x.status).sort(), [201, 409]);
  const used = (await prisma.availabilitySlot.findMany({ where: { id: { in: [s1.id, s2.id] } } })).reduce((n, s) => n + s.bookedCount, 0);
  assert.equal(used, 1);
});

test('platform admin: mobile login returns a bearer token and a CSRF token; bearer reads the dashboard', async () => {
  const email = `admin-${randomUUID().slice(0, 6)}@h.test`;
  await prisma.platformAdmin.create({ data: { email, displayName: 'A', passwordHash: ctx.hash, status: 'ACTIVE' } });
  const l = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email, password: 'Correct-Horse-9' }),
  });
  const body = await l.json();
  assert.ok(body.accessToken && body.csrfToken);
  assert.equal((await fetch(API + '/platform-admin/dashboard', { headers: { authorization: `Bearer ${body.accessToken}` } })).status, 200);
  assert.equal((await fetch(API + '/platform-admin/dashboard', { headers: { authorization: 'Bearer ' + 'z'.repeat(43) } })).status, 401);
  const web = await (
    await fetch(API + '/platform-admin/login', { method: 'POST', headers: J, body: JSON.stringify({ email, password: 'Correct-Horse-9' }) })
  ).json();
  assert.equal(web.accessToken, undefined, 'browser clients never receive the token in the body');
});

test('Redis rate limit is shared across API instances', { skip: !process.env.TEST_REDIS_URL }, async () => {
  const env = { REDIS_URL: process.env.TEST_REDIS_URL, RATE_LIMIT_MULTIPLIER: '1' };
  const one = await start(env);
  const two = await start(env);
  const ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.7`;
  const hit = (base) =>
    fetch(`${base}/api/v1/auth/login`, {
      method: 'POST',
      headers: { ...J, 'x-forwarded-for': ip },
      body: JSON.stringify({ identifier: 'nobody@h.test', password: 'wrong-password-123' }),
    });
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await hit(one.base)).status);
  for (let i = 0; i < 4; i++) codes.push((await hit(two.base)).status);
  assert.ok(
    codes.every((c) => c === 401),
    codes.join(),
  );
  const ninth = await hit(one.base);
  assert.equal(ninth.status, 429);
  assert.ok(Number(ninth.headers.get('retry-after')) > 0);
  assert.equal((await hit(two.base)).status, 429, 'other instance sees the same counter');
});

// The free hosting tier has no Redis, so the shared counters are rows in the platform database. Two API processes
// against one database must share a bucket, and the bucket must survive a restart.
test('rate limits are shared across API instances and survive a restart', async () => {
  const env = { RATE_LIMIT_MULTIPLIER: '1', REDIS_URL: '' };
  const first = await start(env);
  const second = await start(env);
  const visitor = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.7`;
  // Two entries, the way the proxies leave the header for a caller that arrives from inside the platform's own network
  // (the web server, an internal caller): the address the proxy saw, then a Cloudflare edge. A visitor on the public
  // hostnames has a public address there instead, and the second half of this test covers that shape.
  const hit = (base, chain = `${visitor}, 172.70.10.5`) =>
    fetch(`${base}/api/v1/auth/login`, {
      method: 'POST',
      headers: { ...J, 'x-forwarded-for': chain },
      body: JSON.stringify({ identifier: 'nobody@h.test', password: 'wrong-password-123' }),
    });
  const codes = [];
  for (let i = 0; i < 4; i++) codes.push((await hit(first.base)).status);
  for (let i = 0; i < 4; i++) codes.push((await hit(second.base)).status);
  assert.ok(
    codes.every((c) => c === 401),
    `eight attempts allowed, got ${codes.join()}`,
  );
  const ninth = await hit(first.base);
  assert.equal(ninth.status, 429);
  assert.ok(Number(ninth.headers.get('retry-after')) > 0);
  assert.equal((await hit(second.base)).status, 429, 'the other instance counts the same bucket');
  // Prepending an address does not buy a fresh bucket: the key is the entry the proxies wrote, not the first one.
  assert.equal((await hit(second.base, `10.9.9.9, ${visitor}, 172.70.10.5`)).status, 429, 'a spoofed prefix does not reset the limit');

  // A restart loses nothing: the counter lives in the database, not in the process that just stopped.
  first.stop();
  await new Promise((r) => setTimeout(r, 500));
  const restarted = await start(env);
  assert.equal((await hit(restarted.base)).status, 429, 'a restarted instance still refuses inside the same window');

  // The same rule for a real visitor: a public address, Cloudflare edge last. The address the proxies appended is the
  // one counted, and a prepended address does not reset that bucket either. A different identifier, because the API
  // locks an account after ten failed logins whatever address they come from, and this phase adds eight more.
  const publicVisitor = `203.0.113.${10 + Math.floor(Math.random() * 200)}`;
  const publicHit = (chain = `${publicVisitor}, 172.70.10.5`) =>
    fetch(`${second.base}/api/v1/auth/login`, {
      method: 'POST',
      headers: { ...J, 'x-forwarded-for': chain },
      body: JSON.stringify({ identifier: 'nobody-public@h.test', password: 'wrong-password-123' }),
    });
  const publicCodes = [];
  for (let i = 0; i < 8; i++) publicCodes.push((await publicHit()).status);
  assert.ok(
    publicCodes.every((c) => c === 401),
    `eight attempts allowed for a public visitor, got ${publicCodes.join()}`,
  );
  assert.equal((await publicHit()).status, 429);
  assert.equal(
    (await publicHit(`198.51.100.4, ${publicVisitor}, 172.70.10.5`)).status,
    429,
    "a spoofed prefix does not reset a public visitor's limit",
  );
});

test('every API response carries the browser security headers', async () => {
  const res = await fetch(API + '/health');
  assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(res.headers.get('x-frame-options'), 'DENY');
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.match(res.headers.get('content-security-policy') || '', /default-src 'none'/);
  assert.match(res.headers.get('permissions-policy') || '', /camera=\(\)/);
  assert.match(res.headers.get('strict-transport-security') || '', /max-age=31536000/);
  const missing = await fetch(API + '/nope-' + randomUUID());
  assert.equal(missing.headers.get('x-frame-options'), 'DENY', 'error responses carry them too');
});
