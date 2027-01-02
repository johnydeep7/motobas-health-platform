// «تصدير كل بيانات العيادة»: عضو العيادة بس هو اللي يقراه.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ClinicExportService } from '../dist/clinic-export/clinic-export.service.js';

function fakePrisma({ membership = null } = {}) {
  const empty = { findMany: async () => [], findUnique: async () => null };
  return {
    organizationMembership: { findFirst: async () => membership, findMany: async () => [] },
    organization: { findUnique: async () => ({ id: 'org1', name: 'عيادة', type: 'CLINIC', plan: 'FREE' }) },
    branch: { findMany: async () => [{ id: 'b1', name: 'فرع' }] },
    branchService: empty,
    availabilitySlot: empty,
    booking: empty,
    directoryListing: empty,
  };
}

test('a person who is not a member of the clinic is refused', async () => {
  const service = new ClinicExportService(fakePrisma({ membership: null }));
  await assert.rejects(() => service.export('u1', 'org1'), /Not a member/);
});

test('a member gets the clinic document', async () => {
  const service = new ClinicExportService(fakePrisma({ membership: { role: 'OWNER', branchId: null } }));
  const doc = await service.export('u1', 'org1');
  assert.equal(doc.organization.id, 'org1');
  assert.equal(doc.branches.length, 1);
  assert.deepEqual(doc.bookings, []);
  assert.ok(doc.exportedAt);
});
