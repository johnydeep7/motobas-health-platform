// «سجل الزيارات»: the one visit a proven booking is, plus the doctor's short note on it once the visit happened. The
// log never opens from a phone number: it needs a booking reference and that booking's management code, the pair the
// patient already holds. It answers with that booking alone, so a patient who booked for a relative with the relative's
// phone never reads the relative's other visits or notes. Needs PostgreSQL + `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { login, TEST_PASSWORD as PW } from './helpers/auth.mjs';
import { consentFor } from './helpers/consent.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const ctx = {};
const call = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });
const post = (p, body) => fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const phone = () => '+2012' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

/** The owner's switch, flipped the way the admin panel flips it, so the tests read the same row the product reads. */
const setSwitch = (on) =>
  prisma.featureSwitch.upsert({
    where: { key: 'VISIT_LOG' },
    create: { key: 'VISIT_LOG', labelAr: 'سجل الزيارات', descriptionAr: 'test', isEnabled: on },
    update: { isEnabled: on },
  });

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `س-${randomUUID().slice(0, 8)}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'مطوبس' } });
  const org = await prisma.organization.create({
    data: { name: 'عيادة السجل', type: 'CLINIC', verificationStatus: 'VERIFIED', plan: 'TIER_1', planStageKey: 'SUBSCRIBER' },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع' },
  });
  const hash = await argon2.hash(PW);
  const mkDoctor = async (name) => {
    const u = await prisma.user.create({
      data: { email: `${name}-${randomUUID().slice(0, 6)}@t.test`, displayName: name, passwordHash: hash, status: 'ACTIVE' },
    });
    await prisma.organizationMembership.create({
      data: { userId: u.id, organizationId: org.id, branchId: branch.id, role: 'DOCTOR', status: 'ACTIVE' },
    });
    const profile = await prisma.doctorProfile.create({
      data: { userId: u.id, fullName: name, verification: 'VERIFIED', organizationLinks: { create: { branchId: branch.id } } },
    });
    return { user: u, profile };
  };
  const a = await mkDoctor('سارة أحمد');
  const b = await mkDoctor('كريم فؤاد');
  const svc = await prisma.medicalService.create({ data: { nameAr: `كشف-${randomUUID().slice(0, 6)}`, category: 'CONSULTATION' } });
  const offering = await prisma.branchService.create({
    data: {
      branchId: branch.id,
      medicalServiceId: svc.id,
      bookingMode: 'DIRECT',
      doctorId: a.profile.id,
      price: 150,
      priceVerifiedAt: new Date(),
      isActive: true,
    },
  });
  Object.assign(ctx, { org, branch, a, b, offering });
  ctx.aSession = await login(API, a.user.email);
  ctx.bSession = await login(API, b.user.email);
});

after(async () => {
  await prisma.$disconnect();
});

const slotFor = (hoursAhead = 48) =>
  prisma.availabilitySlot.create({
    data: {
      branchServiceId: ctx.offering.id,
      slotKey: randomUUID(),
      startsAt: new Date(Date.now() + hoursAhead * 3600_000),
      endsAt: new Date(Date.now() + (hoursAhead + 0.5) * 3600_000),
    },
  });

/** A real booking over the public API, the way a patient makes one, returning what the patient is shown. */
async function book(patientPhone, name = 'منى حسن') {
  const slot = await slotFor();
  const r = await post('/bookings', {
    branchServiceId: ctx.offering.id,
    mode: 'DIRECT',
    patientName: name,
    patientPhone,
    slotId: slot.id,
    ...(await consentFor(API)),
  });
  if (r.status !== 201) throw new Error(`booking failed: ${r.status} ${await r.text()}`);
  return r.json();
}

/** The clinic closes the visit, which is what opens the doctor's note. */
const complete = (bookingId) =>
  prisma.booking.update({ where: { id: bookingId }, data: { status: 'COMPLETED', confirmedStartAt: new Date(Date.now() - 3600_000) } });

test('with the switch off nothing exists: no log, no note', async () => {
  await setSwitch(false);
  // The precondition, asserted instead of assumed: the shards share one database, and a switch another file flipped would
  // make this test report a product bug that is not there. If this line ever fails, the leak is in another file.
  const row = await prisma.featureSwitch.findUnique({ where: { key: 'VISIT_LOG' } });
  assert.equal(row?.isEnabled, false, 'the visit-log switch is off before the request');
  const booking = await book(phone());
  const log = await post('/bookings/manage/visits', { publicReference: booking.publicReference, manageToken: booking.manageToken });
  assert.equal(log.status, 404, `the log answered ${log.status}: ${await log.text()}`);
  await complete(booking.id);
  const note = await call(ctx.aSession, 'PUT', `/me/doctor/bookings/${booking.id}/note`, { text: 'الحالة مستقرة' });
  assert.equal(note.status, 404);
});

test('the log never opens from a phone number: it needs the booking reference and that booking code', async () => {
  await setSwitch(true);
  const p = phone();
  const booking = await book(p);
  // The phone on its own is not an input anywhere on this endpoint, and a wrong code is refused like a wrong reference.
  const wrongCode = await post('/bookings/manage/visits', { publicReference: booking.publicReference, manageToken: 'x'.repeat(43) });
  assert.equal(wrongCode.status, 401);
  const wrongRef = await post('/bookings/manage/visits', { publicReference: 'MTB-0000000000', manageToken: booking.manageToken });
  assert.equal(wrongRef.status, 401);
  assert.equal(await wrongCode.text(), await wrongRef.text(), 'a wrong code and a wrong reference answer the same way');
  // No phone-number-only shape is accepted at all.
  const bare = await post('/bookings/manage/visits', { patientPhone: p });
  assert.equal(bare.status, 400);
});

test("one booking's code answers with that booking's visit alone, never the phone number's history", async () => {
  await setSwitch(true);
  const mine = phone();
  const first = await book(mine);
  const second = await book(mine, 'والدة منى');
  // The second booking on the same phone is a real visit with its own note; the first must still not show it.
  await complete(second.id);
  await call(ctx.aSession, 'PUT', `/me/doctor/bookings/${second.id}/note`, { text: 'ملاحظة على الزيارة التانية' });
  const r = await post('/bookings/manage/visits', { publicReference: first.publicReference, manageToken: first.manageToken });
  assert.equal(r.status, 201);
  const body = await r.json();
  assert.equal(body.count, 1, "the log holds one visit, not the phone number's bookings");
  assert.deepEqual(
    body.visits.map((v) => v.publicReference),
    [first.publicReference],
    'the proven booking is the only visit in the answer',
  );
  const row = body.visits[0];
  assert.equal(row.clinicName, 'الفرع الرئيسي');
  assert.equal(row.price, 150);
  assert.equal(row.doctorName, 'سارة أحمد');
  assert.equal(row.note, null, 'a visit still ahead has no note');
  // Nothing of the other booking on the same phone travels with the answer: no reference, no note, no facts.
  const raw = JSON.stringify(body);
  assert.ok(!raw.includes(second.publicReference), 'the other booking on the same phone is never named');
  assert.ok(!raw.includes('ملاحظة على الزيارة التانية'), "the other booking's doctor note never comes back");
});

test('two bookings on one phone each answer with themselves alone', async () => {
  await setSwitch(true);
  const mine = phone();
  const first = await book(mine);
  const second = await book(mine, 'والدة منى');
  const open = async (b) =>
    (await post('/bookings/manage/visits', { publicReference: b.publicReference, manageToken: b.manageToken })).json();
  const one = await open(first);
  const two = await open(second);
  assert.deepEqual(
    one.visits.map((v) => v.publicReference),
    [first.publicReference],
    'the first booking opens itself alone',
  );
  assert.deepEqual(
    two.visits.map((v) => v.publicReference),
    [second.publicReference],
    'the second booking opens itself alone',
  );
  // A booking on another phone stays out of both, as before.
  const other = await book(phone(), 'مريض تاني');
  const otherLog = await open(other);
  assert.deepEqual(
    otherLog.visits.map((v) => v.publicReference),
    [other.publicReference],
    "another patient's booking is only ever itself",
  );
});

test('the doctor writes on his own completed visit, and the patient reads it back', async () => {
  await setSwitch(true);
  const p = phone();
  const booking = await book(p);
  const ahead = await call(ctx.aSession, 'PUT', `/me/doctor/bookings/${booking.id}/note`, { text: 'لسه' });
  assert.equal(ahead.status, 409, 'a note waits for the visit to be completed');
  await complete(booking.id);
  const saved = await call(ctx.aSession, 'PUT', `/me/doctor/bookings/${booking.id}/note`, {
    text: 'التهاب بسيط في الحلق، مضاد حيوي ٥ أيام ورجوع لو استمرت الحرارة.',
  });
  assert.equal(saved.status, 200);
  const log = await post('/bookings/manage/visits', { publicReference: booking.publicReference, manageToken: booking.manageToken });
  const row = (await log.json()).visits.find((v) => v.publicReference === booking.publicReference);
  assert.match(row.note.body, /مضاد حيوي/);
  // His own list shows the note too, so he can read and edit what he wrote.
  const past = await (await call(ctx.aSession, 'GET', '/me/doctor/bookings?filter=past')).json();
  assert.match(past.bookings.find((b) => b.id === booking.id).note, /مضاد حيوي/);
  // A different patient's log never carries it.
  const stranger = await book(phone());
  const strangerLog = await (
    await post('/bookings/manage/visits', { publicReference: stranger.publicReference, manageToken: stranger.manageToken })
  ).json();
  assert.ok(!strangerLog.visits.some((v) => v.note), "a note is visible only on its own patient's log");
});

test("a doctor can never write on another doctor's visit", async () => {
  await setSwitch(true);
  const booking = await book(phone());
  await complete(booking.id);
  const refused = await call(ctx.bSession, 'PUT', `/me/doctor/bookings/${booking.id}/note`, { text: 'مش زيارتي' });
  assert.equal(refused.status, 403);
  assert.equal(await prisma.visitNote.count({ where: { bookingId: booking.id } }), 0);
});

test('erasing the patient takes the note with them', async () => {
  await setSwitch(true);
  const booking = await book(phone());
  await complete(booking.id);
  await call(ctx.aSession, 'PUT', `/me/doctor/bookings/${booking.id}/note`, { text: 'ملاحظة شخصية' });
  assert.equal(await prisma.visitNote.count({ where: { bookingId: booking.id } }), 1);
  const erased = await post('/bookings/manage/erase', { publicReference: booking.publicReference, manageToken: booking.manageToken });
  assert.equal(erased.status, 201, `erase answered ${erased.status}`);
  assert.equal(
    await prisma.visitNote.count({ where: { bookingId: booking.id } }),
    0,
    "the note goes with the rest of the patient's details",
  );
  // And the erased booking reads back as no visit at all, not as a visit without a name.
  const afterErase = await (
    await post('/bookings/manage/visits', { publicReference: booking.publicReference, manageToken: booking.manageToken })
  ).json();
  assert.deepEqual(afterErase, { count: 0, visits: [] }, 'an erased booking has no visit to read back');
});

test('the doctor can take his own note back off', async () => {
  await setSwitch(true);
  const booking = await book(phone());
  await complete(booking.id);
  await call(ctx.aSession, 'PUT', `/me/doctor/bookings/${booking.id}/note`, { text: 'ملاحظة' });
  const cleared = await call(ctx.aSession, 'DELETE', `/me/doctor/bookings/${booking.id}/note`);
  assert.equal(cleared.status, 200);
  assert.equal(await prisma.visitNote.count({ where: { bookingId: booking.id } }), 0);
});

test('a note with nothing in it clears the note instead of saving an empty one', async () => {
  await setSwitch(true);
  const booking = await book(phone());
  await complete(booking.id);
  await call(ctx.aSession, 'PUT', `/me/doctor/bookings/${booking.id}/note`, { text: 'ملاحظة أولى' });
  assert.equal(await prisma.visitNote.count({ where: { bookingId: booking.id } }), 1);
  const empty = await call(ctx.aSession, 'PUT', `/me/doctor/bookings/${booking.id}/note`, { text: '   ' });
  assert.equal(empty.status, 200);
  assert.equal(await prisma.visitNote.count({ where: { bookingId: booking.id } }), 0, 'a blank note is a cleared note, never an empty row');
});

test("a booking that does not exist, and another doctor's visit on the clear path, are both refused", async () => {
  await setSwitch(true);
  const missing = await call(ctx.aSession, 'PUT', `/me/doctor/bookings/${randomUUID()}/note`, { text: 'ملاحظة' });
  assert.equal(missing.status, 404);
  const booking = await book(phone());
  await complete(booking.id);
  await call(ctx.aSession, 'PUT', `/me/doctor/bookings/${booking.id}/note`, { text: 'ملاحظة' });
  const otherDoctor = await call(ctx.bSession, 'DELETE', `/me/doctor/bookings/${booking.id}/note`);
  assert.equal(otherDoctor.status, 403);
  assert.equal(await prisma.visitNote.count({ where: { bookingId: booking.id } }), 1, "his note survives another doctor's attempt");
});
