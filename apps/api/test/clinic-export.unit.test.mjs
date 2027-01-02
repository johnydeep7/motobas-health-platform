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

test('a member tied to one branch exports only that branch', async () => {
  let branchWhere = null;
  const prisma = {
    organizationMembership: { findFirst: async () => ({ role: 'STAFF', branchId: 'b1' }), findMany: async () => [] },
    organization: { findUnique: async () => ({ id: 'org1', name: 'عيادة' }) },
    branch: {
      findMany: async ({ where }) => {
        branchWhere = where;
        return [{ id: 'b1', name: 'فرع' }];
      },
    },
    branchService: { findMany: async () => [{ id: 's1', branchId: 'b1', price: 100 }] },
    availabilitySlot: { findMany: async () => [] },
    booking: { findMany: async () => [{ id: 'bk1', publicReference: 'MTB-1' }] },
    directoryListing: { findMany: async () => [] },
  };
  const service = new ClinicExportService(prisma);
  const doc = await service.export('u2', 'org1');
  assert.deepEqual(branchWhere, { organizationId: 'org1', id: 'b1' });
  assert.equal(doc.services.length, 1);
  assert.equal(doc.bookings[0].publicReference, 'MTB-1');
});

test('the controller hands the caller and the clinic id to the service', async () => {
  const { ClinicExportController } = await import('../dist/clinic-export/clinic-export.controller.js');
  const seen = [];
  const controller = new ClinicExportController({ export: async (u, o) => (seen.push([u, o]), { ok: true }) });
  const out = await controller.export({ authUser: { id: 'u9' } }, 'org9');
  assert.deepEqual(seen, [['u9', 'org9']]);
  assert.deepEqual(out, { ok: true });
});

test('the module wires the controller and the service', async () => {
  const { ClinicExportModule } = await import('../dist/clinic-export/clinic-export.module.js');
  const { ClinicExportController } = await import('../dist/clinic-export/clinic-export.controller.js');
  assert.equal(typeof ClinicExportModule, 'function');
  assert.equal(typeof ClinicExportController, 'function');
});
