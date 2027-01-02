// «سقف الحجوزات في الباقة المجانية»: a free clinic takes 300 bookings a month by default, with a margin past it, and
// the owner decides whether the cap stops a new booking or only warns. A paid clinic has no cap.
//
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import { consentFor } from './helpers/consent.mjs';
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
const tag = `cap${randomUUID().slice(0, 6)}`;
const ctx = {};
const post = (p, body) => fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const phone = () => '+2012' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

const setPlan = (data) => prisma.planSettings.upsert({ where: { id: 'plans' }, create: { id: 'plans', ...data }, update: data });

async function clinic(name, stage) {
  const org = await prisma.organization.create({
    data: { name, type: 'CLINIC', verificationStatus: 'VERIFIED', plan: stage === 'START' ? 'FREE' : 'TIER_1', planStageKey: stage },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: ctx.villageId, name: `فرع ${name}`, addressLine: 'شارع' },
  });
  const service = await prisma.medicalService.create({ data: { nameAr: `كشف ${name}`, category: 'CONSULTATION' } });
  const offering = await prisma.branchService.create({
    data: {
      branchId: branch.id,
      medicalServiceId: service.id,
      bookingMode: 'DIRECT',
      price: 150,
      priceVerifiedAt: new Date(),
      isActive: true,
    },
  });
  return { org, branch, offering };
}

async function book(clinicCtx) {
  const slot = await prisma.availabilitySlot.create({
    data: {
      branchServiceId: clinicCtx.offering.id,
      slotKey: randomUUID(),
      startsAt: new Date(Date.now() + 48 * 3600_000),
      endsAt: new Date(Date.now() + 48.5 * 3600_000),
    },
  });
  return post('/bookings', {
    branchServiceId: clinicCtx.offering.id,
    mode: 'DIRECT',
    patientName: 'منى حسن',
    patientPhone: phone(),
    slotId: slot.id,
    ...(await consentFor(API)),
  });
}

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  ctx.villageId = village.id;
  ctx.free = await clinic(`مجانية ${tag}`, 'START');
  ctx.paid = await clinic(`مدفوعة ${tag}`, 'SUBSCRIBER');
  const hash = await argon2.hash(PW);
  const owner = await prisma.user.create({
    data: { email: `cap-${tag}@t.test`, displayName: 'مالك', passwordHash: hash, status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: owner.id, organizationId: ctx.free.org.id, branchId: null, role: 'OWNER', status: 'ACTIVE' },
  });
  ctx.ownerSession = await login(API, owner.email);
});

after(async () => {
  await setPlan({ freeBookingsPerMonth: null, freeBookingsOveragePercent: null, freeBookingCapAction: null });
  await prisma.$disconnect();
});

test('the cap stops a free clinic past its margin, and a paid clinic books normally at the same moment', async () => {
  // One booking allowed, no margin: the first booking fills the cap, the second is refused.
  await setPlan({ freeBookingsPerMonth: 1, freeBookingsOveragePercent: 0, freeBookingCapAction: 'STOP' });
  const first = await book(ctx.free);
  assert.equal(first.status, 201, await first.clone().text());
  const second = await book(ctx.free);
  assert.equal(second.status, 400);
  const refused = await second.json();
  assert.equal(refused.code, 'BOOKING_MONTHLY_CAP');
  assert.match(refused.messageAr, /كلمها/);

  const paid = await book(ctx.paid);
  assert.equal(paid.status, 201, 'a paid stage has no cap');
});

test('«تنبيه بس» lets the booking through past the cap, and the margin is respected when it is set', async () => {
  await setPlan({ freeBookingsPerMonth: 1, freeBookingsOveragePercent: 100, freeBookingCapAction: 'WARN' });
  const over = await book(ctx.free);
  assert.equal(over.status, 201, await over.clone().text());

  await setPlan({ freeBookingsPerMonth: 5, freeBookingsOveragePercent: 100, freeBookingCapAction: 'STOP' });
  const stillInsideMargin = await book(ctx.free);
  assert.equal(stillInsideMargin.status, 201, 'a booking inside the margin goes through even on STOP');
});

test('the clinic reads its own month against the cap, so the dashboard can warn before a patient is refused', async () => {
  await setPlan({ freeBookingsPerMonth: 300, freeBookingsOveragePercent: 10, freeBookingCapAction: 'STOP' });
  const r = await fetch(`${API}/organizations/${ctx.free.org.id}/booking-cap`, {
    method: 'GET',
    headers: { cookie: ctx.ownerSession.cookie, origin: ORIGIN, 'x-csrf-token': ctx.ownerSession.csrf ?? '' },
  });
  assert.equal(r.status, 200, await r.clone().text());
  const cap = await r.json();
  assert.equal(cap.applies, true);
  assert.equal(cap.cap, 300);
  assert.equal(cap.limit, 330);
  assert.equal(cap.action, 'STOP');
  assert.ok(cap.used >= 1, 'the bookings made above are counted in the month');
  assert.equal(typeof cap.overCap, 'boolean');
  assert.equal(typeof cap.overLimit, 'boolean');
});

test('a free clinic older than 14 days still works: the free stage is permanent, and its card says «مجاني»', async () => {
  await setPlan({ freeBookingsPerMonth: null, freeBookingsOveragePercent: null, freeBookingCapAction: null });
  const c = await clinic(`قديمة ${tag}`, 'START');
  await prisma.organization.update({ where: { id: c.org.id }, data: { createdAt: new Date(Date.now() - 60 * 86_400_000) } });
  const r = await book(c);
  assert.equal(r.status, 201, 'no trial window closes the free stage');
  const stages = await (await fetch(API + '/public/plan-stages')).json();
  const start = stages.stages.find((stage) => stage.key === 'START');
  assert.equal(start.isTrial, false, 'the free stage is not a trial any more');
});

test('the month turns and the free clinic books again: last month counts nothing', async () => {
  await setPlan({ freeBookingsPerMonth: 1, freeBookingsOveragePercent: 0, freeBookingCapAction: 'STOP' });
  const c = await clinic(`شهر ${tag}`, 'START');
  const first = await book(c);
  assert.equal(first.status, 201, await first.clone().text());
  const second = await book(c);
  assert.equal(second.status, 400, 'past the cap in the same month');
  // Move the month's bookings back a month, the way the calendar does: the counter starts again.
  const lastMonth = new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth() - 1, 15));
  await prisma.booking.updateMany({
    where: { branchService: { branch: { organizationId: c.org.id } } },
    data: { createdAt: lastMonth },
  });
  const third = await book(c);
  assert.equal(third.status, 201, 'a new month starts from zero');
});
