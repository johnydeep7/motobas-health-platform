// «الروشتة الإلكترونية»: the doctor writes it on a visit, the patient keeps it, and the old ones stay.
//
// The tests walk a real booking: a clinic with a doctor and a service, a patient who books over the public API, the
// visit completed, the doctor saving a prescription, and the patient reading it back. The refusals are tested as
// closely as the successes — a switch that is off, another doctor's visit, a visit that has not happened, and another
// patient's prescription id — because each one is a request a screen can send.
//
// The rule this file holds the code to: a prescription does not need a visit note. VISIT_LOG stays off through every
// test here, and the prescription still works.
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
const tag = `rx${randomUUID().slice(0, 6)}`;
const ctx = {};
const call = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });
const post = (p, body) => fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
const phone = () => '+2012' + String(Math.floor(Math.random() * 1e8)).padStart(8, '0');

/** The owner's switch, flipped the way the panel flips it: the tests read the row the product reads. */
const setSwitch = (key, on) =>
  prisma.featureSwitch.upsert({
    where: { key },
    create: { key, labelAr: key, descriptionAr: 'test', isEnabled: on },
    update: { isEnabled: on },
  });

/** A clinic on the top stage, so PRESCRIPTIONS (placed on YOURS) is open for it once the switch is on. */
async function clinic(name) {
  const org = await prisma.organization.create({
    data: { name, type: 'CLINIC', verificationStatus: 'VERIFIED', plan: 'TIER_2', planStageKey: 'YOURS' },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: ctx.villageId, name: `فرع ${name}`, addressLine: 'شارع' },
  });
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
  const doctorSession = await login(API, doctorUser.email);
  return { org, branch, doctorUser, doctorProfile, offering, doctorSession };
}

/** A real booking over the public API, the way a patient makes one, then the visit the clinic completed. */
async function completedVisit(clinicCtx, patientPhone, patientName = 'منى حسن') {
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
  assert.equal(r.status, 201);
  const booking = await r.json();
  await prisma.booking.update({
    where: { id: booking.id },
    data: { status: 'COMPLETED', confirmedStartAt: new Date(Date.now() - 3600_000) },
  });
  return booking;
}

/** A patient account on the number that booked, so the prescription can be read the way the app reads it. */
async function patientAccount(patientPhone) {
  const user = await prisma.user.create({
    data: {
      email: `${randomUUID().slice(0, 8)}@p.test`,
      displayName: 'مريض',
      passwordHash: await argon2.hash(PW),
      status: 'ACTIVE',
      phone: patientPhone,
    },
  });
  await prisma.patientAccount.create({
    data: {
      userId: user.id,
      phone: patientPhone,
      fullName: 'مريض تجربة',
      consentVersion: 'v1',
      consentTextAr: 'موافقة على إنشاء حساب المريض',
      consentedAt: new Date(),
    },
  });
  return login(API, patientPhone);
}

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  ctx.villageId = village.id;
  ctx.clinic = await clinic(`عيادة ${tag}`);
  // The note switch stays off for the whole file: a prescription must not need it.
  await setSwitch('VISIT_LOG', false);
});

after(async () => {
  await setSwitch('PRESCRIPTIONS', false);
  await prisma.$disconnect();
});

test('the switch is the door: closed means «not found», on both sides', async () => {
  await setSwitch('PRESCRIPTIONS', false);
  const patientPhone = phone();
  const booking = await completedVisit(ctx.clinic, patientPhone);
  const read = await call(ctx.clinic.doctorSession, 'GET', `/doctor-me/bookings/${booking.id}/prescription`);
  assert.equal(read.status, 404);
  assert.equal((await read.json()).code, 'PRESCRIPTIONS_CLOSED');
  const save = await call(ctx.clinic.doctorSession, 'PUT', `/doctor-me/bookings/${booking.id}/prescription`, {
    items: [{ nameAr: 'بنادول' }],
  });
  assert.equal(save.status, 404);
});

test('the doctor writes it, and the patient reads it back with the visit and the doctor named', async () => {
  await setSwitch('PRESCRIPTIONS', true);
  const patientPhone = phone();
  const booking = await completedVisit(ctx.clinic, patientPhone);
  const saved = await call(ctx.clinic.doctorSession, 'PUT', `/doctor-me/bookings/${booking.id}/prescription`, {
    diagnosisAr: 'التهاب حلق بكتيري',
    notesAr: 'مافيش مضاد حيوي قبل الأكل',
    items: [
      { nameAr: 'أوجمنتين ١ جم', doseAr: 'قرص كل ١٢ ساعة', durationAr: '٧ أيام' },
      { nameAr: 'بنادول', doseAr: 'قرص عند اللزوم', durationAr: '٣ أيام', instructionsAr: 'بعد الأكل' },
    ],
  });
  assert.equal(saved.status, 200, await saved.clone().text());
  const view = await saved.json();
  assert.equal(view.prescription.items.length, 2);
  assert.equal(view.prescription.diagnosis, 'التهاب حلق بكتيري');

  const patient = await patientAccount(patientPhone);
  const list = await call(patient, 'GET', '/patient/prescriptions');
  assert.equal(list.status, 200);
  const rows = await list.json();
  assert.equal(rows.length, 1);
  assert.equal(rows[0].diagnosis, 'التهاب حلق بكتيري');
  assert.equal(rows[0].doctorName, `د. عيادة ${tag}`);
  assert.equal(rows[0].items.length, 2);
  assert.equal(rows[0].items[0].dose, 'قرص كل ١٢ ساعة');
});

test('editing keeps the line the pharmacist marked: a kept medicine keeps its row', async () => {
  await setSwitch('PRESCRIPTIONS', true);
  const patientPhone = phone();
  const booking = await completedVisit(ctx.clinic, patientPhone);
  const first = await (
    await call(ctx.clinic.doctorSession, 'PUT', `/doctor-me/bookings/${booking.id}/prescription`, {
      items: [{ nameAr: 'بنادول' }, { nameAr: 'فيتامين د' }],
    })
  ).json();
  const keptId = first.prescription.items[0].id;
  // The pharmacist hands over the first medicine.
  await prisma.prescriptionItem.update({ where: { id: keptId }, data: { dispensedAt: new Date() } });
  const second = await (
    await call(ctx.clinic.doctorSession, 'PUT', `/doctor-me/bookings/${booking.id}/prescription`, {
      items: [{ nameAr: 'بنادول', doseAr: 'قرص مرتين' }],
    })
  ).json();
  assert.equal(second.prescription.items.length, 1);
  assert.equal(second.prescription.items[0].id, keptId, 'the row the pharmacist marked is the row that stayed');
  assert.equal(second.prescription.items[0].dispensed, true);
  assert.equal(second.prescription.items[0].dose, 'قرص مرتين');
});

test('only the doctor on the visit writes it, and only after the visit', async () => {
  await setSwitch('PRESCRIPTIONS', true);
  const other = await clinic(`عيادة تانية ${tag}`);
  const patientPhone = phone();
  const booking = await completedVisit(ctx.clinic, patientPhone);
  const stranger = await call(other.doctorSession, 'PUT', `/doctor-me/bookings/${booking.id}/prescription`, {
    items: [{ nameAr: 'بنادول' }],
  });
  assert.equal(stranger.status, 403);
  assert.equal((await stranger.json()).code, 'PRESCRIPTION_NOT_YOURS');

  const pending = await completedVisit(ctx.clinic, phone());
  await prisma.booking.update({ where: { id: pending.id }, data: { status: 'CONFIRMED' } });
  const early = await call(ctx.clinic.doctorSession, 'PUT', `/doctor-me/bookings/${pending.id}/prescription`, {
    items: [{ nameAr: 'بنادول' }],
  });
  assert.equal(early.status, 409);
  assert.equal((await early.json()).code, 'PRESCRIPTION_AFTER_VISIT');
});

test('another patient’s prescription id answers «not found», never «forbidden»', async () => {
  await setSwitch('PRESCRIPTIONS', true);
  const minePhone = phone();
  const mineBooking = await completedVisit(ctx.clinic, minePhone);
  const mine = await (
    await call(ctx.clinic.doctorSession, 'PUT', `/doctor-me/bookings/${mineBooking.id}/prescription`, { items: [{ nameAr: 'بنادول' }] })
  ).json();
  const otherPatient = await patientAccount(phone());
  const stolen = await call(otherPatient, 'GET', `/patient/prescriptions/${mine.prescription.id}`);
  assert.equal(stolen.status, 404);
  assert.equal((await stolen.json()).code, 'PRESCRIPTION_NOT_FOUND');
});

test('the app reads it with the booking’s own pair, and a wrong code is refused', async () => {
  await setSwitch('PRESCRIPTIONS', true);
  const booking = await completedVisit(ctx.clinic, phone());
  await call(ctx.clinic.doctorSession, 'PUT', `/doctor-me/bookings/${booking.id}/prescription`, {
    diagnosisAr: 'نزلة برد',
    items: [{ nameAr: 'بنادول', doseAr: 'قرص' }],
  });
  const read = await post('/bookings/manage/prescription', { publicReference: booking.publicReference, manageToken: booking.manageToken });
  assert.equal(read.status, 201, await read.clone().text());
  const view = (await read.json()).prescription;
  assert.equal(view.diagnosis, 'نزلة برد');
  assert.equal(view.items.length, 1);

  const wrong = await post('/bookings/manage/prescription', { publicReference: booking.publicReference, manageToken: 'x'.repeat(40) });
  assert.equal(wrong.status, 401);
  assert.equal((await wrong.json()).code, 'BOOKING_MANAGE_CREDENTIALS_INVALID');

  // A visit with no prescription yet answers «nothing», not an error: the card shows no prescription line.
  const empty = await completedVisit(ctx.clinic, phone());
  const none = await post('/bookings/manage/prescription', { publicReference: empty.publicReference, manageToken: empty.manageToken });
  assert.equal(none.status, 201);
  assert.equal((await none.json()).prescription, null);
});
