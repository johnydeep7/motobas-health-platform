// «المعمل»: a laboratory's queues, its catalogue, and the two doors a request comes in through.
//
// The lab's work is one request that moves through three queues and stops, so these tests walk a request the whole way
// — sent from the lab's page with no account, taken at the desk, moved to «شغال عليه», «جاهز للتسليم», «اتسلّم» — and
// check at each step what the lab and the patient are told. The refusals are tested as closely as the successes: a
// request for a test the lab does not offer, a clinic's branch id typed into a lab's address, and a move the state
// machine does not allow are all things a screen can send, and each one has its own answer.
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
const tag = `lab${randomUUID().slice(0, 6)}`;
const ctx = {};
const call = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });
/** The public door: no cookie, no origin, no token — a patient's browser posts a form and nothing else. */
const publicPost = (body) =>
  fetch(API + '/public/lab-requests', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const adminCall = (method, p) => fetch(API + p, { method, headers: { ...ctx.admin, 'content-type': 'application/json' } });

const item = (branchId, over) => ({
  branchId,
  nameAr: 'تحليل',
  price: '100.00',
  currency: 'EGP',
  isVisible: true,
  isAvailable: true,
  position: 0,
  ...over,
});

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));

  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });

  const lab = await prisma.organization.create({
    data: { name: `معمل ${tag}`, type: 'LABORATORY', verificationStatus: 'VERIFIED' },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: lab.id, villageId: village.id, name: 'فرع المعمل', addressLine: 'شارع المعمل' },
  });
  const closedBranch = await prisma.branch.create({
    data: { organizationId: lab.id, villageId: village.id, name: 'فرع مقفول', addressLine: 'شارع تاني', isActive: false },
  });
  const clinic = await prisma.organization.create({
    data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' },
  });
  const clinicBranch = await prisma.branch.create({
    data: { organizationId: clinic.id, villageId: village.id, name: 'فرع العيادة', addressLine: 'شارع العيادة' },
  });

  // The lab's own catalogue: two tests a patient can pick, one with no price on record, one the lab hid, and one that
  // belongs to the closed branch so a request naming it is a request for a test this branch does not offer.
  const blood = await prisma.facilityItem.create({
    data: item(branch.id, {
      nameAr: 'صورة دم كاملة',
      price: '120.00',
      sampleType: 'BLOOD',
      turnaroundHours: 3,
      position: 1,
    }),
  });
  const sugar = await prisma.facilityItem.create({
    data: item(branch.id, {
      nameAr: 'سكر صايم',
      price: '80.50',
      sampleType: 'BLOOD',
      turnaroundHours: 24,
      position: 2,
    }),
  });
  const noPrice = await prisma.facilityItem.create({
    data: item(branch.id, { nameAr: 'هرمونات', price: null, sampleType: 'SERUM', position: 3 }),
  });
  const hidden = await prisma.facilityItem.create({
    data: item(branch.id, { nameAr: 'تحليل مخفي', price: '50.00', isVisible: false, position: 4 }),
  });
  const elsewhere = await prisma.facilityItem.create({
    data: item(closedBranch.id, { nameAr: 'تحليل فرع تاني', price: '60.00' }),
  });

  const hash = await argon2.hash(PW);
  // The name in the address is the person, not the role: two people can hold the same role at two places, and the
  // address is what the login is keyed on.
  const mkUser = async (role, organizationId, branchId, name = role) => {
    const user = await prisma.user.create({
      data: { email: `${name}-${tag}@t.test`, displayName: name, passwordHash: hash, status: 'ACTIVE' },
    });
    await prisma.organizationMembership.create({
      data: { userId: user.id, organizationId, branchId, role, status: 'ACTIVE' },
    });
    return { user, session: await login(API, user.email) };
  };
  const owner = await mkUser('OWNER', lab.id, null);
  const manager = await mkUser('MANAGER', lab.id, branch.id);
  const technician = await mkUser('LABORATORY', lab.id, branch.id);
  const doctor = await mkUser('DOCTOR', lab.id, branch.id);
  const reception = await mkUser('RECEPTION', lab.id, branch.id);
  const outsider = await mkUser('OWNER', clinic.id, null, 'OUTSIDER');

  const adminEmail = `admin-${tag}@s.test`;
  await prisma.platformAdmin.create({
    data: { email: adminEmail, displayName: 'A', passwordHash: hash, status: 'ACTIVE' },
  });
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: adminEmail, password: PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  const admin = { 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };

  Object.assign(ctx, {
    lab,
    branch,
    closedBranch,
    clinic,
    clinicBranch,
    blood,
    sugar,
    noPrice,
    hidden,
    elsewhere,
    owner,
    manager,
    technician,
    doctor,
    reception,
    outsider,
    admin,
    orders: [],
  });
});

after(async () => {
  await prisma.auditLog.deleteMany({ where: { entityType: 'LabOrder', entityId: { in: ctx.orders } } });
  await prisma.labOrder.deleteMany({ where: { organizationId: { in: [ctx.lab.id, ctx.clinic.id] } } });
  await prisma.facilityItem.deleteMany({ where: { branchId: { in: [ctx.branch.id, ctx.closedBranch.id, ctx.clinicBranch.id] } } });
  await prisma.organizationMembership.deleteMany({ where: { organizationId: { in: [ctx.lab.id, ctx.clinic.id] } } });
  await prisma.branch.deleteMany({ where: { organizationId: { in: [ctx.lab.id, ctx.clinic.id] } } });
  await prisma.organization.deleteMany({ where: { id: { in: [ctx.lab.id, ctx.clinic.id] } } });
  await prisma.platformAdminSession.deleteMany({ where: { admin: { email: { contains: tag } } } });
  await prisma.platformAdmin.deleteMany({ where: { email: { contains: tag } } });
  await prisma.user.deleteMany({ where: { email: { contains: tag } } });
  await prisma.$disconnect();
});

/**
 * The row behind a reference. The reference is derived from the row's own id, so the row is found by deriving it the
 * same way rather than by guessing which request was written last — two requests in the same millisecond would make
 * «the newest» the wrong answer.
 */
const rowFor = async (reference) => {
  assert.match(reference, /^LAB-[0-9A-F]{8}$/);
  const rows = await prisma.labOrder.findMany({ where: { branchId: ctx.branch.id }, select: { id: true } });
  const row = rows.find((r) => `LAB-${r.id.replace(/-/g, '').slice(0, 8).toUpperCase()}` === reference);
  assert.ok(row, 'the request the reference names should be on the branch: ' + reference);
  return row;
};

/** Every request a test makes is remembered so the file can delete exactly what it wrote. */
const remember = async (reference) => {
  const row = await rowFor(reference);
  ctx.orders.push(row.id);
  return row;
};

test('a patient sends a request with no account, and the lab reads the name, the number and the total', async () => {
  const r = await publicPost({
    branchId: ctx.branch.id,
    patientName: '  منى   محمد  ',
    patientPhone: '01012345678',
    itemIds: [ctx.blood.id, ctx.sugar.id],
    note: '  صايمة  ',
  });
  assert.equal(r.status, 201);
  const body = await r.json();
  assert.equal(body.status, 'REQUESTED');
  assert.equal(body.duplicate, false);
  assert.equal(body.branchName, 'فرع المعمل');
  assert.match(body.reference, /^LAB-[0-9A-F]{8}$/);

  const row = await remember(body.reference);
  const order = await prisma.labOrder.findUnique({
    where: { id: row.id },
    include: { items: { orderBy: { position: 'asc' } } },
  });
  // The number is stored the way a messaging provider reaches it, and the name and the note lose the extra spaces a
  // phone's keyboard leaves behind.
  assert.equal(order.patientPhone, '+201012345678');
  assert.equal(order.patientName, 'منى محمد');
  assert.equal(order.note, 'صايمة');
  assert.equal(order.source, 'PATIENT');
  assert.equal(order.currency, 'EGP');
  assert.equal(Number(order.totalPrice), 200.5);
  assert.deepEqual(
    order.items.map((i) => ({ name: i.nameAr, price: Number(i.price), sample: i.sampleType, hours: i.turnaroundHours, pos: i.position })),
    [
      { name: 'صورة دم كاملة', price: 120, sample: 'BLOOD', hours: 3, pos: 0 },
      { name: 'سكر صايم', price: 80.5, sample: 'BLOOD', hours: 24, pos: 1 },
    ],
  );
});

test('the same number and the same tests inside ten minutes is one request, not two taps', async () => {
  const again = await publicPost({
    branchId: ctx.branch.id,
    patientName: 'منى محمد',
    patientPhone: '01012345678',
    itemIds: [ctx.blood.id, ctx.sugar.id],
  });
  assert.equal(again.status, 201);
  const body = await again.json();
  assert.equal(body.duplicate, true);
  assert.match(body.reference, /^LAB-[0-9A-F]{8}$/);
  assert.equal(
    await prisma.labOrder.count({ where: { branchId: ctx.branch.id, patientPhone: '+201012345678' } }),
    1,
    'a double tap must not put the patient in the queue twice',
  );

  // The same order of ids the other way round is still the same request: the comparison does not depend on the order
  // the form happened to send them in.
  const reversed = await publicPost({
    branchId: ctx.branch.id,
    patientName: 'منى محمد',
    patientPhone: '01012345678',
    itemIds: [ctx.sugar.id, ctx.blood.id],
  });
  assert.equal((await reversed.json()).duplicate, true);
});

test('a different set of tests from the same number is its own request', async () => {
  const r = await publicPost({
    branchId: ctx.branch.id,
    patientName: 'منى محمد',
    patientPhone: '01012345678',
    itemIds: [ctx.sugar.id],
  });
  assert.equal(r.status, 201);
  const body = await r.json();
  assert.equal(body.duplicate, false);
  await remember(body.reference);
  assert.equal(await prisma.labOrder.count({ where: { branchId: ctx.branch.id, patientPhone: '+201012345678' } }), 2);
});

test('one test the lab does not offer refuses the whole request', async () => {
  const before = await prisma.labOrder.count({ where: { branchId: ctx.branch.id } });
  const r = await publicPost({
    branchId: ctx.branch.id,
    patientName: 'سعيد',
    patientPhone: '01111111111',
    itemIds: [ctx.blood.id, ctx.hidden.id],
  });
  assert.equal(r.status, 400);
  const body = await r.json();
  assert.equal(body.code, 'LAB_TEST_NOT_FOUND');
  assert.equal(await prisma.labOrder.count({ where: { branchId: ctx.branch.id } }), before, 'a refused request leaves nothing behind');
});

test('a test that belongs to another branch is not this branch’s test', async () => {
  const r = await publicPost({
    branchId: ctx.branch.id,
    patientName: 'سعيد',
    patientPhone: '01111111111',
    itemIds: [ctx.elsewhere.id],
  });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).code, 'LAB_TEST_NOT_FOUND');
});

test('a closed branch takes nothing', async () => {
  const r = await publicPost({
    branchId: ctx.closedBranch.id,
    patientName: 'سعيد',
    patientPhone: '01111111111',
    itemIds: [ctx.elsewhere.id],
  });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).code, 'LAB_BRANCH_CLOSED');
});

test('a clinic’s branch has no test requests, and says so instead of opening an empty queue', async () => {
  const r = await publicPost({
    branchId: ctx.clinicBranch.id,
    patientName: 'سعيد',
    patientPhone: '01111111111',
    itemIds: [ctx.blood.id],
  });
  assert.equal(r.status, 400);
  assert.equal((await r.json()).code, 'LAB_NOT_A_LABORATORY');
});

test('an address that is not a branch at all is not found', async () => {
  const r = await publicPost({
    branchId: randomUUID(),
    patientName: 'سعيد',
    patientPhone: '01111111111',
    itemIds: [ctx.blood.id],
  });
  assert.equal(r.status, 404);
  assert.equal((await r.json()).code, 'LAB_BRANCH_NOT_FOUND');
});

test('a number the lab could not call back is refused', async () => {
  // «000000» passes the field's own shape and still is not a number anyone can dial: that is the check that turns a
  // number into the form the lab calls back on, and it has its own answer.
  const undialable = await publicPost({
    branchId: ctx.branch.id,
    patientName: 'سعيد',
    patientPhone: '000000',
    itemIds: [ctx.blood.id],
  });
  assert.equal(undialable.status, 400);
  assert.equal((await undialable.json()).code, 'BOOKING_PHONE_FORMAT');

  // A value that is not even the shape of a number never reaches the lab: the form refuses it first.
  const malformed = await publicPost({
    branchId: ctx.branch.id,
    patientName: 'سعيد',
    patientPhone: '123',
    itemIds: [ctx.blood.id],
  });
  assert.equal(malformed.status, 400);
});

test('an empty request, or a name of one letter, is not a request', async () => {
  const empty = await publicPost({
    branchId: ctx.branch.id,
    patientName: 'سعيد',
    patientPhone: '01111111111',
    itemIds: [],
  });
  assert.equal(empty.status, 400);

  const shortName = await publicPost({
    branchId: ctx.branch.id,
    patientName: 'س',
    patientPhone: '01111111111',
    itemIds: [ctx.blood.id],
  });
  assert.equal(shortName.status, 400);
});

test('a test with no price on record makes the total unknown, not zero', async () => {
  const r = await publicPost({
    branchId: ctx.branch.id,
    patientName: 'هدى',
    patientPhone: '01222222222',
    itemIds: [ctx.noPrice.id],
  });
  assert.equal(r.status, 201);
  const body = await r.json();
  const row = await remember(body.reference);
  const order = await prisma.labOrder.findUnique({ where: { id: row.id } });
  assert.equal(order.totalPrice, null, 'the page says «السعر عند المعمل» rather than telling the patient his test is free');
});

test('the desk takes a walk-in, and the record says the desk took it', async () => {
  const r = await call(ctx.technician.session, 'POST', `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders`, {
    patientName: 'كريم',
    patientPhone: '01234567890',
    itemIds: [ctx.blood.id],
    note: 'جاي من العيادة',
  });
  assert.equal(r.status, 201);
  const body = await r.json();
  assert.equal(body.status, 'REQUESTED');
  assert.match(body.reference, /^LAB-[0-9A-F]{8}$/);
  ctx.orders.push(body.id);

  const order = await prisma.labOrder.findUnique({ where: { id: body.id } });
  assert.equal(order.source, 'DESK');
  assert.equal(order.patientPhone, '+201234567890');

  const audit = await prisma.auditLog.findFirst({
    where: { entityType: 'LabOrder', entityId: body.id, action: 'LAB_ORDER_CREATED' },
  });
  assert.ok(audit, 'the desk’s own entry is written');
  assert.equal(audit.actorUserId, ctx.technician.user.id);
  assert.deepEqual(audit.metadata, { branchId: ctx.branch.id, source: 'DESK' });
});

test('the owner and the manager work the queues as well as the lab’s own role', async () => {
  for (const who of [ctx.owner, ctx.manager]) {
    const r = await call(who.session, 'GET', `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders`);
    assert.equal(r.status, 200);
  }
});

test('a doctor, a receptionist and a stranger cannot open a lab’s queue', async () => {
  for (const who of [ctx.doctor, ctx.reception, ctx.outsider]) {
    const r = await call(who.session, 'GET', `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders`);
    assert.equal(r.status, 403, 'role ' + who.user.displayName);
  }
  const move = await call(
    ctx.doctor.session,
    'PATCH',
    `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders/${ctx.orders[0]}`,
    { status: 'IN_PROGRESS' },
  );
  assert.equal(move.status, 403);
});

test('the queue comes back with a count on each tab, newest request at the top', async () => {
  const r = await call(ctx.technician.session, 'GET', `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders`);
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.ok(Array.isArray(body.orders));
  assert.ok(body.orders.length >= 3);
  for (const order of body.orders) {
    assert.match(order.reference, /^LAB-[0-9A-F]{8}$/);
    assert.ok(['REQUESTED', 'IN_PROGRESS', 'READY'].includes(order.status));
    assert.equal(typeof order.totalPrice === 'number' || order.totalPrice === null, true);
    assert.ok(order.items.every((i) => typeof i.price === 'number' || i.price === null));
  }
  assert.deepEqual(body.counts, { REQUESTED: body.orders.length, IN_PROGRESS: 0, READY: 0 });

  // The tab the lab opens first reads its own queue newest first, so the request that just arrived is at the top.
  const incoming = await (
    await call(ctx.technician.session, 'GET', `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders?status=REQUESTED`)
  ).json();
  const times = incoming.orders.map((o) => new Date(o.createdAt).getTime());
  assert.deepEqual(
    times,
    [...times].sort((a, b) => b - a),
  );

  // A queue that is empty answers with an empty list and a zero on its tab, not with an error.
  const delivered = await (
    await call(ctx.technician.session, 'GET', `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders?status=DELIVERED`)
  ).json();
  assert.deepEqual(delivered.orders, []);
  assert.equal(delivered.counts.REQUESTED, incoming.orders.length);

  // A status the screen does not send falls back to the three open queues rather than answering nothing.
  const unknown = await (
    await call(ctx.technician.session, 'GET', `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders?status=WHATEVER`)
  ).json();
  assert.equal(unknown.orders.length, body.orders.length);
});

test('the catalogue is the tests the patient can see, with the price and the sample', async () => {
  const r = await call(ctx.technician.session, 'GET', `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/catalog`);
  assert.equal(r.status, 200);
  const rows = await r.json();
  const ids = rows.map((row) => row.id);
  assert.ok(ids.includes(ctx.blood.id));
  assert.ok(ids.includes(ctx.noPrice.id));
  assert.ok(!ids.includes(ctx.hidden.id), 'a hidden test is not offered at the desk either');
  assert.ok(!ids.includes(ctx.elsewhere.id));
  const blood = rows.find((row) => row.id === ctx.blood.id);
  assert.deepEqual(
    { price: blood.price, sample: blood.sampleType, hours: blood.turnaroundHours, available: blood.isAvailable },
    { price: 120, sample: 'BLOOD', hours: 3, available: true },
  );
  assert.equal(rows.find((row) => row.id === ctx.noPrice.id).price, null);
  // The list is the lab's own order, so the desk and the patient's page show the same tests in the same order.
  assert.ok(ids.indexOf(ctx.blood.id) < ids.indexOf(ctx.sugar.id));
});

test('a request moves one step at a time, and each step stamps its own time', async () => {
  const id = ctx.orders[0];
  const start = await call(ctx.technician.session, 'PATCH', `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders/${id}`, {
    status: 'IN_PROGRESS',
  });
  assert.equal(start.status, 200);
  assert.deepEqual(await start.json(), { id, status: 'IN_PROGRESS' });
  let order = await prisma.labOrder.findUnique({ where: { id } });
  assert.equal(order.status, 'IN_PROGRESS');
  assert.ok(order.acceptedAt, 'the time the lab took it in is recorded');
  assert.equal(order.readyAt, null);

  const ready = await call(ctx.technician.session, 'PATCH', `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders/${id}`, {
    status: 'READY',
  });
  assert.equal(ready.status, 200);
  order = await prisma.labOrder.findUnique({ where: { id } });
  assert.equal(order.status, 'READY');
  assert.ok(order.readyAt);

  const delivered = await call(ctx.technician.session, 'PATCH', `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders/${id}`, {
    status: 'DELIVERED',
  });
  assert.equal(delivered.status, 200);
  order = await prisma.labOrder.findUnique({ where: { id } });
  assert.equal(order.status, 'DELIVERED');
  assert.ok(order.deliveredAt);

  // Each move leaves its own line in the record, with the two states it went between.
  const trail = await prisma.auditLog.findMany({
    where: { entityType: 'LabOrder', entityId: id },
    orderBy: { createdAt: 'asc' },
    select: { action: true, metadata: true, actorUserId: true },
  });
  assert.deepEqual(
    trail.map((t) => t.action),
    ['LAB_ORDER_IN_PROGRESS', 'LAB_ORDER_READY', 'LAB_ORDER_DELIVERED'],
  );
  assert.deepEqual(trail[0].metadata, { branchId: ctx.branch.id, from: 'REQUESTED', to: 'IN_PROGRESS' });
  assert.equal(trail[0].actorUserId, ctx.technician.user.id);

  // A delivered result leaves the three queues: the tab no longer counts it.
  const counts = await (
    await call(ctx.technician.session, 'GET', `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders`)
  ).json();
  assert.equal(
    counts.orders.some((o) => o.id === id),
    false,
  );
});

test('a request cannot walk backwards, and the refusal names the two states', async () => {
  const id = ctx.orders[0];
  const back = await call(ctx.technician.session, 'PATCH', `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders/${id}`, {
    status: 'READY',
  });
  assert.equal(back.status, 409);
  const body = await back.json();
  assert.equal(body.code, 'LAB_ORDER_INVALID_MOVE');
  assert.equal(body.from, 'DELIVERED');
  assert.equal(body.to, 'READY');
  assert.equal((await prisma.labOrder.findUnique({ where: { id } })).status, 'DELIVERED');
});

test('a request cancelled at the desk keeps the reason the desk typed', async () => {
  const created = await call(ctx.technician.session, 'POST', `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders`, {
    patientName: 'نادية',
    patientPhone: '01555555555',
    itemIds: [ctx.sugar.id],
  });
  const { id } = await created.json();
  ctx.orders.push(id);

  const cancel = await call(ctx.technician.session, 'PATCH', `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders/${id}`, {
    status: 'CANCELLED',
    reason: '  المريض مشي  ',
  });
  assert.equal(cancel.status, 200);
  const order = await prisma.labOrder.findUnique({ where: { id } });
  assert.equal(order.status, 'CANCELLED');
  assert.ok(order.cancelledAt);
  assert.equal(order.cancelReason, 'المريض مشي');

  // The order keeps the reason without the spaces around it; the record keeps what the desk actually typed.
  const audit = await prisma.auditLog.findFirst({
    where: { entityType: 'LabOrder', entityId: id, action: 'LAB_ORDER_CANCELLED' },
  });
  assert.ok(audit);
  assert.equal(audit.reason.trim(), 'المريض مشي');
});

test('a request that is not at this lab is not found, and a status the screen cannot send is refused', async () => {
  const missing = await call(
    ctx.technician.session,
    'PATCH',
    `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders/${randomUUID()}`,
    { status: 'IN_PROGRESS' },
  );
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).code, 'LAB_ORDER_NOT_FOUND');

  const badStatus = await call(
    ctx.technician.session,
    'PATCH',
    `/organizations/${ctx.lab.id}/branches/${ctx.branch.id}/lab/orders/${ctx.orders[1]}`,
    { status: 'DONE' },
  );
  assert.equal(badStatus.status, 400);
});

test('the panel moves a request on the lab’s own rules, and the log says an administrator did it', async () => {
  // A request the lab cannot find is often one sitting in the wrong queue, which is the case this move exists for.
  const sent = await publicPost({
    branchId: ctx.branch.id,
    patientName: 'هدى سامي',
    patientPhone: '01098765432',
    itemIds: [ctx.sugar.id],
  });
  assert.equal(sent.status, 201);
  const { reference } = await sent.json();
  const { id } = await remember(reference);
  const move = (status, headers = ctx.admin) =>
    fetch(API + `/platform-admin/manage/branches/${ctx.branch.id}/lab/orders/${id}`, {
      method: 'PATCH',
      headers: { ...headers, 'content-type': 'application/json' },
      body: JSON.stringify({ status }),
    });

  // Nobody signed in cannot move anything, and a clinic's branch is not a lab.
  assert.equal((await move('IN_PROGRESS', {})).status, 401);
  const notALab = await fetch(API + `/platform-admin/manage/branches/${ctx.clinicBranch.id}/lab/orders/${id}`, {
    method: 'PATCH',
    headers: { ...ctx.admin, 'content-type': 'application/json' },
    body: JSON.stringify({ status: 'IN_PROGRESS' }),
  });
  assert.equal(notALab.status, 400);
  assert.equal((await notALab.json()).code, 'LAB_NOT_A_LABORATORY');
  const missing = await fetch(API + `/platform-admin/manage/branches/${ctx.branch.id}/lab/orders/${randomUUID()}`, {
    method: 'PATCH',
    headers: { ...ctx.admin, 'content-type': 'application/json' },
    body: JSON.stringify({ status: 'IN_PROGRESS' }),
  });
  assert.equal(missing.status, 404);
  assert.equal((await missing.json()).code, 'LAB_ORDER_NOT_FOUND');

  assert.equal((await move('IN_PROGRESS')).status, 200);
  assert.equal((await move('READY')).status, 200);
  // Backwards is refused, exactly as the lab's own screen refuses it.
  const backwards = await move('IN_PROGRESS');
  assert.equal(backwards.status, 409);
  assert.equal((await backwards.json()).code, 'LAB_ORDER_INVALID_MOVE');
  // A status the state machine has no word for never reaches it.
  assert.equal((await move('DONE')).status, 400);

  const row = await prisma.labOrder.findUniqueOrThrow({ where: { id }, select: { status: true } });
  assert.equal(row.status, 'READY', 'a refused move leaves the request where it was');

  const admin = await prisma.platformAdmin.findFirstOrThrow({ where: { email: { contains: tag } } });
  const audits = await prisma.auditLog.findMany({
    where: { entityType: 'LabOrder', entityId: id, action: { in: ['LAB_ORDER_IN_PROGRESS', 'LAB_ORDER_READY'] } },
    select: { action: true, actorType: true, metadata: true },
  });
  assert.equal(audits.length, 2);
  for (const audit of audits) {
    assert.equal(audit.actorType, 'ADMIN', 'the log says an administrator moved it, not the lab');
    assert.equal(audit.metadata.platformAdminId, admin.id);
  }

  // The lab's own queue is the same answer: the request left «طلبات واردة» for «جاهزة للتسليم».
  const queue = await adminCall('GET', `/platform-admin/manage/branches/${ctx.branch.id}/lab/orders`);
  const listed = (await queue.json()).orders.find((o) => o.id === id);
  assert.equal(listed.status, 'READY');
});

test('the panel answers a lab that calls about a request it cannot find', async () => {
  const anonymous = await fetch(API + `/platform-admin/manage/branches/${ctx.branch.id}/lab/orders`);
  assert.equal(anonymous.status, 401);

  const r = await adminCall('GET', `/platform-admin/manage/branches/${ctx.branch.id}/lab/orders`);
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.ok(Array.isArray(body.orders));
  assert.ok(body.orders.every((o) => o.status !== undefined));
  assert.equal(typeof body.counts.REQUESTED, 'number');

  const wrongPlace = await adminCall('GET', `/platform-admin/manage/branches/${ctx.clinicBranch.id}/lab/orders`);
  assert.equal(wrongPlace.status, 400);
  assert.equal((await wrongPlace.json()).code, 'LAB_NOT_A_LABORATORY');
});
