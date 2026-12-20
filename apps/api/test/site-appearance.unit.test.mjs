// «تحكم الموقع»: the measurement that keeps a colour he picks readable. The same arithmetic the stylesheet's contrast
// comments were written with, so a colour the panel accepts is a colour the site can draw text on.
// Run: node --test apps/api/test/site-appearance.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { contrastRatio, luminance } from '../dist/site-appearance/contrast.js';

test('the shipped teal is 6.33:1 against white, the number the stylesheet promised', () => {
  assert.equal(contrastRatio('#0F6B66', '#FFFFFF'), 6.33);
});

test('white on white is 1:1 and black on white is 21:1, the two ends of the scale', () => {
  assert.equal(contrastRatio('#FFFFFF', '#FFFFFF'), 1);
  assert.equal(contrastRatio('#000000', '#FFFFFF'), 21);
});

test('the order of the two colours does not change the ratio', () => {
  assert.equal(contrastRatio('#0F6B66', '#FFFFFF'), contrastRatio('#FFFFFF', '#0F6B66'));
});

test('a pale teal that would make white text unreadable is caught before it ships', () => {
  // #7FC8C3 is the kind of "lighter brand" a colour picker invites; white on it is nowhere near 4.5:1.
  assert.ok(contrastRatio('#7FC8C3', '#FFFFFF') < 4.5);
  assert.ok(contrastRatio('#073B38', '#FFFFFF') > 4.5);
});

test('luminance is a number between 0 and 1, and black is 0', () => {
  assert.equal(luminance('#000000'), 0);
  assert.equal(luminance('#FFFFFF'), 1);
});
