// «الإلغاء قبل الميعاد»: the one place the window is read, so the endpoint, the page and the panel agree.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CANCEL_CUTOFF_HOURS,
  MAX_CANCEL_CUTOFF_HOURS,
  cancelCutoffHours,
  hoursInArabic,
  lateCancelReason,
} from '../dist/common/cancel-window.js';

test('a clinic that never chose a window gets two hours', () => {
  const before = process.env.CHANGE_CUTOFF_HOURS;
  delete process.env.CHANGE_CUTOFF_HOURS;
  assert.equal(DEFAULT_CANCEL_CUTOFF_HOURS, 2);
  assert.equal(cancelCutoffHours(null), 2);
  assert.equal(cancelCutoffHours(undefined), 2);
  if (before !== undefined) process.env.CHANGE_CUTOFF_HOURS = before;
});

test('the clinic’s own number wins, and a blank deployment value is not zero', () => {
  const before = process.env.CHANGE_CUTOFF_HOURS;
  process.env.CHANGE_CUTOFF_HOURS = '';
  assert.equal(cancelCutoffHours(null), 2, 'an empty env var is unset, not a zero-hour window');
  process.env.CHANGE_CUTOFF_HOURS = '4';
  assert.equal(cancelCutoffHours(null), 4, 'the deployment default applies to a clinic with no value');
  assert.equal(cancelCutoffHours(6), 6, 'the clinic overrides the deployment default');
  assert.equal(cancelCutoffHours(0), 0, 'zero is a real choice: the door closes at the appointment');
  if (before === undefined) delete process.env.CHANGE_CUTOFF_HOURS;
  else process.env.CHANGE_CUTOFF_HOURS = before;
});

test('the window is capped and rounded down, so a typo cannot lock patients out', () => {
  assert.equal(cancelCutoffHours(1000), MAX_CANCEL_CUTOFF_HOURS);
  assert.equal(cancelCutoffHours(6.9), 6);
  assert.equal(cancelCutoffHours(-3), 2, 'a negative value is not a window');
  assert.equal(cancelCutoffHours(Number.NaN), 2);
});

test('the hours are written the way Arabic writes them', () => {
  assert.equal(hoursInArabic(1), 'ساعة واحدة');
  assert.equal(hoursInArabic(2), 'ساعتين');
  assert.equal(hoursInArabic(6), '٦ ساعات');
  assert.equal(hoursInArabic(12), '١٢ ساعة');
  assert.equal(hoursInArabic(0), 'قبل الميعاد مباشرة');
});

test('the refusal names the window and the clinic', () => {
  const withPhone = lateCancelReason(2, '+201000000123');
  assert.match(withPhone, /ساعتين/);
  assert.match(withPhone, /201000000123/);
  const without = lateCancelReason(6, null);
  assert.match(without, /٦ ساعات/);
  assert.match(without, /كلم العيادة/);
  assert.doesNotMatch(without, /null/);
});
