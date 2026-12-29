// «حوّل المكان لمنشأة»: the rules that decide what a directory place becomes, and the three answers that must never be
// guessed — which village, which phone, and whether the place is already a facility.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SERVICE_FOR_LISTING_KIND,
  HEALTH_UNIT_DESCRIPTION,
  ORGANIZATION_TYPE_FOR_LISTING_KIND,
  branchAddress,
  cleanCoordinate,
  cleanPhone,
  matchVillage,
  previewConversion,
} from '../dist/platform-admin/directory-listing-to-facility.js';

const villages = [
  { id: 'v1', nameAr: 'مطوبس' },
  { id: 'v2', nameAr: 'إبيانة' },
  { id: 'v3', nameAr: 'منية المرشد' },
];

const place = (over = {}) => ({
  id: 'l1',
  nameAr: 'عيادة د. مني حسن سعد',
  kind: 'CLINIC',
  specialtyAr: 'أطفال وحديثي الولادة',
  villageNameAr: 'مطوبس',
  addressText: 'شارع الجيش',
  phone: '01091329091',
  latitude: 31.5,
  longitude: 30.9,
  organizationId: null,
  branchId: null,
  verificationStatus: 'VERIFIED',
  ...over,
});

test('every kind of directory place has an organisation type and one default service', () => {
  for (const kind of Object.keys(DEFAULT_SERVICE_FOR_LISTING_KIND)) {
    assert.ok(ORGANIZATION_TYPE_FOR_LISTING_KIND[kind], `no organisation type for ${kind}`);
  }
  // A village health unit is a CLINIC here, and it says so in words on its own page.
  assert.equal(ORGANIZATION_TYPE_FOR_LISTING_KIND.FAMILY_HEALTH_UNIT, 'CLINIC');
  assert.match(HEALTH_UNIT_DESCRIPTION, /وحدة صحية/);
  assert.equal(DEFAULT_SERVICE_FOR_LISTING_KIND.PHARMACY.nameAr, 'طلب من الصيدلية');
});

test('a village matches by its exact name, then by its folded form, and never by a guess', () => {
  assert.equal(matchVillage(villages, 'مطوبس')?.id, 'v1');
  // The directory was imported from sources that write the same village two ways.
  assert.equal(matchVillage(villages, 'ابيانه')?.id, 'v2');
  assert.equal(matchVillage(villages, 'إبيانة')?.id, 'v2');
  // A village with no row is null: the place waits instead of being filed in the nearest village.
  assert.equal(matchVillage(villages, 'برمبال'), null);
  assert.equal(matchVillage(villages, ''), null);
});

test('a phone is stored only when it fits the branch column as a number', () => {
  assert.equal(cleanPhone('+20 10 33523359'), '+201033523359');
  assert.equal(cleanPhone('047-2718275'), '0472718275');
  assert.equal(cleanPhone(' 01012000656 '), '01012000656');
  // Too short, letters, or too long for the column: dropped rather than truncated into another number.
  assert.equal(cleanPhone('12345'), null);
  assert.equal(cleanPhone('اتصل بالعيادة'), null);
  assert.equal(cleanPhone('+20 10 3352 3359 8877 6655'), null);
  assert.equal(cleanPhone(null), null);
});

test('a coordinate keeps six decimals, and nothing is invented when it is missing', () => {
  assert.equal(cleanCoordinate(31.123456789), 31.123457);
  assert.equal(cleanCoordinate(null), null);
  assert.equal(cleanCoordinate(undefined), null);
});

test('a place with no published address is filed under its village, and the preview says so', () => {
  assert.deepEqual(branchAddress(place()), { addressLine: 'شارع الجيش', fallback: false });
  assert.deepEqual(branchAddress(place({ addressText: '  ' })), { addressLine: 'مطوبس', fallback: true });
});

test('the preview counts a place as ready, already a facility, or waiting for its village', () => {
  const ready = previewConversion(place(), villages);
  assert.equal(ready.status, 'READY');
  assert.equal(ready.serviceNameAr, 'كشف');

  const missing = previewConversion(place({ villageNameAr: 'برمبال' }), villages);
  assert.equal(missing.status, 'NEEDS_VILLAGE');

  // Idempotency is the whole safety of a re-run: a linked place is never converted twice.
  const linked = previewConversion(place({ organizationId: 'o1', branchId: 'b1' }), villages);
  assert.equal(linked.status, 'ALREADY');
});

test('a health unit becomes a clinic whose default service is a consultation', () => {
  const unit = previewConversion(place({ kind: 'FAMILY_HEALTH_UNIT', specialtyAr: 'طب الأسرة' }), villages);
  assert.equal(unit.status, 'READY');
  assert.equal(unit.organizationType, 'CLINIC');
  assert.equal(unit.serviceNameAr, 'كشف');
});
