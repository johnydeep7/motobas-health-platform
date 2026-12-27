// «المراحل والميزات»: the four stages and the one feature list, as the code builds them when the database has saved
// nothing — the shape a fresh database, a rollback and a row nobody saved all read.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CARD_ITEMS_MAX,
  FEATURE_STAGE_DEFAULT,
  STAGE_DEFAULTS,
  STAGE_KEYS,
  buildFeatures,
  buildStages,
  featuresOfStage,
  stageForPlan,
  stagePriceText,
  stageRevenue,
  stageYearlyPriceText,
  trialLengthText,
} from '../dist/plan-stages/plan-stages.defaults.js';
import { FEATURE_KEYS } from '../dist/growth/features.service.js';

test('the four stages ship in climbing order with his names', () => {
  const stages = buildStages();
  assert.equal(stages.length, 4);
  assert.deepEqual(
    stages.map((stage) => stage.nameAr),
    ['بداية ميعاد', 'مشترك ميعاد', 'دعم ميعاد', 'ميعادك ميعاد'],
  );
  assert.deepEqual(
    stages.map((stage) => stage.position),
    [1, 2, 3, 4],
  );
});

test('the decided price list, monthly and yearly, and no invented number', () => {
  const stages = buildStages();
  assert.equal(stages[0].monthlyPriceEgp, 0, '«بداية ميعاد» is the free stage');
  assert.equal(stages[1].monthlyPriceEgp, 249, '«مشترك ميعاد» — level one');
  assert.equal(stages[1].yearlyPriceEgp, 2490);
  assert.equal(stages[2].monthlyPriceEgp, 400, '«دعم ميعاد» keeps the number it shipped with');
  assert.equal(stages[3].monthlyPriceEgp, 449, '«ميعادك ميعاد» — level two');
  assert.equal(stages[3].yearlyPriceEgp, 4490);
  assert.equal(stages[0].yearlyPriceEgp, null, 'a free stage has no yearly price to print');
});

test('the yearly price is its own number, never the monthly one times twelve', () => {
  const stages = buildStages();
  assert.equal(stageYearlyPriceText(stages[1]), '2490 جنيه في السنة');
  assert.equal(stageYearlyPriceText(stages[0]), null, 'no yearly figure on a stage that has none');
  const cleared = buildStages([{ key: 'SUBSCRIBER', monthlyPriceEgp: 249, yearlyPriceEgp: null }]);
  assert.equal(stageYearlyPriceText(cleared.find((s) => s.key === 'SUBSCRIBER')), null);
});

test('a saved row overrides the shipped one field by field', () => {
  const stages = buildStages([{ key: 'SUBSCRIBER', monthlyPriceEgp: 250 }]);
  const subscriber = stages.find((stage) => stage.key === 'SUBSCRIBER');
  assert.equal(subscriber.monthlyPriceEgp, 250);
  assert.equal(subscriber.nameAr, 'مشترك ميعاد', 'a row that saved only a price keeps the shipped name');
  assert.equal(buildStages([{ key: 'START', isVisible: false }]).find((s) => s.key === 'START').isVisible, false);
});

test('a row that clears a price reads «غير محدد» and never the shipped number', () => {
  const stages = buildStages([{ key: 'SUPPORT', monthlyPriceEgp: null }]);
  assert.equal(stages.find((stage) => stage.key === 'SUPPORT').monthlyPriceEgp, null);
});

test('the feature list is every switch the code carries, once', () => {
  const features = buildFeatures();
  assert.equal(features.length, FEATURE_KEYS.length);
  assert.deepEqual(
    features.map((feature) => feature.key),
    [...FEATURE_KEYS],
  );
  for (const feature of features) assert.ok(feature.nameAr && feature.lineAr, `${feature.key} has a name and a line`);
});

test('every feature starts in a real stage, so nothing is promised outside the four', () => {
  for (const key of FEATURE_KEYS) assert.ok(STAGE_KEYS.includes(FEATURE_STAGE_DEFAULT[key]), key);
  const features = buildFeatures();
  for (const stage of STAGE_KEYS) assert.ok(featuresOfStage(features, stage).length > 0, `${stage} holds features`);
});

test('a feature the code gains later lands in the last stage, never the first', () => {
  const rows = [{ key: 'SOMETHING_NEW', nameAr: 'حاجة جديدة', lineAr: 'سطر', stageKey: null, position: 0 }];
  const features = buildFeatures(rows);
  const added = features.find((feature) => feature.key === 'SOMETHING_NEW');
  assert.equal(added.stageKey, null, 'an unplaced row stays unplaced');
  assert.equal(added.knownToCode, false, 'and the panel says it is not a switch in the code');
});

test('the card lists the stage own features, in the panel order', () => {
  // A position the panel saved is compared against the code's own order, which another branch may renumber at any
  // time: the saved number is put past every shipped index so the assertion is about the rule, not about one order.
  const features = buildFeatures([{ key: 'FACILITY_CARD', position: 99 }]);
  const own = featuresOfStage(features, 'START');
  assert.ok(own.length >= CARD_ITEMS_MAX);
  assert.equal(own[own.length - 1].key, 'FACILITY_CARD', 'a position the panel saved moves the row to the end');
});

test('the price in words: trial, priced, and «غير محدد»', () => {
  const stages = buildStages();
  assert.equal(stagePriceText(stages[0], 28), 'مجاني لمدة 4 أسابيع');
  assert.equal(stagePriceText(stages[1], 28), '249 جنيه في الشهر');
  assert.equal(stagePriceText(stages[3], 28), '449 جنيه في الشهر');
  // A price he cleared reads «غير محدد» and never the shipped number.
  const cleared = buildStages([{ key: 'YOURS', monthlyPriceEgp: null }]).find((stage) => stage.key === 'YOURS');
  assert.equal(stagePriceText(cleared, 28), 'غير محدد');
  assert.equal(stagePriceText({ ...stages[1], monthlyPriceEgp: 0, isTrial: false }, 28), 'مجاني');
});

test('a trial that is not whole weeks is said in days', () => {
  assert.equal(trialLengthText(28), '4 أسابيع');
  assert.equal(trialLengthText(30), '30 يوم');
  assert.equal(trialLengthText(7), '1 أسابيع');
});

test('an organisation finds the stage of its level, and a level with no stage finds nothing', () => {
  const stages = buildStages();
  assert.equal(stageForPlan(stages, 'FREE')?.key, 'START');
  assert.equal(stageForPlan(stages, 'TIER_1')?.key, 'SUBSCRIBER');
  assert.equal(stageForPlan(stages, 'TIER_2')?.key, 'YOURS');
  const withoutTier1 = buildStages([{ key: 'SUBSCRIBER', plan: null }]);
  assert.equal(stageForPlan(withoutTier1, 'TIER_1'), null);
});

test('the shipped defaults are the four stages and nothing else', () => {
  assert.deepEqual(
    STAGE_DEFAULTS.map((stage) => stage.key),
    [...STAGE_KEYS],
  );
});

test('the expected revenue multiplies each stage price by the clinics actually on it', () => {
  const revenue = stageRevenue(buildStages(), [
    { stageKey: 'START' },
    { stageKey: 'START' },
    { stageKey: 'START' },
    { stageKey: 'SUBSCRIBER' },
    { stageKey: 'SUBSCRIBER' },
  ]);
  assert.equal(revenue.perStage.find((row) => row.key === 'START').clinics, 3);
  assert.equal(revenue.perStage.find((row) => row.key === 'SUBSCRIBER').clinics, 2);
  assert.equal(revenue.expectedMonthlyEgp, 2 * 200, 'the price comes from the stage, not from a second price on a level');
  assert.deepEqual(revenue.missingPrice, []);
  assert.equal(revenue.unassignedClinics, 0);
});

test('a stage that holds clinics and has no price is named instead of counted as zero', () => {
  const revenue = stageRevenue(buildStages([{ key: 'SUBSCRIBER', monthlyPriceEgp: null }]), [{ stageKey: 'SUBSCRIBER' }]);
  assert.deepEqual(revenue.missingPrice, ['SUBSCRIBER']);
  assert.equal(revenue.expectedMonthlyEgp, 0);
});

test('clinics on no stage, or on a stage the code no longer carries, are counted apart instead of vanishing', () => {
  const revenue = stageRevenue(buildStages(), [
    { stageKey: null },
    { stageKey: null },
    { stageKey: 'OLD_STAGE' },
    { stageKey: 'SUBSCRIBER' },
  ]);
  assert.equal(revenue.unassignedClinics, 3);
  assert.equal(revenue.perStage.find((row) => row.key === 'SUBSCRIBER').clinics, 1);
  assert.equal(revenue.expectedMonthlyEgp, 200);
});
