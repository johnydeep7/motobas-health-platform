// Unit tests for the public booking state: a direct service with no open slot must never look bookable.
// Run: node --test apps/api/test/booking-state.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { publicBookingState } from '../dist/directory/booking-state.js';

const slot = new Date('2026-12-10T08:00:00.000Z');

test('a contact-only service is a phone call, whether or not slots exist', () => {
  assert.equal(publicBookingState('CONTACT_ONLY', slot), 'CONTACT_ONLY');
  assert.equal(publicBookingState('CONTACT_ONLY', null), 'CONTACT_ONLY');
});

test('a request-based service books without any schedule, which is how a laboratory starts', () => {
  assert.equal(publicBookingState('REQUEST', null), 'REQUEST');
  assert.equal(publicBookingState('REQUEST', slot), 'REQUEST');
});

test('a direct service is bookable only while it has an open slot', () => {
  assert.equal(publicBookingState('DIRECT', slot), 'BOOKABLE');
  assert.equal(publicBookingState('DIRECT', null), 'NO_SLOTS');
  assert.equal(publicBookingState('DIRECT', undefined), 'NO_SLOTS');
});
