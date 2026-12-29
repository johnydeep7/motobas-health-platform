// «فني معمل»: who may work a laboratory's queues, and where the role is allowed at all.
// Run: node --test apps/api/test/membership-roles.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { LAB_WORK_ROLES, canWorkLabOrders, roleAllowedForType, refuseForeignLabRole } from '../dist/common/membership-roles.js';

test('the owner, the manager and the lab’s own role work a laboratory’s requests', () => {
  assert.deepEqual(LAB_WORK_ROLES, ['OWNER', 'MANAGER', 'LABORATORY']);
  for (const role of LAB_WORK_ROLES) assert.equal(canWorkLabOrders(role), true, role);
});

test('a receptionist, a doctor and a plain staff member do not', () => {
  for (const role of ['RECEPTION', 'DOCTOR', 'STAFF', '', null, undefined, 'laboratory']) {
    assert.equal(canWorkLabOrders(role), false, String(role));
  }
});

test('the lab’s role is allowed at a laboratory and refused everywhere else', () => {
  assert.equal(roleAllowedForType('LABORATORY', 'LABORATORY'), true);
  for (const type of [
    'CLINIC',
    'PHARMACY',
    'RADIOLOGY',
    'HOSPITAL',
    'MEDICAL_COMPLEX',
    'OPTICS',
    'MEDICAL_SUPPLIES',
    'INDIVIDUAL_PRACTICE',
    '',
  ]) {
    assert.equal(roleAllowedForType('LABORATORY', type), false, type);
  }
});

test('every other role is allowed at every kind of place', () => {
  for (const role of ['OWNER', 'MANAGER', 'DOCTOR', 'RECEPTION', 'STAFF']) {
    assert.equal(roleAllowedForType(role, 'CLINIC'), true, role);
    assert.equal(roleAllowedForType(role, 'LABORATORY'), true, role);
  }
});

test('adding the lab’s role to a clinic is refused, and adding it to a lab is not', () => {
  assert.doesNotThrow(() => refuseForeignLabRole('LABORATORY', 'LABORATORY'));
  assert.doesNotThrow(() => refuseForeignLabRole('RECEPTION', 'CLINIC'));
  assert.throws(
    () => refuseForeignLabRole('LABORATORY', 'CLINIC'),
    (error) => error.getStatus() === 403 && error.getResponse().code === 'MEMBERSHIP_ROLE_NOT_FOR_TYPE',
  );
});
