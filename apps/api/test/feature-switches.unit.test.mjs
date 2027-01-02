// The five switches that had no key: they were live on the site before they had one, so a missing row must read
// «مفتوح» for them and «مقفول» for every other key. Otherwise the first deploy that ships this file turns the lab
// queues, the WhatsApp button, the announcements banner, the patient ratings and the place's offers off at once.
// Run: node --test apps/api/test/feature-switches.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { FEATURE_DEFAULT_ON, FEATURE_KEYS, FEATURE_COPY, defaultOn } from '../dist/growth/features.service.js';
import { FEATURE_LINE_AR, FEATURE_STAGE_DEFAULT } from '../dist/plan-stages/plan-stages.defaults.js';
import { SOLD_FEATURE_STAGE } from '../dist/common/clinic-feature.js';

const SHIPPED_OPEN = ['LAB_QUEUES', 'DIRECT_WHATSAPP', 'ANNOUNCEMENTS', 'PATIENT_RATINGS', 'PLACE_OFFERS'];

test('the five that shipped without a key read open when nothing is saved', () => {
  for (const key of SHIPPED_OPEN) {
    assert.ok(FEATURE_KEYS.includes(key), `${key} is a key`);
    assert.equal(defaultOn(key), true, `${key} defaults to open`);
  }
});

test('every other key still reads closed when nothing is saved', () => {
  for (const key of FEATURE_KEYS) {
    if (SHIPPED_OPEN.includes(key)) continue;
    assert.equal(defaultOn(key), false, `${key} defaults to closed`);
  }
});

test('the open-by-default list holds nothing the code does not ship', () => {
  for (const key of FEATURE_DEFAULT_ON) assert.ok(FEATURE_KEYS.includes(key), `${key} is a key`);
});

test('every key has the owner’s words, a line for the stage card, and nothing is written twice', () => {
  for (const key of FEATURE_KEYS) {
    assert.equal(typeof FEATURE_COPY[key]?.labelAr, 'string', `${key} has a label`);
    assert.equal(typeof FEATURE_COPY[key]?.descriptionAr, 'string', `${key} has a description`);
    assert.equal(typeof FEATURE_LINE_AR[key], 'string', `${key} has a stage line`);
  }
  assert.deepEqual(Object.keys(FEATURE_COPY).sort(), [...FEATURE_KEYS].sort());
  assert.deepEqual(Object.keys(FEATURE_LINE_AR).sort(), [...FEATURE_KEYS].sort());
});

test('the per-place features start in the first stage, so no working place loses them', () => {
  for (const key of ['LAB_QUEUES', 'DIRECT_WHATSAPP', 'PLACE_OFFERS']) {
    assert.equal(FEATURE_STAGE_DEFAULT[key], 'START', `${key} starts at START`);
    assert.equal(SOLD_FEATURE_STAGE[key], 'START', `${key} is sold from START`);
  }
});
