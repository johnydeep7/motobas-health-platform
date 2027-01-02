// «طلب صيدلية»: a patient orders from a pharmacy's catalogue, and the pharmacy works the order through its states.
//
// The refusals matter as much as the order: a clinic's branch in a pharmacy's address, a hidden item, a pharmacy's
// queue read by someone who works at a clinic, and a move the state machine does not allow.
//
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

let API = '';
const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `ph${randomUUID().slice(0, 6)}`;
const ctx = {};
const call = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });
const publicPost = (body) =>
  fetch(API + '/public/pharmacy-orders', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const setSwitch = (key, on) =>
  prisma.featureSwitch.upsert({
    where: { key },
    create: { key, labelAr: key, descriptionAr: 'test', isEnabled: on },
    update: { isEnabled: on },
  });
const phone = () => '+2012' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });

  const pharmacy = await prisma.organization.create({ data: { name: `صيدلية ${tag}`, type: 'PHARMACY', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: pharmacy.id, villageId: village.id, name: 'فرع الصيدلية', addressLine: 'شارع' },
  });
  const clinic = await prisma.organization.create({ data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const clinicBranch = await prisma.branch.create({
    data: { organizationId: clinic.id, villageId: village.id, name: 'فرع العيادة', addressLine: 'شارع' },
  });

  const pills = await prisma.facilityItem.create({
    data: { branchId: branch.id, nameAr: 'بنادول', price: '35.00', currency: 'EGP', isVisible: true, isAvailable: true, position: 0 },
  });
  const syrup = await prisma.facilityItem.create({
    data: { branchId: branch.id, nameAr: 'شراب كحة', price: null, currency: 'EGP', isVisible: true, isAvailable: true, position: 1 },
  });
  const hidden = await prisma.facilityItem.create({
    data: { branchId: branch.id, nameAr: 'حاجة مخفية', price: '10.00', isVisible: false, isAvailable: true, position: 2 },
  });

  const hash = await argon2.hash(PW);
  const mkUser = async (role, organizationId, branchId, name) => {
    const user = await prisma.user.create({
      data: { email: `${name}-${tag}@t.test`, displayName: name, passwordHash: hash, status: 'ACTIVE' },
    });
    await prisma.organizationMembership.create({ data: { userId: user.id, organizationId, branchId, role, status: 'ACTIVE' } });
    return { user, session: await login(API, user.email) };
  };
  const owner = await mkUser('OWNER', pharmacy.id, null, 'OWNER');
  const clinicOwner = await mkUser('OWNER', clinic.id, null, 'CLINIC');

  Object.assign(ctx, { pharmacy, branch, clinicBranch, pills, syrup, hidden, owner, clinicOwner });
});

after(async () => {
  await setSwitch('PHARMACY_ORDERS', false);
  await prisma.$disconnect();
});

test('the switch is the door: closed means the order is refused and the queue does not open', async () => {
  await setSwitch('PHARMACY_ORDERS', false);
  const r = await publicPost({
    branchId: ctx.branch.id,
    patientName: 'منى',
    patientPhone: phone(),
    items: [{ itemId: ctx.pills.id, quantity: 1 }],
  });
  assert.equal(r.status, 404);
  assert.equal((await r.json()).code, 'FEATURE_CLOSED');
  const q = await call(ctx.owner.session, 'GET', '/pharmacy/orders');
  assert.equal(q.status, 404);
});

test('a patient orders from the catalogue, and the pharmacy reads it and moves it to delivered', async () => {
  await setSwitch('PHARMACY_ORDERS', true);
  const created = await publicPost({
    branchId: ctx.branch.id,
    patientName: 'منى حسن',
    patientPhone: phone(),
    note: 'بعد العشاء',
    items: [
      { itemId: ctx.pills.id, quantity: 2 },
      { itemId: ctx.syrup.id, quantity: 1 },
    ],
  });
  assert.equal(created.status, 201, await created.clone().text());
  const order = await created.json();
  assert.equal(order.status, 'REQUESTED');
  assert.match(order.reference, /^[A-Z0-9]{8}$/);

  const list = await call(ctx.owner.session, 'GET', '/pharmacy/orders');
  assert.equal(list.status, 200);
  const queue = await list.json();
  assert.equal(queue.pharmacyName, `صيدلية ${tag}`);
  const mine = queue.orders.find((o) => o.patientName === 'منى حسن');
  assert.ok(mine, 'the order is in the pharmacy queue');
  assert.equal(mine.items.length, 2);
  // One item has no price on record, so the total is unknown rather than a made-up number.
  assert.equal(mine.totalPrice, null);
  // Nothing from a clinic: an order is a name, a phone and the items.
  assert.equal(mine.bookingId, undefined);

  const moved = await call(ctx.owner.session, 'PATCH', `/pharmacy/orders/${mine.id}`, { status: 'PREPARING' });
  assert.equal(moved.status, 200, await moved.clone().text());
  const skip = await call(ctx.owner.session, 'PATCH', `/pharmacy/orders/${mine.id}`, { status: 'REQUESTED' });
  assert.equal(skip.status, 409);
  assert.equal((await skip.json()).code, 'PHARMACY_ORDER_MOVE_REFUSED');
  await call(ctx.owner.session, 'PATCH', `/pharmacy/orders/${mine.id}`, { status: 'READY' });
  const done = await call(ctx.owner.session, 'PATCH', `/pharmacy/orders/${mine.id}`, { status: 'DELIVERED' });
  assert.equal(done.status, 200);
  const closed = await call(ctx.owner.session, 'PATCH', `/pharmacy/orders/${mine.id}`, { status: 'CANCELLED' });
  assert.equal(closed.status, 409);
});

test('a clinic is not a pharmacy, a hidden item cannot be ordered, and a clinic member has no pharmacy queue', async () => {
  await setSwitch('PHARMACY_ORDERS', true);
  const atClinic = await publicPost({
    branchId: ctx.clinicBranch.id,
    patientName: 'منى',
    patientPhone: phone(),
    items: [{ itemId: ctx.pills.id, quantity: 1 }],
  });
  assert.equal(atClinic.status, 400);
  assert.equal((await atClinic.json()).code, 'PHARMACY_NOT_A_PHARMACY');

  const hidden = await publicPost({
    branchId: ctx.branch.id,
    patientName: 'منى',
    patientPhone: phone(),
    items: [{ itemId: ctx.hidden.id, quantity: 1 }],
  });
  assert.equal(hidden.status, 400);
  assert.equal((await hidden.json()).code, 'PHARMACY_ITEM_NOT_FOUND');

  const empty = await publicPost({ branchId: ctx.branch.id, patientName: 'منى', patientPhone: phone(), items: [] });
  assert.equal(empty.status, 400);

  const stranger = await call(ctx.clinicOwner.session, 'GET', '/pharmacy/orders');
  assert.equal(stranger.status, 403);
  assert.equal((await stranger.json()).code, 'PHARMACY_NOT_YOURS');
});
