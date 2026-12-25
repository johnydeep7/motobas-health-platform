// «خطط العيادة»: what a database that never saved a level reads, and the words built out of it.
// Run: node --test apps/api/test/plan-settings.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAN_FEATURES_AR,
  PLAN_NAME_AR,
  TRIAL_DAYS_DEFAULT,
  buildPlanLevels,
  isClinicPlanKey,
  planLevelOf,
  planPriceText,
  reportsUpgradeMessage,
} from '../dist/plan-settings/plan-settings.defaults.js';

test('the trial ships at four weeks, the number the pilot pack was written with', () => {
  assert.equal(TRIAL_DAYS_DEFAULT, 28);
});

test('a database that never saved a level shows the three names the panel already used, and no price at all', () => {
  const levels = buildPlanLevels();
  assert.deepEqual(
    levels.map((level) => level.plan),
    ['FREE', 'TIER_1', 'TIER_2'],
    'all three, in the order a clinic climbs them',
  );
  assert.deepEqual(
    levels.map((level) => level.nameAr),
    [PLAN_NAME_AR.FREE, PLAN_NAME_AR.TIER_1, PLAN_NAME_AR.TIER_2],
  );
  assert.deepEqual(
    levels.map((level) => level.featuresAr),
    [PLAN_FEATURES_AR.FREE, PLAN_FEATURES_AR.TIER_1, PLAN_FEATURES_AR.TIER_2],
  );
  assert.ok(
    levels.every((level) => level.monthlyPriceEgp === null),
    'an unset price stays unset: nothing here invents a number',
  );
});

test('a row that saved only a price keeps the shipped name and lines', () => {
  const levels = buildPlanLevels([{ plan: 'TIER_1', monthlyPriceEgp: 450 }]);
  const tier1 = planLevelOf(levels, 'TIER_1');
  assert.equal(tier1.monthlyPriceEgp, 450);
  assert.equal(tier1.nameAr, PLAN_NAME_AR.TIER_1);
  assert.equal(tier1.featuresAr, PLAN_FEATURES_AR.TIER_1);
});

test('blank text falls back to the default instead of blanking the card', () => {
  const levels = buildPlanLevels([{ plan: 'FREE', nameAr: '   ', featuresAr: '' }]);
  const free = planLevelOf(levels, 'FREE');
  assert.equal(free.nameAr, PLAN_NAME_AR.FREE);
  assert.equal(free.featuresAr, PLAN_FEATURES_AR.FREE);
});

test('a renamed level is what every screen reads, and the order never depends on the rows', () => {
  const levels = buildPlanLevels([
    { plan: 'TIER_2', nameAr: 'الباقة الكبيرة' },
    { plan: 'TIER_1', nameAr: 'الباقة الأولى' },
  ]);
  assert.deepEqual(
    levels.map((level) => level.plan),
    ['FREE', 'TIER_1', 'TIER_2'],
  );
  assert.equal(planLevelOf(levels, 'TIER_1').nameAr, 'الباقة الأولى');
  assert.equal(planLevelOf(levels, 'TIER_2').nameAr, 'الباقة الكبيرة');
});

test('a price reads with its currency, and an unset one says «غير محدد» rather than a zero', () => {
  assert.equal(planPriceText(450), '450 جنيه في الشهر');
  assert.equal(planPriceText(0), '0 جنيه في الشهر');
  assert.equal(planPriceText(null), 'غير محدد');
});

test('the refusal a free clinic reads names the level that opens the reports, in his own words', () => {
  const shipped = reportsUpgradeMessage(buildPlanLevels());
  assert.match(shipped, /من المستوى الأول/);
  assert.ok(shipped.includes(PLAN_FEATURES_AR.TIER_1), 'the level’s own lines are in the sentence');
  assert.match(shipped, /اطلب من إدارة ميعاد ترقية خطة العيادة/);

  const renamed = reportsUpgradeMessage(buildPlanLevels([{ plan: 'TIER_1', nameAr: 'الباقة الأولى', featuresAr: 'تقارير الشهر كله.' }]));
  assert.match(renamed, /من الباقة الأولى: تقارير الشهر كله\./);
  assert.ok(!renamed.includes('المستوى الأول'), 'the old name is gone, not left behind in a second sentence');
});

test('only the three keys are plans', () => {
  assert.ok(isClinicPlanKey('FREE'));
  assert.ok(isClinicPlanKey('TIER_2'));
  assert.ok(!isClinicPlanKey('GOLD'));
  assert.ok(!isClinicPlanKey(null));
  assert.ok(!isClinicPlanKey(3));
});
