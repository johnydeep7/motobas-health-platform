// «مرفقات الزيارة»: لما الباكِت يرفض الحذف. الحذف بيتجرّب مرتين، وبعد كده الأثر بيتسجّل على صف المرفق وفي الـaudit —
// وسحب الموافقة بيمشي عادي، لأن سحب المريض مش بيتوقف على مزاج الباكِت.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import serviceModule from '../dist/visit-attachments/visit-attachments.service.js';
import storageModule from '../dist/visit-attachments/attachment-storage.js';

const { removeObject } = storageModule;
const { VisitAttachmentsService } = serviceModule;

const hash = (value) => createHash('sha256').update(value).digest('hex');

function fakePrisma(seed = {}) {
  const writes = { attachment: [], audit: [], consent: [] };
  return {
    writes,
    organization: { findUnique: async () => ({ attachmentsEnabled: true }) },
    booking: {
      findUnique: async () =>
        seed.booking ?? {
          id: 'bk1',
          publicReference: 'REF1',
          status: 'COMPLETED',
          branchId: 'br1',
          manageTokenHash: hash('t'),
          manageTokenExpiresAt: new Date(Date.now() + 60_000),
          branchService: { branch: { organizationId: 'org1' } },
        },
    },
    visitAttachment: {
      findFirst: async () => ({ id: 'a1', storageKey: 'visit-attachments/org1/bk1/a1' }),
      findMany: async () => [
        { id: 'a1', storageKey: 'visit-attachments/org1/bk1/a1' },
        { id: 'a2', storageKey: 'visit-attachments/org1/bk1/a2' },
      ],
      update: async (args) => {
        writes.attachment.push(args);
        return { id: args.where.id };
      },
      updateMany: async () => ({ count: 2 }),
    },
    visitAttachmentConsent: {
      findFirst: async () => ({ id: 'c1', version: 'v1', channel: 'PATIENT_PAGE', acceptedAt: new Date() }),
      update: async (args) => {
        writes.consent.push(args);
        return args;
      },
    },
    auditLog: {
      create: async (args) => {
        writes.audit.push(args.data);
        return args.data;
      },
    },
    $transaction: async (fn) => fn({ ...fakePrisma(seed), writes }),
  };
}

const features = (on = true) => ({ isOn: async () => on });

/** A bucket that refuses to delete, and counts the tries. */
function stubbornStorage(failures = 2) {
  const tries = [];
  return {
    tries,
    storage: () => ({
      kind: 'MEMORY',
      put: async () => {},
      get: async () => null,
      remove: async (key) => {
        tries.push(key);
        if (tries.length <= failures) throw new Error('bucket refused');
      },
    }),
  };
}

test('a delete that works first time leaves no orphan behind', async () => {
  const bucket = stubbornStorage(0);
  const prisma = fakePrisma();
  const service = new VisitAttachmentsService(prisma, features()).withStorage(bucket.storage());
  assert.deepEqual(await service.remove('u1', 'org1', 'br1', 'bk1', 'a1'), { removed: true });
  assert.equal(bucket.tries.length, 1);
  assert.equal(
    prisma.writes.audit.some((a) => a.action === 'VISIT_ATTACHMENT_OBJECT_ORPHANED'),
    false,
  );
});

test('a delete that fails once is retried at once, and nothing is recorded', async () => {
  const bucket = stubbornStorage(1);
  const prisma = fakePrisma();
  const service = new VisitAttachmentsService(prisma, features()).withStorage(bucket.storage());
  await service.remove('u1', 'org1', 'br1', 'bk1', 'a1');
  assert.equal(bucket.tries.length, 2);
  assert.equal(
    prisma.writes.audit.some((a) => a.action === 'VISIT_ATTACHMENT_OBJECT_ORPHANED'),
    false,
  );
});

test('a delete that fails twice marks the row and writes the orphan in the audit', async () => {
  const bucket = stubbornStorage(2);
  const prisma = fakePrisma();
  const service = new VisitAttachmentsService(prisma, features()).withStorage(bucket.storage());
  assert.deepEqual(await service.remove('u1', 'org1', 'br1', 'bk1', 'a1'), { removed: true });
  assert.equal(bucket.tries.length, 2, 'exactly two tries, not a loop that hammers the bucket');
  const marked = prisma.writes.attachment.find((w) => w.data.orphanedAt);
  assert.ok(marked, 'the row carries orphanedAt so one query lists the leftovers');
  assert.equal(marked.data.orphanedReason, 'VISIT_ATTACHMENT_DELETED');
  const orphan = prisma.writes.audit.find((a) => a.action === 'VISIT_ATTACHMENT_OBJECT_ORPHANED');
  assert.equal(orphan.entityId, 'a1');
  assert.equal(orphan.metadata.storageKey, 'visit-attachments/org1/bk1/a1');
});

test('a withdrawal still stands when the bucket refuses every delete', async () => {
  const bucket = stubbornStorage(99);
  const prisma = fakePrisma();
  const service = new VisitAttachmentsService(prisma, features()).withStorage(bucket.storage());
  const answer = await service.withdrawConsent('REF1', 't');
  assert.deepEqual(answer, { ok: true, already: false, removed: 2 }, 'the patient is told their withdrawal went through');
  const orphans = prisma.writes.attachment.filter((w) => w.data.orphanedAt);
  assert.equal(orphans.length, 2, 'both files are marked for cleanup');
  assert.equal(prisma.writes.audit.filter((a) => a.action === 'VISIT_ATTACHMENT_OBJECT_ORPHANED').length, 2);
  assert.equal(bucket.tries.length, 4, 'two files, two tries each');
});

test('with no bucket at all there is nothing to delete, and nothing is called a leak', async () => {
  const prisma = fakePrisma();
  assert.equal(await removeObject(null, 'anything'), true);
  assert.equal(prisma.writes.audit.length, 0);
});
