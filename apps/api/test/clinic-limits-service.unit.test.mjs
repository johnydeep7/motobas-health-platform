// «حدود الباقة»: the service that loads what the pure rule needs and turns a refusal into the owner's message.
// Run: node --test apps/api/test/clinic-limits-service.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { ClinicLimitsService } from '../dist/common/clinic-limits.service.js';

/**
 * A prisma stand-in with one clinic's row and its two counts, and a plans stand-in carrying the caps the panel saved.
 * `used` records which client the counts were asked of, so a test can prove a caller inside a transaction counts there.
 */
const fakePrisma = ({ organization = { plan: 'FREE', planStageKey: 'START' }, branches = 1, members = 3 } = {}) => {
  const used = { count: [] };
  const client = {
    organization: { findUnique: async () => organization },
    branch: {
      count: async () => {
        used.count.push('branch');
        return branches;
      },
    },
    organizationMembership: {
      count: async () => {
        used.count.push('membership');
        return members;
      },
    },
  };
  return { used, ...client };
};

const plansWith = (freeBranchCap, freeStaffCap) => ({ read: async () => ({ freeBranchCap, freeStaffCap }) });

test('a free clinic that holds its one branch may not open a second', async () => {
  const service = new ClinicLimitsService(fakePrisma({ branches: 1 }), plansWith(1, 3));
  const check = await service.branchCheck('org-1');
  assert.equal(check.allowed, false);
  assert.equal(check.cap, 1);
  assert.equal(check.count, 1);
  assert.equal(check.grandfathered, false);
  assert.match(check.messageAr, /فرع/);
});

test('a free clinic on its second member may add the third, and the fourth is refused', async () => {
  const room = new ClinicLimitsService(fakePrisma({ members: 2 }), plansWith(1, 3));
  assert.equal((await room.staffCheck('org-1')).allowed, true);

  const full = new ClinicLimitsService(fakePrisma({ members: 3 }), plansWith(1, 3));
  assert.equal((await full.staffCheck('org-1')).allowed, false);
});

test('a clinic already over the cap keeps what it has and is reported as grandfathered', async () => {
  const service = new ClinicLimitsService(fakePrisma({ members: 5 }), plansWith(1, 3));
  const check = await service.staffCheck('org-1');
  assert.equal(check.allowed, false);
  assert.equal(check.grandfathered, true);
  assert.equal(check.count, 5);
});

test('the caps come from the settings, not from a constant in the code', async () => {
  const wide = new ClinicLimitsService(fakePrisma({ branches: 3, members: 9 }), plansWith(4, 10));
  assert.equal((await wide.branchCheck('org-1')).allowed, true);
  assert.equal((await wide.staffCheck('org-1')).allowed, true);
});

test('a clinic whose row cannot be read is never refused', async () => {
  const service = new ClinicLimitsService(fakePrisma({ organization: null, branches: 9, members: 9 }), plansWith(1, 3));
  const check = await service.branchCheck('org-1');
  assert.equal(check.allowed, true);
  assert.equal(check.cap, null);
});

test('a refused branch throws with the code and the owner-facing message, and an allowed one throws nothing', async () => {
  const refused = new ClinicLimitsService(fakePrisma({ branches: 1 }), plansWith(1, 3));
  await assert.rejects(
    () => refused.assertBranchAllowed('org-1'),
    (error) => {
      assert.equal(error.getStatus(), 400);
      assert.equal(error.getResponse().code, 'BRANCH_LIMIT');
      assert.match(error.getResponse().messageAr, /فرع/);
      return true;
    },
  );

  const allowed = new ClinicLimitsService(fakePrisma({ branches: 0 }), plansWith(1, 3));
  await allowed.assertBranchAllowed('org-1');
});

test('a refused membership throws with its own code, and an allowed one throws nothing', async () => {
  const refused = new ClinicLimitsService(fakePrisma({ members: 3 }), plansWith(1, 3));
  await assert.rejects(
    () => refused.assertStaffAllowed('org-1'),
    (error) => {
      assert.equal(error.getResponse().code, 'STAFF_LIMIT');
      assert.match(error.getResponse().messageAr, /حساب/);
      return true;
    },
  );

  const allowed = new ClinicLimitsService(fakePrisma({ members: 1 }), plansWith(1, 3));
  await allowed.assertStaffAllowed('org-1');
});

test('a caller inside a transaction counts inside that transaction, not on the root client', async () => {
  const root = fakePrisma({ branches: 1 });
  const tx = fakePrisma({ branches: 0 });
  const service = new ClinicLimitsService(root, plansWith(1, 3));

  await service.assertBranchAllowed('org-1', tx);
  assert.deepEqual(tx.used.count, ['branch', 'membership']);
  assert.deepEqual(root.used.count, [], 'the root client was never asked');
});
