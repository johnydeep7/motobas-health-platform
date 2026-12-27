// «تذكير المتابعة»: the numbers, the range and the day the reminder goes out.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHIPPED_SETTINGS,
  addDaysToKey,
  buildFollowUpSettings,
  cairoDayKey,
  dueDateFrom,
  intervalProblem,
  renderFollowUpMessage,
} from '../dist/visit-follow-ups/follow-ups.defaults.js';

test('a missing row reads as what the code ships with', () => {
  assert.deepEqual(buildFollowUpSettings(null), SHIPPED_SETTINGS);
  assert.deepEqual(buildFollowUpSettings({}), SHIPPED_SETTINGS);
  assert.deepEqual(buildFollowUpSettings({ minIntervalDays: null, titleAr: '   ' }), SHIPPED_SETTINGS);
});

test('a half-written row can never widen a limit', () => {
  const loose = buildFollowUpSettings({ minIntervalDays: 0, maxIntervalDays: 900, defaultIntervalDays: 500 });
  assert.equal(loose.minIntervalDays, SHIPPED_SETTINGS.minIntervalDays);
  assert.equal(loose.maxIntervalDays, SHIPPED_SETTINGS.maxIntervalDays);
  assert.equal(loose.defaultIntervalDays, SHIPPED_SETTINGS.defaultIntervalDays);
  // A range where the longest is shorter than the shortest falls back instead of inverting.
  const inverted = buildFollowUpSettings({ minIntervalDays: 30, maxIntervalDays: 10 });
  assert.equal(inverted.maxIntervalDays, SHIPPED_SETTINGS.maxIntervalDays);
  // A default outside the saved range falls back to the shipped one.
  const narrow = buildFollowUpSettings({ minIntervalDays: 7, maxIntervalDays: 21, defaultIntervalDays: 60 });
  assert.equal(narrow.defaultIntervalDays, SHIPPED_SETTINGS.defaultIntervalDays);
});

test('an interval is accepted only inside the range the panel set', () => {
  const settings = buildFollowUpSettings({ minIntervalDays: 3, maxIntervalDays: 30, defaultIntervalDays: 7 });
  assert.equal(intervalProblem(7, settings), null);
  assert.match(intervalProblem(2, settings), /٣|3/);
  assert.match(intervalProblem(31, settings), /٣٠|30/);
  assert.equal(intervalProblem(4.5, settings), 'اكتب عدد أيام صحيح.');
  assert.equal(intervalProblem('14', settings), null);
});

test('the day is a Cairo calendar day, and adding days never drifts across a DST week', () => {
  // 23:30 in Cairo on 1 January is still 1 January, whatever the server's own zone is.
  assert.equal(cairoDayKey(new Date('2026-01-01T21:30:00Z')), '2026-01-01');
  assert.equal(cairoDayKey(new Date('2026-01-01T22:30:00Z')), '2026-01-02');
  assert.equal(addDaysToKey('2026-01-31', 1), '2026-02-01');
  assert.equal(addDaysToKey('2026-12-31', 1), '2027-01-01');
  assert.equal(addDaysToKey('2028-02-28', 1), '2028-02-29');
  // Egypt's clocks move in late April and late October; a fourteen-day reminder crosses neither by an hour.
  assert.equal(dueDateFrom(new Date('2026-04-20T09:00:00Z'), 14).toISOString(), '2026-05-04T00:00:00.000Z');
  assert.equal(dueDateFrom(new Date('2026-10-20T09:00:00Z'), 14).toISOString(), '2026-11-03T00:00:00.000Z');
});

test('the patient reads their own clinic and service in the reminder, never a placeholder', () => {
  const message = renderFollowUpMessage(
    { titleAr: 'متابعتك قربت', bodyAr: 'متابعتك في {clinic} على {service} بعد {days} يوم' },
    { clinic: 'عيادة النور', service: 'كشف باطنة', days: 14 },
  );
  assert.equal(message.title, 'متابعتك قربت');
  assert.equal(message.body, 'متابعتك في عيادة النور على كشف باطنة بعد 14 يوم');
  assert.equal(message.body.includes('{'), false);
  // A sentence the owner wrote without a placeholder is left exactly as it is.
  const plain = renderFollowUpMessage({ titleAr: 'تذكير', bodyAr: 'كلمنا لما تحتاج' }, { clinic: 'x', service: 'y', days: 3 });
  assert.equal(plain.body, 'كلمنا لما تحتاج');
});
