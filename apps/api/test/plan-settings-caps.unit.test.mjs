// «حدود الباقة المجانية» في الإعدادات: الحدّان بيتقرأوا، بيتحفظوا، وبيتسجلوا في سجل المراجعة بنفس القيمة اللي اتغيرت.
// Run: node --test apps/api/test/plan-settings-caps.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { PlanSettingsService } from '../dist/plan-settings/plan-settings.service.js';
import {
  FREE_BRANCH_CAP_DEFAULT,
  FREE_BRANCH_CAP_MAX,
  FREE_STAFF_CAP_DEFAULT,
  FREE_STAFF_CAP_MAX,
} from '../dist/plan-settings/plan-settings.defaults.js';

/**
 * A prisma stand-in: the platform's own row and the three level rows, and a transaction that records what it was asked to
 * write instead of writing it.
 */
const fakePrisma = ({ row = null, rows = [] } = {}) => {
  const calls = { upserts: [], audits: [] };
  const tx = {
    planSettings: {
      upsert: async (args) => {
        calls.upserts.push(args);
      },
    },
    clinicPlanSettings: {
      upsert: async (args) => {
        calls.upserts.push(args);
      },
    },
    auditLog: {
      create: async (args) => {
        calls.audits.push(args.data);
      },
    },
  };
  return {
    calls,
    planSettings: { findUnique: async () => row },
    clinicPlanSettings: { findMany: async () => rows },
    $transaction: async (fn) => fn(tx),
  };
};

test('the panel reads the shipped caps when nobody has set them, and says they are the defaults', async () => {
  const panel = await new PlanSettingsService(fakePrisma()).readForAdmin();
  assert.equal(panel.freeBranchCap, FREE_BRANCH_CAP_DEFAULT);
  assert.equal(panel.freeStaffCap, FREE_STAFF_CAP_DEFAULT);
  assert.equal(panel.freeBranchCapIsDefault, true);
  assert.equal(panel.freeStaffCapIsDefault, true);
  // The screen prints these beside the fields, so a save can never be typed past a limit it cannot see.
  assert.equal(panel.limits.freeBranchCapMax, FREE_BRANCH_CAP_MAX);
  assert.equal(panel.limits.freeStaffCapMax, FREE_STAFF_CAP_MAX);
});

test('a cap the owner set is the one the panel shows, and it is no longer called a default', async () => {
  const prisma = fakePrisma({ row: { id: 'platform', freeBranchCap: 2, freeStaffCap: 5 } });
  const panel = await new PlanSettingsService(prisma).readForAdmin();
  assert.equal(panel.freeBranchCap, 2);
  assert.equal(panel.freeStaffCap, 5);
  assert.equal(panel.freeBranchCapIsDefault, false);
  assert.equal(panel.freeStaffCapIsDefault, false);
});

test('saving a new branch cap writes it and one audit row that carries before and after', async () => {
  const prisma = fakePrisma();
  const after = await new PlanSettingsService(prisma).update('admin-1', { freeBranchCap: 2, reason: 'توسيع الباقة' });

  assert.equal(after.changed, 1);
  assert.equal(prisma.calls.upserts.length, 1);
  const upsert = prisma.calls.upserts[0];
  assert.equal(upsert.create.freeBranchCap, 2, 'a row that does not exist yet is created with the new value');
  assert.equal(upsert.update.freeBranchCap, 2);
  assert.equal(upsert.update.updatedBy, 'admin-1');

  assert.equal(prisma.calls.audits.length, 1);
  const audit = prisma.calls.audits[0];
  assert.equal(audit.entityType, 'PlanSettings');
  assert.equal(audit.metadata.field, 'freeBranchCap');
  assert.equal(audit.metadata.from, FREE_BRANCH_CAP_DEFAULT);
  assert.equal(audit.metadata.to, 2);
  assert.equal(audit.reason, 'توسيع الباقة');
});

test('saving the value it already has moves nothing: no write, no audit row', async () => {
  const prisma = fakePrisma({ row: { id: 'platform', freeStaffCap: 4 } });
  const after = await new PlanSettingsService(prisma).update('admin-1', { freeStaffCap: 4 });
  assert.equal(after.changed, 0);
  assert.equal(prisma.calls.upserts.length, 0);
  assert.equal(prisma.calls.audits.length, 0);
});

test('the two caps in one save are two changes and two audit rows', async () => {
  const prisma = fakePrisma();
  const after = await new PlanSettingsService(prisma).update('admin-1', { freeBranchCap: 3, freeStaffCap: 8 });
  assert.equal(after.changed, 2);
  assert.equal(prisma.calls.audits.length, 2);
  assert.deepEqual(
    prisma.calls.audits.map((audit) => audit.metadata.field),
    ['freeBranchCap', 'freeStaffCap'],
  );
});

test('the site is not told the caps, and the money stays hidden while the switch is off', async () => {
  const prisma = fakePrisma({ row: { id: 'platform', showPricesOnSite: false, setupFeeEgp: 500, freePilotClinics: 10 } });
  const published = await new PlanSettingsService(prisma).readPublic();
  assert.equal(published.pricesVisible, false);
  assert.equal(published.setupFeeEgp, null);
  assert.equal(published.freePilotClinics, null);
  assert.equal('trialDays' in published, false, 'the public answer carries no trial length');
  assert.equal('freeBranchCap' in published, false);
  assert.equal('freeStaffCap' in published, false);
});
