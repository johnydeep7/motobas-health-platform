// «قواعد المنصة»: the numbers that used to be constants, and the pure helpers that turn them into behaviour.
// Run: node --test apps/api/test/platform-rules.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RULES,
  RULE_DEFAULTS,
  RULE_KEYS,
  clockToMinute,
  effectiveRules,
  minuteToClock,
  windowProblem,
} from '../dist/platform-rules/platform-rules.defaults.js';
import { DEFAULT_REMINDER_WINDOW, reminderDecision } from '../dist/patient-push/reminder-window.js';
import { cancelCutoffHours } from '../dist/common/cancel-window.js';
import { computePendingExpiry } from '../dist/booking/booking.service.js';

test('a database that never saved a rule runs exactly the values the code shipped with', () => {
  assert.deepEqual(effectiveRules(null), RULE_DEFAULTS);
  assert.deepEqual(effectiveRules(undefined), RULE_DEFAULTS);
  assert.deepEqual(effectiveRules({}), RULE_DEFAULTS);
  assert.equal(RULE_KEYS.length, 20);
  assert.equal(RULE_DEFAULTS.maxActiveBookingsPerPhone, 5);
  assert.equal(RULE_DEFAULTS.pendingRequestTtlHours, 48);
  assert.equal(RULE_DEFAULTS.sessionHours, 12);
});

test('a saved value wins, and a nonsense saved value falls back instead of breaking the site', () => {
  assert.equal(effectiveRules({ maxActiveBookingsPerPhone: 2 }).maxActiveBookingsPerPhone, 2);
  assert.equal(effectiveRules({ maxActiveBookingsPerPhone: 0 }).maxActiveBookingsPerPhone, 5, 'below the range reads as the default');
  assert.equal(effectiveRules({ sessionHours: 500 }).sessionHours, 12, 'above the range reads as the default');
  assert.equal(effectiveRules({ sessionHours: null }).sessionHours, 12);
  assert.equal(effectiveRules({ maxFailedLogins: 3 }).maxFailedLogins, 3);
});

test('every rule declares a range that contains its default', () => {
  for (const key of RULE_KEYS) {
    const spec = RULES[key];
    assert.ok(spec.min <= spec.def && spec.def <= spec.max, `${key} default is inside its own range`);
    assert.ok(spec.label.length > 3, `${key} has a label the panel can print`);
  }
});

test('the two windows have to hold together, and the refusal says which one', () => {
  assert.equal(windowProblem(RULE_DEFAULTS), null);
  assert.match(windowProblem({ ...RULE_DEFAULTS, reminderFromMinute: 1200, reminderToMinute: 545 }) ?? '', /نافذة التذكيرات/);
  assert.match(windowProblem({ ...RULE_DEFAULTS, eveningFromMinute: 1170, eveningToMinute: 1020 }) ?? '', /تذكير «بكرة»/);
  assert.match(windowProblem({ ...RULE_DEFAULTS, eveningFromMinute: 0, eveningToMinute: 60 }) ?? '', /جوّه نافذة التذكيرات/);
});

test('a minute of the day reads as a clock and back, and a half-typed clock is refused', () => {
  assert.equal(minuteToClock(545), '09:05');
  assert.equal(minuteToClock(0), '00:00');
  assert.equal(minuteToClock(1200), '20:00');
  assert.equal(clockToMinute('09:05'), 545);
  assert.equal(clockToMinute('20:00'), 1200);
  assert.equal(clockToMinute('24:00'), null);
  assert.equal(clockToMinute('9:5'), null);
  assert.equal(clockToMinute(''), null);
});

test('the reminder windows the owner sets are the windows the reminder uses', () => {
  const start = new Date('2026-12-25T10:00:00Z'); // 12:00 Cairo
  const now = new Date('2026-12-25T09:00:00Z'); // an hour before the appointment
  const cairoMinute = 12 * 60;
  assert.equal(reminderDecision(start, now, cairoMinute, DEFAULT_REMINDER_WINDOW).kind, 'HOUR');

  const closed = { ...DEFAULT_REMINDER_WINDOW, fromMinute: 18 * 60, toMinute: 20 * 60 };
  assert.equal(reminderDecision(start, now, cairoMinute, closed).kind, null, 'outside the window he set, nothing goes out');

  const tooClose = { ...DEFAULT_REMINDER_WINDOW, minLeadMinutes: 120 };
  assert.deepEqual(reminderDecision(start, now, cairoMinute, tooClose), { kind: null, reason: 'too-close' });
});

test('the cancel window falls back to the platform rule before the environment and before the shipped two hours', () => {
  assert.equal(cancelCutoffHours(null, 6), 6, 'the clinic never chose one, so his rule applies');
  assert.equal(cancelCutoffHours(3, 6), 3, 'the clinic’s own value wins over the platform rule');
  assert.equal(cancelCutoffHours(null), 2, 'no rule and no environment value reads as the shipped two hours');
});

test('a request lives as long as the rule says, never longer than the appointment', () => {
  const now = new Date('2026-12-25T09:00:00Z');
  const threeHours = 3 * 60 * 60 * 1000;
  const far = new Date('2026-12-30T09:00:00Z');
  assert.equal(computePendingExpiry(now, far, threeHours).getTime(), now.getTime() + threeHours);
  const soon = new Date('2026-12-25T10:00:00Z');
  assert.equal(computePendingExpiry(now, soon, threeHours).getTime(), soon.getTime(), 'the appointment still comes first');
});
