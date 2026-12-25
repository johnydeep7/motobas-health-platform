// A name that is really a key, refused before it reaches a patient.
// Run: node --test apps/api/test/name-guard.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { looksLikeCode } from '../dist/common/name-guard.js';

test('a generated key is not a name', () => {
  for (const key of ['am7b78d7aa', 's-5021535b', 'manual-a1b2c3', 'specialty_12', 'DENTAL-01']) {
    assert.equal(looksLikeCode(key), true, key);
  }
});

test('a real name passes, Arabic or Latin', () => {
  for (const name of ['أسنان', 'طب الأسرة', 'Dental', 'ICU', 'أشعة', 'علاج طبيعي وتغذية', '']) {
    assert.equal(looksLikeCode(name), false, name);
  }
});

test('two words is a name even when it carries a digit', () => {
  assert.equal(looksLikeCode('وحدة 2'), false);
  assert.equal(looksLikeCode('Unit 2'), false);
});
