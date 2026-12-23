// The precision of a place's coordinate decides what a patient is told: a pin on the village centre must not read like
// a pin on the clinic's door. It is read from the record's own notes, once, on the server.
// Run: node --test apps/api/test/coordinate-precision.unit.test.mjs (after `npm run build:api`)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readCoordinatePrecision } from '../dist/directory/coordinate-precision.js';

test('a note that says the coordinate is approximate is approximate, and says what the point is', () => {
  const village = readCoordinatePrecision('إحداثيات تقريبية: منتصف قرية الروس بين موقعين مسجلين فيها؛ لا يوجد إدراج للمكان نفسه.');
  assert.equal(village.precision, 'approximate');
  assert.equal(village.basisAr, 'مركز القرية');

  const street = readCoordinatePrecision('إحداثيات تقريبية: منتصف الشارع عند مدخل القرية.');
  assert.equal(street.basisAr, 'منتصف الشارع');

  const landmark = readCoordinatePrecision('إحداثيات تقريبية: علامة مميزة قريبة، جامع القرية.');
  assert.equal(landmark.basisAr, 'علامة مميزة قريبة');
});

test('an approximate note with no named basis still says it is approximate', () => {
  const reading = readCoordinatePrecision('إحداثيات تقريبية.');
  assert.equal(reading.precision, 'approximate');
  assert.equal(reading.basisAr, 'موقع تقريبي');
});

test('a Maps listing link is an exact point and needs no warning', () => {
  const reading = readCoordinatePrecision(
    'Source is a Google Maps listing (coordinates link). Maps coordinates: 31.2982888,30.5226655 (address as shown on Maps: أعلى معمل الشرق)',
  );
  assert.equal(reading.precision, 'exact');
  assert.equal(reading.basisAr, null);
});

test('a note that says nothing about the coordinate is unknown, not guessed either way', () => {
  assert.equal(readCoordinatePrecision('Phone on shewaya only.').precision, 'unknown');
  assert.equal(readCoordinatePrecision('').precision, 'unknown');
  assert.equal(readCoordinatePrecision(null).precision, 'unknown');
});
