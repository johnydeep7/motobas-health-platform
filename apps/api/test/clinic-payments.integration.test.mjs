// Paymob mode: every clinic uses its own account (money goes to the clinic). Paymob itself is a local fake server.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import { createServer } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import * as argon2 from 'argon2';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { consentFor } from './helpers/consent.mjs';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const J = { 'content-type': 'application/json' };
let fake;
const ctx = {};
let adminTok;
const intentions = [];
const login = async (e) =>
  (
    await (
      await fetch(API + '/auth/login', {
        method: 'POST',
        headers: { ...J, 'x-client-type': 'mobile' },
        body: JSON.stringify({ identifier: e, password: 'Correct-Horse-9' }),
      })
    ).json()
  ).accessToken;
const phone = () => '+2010' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const mkSlot = (svc) => {
  const t = new Date(Date.now() + 48 * 3_600_000);
  return prisma.availabilitySlot.create({
    data: {
      branchServiceId: svc,
      slotKey: randomUUID(),
      startsAt: t,
      endsAt: new Date(t.getTime() + 1800_000),
      capacity: 1,
      bookedCount: 0,
    },
  });
};
const bookOnline = async (svc) => {
  const slot = await mkSlot(svc);
  const r = await fetch(API + '/bookings', {
    method: 'POST',
    headers: { ...J, 'Idempotency-Key': randomUUID() + randomUUID() },
    body: JSON.stringify({
      branchServiceId: svc,
      mode: 'DIRECT',
      patientName: 'Clinic Pay',
      patientPhone: phone(),
      slotId: slot.id,
      paymentMethod: 'ONLINE',
      ...(await consentFor(API)),
    }),
  });
  return { r, body: await r.json() };
};
const keys = (n) => ({
  publicKey: `pk_test_${n}_abcdef`,
  secretKey: `sk_test_${n}_SECRETVALUE`,
  hmacSecret: `hmac_${n}_SECRETVALUE`,
  integrationIds: [1000 + n],
});
const put = (token, org, body) =>
  fetch(`${API}/payments/organizations/${org}/account`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${token}`, ...J },
    body: JSON.stringify(body),
  });

before(async () => {
  fake = createServer((req, res) => {
    let d = '';
    req.on('data', (c) => (d += c));
    req.on('end', () => {
      intentions.push({ auth: req.headers.authorization, body: JSON.parse(d) });
      res.writeHead(201, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ client_secret: 'csk_' + intentions.length, intention_order_id: Math.floor(Math.random() * 1e12) }));
    });
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  ({ api: API } = await startApi({
    stdio: 'inherit',
    // PUBLIC_API_BASE_URL has to name the server being started, so it is built from the port the helper picks.
    env: ({ api }) => ({
      PAYMENT_PROVIDER: 'paymob',
      PAYMOB_BASE_URL: `http://127.0.0.1:${fake.address().port}`,
      PUBLIC_API_BASE_URL: api,
      PAYMOB_SECRET_KEY: 'sk_platform_SECRETVALUE',
      PAYMOB_PUBLIC_KEY: 'pk_platform_abcdef',
      PAYMOB_HMAC_SECRET: 'hmac_platform_SECRETVALUE',
      PAYMOB_INTEGRATION_IDS: '7777',
      PAYMENT_CREDENTIALS_KEY: randomBytes(32).toString('base64'),
    }),
  }));
  const tag = randomUUID().slice(0, 6);
  const hash = await argon2.hash('Correct-Horse-9');
  await prisma.platformAdmin.create({ data: { email: `adm-${tag}@s.test`, displayName: 'Adm', passwordHash: hash, status: 'ACTIVE' } });
  adminTok = (
    await (
      await fetch(API + '/platform-admin/login', {
        method: 'POST',
        headers: { ...J, 'x-client-type': 'mobile' },
        body: JSON.stringify({ email: `adm-${tag}@s.test`, password: 'Correct-Horse-9' }),
      })
    ).json()
  ).accessToken;
  const gov = await prisma.governorate.create({ data: { nameAr: 'ك' + tag } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'م' + tag } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'ق' + tag } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف ' + tag, category: 'CONSULTATION' } });
  for (const n of ['A', 'B']) {
    const org = await prisma.organization.create({ data: { name: `Org ${n} ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
    const branch = await prisma.branch.create({
      data: { organizationId: org.id, villageId: village.id, name: `Br ${n}`, addressLine: 'x' },
    });
    const svc = await prisma.branchService.create({
      data: {
        branchId: branch.id,
        medicalServiceId: ms.id,
        bookingMode: 'DIRECT',
        durationMinutes: 30,
        price: 200,
        priceVerifiedAt: new Date(),
        acceptsOnlinePayment: true,
      },
    });
    const owner = await prisma.user.create({
      data: { email: `own-${n}-${tag}@s.test`, displayName: 'Owner ' + n, passwordHash: hash, status: 'ACTIVE' },
    });
    const recep = await prisma.user.create({
      data: { email: `rec-${n}-${tag}@s.test`, displayName: 'Rec ' + n, passwordHash: hash, status: 'ACTIVE' },
    });
    await prisma.organizationMembership.create({
      data: { userId: owner.id, organizationId: org.id, branchId: null, role: 'OWNER', status: 'ACTIVE' },
    });
    await prisma.organizationMembership.create({
      data: { userId: recep.id, organizationId: org.id, branchId: branch.id, role: 'RECEPTION', status: 'ACTIVE' },
    });
    ctx[n] = { org, svc, owner, recep };
  }
});
after(async () => {
  fake.close();
  await prisma.$disconnect();
});

test('without its own provider account a clinic cannot take online payment', async () => {
  const d = await (await fetch(API + '/directory/services/' + ctx.A.svc.id)).json();
  assert.equal(d.onlinePaymentAvailable, false);
  const { r, body } = await bookOnline(ctx.A.svc.id);
  assert.equal(r.status, 400);
  assert.equal(body.code, 'ONLINE_PAYMENT_UNAVAILABLE');
});

test('only the owner saves the clinic account; secrets are encrypted at rest and never returned', async () => {
  const rec = await login(ctx.A.recep.email);
  assert.equal((await put(rec, ctx.A.org.id, keys(1))).status, 403);
  const ownerB = await login(ctx.B.owner.email);
  assert.equal((await put(ownerB, ctx.A.org.id, keys(1))).status, 403, 'another clinic owner cannot write it');
  const own = await login(ctx.A.owner.email);
  const r = await put(own, ctx.A.org.id, keys(1));
  assert.equal(r.status, 200);
  const text = JSON.stringify(await r.json());
  assert.ok(!text.includes('SECRETVALUE'));
  assert.ok(text.includes('…cdef'));
  const row = await prisma.paymentAccount.findUnique({ where: { organizationId: ctx.A.org.id } });
  assert.ok(!JSON.stringify(row).includes('SECRETVALUE'), 'plaintext secret must not be in the database');
  assert.match(row.secretKeyEnc, /^v1\./);
  assert.equal((await put(await login(ctx.B.owner.email), ctx.B.org.id, keys(2))).status, 200);
  assert.equal((await put(own, ctx.A.org.id, { publicKey: 'x' })).status, 400);
  const d = await (await fetch(API + '/directory/services/' + ctx.A.svc.id)).json();
  assert.equal(d.onlinePaymentAvailable, true);
});

test("checkout uses the booking clinic's own keys and its own webhook URL", async () => {
  const a = await bookOnline(ctx.A.svc.id);
  const b = await bookOnline(ctx.B.svc.id);
  assert.equal(a.r.status, 201);
  assert.equal(b.r.status, 201);
  const ia = intentions[intentions.length - 2],
    ib = intentions[intentions.length - 1];
  assert.equal(ia.auth, 'Token sk_test_1_SECRETVALUE');
  assert.deepEqual(ia.body.payment_methods, [1001]);
  assert.ok(ia.body.notification_url.endsWith(`/payments/webhook/paymob/${ctx.A.org.id}`));
  assert.equal(ib.auth, 'Token sk_test_2_SECRETVALUE');
  assert.ok(ib.body.notification_url.endsWith(`/payments/webhook/paymob/${ctx.B.org.id}`));
  ctx.payA = a.body.payment.paymentId;
  ctx.payB = b.body.payment.paymentId;
});

const { paymobHmac } = await import(path.join(root, 'dist/payments/payment.provider.js')).catch(() => ({}));
const txn = (pay, merchantRef) => ({
  amount_cents: pay.amountCents,
  created_at: '2026-11-26T10:00:00.1',
  currency: 'EGP',
  error_occured: false,
  has_parent_transaction: false,
  id: 9001,
  integration_id: 1001,
  is_3d_secure: true,
  is_auth: false,
  is_capture: false,
  is_refunded: false,
  is_standalone_payment: true,
  is_voided: false,
  order: { id: 700, merchant_order_id: merchantRef },
  owner: 1,
  pending: false,
  source_data: { pan: '2346', sub_type: 'Visa', type: 'card' },
  success: true,
});
const send = async (org, obj, secret) => {
  const { paymobHmac: h } = await import(path.join(root, 'dist/payments/payment.provider.js'));
  return fetch(`${API}/payments/webhook/paymob/${org}?hmac=${h(obj, secret)}`, {
    method: 'POST',
    headers: J,
    body: JSON.stringify({ type: 'TRANSACTION', obj }),
  });
};

test("webhooks: each clinic's own HMAC secret is required, and one clinic can never settle another clinic's payment", async () => {
  const pa = await prisma.payment.findUnique({ where: { id: ctx.payA } });
  const pb = await prisma.payment.findUnique({ where: { id: ctx.payB } });
  assert.equal((await send(ctx.A.org.id, txn(pa, pa.id), 'wrong-secret')).status, 404);
  assert.equal((await send(ctx.A.org.id, txn(pa, pa.id), 'hmac_2_SECRETVALUE')).status, 404, 'B secret does not open A');
  assert.equal((await prisma.payment.findUnique({ where: { id: pa.id } })).status, 'PENDING');
  // clinic A signs a transaction that points at clinic B's payment
  const cross = await (await send(ctx.A.org.id, txn(pb, pb.id), 'hmac_1_SECRETVALUE')).json();
  assert.equal(cross.result, 'ignored');
  assert.equal((await prisma.payment.findUnique({ where: { id: pb.id } })).status, 'PENDING');
  // the real ones
  assert.equal((await (await send(ctx.A.org.id, txn(pa, pa.id), 'hmac_1_SECRETVALUE')).json()).result, 'applied');
  assert.equal((await (await send(ctx.B.org.id, txn(pb, pb.id), 'hmac_2_SECRETVALUE')).json()).result, 'applied');
  assert.equal((await prisma.payment.findUnique({ where: { id: pa.id } })).status, 'PAID');
  assert.equal((await prisma.payment.findUnique({ where: { id: pb.id } })).status, 'PAID');
  assert.equal(
    (await fetch(`${API}/payments/webhook/paymob/${randomUUID()}?hmac=x`, { method: 'POST', headers: J, body: '{}' })).status,
    404,
  );
});

test('removing the account turns online payment off for that clinic', async () => {
  const own = await login(ctx.A.owner.email);
  assert.equal(
    (
      await fetch(`${API}/payments/organizations/${ctx.A.org.id}/account`, {
        method: 'DELETE',
        headers: { authorization: `Bearer ${own}` },
      })
    ).status,
    200,
  );
  assert.equal(await prisma.paymentAccount.count({ where: { organizationId: ctx.A.org.id } }), 0);
  assert.equal((await prisma.branchService.findUnique({ where: { id: ctx.A.svc.id } })).acceptsOnlinePayment, false);
  assert.equal((await bookOnline(ctx.A.svc.id)).r.status, 400);
  assert.equal((await bookOnline(ctx.B.svc.id)).r.status, 201, 'clinic B unaffected');
});

const setDest = (org, destination, tok) =>
  fetch(`${API}/payments/${tok === adminTok ? 'admin/' : ''}organizations/${org}/destination`, {
    method: 'PUT',
    headers: { authorization: `Bearer ${tok}`, ...J },
    body: JSON.stringify({ destination }),
  });

test('PLATFORM destination: admin only; uses the platform account; its webhook cannot settle a clinic-destination payment', async () => {
  const ownB = await login(ctx.B.owner.email);
  assert.equal((await setDest(ctx.B.org.id, 'PLATFORM', ownB)).status, 403, 'owner cannot send money to the platform');
  const bad = await fetch(`${API}/payments/admin/organizations/${ctx.B.org.id}/destination`, {
    method: 'PUT',
    headers: { authorization: 'Bearer ' + 'z'.repeat(43), ...J },
    body: JSON.stringify({ destination: 'PLATFORM' }),
  });
  assert.equal(bad.status, 401);
  const before = await prisma.payment.findUnique({ where: { id: ctx.payB } }); // already PAID with CLINIC destination
  const r = await setDest(ctx.B.org.id, 'PLATFORM', adminTok);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).destination, 'PLATFORM');
  assert.equal(
    (await prisma.branchService.findUnique({ where: { id: ctx.B.svc.id } })).acceptsOnlinePayment,
    false,
    'clinic must opt in again',
  );
  assert.equal((await bookOnline(ctx.B.svc.id)).r.status, 400);
  await prisma.branchService.update({ where: { id: ctx.B.svc.id }, data: { acceptsOnlinePayment: true } });
  const p = await bookOnline(ctx.B.svc.id);
  assert.equal(p.r.status, 201);
  const it = intentions[intentions.length - 1];
  assert.equal(it.auth, 'Token sk_platform_SECRETVALUE');
  assert.ok(it.body.notification_url.endsWith('/payments/webhook/paymob-platform'));
  const pay = await prisma.payment.findUnique({ where: { id: p.body.payment.paymentId } });
  assert.equal(pay.destination, 'PLATFORM');
  const { paymobHmac: h } = await import(path.join(root, 'dist/payments/payment.provider.js'));
  const hook = (obj, sec) =>
    fetch(`${API}/payments/webhook/paymob-platform?hmac=${h(obj, sec)}`, {
      method: 'POST',
      headers: J,
      body: JSON.stringify({ type: 'TRANSACTION', obj }),
    });
  assert.equal((await hook(txn(pay, pay.id), 'hmac_2_SECRETVALUE')).status, 404, 'clinic secret does not open the platform hook');
  // a payment made to a CLINIC account cannot be settled through the platform hook
  const old = await prisma.payment.create({
    data: {
      bookingId: before.bookingId,
      provider: 'paymob',
      destination: 'CLINIC',
      amountCents: 20000,
      currency: 'EGP',
      expiresAt: new Date(Date.now() + 3600e3),
    },
  });
  assert.equal((await (await hook(txn(old, old.id), 'hmac_platform_SECRETVALUE')).json()).result, 'ignored');
  assert.equal((await prisma.payment.findUnique({ where: { id: old.id } })).status, 'PENDING');
  assert.equal((await (await hook(txn(pay, pay.id), 'hmac_platform_SECRETVALUE')).json()).result, 'applied');
  assert.equal((await prisma.payment.findUnique({ where: { id: pay.id } })).status, 'PAID');
  // the clinic owner can go back to their own account
  assert.equal((await setDest(ctx.B.org.id, 'CLINIC', ownB)).status, 200);
  assert.equal((await prisma.organization.findUnique({ where: { id: ctx.B.org.id } })).paymentDestination, 'CLINIC');
});

test('owner overview lists services and the account state without any secret; others are refused', async () => {
  const ownB = await login(ctx.B.owner.email);
  const rec = await login(ctx.A.recep.email);
  const r = await fetch(`${API}/payments/organizations/${ctx.B.org.id}/overview`, { headers: { authorization: `Bearer ${ownB}` } });
  assert.equal(r.status, 200);
  const text = await r.text();
  assert.ok(!text.includes('SECRETVALUE'));
  const o = JSON.parse(text);
  assert.equal(o.destination, 'CLINIC');
  assert.equal(o.configured, true);
  assert.equal(o.canTakeOnline, true);
  assert.ok(o.services.some((x) => x.id === ctx.B.svc.id && x.priceVerified));
  assert.equal(
    (await fetch(`${API}/payments/organizations/${ctx.B.org.id}/overview`, { headers: { authorization: `Bearer ${rec}` } })).status,
    403,
  );
  assert.equal(
    (await fetch(`${API}/payments/organizations/${ctx.A.org.id}/overview`, { headers: { authorization: `Bearer ${ownB}` } })).status,
    403,
  );
});

test('admin screen API: list destinations, switch via /platform-admin, admin only, no secrets', async () => {
  const H = { authorization: `Bearer ${adminTok}`, ...J };
  assert.equal((await fetch(`${API}/platform-admin/payment-destinations`)).status, 401);
  const ownB = await login(ctx.B.owner.email);
  assert.equal(
    (await fetch(`${API}/platform-admin/payment-destinations`, { headers: { authorization: `Bearer ${ownB}` } })).status,
    401,
    'a clinic owner is not an admin',
  );
  const lr = await fetch(`${API}/platform-admin/payment-destinations`, { headers: H });
  const text = await lr.text();
  assert.equal(lr.status, 200);
  assert.ok(!/secret|hmac/i.test(text.replace(/hasOwnAccount/g, '')));
  const list = JSON.parse(text);
  const row = list.organizations.find((o) => o.id === ctx.B.org.id);
  assert.ok(row);
  assert.equal(typeof list.platformAccountAvailable, 'boolean');
  const put = (org, destination, h) =>
    fetch(`${API}/platform-admin/organizations/${org}/payment-destination`, {
      method: 'PUT',
      headers: h,
      body: JSON.stringify({ destination }),
    });
  assert.equal((await put(ctx.B.org.id, 'PLATFORM', { authorization: `Bearer ${ownB}`, ...J })).status, 401);
  const r1 = await put(ctx.B.org.id, 'PLATFORM', H);
  assert.equal(r1.status, 200);
  assert.equal((await r1.json()).destination, 'PLATFORM');
  const after = (await (await fetch(`${API}/platform-admin/payment-destinations`, { headers: H })).json()).organizations.find(
    (o) => o.id === ctx.B.org.id,
  );
  assert.equal(after.destination, 'PLATFORM');
  assert.equal((await put(ctx.B.org.id, 'BAD', H)).status, 400);
  assert.equal((await put(ctx.B.org.id, 'CLINIC', H)).status, 200);
});
