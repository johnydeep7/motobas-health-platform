// «الطابور الحي»: the clinic's own switch, the desk board, the wall screen and the patient's own turn.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID, createHash } from 'node:crypto';
import * as argon2 from 'argon2';
import { login, TEST_PASSWORD as PW } from './helpers/auth.mjs';
import { restoreSwitches } from './helpers/feature-switches.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `lq${randomUUID().slice(0, 6)}`;
const ctx = {};
const call = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });

/** Today, in Cairo, as YYYY-MM-DD: the board answers for the Cairo day it is asked about. */
const cairoToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/** Midnight today in Cairo, as an instant: the fixture's times are minutes after it, so they are always in the past. */
const dayStart = () => new Date(`${cairoToday()}T00:00:00.000+02:00`);
const minutesAfterStart = (minutes) => new Date(dayStart().getTime() + minutes * 60_000);

/** A booking at the fixture branch, at a given Cairo hour today, with the token the patient's page would hold. */
async function booking({ minutes, status, name, isTest = false }) {
  const token = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
  const row = await prisma.booking.create({
    data: {
      publicReference: `${tag}${minutes}${Math.random().toString(36).slice(2, 6)}`.slice(0, 20).toUpperCase(),
      patientNameSnapshot: name,
      patientPhoneSnapshot: '01000000000',
      branchId: ctx.branch.id,
      branchServiceId: ctx.service.id,
      status,
      mode: 'REQUEST',
      idempotencyKey: randomUUID(),
      manageTokenHash: createHash('sha256').update(token).digest('hex'),
      manageTokenExpiresAt: new Date(Date.now() + 86_400_000),
      // Both ends, because the table holds a check that a confirmed time is a pair.
      confirmedStartAt: minutesAfterStart(minutes),
      confirmedEndAt: minutesAfterStart(minutes + 30),
      isTest,
    },
  });
  return { row, token };
}

const openQueue = () =>
  prisma.featureSwitch.upsert({
    where: { key: 'LIVE_QUEUE' },
    create: { key: 'LIVE_QUEUE', labelAr: 'الطابور الحي وحالة الدور', descriptionAr: 'شاشة الانتظار ودور المريض', isEnabled: true },
    update: { isEnabled: true },
  });
const setClinicQueue = (enabled) => prisma.organization.update({ where: { id: ctx.org.id }, data: { queueEnabled: enabled } });

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  ctx.org = await prisma.organization.create({ data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  ctx.branch = await prisma.branch.create({
    data: { organizationId: ctx.org.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع' },
  });
  const svc = await prisma.medicalService.create({ data: { nameAr: `كشف-${tag}`, category: 'CONSULTATION' } });
  ctx.service = await prisma.branchService.create({ data: { branchId: ctx.branch.id, medicalServiceId: svc.id, bookingMode: 'REQUEST' } });

  const hash = await argon2.hash(PW);
  const user = await prisma.user.create({
    data: { email: `reception-${tag}@t.test`, displayName: 'استقبال', passwordHash: hash, status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: user.id, organizationId: ctx.org.id, branchId: ctx.branch.id, role: 'RECEPTION', status: 'ACTIVE' },
  });
  const outsider = await prisma.user.create({
    data: { email: `outsider-${tag}@t.test`, displayName: 'غريب', passwordHash: hash, status: 'ACTIVE' },
  });
  ctx.session = await login(API, user.email);
  ctx.outsiderSession = await login(API, outsider.email);

  // The first patient is already in the room: the board's «now» is the last patient the desk checked in, so the
  // fixture says so instead of hoping the test runs after ten o'clock.
  // Minutes after midnight, so both times have already come whatever hour the suite runs at, and the desk can close
  // a visit without the server rightly refusing because the appointment has not started.
  ctx.first = await booking({ minutes: 0, status: 'CHECKED_IN', name: 'محمد علي حسن' });
  ctx.second = await booking({ minutes: 1, status: 'CONFIRMED', name: 'سارة إبراهيم' });
  ctx.cancelled = await booking({ minutes: 2, status: 'CANCELLED', name: 'حجز ملغي' });
});

after(async () => {
  await restoreSwitches(prisma, ['LIVE_QUEUE'])();
  await prisma.booking.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.branchService.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.branch.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.organizationMembership.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.organization.deleteMany({ where: { id: ctx.org.id } });
  await prisma.user.deleteMany({ where: { email: { contains: tag } } });
  await prisma.$disconnect();
});

test('a clinic that never opened the queue answers «مقفول» and no names at all', async () => {
  const r = await fetch(`${API}/bookings/queue/${ctx.branch.id}`);
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.enabled, false);
  assert.deepEqual(body.list, []);
  assert.equal(body.now, null);
  assert.equal(JSON.stringify(body).includes('محمد'), false);

  // The desk's own read says the same thing, and the patient's page gets the same closed answer.
  const desk = await (await call(ctx.session, 'GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/queue`)).json();
  assert.equal(desk.enabled, false);
  assert.deepEqual(desk.list, []);
  const turn = await (
    await fetch(`${API}/bookings/manage/queue`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ publicReference: ctx.first.row.publicReference, manageToken: ctx.first.token }),
    })
  ).json();
  assert.equal(turn.enabled, false);
});

test('the platform switch alone is not enough: the clinic has to open it too', async () => {
  await openQueue();
  const closed = await (await fetch(`${API}/bookings/queue/${ctx.branch.id}`)).json();
  assert.equal(closed.enabled, false);

  await setClinicQueue(true);
  const open = await (await fetch(`${API}/bookings/queue/${ctx.branch.id}`)).json();
  assert.equal(open.enabled, true);
});

test('the wall screen shows today in order, short names only, and never a cancelled booking', async () => {
  const body = await (await fetch(`${API}/bookings/queue/${ctx.branch.id}`)).json();
  assert.deepEqual(
    body.list.map((row) => [row.position, row.state]),
    [
      [1, 'NOW'],
      [2, 'WAITING'],
    ],
  );
  assert.equal(body.list[0].label, 'محمد ع.');
  assert.equal(body.list[1].label, 'سارة إ.');
  assert.equal(JSON.stringify(body).includes('01000000000'), false);
});

test('a test booking never takes a place on the queue, by flag or by name', async () => {
  // The month counter learned this in #535; the door screen reads the same rule. A seeded row that is checked in would
  // otherwise stand as «الدور الحالي» in front of a waiting room, and a row called «تجربة» would push every real turn
  // down by one — a false number on the one screen whose whole argument is that its numbers are real.
  const flagged = await booking({ minutes: 3, status: 'CHECKED_IN', name: 'مريض حقيقي', isTest: true });
  const named = await booking({ minutes: 4, status: 'CONFIRMED', name: 'تجربة ت. ١٠:٠٠ ص' });

  const body = await (await fetch(`${API}/bookings/queue/${ctx.branch.id}`)).json();
  assert.deepEqual(
    body.list.map((row) => row.label),
    ['محمد ع.', 'سارة إ.'],
  );
  // The one in the room is the real patient, not the seeded row that arrived after them.
  assert.equal(body.now.label, 'محمد ع.');
  assert.equal(body.waiting, 1);
  assert.equal(JSON.stringify(body).includes('تجربة'), false);

  // The desk reads the same list, so the two never disagree about who is in the queue.
  const desk = await (await call(ctx.session, 'GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/queue`)).json();
  const ids = desk.list.map((row) => row.id);
  assert.equal(ids.includes(flagged.row.id), false);
  assert.equal(ids.includes(named.row.id), false);
});

test('the patient reads their own place and the people before them, and nobody else’s name', async () => {
  const r = await fetch(`${API}/bookings/manage/queue`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ publicReference: ctx.second.row.publicReference, manageToken: ctx.second.token }),
  });
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.enabled, true);
  assert.equal(body.onBoard, true);
  assert.equal(body.position, 2);
  assert.equal(body.ahead, 1);
  assert.equal(body.state, 'WAITING');
  assert.equal(JSON.stringify(body).includes('محمد'), false);

  // The wrong token is refused, like every other read of a booking.
  const bad = await fetch(`${API}/bookings/manage/queue`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ publicReference: ctx.second.row.publicReference, manageToken: 'x'.repeat(64) }),
  });
  assert.equal(bad.status, 401);
});

test('the desk sees the whole day with full names and every status, and only from inside the clinic', async () => {
  const r = await call(ctx.session, 'GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/queue`);
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.enabled, true);
  assert.deepEqual(body.counts, { waiting: 1, inProgress: 1, done: 0, noShow: 0 });
  assert.equal(body.list.length, 2);
  assert.equal(body.list[0].name, 'محمد علي حسن');
  assert.equal(body.list[1].state, 'WAITING');

  const outsider = await call(ctx.outsiderSession, 'GET', `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}/queue`);
  assert.ok([403, 404].includes(outsider.status), `outsider got ${outsider.status}`);
});

test('the desk moves the queue with one tap, and the patient’s own page follows it', async () => {
  const base = `/bookings/organizations/${ctx.org.id}/branches/${ctx.branch.id}`;
  const arrival = await call(ctx.session, 'POST', `${base}/${ctx.second.row.id}/check-in`);
  assert.equal(arrival.status, 201, await arrival.text());

  const turn = await (
    await fetch(`${API}/bookings/manage/queue`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ publicReference: ctx.second.row.publicReference, manageToken: ctx.second.token }),
    })
  ).json();
  // The last patient checked in is the one in the room, which is what the wall and the phone both read.
  assert.equal(turn.state, 'NOW');
  assert.equal(turn.position, 2);

  const done = await call(ctx.session, 'POST', `${base}/${ctx.second.row.id}/complete`);
  assert.equal(done.status, 201, await done.text());

  const board = await (await call(ctx.session, 'GET', `${base}/queue`)).json();
  assert.deepEqual(board.counts, { waiting: 0, inProgress: 1, done: 1, noShow: 0 });
  assert.equal(board.list.find((row) => row.id === ctx.second.row.id).state, 'DONE');

  const after = await (
    await fetch(`${API}/bookings/manage/queue`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ publicReference: ctx.second.row.publicReference, manageToken: ctx.second.token }),
    })
  ).json();
  assert.equal(after.state, 'DONE');
  assert.equal(after.position, null);
});

test('a booking that is not today is not on the board, and the page says so instead of inventing a place', async () => {
  const later = await prisma.booking.create({
    data: {
      publicReference: `${tag}TOMORROW`.slice(0, 20).toUpperCase(),
      patientNameSnapshot: 'مريض بكرة',
      patientPhoneSnapshot: '01000000001',
      branchId: ctx.branch.id,
      branchServiceId: ctx.service.id,
      status: 'CONFIRMED',
      mode: 'REQUEST',
      idempotencyKey: randomUUID(),
      manageTokenHash: createHash('sha256').update('tomorrow').digest('hex'),
      manageTokenExpiresAt: new Date(Date.now() + 86_400_000),
      confirmedStartAt: new Date(Date.now() + 3 * 86_400_000),
      confirmedEndAt: new Date(Date.now() + 3 * 86_400_000 + 30 * 60_000),
    },
  });
  const body = await (
    await fetch(`${API}/bookings/manage/queue`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ publicReference: later.publicReference, manageToken: 'tomorrow' }),
    })
  ).json();
  assert.equal(body.enabled, true);
  assert.equal(body.onBoard, false);
  assert.equal(body.position, null);
});

test('closing the platform switch closes the queue at a clinic that had opened it', async () => {
  await prisma.featureSwitch.update({ where: { key: 'LIVE_QUEUE' }, data: { isEnabled: false } });
  const body = await (await fetch(`${API}/bookings/queue/${ctx.branch.id}`)).json();
  assert.equal(body.enabled, false);
});
