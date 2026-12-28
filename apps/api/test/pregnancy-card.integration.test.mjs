// «كارت الحمل»: the two shapes a women's-health visit needs — a section that repeats and a field worked out from
// another — on a real API and a real database.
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
const tag = `pc${randomUUID().slice(0, 6)}`;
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

  ctx.specialty = await prisma.specialty.create({ data: { key: `obgyn-${tag}`, nameAr: `نساء ${tag}`, kind: 'SPECIALITY' } });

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
    data: { email: `doc-${tag}@t.test`, displayName: 'دكتورة', passwordHash: await argon2.hash(PW), status: 'ACTIVE' },
  });
  const doctor = await prisma.doctorProfile.create({ data: { fullName: 'د. اختبار', verification: 'VERIFIED', userId: doctorUser.id } });
  await prisma.doctorSpecialty.create({ data: { doctorId: doctor.id, specialtyId: ctx.specialty.id } });
  ctx.doctor = doctor;
  ctx.doctorSession = await login(API, doctorUser.email);

  ctx.booking = await prisma.booking.create({
    data: {
      publicReference: `${tag}${Math.random().toString(36).slice(2, 6)}`.slice(0, 20).toUpperCase(),
      patientNameSnapshot: 'مريضة اختبار',
      patientPhoneSnapshot: '01000001234',
      branchId: branch.id,
      branchServiceId: service.id,
      doctorId: doctor.id,
      status: 'COMPLETED',
      mode: 'REQUEST',
      idempotencyKey: randomUUID(),
      manageTokenHash: createHash('sha256').update(randomUUID()).digest('hex'),
      manageTokenExpiresAt: new Date(Date.now() + 86_400_000),
      confirmedStartAt: new Date(Date.now() - 3_600_000),
      confirmedEndAt: new Date(Date.now() - 1_800_000),
    },
  });

  const form = await admin('POST', '/platform-admin/manage/specialty-forms', { specialtyId: ctx.specialty.id });
  ctx.form = await form.json();
  await admin('PATCH', `/platform-admin/manage/specialty-forms/${ctx.form.id}`, { isEnabled: true });
  await switchTo(true);
});

after(async () => {
  await switchTo(false);
  await prisma.$disconnect();
});

test('a section carries a key of its own and can be made to repeat', async () => {
  const created = await admin('POST', `/platform-admin/manage/specialty-forms/${ctx.form.id}/sections`, { titleAr: 'زيارات الحمل' });
  assert.equal(created.status, 201);
  const section = await created.json();
  assert.ok(section.sectionKey, 'every section gets a key, so its rows have somewhere to live');
  assert.equal(section.isRepeatable, false, 'a section starts as one set of answers');
  const repeated = await admin('PATCH', `/platform-admin/manage/specialty-forms/sections/${section.id}`, { isRepeatable: true });
  assert.equal(repeated.status, 200);
  const after = await repeated.json();
  assert.equal(after.isRepeatable, true);
  assert.equal(after.sectionKey, section.sectionKey, 'and keeps the key it was given');
  ctx.visits = after;
});

test('a worked-out field names its rule and the field it reads, and both are checked', async () => {
  const created = await admin('POST', `/platform-admin/manage/specialty-forms/${ctx.form.id}/sections`, { titleAr: 'المتابعة' });
  ctx.followUp = await created.json();
  const lmp = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${ctx.followUp.id}/fields`, {
    labelAr: 'آخر دورة',
    type: 'DATE',
  });
  ctx.lmp = await lmp.json();

  const noRule = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${ctx.followUp.id}/fields`, {
    labelAr: 'موعد الولادة',
    type: 'DERIVED',
  });
  assert.equal(noRule.status, 400, 'a derived field without a rule is refused');

  const badSource = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${ctx.followUp.id}/fields`, {
    labelAr: 'موعد الولادة',
    type: 'DERIVED',
    ruleKey: 'EDD_FROM_LMP',
    sourceFieldKey: 'f9-9',
  });
  assert.equal(badSource.status, 400, 'a source that is not a field of the same section is refused');

  const ok = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${ctx.followUp.id}/fields`, {
    labelAr: 'موعد الولادة المتوقع',
    type: 'DERIVED',
    ruleKey: 'EDD_FROM_LMP',
    sourceFieldKey: ctx.lmp.fieldKey,
  });
  assert.equal(ok.status, 201);
  const field = await ok.json();
  assert.equal(field.ruleKey, 'EDD_FROM_LMP');
  assert.equal(field.sourceFieldKey, ctx.lmp.fieldKey);
  ctx.edd = field;
});

test('the doctor sees the repeating section and the worked-out field as the owner wrote them', async () => {
  const body = await (await asDoctor('GET', '/me/doctor/visit-form')).json();
  assert.equal(body.open, true);
  const section = body.sections.find((s) => s.titleAr === 'زيارات الحمل');
  assert.ok(section, 'the section is on the screen');
  assert.equal(section.isRepeatable, true);
  assert.ok(section.sectionKey);
  const followUp = body.sections.find((s) => s.titleAr === 'المتابعة');
  const derived = followUp.fields.find((f) => f.labelAr === 'موعد الولادة المتوقع');
  assert.equal(derived.type, 'DERIVED');
  assert.equal(derived.ruleKey, 'EDD_FROM_LMP');
});

test('a repeating section stores a list of rows under its own key', async () => {
  // The rows carry this section's own fields: a row keyed by another section's field has nothing to store.
  const date = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${ctx.visits.id}/fields`, {
    labelAr: 'تاريخ الزيارة',
    type: 'DATE',
  });
  assert.equal(date.status, 201);
  ctx.visitDate = await date.json();
  const weight = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${ctx.visits.id}/fields`, {
    labelAr: 'الوزن',
    type: 'NUMBER',
    unitAr: 'كجم',
  });
  assert.equal(weight.status, 201);
  ctx.rowWeight = await weight.json();

  const r = await asDoctor('PUT', `/me/doctor/bookings/${ctx.booking.id}/visit-form`, {
    answers: {
      [ctx.visits.sectionKey]: [
        { [ctx.visitDate.fieldKey]: '2026-03-01', [ctx.rowWeight.fieldKey]: 62 },
        { [ctx.visitDate.fieldKey]: '2026-04-01', [ctx.rowWeight.fieldKey]: 64.5 },
      ],
    },
  });
  assert.equal(r.status, 200, JSON.stringify(await r.clone().json()));
  const saved = await r.json();
  assert.equal(Array.isArray(saved.answers[ctx.visits.sectionKey]), true);
  assert.equal(saved.answers[ctx.visits.sectionKey].length, 2);
  assert.equal(saved.answers[ctx.visits.sectionKey][1][ctx.visitDate.fieldKey], '2026-04-01');
  assert.equal(saved.answers[ctx.visits.sectionKey][0][ctx.rowWeight.fieldKey], 62, 'a row keeps its own number');
});

test('a row that is not an object, and a value the shape cannot hold, are both refused', async () => {
  const notRows = await asDoctor('PUT', `/me/doctor/bookings/${ctx.booking.id}/visit-form`, {
    answers: { [ctx.visits.sectionKey]: 'سطر' },
  });
  assert.equal(notRows.status, 400);

  const badValue = await asDoctor('PUT', `/me/doctor/bookings/${ctx.booking.id}/visit-form`, {
    answers: { [ctx.visits.sectionKey]: [{ [ctx.visitDate.fieldKey]: '01/01/2026' }] },
  });
  assert.equal(badValue.status, 400, 'a date that is not YYYY-MM-DD is refused inside a row too');
});

test('the worked-out field is never stored, even when the screen sends one', async () => {
  const r = await asDoctor('PUT', `/me/doctor/bookings/${ctx.booking.id}/visit-form`, {
    answers: { [ctx.edd.fieldKey]: '2026-10-08', [ctx.lmp.fieldKey]: '2026-01-01' },
  });
  assert.equal(r.status, 200);
  const saved = await r.json();
  assert.equal(saved.answers[ctx.edd.fieldKey], undefined, 'a computed value belongs to the screen, not the record');
  assert.equal(saved.answers[ctx.lmp.fieldKey], '2026-01-01');
});

test('clearing the rows clears the list, and the visit keeps what the other fields hold', async () => {
  const r = await asDoctor('PUT', `/me/doctor/bookings/${ctx.booking.id}/visit-form`, {
    answers: { [ctx.visits.sectionKey]: [] },
  });
  assert.equal(r.status, 200);
  const saved = await r.json();
  assert.equal(saved.answers[ctx.visits.sectionKey], undefined, 'an empty list is no list');
  assert.equal(saved.answers[ctx.lmp.fieldKey], '2026-01-01', 'the other answers are untouched');
});
