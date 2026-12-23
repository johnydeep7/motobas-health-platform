// Village list, village search, public service profile, next-slot, and booking reminders.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import { consentFor } from './helpers/consent.mjs';

let API = '';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const ctx = {};

before(async () => {
  // The reminder goes out through the outbox on its own, so the dispatcher stays on here.
  ({ api: API } = await startApi({
    stdio: 'inherit',
    env: { DISABLE_OUTBOX_DISPATCHER: undefined, MESSAGING_PROVIDER: 'console', OUTBOX_INTERVAL_MS: '700', REMINDER_MIN_AGE_HOURS: '0' },
  }));
  const tag = randomUUID().slice(0, 6);
  // Readable place names all the way up: /directory/areas hides a machine-generated district or
  // governorate label too, so a fixture named after its random tag would come back with null labels.
  const gov = await prisma.governorate.create({ data: { nameAr: `كفر الشيخ-${randomUUID().slice(0, 8)}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  // Readable Arabic names: the public filters hide machine-generated names, so a fixture named after
  // its random tag would be invisible to the very lists under test.
  const v1 = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'ضواحي قرية' } });
  const v2 = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'قرية بدون خدمة' } });
  const vJunk = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'ق' + tag } });
  const ms = await prisma.medicalService.create({ data: { nameAr: 'كشف ' + tag, category: 'CONSULTATION' } });
  const org = await prisma.organization.create({ data: { name: 'Org D ' + tag, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: v1.id, name: 'Br D ' + tag, addressLine: 'x', phone: '+201000000000' },
  });
  const svc = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'DIRECT', durationMinutes: 30, price: 150 },
  });
  const soon = new Date(Date.now() + 5 * 3_600_000);
  await prisma.availabilitySlot.create({
    data: {
      branchServiceId: svc.id,
      slotKey: 'd-' + tag,
      startsAt: soon,
      endsAt: new Date(soon.getTime() + 1800_000),
      capacity: 1,
      bookedCount: 0,
    },
  });
  const full = new Date(Date.now() + 2 * 3_600_000);
  await prisma.availabilitySlot.create({
    data: {
      branchServiceId: svc.id,
      slotKey: 'f-' + tag,
      startsAt: full,
      endsAt: new Date(full.getTime() + 1800_000),
      capacity: 1,
      bookedCount: 1,
    },
  });
  Object.assign(ctx, { tag, v1, v2, vJunk, svc, branch, soon });
});
after(async () => {
  await prisma.$disconnect();
});

test('villages list includes the village; search by village name finds the service with nextSlotAt skipping the full slot', async () => {
  const v = await (await fetch(API + '/directory/villages')).json();
  assert.ok(v.items.some((x) => x.id === ctx.v1.id));
  const s = await (await fetch(API + '/directory/services?q=' + encodeURIComponent('ضواحي قرية'))).json();
  const item = s.items.find((x) => x.id === ctx.svc.id);
  assert.ok(item);
  assert.equal(new Date(item.nextSlotAt).getTime(), ctx.soon.getTime());
});

test('clinic sign-up can pick any village: /directory/areas offers villages that have no bookable service yet', async () => {
  const all = await (await fetch(API + '/directory/areas')).json();
  const row = all.items.find((x) => x.id === ctx.v2.id);
  assert.ok(row, 'a village with no branch is still offered for sign-up');
  assert.equal(row.districtNameAr, 'مطوبس');
  const bookable = await (await fetch(API + '/directory/villages')).json();
  assert.ok(!bookable.items.some((x) => x.id === ctx.v2.id), 'and it stays out of the bookable area filter until it has a service');
  // Hiding a machine-generated name must not hide a real village from sign-up: only the junk row goes.
  assert.ok(!all.items.some((x) => x.id === ctx.vJunk.id), 'a code-named village is not offered for sign-up');
});

test('public service profile hides unverified price and rejects unknown ids', async () => {
  let r = await fetch(API + '/directory/services/' + ctx.svc.id);
  assert.equal(r.status, 200);
  let b = await r.json();
  assert.equal(b.price, null);
  assert.equal(b.branch.organization.name, 'Org D ' + ctx.tag);
  await prisma.branchService.update({ where: { id: ctx.svc.id }, data: { priceVerifiedAt: new Date() } });
  b = await (await fetch(API + '/directory/services/' + ctx.svc.id)).json();
  assert.equal(String(b.price), '150');
  assert.equal((await fetch(API + '/directory/services/' + randomUUID())).status, 404);
  assert.equal((await fetch(API + '/directory/services/not-a-uuid')).status, 400);
});

test('a confirmed booking starting within 24h gets exactly one reminder per start time', async () => {
  const slot = await prisma.availabilitySlot.findFirst({ where: { branchServiceId: ctx.svc.id, bookedCount: 0 } });
  const r = await fetch(API + '/bookings', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'Idempotency-Key': randomUUID() + randomUUID() },
    body: JSON.stringify({
      branchServiceId: ctx.svc.id,
      mode: 'DIRECT',
      patientName: 'Rem Patient',
      patientPhone: '+2010' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'),
      slotId: slot.id,
      ...(await consentFor(API)),
    }),
  });
  assert.equal(r.status, 201);
  const b = await r.json();
  const row = await prisma.booking.findUnique({ where: { publicReference: b.publicReference } });
  assert.equal(row.status, 'CONFIRMED');
  const key = `BOOKING_REMINDER:${row.id}:${row.confirmedStartAt.getTime()}`;
  // The dispatcher also works through every other booking the shared database has due, so wait up to a minute for this one instead of a fixed pause.
  let reminders = 0;
  for (let i = 0; i < 120 && !reminders; i++) {
    reminders = await prisma.notificationOutbox.count({ where: { eventKey: key } });
    if (!reminders) await new Promise((r) => setTimeout(r, 500));
  }
  assert.equal(reminders, 1);
  // a different start time (reschedule) is a different key; the old one stays single
  assert.equal(await prisma.notificationOutbox.count({ where: { aggregateId: row.id, eventType: 'BOOKING_REMINDER' } }), 1);
});

test('patient moves a booking by link; too close to the visit gives 409 with clinic phone; lookup shows clinic info', async () => {
  const mkSlot = async (h) => {
    const t = new Date(Date.now() + h * 3_600_000);
    return prisma.availabilitySlot.create({
      data: {
        branchServiceId: ctx.svc.id,
        slotKey: randomUUID(),
        startsAt: t,
        endsAt: new Date(t.getTime() + 1800_000),
        capacity: 1,
        bookedCount: 0,
      },
    });
  };
  const call = (p, body) =>
    fetch(API + '/bookings' + p, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'Idempotency-Key': randomUUID() + randomUUID() },
      body: JSON.stringify(body),
    });
  const mk = async (slot) =>
    (
      await call('', {
        branchServiceId: ctx.svc.id,
        mode: 'DIRECT',
        patientName: 'Move Patient',
        patientPhone: '+2010' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0'),
        slotId: slot.id,
        ...(await consentFor(API)),
      })
    ).json();
  const far = await mkSlot(48);
  const far2 = await mkSlot(72);
  const b = await mk(far);
  const cred = { publicReference: b.publicReference, manageToken: b.manageToken };
  const look = await (await call('/manage/lookup', cred)).json();
  assert.equal(look.service.clinicPhone, '+201000000000');
  assert.equal((await call('/manage/reschedule', { ...cred, manageToken: 'x'.repeat(43), slotId: far2.id })).status, 401);
  const mv = await call('/manage/reschedule', { ...cred, slotId: far2.id });
  assert.equal(mv.status, 201);
  assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: far.id } })).bookedCount, 0);
  assert.equal((await prisma.availabilitySlot.findUnique({ where: { id: far2.id } })).bookedCount, 1);
  // too late: visit in 1 hour
  const soon1 = await mkSlot(1);
  const b2 = await mk(soon1);
  const late = await call('/manage/reschedule', { publicReference: b2.publicReference, manageToken: b2.manageToken, slotId: far.id });
  assert.equal(late.status, 409);
  const lb = await late.json();
  assert.equal(lb.code, 'TOO_LATE_TO_CHANGE');
  assert.equal(lb.clinicPhone, '+201000000000');
  assert.equal((await call('/manage/cancel', { publicReference: b2.publicReference, manageToken: b2.manageToken })).status, 409);
  assert.equal((await call('/manage/cancel', cred)).status, 201);
});
