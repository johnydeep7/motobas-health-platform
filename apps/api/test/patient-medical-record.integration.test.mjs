// «الملف الطبي»: the patient's own medical file, against a real database and a running API.
//
// What this suite proves, because these are the promises the feature makes:
//   - with either switch off the file does not exist for a patient or a doctor, while the panel can still write the
//     questions — which is how he prepares a form before he opens it;
//   - a patient writes and reads their own file, and clearing one answer clears exactly that one;
//   - an answer the question does not allow is refused, so a choice from a list cannot arrive as a sentence;
//   - a doctor reads the file of his own visit only, and only after a clinic has confirmed the number: before that the
//     file belongs to whoever typed the number, and it stays shut;
//   - reception, and any staff account without a doctor profile, has no route here at all;
//   - a hidden question stops being asked and keeps its answers, and a deleted question leaves its answers unread;
//   - closing the account deletes the file, and the visits stay;
//   - no route hands a single answer to the panel.
// Needs PostgreSQL + `npm run build:api`. Run through `npm run test:integration`.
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
import { restoreSwitches } from './helpers/feature-switches.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const ADMIN_PW = 'Admin-Pass-2026!';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = randomUUID().slice(0, 8);
const ctx = {};
const call = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });
const post = (p, body) => fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const adminCall = (method, p, body) =>
  fetch(API + p, {
    method,
    headers: { ...ctx.admin, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
const phone = () => '+2012' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');
const PATIENT_PW = 'Correct-Horse-9';

/** The owner's switches, flipped the way the panel flips them: the tests read the same rows the product reads. */
const setSwitch = (key, on) =>
  prisma.featureSwitch.upsert({
    where: { key },
    create: { key, labelAr: key, descriptionAr: 'test', isEnabled: on },
    update: { isEnabled: on },
  });

/** Both switches, because the file needs both: the account it lives in and the file itself. */
async function openRecord(on) {
  await setSwitch('PATIENT_ACCOUNT', on);
  await setSwitch('PATIENT_MEDICAL_RECORD', on);
}

/** A clinic with one bookable service and one doctor, so a visit can really be booked there. */
async function clinic(name, villageId) {
  const org = await prisma.organization.create({
    data: { name, type: 'CLINIC', verificationStatus: 'VERIFIED', plan: 'TIER_2', planStageKey: 'SUPPORT' },
  });
  const branch = await prisma.branch.create({ data: { organizationId: org.id, villageId, name: `فرع ${name}`, addressLine: 'شارع' } });
  const hash = await argon2.hash(PW);
  const owner = await prisma.user.create({
    data: { email: `${randomUUID().slice(0, 8)}@t.test`, displayName: `مالك ${name}`, passwordHash: hash, status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: owner.id, organizationId: org.id, branchId: null, role: 'OWNER', status: 'ACTIVE' },
  });
  const doctorUser = await prisma.user.create({
    data: { email: `${randomUUID().slice(0, 8)}@t.test`, displayName: `دكتور ${name}`, passwordHash: hash, status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: doctorUser.id, organizationId: org.id, branchId: branch.id, role: 'DOCTOR', status: 'ACTIVE' },
  });
  const doctorProfile = await prisma.doctorProfile.create({
    data: {
      userId: doctorUser.id,
      fullName: `د. ${name}`,
      verification: 'VERIFIED',
      organizationLinks: { create: { branchId: branch.id } },
    },
  });
  const service = await prisma.medicalService.create({ data: { nameAr: `كشف ${name}`, category: 'CONSULTATION' } });
  const offering = await prisma.branchService.create({
    data: {
      branchId: branch.id,
      medicalServiceId: service.id,
      bookingMode: 'DIRECT',
      doctorId: doctorProfile.id,
      price: 150,
      priceVerifiedAt: new Date(),
      isActive: true,
    },
  });
  const ownerSession = await login(API, owner.email);
  const doctorSession = await login(API, doctorUser.email);
  return { org, branch, owner, ownerSession, doctorUser, doctorSession, doctorProfile, offering };
}

/** A real booking over the public API, the way a patient makes one. */
async function book(clinicCtx, patientPhone, patientName = 'منى حسن') {
  const slot = await prisma.availabilitySlot.create({
    data: {
      branchServiceId: clinicCtx.offering.id,
      slotKey: randomUUID(),
      startsAt: new Date(Date.now() + 48 * 3600_000),
      endsAt: new Date(Date.now() + 48.5 * 3600_000),
    },
  });
  const r = await post('/bookings', {
    branchServiceId: clinicCtx.offering.id,
    mode: 'DIRECT',
    patientName,
    patientPhone,
    slotId: slot.id,
    ...(await consentFor(API)),
  });
  if (r.status !== 201) throw new Error(`booking failed: ${r.status} ${await r.text()}`);
  return r.json();
}

const complete = (bookingId) =>
  prisma.booking.update({ where: { id: bookingId }, data: { status: 'COMPLETED', confirmedStartAt: new Date(Date.now() - 3600_000) } });

/** Opening an account over HTTP, and keeping the session it answers with. */
async function register(patientPhone, fullName = 'منى حسن') {
  const r = await post('/patient/register', { fullName, phone: patientPhone, password: PATIENT_PW, consentAccepted: true });
  const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]);
  return {
    status: r.status,
    body: await r.json().catch(() => ({})),
    cookie: cookies.join('; '),
    csrf: cookies.find((c) => c.startsWith('motobas_csrf='))?.split('=')[1],
  };
}

/** The desk confirms the number, with the patient's own visit as the proof — the same act that opens the visit record. */
const confirmNumber = (clinicCtx, bookingId) =>
  call(clinicCtx.ownerSession, 'POST', `/organizations/${clinicCtx.org.id}/branches/${clinicCtx.branch.id}/patient-account/verify`, {
    bookingId,
  });

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `س-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `د-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `ق-${tag}` } });
  ctx.a = await clinic('عيادة أ', village.id);
  ctx.b = await clinic('عيادة ب', village.id);
  await prisma.platformAdmin.create({
    data: { email: `${tag}@s.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@s.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.admin = { 'x-client-type': 'mobile', authorization: 'Bearer ' + (await lr.json()).accessToken };
});

after(async () => {
  await prisma.$disconnect();
});
after(restoreSwitches(prisma, ['PATIENT_ACCOUNT', 'PATIENT_MEDICAL_RECORD']));

test('with either switch off the file does not exist for a patient or a doctor, and the panel can still write it', async () => {
  await setSwitch('PATIENT_ACCOUNT', true);
  await setSwitch('PATIENT_MEDICAL_RECORD', false);
  const p = phone();
  const account = await register(p);
  assert.equal((await call(account, 'GET', '/patient/medical-record')).status, 404);
  assert.equal((await call(account, 'PUT', '/patient/medical-record', { values: { allergies: 'بنسلين' } })).status, 404);
  const atA = await book(ctx.a, p);
  await complete(atA.id);
  assert.equal((await call(ctx.a.doctorSession, 'GET', `/me/doctor/bookings/${atA.id}/medical-record`)).status, 404);
  // The panel is not behind the patient switch: he writes the form before he opens it.
  const listed = await adminCall('GET', '/platform-admin/manage/medical-record');
  assert.equal(listed.status, 200);
  const body = await listed.json();
  assert.ok(body.fields.length >= 7, 'the seven starting questions are there');
  assert.equal(body.patients, 0, 'nobody has written anything while the file is closed');
});

test('the patient writes and reads their own file, and clearing one answer clears exactly that one', async () => {
  await openRecord(true);
  const account = await register(phone());
  const empty = await call(account, 'GET', '/patient/medical-record');
  assert.equal(empty.status, 200);
  const before = await empty.json();
  assert.equal(before.enabled, true);
  assert.equal(before.filled, 0);
  assert.ok(
    before.fields.some((field) => field.key === 'blood_type'),
    'the blood type question is drawn',
  );
  assert.ok(
    before.fields.every((field) => field.labelAr && field.fieldType),
    'every question says what it is',
  );
  assert.ok(!('isRequired' in before.fields[0]), 'nothing is required');

  const saved = await call(account, 'PUT', '/patient/medical-record', {
    values: { blood_type: 'O+', allergies: 'بنسلين، ورد فعل جلدي', notes: 'حامل في الشهر الرابع' },
  });
  assert.equal(saved.status, 200);
  const body = await saved.json();
  assert.equal(body.values.blood_type, 'O+');
  assert.equal(body.values.allergies, 'بنسلين، ورد فعل جلدي');
  assert.equal(body.filled, 3);

  const cleared = await call(account, 'PUT', '/patient/medical-record', { values: { notes: '' } });
  const afterClear = await cleared.json();
  assert.equal(afterClear.values.notes, undefined, 'the cleared answer is gone');
  assert.equal(afterClear.values.blood_type, 'O+', 'the other answers are untouched');
  assert.equal(afterClear.filled, 2);

  // A key the owner has since deleted is ignored rather than refused: a slow save never costs the other fields.
  const ignored = await call(account, 'PUT', '/patient/medical-record', { values: { not_a_question: 'x', blood_type: 'A-' } });
  assert.equal(ignored.status, 200);
  assert.equal((await ignored.json()).values.blood_type, 'A-');
});

test('an answer the question does not allow is refused, and a real date is stored as a date', async () => {
  await openRecord(true);
  const account = await register(phone());
  // A choice outside the list: the blood type is one of nine, not a sentence.
  const wrongChoice = await call(account, 'PUT', '/patient/medical-record', { values: { blood_type: 'O+' + 'x' } });
  assert.equal(wrongChoice.status, 400);
  assert.equal((await wrongChoice.json()).code, 'MEDICAL_RECORD_INVALID_VALUE');

  // A date question the owner adds himself, and a day that does not exist in the calendar.
  const created = await adminCall('POST', '/platform-admin/manage/medical-record/fields', {
    labelAr: 'آخر عملية',
    fieldType: 'DATE',
  });
  assert.equal(created.status, 201);
  const key = (await created.json()).fields.find((field) => field.labelAr === 'آخر عملية').key;
  const badDate = await call(account, 'PUT', '/patient/medical-record', { values: { [key]: '2026-02-31' } });
  assert.equal(badDate.status, 400);
  const goodDate = await call(account, 'PUT', '/patient/medical-record', { values: { [key]: '2025-03-01' } });
  assert.equal(goodDate.status, 200);
  assert.equal((await goodDate.json()).values[key], '2025-03-01');

  // A list needs at least two choices, and a label needs a word in it.
  assert.equal(
    (await adminCall('POST', '/platform-admin/manage/medical-record/fields', { labelAr: 'حقل', fieldType: 'SELECT', options: ['واحد'] }))
      .status,
    400,
  );
  assert.equal((await adminCall('POST', '/platform-admin/manage/medical-record/fields', { labelAr: ' ', fieldType: 'TEXT' })).status, 400);
});

test('a doctor reads the file of his own visit, only after the number is confirmed, and nobody else reads it', async () => {
  await openRecord(true);
  const p = phone();
  const atA = await book(ctx.a, p);
  await complete(atA.id);
  const account = await register(p);
  await call(account, 'PUT', '/patient/medical-record', { values: { blood_type: 'B+', chronic_conditions: 'ضغط' } });

  // Unconfirmed: the file belongs to whoever typed the number, so the doctor is handed nothing.
  const beforeConfirmation = await call(ctx.a.doctorSession, 'GET', `/me/doctor/bookings/${atA.id}/medical-record`);
  assert.equal(beforeConfirmation.status, 200);
  const shut = await beforeConfirmation.json();
  assert.equal(shut.available, false);
  assert.equal(shut.reason, 'NOT_CONFIRMED');
  assert.deepEqual(shut.values, {});

  assert.equal((await confirmNumber(ctx.a, atA.id)).status, 201);

  const opened = await call(ctx.a.doctorSession, 'GET', `/me/doctor/bookings/${atA.id}/medical-record`);
  const file = await opened.json();
  assert.equal(file.available, true);
  assert.equal(file.patientName, 'منى حسن');
  assert.equal(file.values.blood_type, 'B+');
  assert.equal(file.values.chronic_conditions, 'ضغط');

  // The read is logged, with the booking and no answer in it.
  const readRows = await prisma.auditLog.findMany({
    where: { action: 'MEDICAL_RECORD_READ_BY_DOCTOR', metadata: { path: ['bookingId'], equals: atA.id } },
  });
  assert.equal(readRows.length, 1);
  assert.equal(JSON.stringify(readRows[0].metadata).includes('B+'), false, 'the log holds no answer');

  // Another clinic's doctor has no booking with this patient, so there is no file to open.
  const otherBooking = await book(ctx.b, p);
  assert.equal((await call(ctx.a.doctorSession, 'GET', `/me/doctor/bookings/${otherBooking.id}/medical-record`)).status, 404);
  // And a staff account with no doctor profile has no route at all.
  assert.equal((await call(ctx.a.ownerSession, 'GET', `/me/doctor/bookings/${atA.id}/medical-record`)).status, 403);
});

test('a hidden question stops being asked and keeps its answers, and a deleted question leaves them unread', async () => {
  await openRecord(true);
  const p = phone();
  const atA = await book(ctx.a, p);
  await complete(atA.id);
  const account = await register(p);
  await confirmNumber(ctx.a, atA.id);
  // Its own question, because this test deletes the one it uses. Deleting a seeded question here would leave every
  // later test in this file writing to a key the file no longer draws — which is exactly how the account-closing test
  // below started failing: it wrote two answers and the deleted question's key was ignored, so only one row landed.
  const created = await adminCall('POST', '/platform-admin/manage/medical-record/fields', {
    labelAr: 'حساسية مؤقتة',
    fieldType: 'TEXT',
  });
  assert.equal(created.status, 201);
  const key = (await created.json()).fields.find((field) => field.labelAr === 'حساسية مؤقتة').key;
  await call(account, 'PUT', '/patient/medical-record', { values: { [key]: 'أسبرين' } });

  const listed = await (await adminCall('GET', '/platform-admin/manage/medical-record')).json();
  const question = listed.fields.find((field) => field.key === key);
  assert.equal(question.answered >= 1, true);

  assert.equal((await adminCall('PATCH', `/platform-admin/manage/medical-record/fields/${question.id}`, { isActive: false })).status, 200);
  const patientView = await (await call(account, 'GET', '/patient/medical-record')).json();
  assert.equal(
    patientView.fields.some((field) => field.key === key),
    false,
    'a hidden question is not drawn',
  );
  assert.equal(patientView.values[key], 'أسبرين', 'and its answer is still there');

  // Deleting the question needs its name typed, keeps the answers, and says how many it left unread.
  const wrongName = await adminCall('DELETE', `/platform-admin/manage/medical-record/fields/${question.id}`, {
    reason: 'تجربة الحذف',
    confirmName: 'مش الاسم',
  });
  assert.equal(wrongName.status, 400);
  const removed = await adminCall('DELETE', `/platform-admin/manage/medical-record/fields/${question.id}`, {
    reason: 'السؤال مش محتاجينه',
    confirmName: question.labelAr,
  });
  assert.equal(removed.status, 200);
  const removedBody = await removed.json();
  assert.ok(removedBody.keptAnswers >= 1);
  const stillThere = await prisma.patientMedicalRecordValue.count({ where: { fieldKey: key } });
  assert.ok(stillThere >= 1, 'the answers stay in the table with nothing drawing them');
  // The panel's own answer never carries a value.
  assert.equal(JSON.stringify(removedBody).includes('أسبرين'), false);
});

test('closing the account deletes the file, and the visits stay with the clinics that recorded them', async () => {
  await openRecord(true);
  const p = phone();
  const atA = await book(ctx.a, p);
  await complete(atA.id);
  const account = await register(p);
  await call(account, 'PUT', '/patient/medical-record', { values: { allergies: 'بنسلين', blood_type: 'A+' } });
  const row = await prisma.patientAccount.findUnique({ where: { phone: p }, select: { id: true } });
  assert.ok((await prisma.patientMedicalRecordValue.count({ where: { accountId: row.id } })) === 2);

  const closed = await call(account, 'DELETE', '/patient/account');
  assert.equal(closed.status, 200);
  assert.equal(await prisma.patientMedicalRecordValue.count({ where: { accountId: row.id } }), 0, 'the file goes with the account');
  assert.ok((await prisma.booking.count({ where: { patientPhoneSnapshot: p } })) >= 1, 'the visits stay');
});

test('reception has no way in, and a doctor whose access is taken away loses the file at once', async () => {
  await openRecord(true);
  const p = phone();
  const atA = await book(ctx.a, p);
  await complete(atA.id);
  const account = await register(p);
  await confirmNumber(ctx.a, atA.id);
  await call(account, 'PUT', '/patient/medical-record', { values: { blood_type: 'O-' } });

  // The desk, with a real staff account at the same clinic and its own login: no doctor profile, so no route.
  const receptionUser = await prisma.user.create({
    data: { email: `${randomUUID().slice(0, 8)}@t.test`, displayName: 'استقبال', passwordHash: await argon2.hash(PW), status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: receptionUser.id, organizationId: ctx.a.org.id, branchId: ctx.a.branch.id, role: 'RECEPTION', status: 'ACTIVE' },
  });
  const reception = await login(API, receptionUser.email);
  assert.equal((await call(reception, 'GET', `/me/doctor/bookings/${atA.id}/medical-record`)).status, 403);
  // A staff login is not a patient: the file is not reachable from the desk's session either.
  assert.equal((await call(reception, 'GET', '/patient/medical-record')).status, 404);

  // The doctor reads his own visit's file while he still works there.
  assert.equal((await call(ctx.a.doctorSession, 'GET', `/me/doctor/bookings/${atA.id}/medical-record`)).status, 200);

  // The owner takes his access away the way the team screen does it. His session is left open on purpose: the route
  // itself has to refuse, not only the next sign-in.
  const membership = await prisma.organizationMembership.findFirst({
    where: { userId: ctx.a.doctorUser.id, organizationId: ctx.a.org.id },
    select: { id: true },
  });
  await prisma.organizationMembership.update({ where: { id: membership.id }, data: { status: 'REVOKED', revokedAt: new Date() } });
  const revoked = await call(ctx.a.doctorSession, 'GET', `/me/doctor/bookings/${atA.id}/medical-record`);
  assert.equal(revoked.status, 403);
  assert.equal((await revoked.json()).code, 'DOCTOR_MEMBERSHIP_REVOKED');
  // The patient keeps their own file, and the visit itself is still the clinic's.
  assert.equal((await call(account, 'GET', '/patient/medical-record')).status, 200);

  // Putting him back on the team brings the read back: the membership is the whole of the change.
  await prisma.organizationMembership.update({ where: { id: membership.id }, data: { status: 'ACTIVE', revokedAt: null } });
  assert.equal((await call(ctx.a.doctorSession, 'GET', `/me/doctor/bookings/${atA.id}/medical-record`)).status, 200);
});

test('the file opens from a confirmed visit only: a request and a cancellation are refused and written down', async () => {
  await openRecord(true);
  const p = phone();
  const atA = await book(ctx.a, p);
  await complete(atA.id);
  const account = await register(p);
  await confirmNumber(ctx.a, atA.id);
  await call(account, 'PUT', '/patient/medical-record', { values: { blood_type: 'A+' } });

  // A request nobody confirmed is not a visit: no file, and the attempt is in the log with its reason.
  await prisma.booking.update({ where: { id: atA.id }, data: { status: 'PENDING' } });
  const pending = await call(ctx.a.doctorSession, 'GET', `/me/doctor/bookings/${atA.id}/medical-record`);
  assert.equal(pending.status, 403);
  assert.equal((await pending.json()).code, 'MEDICAL_RECORD_VISIT_NOT_CONFIRMED');

  // A cancellation is not a visit either.
  await prisma.booking.update({ where: { id: atA.id }, data: { status: 'CANCELLED' } });
  const cancelled = await call(ctx.a.doctorSession, 'GET', `/me/doctor/bookings/${atA.id}/medical-record`);
  assert.equal(cancelled.status, 403);
  assert.equal((await cancelled.json()).code, 'MEDICAL_RECORD_VISIT_NOT_CONFIRMED');

  const refused = await prisma.auditLog.findMany({
    where: { action: 'MEDICAL_RECORD_READ_REFUSED', metadata: { path: ['bookingId'], equals: atA.id } },
  });
  const reasons = refused.map((row) => row.metadata.reason);
  assert.equal(reasons.includes('PENDING'), true, 'the request is logged');
  assert.equal(reasons.includes('CANCELLED'), true, 'the cancellation is logged');
  assert.equal(JSON.stringify(refused.map((row) => row.metadata)).includes('A+'), false, 'the log holds no answer');

  // Confirmed again: the same visit opens the file.
  await prisma.booking.update({ where: { id: atA.id }, data: { status: 'CONFIRMED' } });
  const opened = await call(ctx.a.doctorSession, 'GET', `/me/doctor/bookings/${atA.id}/medical-record`);
  assert.equal(opened.status, 200);
  assert.equal((await opened.json()).available, true);
});

test('the file closes 30 days after the visit, and the day list carries the same rule', async () => {
  await openRecord(true);
  const p = phone();
  const atA = await book(ctx.a, p);
  await complete(atA.id);
  const account = await register(p);
  await confirmNumber(ctx.a, atA.id);
  await call(account, 'PUT', '/patient/medical-record', { values: { blood_type: 'O-' } });

  // 29 days after the visit: still open.
  await prisma.booking.update({ where: { id: atA.id }, data: { confirmedStartAt: new Date(Date.now() - 29 * 86400_000) } });
  assert.equal((await call(ctx.a.doctorSession, 'GET', `/me/doctor/bookings/${atA.id}/medical-record`)).status, 200);

  // 31 days after it: closed, with its own code, and the attempt is written down.
  await prisma.booking.update({ where: { id: atA.id }, data: { confirmedStartAt: new Date(Date.now() - 31 * 86400_000) } });
  const late = await call(ctx.a.doctorSession, 'GET', `/me/doctor/bookings/${atA.id}/medical-record`);
  assert.equal(late.status, 403);
  assert.equal((await late.json()).code, 'MEDICAL_RECORD_WINDOW_CLOSED');
  const refused = await prisma.auditLog.findMany({
    where: { action: 'MEDICAL_RECORD_READ_REFUSED', metadata: { path: ['reason'], equals: 'WINDOW_CLOSED' } },
  });
  assert.equal(refused.length >= 1, true);

  // The list the screen draws says the same thing, so no button is drawn on a visit that cannot open a file.
  const past = await call(ctx.a.doctorSession, 'GET', '/me/doctor/bookings?filter=past');
  const row = (await past.json()).bookings.find((booking) => booking.id === atA.id);
  assert.equal(row.medicalRecord.open, false);
  assert.equal(row.medicalRecord.reason, 'WINDOW_CLOSED');
  assert.equal(row.medicalRecord.windowDays, 30);
});
