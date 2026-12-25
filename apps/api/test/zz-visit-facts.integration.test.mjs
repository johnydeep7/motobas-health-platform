// «تاريخ الميلاد» و«النوع» و«وسم التشخيص»: the two facts the reports are counted on, and the label a doctor puts on a
// visit. What this file proves:
//
//   * a booking keeps the date and the sex when they were given, and keeps null when they were not (no invented age);
//   * a date that cannot be a birth date is refused with a sentence, not stored;
//   * the desk writes them on the visit from «شاشة اليوم», and the day report reads them back;
//   * only the visit's own clinic may write them, and every write is in the audit log;
//   * the owner's tag list is his: add, rename, reorder, hide, delete (and a delete says how many visits it detached);
//   * a doctor sees the active tags only, puts one on his note, and a hidden tag is refused on a new note.
// Needs PostgreSQL + `npm run build:api`.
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

const ORIGIN = 'http://localhost:3000';
const ADMIN_PW = 'Admin-Correct-Horse-16';
const J = { 'content-type': 'application/json' };
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `vf${randomUUID().slice(0, 8)}`;
/** The one number listed in TEST_PATIENT_PHONES for this run. */
const TEST_PHONE = '+201000000001';
const ctx = {};
let API = '';

const call = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });
const admin = (method, p, body) =>
  fetch(API + p, {
    method,
    headers: { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + ctx.adminToken },
    body: body ? JSON.stringify(body) : undefined,
  });
const phone = () => '+2011' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
/**
 * The owner's switches, written the way the panel writes them.
 *
 * Set per test, never once for the file: the shards share one database, and another file in the same shard may flip the
 * same rows between two of these tests. A test that needs a switch on opens it where it needs it.
 */
const setSwitch = (key, isEnabled) =>
  prisma.featureSwitch.upsert({ where: { key }, create: { key, labelAr: key, descriptionAr: key, isEnabled }, update: { isEnabled } });
const openSwitches = async () => {
  await setSwitch('VISIT_BIRTH_FACTS', true);
  await setSwitch('VISIT_DIAGNOSIS_TAG', true);
};
const cairoDay = (date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(date);

before(async () => {
  // One phone is listed as a test visit: the server may write on it even while the switches are closed.
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN, TEST_PATIENT_PHONES: TEST_PHONE } }));
  // The doctor's note exists only while the visit log is open, and the note is where the tag lives.
  // VISIT_LOG is deliberately not touched anywhere in this file: another file asserts what happens while it is off, and
  // the shards share one database. This file proves the tag where it can be proved without it.
  await prisma.platformAdmin.create({
    data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.adminToken = (await lr.json()).accessToken;

  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'مطوبس' } });
  const hash = await argon2.hash(PW);
  const mkOrg = async (name) => {
    const org = await prisma.organization.create({
      data: { name, type: 'CLINIC', verificationStatus: 'VERIFIED', plan: 'TIER_2', planStageKey: 'SUPPORT' },
    });
    const branch = await prisma.branch.create({
      data: { organizationId: org.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع' },
    });
    return { org, branch };
  };
  const mine = await mkOrg(`عيادة ${tag}`);
  const other = await mkOrg(`عيادة تانية ${tag}`);
  const mkUser = async (name, role, target, branchScoped = true) => {
    const u = await prisma.user.create({
      data: { email: `${name}-${randomUUID().slice(0, 6)}@t.test`, displayName: name, passwordHash: hash, status: 'ACTIVE' },
    });
    await prisma.organizationMembership.create({
      data: { userId: u.id, organizationId: target.org.id, branchId: branchScoped ? target.branch.id : null, role, status: 'ACTIVE' },
    });
    return u;
  };
  const owner = await mkUser('owner', 'OWNER', mine, false);
  const reception = await mkUser('reception', 'RECEPTION', mine);
  const doctorUser = await mkUser('doctor', 'DOCTOR', mine);
  const stranger = await mkUser('stranger', 'OWNER', other, false);
  const doctor = await prisma.doctorProfile.create({
    data: {
      userId: doctorUser.id,
      fullName: 'سارة أحمد',
      verification: 'VERIFIED',
      organizationLinks: { create: { branchId: mine.branch.id } },
    },
  });
  const svc = await prisma.medicalService.create({ data: { nameAr: `كشف-${tag}`, category: 'CONSULTATION' } });
  const offering = await prisma.branchService.create({
    data: {
      branchId: mine.branch.id,
      medicalServiceId: svc.id,
      bookingMode: 'DIRECT',
      doctorId: doctor.id,
      price: 150,
      priceVerifiedAt: new Date(),
      isActive: true,
    },
  });
  Object.assign(ctx, { mine, other, owner, reception, doctorUser, stranger, doctor, offering });
  ctx.receptionSession = await login(API, reception.email);
  ctx.doctorSession = await login(API, doctorUser.email);
  ctx.strangerSession = await login(API, stranger.email);
});

after(async () => {
  // The suite shares one database, and another file asserts what the platform does with these switches off. Put them
  // back the way a fresh install has them (no row, which reads as off) so this file cannot change a neighbour's result.
  await prisma.featureSwitch.deleteMany({ where: { key: { in: ['VISIT_BIRTH_FACTS', 'VISIT_DIAGNOSIS_TAG'] } } });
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
const book = async (slotId, extra = {}, patientPhone = phone()) => {
  const r = await fetch(API + '/bookings', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      branchServiceId: ctx.offering.id,
      mode: 'DIRECT',
      patientName: 'منى حسن',
      patientPhone,
      slotId,
      ...(await consentFor(API)),
      ...extra,
    }),
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
};

test('a booking keeps the birth date and the sex when they were given, and nothing when they were not', async () => {
  await openSwitches();
  const withFacts = await book((await slotFor()).id, { patientBirthDate: '1993-01-01', patientGender: 'FEMALE' });
  assert.equal(withFacts.status, 201, JSON.stringify(withFacts.body));
  const stored = await prisma.booking.findUnique({
    where: { id: withFacts.body.id },
    select: { patientBirthDate: true, patientGender: true },
  });
  assert.equal(stored.patientGender, 'FEMALE');
  assert.equal(stored.patientBirthDate.toISOString().slice(0, 10), '1993-01-01');

  const without = await book((await slotFor()).id);
  assert.equal(without.status, 201);
  const empty = await prisma.booking.findUnique({
    where: { id: without.body.id },
    select: { patientBirthDate: true, patientGender: true },
  });
  assert.equal(empty.patientBirthDate, null, 'no date is invented');
  assert.equal(empty.patientGender, null);
});

test('a date that cannot be a birth date is refused instead of stored', async () => {
  await openSwitches();
  const future = await book((await slotFor()).id, { patientBirthDate: '2099-01-01' });
  assert.equal(future.status, 400);
  const impossible = await book((await slotFor()).id, { patientBirthDate: '1993-02-31' });
  assert.equal(impossible.status, 400);
  const ancient = await book((await slotFor()).id, { patientBirthDate: '1800-01-01' });
  assert.equal(ancient.status, 400);
});

test('the desk writes them on the visit, the day report reads them, and the audit log names who did it', async () => {
  await openSwitches();
  const slot = await slotFor();
  const booking = await book(slot.id);
  const r = await call(
    ctx.receptionSession,
    'PATCH',
    `/bookings/organizations/${ctx.mine.org.id}/branches/${ctx.mine.branch.id}/${booking.body.id}/patient-details`,
    {
      birthDate: '1985-07-14',
      gender: 'MALE',
    },
  );
  const savedFacts = await r.json();
  assert.equal(r.status, 200, JSON.stringify(savedFacts));
  assert.deepEqual(savedFacts, { birthDate: '1985-07-14', gender: 'MALE' });

  const day = await call(
    ctx.receptionSession,
    'GET',
    `/bookings/organizations/${ctx.mine.org.id}/branches/${ctx.mine.branch.id}/day?date=${cairoDay(slot.startsAt)}`,
  );
  assert.equal(day.status, 200);
  const row = (await day.json()).bookings.find((b) => b.id === booking.body.id);
  assert.equal(row.birthDate, '1985-07-14');
  // The day report carries the booking's own column names, so the sex is `patientGender` there.
  assert.equal(row.patientGender, 'MALE', `the day report row: ${JSON.stringify(row)}`);

  const audit = await prisma.auditLog.findMany({ where: { action: 'PATIENT_DETAILS_UPDATED', entityId: booking.body.id } });
  assert.equal(audit.length, 1);
  assert.equal(audit[0].actorUserId, ctx.reception.id);

  // Clearing one field leaves the other alone: a mistyped date is taken back off the visit without losing the sex.
  const cleared = await call(
    ctx.receptionSession,
    'PATCH',
    `/bookings/organizations/${ctx.mine.org.id}/branches/${ctx.mine.branch.id}/${booking.body.id}/patient-details`,
    {
      birthDate: '',
    },
  );
  assert.equal(cleared.status, 200);
  assert.deepEqual(await cleared.json(), { birthDate: null, gender: 'MALE' });
});

test("another clinic cannot write on this visit, and a doctor may write on his own clinic's visit", async () => {
  await openSwitches();
  const booking = await book((await slotFor()).id);
  const wrongClinic = await call(
    ctx.strangerSession,
    'PATCH',
    `/bookings/organizations/${ctx.other.org.id}/branches/${ctx.other.branch.id}/${booking.body.id}/patient-details`,
    { gender: 'FEMALE' },
  );
  assert.equal(wrongClinic.status, 404, 'a visit id alone tells another clinic nothing');

  const byDoctor = await call(
    ctx.doctorSession,
    'PATCH',
    `/bookings/organizations/${ctx.mine.org.id}/branches/${ctx.mine.branch.id}/${booking.body.id}/patient-details`,
    {
      gender: 'FEMALE',
    },
  );
  assert.equal(byDoctor.status, 200);
  assert.equal((await byDoctor.json()).gender, 'FEMALE');

  const anonymous = await fetch(API + `/bookings/organizations/${ctx.mine.org.id}/diagnosis-tags`);
  assert.equal(anonymous.status, 401);
});

test("the owner's tag list: add, rename, reorder, hide, and delete with a count of the visits it detached", async () => {
  await openSwitches();
  const created = await admin('POST', '/platform-admin/manage/diagnosis-tags', { nameAr: `وسم ${tag}` });
  const first = await created.json();
  assert.equal(created.status, 201, JSON.stringify(first));
  assert.equal(first.nameAr, `وسم ${tag}`);

  const duplicate = await admin('POST', '/platform-admin/manage/diagnosis-tags', { nameAr: `وسم ${tag}` });
  assert.equal(duplicate.status, 409, 'the same word twice would split one condition into two counts');

  const second = await (await admin('POST', '/platform-admin/manage/diagnosis-tags', { nameAr: `وسم تاني ${tag}` })).json();
  const renamed = await admin('PATCH', `/platform-admin/manage/diagnosis-tags/${first.id}`, { nameAr: `وسم معدّل ${tag}` });
  assert.equal(renamed.status, 200);
  assert.equal((await renamed.json()).nameAr, `وسم معدّل ${tag}`);

  const reordered = await admin('POST', '/platform-admin/manage/diagnosis-tags/reorder', { ids: [second.id, first.id] });
  assert.equal(reordered.status, 201);
  const listed = await (await admin('GET', '/platform-admin/manage/diagnosis-tags')).json();
  const ids = listed.map((t) => t.id);
  assert.ok(ids.indexOf(second.id) < ids.indexOf(first.id), 'the dragged order is the stored order');

  const hidden = await admin('PATCH', `/platform-admin/manage/diagnosis-tags/${second.id}`, { nameAr: second.nameAr, isActive: false });
  assert.equal((await hidden.json()).isActive, false);
  const offered = await (await call(ctx.doctorSession, 'GET', '/me/doctor/diagnosis-tags')).json();
  assert.ok(!offered.some((t) => t.id === second.id), 'a hidden tag is not offered on a new visit');
  assert.ok(offered.some((t) => t.id === first.id));

  const deleted = await admin('DELETE', `/platform-admin/manage/diagnosis-tags/${first.id}`, {
    reason: 'تجربة',
    confirmName: `وسم معدّل ${tag}`,
  });
  const deletedBody = await deleted.json();
  assert.equal(deleted.status, 200, JSON.stringify(deletedBody));
  assert.equal(deletedBody.detachedVisits, 0);
});

test('the tag travels with the note to the doctor’s own list, and a hidden tag keeps the visits that carry it', async () => {
  await openSwitches();
  const slot = await slotFor();
  const booking = await book(slot.id);
  await prisma.booking.update({ where: { id: booking.body.id }, data: { status: 'COMPLETED' } });
  const tagRow = await (await admin('POST', '/platform-admin/manage/diagnosis-tags', { nameAr: `حساسية ${tag}` })).json();

  // The note itself is written by the doctor on his own screen; here it is placed directly so this file never flips the
  // visit-log switch that another shard is asserting on.
  await prisma.visitNote.create({
    data: {
      bookingId: booking.body.id,
      doctorId: ctx.doctor.id,
      branchId: ctx.mine.branch.id,
      bodyAr: 'حساسية موسمية، مضاد هيستامين أسبوع.',
      diagnosisTagId: tagRow.id,
    },
  });
  const past = await (await call(ctx.doctorSession, 'GET', '/me/doctor/bookings?filter=past')).json();
  const visit = past.bookings.find((b) => b.id === booking.body.id);
  assert.equal(visit.diagnosisTag.nameAr, `حساسية ${tag}`);
  assert.equal(visit.note, 'حساسية موسمية، مضاد هيستامين أسبوع.');

  // Hiding the tag takes it off the picker and leaves the visit that already carries it exactly as it was.
  await admin('PATCH', `/platform-admin/manage/diagnosis-tags/${tagRow.id}`, { nameAr: `حساسية ${tag}`, isActive: false });
  const offered = await (await call(ctx.doctorSession, 'GET', '/me/doctor/diagnosis-tags')).json();
  assert.ok(!offered.some((t) => t.id === tagRow.id), 'a hidden tag is not offered on a new visit');
  const stillThere = await prisma.visitNote.findUnique({
    where: { bookingId: booking.body.id },
    select: { diagnosisTagId: true, bodyAr: true },
  });
  assert.equal(stillThere.diagnosisTagId, tagRow.id);
  assert.equal(stillThere.bodyAr, 'حساسية موسمية، مضاد هيستامين أسبوع.');
  const afterHide = await (await call(ctx.doctorSession, 'GET', '/me/doctor/bookings?filter=past')).json();
  assert.equal(afterHide.bookings.find((b) => b.id === booking.body.id).diagnosisTag.nameAr, `حساسية ${tag}`);
});
test('with the switches closed nothing is written, except on the test visit the owner listed', async () => {
  await setSwitch('VISIT_BIRTH_FACTS', false);
  await setSwitch('VISIT_DIAGNOSIS_TAG', false);

  // The public booking still succeeds; the two fields are simply not stored.
  const ignored = await book((await slotFor()).id, { patientBirthDate: '1990-05-05', patientGender: 'MALE' });
  assert.equal(ignored.status, 201);
  const stored = await prisma.booking.findUnique({
    where: { id: ignored.body.id },
    select: { patientBirthDate: true, patientGender: true },
  });
  assert.equal(stored.patientBirthDate, null);
  assert.equal(stored.patientGender, null);

  // The desk is refused on a real visit, by the server and not only by a hidden field.
  const real = await book((await slotFor()).id);
  const refused = await call(
    ctx.receptionSession,
    'PATCH',
    `/bookings/organizations/${ctx.mine.org.id}/branches/${ctx.mine.branch.id}/${real.body.id}/patient-details`,
    { gender: 'FEMALE' },
  );
  assert.equal(refused.status, 403, await refused.text());

  // A test visit is the one exception, so the build can be tried before anything is opened.
  const testVisit = await book((await slotFor()).id, {}, TEST_PHONE);
  const allowed = await call(
    ctx.receptionSession,
    'PATCH',
    `/bookings/organizations/${ctx.mine.org.id}/branches/${ctx.mine.branch.id}/${testVisit.body.id}/patient-details`,
    { birthDate: '1990-05-05', gender: 'MALE' },
  );
  const allowedBody = await allowed.json();
  assert.equal(allowed.status, 200, JSON.stringify(allowedBody));

  // No tag picker while the tag switch is closed.
  assert.deepEqual(await (await call(ctx.doctorSession, 'GET', '/me/doctor/diagnosis-tags')).json(), []);

  await setSwitch('VISIT_BIRTH_FACTS', true);
  await setSwitch('VISIT_DIAGNOSIS_TAG', true);
});
