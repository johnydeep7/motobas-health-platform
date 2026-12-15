// Unit tests for the one rule every page asks before it prints a price: a price is a promise, so an unverified
// number reaches no page. The rule lives in apps/api/src/common/patient-price.ts and everything imports it.
// Run: node --test apps/api/test/slot-price.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { priceForPatient, priceIsPayable, priceIsUnverified } from '../dist/common/patient-price.js';

const verified = new Date('2026-12-01T00:00:00Z');

test('a verified price is shown as the clinic set it', () => {
  assert.equal(priceForPatient({ price: 250, priceVerifiedAt: verified }), 250);
  assert.equal(priceForPatient({ price: '100.50', priceVerifiedAt: new Date() }), 100.5);
});

test('an unverified price is shown nowhere, even though the clinic stored one', () => {
  assert.equal(priceForPatient({ price: 250, priceVerifiedAt: null }), null);
  assert.equal(priceForPatient({ price: 250, priceVerifiedAt: undefined }), null);
  // …and the pages are told which case they are in, so they can say so instead of printing nothing.
  assert.equal(priceIsUnverified({ price: 250, priceVerifiedAt: null }), true);
  assert.equal(priceIsUnverified({ price: 250, priceVerifiedAt: verified }), false);
});

test('no price stays no price', () => {
  assert.equal(priceForPatient({ price: null, priceVerifiedAt: verified }), null);
  assert.equal(priceForPatient({ price: undefined, priceVerifiedAt: verified }), null);
  assert.equal(priceIsUnverified({ price: null, priceVerifiedAt: verified }), false);
});

test('a price that is not a number is dropped rather than printed as NaN', () => {
  assert.equal(priceForPatient({ price: 'abc', priceVerifiedAt: verified }), null);
});

test('online payment needs a confirmed price above zero', () => {
  assert.equal(priceIsPayable({ price: 250, priceVerifiedAt: verified }), true);
  assert.equal(priceIsPayable({ price: 0, priceVerifiedAt: verified }), false);
  assert.equal(priceIsPayable({ price: 250, priceVerifiedAt: null }), false);
});
