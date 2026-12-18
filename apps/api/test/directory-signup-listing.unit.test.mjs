// Which existing directory place a newly approved facility is: the duplicate rule that decides between linking a
// place already in the directory and adding a second copy of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { foldPlaceName, samePlaceName } from '../dist/platform-admin/directory-listing-from-signup.js';

test('a name folds to one comparison form: marks, alef, ya, ta-marbuta, Latin parentheticals, punctuation', () => {
  assert.equal(foldPlaceName('عيادة د.مني حسن سعد - طب الأطفال'), 'عياده د مني حسن سعد طب الاطفال');
  assert.equal(foldPlaceName('مركز مطوبس للأشعة المقطعية (Motobs Scan Center)'), 'مركز مطوبس للاشعه المقطعيه');
  assert.equal(foldPlaceName('صيدلية  د/ أحمد   يونس'), 'صيدليه د احمد يونس');
});

test('the same place written with and without its extra line is one place', () => {
  assert.ok(samePlaceName('عيادة د. مني حسن سعد', 'عيادة د.مني حسن سعد - طب الأطفال'));
  assert.ok(samePlaceName('صيدلية د احمد يونس', 'صيدلية د/ أحمد يونس'));
});

test('a short shared beginning is not the same place', () => {
  // A different branch or a different shop that only starts the same way must not be linked to the signup.
  assert.equal(samePlaceName('صيدلية النور', 'صيدلية النور الحديثة'), false);
  assert.equal(samePlaceName('معمل الفنار', 'معامل الفنار للتحاليل الطبية (فرع 1)'), false);
});

test('an empty or single-word name never matches', () => {
  assert.equal(samePlaceName('', 'صيدلية'), false);
  assert.equal(samePlaceName('عيادة', 'عيادة د مني حسن سعد'), false);
});
