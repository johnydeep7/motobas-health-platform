// Arabic search folding: the spelling a patient types has to reach the place the directory holds.
import test from 'node:test';
import assert from 'node:assert/strict';
import { foldArabic, matchRank, matchesArabicQuery } from '../dist/common/arabic-search.js';

test('hamza forms, ta marbuta, ya and diacritics fold to one spelling', () => {
  assert.equal(foldArabic('أسنان'), foldArabic('اسنان'));
  assert.equal(foldArabic('صيدلية'), foldArabic('صيدليه'));
  assert.equal(foldArabic('مستشفى'), foldArabic('مستشفي'));
  assert.equal(foldArabic('  مطوبس   الطبي '), 'مطوبس الطبي');
  assert.equal(foldArabic('شارع ١٥'), 'شارع 15');
});

test('a query finds the place it names, whatever its plural form', () => {
  assert.ok(matchesArabicQuery('صيدلية النور السعادة', 'صيدلية'));
  assert.ok(matchesArabicQuery('صيدلية النور السعادة', 'صيدليات'));
  assert.ok(matchesArabicQuery('معمل تحاليل الرحمة', 'معمل'));
  assert.ok(matchesArabicQuery('معمل تحاليل الرحمة', 'تحاليل'));
  assert.ok(matchesArabicQuery('أسنان', 'اسنان'));
  assert.ok(matchesArabicQuery('مركز أشعة مطوبس', 'أشعة'));
});

test('every word has to match, and an unrelated word matches nothing', () => {
  assert.ok(matchesArabicQuery('عيادة أسنان السعادة', 'عيادة السعادة'));
  assert.equal(matchesArabicQuery('عيادة أسنان السعادة', 'عيادة أشعة'), false);
  assert.equal(matchesArabicQuery('صيدلية النور', 'مستشفى'), false);
  // An empty query is not a filter: it matches everything rather than hiding the directory.
  assert.ok(matchesArabicQuery('صيدلية النور', '   '));
});

test("a query ranks the place's own identity above where it happens to sit", () => {
  const pharmacy = { name: 'صيدلية د. إيهاب نعينع', specialty: 'صيدلية', kind: 'صيدلية صيدليات', village: 'مطوبس', address: 'شارع الموقف' };
  const dentist = {
    name: 'Horus Dental Clinic',
    specialty: 'أسنان',
    kind: 'عيادة مركز طبي',
    village: 'مطوبس',
    address: 'امام صيدليه مها الحوشي',
  };
  const lab = {
    name: 'معمل نورالاسلام',
    specialty: 'تحاليل طبية',
    kind: 'معمل معامل تحاليل مختبر',
    village: 'مطوبس',
    address: 'شارع الجيش',
  };

  assert.equal(matchRank(pharmacy, 'صيدلية'), 0, 'the pharmacy is its own name');
  assert.equal(matchRank(dentist, 'صيدلية'), 4, 'the dentist only mentions one in his address');
  assert.equal(matchRank(lab, 'معمل'), 0);
  assert.equal(matchRank(pharmacy, 'مطوبس'), 3, 'a village hit ranks below identity');
  assert.equal(matchRank(pharmacy, 'أشعة'), null, 'no hit at all is null, not a low rank');
  assert.equal(matchRank(pharmacy, 'صيدليات'), 0, 'the plural reaches the same row');
});
