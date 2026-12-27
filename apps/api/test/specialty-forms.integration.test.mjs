// «نماذج التخصصات»: the owner's forms, the two switches that open them, and the doctor's answers on a real visit.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { createHash, randomUUID } from 'node:crypto';
import * as argon2 from 'argon2';
import { login, TEST_PASSWORD as PW } from './helpers/auth.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const ADMIN_PW = 'Admin-Horse-42';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `sf${randomUUID().slice(0, 6)}`;
const ctx = {};
const J = { 'content-type': 'application/json', origin: ORIGIN };

const admin = (method, p, body) =>
  fetch(API + p, {
    method,
    headers: { ...J, 'x-client-type': 'mobile', authorization: 'Bearer ' + ctx.adminToken },
    body: body ? JSON.stringify(body) : undefined,
  });
const asDoctor = (method, p, body) =>
  fetch(API + p, {
    method,
    headers: { ...J, cookie: ctx.doctorSession.cookie, 'x-csrf-token': ctx.doctorSession.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });

const switchTo = (enabled) =>
  prisma.featureSwitch.upsert({
    where: { key: 'SPECIALTY_VISIT_FORMS' },
    create: { key: 'SPECIALTY_VISIT_FORMS', labelAr: 'نماذج التخصصات', descriptionAr: 'اختبار', isEnabled: enabled },
    update: { isEnabled: enabled },
  });

async function makeBooking(status) {
  return prisma.booking.create({
    data: {
      publicReference: `${tag}${Math.random().toString(36).slice(2, 6)}`.slice(0, 20).toUpperCase(),
      patientNameSnapshot: 'مريض اختبار',
      patientPhoneSnapshot: `0100000${Math.floor(Math.random() * 9000 + 1000)}`,
      branchId: ctx.branch.id,
      branchServiceId: ctx.service.id,
      doctorId: ctx.doctor.id,
      status,
      mode: 'REQUEST',
      idempotencyKey: randomUUID(),
      manageTokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
      manageTokenExpiresAt: new Date(Date.now() + 86_400_000),
      confirmedStartAt: new Date(Date.now() - 3_600_000),
      confirmedEndAt: new Date(Date.now() - 1_800_000),
    },
  });
}

before(async () => {
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN } }));
  await prisma.platformAdmin.create({
    data: { email: `${tag}@admin.test`, displayName: 'A', passwordHash: await argon2.hash(ADMIN_PW), status: 'ACTIVE' },
  });
  const lr = await fetch(API + '/platform-admin/login', {
    method: 'POST',
    headers: { ...J, 'x-client-type': 'mobile' },
    body: JSON.stringify({ email: `${tag}@admin.test`, password: ADMIN_PW }),
  });
  assert.ok(lr.ok, 'admin login ' + lr.status);
  ctx.adminToken = (await lr.json()).accessToken;

  ctx.children = await prisma.specialty.create({ data: { key: `children-${tag}`, nameAr: `أطفال ${tag}`, kind: 'SPECIALITY' } });
  ctx.labs = await prisma.specialty.create({ data: { key: `labs-${tag}`, nameAr: `معامل ${tag}`, kind: 'PLACE_TYPE' } });

  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const org = await prisma.organization.create({ data: { name: `عيادة ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع' },
  });
  const ms = await prisma.medicalService.create({ data: { nameAr: `كشف ${tag}`, category: 'CONSULTATION' } });
  const service = await prisma.branchService.create({ data: { branchId: branch.id, medicalServiceId: ms.id, bookingMode: 'REQUEST' } });

  const doctorUser = await prisma.user.create({
    data: { email: `doc-${tag}@t.test`, displayName: 'دكتور', passwordHash: await argon2.hash(PW), status: 'ACTIVE' },
  });
  const doctor = await prisma.doctorProfile.create({
    data: { fullName: 'د. اختبار', verification: 'VERIFIED', userId: doctorUser.id },
  });
  await prisma.doctorSpecialty.create({ data: { doctorId: doctor.id, specialtyId: ctx.children.id } });

  Object.assign(ctx, { branch, service, doctor });
  ctx.doctorSession = await login(API, doctorUser.email);
  ctx.done = await makeBooking('COMPLETED');
  ctx.ahead = await makeBooking('CONFIRMED');
});

after(async () => {
  await switchTo(false);
  await prisma.$disconnect();
});

test("the forms screen is the owner's: no admin, no answer", async () => {
  assert.equal((await fetch(API + '/platform-admin/manage/specialty-forms')).status, 401);
});

test('the list carries doctor specialties only, and never a place type', async () => {
  const r = await admin('GET', '/platform-admin/manage/specialty-forms');
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.ok(Array.isArray(body.items));
  assert.ok(body.items.some((i) => i.specialtyId === ctx.children.id));
  assert.ok(!body.items.some((i) => i.specialtyId === ctx.labs.id), 'a lab is not a doctor specialty');
  assert.ok(body.templates.length >= 15, 'the ready templates are listed');
  assert.equal(body.masterOn, false, 'the master switch starts closed');
});

test('a place type is refused at the door, and one form per specialty', async () => {
  const bad = await admin('POST', '/platform-admin/manage/specialty-forms', { specialtyId: ctx.labs.id });
  assert.equal(bad.status, 400);
  const ok = await admin('POST', '/platform-admin/manage/specialty-forms', { specialtyId: ctx.children.id });
  assert.equal(ok.status, 201);
  ctx.form = await ok.json();
  assert.equal(ctx.form.isEnabled, false, 'a new form starts closed');
  const twice = await admin('POST', '/platform-admin/manage/specialty-forms', { specialtyId: ctx.children.id });
  assert.equal(twice.status, 409);
});

test('the owner writes sections and fields, including one worked out from another field', async () => {
  const section = await admin('POST', `/platform-admin/manage/specialty-forms/${ctx.form.id}/sections`, { titleAr: 'القياسات' });
  assert.equal(section.status, 201);
  const sec = await section.json();
  assert.ok(sec.sectionKey, 'every section gets a key for the answers it holds');

  const weight = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${sec.id}/fields`, {
    labelAr: 'الوزن',
    type: 'NUMBER',
    unitAr: 'كجم',
  });
  assert.equal(weight.status, 201);
  ctx.weight = await weight.json();
  assert.equal(ctx.weight.fieldKey.startsWith('f'), true);

  const noRule = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${sec.id}/fields`, {
    labelAr: 'عمر الحمل',
    type: 'DERIVED',
  });
  assert.equal(noRule.status, 400, 'a derived field without a rule is refused');

  const lmp = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${sec.id}/fields`, {
    labelAr: 'آخر دورة',
    type: 'DATE',
  });
  const lmpField = await lmp.json();
  const derived = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${sec.id}/fields`, {
    labelAr: 'موعد الولادة',
    type: 'DERIVED',
    ruleKey: 'EDD_FROM_LMP',
    sourceFieldKey: lmpField.fieldKey,
  });
  assert.equal(derived.status, 201);
  const derivedField = await derived.json();
  assert.equal(derivedField.ruleKey, 'EDD_FROM_LMP');
  ctx.section = sec;
  ctx.lmpField = lmpField;
});

test('a hidden field is hidden, and the order is written in one call', async () => {
  const hide = await admin('PATCH', `/platform-admin/manage/specialty-forms/fields/${ctx.weight.id}`, { isActive: false });
  assert.equal(hide.status, 200);
  assert.equal((await hide.json()).isActive, false);
  const show = await admin('PATCH', `/platform-admin/manage/specialty-forms/fields/${ctx.weight.id}`, { isActive: true });
  assert.equal((await show.json()).isActive, true);
  const order = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${ctx.section.id}/fields/reorder`, {
    ids: [ctx.weight.id, ctx.lmpField.id],
  });
  assert.equal(order.status, 201);
});

test('the master switch closed means the doctor has no form at all', async () => {
  await admin('PATCH', `/platform-admin/manage/specialty-forms/${ctx.form.id}`, { isEnabled: true });
  await switchTo(false);
  const r = await asDoctor('GET', '/me/doctor/visit-form');
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.open, false);
  assert.deepEqual(body.sections, []);
});

test("with both switches on, the doctor sees his specialty's form", async () => {
  await switchTo(true);
  const r = await asDoctor('GET', '/me/doctor/visit-form');
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.equal(body.open, true);
  assert.equal(body.specialty.id, ctx.children.id);
  assert.equal(body.sections.length, 1);
  assert.ok(body.sections[0].fields.some((f) => f.labelAr === 'الوزن'));
});

test('closing the specialty keeps the master open and still shows nothing', async () => {
  await admin('PATCH', `/platform-admin/manage/specialty-forms/${ctx.form.id}`, { isEnabled: false });
  const body = await (await asDoctor('GET', '/me/doctor/visit-form')).json();
  assert.equal(body.open, false);
  await admin('PATCH', `/platform-admin/manage/specialty-forms/${ctx.form.id}`, { isEnabled: true });
});

test('a visit takes answers, drops what is worked out, and hands them back', async () => {
  const r = await asDoctor('PUT', `/me/doctor/bookings/${ctx.done.id}/visit-form`, {
    answers: { [ctx.weight.fieldKey]: 12.5, [ctx.lmpField.fieldKey]: '2026-01-01', notAField: 'x' },
  });
  assert.equal(r.status, 200, JSON.stringify(await r.clone().json()));
  const saved = await r.json();
  assert.equal(saved.answers[ctx.weight.fieldKey], 12.5);
  assert.equal(saved.answers.notAField, undefined, 'an unknown key is not stored');
  const read = await (await asDoctor('GET', `/me/doctor/bookings/${ctx.done.id}/visit-form`)).json();
  assert.equal(read[ctx.weight.fieldKey], 12.5);
});

test("a number that is not a number is refused with the field's own name", async () => {
  const r = await asDoctor('PUT', `/me/doctor/bookings/${ctx.done.id}/visit-form`, {
    answers: { [ctx.weight.fieldKey]: 'كتير' },
  });
  assert.equal(r.status, 400);
  assert.match((await r.json()).message, /الوزن/);
});

test('a visit that has not happened yet, and one that is not his, take no answers', async () => {
  const notYet = await asDoctor('PUT', `/me/doctor/bookings/${ctx.ahead.id}/visit-form`, { answers: {} });
  assert.equal(notYet.status, 409);
  const missing = await asDoctor('PUT', `/me/doctor/bookings/${randomUUID()}/visit-form`, { answers: {} });
  assert.equal(missing.status, 404);
});

test('a repeating section stores a list of rows', async () => {
  const section = await admin('POST', `/platform-admin/manage/specialty-forms/${ctx.form.id}/sections`, { titleAr: 'زيارات المتابعة' });
  const sec = await section.json();
  await admin('PATCH', `/platform-admin/manage/specialty-forms/sections/${sec.id}`, { isRepeatable: true });
  const date = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${sec.id}/fields`, {
    labelAr: 'التاريخ',
    type: 'DATE',
  });
  const dateField = await date.json();
  const r = await asDoctor('PUT', `/me/doctor/bookings/${ctx.done.id}/visit-form`, {
    answers: { [sec.sectionKey]: [{ [dateField.fieldKey]: '2026-02-01' }, { [dateField.fieldKey]: '2026-03-01' }] },
  });
  assert.equal(r.status, 200);
  const saved = await r.json();
  assert.equal(Array.isArray(saved.answers[sec.sectionKey]), true);
  assert.equal(saved.answers[sec.sectionKey].length, 2);
  const wrong = await asDoctor('PUT', `/me/doctor/bookings/${ctx.done.id}/visit-form`, { answers: { [sec.sectionKey]: 'سطر' } });
  assert.equal(wrong.status, 400);
});

test('deleting a form asks for its name, and keeps the answers already written', async () => {
  const wrong = await admin('DELETE', `/platform-admin/manage/specialty-forms/${ctx.form.id}`, {
    reason: 'تجربة حذف',
    confirmName: 'اسم غلط',
  });
  assert.equal(wrong.status, 400);
  const ok = await admin('DELETE', `/platform-admin/manage/specialty-forms/${ctx.form.id}`, {
    reason: 'تجربة حذف',
    confirmName: `أطفال ${tag}`,
  });
  assert.equal(ok.status, 200);
  const body = await ok.json();
  assert.ok(body.withAnswers >= 1, 'the answer says how many visits kept their answers');
  const entry = await prisma.visitFormEntry.findUnique({ where: { bookingId: ctx.done.id } });
  assert.ok(entry, 'the visit keeps its answers after the form is gone');
  assert.equal(entry.formId, null, 'and loses only its link to the deleted form');
  const after = await (await asDoctor('GET', '/me/doctor/visit-form')).json();
  assert.equal(after.open, false, 'with the form gone the doctor has no screen');
});
