// Clinic operations: weekly schedule, phone/walk-in booking, closing visits (attended / no-show). Needs PostgreSQL + `npm run build:api`.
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

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const J = { 'content-type': 'application/json' };
const c = {};
const call = (method, p, t, body, h = {}) =>
  fetch(API + p, {
    method,
    headers: { ...J, 'x-client-type': 'mobile', ...(t ? { authorization: `Bearer ${t}` } : {}), ...h },
    body: body ? JSON.stringify(body) : undefined,
  });
const login = async (identifier) =>
  (await (await call('POST', '/auth/login', null, { identifier, password: 'Correct-Horse-9' })).json()).accessToken;
const hrs = (h) => new Date(Date.now() + h * 3600_000);

before(async () => {
  ({ api: API } = await startApi({ stdio: 'inherit' }));
  const tag = randomUUID().slice(0, 6);
  const hash = await argon2.hash('Correct-Horse-9');
  const gov = await prisma.governorate.create({ data: { nameAr: 'ك' + tag } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'م' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'ق' } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف ' + tag, category: 'CONSULTATION' } });
  const user = (n) => prisma.user.create({ data: { email: `${n}-${tag}@o.test`, displayName: n, passwordHash: hash, status: 'ACTIVE' } });
  const mkOrg = async (n) => {
    const org = await prisma.organization.create({ data: { name: `Org ${n} ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
    const branch = await prisma.branch.create({
      data: { organizationId: org.id, villageId: village.id, name: 'فرع ' + n, addressLine: 'x' },
    });
    const svc = await prisma.branchService.create({
      data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', durationMinutes: 30 },
    });
    return { org, branch, svc };
  };
  const role = async (n, o, r, withBranch = true) => {
    const u = await user(n);
    await prisma.organizationMembership.create({
      data: { userId: u.id, organizationId: o.org.id, branchId: withBranch ? o.branch.id : null, role: r, status: 'ACTIVE' },
    });
    return u;
  };
  const A = await mkOrg('A'),
    B = await mkOrg('B');
  const mgrA = await role('mgrA', A, 'MANAGER'),
    recA = await role('recA', A, 'RECEPTION'),
    docA = await role('docA', A, 'DOCTOR'),
    recB = await role('recB', B, 'RECEPTION');
  Object.assign(c, {
    tag,
    A,
    B,
    tok: { mgrA: await login(mgrA.email), recA: await login(recA.email), docA: await login(docA.email), recB: await login(recB.email) },
  });
  c.slots = [];
  for (const h of [24, 25, 26])
    c.slots.push(
      await prisma.availabilitySlot.create({
        data: { branchServiceId: A.svc.id, slotKey: randomUUID(), startsAt: hrs(h), endsAt: hrs(h + 0.5), capacity: 1 },
      }),
    );
});
after(async () => {
  await prisma.$disconnect();
});

const base = () => `/organizations/${c.A.org.id}/branches/${c.A.branch.id}`;

test('service list: manager and reception of the clinic only', async () => {
  const ok = await call('GET', `${base()}/services`, c.tok.mgrA);
  assert.equal(ok.status, 200);
  const list = await ok.json();
  assert.equal(list.length, 1);
  assert.equal(list[0].id, c.A.svc.id);
  assert.equal(list[0].durationMinutes, 30);
  assert.equal((await call('GET', `${base()}/services`, c.tok.recA)).status, 200);
  assert.equal((await call('GET', `${base()}/services`, c.tok.docA)).status, 403);
  assert.equal((await call('GET', `${base()}/services`, c.tok.recB)).status, 403);
});

test('weekly schedule: manager adds hours, slots are generated; reception cannot', async () => {
  const today = new Date().toISOString().slice(0, 10);
  const end = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  for (let wd = 0; wd < 7; wd++) {
    const r = await call('POST', `${base()}/services/${c.A.svc.id}/schedule/rules`, c.tok.mgrA, {
      weekday: wd,
      startTime: '08:00',
      endTime: '12:00',
      effectiveFrom: today,
    });
    assert.ok(r.status < 300, 'rule ' + r.status);
  }
  assert.equal(
    (
      await call('POST', `${base()}/services/${c.A.svc.id}/schedule/rules`, c.tok.recA, {
        weekday: 1,
        startTime: '08:00',
        endTime: '12:00',
        effectiveFrom: today,
      })
    ).status,
    403,
  );
  const g = await call('POST', `${base()}/services/${c.A.svc.id}/schedule/slots/generate`, c.tok.mgrA, { fromDate: today, toDate: end });
  assert.ok(g.status < 300);
  const rules = await (await call('GET', `${base()}/services/${c.A.svc.id}/schedule/rules`, c.tok.mgrA)).json();
  assert.equal(rules.length, 7);
  const n = await prisma.availabilitySlot.count({ where: { branchServiceId: c.A.svc.id } });
  assert.ok(n > 3);
});

test('phone booking: staff books a slot, cannot use another clinic service, replay is safe', async () => {
  const body = {
    branchServiceId: c.A.svc.id,
    slotId: c.slots[0].id,
    patientName: 'مريض تليفون',
    patientPhone: '+201011110001',
    consentAttested: true,
  };
  const key = 'phone-' + randomUUID();
  const r = await call('POST', `/bookings${base()}/phone-booking`, c.tok.recA, body, { 'idempotency-key': key });
  assert.equal(r.status, 201);
  const b = await r.json();
  assert.equal(b.status, 'CONFIRMED');
  assert.ok(b.manageToken);
  const row = await prisma.booking.findFirst({ where: { publicReference: b.publicReference } });
  assert.equal(row.source, 'PHONE');
  assert.equal(row.slotId, c.slots[0].id);
  const again = await call('POST', `/bookings${base()}/phone-booking`, c.tok.recA, body, { 'idempotency-key': key });
  const a = await again.json();
  assert.equal(a.publicReference, b.publicReference);
  const taken = await call(
    'POST',
    `/bookings${base()}/phone-booking`,
    c.tok.recA,
    { ...body, patientPhone: '+201011110002' },
    { 'idempotency-key': 'phone-' + randomUUID() },
  );
  assert.equal(taken.status, 409);
  const cross = await call(
    'POST',
    `/bookings${base()}/phone-booking`,
    c.tok.recA,
    { ...body, branchServiceId: c.B.svc.id, slotId: c.slots[1].id, patientPhone: '+201011110003' },
    { 'idempotency-key': 'phone-' + randomUUID() },
  );
  assert.equal(cross.status, 404);
  assert.equal(
    (
      await call(
        'POST',
        `/bookings${base()}/phone-booking`,
        c.tok.recB,
        { ...body, slotId: c.slots[1].id, patientPhone: '+201011110004' },
        { 'idempotency-key': 'phone-' + randomUUID() },
      )
    ).status,
    403,
  );
  assert.equal(
    (
      await call(
        'POST',
        `/bookings${base()}/phone-booking`,
        c.tok.docA,
        { ...body, slotId: c.slots[1].id, patientPhone: '+201011110005' },
        { 'idempotency-key': 'phone-' + randomUUID() },
      )
    ).status,
    403,
  );
  c.phoneBooking = row;
});

test('close visit: not before the visit, then attended or no-show once, never across clinics', async () => {
  const early = await call('POST', `/bookings${base()}/${c.phoneBooking.id}/complete`, c.tok.recA);
  assert.equal(early.status, 409);
  await prisma.booking.update({ where: { id: c.phoneBooking.id }, data: { confirmedStartAt: hrs(-2), confirmedEndAt: hrs(-1.5) } });
  assert.equal((await call('POST', `/bookings${base()}/${c.phoneBooking.id}/complete`, c.tok.recB)).status, 403);
  const ok = await call('POST', `/bookings${base()}/${c.phoneBooking.id}/complete`, c.tok.docA);
  assert.equal(ok.status, 201);
  assert.equal((await ok.json()).status, 'COMPLETED');
  assert.equal((await call('POST', `/bookings${base()}/${c.phoneBooking.id}/no-show`, c.tok.recA)).status, 409);
  const r2 = await (
    await call(
      'POST',
      `/bookings${base()}/phone-booking`,
      c.tok.recA,
      {
        branchServiceId: c.A.svc.id,
        slotId: c.slots[2].id,
        patientName: 'مريض تاني',
        patientPhone: '+201011110006',
        consentAttested: true,
      },
      { 'idempotency-key': 'phone-' + randomUUID() },
    )
  ).json();
  await prisma.booking.update({
    where: { publicReference: r2.publicReference },
    data: { confirmedStartAt: hrs(-3), confirmedEndAt: hrs(-2.5) },
  });
  const row2 = await prisma.booking.findFirst({ where: { publicReference: r2.publicReference } });
  const ns = await call('POST', `/bookings${base()}/${row2.id}/no-show`, c.tok.recA);
  assert.equal((await ns.json()).status, 'NO_SHOW');
  const ev = await prisma.bookingEvent.findMany({ where: { bookingId: row2.id }, select: { eventType: true } });
  assert.ok(ev.some((e) => e.eventType === 'BOOKING_NO_SHOW'));
});

test('clinic self sign-up: pending and invisible, owner logs in, adds a service that stays inactive, edits price', async () => {
  const village = await prisma.village.findFirst();
  const tag2 = randomUUID().slice(0, 6);
  const body = {
    ownerName: 'د. تجربة',
    identifier: `owner-${tag2}@o.test`,
    password: 'Strong-Pass-1234',
    clinicName: 'عيادة جديدة ' + tag2,
    type: 'CLINIC',
    villageId: village.id,
    addressLine: 'شارع الاختبار',
  };
  assert.equal((await call('POST', '/public/clinic-signup', null, { ...body, password: 'short1' })).status, 400);
  assert.equal((await call('POST', '/public/clinic-signup', null, { ...body, password: 'onlyletterspassword' })).status, 400);
  const ok = await call('POST', '/public/clinic-signup', null, body);
  assert.equal(ok.status, 201);
  const r = await ok.json();
  assert.equal(r.status, 'PENDING_REVIEW');
  // Email shape check must stay linear on a long hostile identifier (Sonar S8786) and still reject bad shapes.
  for (const identifier of ['owner@o', '@o.test', 'a@b@c.test', 'own er@o.test', 'a'.repeat(200) + '@' + '.'.repeat(30)]) {
    const t0 = Date.now();
    assert.equal((await call('POST', '/public/clinic-signup', null, { ...body, identifier })).status, 400, identifier.slice(0, 20));
    assert.ok(Date.now() - t0 < 500, 'email check must not backtrack pathologically');
  }
  assert.equal((await call('POST', '/public/clinic-signup', null, body)).status, 409);
  const org = await prisma.organization.findUnique({ where: { id: r.organizationId } });
  assert.equal(org.verificationStatus, 'PENDING');
  const pub = await (await call('GET', `/directory/services?q=${encodeURIComponent('عيادة جديدة ' + tag2)}`)).json();
  assert.equal(pub.items.length, 0);
  const tok = (await (await call('POST', '/auth/login', null, { identifier: body.identifier, password: body.password })).json())
    .accessToken;
  assert.ok(tok);
  const branch = await prisma.branch.findFirst({ where: { organizationId: org.id } });
  const b = `/organizations/${org.id}/branches/${branch.id}`;
  const add = await call('POST', `${b}/services`, tok, {
    serviceName: 'كشف باطنة ' + tag2,
    bookingMode: 'DIRECT',
    durationMinutes: 20,
    price: 150,
  });
  assert.equal(add.status, 201);
  const list = await (await call('GET', `${b}/services`, tok)).json();
  assert.equal(list.length, 1);
  assert.equal(list[0].isActive, false);
  assert.equal(list[0].price, 150);
  const up = await call('PATCH', `${b}/services/${list[0].id}`, tok, { price: 200, durationMinutes: 25 });
  assert.equal(up.status, 200);
  const list2 = await (await call('GET', `${b}/services`, tok)).json();
  assert.equal(list2[0].price, 200);
  assert.equal(list2[0].durationMinutes, 25);
  assert.equal((await call('PATCH', `${b}/services/${list[0].id}`, tok, { price: -1 })).status, 400);
  assert.equal(
    (await call('PATCH', `/organizations/${c.A.org.id}/branches/${c.A.branch.id}/services/${c.A.svc.id}`, tok, { price: 1 })).status,
    403,
  );
  const pub2 = await (await call('GET', `/directory/services?q=${encodeURIComponent('كشف باطنة ' + tag2)}`)).json();
  assert.equal(pub2.items.length, 0);
});

test('admin overview and audit log: counts only, admin-only, no patient data', async () => {
  const hash = await argon2.hash('Correct-Horse-9');
  const email = `adm-${c.tag}@o.test`;
  await prisma.platformAdmin.create({ data: { email, displayName: 'A', passwordHash: hash, status: 'ACTIVE' } });
  const l = await (
    await fetch(API + '/platform-admin/login', {
      method: 'POST',
      headers: { ...J, 'x-client-type': 'mobile' },
      body: JSON.stringify({ email, password: 'Correct-Horse-9' }),
    })
  ).json();
  const H = { headers: { 'x-client-type': 'mobile', authorization: `Bearer ${l.accessToken}` } };
  assert.equal((await fetch(API + '/platform-admin/overview')).status, 401);
  assert.equal((await fetch(API + '/platform-admin/audit-log')).status, 401);
  assert.equal(
    (await fetch(API + '/platform-admin/overview', { headers: { 'x-client-type': 'mobile', authorization: `Bearer ${c.tok.mgrA}` } }))
      .status,
    401,
  );
  const ov = await (await fetch(API + '/platform-admin/overview?days=7', H)).json();
  assert.equal(ov.days, 7);
  assert.ok(ov.clinicsByStatus.VERIFIED >= 2);
  assert.equal(typeof ov.bookings.total, 'number');
  assert.equal(ov.daily.length, 7);
  assert.ok(ov.daily.every((d) => /^\d{4}-\d\d-\d\d$/.test(d.date)));
  // One definition of a booking, labelled: appointment date in Cairo, last 7 days up to today, upcoming counted apart.
  assert.equal(ov.window.basis, 'APPOINTMENT_DATE');
  assert.equal(ov.window.to, ov.daily.at(-1).date);
  assert.equal(ov.window.from, ov.daily[0].date);
  assert.equal(typeof ov.bookings.upcoming, 'number');
  assert.equal(typeof ov.bookings.madeInWindow, 'number');
  assert.equal(
    ov.daily.reduce((n, d) => n + d.bookings, 0),
    ov.bookings.total,
    'the daily bars add up to the total',
  );
  const txt = JSON.stringify(ov);
  assert.ok(!/patientName|patientPhone|\+20|@/.test(txt));
  const au = await (await fetch(API + '/platform-admin/audit-log?limit=5', H)).json();
  assert.ok(Array.isArray(au.entries) && au.entries.length <= 5);
  assert.ok(au.entries.every((e) => !('metadata' in e)));
});

test('staff phone booking with no client key: the API issues one', async () => {
  const mk = (h) =>
    prisma.availabilitySlot.create({
      data: { branchServiceId: c.A.svc.id, slotKey: randomUUID(), startsAt: hrs(h), endsAt: hrs(h + 0.5), capacity: 1 },
    });
  const book = (slotId, patientPhone) =>
    call('POST', `/bookings${base()}/phone-booking`, c.tok.recA, {
      branchServiceId: c.A.svc.id,
      slotId,
      patientName: 'مريض بلا مفتاح',
      consentAttested: true,
      patientPhone,
    });
  const s1 = await mk(30),
    s2 = await mk(31);
  const a = await book(s1.id, '+201011110011');
  assert.equal(a.status, 201);
  const first = await a.json();
  assert.equal(first.status, 'CONFIRMED');
  assert.ok(first.manageToken);
  const b = await book(s2.id, '+201011110012');
  assert.equal(b.status, 201);
  assert.notEqual((await b.json()).publicReference, first.publicReference);
  const short = await call(
    'POST',
    `/bookings${base()}/phone-booking`,
    c.tok.recA,
    { branchServiceId: c.A.svc.id, slotId: s1.id, patientName: 'مريض', consentAttested: true, patientPhone: '+201011110013' },
    { 'idempotency-key': 'short' },
  );
  assert.equal(short.status, 400);
});
