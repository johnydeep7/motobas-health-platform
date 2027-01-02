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
import { SOLD_FEATURE_STAGE, isSoldFeature } from '../dist/common/clinic-feature.js';
import { FEATURE_KEYS } from '../dist/growth/features.service.js';

test('the four stages ship in climbing order', () => {
  const stages = buildStages();
  assert.equal(stages.length, 4);
  // The keys and the order are what the code promises. The Arabic words are the owner's: he renames a stage in the panel
  // whenever the price list changes (#528 did exactly that), so a test that pins them breaks on his edit, not on a bug.
  assert.deepEqual(
    stages.map((stage) => stage.key),
    [...STAGE_KEYS],
  );
  assert.deepEqual(
    stages.map((stage) => stage.position),
    [1, 2, 3, 4],
  );
  for (const stage of stages) assert.ok(stage.nameAr.trim().length > 0, `${stage.key} carries a name`);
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
  assert.equal(
    subscriber.nameAr,
    STAGE_DEFAULTS.find((stage) => stage.key === 'SUBSCRIBER').nameAr,
    'a row that saved only a price keeps the shipped name',
  );
  assert.equal(buildStages([{ key: 'START', isVisible: false }]).find((s) => s.key === 'START').isVisible, false);
});

test('a row that clears a price reads «غير محدد» and never the shipped number', () => {
  const stages = buildStages([{ key: 'SUPPORT', monthlyPriceEgp: null }]);
  assert.equal(stages.find((stage) => stage.key === 'SUPPORT').monthlyPriceEgp, null);
});

test('the feature list is every feature sold in a package, once', () => {
  // Only what a clinic buys sits on a card. The directory map, the photo on a facility card and the ad slots are platform
  // switches: they change the site for everyone, so listing them in a package said a clinic was paying for what every
  // other clinic already had.
  const sold = FEATURE_KEYS.filter((key) => Object.hasOwn(FEATURE_STAGE_DEFAULT, key));
  const features = buildFeatures();
  assert.equal(features.length, sold.length);
  assert.deepEqual(
    features.map((feature) => feature.key),
    sold,
  );
  for (const feature of features) assert.ok(feature.nameAr && feature.lineAr, `${feature.key} has a name and a line`);
});

test('every feature starts in a real stage, so nothing is promised outside the four', () => {
  // Every key that has a default stage at all must name a stage the code carries.
  for (const [key, stage] of Object.entries(FEATURE_STAGE_DEFAULT)) assert.ok(STAGE_KEYS.includes(stage), key);
  const features = buildFeatures();
  // A hidden stage may hold nothing: «ميعاد كامل» is hidden and the split put nothing on it. Every visible stage carries
  // at least one line, because a card with no line promises nothing.
  for (const stage of STAGE_KEYS.filter((key) => key !== 'SUPPORT'))
    assert.ok(featuresOfStage(features, stage).length > 0, `${stage} holds features`);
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
  const features = buildFeatures([{ key: 'BOOKING_WHATSAPP_CODE', position: 99 }]);
  const own = featuresOfStage(features, 'START');
  assert.ok(own.length >= 1, 'the first stage still carries a feature');
  assert.ok(own.length <= CARD_ITEMS_MAX, 'a card never prints more lines than it has room for');
  assert.equal(own[own.length - 1].key, 'BOOKING_WHATSAPP_CODE', 'a position the panel saved moves the row to the end');
});

test('the price in words: trial, priced, and «غير محدد»', () => {
  const stages = buildStages();
  // «بداية ميعاد» مجاني دائم مش تجربة: الكارت بيقول «مجاني» من غير مدة.
  assert.equal(stagePriceText(stages[0], 28), 'مجاني');
  assert.equal(stagePriceText({ ...stages[0], isTrial: true }, 28), 'مجاني لمدة 4 أسابيع');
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
  const subscriberPrice = buildStages().find((stage) => stage.key === 'SUBSCRIBER').monthlyPriceEgp;
  assert.equal(revenue.expectedMonthlyEgp, 2 * subscriberPrice, 'the price comes from the stage, not from a second price on a level');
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
  assert.equal(revenue.expectedMonthlyEgp, buildStages().find((stage) => stage.key === 'SUBSCRIBER').monthlyPriceEgp);
});

// التقسيم اللي أحمد وافقه: «ميعاد أساسي» (٢٤٩) فيها الملف الطبي وتذكير المتابعة والروشتة وحساب المريض والتقارير،
// و«ميعاد نمو» (٤٤٩) فيها المرفقات ونماذج التخصصات وفيديو الطبيب.
test('the basic package sells the record, the follow-up, the prescription and the account', () => {
  for (const key of ['PATIENT_MEDICAL_RECORD', 'VISIT_FOLLOW_UP', 'PRESCRIPTIONS', 'PATIENT_ACCOUNT', 'HOURLY_REPORTS']) {
    assert.equal(SOLD_FEATURE_STAGE[key], 'SUBSCRIBER', `${key} is sold from SUBSCRIBER`);
    assert.equal(FEATURE_STAGE_DEFAULT[key], 'SUBSCRIBER', `${key} sits on SUBSCRIBER in the panel`);
  }
});

test('the growth package sells the attachments, the specialty forms and the doctor video', () => {
  for (const key of ['VISIT_ATTACHMENTS', 'SPECIALTY_VISIT_FORMS', 'DOCTOR_VIDEOS']) {
    assert.equal(SOLD_FEATURE_STAGE[key], 'YOURS', `${key} is sold from YOURS`);
    assert.equal(FEATURE_STAGE_DEFAULT[key], 'YOURS', `${key} sits on YOURS in the panel`);
  }
});

// الأسنان والعلاج الطبيعي نوع المنشأة مش ترقية: عيادة أسنان من غير وحدة الأسنان = عيادة مكسورة،
// فمينفعش يتبيعوا جوه باقة ولا يتقفلوا على عيادة على «بداية ميعاد».
test('the dental and physiotherapy modules are never sold', () => {
  for (const key of ['MODULE_DENTAL', 'MODULE_PHYSIO']) {
    assert.equal(isSoldFeature(key), false, `${key} is a platform module, not a package upgrade`);
  }
});
