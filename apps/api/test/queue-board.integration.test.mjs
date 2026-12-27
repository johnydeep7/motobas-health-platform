// شاشة انتظار العيادة: القايمة النهاردة، الترتيب، الاسم المختصر، ومين بيتشاف دلوقتي.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID, createHash } from 'node:crypto';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `q${randomUUID().slice(0, 8)}`;
const ctx = {};

/** Today, in Cairo, as YYYY-MM-DD. The board answers for the Cairo day it is asked on, so a fixture pinned to a
 *  fixed date starts failing the moment that date is yesterday. */
const cairoToday = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/** A booking at the fixture branch, at a given Cairo hour today. */
async function booking({ hour, status, name }) {
  const day = cairoToday();
  return prisma.booking.create({
    data: {
      publicReference: `${tag}${hour}${Math.random().toString(36).slice(2, 6)}`.slice(0, 20),
      patientNameSnapshot: name,
      patientPhoneSnapshot: '01000000000',
      branchId: ctx.branch.id,
      branchServiceId: ctx.service.id,
      status,
      mode: 'REQUEST',
      idempotencyKey: randomUUID(),
      manageTokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
      manageTokenExpiresAt: new Date(Date.now() + 86_400_000),
      // Cairo is UTC+2, so a 10:00 Cairo turn is 08:00Z on the same day: the board's own day boundary, not a fixed date.
      confirmedStartAt: new Date(`${day}T${String(hour).padStart(2, '0')}:00:00.000+02:00`),
      confirmedEndAt: new Date(`${day}T${String(hour + 1).padStart(2, '0')}:00:00.000+02:00`),
    },
  });
}

before(async () => {
  ({ api: API } = await startApi({}));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  ctx.org = await prisma.organization.create({ data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  ctx.branch = await prisma.branch.create({
    data: { organizationId: ctx.org.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع' },
  });
  const svc = await prisma.medicalService.create({ data: { nameAr: `كشف-${tag}`, category: 'CONSULTATION' } });
  ctx.service = await prisma.branchService.create({ data: { branchId: ctx.branch.id, medicalServiceId: svc.id, bookingMode: 'REQUEST' } });

  ctx.first = await booking({ hour: 10, status: 'CHECKED_IN', name: 'محمد علي حسن' });
  ctx.second = await booking({ hour: 11, status: 'CONFIRMED', name: 'سارة إبراهيم' });
  // The board is behind two switches now: the platform's and the clinic's own. A clinic that runs a queue is what this
  // file is about, so both are open here; the switch itself is tested in live-queue.integration.test.mjs.
  await prisma.featureSwitch.upsert({
    where: { key: 'LIVE_QUEUE' },
    create: { key: 'LIVE_QUEUE', labelAr: 'الطابور الحي وحالة الدور', descriptionAr: 'شاشة الانتظار ودور المريض', isEnabled: true },
    update: { isEnabled: true },
  });
  await prisma.organization.update({ where: { id: ctx.org.id }, data: { queueEnabled: true } });

  ctx.pending = await booking({ hour: 9, status: 'PENDING', name: 'طلب لسه ما اتأكدش' });
  ctx.cancelled = await booking({ hour: 12, status: 'CANCELLED', name: 'حجز ملغي' });
});

after(async () => {
  await prisma.featureSwitch.deleteMany({ where: { key: 'LIVE_QUEUE' } });
  await prisma.booking.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.branchService.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.branch.deleteMany({ where: { organizationId: ctx.org.id } });
  await prisma.organization.deleteMany({ where: { id: ctx.org.id } });
  await prisma.$disconnect();
});

test("the board lists today's confirmed turns in order, with short names only", async () => {
  const r = await fetch(`${API}/bookings/queue/${ctx.branch.id}`);
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.branch.name, 'الفرع الرئيسي');
  assert.deepEqual(
    body.list.map((row) => row.position),
    [1, 2],
  );
  // The name is cut to a first name and one letter: a screen on a wall never shows a full name.
  assert.equal(body.list[0].label, 'محمد ع.');
  assert.equal(body.list[1].label, 'سارة إ.');
  assert.equal(body.waiting, 1, 'the checked-in patient is not waiting any more');
});

test('the person being seen now is the one the clinic checked in', async () => {
  const body = await (await fetch(`${API}/bookings/queue/${ctx.branch.id}`)).json();
  assert.equal(body.now.position, 1);
  assert.equal(body.now.label, 'محمد ع.');
  assert.equal(body.list[0].state, 'NOW');
  assert.equal(body.list[1].state, 'WAITING');
});

test('a request that is not confirmed, and a cancelled booking, are not on the board', async () => {
  const body = await (await fetch(`${API}/bookings/queue/${ctx.branch.id}`)).json();
  const labels = body.list.map((row) => row.label);
  assert.equal(labels.includes('طلب ل.'), false, 'a pending request has no place in the queue');
  assert.equal(labels.includes('حجز م.'), false, 'a cancelled booking is gone from the board');
});

test('a branch nobody knows answers 404, not an empty list that looks like a quiet day', async () => {
  const r = await fetch(`${API}/bookings/queue/${randomUUID()}`);
  assert.equal(r.status, 404);
});

test('the board is never cached: a wall screen that shows an old turn is worse than no screen', async () => {
  const r = await fetch(`${API}/bookings/queue/${ctx.branch.id}`);
  assert.match(r.headers.get('cache-control') ?? '', /no-store/);
});
