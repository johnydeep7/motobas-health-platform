// Unit tests for the price a public slot may show: a price is a promise, so an unverified number reaches no page.
// Run: node --test apps/api/test/slot-price.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { publicSlotPrice } from '../dist/homepage/homepage.service.js';

test('a verified price is shown as the clinic set it', () => {
  assert.equal(publicSlotPrice(250, new Date('2026-12-01T00:00:00Z')), 250);
  assert.equal(publicSlotPrice('100.50', new Date()), 100.5);
});

test('an unverified price is shown nowhere, even though the clinic stored one', () => {
  assert.equal(publicSlotPrice(250, null), null);
  assert.equal(publicSlotPrice(250, undefined), null);
});

test('no price stays no price', () => {
  assert.equal(publicSlotPrice(null, new Date()), null);
  assert.equal(publicSlotPrice(undefined, new Date()), null);
});

test('a price that is not a number is dropped rather than printed as NaN', () => {
  assert.equal(publicSlotPrice('abc', new Date()), null);
});
