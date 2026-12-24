// «تاريخ الميلاد»: what the desk types, what the database keeps, and the age the reports count.
//
// The date is a calendar date, so the tests hold the clock still and check the day, not an instant: a birth date of
// today is accepted at any hour of today in Cairo, and an age never moves because of a timezone or a leap day.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ageOn, birthDateKey, isPatientGender, parseBirthDate, GENDER_AR } from '../dist/booking/patient-details.js';

const cairo = (iso) => new Date(iso);

test('a birth date is read as the day it says, and comes back as the same day', () => {
  const date = parseBirthDate('1985-07-14');
  assert.equal(date.toISOString().slice(0, 10), '1985-07-14');
  assert.equal(birthDateKey(date), '1985-07-14');
  assert.equal(birthDateKey(null), null);
});

test('nothing typed is nothing stored', () => {
  assert.equal(parseBirthDate(undefined), null);
  assert.equal(parseBirthDate(null), null);
  assert.equal(parseBirthDate(''), null);
  assert.equal(parseBirthDate('   '), null);
});

test('a value that cannot be a birth date is refused with a sentence, not stored as another day', () => {
  assert.throws(() => parseBirthDate('14/07/1985'), /سنة-شهر-يوم/);
  assert.throws(() => parseBirthDate('1985-7-14'), /سنة-شهر-يوم/);
  // 31 February rolls over to 3 March in a Date; that would silently store a different day.
  assert.throws(() => parseBirthDate('1993-02-31'), /التقويم/);
  assert.throws(() => parseBirthDate('1800-01-01'), /أقدم/);
});

test('a date in the future is refused, and today is accepted at any hour', () => {
  const today = cairo('2026-12-24T21:30:00Z'); // 23:30 in Cairo, still 24 December
  assert.throws(() => parseBirthDate('2026-12-25', today), /المستقبل/);
  assert.equal(parseBirthDate('2026-12-24', today)?.toISOString().slice(0, 10), '2026-12-24');
});

test('the age is whole years on the day it is asked, from calendar parts', () => {
  const born = parseBirthDate('1993-01-01');
  assert.equal(ageOn(born, cairo('2026-12-24T10:00:00Z')), 33);
  // The day before the birthday is still the previous year, even in a leap year.
  assert.equal(ageOn(parseBirthDate('2000-02-29'), cairo('2026-02-28T10:00:00Z')), 25);
  assert.equal(ageOn(parseBirthDate('2000-02-29'), cairo('2026-03-01T10:00:00Z')), 26);
  assert.equal(ageOn(null, cairo('2026-12-24T10:00:00Z')), null);
});

test('the sex is one of two words, and the words the screen shows are the owner’s', () => {
  assert.ok(isPatientGender('MALE'));
  assert.ok(isPatientGender('FEMALE'));
  assert.ok(!isPatientGender('male'));
  assert.ok(!isPatientGender(''));
  assert.ok(!isPatientGender(null));
  assert.equal(GENDER_AR.MALE, 'ذكر');
  assert.equal(GENDER_AR.FEMALE, 'أنثى');
});
