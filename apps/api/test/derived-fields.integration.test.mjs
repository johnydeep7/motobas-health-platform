// «حقول محسوبة»: the pregnancy dates the visit screen works out for itself.
// Run: node --test apps/api/test/derived-fields.integration.test.mjs (after `npm run build:contracts`)
//
// This lives in the integration shard on purpose: `packages/contracts` is not measured by any coverage run today, and
// the shard is the only place a file's lines are counted (`test:integration:coverage` → c8 over `*.integration.test.mjs`).
// A `*.unit.test.mjs` twin would pass and still leave the file at 0%.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  eddFromLmp,
  gestationalAge,
  gestationalAgeAr,
  derivedValue,
  DERIVED_RULES,
  DERIVED_RULE_AR,
  isDerivedRule,
  PREGNANCY_DAYS,
} from '../../../packages/contracts/dist/derived-fields.js';

test('the due date is the last period plus 280 days, and it lands on a real date', () => {
  assert.equal(PREGNANCY_DAYS, 280);
  assert.equal(eddFromLmp('2026-01-01'), '2026-10-08');
  // A leap day start still counts plain days, never a month arithmetic that drifts.
  assert.equal(eddFromLmp('2024-02-29'), '2024-12-05');
  assert.equal(eddFromLmp(''), null);
  assert.equal(eddFromLmp('01/01/2026'), null);
});

test('the gestational age is counted in weeks and days from the last period', () => {
  assert.deepEqual(gestationalAge('2026-01-01', '2026-06-20'), { weeks: 24, days: 2 });
  assert.deepEqual(gestationalAge('2026-01-01', '2026-01-22'), { weeks: 3, days: 0 });
  // A last period after the day in question is not a pregnancy yet: the screen says nothing instead of a negative.
  assert.equal(gestationalAge('2026-07-01', '2026-06-20'), null);
});

test('the Arabic line reads like a clinic writes it', () => {
  assert.equal(gestationalAgeAr({ weeks: 24, days: 2 }), '24 أسبوع و2 يومين');
  assert.equal(gestationalAgeAr({ weeks: 24, days: 0 }), '24 أسبوع');
  assert.equal(gestationalAgeAr({ weeks: 0, days: 3 }), '3 أيام');
  assert.equal(gestationalAgeAr({ weeks: 12, days: 11 }), '12 أسبوع و11 يومًا');
  assert.equal(gestationalAgeAr(null), null);
});

test('a derived field shows nothing until the field it reads has an answer', () => {
  assert.equal(derivedValue('EDD_FROM_LMP', '2026-01-01', '2026-06-20'), '2026-10-08');
  assert.equal(derivedValue('GESTATIONAL_AGE_FROM_LMP', '2026-01-01', '2026-06-20'), '24 أسبوع و2 يومين');
  assert.equal(derivedValue('EDD_FROM_LMP', '', '2026-06-20'), null);
  assert.equal(derivedValue('EDD_FROM_LMP', undefined, '2026-06-20'), null);
  assert.equal(derivedValue('SOMETHING_ELSE', '2026-01-01', '2026-06-20'), null);
});

test('every rule names itself in the panel, and only a rule the code knows is a rule', () => {
  assert.deepEqual([...DERIVED_RULES], ['EDD_FROM_LMP', 'GESTATIONAL_AGE_FROM_LMP']);
  for (const rule of DERIVED_RULES) {
    assert.ok(DERIVED_RULE_AR[rule].labelAr.length > 0, 'the panel has a name for it');
    assert.ok(DERIVED_RULE_AR[rule].needsAr.length > 0, 'and says which answer it reads');
    assert.equal(isDerivedRule(rule), true);
  }
  assert.equal(isDerivedRule('SOMETHING_ELSE'), false);
  assert.equal(isDerivedRule(undefined), false);
});

test('a key shaped like a day but not a real date reads as nothing, and the first days are days', () => {
  assert.equal(eddFromLmp('2026-13-45'), null, 'the shape is right, the date is not');
  assert.equal(gestationalAge('2026-01-01', '2026-13-45'), null);
  assert.equal(gestationalAge('01/01/2026', '2026-06-20'), null);
  assert.equal(gestationalAgeAr({ weeks: 0, days: 1 }), '1 يوم');
  assert.equal(gestationalAgeAr({ weeks: 0, days: 2 }), '2 يومين');
});
