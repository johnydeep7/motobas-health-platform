// «حساب المريض»: the optional account that reads every visit filed under one confirmed number, at every clinic.
//
// What this file proves, because these are the promises the feature makes to the owner and to a patient:
//  - an account with an unconfirmed number reads nothing, so registering somebody else's number reveals nothing;
//  - only a clinic that actually served that number can confirm it, and only its own clinic can take that back;
//  - once confirmed, the patient reads every visit at every clinic, including the doctors' notes;
//  - a clinic reads only its own visits: nothing here hands one clinic another clinic's visit or note;
//  - an erased booking leaves the record, and booking without an account keeps working throughout.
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
import { restoreSwitches } from './helpers/feature-switches.mjs';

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
const PATIENT_PW = 'Correct-Horse-9';

/** The owner's switch, flipped the way the panel flips it: the tests read the same row the product reads. */
const setSwitch = (on) =>
  prisma.featureSwitch.upsert({
    where: { key: 'PATIENT_ACCOUNT' },
    create: { key: 'PATIENT_ACCOUNT', labelAr: 'حساب المريض', descriptionAr: 'test', isEnabled: on },
    update: { isEnabled: on },
  });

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

/** The visit happened, which is what lets its doctor write a note on it. */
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

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `س-${randomUUID().slice(0, 8)}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: 'مطوبس' } });
  ctx.a = await clinic('عيادة أ', village.id);
  ctx.b = await clinic('عيادة ب', village.id);
});

after(async () => {
  await prisma.$disconnect();
});

test('with the switch off the feature does not exist: no registration, and the page is told it is closed', async () => {
  await setSwitch(false);
  const status = await fetch(API + '/patient/status');
  assert.equal(status.status, 200);
  assert.equal((await status.json()).enabled, false);
  const r = await register(phone());
  assert.equal(r.status, 404);
});

test('a new account is real, signed in, and reads nothing until a clinic confirms the number', async () => {
  await setSwitch(true);
  const p = phone();
  const first = await book(ctx.a, p);
  await complete(first.id);
  const account = await register(p);
  assert.equal(account.status, 201);
  assert.ok(account.cookie.includes('motobas_session='), 'the person is signed in straight away');
  const me = await call(account, 'GET', '/patient/me');
  assert.equal(me.status, 200);
  assert.equal((await me.json()).verified, false);
  const record = await call(account, 'GET', '/patient/record');
  assert.equal(record.status, 200);
  const body = await record.json();
  assert.equal(body.verified, false);
  assert.deepEqual(body.visits, [], 'an unconfirmed number reads nothing, not even its own visit');
});

test('one number, one account: a second registration is refused, and a staff account cannot sign in here', async () => {
  const p = phone();
  assert.equal((await register(p)).status, 201);
  assert.equal((await register(p)).status, 409);
  // The staff login is a different door, and the patient door says so instead of handing out a session.
  const staffLogin = await post('/patient/login', { phone: ctx.a.owner.email, password: PW });
  assert.equal(staffLogin.status, 400, 'an email is not a phone number');
  const wrong = await post('/patient/login', { phone: p, password: 'not-the-password' });
  assert.equal(wrong.status, 401);
  const right = await post('/patient/login', { phone: p, password: PATIENT_PW });
  assert.equal(right.status, 201);
});

test('only a clinic that served the number can confirm it, and only its own clinic can take it back', async () => {
  const p = phone();
  await complete((await book(ctx.a, p)).id);
  await register(p);
  // Clinic B never served this number, so it cannot confirm it, even though an account exists.
  const wrongClinic = await call(
    ctx.b.ownerSession,
    'POST',
    `/organizations/${ctx.b.org.id}/branches/${ctx.b.branch.id}/patient-account/verify`,
    { phone: p },
  );
  assert.equal(wrongClinic.status, 403);
  // Clinic A served it: the desk confirms using the visit the patient is standing on.
  const bookingAtA = await book(ctx.a, p, 'منى حسن');
  const confirmed = await call(
    ctx.a.ownerSession,
    'POST',
    `/organizations/${ctx.a.org.id}/branches/${ctx.a.branch.id}/patient-account/verify`,
    { bookingId: bookingAtA.id },
  );
  assert.equal(confirmed.status, 201);
  // A booking that belongs to another clinic cannot be used as the proof at this one.
  const foreign = await book(ctx.b, p);
  const foreignProof = await call(
    ctx.a.ownerSession,
    'POST',
    `/organizations/${ctx.a.org.id}/branches/${ctx.a.branch.id}/patient-account/verify`,
    { bookingId: foreign.id },
  );
  assert.equal(foreignProof.status, 404);
  // Clinic B cannot revoke a confirmation clinic A gave.
  const foreignUndo = await call(
    ctx.b.ownerSession,
    'DELETE',
    `/organizations/${ctx.b.org.id}/branches/${ctx.b.branch.id}/patient-account/verify?phone=${encodeURIComponent(p)}`,
  );
  assert.equal(foreignUndo.status, 403);
});

test('once confirmed, the patient reads every visit at every clinic, notes included, and nothing from another number', async () => {
  const p = phone();
  const other = phone();
  const atA = await book(ctx.a, p, 'منى حسن');
  const atB = await book(ctx.b, p, 'منى حسن');
  await complete(atA.id);
  await complete(atB.id);
  // Two doctors, two clinics, two notes: the patient's file has both.
  assert.equal((await call(ctx.a.doctorSession, 'PUT', `/me/doctor/bookings/${atA.id}/note`, { text: 'ضغط الدم منتظم' })).status, 200);
  assert.equal((await call(ctx.b.doctorSession, 'PUT', `/me/doctor/bookings/${atB.id}/note`, { text: 'تحليل دم سليم' })).status, 200);
  // Somebody else's visit, filed under another number, must never appear.
  const stranger = await book(ctx.a, other, 'حد تاني');
  await complete(stranger.id);

  const account = await register(p);
  assert.equal(
    (
      await call(ctx.a.ownerSession, 'POST', `/organizations/${ctx.a.org.id}/branches/${ctx.a.branch.id}/patient-account/verify`, {
        bookingId: atA.id,
      })
    ).status,
    201,
  );
  const record = await (await call(account, 'GET', '/patient/record')).json();
  assert.equal(record.verified, true);
  assert.equal(record.count, 2);
  assert.equal(record.clinics, 2, 'two clinics, one file');
  const clinics = record.visits.map((v) => v.clinicName).sort();
  assert.deepEqual(clinics, [`فرع عيادة أ`, `فرع عيادة ب`].sort());
  const notes = record.visits.map((v) => v.note?.body).sort();
  assert.deepEqual(notes, ['تحليل دم سليم', 'ضغط الدم منتظم'].sort());
  assert.ok(!record.visits.some((v) => v.publicReference === stranger.publicReference), "another number's visit is not in this file");
});

test("each clinic still sees only its own visits: the day screen names the account, never the other clinic's visit", async () => {
  const p = phone();
  const atA = await book(ctx.a, p, 'منى حسن');
  await complete(atA.id);
  const account = await register(p);
  await call(ctx.a.ownerSession, 'POST', `/organizations/${ctx.a.org.id}/branches/${ctx.a.branch.id}/patient-account/verify`, {
    bookingId: atA.id,
  });
  // The visit happened today, in the clinic's own timezone, which is the day the desk is looking at.
  const at = await prisma.booking.findUnique({ where: { id: atA.id }, select: { confirmedStartAt: true } });
  const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(at.confirmedStartAt);
  const day = await call(
    ctx.a.ownerSession,
    'GET',
    `/bookings/organizations/${ctx.a.org.id}/branches/${ctx.a.branch.id}/day?date=${dayKey}`,
  );
  assert.equal(day.status, 200);
  const data = await day.json();
  const row = data.bookings.find((b) => b.id === atA.id);
  assert.ok(row, "the visit is on the clinic's own day");
  assert.deepEqual(row.account, { exists: true, verified: true });
  // The desk's own endpoint answers whether a number is confirmed, and nothing about visits or notes.
  const lookup = await (
    await call(
      ctx.a.ownerSession,
      'GET',
      `/organizations/${ctx.a.org.id}/branches/${ctx.a.branch.id}/patient-account?phone=${encodeURIComponent(p)}`,
    )
  ).json();
  assert.deepEqual(Object.keys(lookup).sort(), ['canConfirm', 'exists', 'name', 'verified']);
  // The patient's own record is not readable by a clinic session, whoever it is.
  const staffReading = await call(ctx.a.ownerSession, 'GET', '/patient/record');
  assert.equal(staffReading.status, 404, 'a staff session has no patient account, so there is no record to read');
  assert.equal(
    (
      await call(
        account,
        'GET',
        `/organizations/${ctx.a.org.id}/branches/${ctx.a.branch.id}/patient-account?phone=${encodeURIComponent(p)}`,
      )
    ).status,
    403,
  );
});

test('erasing a booking takes it out of the record, and the record survives a new login', async () => {
  const p = phone();
  const kept = await book(ctx.a, p, 'منى حسن');
  const erased = await book(ctx.b, p, 'منى حسن');
  await complete(kept.id);
  await complete(erased.id);
  const account = await register(p);
  await call(ctx.a.ownerSession, 'POST', `/organizations/${ctx.a.org.id}/branches/${ctx.a.branch.id}/patient-account/verify`, {
    bookingId: kept.id,
  });
  assert.equal((await (await call(account, 'GET', '/patient/record')).json()).count, 2);
  const erase = await post('/bookings/manage/erase', { publicReference: erased.publicReference, manageToken: erased.manageToken });
  assert.equal(erase.status, 201);
  const again = await (await call(account, 'GET', '/patient/record')).json();
  assert.equal(again.count, 1);
  assert.equal(again.visits[0].publicReference, kept.publicReference);
  // Signing in again, on a fresh session, reads the same confirmed file.
  const relogin = await post('/patient/login', { phone: p, password: PATIENT_PW });
  const cookie = relogin.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
  const csrf = relogin.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .find((c) => c.startsWith('motobas_csrf='))
    ?.split('=')[1];
  const fresh = await (await call({ cookie, csrf }, 'GET', '/patient/record')).json();
  assert.equal(fresh.count, 1);
});

test('taking the confirmation back empties the file again, and the account can be closed without touching the visits', async () => {
  const p = phone();
  const atA = await book(ctx.a, p, 'منى حسن');
  await complete(atA.id);
  const account = await register(p);
  await call(ctx.a.ownerSession, 'POST', `/organizations/${ctx.a.org.id}/branches/${ctx.a.branch.id}/patient-account/verify`, {
    bookingId: atA.id,
  });
  assert.equal((await (await call(account, 'GET', '/patient/record')).json()).count, 1);
  const undo = await call(
    ctx.a.ownerSession,
    'DELETE',
    `/organizations/${ctx.a.org.id}/branches/${ctx.a.branch.id}/patient-account/verify?phone=${encodeURIComponent(p)}`,
  );
  assert.equal(undo.status, 200);
  assert.equal((await (await call(account, 'GET', '/patient/record')).json()).count, 0);
  // Closing the account removes the way in and leaves the clinic's record of the visit alone.
  const closed = await call(account, 'DELETE', '/patient/account');
  assert.equal(closed.status, 200);
  assert.equal((await call(account, 'GET', '/patient/me')).status, 401);
  assert.equal(await prisma.booking.count({ where: { patientPhoneSnapshot: p } }), 1);
});

test('booking without an account is untouched by all of this', async () => {
  const p = phone();
  const plain = await book(ctx.a, p, 'حد من غير حساب');
  assert.ok(plain.publicReference);
  const track = await post('/bookings/manage/lookup', { publicReference: plain.publicReference, manageToken: plain.manageToken });
  assert.equal(track.status, 201);
});

test('a forgotten password is recovered at the desk: a temporary one, forced change, and the old one dead', async () => {
  const p = phone();
  const atA = await book(ctx.a, p, 'منى حسن');
  await complete(atA.id);
  const account = await register(p);
  // A clinic that never served the number cannot reset it.
  const foreign = await call(
    ctx.b.ownerSession,
    'POST',
    `/organizations/${ctx.b.org.id}/branches/${ctx.b.branch.id}/patient-account/reset-password`,
    { phone: p },
  );
  assert.equal(foreign.status, 403);
  const issued = await call(
    ctx.a.ownerSession,
    'POST',
    `/organizations/${ctx.a.org.id}/branches/${ctx.a.branch.id}/patient-account/reset-password`,
    { bookingId: atA.id },
  );
  assert.equal(issued.status, 201);
  const temp = (await issued.json()).password;
  assert.ok(temp && temp.length >= 12, 'a real temporary password comes back once');
  // The old password stops working and every open session ends: a reset is also the answer to a stolen account.
  assert.equal((await post('/patient/login', { phone: p, password: PATIENT_PW })).status, 401);
  assert.equal((await call(account, 'GET', '/patient/me')).status, 401);
  // The temporary one signs in, and the page is told to choose a real one before anything else.
  const signed = await post('/patient/login', { phone: p, password: temp });
  assert.equal(signed.status, 201);
  const cookies = signed.headers.getSetCookie().map((c) => c.split(';')[0]);
  const session = { cookie: cookies.join('; '), csrf: cookies.find((c) => c.startsWith('motobas_csrf='))?.split('=')[1] };
  assert.equal((await (await call(session, 'GET', '/patient/me')).json()).passwordChangeRequired, true);
  const changed = await call(session, 'POST', '/auth/change-password', { currentPassword: temp, newPassword: 'A-Better-Pass-2027' });
  assert.equal(changed.status, 201);
  assert.equal((await (await call(session, 'GET', '/patient/me')).json()).passwordChangeRequired, false);
});

test("a temporary password opens only the issuing clinic's visits: another clinic's note stays shut until the patient chooses their own", async () => {
  const p = phone();
  const atA = await book(ctx.a, p, 'منى حسن');
  const atB = await book(ctx.b, p, 'منى حسن');
  await complete(atA.id);
  await complete(atB.id);
  assert.equal((await call(ctx.a.doctorSession, 'PUT', `/me/doctor/bookings/${atA.id}/note`, { text: 'ضغط الدم منتظم' })).status, 200);
  assert.equal((await call(ctx.b.doctorSession, 'PUT', `/me/doctor/bookings/${atB.id}/note`, { text: 'تحليل دم سليم' })).status, 200);
  const account = await register(p);
  await call(ctx.a.ownerSession, 'POST', `/organizations/${ctx.a.org.id}/branches/${ctx.a.branch.id}/patient-account/verify`, {
    bookingId: atA.id,
  });
  // Confirmed and running on their own password: the whole file, both clinics, both notes.
  const own = await (await call(account, 'GET', '/patient/record')).json();
  assert.equal(own.count, 2);
  assert.equal(own.temporaryPassword, false);

  // Reception at clinic A issues a temporary password. Reception knows this password, so it must not open clinic B.
  const issued = await call(
    ctx.a.ownerSession,
    'POST',
    `/organizations/${ctx.a.org.id}/branches/${ctx.a.branch.id}/patient-account/reset-password`,
    { bookingId: atA.id },
  );
  assert.equal(issued.status, 201);
  const issuedBody = await issued.json();
  const temp = issuedBody.password;
  assert.deepEqual(
    issuedBody.temporaryScope,
    { branchName: 'فرع عيادة أ', facilityName: 'عيادة أ' },
    'the desk is told what the temporary password opens',
  );
  const signed = await post('/patient/login', { phone: p, password: temp });
  assert.equal(signed.status, 201);
  const cookies = signed.headers.getSetCookie().map((c) => c.split(';')[0]);
  const tempSession = { cookie: cookies.join('; '), csrf: cookies.find((c) => c.startsWith('motobas_csrf='))?.split('=')[1] };

  // The record behind that password is clinic A's visits only, and clinic B's note is not in it.
  const scoped = await (await call(tempSession, 'GET', '/patient/record')).json();
  assert.equal(scoped.temporaryPassword, true);
  assert.equal(scoped.count, 1, "a temporary password reads the issuing clinic's visits and no others");
  assert.deepEqual(
    scoped.visits.map((v) => v.clinicName),
    ['فرع عيادة أ'],
  );
  assert.ok(
    !scoped.visits.some((v) => v.note?.body === 'تحليل دم سليم'),
    "another clinic's note is not readable with a temporary password",
  );
  assert.equal(scoped.temporaryIssuedBy?.facilityName, 'عيادة أ', 'the page can say which clinic the password came from');
  // Nothing else in the API hands it over either: the clinics' own endpoints still answer only their own branch.
  assert.equal(
    (
      await call(
        tempSession,
        'GET',
        `/organizations/${ctx.b.org.id}/branches/${ctx.b.branch.id}/patient-account?phone=${encodeURIComponent(p)}`,
      )
    ).status,
    403,
  );

  // The patient is told, on this sign-in, which clinic reset the password and when. It is said once.
  const told = await (await call(tempSession, 'GET', '/patient/me')).json();
  assert.equal(told.passwordChangeRequired, true);
  assert.equal(told.temporaryIssuedBy?.facilityName, 'عيادة أ');
  assert.equal(told.passwordResets.length, 1);
  assert.equal(told.passwordResets[0].facilityName, 'عيادة أ');
  assert.equal(told.passwordResets[0].clinicName, 'فرع عيادة أ');
  assert.ok(!Number.isNaN(Date.parse(told.passwordResets[0].at)), 'the notice carries the time');
  assert.deepEqual(
    (await (await call(tempSession, 'GET', '/patient/me')).json()).passwordResets,
    [],
    'the next sign-in does not repeat what this one said',
  );

  // Choosing a password nobody at a clinic has seen is what opens the whole file.
  const chosenPw = ['Own', 'Choice', '2027'].join('-');
  assert.equal((await call(tempSession, 'POST', '/auth/change-password', { currentPassword: temp, newPassword: chosenPw })).status, 201);
  const full = await (await call(tempSession, 'GET', '/patient/record')).json();
  assert.equal(full.temporaryPassword, false);
  assert.equal(full.count, 2);
  assert.deepEqual(full.visits.map((v) => v.note?.body).sort(), ['تحليل دم سليم', 'ضغط الدم منتظم'].sort());

  // The owner's audit keeps the same record of the reset, with the clinic that did it.
  const row = await prisma.patientAccount.findUnique({
    where: { phone: p },
    select: { id: true, tempPasswordIssuedAt: true, tempPasswordIssuedOrganizationId: true },
  });
  assert.equal(row.tempPasswordIssuedAt, null, "choosing your own password clears the temporary one's scope");
  assert.equal(row.tempPasswordIssuedOrganizationId, null);
  const audit = await prisma.auditLog.findFirst({
    where: { action: 'PATIENT_ACCOUNT_PASSWORD_RESET', entityId: row.id },
    orderBy: { createdAt: 'desc' },
  });
  assert.ok(audit, 'the reset is in the audit log');
  assert.equal(audit.metadata.branchId, ctx.a.branch.id);
  assert.equal(audit.metadata.organizationId, ctx.a.org.id);
  assert.equal(audit.actorUserId, ctx.a.owner.id);
});

// ---------- the owner's side of the same feature ----------

/** A platform administrator, signed in the way the panel signs in. */
async function platformAdmin() {
  const email = `pa-${randomUUID().slice(0, 8)}@s.test`;
  const pw = 'Admin-Correct-Horse-17';
  await prisma.platformAdmin.create({ data: { email, displayName: 'Admin', passwordHash: await argon2.hash(pw), status: 'ACTIVE' } });
  const r = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-client-type': 'mobile' },
    body: JSON.stringify({ email, password: pw }),
  });
  assert.ok(r.ok, 'admin login ' + r.status);
  const token = (await r.json()).accessToken;
  return (method, p, body) =>
    fetch(API + p, {
      method,
      headers: { 'content-type': 'application/json', 'x-client-type': 'mobile', authorization: 'Bearer ' + token },
      body: body ? JSON.stringify(body) : undefined,
    });
}

test('the owner sees the accounts, confirms, resets and deletes one from the panel — and reads no visit', async () => {
  const p = phone();
  const atA = await book(ctx.a, p, 'منى حسن');
  await complete(atA.id);
  await register(p);
  const admin = await platformAdmin();
  // A clinic session is not an administrator.
  assert.equal((await call(ctx.a.ownerSession, 'GET', '/platform-admin/manage/patient-accounts')).status, 401);

  const list = await (await admin('GET', '/platform-admin/manage/patient-accounts')).json();
  const row = list.accounts.find((a) => a.phoneTail === p.slice(-3) && a.fullName === 'منى حسن');
  assert.ok(row, 'the account is listed');
  assert.ok(!row.phoneMasked.includes(p.slice(3, -3)), 'the number is masked, not printed');
  assert.equal(row.visits, 1);
  assert.equal(row.verified, false);
  assert.ok(!('visitsDetail' in row) && !('notes' in row), 'the panel row carries no visit and no note');

  assert.equal((await admin('POST', `/platform-admin/manage/patient-accounts/${row.id}/verify`)).status, 201);
  const afterVerify = await (await admin('GET', '/platform-admin/manage/patient-accounts?q=' + encodeURIComponent('منى'))).json();
  assert.equal(afterVerify.accounts.find((a) => a.id === row.id).verified, true);

  const reset = await admin('POST', `/platform-admin/manage/patient-accounts/${row.id}/reset-password`, { reason: 'نسيت كلمة المرور' });
  assert.equal(reset.status, 201);
  const temp = (await reset.json()).password;
  assert.equal((await post('/patient/login', { phone: p, password: temp })).status, 201);

  const undo = await admin('POST', `/platform-admin/manage/patient-accounts/${row.id}/unverify`, { reason: 'اتأكد بالغلط' });
  assert.equal(undo.status, 201);

  const gone = await admin('DELETE', `/platform-admin/manage/patient-accounts/${row.id}`, { reason: 'حساب مكرر' });
  assert.equal(gone.status, 200);
  assert.equal(await prisma.patientAccount.count({ where: { id: row.id } }), 0);
  // The clinic's record of the visit stays: deleting an account removes the way in, not the appointment.
  assert.equal(await prisma.booking.count({ where: { patientPhoneSnapshot: p } }), 1);
  // And it is in the audit log, with the reason the owner typed.
  const audit = await prisma.auditLog.findFirst({ where: { action: 'PATIENT_ACCOUNT_DELETED' }, orderBy: { createdAt: 'desc' } });
  assert.ok(audit && audit.reason === 'حساب مكرر');
});

test('opening an account refuses the shapes that would make one unsafe', async () => {
  const p = phone();
  const base = { fullName: 'منى حسن', phone: p, password: PATIENT_PW, consentAccepted: true };
  // No agreement, no account: health information is not collected on a silent checkbox.
  assert.equal((await post('/patient/register', { ...base, consentAccepted: false })).status, 400);
  // A number that is not a number, a name that is not a name, and the platform's own password rule.
  assert.equal((await post('/patient/register', { ...base, phone: 'abc' })).status, 400);
  assert.equal((await post('/patient/register', { ...base, fullName: 'م' })).status, 400);
  const weak = await post('/patient/register', { ...base, password: 'short' });
  assert.equal(weak.status, 400);
  assert.match((await weak.json()).message, /12/);
  // The same number as a staff account is refused here, because one number is one way in.
  const staffPhone = phone();
  await prisma.user.create({ data: { phone: staffPhone, displayName: 'موظف', passwordHash: await argon2.hash(PW), status: 'ACTIVE' } });
  assert.equal((await post('/patient/register', { ...base, phone: staffPhone })).status, 409);
  // And an account with no number at all is not a shape this endpoint accepts.
  assert.equal((await post('/patient/register', { ...base, phone: '' })).status, 400);
});

// The switches this file opened are put back, so the next file in the shard starts where a fresh install does.
after(restoreSwitches(prisma, ['PATIENT_ACCOUNT']));
