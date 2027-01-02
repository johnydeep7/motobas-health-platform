import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import * as argon2 from 'argon2';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { startApi } from './helpers/server.mjs';

const prisma = new PrismaClient({ adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL })) });
const tag = randomUUID().slice(0, 8);
const password = 'Example-Test-Correct-Password-77';
const headers = { 'content-type': 'application/json', 'x-client-type': 'mobile' };
const bytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAADAAAAAwCAIAAADYYG7QAAAAUUlEQVR4nO3OMQ0AAAgEsBGM4hUnBP3SWNJkxjP3YyOwM9gZ7Ax2BjuDncHOYGewM9gZ7Ax2BjuDncHOYGewM9gZ7Ax2BjuDncHOYBfPZgIfZslF2AAAAABJRU5ErkJggg==',
  'base64',
);
const ctx = {};
let api;
const call = (path, method = 'GET', body, token) =>
  fetch(api + path, {
    method,
    headers: { ...headers, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
async function success(response) {
  if (!response.ok) assert.fail(`${response.status}: ${await response.text()}`);
  return response.json();
}
const admin = () => `/platform-admin/manage/doctors/${ctx.doctor.id}`;
const patient = () => `/directory/doctors/${ctx.doctor.id}`;

before(async () => {
  ({ api } = await startApi({ env: { PUBLIC_DIRECTORY_ENABLED: 'true' } }));
  const passwordHash = await argon2.hash(password);
  const platformAdmin = await prisma.platformAdmin.create({
    data: { email: `admin-${tag}@test.invalid`, displayName: 'Fixture admin', passwordHash, status: 'ACTIVE' },
  });
  ctx.token = (await success(await call('/platform-admin/login', 'POST', { email: platformAdmin.email, password }))).accessToken;
  const gov = await prisma.governorate.create({ data: { nameAr: `محافظة ${tag}` } });
  const district = await prisma.district.create({ data: { governorateId: gov.id, nameAr: 'مطوبس' } });
  const village = await prisma.village.create({ data: { districtId: district.id, nameAr: 'مطوبس' } });
  ctx.village = village;
  const org = await prisma.organization.create({ data: { name: 'عيادة الاختبار', type: 'CLINIC', verificationStatus: 'VERIFIED' } });
  const branch = await prisma.branch.create({
    data: { organizationId: org.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع المركز' },
  });
  ctx.branch = branch;
  ctx.place = await prisma.directoryListing.create({
    data: {
      key: `doctor-profile-${tag}`,
      kind: 'CLINIC',
      nameAr: org.name,
      specialtyAr: 'العيادات',
      villageNameAr: village.nameAr,
      sources: [],
      organizationId: org.id,
    },
  });
  const user = await prisma.user.create({
    data: { email: `doctor-${tag}@test.invalid`, displayName: 'طبيب الاختبار', passwordHash, status: 'ACTIVE' },
  });
  await prisma.organizationMembership.create({
    data: { userId: user.id, organizationId: org.id, branchId: branch.id, role: 'DOCTOR', status: 'ACTIVE' },
  });
  ctx.staffToken = (await success(await call('/auth/login', 'POST', { identifier: user.email, password }))).accessToken;
  ctx.doctor = await prisma.doctorProfile.create({
    data: {
      userId: user.id,
      fullName: `أماني اختبار ${tag}`,
      credentialRef: 'INTERNAL-REFERENCE',
      professionalBio: 'نبذة الحساب الأصلية',
      photoUrl: 'https://example.com/original.jpg',
      organizationLinks: { create: { branchId: branch.id } },
    },
  });
  const service = await prisma.medicalService.create({ data: { nameAr: `كشف عيادة ${tag}`, category: 'CONSULTATION' } });
  ctx.offering = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: service.id, bookingMode: 'REQUEST', doctorId: ctx.doctor.id },
  });
  ctx.specialty = await prisma.specialty.create({ data: { nameAr: `طب الاختبار ${tag}` } });
});
after(() => prisma.$disconnect());

test('the admin can stage, publish, order, hide and remove profile content without changing the doctor account or service', async () => {
  const path = `${admin()}/public-profile`;
  assert.equal((await call(path)).status, 401);
  assert.equal((await call(path, 'GET', undefined, ctx.staffToken)).status, 401);
  assert.equal((await call(patient())).status, 404);
  const initial = await success(await call(path, 'GET', undefined, ctx.token));
  assert.equal(initial.published, false);
  assert.deepEqual(initial.sections, []);

  const draft = {
    published: false,
    publicBio: '  نبذة عامة عن الكشف  ',
    yearsExperience: 12,
    specialtyIds: [ctx.specialty.id],
    credentials: [
      { kind: 'LICENSE', title: 'ترخيص مزاولة المهنة', issuer: 'جهة الترخيص', year: 2014, isVisible: true },
      { kind: 'CERTIFICATE', title: 'شهادة خاصة', issuer: 'جهة خاصة', year: 2018, isVisible: false },
    ],
    sections: [
      { heading: 'مجالات الاهتمام', body: 'متابعة الحالات', isVisible: true },
      { heading: 'اللغات', body: 'العربية', isVisible: true },
      { heading: 'ملاحظة غير منشورة', body: 'النص المخفي', isVisible: false },
    ],
  };
  assert.equal((await call(path, 'PATCH', { ...draft, published: true }, ctx.token)).status, 400);
  assert.equal((await call(path, 'PATCH', { ...draft, sections: [null] }, ctx.token)).status, 400);
  assert.equal((await call(path, 'PATCH', { ...draft, credentials: [{ ...draft.credentials[0], year: -1 }] }, ctx.token)).status, 400);
  assert.equal(
    (await call(path, 'PATCH', { ...draft, photo: { data: Buffer.alloc(150001).toString('base64'), mimeType: 'image/png' } }, ctx.token))
      .status,
    400,
  );
  assert.equal(
    (await call(path, 'PATCH', { ...draft, photo: { data: Buffer.alloc(120).toString('base64'), mimeType: 'image/png' } }, ctx.token))
      .status,
    400,
  );
  const photo = { data: bytes.toString('base64'), mimeType: 'image/png' };
  const staged = await success(await call(path, 'PATCH', { ...draft, photo }, ctx.token));
  assert.equal(staged.publicBio, 'نبذة عامة عن الكشف');
  assert.equal(staged.credentials.length, 2);
  assert.equal(staged.sections.length, 3);
  assert.ok(staged.photoVersion);
  assert.equal((await call(`${patient()}/portrait`)).status, 404);
  assert.equal((await call(`${admin()}/portrait`)).status, 401);
  const privatePhoto = await call(`${admin()}/portrait`, 'GET', undefined, ctx.token);
  assert.equal(privatePhoto.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await privatePhoto.arrayBuffer()), bytes);

  await success(
    await call(
      `/platform-admin/doctors/${ctx.doctor.id}/review`,
      'POST',
      { decision: 'VERIFIED', reason: 'تم التحقق في الاختبار' },
      ctx.token,
    ),
  );
  await success(
    await call(
      path,
      'PATCH',
      { ...draft, published: true, sections: [draft.sections[1], draft.sections[0], draft.sections[2]] },
      ctx.token,
    ),
  );
  const body = await success(await call(patient()));
  assert.equal(body.yearsExperience, 12);
  assert.deepEqual(body.specialties, [ctx.specialty.nameAr]);
  assert.deepEqual(
    body.sections.map((s) => s.heading),
    ['اللغات', 'مجالات الاهتمام'],
  );
  assert.deepEqual(
    body.credentials.map((c) => c.title),
    ['ترخيص مزاولة المهنة'],
  );
  assert.deepEqual(Object.keys(body.sections[0]).sort(), ['body', 'heading']);
  assert.equal(body.branches.length, 1, 'a doctor linked and assigned at the same branch only shows it once');
  assert.equal(body.branches[0].id, ctx.branch.id);
  assert.doesNotMatch(JSON.stringify(body), /INTERNAL|النص المخفي|نبذة الحساب الأصلية|@test\.invalid/);
  assert.ok(body.photoPath.startsWith(`/api/v1${patient()}/portrait`));
  const publicPhoto = await call(`${patient()}/portrait`);
  assert.equal(publicPhoto.headers.get('content-type'), 'image/png');
  assert.equal(publicPhoto.headers.get('cache-control'), 'no-store');
  assert.deepEqual(Buffer.from(await publicPhoto.arrayBuffer()), bytes);

  const search = await success(await call(`/directory/doctors?${new URLSearchParams({ q: `أماني ${tag}`, villageId: ctx.village.id })}`));
  assert.deepEqual(
    search.items.map((d) => d.id),
    [ctx.doctor.id],
  );
  const clinic = await success(await call(`/directory/clinics/${ctx.branch.id}`));
  assert.equal(clinic.doctors[0].publicProfileEnabled, true);
  const place = await success(await call(`/directory/listings/${ctx.place.id}/booking`));
  assert.deepEqual(
    place.doctors.map((d) => d.id),
    [ctx.doctor.id],
  );

  await success(
    await call(
      path,
      'PATCH',
      { ...draft, published: true, photo: null, sections: [{ ...draft.sections[0], isVisible: false }], credentials: [] },
      ctx.token,
    ),
  );
  const edited = await success(await call(patient()));
  assert.deepEqual(edited.sections, []);
  assert.deepEqual(edited.credentials, []);
  assert.equal(edited.photoPath, null);
  assert.equal((await call(`${patient()}/portrait`)).status, 404);
  assert.equal((await call(`${admin()}/portrait`, 'GET', undefined, ctx.token)).status, 404);

  await success(await call(path, 'PATCH', { ...draft, published: false, specialtyIds: [], photo }, ctx.token));
  assert.equal((await call(patient())).status, 404);
  assert.equal((await call(`${patient()}/portrait`)).status, 404);
  const afterHide = await success(await call(`/directory/listings/${ctx.place.id}/booking`));
  assert.deepEqual(afterHide.doctors, []);
  assert.ok(afterHide.services.some((s) => s.id === ctx.offering.id));
  const stillAssigned = await prisma.branchService.findUnique({ where: { id: ctx.offering.id } });
  assert.equal(stillAssigned.doctorId, ctx.doctor.id);
  const staff = await success(await call('/me/doctor', 'GET', undefined, ctx.staffToken));
  assert.equal(staff.professionalBio, 'نبذة الحساب الأصلية');
  assert.equal(staff.photoUrl, 'https://example.com/original.jpg');
  assert.equal(staff.services[0].id, ctx.offering.id);
  assert.equal(await prisma.auditLog.count({ where: { action: 'DOCTOR_PUBLIC_PROFILE_UPDATED', entityId: ctx.doctor.id } }), 4);
});

test('the visibility switch in «الظهور» publishes and hides the page, and refuses to publish an unverified doctor', async () => {
  const path = `${admin()}/visibility`;
  assert.equal((await call(path, 'POST', { published: true })).status, 401, 'no session, no switch');
  assert.equal(
    (await call(path, 'POST', { published: true }, ctx.staffToken)).status,
    401,
    'a doctor cannot publish himself from the panel',
  );

  await prisma.doctorProfile.update({ where: { id: ctx.doctor.id }, data: { verification: 'UNVERIFIED', publicProfileEnabled: false } });
  const refused = await call(path, 'POST', { published: true }, ctx.token);
  assert.equal(refused.status, 400);
  assert.match(JSON.stringify(await refused.json()), /توثّق|وثّق/);
  assert.equal(
    (await prisma.doctorProfile.findUnique({ where: { id: ctx.doctor.id } })).publicProfileEnabled,
    false,
    'a refused switch changed nothing',
  );

  await prisma.doctorProfile.update({ where: { id: ctx.doctor.id }, data: { verification: 'VERIFIED' } });
  assert.equal((await call(patient())).status, 404, 'his page is closed until he is published');
  const published = await success(await call(path, 'POST', { published: true }, ctx.token));
  assert.equal(published.published, true);
  assert.equal((await call(patient())).status, 200, 'the public page is open');
  // The sitemap reads this list, so a published page has to be in it and a hidden one has to leave it.
  const listed = await success(await call('/directory/doctor-pages'));
  assert.ok(
    listed.items.some((row) => row.id === ctx.doctor.id),
    'a published page is in the list the sitemap builds from',
  );

  const hidden = await success(await call(path, 'POST', { published: false }, ctx.token));
  assert.equal(hidden.published, false);
  assert.equal((await call(patient())).status, 404, 'and closed again');
  const afterHiding = await success(await call('/directory/doctor-pages'));
  assert.equal(
    afterHiding.items.some((row) => row.id === ctx.doctor.id),
    false,
    'a hidden page is not offered to the sitemap',
  );
  assert.ok(
    (await prisma.auditLog.count({ where: { action: 'DOCTOR_UPDATED', entityId: ctx.doctor.id } })) >= 2,
    'both switches are audited',
  );
  // Nothing else about him moved: the account, the bio and the service he is assigned to are untouched.
  const row = await prisma.doctorProfile.findUnique({ where: { id: ctx.doctor.id } });
  assert.equal(row.professionalBio, 'نبذة الحساب الأصلية');
  assert.equal((await prisma.branchService.findUnique({ where: { id: ctx.offering.id } })).doctorId, ctx.doctor.id);
});
