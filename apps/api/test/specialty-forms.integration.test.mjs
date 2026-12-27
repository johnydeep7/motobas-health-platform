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

test('the owner writes the sections and the fields of a specialty', async () => {
  const section = await admin('POST', `/platform-admin/manage/specialty-forms/${ctx.form.id}/sections`, { titleAr: 'القياسات' });
  assert.equal(section.status, 201);
  const sec = await section.json();

  const weight = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${sec.id}/fields`, {
    labelAr: 'الوزن',
    type: 'NUMBER',
    unitAr: 'كجم',
  });
  assert.equal(weight.status, 201);
  ctx.weight = await weight.json();
  assert.equal(ctx.weight.fieldKey.startsWith('f'), true);

  const lmp = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${sec.id}/fields`, {
    labelAr: 'آخر دورة',
    type: 'DATE',
  });
  assert.equal(lmp.status, 201);
  ctx.section = sec;
  ctx.lmpField = await lmp.json();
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

test('a form can start from a ready template, and its field keys are unique in the whole form', async () => {
  const other = await prisma.specialty.create({ data: { key: `dental-${tag}`, nameAr: `أسنان ${tag}`, kind: 'SPECIALITY' } });
  const r = await admin('POST', '/platform-admin/manage/specialty-forms/from-template', { specialtyId: other.id, templateKey: 'dental' });
  assert.equal(r.status, 201);
  const form = await r.json();
  assert.equal(form.isEnabled, false, 'a template starts closed');
  assert.equal(form.sections.length, 2);
  const keys = form.sections.flatMap((section) => section.fields.map((f) => f.fieldKey));
  assert.equal(new Set(keys).size, keys.length, 'two sections that both start at «f1» would overwrite each other');
  assert.ok(keys.includes('f1-1') && keys.includes('f2-1'));
  const again = await admin('POST', '/platform-admin/manage/specialty-forms/from-template', {
    specialtyId: other.id,
    templateKey: 'dental',
  });
  assert.equal(again.status, 409, 'one form per specialty');
  const unknown = await admin('POST', '/platform-admin/manage/specialty-forms/from-template', {
    specialtyId: other.id,
    templateKey: 'not-a-template',
  });
  assert.equal(unknown.status, 404, 'a template name the code does not know is not a template');
});

test('sections and fields are renamed, hidden, reordered and deleted from the panel', async () => {
  const second = await admin('POST', `/platform-admin/manage/specialty-forms/${ctx.form.id}/sections`, { titleAr: 'الخطة' });
  const plan = await second.json();
  const renamed = await admin('PATCH', `/platform-admin/manage/specialty-forms/sections/${plan.id}`, { titleAr: 'خطة العلاج' });
  assert.equal((await renamed.json()).titleAr, 'خطة العلاج');
  const hidden = await admin('PATCH', `/platform-admin/manage/specialty-forms/sections/${plan.id}`, { isActive: false });
  assert.equal((await hidden.json()).isActive, false);

  const order = await admin('POST', `/platform-admin/manage/specialty-forms/${ctx.form.id}/sections/reorder`, {
    ids: [plan.id, ctx.section.id],
  });
  assert.equal(order.status, 201);

  const select = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${plan.id}/fields`, {
    labelAr: 'نوع الزيارة',
    type: 'SELECT',
    options: ['أولى', 'متابعة'],
  });
  assert.equal(select.status, 201);
  const selectField = await select.json();
  assert.deepEqual(selectField.options, ['أولى', 'متابعة']);

  const noChoices = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${plan.id}/fields`, {
    labelAr: 'حقل بلا اختيارات',
    type: 'SELECT',
  });
  assert.equal(noChoices.status, 400, 'a list with nothing in it is refused');

  const edited = await admin('PATCH', `/platform-admin/manage/specialty-forms/fields/${selectField.id}`, {
    labelAr: 'نوع الحضور',
    unitAr: '',
    options: ['أولى', 'متابعة', 'استشارة'],
  });
  assert.equal(edited.status, 200);
  const editedField = await edited.json();
  assert.equal(editedField.labelAr, 'نوع الحضور');
  assert.equal(editedField.options.length, 3);

  const wrongName = await admin('DELETE', `/platform-admin/manage/specialty-forms/fields/${selectField.id}`, {
    reason: 'تجربة حذف حقل',
    confirmName: 'اسم غلط',
  });
  assert.equal(wrongName.status, 400);
  const removedField = await admin('DELETE', `/platform-admin/manage/specialty-forms/fields/${selectField.id}`, {
    reason: 'تجربة حذف حقل',
    confirmName: 'نوع الحضور',
  });
  assert.equal(removedField.status, 200);

  const removedSection = await admin('DELETE', `/platform-admin/manage/specialty-forms/sections/${plan.id}`, {
    reason: 'تجربة حذف قسم',
    confirmName: 'خطة العلاج',
  });
  assert.equal(removedSection.status, 200);
});

test('a visit with no answers yet reads back as nothing, not as an empty object', async () => {
  const r = await asDoctor('GET', `/me/doctor/bookings/${ctx.ahead.id}/visit-form`);
  assert.equal(r.status, 200);
  // Nest answers a nil result with an empty 200 body, so «nothing written» arrives as an empty body, never as `{}`.
  assert.equal((await r.text()).trim(), '');
});

test('the panel lists the form it just wrote, and says the master switch is on', async () => {
  await switchTo(true);
  const body = await (await admin('GET', '/platform-admin/manage/specialty-forms')).json();
  assert.equal(body.masterOn, true);
  const row = body.items.find((i) => i.specialtyId === ctx.children.id);
  assert.ok(row.form, 'the form is on the list');
  assert.ok(row.form.sections.length >= 1);
  await switchTo(false);
});

test('a form, a section, a field or an order the panel does not have is not found', async () => {
  const gone = randomUUID();
  const del = { reason: 'اختبار مسار مش موجود', confirmName: 'أي اسم' };
  assert.equal((await admin('DELETE', `/platform-admin/manage/specialty-forms/${gone}`, del)).status, 404);
  assert.equal((await admin('PATCH', `/platform-admin/manage/specialty-forms/sections/${gone}`, { titleAr: 'قسم مش موجود' })).status, 404);
  assert.equal((await admin('DELETE', `/platform-admin/manage/specialty-forms/sections/${gone}`, del)).status, 404);
  assert.equal((await admin('PATCH', `/platform-admin/manage/specialty-forms/fields/${gone}`, { labelAr: 'حقل مش موجود' })).status, 404);
  assert.equal((await admin('DELETE', `/platform-admin/manage/specialty-forms/fields/${gone}`, del)).status, 404);

  const straySection = await admin('POST', `/platform-admin/manage/specialty-forms/${ctx.form.id}/sections/reorder`, {
    ids: [gone],
  });
  assert.equal(straySection.status, 404, 'a section id that is not in this form cannot be put in its order');
  assert.equal((await straySection.json()).code, 'SPECIALTY_FORM_SECTION_GONE');

  const strayField = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${ctx.section.id}/fields/reorder`, {
    ids: [gone],
  });
  assert.equal(strayField.status, 404, 'a field id that is not in this section cannot be put in its order');
  assert.equal((await strayField.json()).code, 'SPECIALTY_FORM_FIELD_GONE');
});

test('a required field is not skipped, and a closed form takes no answers', async () => {
  // The test before this one closes the master switch on purpose; a visit takes answers only with both switches on.
  await switchTo(true);
  const made = await admin('POST', `/platform-admin/manage/specialty-forms/sections/${ctx.section.id}/fields`, {
    labelAr: 'ملاحظة الطبيب',
    type: 'TEXT',
    isRequired: true,
  });
  assert.equal(made.status, 201);
  ctx.required = await made.json();

  const skipped = await asDoctor('PUT', `/me/doctor/bookings/${ctx.done.id}/visit-form`, {
    answers: { [ctx.weight.fieldKey]: 13 },
  });
  assert.equal(skipped.status, 400, 'a visit with a required field left empty is not written');
  assert.equal((await skipped.json()).code, 'SPECIALTY_FORM_REQUIRED');

  const filled = await asDoctor('PUT', `/me/doctor/bookings/${ctx.done.id}/visit-form`, {
    answers: { [ctx.weight.fieldKey]: 13, [ctx.required.fieldKey]: 'متابعة بعد أسبوع' },
  });
  assert.equal(filled.status, 200);

  const closed = await admin('PATCH', `/platform-admin/manage/specialty-forms/${ctx.form.id}`, {
    isEnabled: false,
    reason: 'اختبار الإغلاق',
  });
  assert.equal(closed.status, 200);
  const refused = await asDoctor('PUT', `/me/doctor/bookings/${ctx.done.id}/visit-form`, {
    answers: { [ctx.required.fieldKey]: 'متابعة بعد أسبوع' },
  });
  assert.equal(refused.status, 404, 'a closed specialty form takes no answers even on a finished visit');
  assert.equal((await refused.json()).code, 'SPECIALTY_FORM_OFF');
  await admin('PATCH', `/platform-admin/manage/specialty-forms/${ctx.form.id}`, { isEnabled: true });
});

test('an answer that does not fit its field is refused with that field own name', async () => {
  await switchTo(true);
  const add = async (body) =>
    (await admin('POST', `/platform-admin/manage/specialty-forms/sections/${ctx.section.id}/fields`, body)).json();
  const bool = await add({ labelAr: 'حالة الوعي', type: 'BOOLEAN' });
  const date = await add({ labelAr: 'تاريخ الدخول', type: 'DATE' });
  const select = await add({ labelAr: 'نوع الحضور', type: 'SELECT', options: ['أولى', 'متابعة'] });
  const teeth = await add({ labelAr: 'خريطة الأسنان', type: 'TOOTH_MAP', options: ['سليم', 'تسوس'] });

  const put = (answers) =>
    asDoctor('PUT', `/me/doctor/bookings/${ctx.done.id}/visit-form`, {
      answers: { [ctx.required.fieldKey]: 'متابعة بعد أسبوع', ...answers },
    });

  const notYesNo = await put({ [bool.fieldKey]: 'يمكن' });
  assert.equal(notYesNo.status, 400);
  assert.match((await notYesNo.json()).message, /حالة الوعي/);

  const notDate = await put({ [date.fieldKey]: '01/02/2026' });
  assert.equal(notDate.status, 400);
  assert.match((await notDate.json()).message, /تاريخ الدخول/);

  const notOnList = await put({ [select.fieldKey]: 'ثالثة' });
  assert.equal(notOnList.status, 400);
  assert.match((await notOnList.json()).message, /نوع الحضور/);

  const notAState = await put({ [teeth.fieldKey]: { 11: 'مكسور' } });
  assert.equal(notAState.status, 400);
  assert.match((await notAState.json()).message, /خريطة الأسنان/);

  const good = await put({
    [bool.fieldKey]: true,
    [date.fieldKey]: '2026-02-01',
    [select.fieldKey]: 'متابعة',
    [teeth.fieldKey]: { 11: 'تسوس' },
  });
  assert.equal(good.status, 200, JSON.stringify(await good.clone().json()));
  const saved = await good.json();
  assert.equal(saved.answers[bool.fieldKey], true);
  assert.deepEqual(saved.answers[teeth.fieldKey], { 11: 'تسوس' });
});

test('a form stops at forty sections, and the forty-first is refused', async () => {
  const list = await (await admin('GET', '/platform-admin/manage/specialty-forms')).json();
  const row = list.items.find((i) => i.specialtyId === ctx.children.id);
  let count = row.form.sections.length;
  while (count < 40) {
    const made = await admin('POST', `/platform-admin/manage/specialty-forms/${ctx.form.id}/sections`, {
      titleAr: `قسم ${count + 1}`,
    });
    assert.equal(made.status, 201);
    count += 1;
  }
  const tooMany = await admin('POST', `/platform-admin/manage/specialty-forms/${ctx.form.id}/sections`, {
    titleAr: 'قسم واحد زيادة',
  });
  assert.equal(tooMany.status, 400);
  assert.equal((await tooMany.json()).code, 'SPECIALTY_FORM_TOO_MANY_SECTIONS');
});
