// «ميزة الباقة»: whether a feature is open for one clinic — the platform switch and the clinic's stage, both.
// Run: node --test apps/api/test/clinic-feature-gate.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { clinicFeatureOpen, isSoldFeature, SOLD_FEATURE_STAGE } from '../dist/common/clinic-feature.js';

/** A prisma stand-in: the clinic row, and the placement the panel saved for the feature. */
const prismaFor = ({ plan = 'FREE', planStageKey = null, placedAt = undefined } = {}) => ({
  organization: { findUnique: async () => ({ plan, planStageKey }) },
  planFeature: { findUnique: async () => (placedAt === undefined ? null : { stageKey: placedAt }) },
});
const missingOrg = { organization: { findUnique: async () => null }, planFeature: { findUnique: async () => null } };

test('a feature that is not sold per clinic answers open: its own switch is the only gate', async () => {
  for (const key of ['DIRECTORY_MAP', 'FACILITY_CARD_PHOTO', 'ADS_SEARCH_TOP', 'FEATURED_PLACEMENT']) {
    assert.equal(isSoldFeature(key), false, key);
    assert.equal(await clinicFeatureOpen(prismaFor({ plan: 'FREE' }), 'org-1', key), true, key);
  }
});

test('a clinic on «بداية ميعاد» does not get a feature sold in «مشترك ميعاد»', async () => {
  const prisma = prismaFor({ plan: 'FREE' });
  assert.equal(await clinicFeatureOpen(prisma, 'org-1', 'HOURLY_REPORTS'), false);
  assert.equal(await clinicFeatureOpen(prisma, 'org-1', 'PATIENT_ACCOUNT'), false, 'and not one sold higher up either');
});

test('a clinic on «مشترك ميعاد» gets it, and keeps everything below it', async () => {
  const prisma = prismaFor({ plan: 'TIER_1', planStageKey: 'SUBSCRIBER' });
  assert.equal(await clinicFeatureOpen(prisma, 'org-1', 'HOURLY_REPORTS'), true);
  assert.equal(await clinicFeatureOpen(prisma, 'org-1', 'VISIT_LOG'), true);
  assert.equal(await clinicFeatureOpen(prisma, 'org-1', 'SPECIALTY_VISIT_FORMS'), false, 'a growth-stage feature is still above it');
});

test('the stage the panel saved beats the stage the code ships', async () => {
  // The owner moved the hourly report down to «بداية ميعاد» in the panel: a free clinic now gets it.
  const prisma = prismaFor({ plan: 'FREE', placedAt: 'START' });
  assert.equal(await clinicFeatureOpen(prisma, 'org-1', 'HOURLY_REPORTS'), true);
  // And a placement on a stage the code does not carry is treated as unplaced, never as "closed for everyone".
  const broken = prismaFor({ plan: 'FREE', placedAt: 'A_STAGE_THAT_WENT_AWAY' });
  assert.equal(await clinicFeatureOpen(broken, 'org-1', 'HOURLY_REPORTS'), true);
});

test('a clinic that cannot be read answers open, so a missing row never closes a feature on a paying clinic', async () => {
  assert.equal(await clinicFeatureOpen(missingOrg, 'org-1', 'HOURLY_REPORTS'), true);
  assert.equal(await clinicFeatureOpen(prismaFor(), null, 'HOURLY_REPORTS'), true, 'no clinic in scope at all');
  assert.equal(await clinicFeatureOpen(prismaFor(), undefined, 'HOURLY_REPORTS'), true);
});

test('every sold feature names a stage the code carries', () => {
  const stages = new Set(['START', 'SUBSCRIBER', 'SUPPORT', 'YOURS']);
  for (const [key, stage] of Object.entries(SOLD_FEATURE_STAGE)) assert.ok(stages.has(stage), `${key} → ${stage}`);
});
