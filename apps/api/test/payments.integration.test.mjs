// Cash at clinic (default) and online payment through the mock provider; Paymob adapter checked against its documented HMAC and a fake HTTP server.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import { createServer } from 'node:http';
import { createHmac, randomUUID } from 'node:crypto';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { consentFor } from './helpers/consent.mjs';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = 'mock-secret-local-only';
const ctx = {};
const sign = (id, cents, outcome) => createHmac('sha256', SECRET).update(`${id}:${cents}:${outcome}`).digest('hex');
const hook = (body, sig) =>
  fetch(API + '/payments/webhook/mock', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-mock-signature': sig ?? sign(body.paymentId, body.amountCents, body.outcome) },
    body: JSON.stringify(body),
  });
const phone = () => '+2010' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const mkSlot = async (svc, h) => {
  const t = new Date(Date.now() + h * 3_600_000);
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
const book = async (svc, method) => {
  const slot = await mkSlot(svc, 48);
  const r = await fetch(API + '/bookings', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'Idempotency-Key': randomUUID() + randomUUID() },
    body: JSON.stringify({
      branchServiceId: svc,
      mode: 'DIRECT',
      patientName: 'Pay Patient',
      patientPhone: phone(),
      slotId: slot.id,
      ...(method ? { paymentMethod: method } : {}),
      ...(await consentFor(API)),
    }),
  });
  return { r, slot, body: await r.json() };
};

before(async () => {
  // The hold-time check below needs the booking expiry job running, so it drops the helper's default.
  ({ api: API } = await startApi({
    stdio: 'inherit',
    env: { DISABLE_BOOKING_EXPIRY_JOB: undefined, PAYMENT_PROVIDER: 'mock', MOCK_PAYMENT_SECRET: SECRET, EXPIRY_INTERVAL_MS: '700' },
  }));
  const tag = randomUUID().slice(0, 6);
  const gov = await prisma.governorate.create({ data: { nameAr: 'ك' + tag } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'م' + tag } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'ق' + tag } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف ' + tag, category: 'CONSULTATION' } });
  const org = await prisma.organization.create({ data: { name: 'Org P ' + tag, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'Br P ' + tag, addressLine: 'x' },
  });
  const mk = (extra) =>
    prisma.branchService.create({
      data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', durationMinutes: 30, ...extra },
    });
  ctx.plain = await mk({ price: 150 }); // price not verified, not opted in
  ctx.online = await mk({ price: 150.5, priceVerifiedAt: new Date(), acceptsOnlinePayment: true });
  ctx.noPriceOptIn = await mk({ acceptsOnlinePayment: true, priceVerifiedAt: new Date() }); // opted in but no price
});
after(async () => {
  await prisma.$disconnect();
});

test('cash at the clinic is the default and creates no payment', async () => {
  const { r, body } = await book(ctx.plain.id);
  assert.equal(r.status, 201);
  assert.equal(body.paymentMethod, 'CASH_AT_CLINIC');
  assert.equal(body.payment, undefined);
  assert.equal(await prisma.payment.count({ where: { booking: { publicReference: body.publicReference } } }), 0);
  const explicit = await book(ctx.plain.id, 'CASH_AT_CLINIC');
  assert.equal(explicit.r.status, 201);
});

test('online payment is refused when the clinic did not opt in, or the price is missing or unverified', async () => {
  for (const s of [ctx.plain, ctx.noPriceOptIn]) {
    const { r, body, slot } = await book(s.id, 'ONLINE');
    assert.equal(r.status, 400);
    assert.equal(body.code, 'ONLINE_PAYMENT_UNAVAILABLE');
    assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: slot.id } })).bookedCount, 0, 'slot must not stay held');
  }
  const dir = await (await fetch(API + '/directory/services/' + ctx.online.id)).json();
  assert.equal(dir.onlinePaymentAvailable, true);
  const dir2 = await (await fetch(API + '/directory/services/' + ctx.plain.id)).json();
  assert.equal(dir2.onlinePaymentAvailable, false);
  assert.equal(dir2.price, null);
});

test('online booking: checkout, bad signature rejected, wrong amount not paid, valid webhook pays once', async () => {
  const { r, body } = await book(ctx.online.id, 'ONLINE');
  assert.equal(r.status, 201);
  assert.equal(body.paymentMethod, 'ONLINE');
  assert.equal(body.payment.amountCents, 15050);
  assert.match(body.payment.checkoutUrl, /\/payments\/mock\//);
  const pid = body.payment.paymentId;
  assert.equal((await hook({ paymentId: pid, amountCents: 15050, currency: 'EGP', outcome: 'PAID' }, 'bad')).status, 404);
  assert.equal((await prisma.payment.findUnique({ where: { id: pid } })).status, 'PENDING');
  const wrong = await (await hook({ paymentId: pid, amountCents: 100, currency: 'EGP', outcome: 'PAID' })).json();
  assert.equal(wrong.result, 'mismatch');
  assert.equal((await prisma.payment.findUnique({ where: { id: pid } })).status, 'PENDING');
  assert.equal((await (await hook({ paymentId: pid, amountCents: 15050, currency: 'EGP', outcome: 'PAID' })).json()).result, 'applied');
  const paid = await prisma.payment.findUnique({ where: { id: pid } });
  assert.equal(paid.status, 'PAID');
  assert.ok(paid.paidAt);
  assert.equal((await (await hook({ paymentId: pid, amountCents: 15050, currency: 'EGP', outcome: 'PAID' })).json()).result, 'ignored');
  // lookup shows payment state to the patient
  const look = await (
    await fetch(API + '/bookings/manage/lookup', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ publicReference: body.publicReference, manageToken: body.manageToken }),
    })
  ).json();
  assert.equal(look.payment.status, 'PAID');
  // cancelling a paid booking marks a refund due for the clinic
  assert.equal(
    (
      await fetch(API + '/bookings/manage/cancel', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ publicReference: body.publicReference, manageToken: body.manageToken }),
      })
    ).status,
    201,
  );
  assert.equal((await prisma.payment.findUnique({ where: { id: pid } })).status, 'REFUND_DUE');
});

test('unpaid online booking is cancelled after the hold time and its slot is freed; a late payment becomes refund due', async () => {
  const { body, slot } = await book(ctx.online.id, 'ONLINE');
  const pid = body.payment.paymentId;
  await prisma.payment.update({ where: { id: pid }, data: { expiresAt: new Date(Date.now() - 1000) } });
  let b;
  for (let i = 0; i < 20; i++) {
    await new Promise((r) => setTimeout(r, 400));
    b = await prisma.booking.findUnique({ where: { publicReference: body.publicReference } });
    if (b.status === 'CANCELLED') break;
  }
  assert.equal(b.status, 'CANCELLED');
  assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: slot.id } })).bookedCount, 0);
  assert.equal((await prisma.payment.findUnique({ where: { id: pid } })).status, 'EXPIRED');
  await hook({ paymentId: pid, amountCents: 15050, currency: 'EGP', outcome: 'PAID' });
  assert.equal(
    (await prisma.payment.findUnique({ where: { id: pid } })).status,
    'REFUND_DUE',
    'money taken for a cancelled booking must be flagged for refund, never ignored',
  );
});

test('webhook for another provider name or unknown route is 404', async () => {
  assert.equal(
    (await fetch(API + '/payments/webhook/paymob', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status,
    404,
  );
});

test('Paymob adapter: HMAC string matches the documented example, tampering is rejected', async () => {
  const { PaymobPaymentProvider, paymobHmac } = await import(path.join(root, 'dist/payments/payment.provider.js'));
  const obj = {
    amount_cents: 100000,
    created_at: '2024-06-13T11:33:44.592345',
    currency: 'EGP',
    error_occured: false,
    has_parent_transaction: false,
    id: 192036465,
    integration_id: 4097558,
    is_3d_secure: true,
    is_auth: false,
    is_capture: false,
    is_refunded: false,
    is_standalone_payment: true,
    is_voided: false,
    order: { id: 217503754, merchant_order_id: 'pay-1' },
    owner: 302852,
    pending: false,
    source_data: { pan: '2346', sub_type: 'MasterCard', type: 'card' },
    success: true,
  };
  const concat =
    '1000002024-06-13T11:33:44.592345EGPfalsefalse1920364654097558truefalsefalsefalsetruefalse217503754302852false2346MasterCardcardtrue';
  assert.equal(paymobHmac(obj, 'k'), createHmac('sha512', 'k').update(concat).digest('hex'));
  const p = new PaymobPaymentProvider({
    baseUrl: 'http://x',
    secretKey: 's',
    publicKey: 'p',
    integrationIds: [1],
    hmacSecret: 'k',
    notificationUrl: 'http://n',
  });
  const good = p.parseWebhook({ obj }, { hmac: paymobHmac(obj, 'k') });
  assert.deepEqual(good, { paymentId: 'pay-1', providerRef: '217503754', amountCents: 100000, currency: 'EGP', outcome: 'PAID' });
  assert.equal(p.parseWebhook({ obj }, { hmac: 'deadbeef' }), null);
  assert.equal(p.parseWebhook({ obj: { ...obj, amount_cents: 1 } }, { hmac: paymobHmac(obj, 'k') }), null);
  assert.equal(p.parseWebhook({ obj }, {}), null);
});

test('Paymob adapter: intention request shape against a fake server', async () => {
  const { PaymobPaymentProvider } = await import(path.join(root, 'dist/payments/payment.provider.js'));
  let seen;
  const srv = createServer((req, res) => {
    let d = '';
    req.on('data', (c) => (d += c));
    req.on('end', () => {
      seen = { url: req.url, auth: req.headers.authorization, body: JSON.parse(d) };
      res.writeHead(201, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ client_secret: 'csk_test_1', intention_order_id: 99 }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  const p = new PaymobPaymentProvider({
    baseUrl: base,
    secretKey: 'sk_test_x',
    publicKey: 'pk_test_y',
    integrationIds: [123],
    hmacSecret: 'k',
    notificationUrl: 'https://api.example/payments/webhook/paymob',
  });
  const out = await p.createCheckout({
    paymentId: 'pay-1',
    amountCents: 15050,
    currency: 'EGP',
    description: 'كشف',
    patientName: 'أحمد علي',
    patientPhone: '+201000000000',
  });
  srv.close();
  assert.equal(seen.url, '/v1/intention/');
  assert.equal(seen.auth, 'Token sk_test_x');
  assert.equal(seen.body.amount, 15050);
  assert.equal(seen.body.currency, 'EGP');
  assert.deepEqual(seen.body.payment_methods, [123]);
  assert.equal(seen.body.special_reference, 'pay-1');
  assert.equal(out.checkoutUrl, `${base}/unifiedcheckout/?publicKey=pk_test_y&clientSecret=csk_test_1`);
  assert.equal(out.providerRef, '99');
});
