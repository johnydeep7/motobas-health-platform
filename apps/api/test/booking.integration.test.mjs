// Integration tests (need PostgreSQL with migrations applied, and `npm run build:api`).
// Run: DATABASE_URL=... node --test apps/api/test/booking.integration.test.mjs
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { consentFor } from './helpers/consent.mjs';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let svc;
let dispatcher;
let sent = [];
let services = {};
let branch;
const H = { 'content-type': 'application/json' };
const post = (p, body, extra = {}) => fetch(API + p, { method: 'POST', headers: { ...H, ...extra }, body: JSON.stringify(body) });
const phone = () => '+2010' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const hours = (h) => new Date(Date.now() + h * 3600_000);

before(async () => {
  // This file drives the outbox itself (dispatcher.dispatchBatch below), so the API must not drain it. It used to be
  // left on: a booking kicks a pass 250ms later, so the server sometimes sent the confirmation before the test looked
  // and the test read zero messages (a 22ms failure that passed on the next run).
  ({ api: API } = await startApi({ env: { DISABLE_OUTBOX_DISPATCHER: 'true' } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `كفر الشيخ-${randomUUID().slice(0, 8)}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'مطوبس' } });
  const org = await prisma.organization.create({ data: { name: 'Test Clinic', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  branch = await prisma.branch.create({ data: { organizationId: org.id, villageId: village.id, name: 'Main', addressLine: 'x' } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف', category: 'CONSULTATION' } });
  for (const mode of ['DIRECT', 'REQUEST'])
    services[mode] = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: mode } });
  const { BookingService } = await import(path.join(root, 'dist/booking/booking.service.js'));
  const { PrismaService } = await import(path.join(root, 'dist/prisma/prisma.service.js'));
  const { OtpService } = await import(path.join(root, 'dist/messaging/otp.service.js'));
  const { MessagingProvider } = await import(path.join(root, 'dist/messaging/messaging.provider.js'));
  const { OutboxDispatcher } = await import(path.join(root, 'dist/messaging/outbox.dispatcher.js'));
  const { StaffInboxService } = await import(path.join(root, 'dist/inbox/staff-inbox.service.js'));
  const { PushProvider } = await import(path.join(root, 'dist/messaging/push.provider.js'));
  const ps = new PrismaService();
  const prov = new MessagingProvider();
  sent = [];
  prov.send = async (m) => {
    sent.push(m);
  };
  svc = new BookingService(ps, new OtpService(ps, prov));
  dispatcher = new OutboxDispatcher(ps, prov, new PushProvider(), undefined, new StaffInboxService(ps));
});
after(async () => {
  await prisma.$disconnect();
});

const mkSlot = (capacity = 1, startH = 48) =>
  prisma.availabilitySlot.create({
    data: { branchServiceId: services.DIRECT.id, slotKey: randomUUID(), startsAt: hours(startH), endsAt: hours(startH + 0.5), capacity },
  });
const book = async (slotId, p = phone(), key = randomUUID() + randomUUID()) =>
  post(
    '/bookings',
    {
      branchServiceId: services.DIRECT.id,
      mode: 'DIRECT',
      patientName: 'Test Patient',
      patientPhone: p,
      slotId,
      ...(await consentFor(API)),
    },
    { 'Idempotency-Key': key },
  );

test('direct booking confirms and returns one-time token', async () => {
  const slot = await mkSlot();
  const r = await book(slot.id);
  assert.equal(r.status, 201);
  const b = await r.json();
  assert.equal(b.status, 'CONFIRMED');
  assert.ok(b.manageToken);
});

test('concurrent bookings of a capacity-1 slot: exactly one wins', async () => {
  const slot = await mkSlot(1);
  const res = await Promise.all(Array.from({ length: 8 }, () => book(slot.id)));
  const codes = res.map((r) => r.status).sort();
  assert.equal(codes.filter((c) => c === 201).length, 1, codes.join());
  assert.equal(codes.filter((c) => c === 409).length, 7, codes.join());
  assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: slot.id } })).bookedCount, 1);
});

test('idempotency replay returns same booking, no extra slot use', async () => {
  const slot = await mkSlot(2);
  const p = phone();
  const key = 'k'.repeat(20);
  const a = await (await book(slot.id, p, key)).json();
  const b = await (await book(slot.id, p, key)).json();
  assert.equal(a.id, b.id);
  assert.equal(b.replayed, true);
  assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: slot.id } })).bookedCount, 1);
});

test('manage token lasts until 7 days after a far-future appointment', async () => {
  const slot = await mkSlot(1, 24 * 20);
  const b = await (await book(slot.id)).json();
  const exp = new Date(b.manageTokenExpiresAt).getTime();
  assert.ok(exp >= slot.startsAt.getTime() + 6.9 * 86400_000, 'token must outlive the appointment');
});

test('public cancel frees slot; wrong token rejected', async () => {
  const slot = await mkSlot(1);
  const b = await (await book(slot.id)).json();
  assert.equal((await post('/bookings/manage/cancel', { publicReference: b.publicReference, manageToken: 'x'.repeat(40) })).status, 401);
  assert.equal((await post('/bookings/manage/cancel', { publicReference: b.publicReference, manageToken: b.manageToken })).status, 201);
  assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: slot.id } })).bookedCount, 0);
  assert.equal((await post('/bookings/manage/cancel', { publicReference: b.publicReference, manageToken: b.manageToken })).status, 409);
});

test('per-phone active booking limit stops slot hoarding', async () => {
  const p = phone();
  const codes = [];
  for (let i = 0; i < 7; i++) codes.push((await book((await mkSlot()).id, p)).status);
  assert.deepEqual(codes, [201, 201, 201, 201, 201, 429, 429]);
});

test('request booking gets expiry; stale pending expires, fresh stays', async () => {
  const mk = async () =>
    (
      await post(
        '/bookings',
        {
          branchServiceId: services.REQUEST.id,
          mode: 'REQUEST',
          patientName: 'Req Patient',
          patientPhone: phone(),
          preferredStartAt: hours(72).toISOString(),
          ...(await consentFor(API)),
        },
        { 'Idempotency-Key': randomUUID() + randomUUID() },
      )
    ).json();
  const a = await mk();
  const b = await mk();
  const rowA = await prisma.booking.findUnique({ where: { publicReference: a.publicReference } });
  assert.ok(rowA.expiresAt);
  await prisma.booking.update({ where: { id: rowA.id }, data: { expiresAt: new Date(Date.now() - 1000) } });
  assert.ok((await svc.expireStalePending()) >= 1);
  assert.equal((await prisma.booking.findUnique({ where: { id: rowA.id } })).status, 'EXPIRED');
  assert.equal((await prisma.booking.findUnique({ where: { publicReference: b.publicReference } })).status, 'PENDING');
});

test('wrong mode for service is rejected', async () => {
  const r = await post(
    '/bookings',
    {
      branchServiceId: services.REQUEST.id,
      mode: 'DIRECT',
      patientName: 'X Y',
      patientPhone: phone(),
      slotId: randomUUID(),
      ...(await consentFor(API)),
    },
    { 'Idempotency-Key': randomUUID() + randomUUID() },
  );
  assert.ok([400, 409].includes(r.status));
});

test('a deactivated medical service is refused at booking create, and its slot is left alone', async () => {
  // The admin panel answers "deactivate it instead" when a service in use cannot be deleted, so the switch has to
  // mean something at the booking endpoint too: the public pages already hid the service, and a stale page, the app
  // or a direct POST still used to get a booking through.
  const ms = await prisma.medicalService.create({ data: { nameAr: 'خدمة موقوفة', category: 'CONSULTATION', isActive: false } });
  const offering = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT' } });
  const slot = await prisma.availabilitySlot.create({
    data: { branchServiceId: offering.id, slotKey: randomUUID(), startsAt: hours(48), endsAt: hours(48.5), capacity: 1 },
  });
  const attempt = async () =>
    post(
      '/bookings',
      {
        branchServiceId: offering.id,
        mode: 'DIRECT',
        patientName: 'Test Patient',
        patientPhone: phone(),
        slotId: slot.id,
        ...(await consentFor(API)),
      },
      { 'Idempotency-Key': randomUUID() + randomUUID() },
    );

  const refused = await attempt();
  assert.equal(refused.status, 404, 'a service the platform switched off is not bookable');
  assert.equal(await prisma.booking.count({ where: { branchServiceId: offering.id } }), 0, 'no booking was written');
  assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: slot.id } })).bookedCount, 0, 'the slot was not held');

  // Switching the service back on is the whole fix: the same offering and the same slot book immediately.
  await prisma.medicalService.update({ where: { id: ms.id }, data: { isActive: true } });
  assert.equal((await attempt()).status, 201);
});

test('outbox dispatcher sends booking confirmation once and marks processed', async () => {
  const slot = await mkSlot();
  const p = phone();
  const b = await (await book(slot.id, p)).json();
  sent.length = 0;
  await dispatcher.dispatchBatch(500);
  const mine = sent.filter((m) => m.to === p);
  assert.equal(mine.length, 1);
  assert.ok(mine[0].text.includes(b.publicReference));
  sent.length = 0;
  await dispatcher.dispatchBatch(500);
  assert.equal(sent.filter((m) => m.to === p).length, 0);
});

test('OTP flow: required, wrong code rejected, token single-use, resend gap enforced', async () => {
  // A second server with the code check on, whose console output is where the one-time code is read from.
  let out = '';
  const second = await startApi({ stdio: 'pipe', env: { OTP_REQUIRED: 'true', MESSAGING_PROVIDER: 'console' } });
  const api2 = second.api;
  second.child.stdout.on('data', (d) => {
    out += d;
  });
  second.child.stderr.on('data', (d) => {
    out += d;
  });
  try {
    const p = phone();
    const slot = await mkSlot(3);
    const call = (u, body, h = {}) => fetch(api2 + u, { method: 'POST', headers: { ...H, ...h }, body: JSON.stringify(body) });
    const mkBook = async (tok) =>
      call(
        '/bookings',
        {
          branchServiceId: services.DIRECT.id,
          mode: 'DIRECT',
          patientName: 'Otp Patient',
          patientPhone: p,
          slotId: slot.id,
          verificationToken: tok,
          ...(await consentFor(API)),
        },
        { 'Idempotency-Key': randomUUID() + randomUUID() },
      );
    assert.equal((await mkBook(undefined)).status, 400, 'booking without verification must be refused');
    assert.equal((await call('/bookings/otp/request', { phone: p })).status, 201);
    assert.equal((await call('/bookings/otp/request', { phone: p })).status, 429, 'resend gap');
    await new Promise((r) => setTimeout(r, 300));
    const code = /to=\S+ .*?(\d{6})/.exec(out)?.[1];
    assert.ok(code, 'code logged by console provider');
    const wrong = code === '000000' ? '111111' : '000000';
    assert.equal((await call('/bookings/otp/verify', { phone: p, code: wrong })).status, 401);
    const v = await call('/bookings/otp/verify', { phone: p, code });
    assert.equal(v.status, 201);
    const { verificationToken } = await v.json();
    assert.equal((await mkBook('x'.repeat(43))).status, 401, 'wrong token');
    assert.equal((await mkBook(verificationToken)).status, 201);
    assert.equal((await mkBook(verificationToken)).status, 401, 'token is single use');
  } finally {
    second.stop();
  }
});

test('a public booking records which client made it, and says unknown when the client does not', async () => {
  const send = async (extra) => {
    const slot = await mkSlot();
    const r = await post(
      '/bookings',
      {
        branchServiceId: services.DIRECT.id,
        mode: 'DIRECT',
        patientName: 'Client Patient',
        patientPhone: phone(),
        slotId: slot.id,
        ...(await consentFor(API)),
      },
      { 'Idempotency-Key': randomUUID() + randomUUID(), ...extra },
    );
    assert.equal(r.status, 201);
    const { id } = await r.json();
    const row = await prisma.booking.findUnique({ where: { id }, select: { source: true } });
    return row.source;
  };
  assert.equal(await send({ 'X-Client-App': 'mobile' }), 'APP', 'the app says mobile');
  assert.equal(await send({ 'X-Client-App': 'web' }), 'WEBSITE', 'the site says web');
  assert.equal(await send({}), 'UNKNOWN', 'a client that says nothing is not counted as the site');
});

test('a price the clinic has not verified is not shown on the booking, and the client is told it exists', async () => {
  // A service whose clinic typed a price but never confirmed it, which is exactly what the directory hides.
  const base = await prisma.branchService.findUnique({
    where: { id: services.REQUEST.id },
    select: { branchId: true, medicalServiceId: true },
  });
  const svc = await prisma.branchService.create({
    data: { branchId: base.branchId, medicalServiceId: base.medicalServiceId, bookingMode: 'REQUEST', price: 150 },
  });
  const r = await post(
    '/bookings',
    {
      branchServiceId: svc.id,
      mode: 'REQUEST',
      patientName: 'Price Patient',
      patientPhone: phone(),
      preferredStartAt: hours(96).toISOString(),
      ...(await consentFor(API)),
    },
    { 'Idempotency-Key': randomUUID() + randomUUID() },
  );
  assert.equal(r.status, 201);
  const booking = await r.json();
  const look = async () =>
    (
      await fetch(API + '/bookings/manage/lookup', {
        method: 'POST',
        headers: H,
        body: JSON.stringify({ publicReference: booking.publicReference, manageToken: booking.manageToken }),
      })
    ).json();

  const unverified = await look();
  assert.equal(unverified.service.price, null, 'an unverified price is not a price a patient reads');
  assert.equal(unverified.service.priceUnverified, true, 'and the client is told the clinic set one, so it can say so');

  await prisma.branchService.update({ where: { id: svc.id }, data: { priceVerifiedAt: new Date() } });
  const verified = await look();
  assert.equal(Number(verified.service.price), 150, 'once the clinic verifies it, the price is shown');
  assert.equal(verified.service.priceUnverified, false);
});

test('an hour the clinic closed answers «اتقفل», and a seat somebody holds still answers «اتحجز»', async () => {
  const closed = await mkSlot();
  await prisma.availabilitySlot.update({ where: { id: closed.id }, data: { status: 'CLOSED' } });
  const shut = await book(closed.id);
  assert.equal(shut.status, 409);
  const shutBody = await shut.json();
  assert.equal(shutBody.code, 'BOOKING_SLOT_CLOSED', 'a closed hour is not a taken hour');
  assert.match(shutBody.messageAr, /اتقفل/);
  assert.equal(await prisma.booking.count({ where: { slotId: closed.id } }), 0, 'nothing was written');

  const full = await mkSlot(1);
  assert.equal((await book(full.id)).status, 201);
  const second = await book(full.id);
  assert.equal(second.status, 409);
  assert.equal((await second.json()).code, 'BOOKING_SLOT_TAKEN', 'the taken refusal is unchanged');
});
