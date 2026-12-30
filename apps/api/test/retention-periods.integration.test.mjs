// «الاحتفاظ بالبيانات» للمدّتين التانيتين على قاعدة حقيقية: الحدّ بالظبط (١١ شهر و٢٩ يوم / ١٢ شهر ويوم، و٨٩ يوم / ٩٠ يوم)،
// والـdry-run اللي مبيحذفش، والمفتاح المقفول، وإن الرسائل والحسابات مبيلمسوش حجوزات ولا نماذج زيارة ولا مرفقات.
// كل صف هنا معمول بالتست وبيتشال في الآخر.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { RetentionAccountsService } from '../dist/retention/retention.accounts.service.js';
import { RetentionJobs } from '../dist/retention/retention.jobs.js';
import { RetentionMessagesService } from '../dist/retention/retention.messages.service.js';
import { RetentionService } from '../dist/retention/retention.service.js';
import { accountsCutoff, messagesCutoff } from '../dist/retention/retention.policy.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});

const tag = `rp${randomUUID().slice(0, 6)}`;
const NOW = new Date('2026-12-29T22:00:00.000Z');
const MESSAGE_CUTOFF = messagesCutoff(NOW); // 2025-12-29T22:00:00.000Z
const ACCOUNT_CUTOFF = accountsCutoff(NOW); // 2026-09-30T22:00:00.000Z
const DAY = 86_400_000;

const messages = () => new RetentionMessagesService(prisma);
const accounts = () => new RetentionAccountsService(prisma);
const bookings = () => new RetentionService(prisma).withStorage(fakeStorage());

/** A storage that answers like a bucket: every delete is recorded, and nothing here should ever call it. */
function fakeStorage() {
  return {
    kind: 'MEMORY',
    removed: [],
    async put() {},
    async get() {
      return null;
    },
    async remove(key) {
      this.removed.push(key);
    },
  };
}

const unique = () => Math.floor(Math.random() * 900000 + 100000);
let ctx = {};
const madeUsers = [];

async function makeUser({ displayName = 'موظف احتفاظ' } = {}) {
  const user = await prisma.user.create({
    data: { displayName, phone: `0122${unique()}${tag.slice(0, 2)}`.slice(0, 15), status: 'ACTIVE' },
  });
  madeUsers.push(user.id);
  return user;
}

async function revoke(user, revokedAt, { role = 'RECEPTION', status = 'REVOKED', organizationId } = {}) {
  return prisma.organizationMembership.create({
    data: {
      userId: user.id,
      organizationId: organizationId ?? ctx.organization.id,
      role,
      status,
      revokedAt: status === 'REVOKED' ? revokedAt : null,
    },
  });
}

async function makeMessage({ answeredAt = null, kind = 'CONTACT', createdAt = null } = {}) {
  return prisma.inboundMessage.create({
    data: {
      kind,
      name: 'مرسل احتفاظ',
      phone: `0100${unique()}`,
      message: 'رسالة من التست',
      answeredAt,
      ...(createdAt ? { createdAt } : {}),
    },
  });
}

async function makeClaim({ decidedAt = null, status = 'PENDING' } = {}) {
  return prisma.directoryClaim.create({
    data: {
      listingId: ctx.listing.id,
      contactName: 'صاحب مكان',
      status,
      decidedAt,
    },
  });
}

async function makeBooking({ confirmedStartAt }) {
  const token = randomUUID().replace(/-/g, '');
  return prisma.booking.create({
    data: {
      publicReference: `${tag}${Math.random().toString(36).slice(2, 5)}`.slice(0, 20).toUpperCase(),
      patientNameSnapshot: 'مريض احتفاظ',
      patientPhoneSnapshot: `0101${unique()}`,
      branchId: ctx.branch.id,
      branchServiceId: ctx.branchService.id,
      status: 'COMPLETED',
      mode: 'REQUEST',
      idempotencyKey: randomUUID(),
      manageTokenHash: createHash('sha256').update(token).digest('hex'),
      manageTokenExpiresAt: new Date(Date.now() + DAY),
      confirmedStartAt,
      confirmedEndAt: new Date(confirmedStartAt.getTime() + 1_800_000),
    },
  });
}

before(async () => {
  const gov = await prisma.governorate.create({ data: { nameAr: `G-${tag}` } });
  const dist = await prisma.district.create({ data: { governorateId: gov.id, nameAr: `D-${tag}` } });
  const village = await prisma.village.create({ data: { districtId: dist.id, nameAr: `V-${tag}` } });
  const organization = await prisma.organization.create({
    data: { name: `عيادة احتفاظ ${tag}`, type: 'CLINIC', verificationStatus: 'VERIFIED' },
  });
  const branch = await prisma.branch.create({
    data: { organizationId: organization.id, villageId: village.id, name: 'الفرع الرئيسي', addressLine: 'شارع' },
  });
  const medicalService = await prisma.medicalService.create({ data: { nameAr: `كشف-${tag}`, category: 'CONSULTATION' } });
  const branchService = await prisma.branchService.create({
    data: { branchId: branch.id, medicalServiceId: medicalService.id, bookingMode: 'REQUEST' },
  });
  const listing = await prisma.directoryListing.create({
    data: {
      key: `listing-${tag}`,
      kind: 'clinic',
      nameAr: `مكان ${tag}`,
      specialtyAr: 'باطنة',
      villageNameAr: 'مطوبس',
      sources: [],
    },
  });
  ctx = { gov, dist, village, organization, branch, medicalService, branchService, listing };
});

after(async () => {
  await prisma.inboundMessage.deleteMany({ where: { name: 'مرسل احتفاظ' } });
  await prisma.directoryClaim.deleteMany({ where: { listingId: ctx.listing.id } });
  await prisma.auditLog.deleteMany({ where: { action: 'USER_ACCOUNT_DELETED', entityId: { in: madeUsers } } });
  await prisma.user.deleteMany({ where: { id: { in: madeUsers } } });
  await prisma.booking.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.branchService.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.branch.deleteMany({ where: { organizationId: ctx.organization.id } });
  await prisma.organization.deleteMany({ where: { id: ctx.organization.id } });
  await prisma.directoryListing.deleteMany({ where: { id: ctx.listing.id } });
  await prisma.medicalService.deleteMany({ where: { id: ctx.medicalService.id } });
  await prisma.village.deleteMany({ where: { id: ctx.village.id } });
  await prisma.district.deleteMany({ where: { id: ctx.dist.id } });
  await prisma.governorate.deleteMany({ where: { id: ctx.gov.id } });
  await prisma.$disconnect();
});

// ---------- «رسائل التواصل والشراكة وطلبات الاستلام: ١٢ شهر من آخر رد عليها» ----------

test('a message replied to 11 months and 29 days ago stays; one replied to 12 months and a day ago goes', async () => {
  const inside = await makeMessage({ answeredAt: new Date(MESSAGE_CUTOFF.getTime() + DAY) });
  const edge = await makeMessage({ answeredAt: MESSAGE_CUTOFF });
  const past = await makeMessage({ answeredAt: new Date(MESSAGE_CUTOFF.getTime() - DAY) });
  const partner = await makeMessage({ kind: 'PARTNER', answeredAt: new Date(MESSAGE_CUTOFF.getTime() - 40 * DAY) });

  const counts = await messages().count(NOW);
  assert.ok(counts.messages >= 2, 'the two rows past the line are counted');
  assert.ok(counts.partner >= 1, 'the partner form is counted apart from the contact form');

  await messages().run({ delete: true, now: NOW });
  assert.ok(await prisma.inboundMessage.findUnique({ where: { id: inside.id } }), '11 months and 29 days is still inside');
  assert.ok(await prisma.inboundMessage.findUnique({ where: { id: edge.id } }), 'exactly 12 months is still inside');
  assert.equal(await prisma.inboundMessage.findUnique({ where: { id: past.id } }), null, '12 months and a day is past');
  assert.equal(await prisma.inboundMessage.findUnique({ where: { id: partner.id } }), null, 'a partner message ages the same way');
});

test('a message nobody replied to is never deleted, and the count says how many there are', async () => {
  const old = await makeMessage({ createdAt: new Date(NOW.getTime() - 3 * 365 * DAY) });
  const readOnly = await makeMessage({ createdAt: new Date(NOW.getTime() - 2 * 365 * DAY) });

  const counts = await messages().count(NOW);
  assert.ok(counts.unanswered >= 2, 'the rows with no reply are visible in the numbers');

  await messages().run({ delete: true, now: NOW });
  assert.ok(await prisma.inboundMessage.findUnique({ where: { id: old.id } }), 'no reply, no clock, no delete');
  assert.ok(await prisma.inboundMessage.findUnique({ where: { id: readOnly.id } }));
});

test('a claim request decided 12 months and a day ago goes; a pending one stays whatever its age', async () => {
  const decidedPast = await makeClaim({ status: 'APPROVED', decidedAt: new Date(MESSAGE_CUTOFF.getTime() - DAY) });
  const decidedInside = await makeClaim({ status: 'REJECTED', decidedAt: new Date(MESSAGE_CUTOFF.getTime() + DAY) });
  const pending = await makeClaim({ status: 'PENDING' });

  const counts = await messages().count(NOW);
  assert.ok(counts.claims >= 1);
  assert.ok(counts.undecidedClaims >= 1);

  await messages().run({ delete: true, now: NOW });
  assert.equal(await prisma.directoryClaim.findUnique({ where: { id: decidedPast.id } }), null);
  assert.ok(await prisma.directoryClaim.findUnique({ where: { id: decidedInside.id } }));
  assert.ok(await prisma.directoryClaim.findUnique({ where: { id: pending.id } }), 'a request with no decision has no reply to count from');
});

test('the dry run counts and deletes nothing', async () => {
  const past = await makeMessage({ answeredAt: new Date(MESSAGE_CUTOFF.getTime() - 90 * DAY) });
  const run = await messages().run({ delete: false, now: NOW });
  assert.equal(run.mode, 'dry-run');
  assert.equal(run.deletedMessages, 0);
  assert.ok(await prisma.inboundMessage.findUnique({ where: { id: past.id } }));
});

// ---------- «حساب العيادة أو الموظف ... بيتشال بعد ٩٠ يوم من إيقافه» ----------

test('an account revoked 89 days ago stays; exactly 90 days stays; 90 days and a millisecond goes', async () => {
  const inside = await makeUser();
  await revoke(inside, new Date(ACCOUNT_CUTOFF.getTime() + DAY));
  const edge = await makeUser();
  await revoke(edge, ACCOUNT_CUTOFF);
  const past = await makeUser();
  await revoke(past, new Date(ACCOUNT_CUTOFF.getTime() - 1));

  const counts = await accounts().count(NOW);
  assert.ok(counts.accounts >= 1);
  assert.equal(counts.oldest !== null, true);

  const run = await accounts().run({ delete: true, now: NOW });
  assert.ok(run.deletedAccounts >= 1);
  assert.ok(await prisma.user.findUnique({ where: { id: inside.id } }), '89 days of silence is not 90');
  assert.ok(await prisma.user.findUnique({ where: { id: edge.id } }), 'the boundary itself is still inside the period');
  assert.equal(await prisma.user.findUnique({ where: { id: past.id } }), null, 'one millisecond past the line is gone');
});

test('deleting a staff account keeps every clinic record, and leaves one audit row with no name in it', async () => {
  const user = await makeUser({ displayName: 'د. احتفاظ' });
  await revoke(user, new Date(ACCOUNT_CUTOFF.getTime() - 5 * DAY));
  const booking = await makeBooking({ confirmedStartAt: new Date(NOW.getTime() - 60 * DAY) });
  const note = await prisma.visitNote.create({ data: { bookingId: booking.id, branchId: ctx.branch.id, bodyAr: 'ملاحظة' } });
  const consent = await prisma.bookingConsent.create({
    data: {
      bookingId: booking.id,
      version: 'v1',
      textAr: 'نص الموافقة',
      textSha256: createHash('sha256').update('نص الموافقة').digest('hex'),
      attestedByUserId: user.id,
    },
  });
  const attachment = await prisma.visitAttachment.create({
    data: {
      id: randomUUID(),
      bookingId: booking.id,
      organizationId: ctx.organization.id,
      branchId: ctx.branch.id,
      kind: 'PRESCRIPTION',
      fileName: 'روشتة.pdf',
      mimeType: 'application/pdf',
      byteSize: 1200,
      sha256: createHash('sha256').update('file').digest('hex'),
      storageKey: `visit-attachments/${ctx.organization.id}/${booking.id}/x`,
    },
  });

  await accounts().run({ delete: true, now: NOW });

  assert.equal(await prisma.user.findUnique({ where: { id: user.id } }), null, 'the login is gone');
  assert.ok(await prisma.booking.findUnique({ where: { id: booking.id } }), 'the booking is the clinic’s, not the account’s');
  assert.ok(await prisma.visitNote.findUnique({ where: { id: note.id } }));
  assert.ok(await prisma.visitAttachment.findUnique({ where: { id: attachment.id } }));
  const kept = await prisma.bookingConsent.findUnique({ where: { id: consent.id } });
  assert.ok(kept, 'the consent the booking carries stays');
  assert.equal(kept.attestedByUserId, null, 'and the person who took it is no longer named');

  const audit = await prisma.auditLog.findFirst({ where: { action: 'USER_ACCOUNT_DELETED', entityId: user.id } });
  assert.ok(audit, 'one row says an account was deleted');
  assert.equal(audit.metadata.deletedBy, 'RETENTION_90_DAYS');
  assert.ok(!JSON.stringify(audit).includes('د. احتفاظ'), 'and it carries no name');
});

test('an owner account is counted and left alone: a clinic account is not this rule’s to remove', async () => {
  const owner = await makeUser({ displayName: 'صاحب عيادة' });
  await revoke(owner, new Date(ACCOUNT_CUTOFF.getTime() - 300 * DAY), { role: 'OWNER' });

  const counts = await accounts().count(NOW);
  assert.ok(counts.heldOwnerAccounts >= 1, 'the clinic account shows in the numbers as held');

  await accounts().run({ delete: true, now: NOW });
  assert.ok(await prisma.user.findUnique({ where: { id: owner.id } }), 'the owner account waits for a decision');
});

test('an account that is also a patient account is held: the file is the patient’s', async () => {
  const user = await makeUser({ displayName: 'مريض وموظف' });
  await revoke(user, new Date(ACCOUNT_CUTOFF.getTime() - 200 * DAY));
  const patient = await prisma.patientAccount.create({
    data: {
      userId: user.id,
      phone: `0155${unique()}`,
      fullName: 'مريض وموظف',
      consentVersion: 'v1',
      consentTextAr: 'نص',
      consentedAt: NOW,
    },
  });

  const counts = await accounts().count(NOW);
  assert.ok(counts.heldPatientAccounts >= 1);

  await accounts().run({ delete: true, now: NOW });
  assert.ok(await prisma.user.findUnique({ where: { id: user.id } }));
  assert.ok(await prisma.patientAccount.findUnique({ where: { id: patient.id } }));
});

test('an account with any membership still running is not touched, even if another was revoked years ago', async () => {
  const user = await makeUser();
  await revoke(user, new Date(ACCOUNT_CUTOFF.getTime() - 900 * DAY));
  await revoke(user, new Date(ACCOUNT_CUTOFF.getTime() - 800 * DAY), { status: 'ACTIVE' });

  await accounts().run({ delete: true, now: NOW });
  assert.ok(await prisma.user.findUnique({ where: { id: user.id } }), 'access that still works is not past any period');
});

// ---------- المفتاح، والحدود بين القواعد ----------

test('with the switch closed all three rules count and none deletes, and the beat says dry-run', async () => {
  const user = await makeUser();
  await revoke(user, new Date(ACCOUNT_CUTOFF.getTime() - 10 * DAY));
  const message = await makeMessage({ answeredAt: new Date(MESSAGE_CUTOFF.getTime() - 10 * DAY) });

  delete process.env.RETENTION_DELETE_ENABLED;
  const beats = [];
  const jobs = new RetentionJobs(bookings(), messages(), accounts(), { beat: (name, ok, note) => beats.push({ name, ok, note }) });
  await jobs.runOnce('cadence');

  assert.equal(beats.length, 1);
  assert.equal(beats[0].ok, true);
  assert.match(beats[0].note, /^dry-run:/);
  assert.match(beats[0].note, /messages/);
  assert.match(beats[0].note, /accounts/);
  assert.ok(await prisma.user.findUnique({ where: { id: user.id } }), 'nothing was deleted with the switch closed');
  assert.ok(await prisma.inboundMessage.findUnique({ where: { id: message.id } }));
});

test('the message and account rules never touch a booking, a visit note or an attachment', async () => {
  const user = await makeUser();
  await revoke(user, new Date(ACCOUNT_CUTOFF.getTime() - 60 * DAY));
  const message = await makeMessage({ answeredAt: new Date(MESSAGE_CUTOFF.getTime() - 60 * DAY) });
  // A booking far past the 24-month period too: the two new rules must not pick it up, whatever the switch says.
  const ancient = await makeBooking({ confirmedStartAt: new Date(NOW.getTime() - 900 * DAY) });
  const note = await prisma.visitNote.create({ data: { bookingId: ancient.id, branchId: ctx.branch.id, bodyAr: 'قديمة' } });
  const attachment = await prisma.visitAttachment.create({
    data: {
      id: randomUUID(),
      bookingId: ancient.id,
      organizationId: ctx.organization.id,
      branchId: ctx.branch.id,
      kind: 'LAB',
      fileName: 'تحليل.pdf',
      mimeType: 'application/pdf',
      byteSize: 900,
      sha256: createHash('sha256').update('old').digest('hex'),
      storageKey: `visit-attachments/${ctx.organization.id}/${ancient.id}/y`,
    },
  });

  await messages().run({ delete: true, now: NOW });
  await accounts().run({ delete: true, now: NOW });

  assert.ok(await prisma.booking.findUnique({ where: { id: ancient.id } }), 'the booking is the 24-month rule’s alone');
  assert.ok(await prisma.visitNote.findUnique({ where: { id: note.id } }));
  assert.ok(await prisma.visitAttachment.findUnique({ where: { id: attachment.id } }));
  assert.equal(await prisma.inboundMessage.findUnique({ where: { id: message.id } }), null, 'and the message did go');
  assert.equal(await prisma.user.findUnique({ where: { id: user.id } }), null, 'and the account did go');
});
