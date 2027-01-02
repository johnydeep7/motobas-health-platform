// «الاحتفاظ بالبيانات» على قاعدة حقيقية: الحدّ بالظبط، والـdry-run اللي مبيحذفش، والمفتاح المقفول، والحجز اللي عليه فلوس،
// والمرفقات اللي بتمسح مع حجزها بس. كل صف هنا معمول بالتست وبيتشال في الآخر.
// Needs PostgreSQL with migrations applied and `npm run build:api`.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../dist/generated/prisma/client.js';
import { RetentionService } from '../dist/retention/retention.service.js';
import { RetentionAccountsService } from '../dist/retention/retention.accounts.service.js';
import { RetentionJobs } from '../dist/retention/retention.jobs.js';
import { RetentionMessagesService } from '../dist/retention/retention.messages.service.js';
import { retentionCutoff } from '../dist/retention/retention.policy.js';

const prisma = new PrismaClient({
  adapter: new PrismaPg(new pg.Pool({ connectionString: process.env.DATABASE_URL, options: '-c timezone=UTC' })),
});

const tag = `rt${randomUUID().slice(0, 6)}`;
const NOW = new Date('2026-12-29T22:00:00.000Z');
const CUTOFF = retentionCutoff(NOW); // 2024-12-29T22:00:00.000Z

const daysBefore = (date, days) => new Date(date.getTime() - days * 86_400_000);

/** A storage that answers like a bucket: every delete is recorded, and a key can be told to refuse. */
function fakeStorage(refuse = new Set()) {
  return {
    kind: 'MEMORY',
    removed: [],
    async put() {},
    async get() {
      return null;
    },
    async remove(key) {
      if (refuse.has(key)) throw new Error('bucket said no');
      this.removed.push(key);
    },
  };
}

let ctx = {};

const service = (storage) => new RetentionService(prisma).withStorage(storage ?? fakeStorage());

async function makeBooking({ confirmedStartAt, preferredStartAt = null, status = 'COMPLETED', profile = null }) {
  const token = randomUUID().replace(/-/g, '');
  return prisma.booking.create({
    data: {
      publicReference: `${tag}${Math.random().toString(36).slice(2, 5)}`.slice(0, 20).toUpperCase(),
      patientNameSnapshot: 'مريض احتفاظ',
      patientPhoneSnapshot: `0100${Math.floor(Math.random() * 900000 + 100000)}`,
      patientProfileId: profile,
      branchId: ctx.branch.id,
      branchServiceId: ctx.branchService.id,
      status,
      mode: 'REQUEST',
      idempotencyKey: randomUUID(),
      manageTokenHash: createHash('sha256').update(token).digest('hex'),
      manageTokenExpiresAt: new Date(Date.now() + 86_400_000),
      confirmedStartAt,
      confirmedEndAt: confirmedStartAt ? new Date(confirmedStartAt.getTime() + 1_800_000) : null,
      preferredStartAt,
    },
  });
}

async function addAttachment(booking, { deleted = false, key } = {}) {
  const id = randomUUID();
  const storageKey = key ?? `visit-attachments/${ctx.organization.id}/${booking.id}/${id}`;
  const row = await prisma.visitAttachment.create({
    data: {
      id,
      bookingId: booking.id,
      organizationId: ctx.organization.id,
      branchId: ctx.branch.id,
      kind: 'PRESCRIPTION',
      fileName: 'روشتة.pdf',
      mimeType: 'application/pdf',
      byteSize: 1200,
      sha256: createHash('sha256').update(id).digest('hex'),
      storageKey,
      deletedAt: deleted ? new Date() : null,
    },
  });
  return row;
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
  ctx = { gov, dist, village, organization, branch, medicalService, branchService };
});

after(async () => {
  // The organization cascade takes the branch, the service and its bookings' attachments with it; the bookings of the
  // test are deleted by id first so a failure to cascade cannot leave a patient row behind.
  await prisma.booking.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.dentalCase.deleteMany({ where: { organizationId: ctx.organization.id } });
  await prisma.physioPlan.deleteMany({ where: { organizationId: ctx.organization.id } });
  await prisma.branchService.deleteMany({ where: { branchId: ctx.branch.id } });
  await prisma.branch.deleteMany({ where: { organizationId: ctx.organization.id } });
  await prisma.organization.deleteMany({ where: { id: ctx.organization.id } });
  await prisma.medicalService.deleteMany({ where: { id: ctx.medicalService.id } });
  await prisma.village.deleteMany({ where: { id: ctx.village.id } });
  await prisma.district.deleteMany({ where: { id: ctx.dist.id } });
  await prisma.governorate.deleteMany({ where: { id: ctx.gov.id } });
  await prisma.$disconnect();
});

test('a booking exactly 24 months old is still inside the period; one millisecond older is not', async () => {
  const edge = await makeBooking({ confirmedStartAt: CUTOFF });
  const past = await makeBooking({ confirmedStartAt: new Date(CUTOFF.getTime() - 1) });

  const counts = await service().count(NOW);
  assert.equal(counts.bookings, 1, 'only the one past the line is counted');

  await service().run({ delete: true, now: NOW });
  assert.ok(await prisma.booking.findUnique({ where: { id: edge.id } }), 'the boundary booking is still there');
  assert.equal(await prisma.booking.findUnique({ where: { id: past.id } }), null, 'the older one is gone');
});

test('the dry run counts everything and deletes nothing', async () => {
  const old = await makeBooking({ confirmedStartAt: daysBefore(CUTOFF, 40) });
  const note = await prisma.visitNote.create({ data: { bookingId: old.id, branchId: ctx.branch.id, bodyAr: 'ملاحظة' } });
  const withBytes = await addAttachment(old);
  const softDeleted = await addAttachment(old, { deleted: true });

  const storage = fakeStorage();
  const counts = await service(storage).count(NOW);
  assert.ok(counts.bookings >= 1);
  assert.ok(counts.visitNotes >= 1);
  assert.ok(counts.attachmentsWithBytes >= 1);
  assert.equal(counts.oldest !== null, true);

  const run = await service(storage).run({ delete: false, now: NOW });
  assert.equal(run.mode, 'dry-run');
  assert.equal(run.deletedBookings, 0);
  assert.deepEqual(storage.removed, [], 'a dry run never touches the bucket');
  assert.ok(await prisma.booking.findUnique({ where: { id: old.id } }));
  assert.ok(await prisma.visitNote.findUnique({ where: { id: note.id } }));
  assert.ok(await prisma.visitAttachment.findUnique({ where: { id: withBytes.id } }));
  assert.ok(await prisma.visitAttachment.findUnique({ where: { id: softDeleted.id } }));
});

test('with the switch closed the job counts and says so, and deletes nothing even though rows are past the line', async () => {
  const old = await makeBooking({ confirmedStartAt: daysBefore(CUTOFF, 400) });
  process.env.RETENTION_DELETE_ENABLED = 'false';
  const beats = [];
  const jobs = new RetentionJobs(
    service(),
    new RetentionMessagesService(prisma),
    new RetentionAccountsService(prisma),
    { beat: (name, ok, note) => beats.push({ name, ok, note }) },
    prisma,
    { notify: async () => undefined },
  );
  await jobs.runOnce('cadence');
  assert.equal(beats.length, 1);
  assert.match(beats[0].note, /^dry-run:/);
  assert.ok(await prisma.booking.findUnique({ where: { id: old.id } }), 'nothing was deleted with the switch closed');
});

test('a booking with a payment, a dental case or a physio plan is never deleted', async () => {
  const paid = await makeBooking({ confirmedStartAt: daysBefore(CUTOFF, 700) });
  await prisma.payment.create({
    data: {
      bookingId: paid.id,
      provider: 'paymob',
      amountCents: 15000,
      currency: 'EGP',
      status: 'PAID',
      paidAt: new Date('2023-01-20T10:00:00.000Z'),
      expiresAt: new Date('2023-01-21T10:00:00.000Z'),
    },
  });
  const dental = await makeBooking({ confirmedStartAt: daysBefore(CUTOFF, 800) });
  await prisma.dentalCase.create({
    data: { organizationId: ctx.organization.id, branchId: ctx.branch.id, bookingId: dental.id, procedureAr: 'حشو', price: 800 },
  });
  const physio = await makeBooking({ confirmedStartAt: daysBefore(CUTOFF, 900) });
  await prisma.physioPlan.create({
    data: {
      organizationId: ctx.organization.id,
      branchId: ctx.branch.id,
      bookingId: physio.id,
      patientLabel: 'حالة',
      totalSessions: 10,
      price: 3000,
    },
  });

  const counts = await service().count(NOW);
  assert.ok(counts.keptForMoney >= 3, 'the three money bookings are counted as kept, not as work to do');

  await service().run({ delete: true, now: NOW });
  for (const row of [paid, dental, physio]) {
    assert.ok(await prisma.booking.findUnique({ where: { id: row.id } }), `${row.id} carries money and must stay`);
  }
});

test('a visit note and its attachments go with the booking, and the files leave the bucket first', async () => {
  const old = await makeBooking({ confirmedStartAt: daysBefore(CUTOFF, 100) });
  const note = await prisma.visitNote.create({ data: { bookingId: old.id, branchId: ctx.branch.id, bodyAr: 'روشتة' } });
  const file = await addAttachment(old);
  const removedEarlier = await addAttachment(old, { deleted: true });

  const storage = fakeStorage();
  const run = await service(storage).run({ delete: true, now: NOW });
  assert.ok(run.deletedBookings >= 1);
  assert.equal(await prisma.booking.findUnique({ where: { id: old.id } }), null);
  assert.equal(await prisma.visitNote.findUnique({ where: { id: note.id } }), null, 'the note went with the booking');
  assert.equal(await prisma.visitAttachment.findUnique({ where: { id: file.id } }), null);
  assert.equal(await prisma.visitAttachment.findUnique({ where: { id: removedEarlier.id } }), null);
  assert.deepEqual(storage.removed, [file.storageKey], 'only the file that still had bytes was removed from the bucket');
});

test('a file the bucket refuses to delete keeps its booking: no row is deleted while its bytes would be left behind', async () => {
  const old = await makeBooking({ confirmedStartAt: daysBefore(CUTOFF, 120) });
  const stuck = await addAttachment(old, { key: `visit-attachments/${ctx.organization.id}/${old.id}/stuck-${tag}` });

  const run = await service(fakeStorage(new Set([stuck.storageKey]))).run({ delete: true, now: NOW });
  assert.ok(run.failedBookings >= 1);
  assert.ok(await prisma.booking.findUnique({ where: { id: old.id } }), 'the booking waits for the next pass');
  assert.ok(await prisma.visitAttachment.findUnique({ where: { id: stuck.id } }));
});

test('a booking younger than the period is untouched even with the switch open', async () => {
  const young = await makeBooking({ confirmedStartAt: daysBefore(CUTOFF, -5) });
  await service().run({ delete: true, now: NOW });
  assert.ok(await prisma.booking.findUnique({ where: { id: young.id } }));
});

test('the pass works in batches and stops when there is nothing left', async () => {
  for (let i = 0; i < 5; i++) await makeBooking({ confirmedStartAt: daysBefore(CUTOFF, 500 + i) });
  const run = await service().run({ delete: true, now: NOW, batchSize: 2, maxBatches: 10 });
  assert.ok(run.batches >= 3, 'five bookings at two per batch take at least three passes');
  assert.equal(run.failedBookings, 0);
});

test('a patient profile left with no booking is counted, and never deleted', async () => {
  const profile = await prisma.patientProfile.create({
    data: { fullName: 'مريض ملف', phone: `0155${Math.floor(Math.random() * 900000 + 100000)}` },
  });
  const old = await makeBooking({ confirmedStartAt: daysBefore(CUTOFF, 60), profile: profile.id });

  const counts = await service().count(NOW);
  assert.ok(counts.profilesLeftBehind >= 1, 'the profile that would be left behind is visible in the numbers');

  await service().run({ delete: true, now: NOW });
  assert.equal(await prisma.booking.findUnique({ where: { id: old.id } }), null);
  assert.ok(await prisma.patientProfile.findUnique({ where: { id: profile.id } }), 'the profile is the patient’s, not the job’s');
});
