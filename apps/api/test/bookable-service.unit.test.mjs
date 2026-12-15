// Unit tests for the one rule that decides whether a patient can book an offering. The public service page, the clinic
// page, the home page's free appointments and the booking endpoint all ask it here, so a page cannot offer what the
// booking endpoint refuses, or refuse what it accepts.
// Run: node --test apps/api/test/bookable-service.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { serviceIsBookable } from '../dist/common/bookable-service.js';

/** An offering every switch is on for, so each test can turn one thing off. */
const bookable = () => ({
  isActive: true,
  medicalService: { isActive: true },
  branch: { isActive: true, organization: { verificationStatus: 'VERIFIED' } },
  doctor: null,
});

test('an active service in an active branch of a verified clinic is bookable', () => {
  assert.equal(serviceIsBookable(bookable()), true);
});

test('a deactivated medical service is not bookable, even with the offering left on', () => {
  // This is the case the admin panel creates when it says "deactivate it instead" of deleting a service in use.
  assert.equal(serviceIsBookable({ ...bookable(), medicalService: { isActive: false } }), false);
});

test('each switch on its own is enough to refuse the offering', () => {
  assert.equal(serviceIsBookable({ ...bookable(), isActive: false }), false);
  assert.equal(serviceIsBookable({ ...bookable(), branch: { isActive: false, organization: { verificationStatus: 'VERIFIED' } } }), false);
  assert.equal(serviceIsBookable({ ...bookable(), branch: { isActive: true, organization: { verificationStatus: 'UNVERIFIED' } } }), false);
});

test('an unverified doctor blocks the offering, and no doctor at all does not', () => {
  assert.equal(serviceIsBookable({ ...bookable(), doctor: { verification: 'VERIFIED' } }), true);
  assert.equal(serviceIsBookable({ ...bookable(), doctor: { verification: 'UNVERIFIED' } }), false);
  assert.equal(serviceIsBookable({ ...bookable(), doctor: null }), true);
});
