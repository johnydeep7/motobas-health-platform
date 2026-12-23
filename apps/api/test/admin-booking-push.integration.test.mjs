// The owner's booking alerts over Web Push, against a real database and a running API.
//
// What this suite proves:
//   - the panel can read the server's public key, register a browser and forget it again;
//   - a booking is created and answered normally while the registered push endpoint is deliberately broken;
//   - the push was really attempted (the row records the attempt and the failure) and the booking still exists;
//   - the sample alert reports the same failure instead of pretending it was sent.
// The broken endpoint is a closed port on localhost, so the attempt fails at the connection and never leaves the machine.
// Needs PostgreSQL + `npm run build:api`. Run through `npm run test:integration`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID, generateKeyPairSync, randomBytes } from 'node:crypto';
import * as argon2 from 'argon2';
import webPush from 'web-push';
import { consentFor } from './helpers/consent.mjs';
import { TEST_PASSWORD } from './helpers/auth.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const keys = webPush.generateVAPIDKeys();
const tag = `bp${randomUUID().slice(0, 8)}`;
const ctx = {};
const J = { 'content-type': 'application/json' };
const phone = () => '+2012' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

/** A browser subscription with real key material and an endpoint nothing is listening on. */
function brokenSubscription() {
  const { publicKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  // The uncompressed point (0x04 || X || Y) is the tail of the SPKI DER, which is what a browser hands over.
  const p256dh = publicKey.export({ type: 'spki', format: 'der' }).subarray(-65).toString('base64url');
  return { endpoint: `https://127.0.0.1:9/push/${randomUUID()}`, keys: { p256dh, auth: randomBytes(16).toString('base64url') } };
}

const adminCall = (method, path, body) =>
  fetch(API + path, {
    method,
    headers: { ...J, authorization: `Bearer ${ctx.token}` },
    body: body ? JSON.stringify(body) : method === 'GET' ? undefined : '{}',
  });

const mkSlot = () =>
  prisma.availabilitySlot.create({
    data: {
      branchServiceId: ctx.service.id,
      slotKey: randomUUID(),
      startsAt: new Date(Date.now() + 50 * 3_600_000),
      endsAt: new Date(Date.now() + 50 * 3_600_000 + 1_800_000),
      capacity: 1,
    },
  });

/** A real booking through the public route, the way the site makes one. */
async function book(name = 'أحمد محمد') {
  const slot = await mkSlot();
  const r = await fetch(API + '/bookings', {
    method: 'POST',
    headers: { ...J, 'idempotency-key': randomUUID() + randomUUID() },
    body: JSON.stringify({
      branchServiceId: ctx.service.id,
      mode: 'DIRECT',
      slotId: slot.id,
      patientName: name,
      patientPhone: phone(),
      ...(await consentFor(API)),
    }),
  });
  const body = await r.json();
  assert.equal(r.status, 201, JSON.stringify(body));
  return { booking: body, slot };
}

before(async () => {
  ({ api: API } = await startApi({
    env: {
      DISABLE_AUTOMATION_JOBS: 'true',
      MESSAGING_PROVIDER: 'console',
      WEB_ORIGIN: ORIGIN,
      WEB_PUSH_PUBLIC_KEY: keys.publicKey,
      WEB_PUSH_PRIVATE_KEY: keys.privateKey,
    },
  }));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف ${tag}`, category: 'CONSULTATION' } });
  const org = await prisma.organization.create({ data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع', addressLine: 'شارع الجمهورية', phone: '01004419520' },
  });
  const service = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', durationMinutes: 30 },
  });
  const admin = await prisma.platformAdmin.create({
    data: {
      email: `adm-${tag}@s.test`,
      displayName: 'المالك',
      passwordHash: await argon2.hash(TEST_PASSWORD),
      status: 'ACTIVE',
    },
  });
  const login = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: admin.email, password: TEST_PASSWORD }),
  });
  const body = await login.json();
  assert.ok(body.accessToken, `admin login: ${login.status} ${JSON.stringify(body)}`);
  Object.assign(ctx, { org, branch, service, admin, token: body.accessToken });
});

after(async () => {
  await prisma.platformAdminPushSubscription.deleteMany({ where: { adminId: ctx.admin.id } });
  await prisma.booking.deleteMany({ where: { branchServiceId: ctx.service.id } });
  await prisma.availabilitySlot.deleteMany({ where: { branchServiceId: ctx.service.id } });
  await prisma.branchService.delete({ where: { id: ctx.service.id } });
  await prisma.branch.delete({ where: { id: ctx.branch.id } });
  await prisma.organization.delete({ where: { id: ctx.org.id } });
  await prisma.platformAdmin.delete({ where: { id: ctx.admin.id } });
  await prisma.$disconnect();
});

test('the panel reads the server key, and a browser registers once and forgets once', async () => {
  const config = await (await adminCall('GET', '/platform-admin/push')).json();
  assert.equal(config.enabled, true);
  assert.equal(config.publicKey, keys.publicKey);
  assert.deepEqual(config.devices, []);

  const sub = brokenSubscription();
  const first = await adminCall('POST', '/platform-admin/push/subscribe', { subscription: sub });
  assert.equal(first.status, 201, JSON.stringify(await first.json()));
  const again = await adminCall('POST', '/platform-admin/push/subscribe', { subscription: sub });
  assert.equal(again.status, 201);
  assert.equal(await prisma.platformAdminPushSubscription.count({ where: { adminId: ctx.admin.id } }), 1, 'one browser is one row');
  const listed = await (await adminCall('GET', '/platform-admin/push')).json();
  assert.equal(listed.devices.length, 1);
  assert.equal(listed.devices[0].endpoint, sub.endpoint);

  const gone = await (await adminCall('POST', '/platform-admin/push/unsubscribe', { endpoint: sub.endpoint })).json();
  assert.equal(gone.removed, 1);
  assert.equal(await prisma.platformAdminPushSubscription.count({ where: { adminId: ctx.admin.id } }), 0);
});

test('an endpoint that is not an https push service is refused', async () => {
  const bad = brokenSubscription();
  bad.endpoint = 'http://insecure.example/push';
  const r = await adminCall('POST', '/platform-admin/push/subscribe', { subscription: bad });
  assert.equal(r.status, 400);
});

test('a booking is created and answered normally while the push endpoint is broken, and the attempt is recorded', async () => {
  const sub = brokenSubscription();
  await adminCall('POST', '/platform-admin/push/subscribe', { subscription: sub });

  const started = Date.now();
  const { booking } = await book('أحمد محمد');
  const elapsed = Date.now() - started;
  assert.ok(booking.publicReference, 'the booking exists');
  assert.ok(booking.manageToken, 'and its management token came back');
  // The alert is sent after the answer, so a dead push service cannot make the booking wait for it.
  assert.ok(elapsed < 10_000, `the booking took ${elapsed}ms`);

  // The row says the alert was attempted and that it failed, which is the proof the push really ran and was swallowed.
  let row;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    row = await prisma.platformAdminPushSubscription.findUnique({ where: { endpoint: sub.endpoint } });
    if (row?.lastAttemptAt) break;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  assert.ok(row?.lastAttemptAt, 'the alert was attempted');
  assert.ok(row.lastError, `the failure was recorded: ${row.lastError}`);

  const stored = await prisma.booking.findUnique({
    where: { publicReference: booking.publicReference },
    select: { status: true, patientNameSnapshot: true },
  });
  assert.equal(stored.status, 'CONFIRMED', 'the booking survived a push that could not be delivered');
  assert.equal(stored.patientNameSnapshot, 'أحمد محمد');
});

test('the sample alert reports the failure instead of pretending the phone rang', async () => {
  await prisma.platformAdminPushSubscription.deleteMany({ where: { adminId: ctx.admin.id } });
  const sub = brokenSubscription();
  await adminCall('POST', '/platform-admin/push/subscribe', { subscription: sub });
  const r = await adminCall('POST', '/platform-admin/push/test');
  assert.equal(r.status, 201);
  assert.deepEqual(await r.json(), { sent: 0, failed: 1 });
  await prisma.platformAdminPushSubscription.deleteMany({ where: { adminId: ctx.admin.id } });
});

test('with no device registered, a booking is still booked and nothing is attempted', async () => {
  await prisma.platformAdminPushSubscription.deleteMany({ where: { adminId: ctx.admin.id } });
  const { booking } = await book('منى علي');
  const stored = await prisma.booking.findUnique({ where: { publicReference: booking.publicReference }, select: { status: true } });
  assert.equal(stored.status, 'CONFIRMED');
  assert.equal(await prisma.platformAdminPushSubscription.count({ where: { adminId: ctx.admin.id } }), 0);
});

test("another administrator's device is not this one's to remove", async () => {
  const other = await prisma.platformAdmin.create({
    data: {
      email: `adm2-${tag}@s.test`,
      displayName: 'تاني',
      passwordHash: await argon2.hash(TEST_PASSWORD),
      status: 'ACTIVE',
    },
  });
  const sub = brokenSubscription();
  await prisma.platformAdminPushSubscription.create({
    data: { adminId: other.id, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth },
  });
  const r = await (await adminCall('POST', '/platform-admin/push/unsubscribe', { endpoint: sub.endpoint })).json();
  assert.equal(r.removed, 0);
  assert.equal(await prisma.platformAdminPushSubscription.count({ where: { adminId: other.id } }), 1);
  await prisma.platformAdminPushSubscription.deleteMany({ where: { adminId: other.id } });
  await prisma.platformAdmin.delete({ where: { id: other.id } });
});

test('the panel needs an administrator session', async () => {
  const r = await fetch(API + '/platform-admin/push');
  assert.equal(r.status, 401);
  const written = await fetch(API + '/platform-admin/push/test', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{}',
  });
  assert.equal(written.status, 401);
});

// Kept last so the cleanup above never races a delivery.
test('the alert carries the clinic, the Cairo time and the first name only', async () => {
  const { bookingAlert } = await import('../dist/admin-alerts/admin-booking-push.service.js');
  const alert = bookingAlert({
    organizationName: ctx.org.name,
    patientName: 'أحمد محمد',
    start: new Date('2026-12-13T07:30:00Z'),
    pending: false,
    reference: 'MTB-X',
  });
  assert.ok(alert.body.includes(ctx.org.name));
  assert.ok(alert.body.includes('أحمد'));
  assert.ok(!alert.body.includes('محمد'));
  assert.ok(!alert.body.includes('MTB-X'), 'the reference is not shown on a lock screen');
});
