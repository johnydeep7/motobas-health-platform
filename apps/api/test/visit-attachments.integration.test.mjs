// «مرفقات الزيارة»: the two switches, the clinic that filed a file, the patient who owns the visit, and nobody else.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApi } from './helpers/server.mjs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { randomUUID, createHash } from 'node:crypto';
import * as argon2 from 'argon2';
import { login, TEST_PASSWORD as PW } from './helpers/auth.mjs';
import { restoreSwitches } from './helpers/feature-switches.mjs';

let API = '';
const ORIGIN = 'http://localhost:3000';
const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});
const tag = `va${randomUUID().slice(0, 6)}`;
const ctx = {};

const call = (s, method, p, body) =>
  fetch(API + p, {
    method,
    headers: { 'content-type': 'application/json', cookie: s.cookie, origin: ORIGIN, 'x-csrf-token': s.csrf ?? '' },
    body: body ? JSON.stringify(body) : undefined,
  });

/** A public POST, the way the patient's own page calls it: no session, no CSRF token. */
const publicPost = (p, body) =>
  fetch(API + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

const setSwitch = (key, enabled) =>
  prisma.featureSwitch.upsert({
    where: { key },
    create: { key, labelAr: key, descriptionAr: 'اختبار', isEnabled: enabled },
    update: { isEnabled: enabled },
  });

/** A one-page PDF, which is what a lab hands the patient: enough bytes to pass the "not empty" check. */
const PDF = Buffer.from(
  `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n${'x'.repeat(80)}`,
  'latin1',
);

async function bookingAt(branchId, branchServiceId, { status = 'COMPLETED', phone = '01000000000' } = {}) {
  const token = randomUUID().replace(/-/g, '') + randomUUID().replace(/-/g, '');
  const row = await prisma.booking.create({
    data: {
      publicReference: `${tag}${Math.random().toString(36).slice(2, 6)}`.slice(0, 20).toUpperCase(),
      patientNameSnapshot: 'مريض اختبار',
      patientPhoneSnapshot: phone,
      branchId,
      branchServiceId,
      status,
      mode: 'REQUEST',
      idempotencyKey: randomUUID(),
      manageTokenHash: createHash('sha256').update(token).digest('hex'),
      manageTokenExpiresAt: new Date(Date.now() + 86_400_000),
      confirmedStartAt: new Date(Date.now() - 3_600_000),
      confirmedEndAt: new Date(Date.now() - 1_800_000),
    },
  });
  return { row, token };
}

before(async () => {
  // The bytes go to the object store, never to the database. The suite uses the in-process store so the whole flow —
  // write, read, delete, withdrawal — is exercised without a Cloudflare account.
  ({ api: API } = await startApi({ env: { WEB_ORIGIN: ORIGIN, VISIT_ATTACHMENTS_STORAGE: 'memory' } }));
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });

  const mkClinic = async (label) => {
    const organization = await prisma.organization.create({
      data: { name: `عيادة ${label} ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' },
    });
    const branch = await prisma.branch.create({
      data: { organizationId: organization.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع' },
    });
    const service = await prisma.medicalService.create({ data: { nameAr: `كشف-${label}-${tag}`, category: 'CONSULTATION' } });
    const branchService = await prisma.branchService.create({
      data: { branchId: branch.id, medicalServiceId: service.id, bookingMode: 'REQUEST' },
    });
    return { organization, branch, service, branchService };
  };

  const mine = await mkClinic('أ');
  const other = await mkClinic('ب');

  const hash = await argon2.hash(PW);
  const mkUser = async (clinic, role, branchScoped = true) => {
    const user = await prisma.user.create({
      data: {
        email: `${role}-${clinic.organization.id.slice(0, 6)}-${tag}@t.test`,
        displayName: role,
        passwordHash: hash,
        status: 'ACTIVE',
      },
    });
    await prisma.organizationMembership.create({
      data: {
        userId: user.id,
        organizationId: clinic.organization.id,
        branchId: branchScoped ? clinic.branch.id : null,
        role,
        status: 'ACTIVE',
      },
    });
    return { user, session: await login(API, user.email) };
  };

  Object.assign(ctx, { mine, other });
  ctx.owner = await mkUser(mine, 'RECEPTION');
  ctx.doctor = await mkUser(mine, 'DOCTOR');
  ctx.outsider = await mkUser(other, 'OWNER');
  ctx.visit = await bookingAt(mine.branch.id, mine.branchService.id);
  ctx.otherVisit = await bookingAt(other.branch.id, other.branchService.id);
});

after(async () => {
  await restoreSwitches(prisma, ['VISIT_ATTACHMENTS'])();
  await prisma.visitAttachment.deleteMany({ where: { organizationId: { in: [ctx.mine.organization.id, ctx.other.organization.id] } } });
  await prisma.visitAttachmentConsent.deleteMany({ where: { bookingId: { in: [ctx.visit.row.id, ctx.otherVisit.row.id] } } });
  await prisma.booking.deleteMany({ where: { id: { in: [ctx.visit.row.id, ctx.otherVisit.row.id] } } });
  for (const clinic of [ctx.mine, ctx.other]) {
    await prisma.branchService.deleteMany({ where: { branchId: clinic.branch.id } });
    await prisma.medicalService.deleteMany({ where: { id: clinic.service.id } });
    await prisma.organizationMembership.deleteMany({ where: { organizationId: clinic.organization.id } });
    await prisma.branch.deleteMany({ where: { organizationId: clinic.organization.id } });
    await prisma.organization.deleteMany({ where: { id: clinic.organization.id } });
  }
  await prisma.user.deleteMany({ where: { email: { contains: tag } } });
  await prisma.$disconnect();
});

const base = () => `/organizations/${ctx.mine.organization.id}/branches/${ctx.mine.branch.id}/bookings/${ctx.visit.row.id}/attachments`;

test('with the platform switch closed nothing is read and nothing is written', async () => {
  const closed = await call(ctx.owner.session, 'GET', base());
  assert.equal(closed.status, 404);
  assert.equal((await closed.json()).code, 'VISIT_ATTACHMENTS_OFF');

  const upload = await call(ctx.owner.session, 'POST', base(), { data: PDF.toString('base64'), fileName: 'lab.pdf' });
  assert.equal(upload.status, 404);
  assert.equal((await upload.json()).code, 'VISIT_ATTACHMENTS_OFF');
});

test('the platform switch alone opens nothing: the clinic has its own', async () => {
  await setSwitch('VISIT_ATTACHMENTS', true);
  const shut = await call(ctx.owner.session, 'GET', base());
  assert.equal(shut.status, 404);
  assert.equal((await shut.json()).code, 'VISIT_ATTACHMENTS_CLOSED_FOR_CLINIC');
});

test('a file needs the patient agreement before it is stored, and the refusal carries the words', async () => {
  await prisma.organization.update({ where: { id: ctx.mine.organization.id }, data: { attachmentsEnabled: true } });
  await prisma.organization.update({ where: { id: ctx.other.organization.id }, data: { attachmentsEnabled: true } });

  const refused = await call(ctx.owner.session, 'POST', base(), { data: PDF.toString('base64'), fileName: 'lab.pdf' });
  assert.equal(refused.status, 409);
  const body = await refused.json();
  assert.equal(body.code, 'VISIT_ATTACHMENT_CONSENT_REQUIRED');
  assert.equal(body.consentText.points.length >= 3, true);
  assert.equal(await prisma.visitAttachment.count({ where: { bookingId: ctx.visit.row.id } }), 0);

  const saved = await call(ctx.owner.session, 'POST', base(), {
    data: PDF.toString('base64'),
    fileName: 'lab-result.pdf',
    titleAr: 'تحاليل صورة دم',
    kind: 'LAB',
    patientConsented: true,
  });
  assert.equal(saved.status, 201);
  const item = await saved.json();
  assert.equal(item.kindAr, 'تحاليل');
  assert.equal(item.mimeType, 'application/pdf');

  const consent = await prisma.visitAttachmentConsent.findFirst({ where: { bookingId: ctx.visit.row.id, revokedAt: null } });
  assert.equal(consent.channel, 'STAFF_ATTESTED');
  assert.equal(consent.attestedByUserId, ctx.owner.user.id);
  assert.match(consent.textSha256, /^[0-9a-f]{64}$/);
  assert.equal(consent.textAr.startsWith('موافقة على حفظ مرفقات الزيارة'), true);

  const audit = await prisma.auditLog.findFirst({ where: { action: 'VISIT_ATTACHMENT_ADDED', entityId: item.id } });
  assert.ok(audit, 'the upload is in the audit log');
});

test('the clinic that filed it reads it back; the file has no public address', async () => {
  const list = await call(ctx.owner.session, 'GET', base());
  assert.equal(list.status, 200);
  const panel = await list.json();
  assert.equal(panel.enabled, true);
  assert.equal(panel.items.length, 1);
  assert.equal(panel.items[0].fileName, 'lab-result.pdf');
  assert.equal(panel.consent.channel, 'STAFF_ATTESTED');
  // The list never carries the bytes.
  assert.equal(JSON.stringify(panel).includes(PDF.toString('base64').slice(0, 40)), false);

  const id = panel.items[0].id;
  const file = await call(ctx.doctor.session, 'POST', `${base()}/${id}/file`);
  assert.equal(file.status, 201);
  const bytes = await file.json();
  assert.equal(bytes.mimeType, 'application/pdf');
  assert.equal(bytes.fileName, 'تحاليل صورة دم.pdf');
  assert.equal(Buffer.from(bytes.data, 'base64').equals(PDF), true);

  // No GET route serves a file: the bytes are only ever an answer to a checked request.
  const viaGet = await fetch(`${API}${base()}/${id}/file`, { headers: { cookie: ctx.owner.session.cookie } });
  assert.equal(viaGet.status, 404);
});

test('another clinic reads nothing: not the visit, not the file', async () => {
  const id = (await (await call(ctx.owner.session, 'GET', base())).json()).items[0].id;
  const foreignList = await call(
    ctx.outsider.session,
    'GET',
    `/organizations/${ctx.other.organization.id}/branches/${ctx.other.branch.id}/bookings/${ctx.visit.row.id}/attachments`,
  );
  assert.equal(foreignList.status, 404);
  assert.equal((await foreignList.json()).code, 'VISIT_ATTACHMENT_BOOKING_NOT_FOUND');

  // Even aiming at its own booking id with the other clinic's attachment id gets nothing.
  const crossed = await call(
    ctx.outsider.session,
    'POST',
    `/organizations/${ctx.other.organization.id}/branches/${ctx.other.branch.id}/bookings/${ctx.otherVisit.row.id}/attachments/${id}/file`,
  );
  assert.equal(crossed.status, 404);
});

test('the patient reads their own visit with its reference and code, and nothing without them', async () => {
  const ok = await publicPost('/public/patient-visit-attachments', {
    publicReference: ctx.visit.row.publicReference,
    manageToken: ctx.visit.token,
  });
  assert.equal(ok.status, 201);
  const answer = await ok.json();
  assert.equal(answer.items.length, 1);
  assert.equal(answer.consent.channel, 'STAFF_ATTESTED');

  const wrongToken = await publicPost('/public/patient-visit-attachments', {
    publicReference: ctx.visit.row.publicReference,
    manageToken: 'x'.repeat(40),
  });
  assert.equal(wrongToken.status, 401);

  const otherPatients = await publicPost('/public/patient-visit-attachments', {
    publicReference: ctx.otherVisit.row.publicReference,
    manageToken: ctx.visit.token,
  });
  assert.equal(otherPatients.status, 401);

  const file = await publicPost('/public/patient-visit-attachments/file', {
    publicReference: ctx.visit.row.publicReference,
    manageToken: ctx.visit.token,
    attachmentId: answer.items[0].id,
  });
  assert.equal(file.status, 201);
  assert.equal(Buffer.from((await file.json()).data, 'base64').equals(PDF), true);
});

test('a file the bytes do not recognise is refused, whatever it is called', async () => {
  const notAFile = Buffer.from('<html>this is a page, not a prescription</html>'.repeat(3));
  const refused = await call(ctx.owner.session, 'POST', base(), { data: notAFile.toString('base64'), fileName: 'scan.pdf' });
  assert.equal(refused.status, 400);
  assert.equal((await refused.json()).message.includes('PDF'), true);
});

test('the clinic removes a file: the row stays with its reason, the bytes go', async () => {
  const id = (await (await call(ctx.owner.session, 'GET', base())).json()).items[0].id;
  const removed = await call(ctx.owner.session, 'DELETE', `${base()}/${id}`, { reason: 'اترفعت بالغلط على الزيارة دي' });
  assert.equal(removed.status, 200);

  const row = await prisma.visitAttachment.findUnique({ where: { id } });
  assert.ok(row.deletedAt);
  assert.equal(row.byteSize, 0);
  assert.equal(row.deleteReason, 'اترفعت بالغلط على الزيارة دي');
  // The object is gone from the bucket as well, not only the record.
  // And the file itself is unreachable through the API, which is the only door to the bucket.
  const afterRemoval = await call(ctx.owner.session, 'POST', `${base()}/${id}/file`);
  assert.equal(afterRemoval.status, 404);
  assert.equal((await (await call(ctx.owner.session, 'GET', base())).json()).items.length, 0);
});

test('the patient takes the agreement back and every file of the visit goes with it', async () => {
  const saved = await call(ctx.owner.session, 'POST', base(), {
    data: PDF.toString('base64'),
    fileName: 'xray.pdf',
    kind: 'RADIOLOGY',
  });
  assert.equal(saved.status, 201);

  const withdrawn = await publicPost('/public/patient-visit-attachments/withdraw', {
    publicReference: ctx.visit.row.publicReference,
    manageToken: ctx.visit.token,
  });
  assert.equal(withdrawn.status, 201);
  const result = await withdrawn.json();
  assert.equal(result.removed, 1);

  const rows = await prisma.visitAttachment.findMany({ where: { bookingId: ctx.visit.row.id, deletedAt: null } });
  assert.equal(rows.length, 0);
  const consents = await prisma.visitAttachmentConsent.findMany({ where: { bookingId: ctx.visit.row.id } });
  assert.equal(
    consents.every((c) => c.revokedAt !== null),
    true,
  );

  // And nothing can be filed again until the patient agrees once more.
  const refused = await call(ctx.owner.session, 'POST', base(), { data: PDF.toString('base64'), fileName: 'again.pdf' });
  assert.equal(refused.status, 409);
  assert.equal((await refused.json()).code, 'VISIT_ATTACHMENT_CONSENT_REQUIRED');
});

test('the patient can give the agreement on their own page, and the desk can then file', async () => {
  const given = await publicPost('/public/patient-visit-attachments/consent', {
    publicReference: ctx.visit.row.publicReference,
    manageToken: ctx.visit.token,
  });
  assert.equal(given.status, 201);
  const consent = await prisma.visitAttachmentConsent.findFirst({
    where: { bookingId: ctx.visit.row.id, revokedAt: null },
    orderBy: { acceptedAt: 'desc' },
  });
  assert.equal(consent.channel, 'PATIENT_PAGE');
  assert.equal(consent.attestedByUserId, null);

  const saved = await call(ctx.owner.session, 'POST', base(), { data: PDF.toString('base64'), fileName: 'lab2.pdf' });
  assert.equal(saved.status, 201);
});
