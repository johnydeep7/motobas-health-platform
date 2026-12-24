// «التقارير»: the counting, on its own.
//
// The page's promise is that its headline, its charts and its list all come from the same visits. These tests hold that:
// one set of rows in, and every figure counted from exactly those - with the visits that carry no birth date or no sex
// still in the totals and named «غير محدد», never dropped and never guessed at.
import test from 'node:test';
import assert from 'node:assert/strict';
import { AGE_BANDS, ageOn, buildPatientReport } from '../dist/reports/patient-reports.js';

const row = (over = {}) => ({
  bookingId: `b-${Math.random().toString(16).slice(2, 8)}`,
  publicReference: 'MTB-AAA111',
  patientName: 'منى حسن',
  phoneTail: '099',
  status: 'COMPLETED',
  at: new Date('2026-12-20T09:30:00Z'),
  serviceName: 'كشف باطنة',
  doctorName: 'سارة أحمد',
  branchName: 'الفرع الرئيسي',
  birthDate: new Date('1993-01-01T00:00:00Z'),
  gender: 'FEMALE',
  diagnosisTag: null,
  ...over,
});

const window = { from: '2026-12-01', to: '2026-12-24' };
const filters = { q: null, minAge: null, maxAge: null, tagId: null, tagName: null };
const today = new Date('2026-12-24T10:00:00Z');

test('an empty clinic is zeros, not blanks or NaN', () => {
  const report = buildPatientReport([], window, filters, today);
  assert.equal(report.totals.visits, 0);
  assert.equal(report.totals.patients, 0);
  assert.deepEqual(report.byGender, { male: 0, female: 0, unknown: 0 });
  assert.equal(report.byAge.length, AGE_BANDS.length);
  assert.ok(report.byAge.every((band) => band.visits === 0));
  assert.deepEqual(report.rows, []);
});

test('a visit with no sex counts as «غير محدد» and stays in the total', () => {
  const report = buildPatientReport([row({ gender: 'MALE' }), row({ gender: null })], window, filters, today);
  assert.equal(report.totals.visits, 2);
  assert.deepEqual(report.byGender, { male: 1, female: 0, unknown: 1 });
  assert.equal(report.totals.genderUnknown, 1);
});

test('a visit with no birth date is outside every age band and says so', () => {
  const report = buildPatientReport(
    [row({ birthDate: null }), row({ birthDate: new Date('1985-07-14T00:00:00Z') })],
    window,
    filters,
    today,
  );
  assert.equal(report.totals.ageUnknown, 1);
  assert.equal(
    report.byAge.reduce((n, band) => n + band.visits, 0),
    1,
  );
  assert.equal(report.rows.find((r) => r.age === null).age, null);
});

test('the age is whole years on the day it is asked', () => {
  assert.equal(ageOn(new Date('1993-01-01T00:00:00Z'), today), 33);
  assert.equal(ageOn(null, today), null);
});

test('every breakdown adds up to the same number of visits', () => {
  const rows = [
    row({ at: new Date('2026-12-20T09:30:00Z'), gender: 'MALE' }),
    row({ at: new Date('2026-12-20T15:30:00Z'), gender: 'FEMALE' }),
    row({ at: new Date('2026-12-19T09:30:00Z'), gender: null, birthDate: null }),
  ];
  const report = buildPatientReport(rows, window, filters, today);
  const sum = (list, key = 'visits') => list.reduce((n, item) => n + item[key], 0);
  assert.equal(sum(report.byDay), 3);
  assert.equal(sum(report.byWeek), 3);
  assert.equal(sum(report.byMonth), 3);
  assert.equal(sum(report.byHour), 3);
  assert.equal(sum(report.byAge) + report.totals.ageUnknown, 3);
  assert.equal(report.byGender.male + report.byGender.female + report.byGender.unknown, 3);
});

test('the top lists are counted, ordered and capped', () => {
  const rows = [
    row({ serviceName: 'كشف', doctorName: 'سارة' }),
    row({ serviceName: 'كشف', doctorName: 'سارة' }),
    row({ serviceName: 'تحاليل', doctorName: 'كريم', diagnosisTag: 'حساسية' }),
  ];
  const report = buildPatientReport(rows, window, filters, today);
  assert.deepEqual(report.topServices[0], { name: 'كشف', visits: 2 });
  assert.deepEqual(report.topDoctors[0], { name: 'سارة', visits: 2 });
  assert.deepEqual(report.byTag, [{ name: 'حساسية', visits: 1 }]);
});

test('the list is newest first, and the phone is only its last three digits', () => {
  const report = buildPatientReport(
    [row({ at: new Date('2026-12-18T09:00:00Z') }), row({ at: new Date('2026-12-22T09:00:00Z') })],
    window,
    filters,
    today,
  );
  assert.equal(report.rows[0].at.slice(0, 10), '2026-12-22');
  assert.equal(report.rows[1].at.slice(0, 10), '2026-12-18');
  assert.equal(report.rows[0].phoneTail, '099');
});

test('a capped read says it was capped', () => {
  const report = buildPatientReport([row()], window, filters, today, 5000, true);
  assert.equal(report.truncated, true);
  assert.equal(report.matched, 5000);
});
