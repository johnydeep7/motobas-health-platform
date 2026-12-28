// Unit tests for the speciality taxonomy: the whole list, and no section for a place whose speciality nobody set.
// Run: node --test apps/api/test/specialty-taxonomy.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { SPECIALTY_GROUPS, buildSpecialtyMatcher, specialtyClaiming, specialtyGroupOf } from '../dist/common/specialty-groups.js';

test('the taxonomy holds every medical, health and therapy section, not only the busy ones', () => {
  const keys = SPECIALTY_GROUPS.map((g) => g.key);
  assert.equal(new Set(keys).size, keys.length);
  // The owner's own example, and the therapy sections beside it.
  for (const key of ['physio', 'nutrition', 'speech', 'audiology', 'psych', 'urology', 'oncology', 'homecare']) {
    assert.ok(keys.includes(key), `missing section: ${key}`);
  }
  assert.ok(SPECIALTY_GROUPS.length >= 37, `only ${SPECIALTY_GROUPS.length} sections`);
});

test('every section carries an order of its own, so the list reads the same everywhere', () => {
  for (const group of SPECIALTY_GROUPS) assert.equal(typeof group.sortOrder, 'number');
  const orders = SPECIALTY_GROUPS.map((g) => g.sortOrder);
  assert.equal(new Set(orders).size, orders.length);
});

test('the labels the places already use still resolve, so no count breaks when a section is renamed', () => {
  assert.equal(specialtyGroupOf('تحليل طبي/معمل تحاليل').key, 'labs');
  assert.equal(specialtyGroupOf('نساء وتوليد وخصوبة').key, 'obgyn');
  assert.equal(specialtyGroupOf('علاج طبيعي وتغذية علاجية').key, 'physio');
  // Two sections, not one: a physiotherapist and a diet plan are not the same appointment.
  assert.equal(specialtyGroupOf('تغذية علاجية').key, 'nutrition');
  assert.equal(specialtyGroupOf('انف واذن').key, specialtyGroupOf('أنف وأذن').key);
});

test('a place whose speciality nobody set is never turned into a section', () => {
  assert.equal(specialtyGroupOf('تخصص غير محدد'), null);
  assert.equal(specialtyGroupOf('غير محدد'), null);
  assert.equal(specialtyGroupOf('   '), null);
});

test('the matcher follows the owner’s own list, so a section he adds in the panel starts collecting places', () => {
  const matcher = buildSpecialtyMatcher([
    { key: 'hijama', nameAr: 'حجامة', aliases: ['حجامة', 'حجامة وعلاج بالأعشاب'] },
    { key: 'dental', nameAr: 'أسنان', aliases: ['أسنان'] },
  ]);
  assert.equal(matcher('حجامة وعلاج بالأعشاب').key, 'hijama');
  assert.equal(matcher('أسنان').key, 'dental');
  // A label nobody defined belongs to no section: the place is flagged as needing one instead of being sectioned under
  // its own words, which is how «تخصص غير محدد» once reached a patient as a tile.
  assert.equal(matcher('علاج بالماء البارد'), null);
  assert.equal(matcher('تخصص غير محدد'), null);
});

test('a section whose words another section already answers to is the same section, so it is refused', () => {
  const rows = [
    { id: 'radiology', nameAr: 'الأشعة', aliases: ['أشعة', 'مركز أشعة'] },
    { id: 'labs', nameAr: 'معامل التحاليل', aliases: ['تحاليل'] },
  ];
  // The live site carried both: «أشعة» as a speciality of its own beside «الأشعة», the second with seven places and the
  // first with none, which read «مفيش دلوقتي» under «تخصصات أخرى».
  assert.equal(specialtyClaiming(rows, ['أشعة'])?.nameAr, 'الأشعة');
  // The same word written differently is the same word.
  assert.equal(specialtyClaiming(rows, ['اشعة'])?.nameAr, 'الأشعة');
  assert.equal(specialtyClaiming(rows, ['مركز أشعة'])?.nameAr, 'الأشعة');
  // A word nobody holds is free, and an empty word is not a claim on anything.
  assert.equal(specialtyClaiming(rows, ['علاج بالماء البارد']), null);
  assert.equal(specialtyClaiming(rows, ['', '   ']), null);
  // A section being renamed is never its own duplicate.
  assert.equal(specialtyClaiming(rows, ['الأشعة'], 'radiology'), null);
});
