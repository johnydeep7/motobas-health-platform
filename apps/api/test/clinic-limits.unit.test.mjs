// «حدود الباقة»: the free stage's branch and staff caps, and the grandfathering rule that makes them a limit rather
// than a regression.
// Run: node --test apps/api/test/clinic-limits.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkBranchLimit, checkStaffLimit, FREE_STAGE } from '../dist/common/clinic-limits.js';

const caps = { freeBranchCap: 1, freeStaffCap: 3 };
const at = (stage, branches, members) => ({ stage, branches, members });

test('a paid clinic is never capped', () => {
  const check = checkBranchLimit(at('SUBSCRIBER', 9, 20), caps);
  assert.equal(check.allowed, true);
  assert.equal(check.cap, null);
  assert.equal(check.grandfathered, false);
  assert.equal(check.messageAr, null);
});

test('an unreadable stage is allowed, because it may have paid', () => {
  const check = checkStaffLimit(at(null, 9, 20), caps);
  assert.equal(check.allowed, true);
  assert.equal(check.cap, null);
});

test('the free stage gets its first branch and refuses the second', () => {
  const first = checkBranchLimit(at(FREE_STAGE, 0, 1), caps);
  assert.equal(first.allowed, true);
  assert.equal(first.cap, 1);
  const second = checkBranchLimit(at(FREE_STAGE, 1, 1), caps);
  assert.equal(second.allowed, false);
  assert.equal(second.grandfathered, false);
  assert.match(second.messageAr, /فرع/);
});

test('the free stage takes the owner plus two staff, and refuses the fourth', () => {
  assert.equal(checkStaffLimit(at(FREE_STAGE, 1, 2), caps).allowed, true);
  const fourth = checkStaffLimit(at(FREE_STAGE, 1, 3), caps);
  assert.equal(fourth.allowed, false);
  assert.match(fourth.messageAr, /حسابات/);
});

test('a clinic already above the cap keeps what it has and cannot grow', () => {
  // The live case that decided the rule: a free clinic with five members on 2026-12-27.
  const check = checkStaffLimit(at(FREE_STAGE, 1, 5), caps);
  assert.equal(check.allowed, false, 'it may not add a sixth');
  assert.equal(check.grandfathered, true, 'and the panel has to be able to say why');
  assert.equal(check.count, 5, 'nothing about the five it holds is touched here');
  assert.equal(check.cap, 3);
});

test('dropping back under the cap re-opens it', () => {
  assert.equal(checkStaffLimit(at(FREE_STAGE, 1, 3), caps).allowed, false);
  assert.equal(checkStaffLimit(at(FREE_STAGE, 1, 2), caps).allowed, true);
});

test('the caps come from the settings, not from a constant', () => {
  const wide = { freeBranchCap: 4, freeStaffCap: 10 };
  assert.equal(checkBranchLimit(at(FREE_STAGE, 3, 1), wide).allowed, true);
  assert.equal(checkStaffLimit(at(FREE_STAGE, 1, 9), wide).allowed, true);
  assert.equal(checkStaffLimit(at(FREE_STAGE, 1, 9), caps).grandfathered, true);
});
