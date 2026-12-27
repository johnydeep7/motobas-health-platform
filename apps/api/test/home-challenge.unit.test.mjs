// «تحدي الشهر»: the goal bar counts a figure the platform already keeps, and stays off below the floor the owner set.
// Run: node --test apps/api/test/home-challenge.unit.test.mjs (after build:api)
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CHALLENGE_METRICS,
  CHALLENGE_METRIC_DEFAULTS,
  CHALLENGE_METRIC_LABELS,
  DEFAULT_SECTIONS,
  SECTION_KEYS,
  challengeProgress,
} from '../dist/homepage/homepage.defaults.js';

test('the bar is full at the goal, never past it, and says how much is left', () => {
  assert.deepEqual(challengeProgress(40, 50, 5), { percent: 80, remaining: 10, reached: false });
  assert.deepEqual(challengeProgress(50, 50, 5), { percent: 100, remaining: 0, reached: true });
  assert.deepEqual(challengeProgress(120, 50, 5), { percent: 100, remaining: 0, reached: true });
});

test('a figure under the floor draws nothing at all, and so does a goal nobody set', () => {
  // The first morning of a month has three bookings in it. «٣ من ٥٠» is worse than no bar, so the section is absent.
  assert.equal(challengeProgress(3, 50, 5), null);
  assert.equal(challengeProgress(19, 1000, 20), null);
  assert.equal(challengeProgress(40, 0, 5), null);
  assert.equal(challengeProgress(40, -10, 5), null);
  assert.equal(challengeProgress(Number.NaN, 50, 5), null);
});

test('a floor of zero lets the figure show from the first one', () => {
  assert.deepEqual(challengeProgress(1, 50, 0), { percent: 2, remaining: 49, reached: false });
});

test("the section sits after the numbers and ships counting the month's bookings", () => {
  const order = DEFAULT_SECTIONS.map((section) => section.key);
  assert.equal(order.indexOf('challenge'), order.indexOf('stats') + 1);
  assert.ok(SECTION_KEYS.includes('challenge'));

  const challenge = DEFAULT_SECTIONS.find((section) => section.key === 'challenge');
  assert.ok(challenge);
  assert.equal(challenge.enabled, true);
  // The figure a visitor relates to is other people getting their turn, not how many places the directory holds. The
  // goal is a hundred a month: reachable for a town this size once a few clinics work, so a full bar means something.
  assert.equal(challenge.metric, 'BOOKINGS_MONTH');
  assert.equal(challenge.target, 100);
  assert.equal(challenge.target, CHALLENGE_METRIC_DEFAULTS.BOOKINGS_MONTH.target);
  assert.equal(challenge.minValue, CHALLENGE_METRIC_DEFAULTS.BOOKINGS_MONTH.minValue);
});

test('every figure the bar may count has a label, a goal and a floor', () => {
  assert.deepEqual([...CHALLENGE_METRICS], ['BOOKINGS_MONTH', 'VISITS_MONTH', 'PLACES']);
  for (const metric of CHALLENGE_METRICS) {
    assert.ok(CHALLENGE_METRIC_LABELS[metric], `${metric} needs words for the page`);
    assert.ok(CHALLENGE_METRIC_DEFAULTS[metric].target > 0, `${metric} needs a goal`);
    assert.ok(CHALLENGE_METRIC_DEFAULTS[metric].minValue >= 0, `${metric} needs a floor`);
  }
});
