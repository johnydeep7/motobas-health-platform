import { describe, expect, it } from 'vitest';
import {
  FACILITY_TYPE_AR,
  PRICE_UNVERIFIED_AR,
  bookingCta,
  bookingState,
  catalogHeading,
  facilityShape,
  facilityWord,
  formatPrice,
  groupItems,
  hoursToShow,
  offerValidity,
  servicePrice,
  servicesHeading,
} from '../../app/_lib/facility';
import { bookingModeLabelAr } from '../../app/_lib/labels';

describe('facility page helpers', () => {
  it('shapes a page by the kind of place it is', () => {
    expect(facilityShape('PHARMACY')).toBe('PRODUCTS');
    expect(facilityShape('OPTICS')).toBe('PRODUCTS');
    expect(facilityShape('MEDICAL_COMPLEX')).toBe('DEPARTMENTS');
    expect(facilityShape('HOSPITAL')).toBe('DEPARTMENTS');
    expect(facilityShape('LABORATORY')).toBe('TESTS');
    expect(facilityShape('CLINIC')).toBe('SERVICES');
    expect(facilityShape(null)).toBe('SERVICES');
  });

  it('names the catalogue in the words that fit the place', () => {
    expect(catalogHeading('PRODUCTS').title).toBe('المنتجات والأسعار');
    expect(catalogHeading('DEPARTMENTS').title).toBe('الأقسام والخدمات');
    expect(servicesHeading('TESTS').title).toContain('التحاليل');
  });

  it('labels every organization type the API can return', () => {
    for (const type of [
      'CLINIC',
      'INDIVIDUAL_PRACTICE',
      'LABORATORY',
      'RADIOLOGY',
      'PHARMACY',
      'HOSPITAL',
      'MEDICAL_COMPLEX',
      'OPTICS',
      'MEDICAL_SUPPLIES',
    ]) {
      expect(FACILITY_TYPE_AR[type]).toBeTruthy();
    }
  });

  it('shows a price the facility gave in Arabic-Indic digits, and says so when it did not', () => {
    expect(formatPrice(150, 'EGP')).toBe('١٥٠ جنيه');
    expect(formatPrice('99.5', 'EGP')).toBe('٩٩.٥٠ جنيه');
    expect(formatPrice(null, 'EGP')).toBe('السعر مش مسجّل، اسأل المكان.');
    expect(formatPrice(0, 'EGP')).toBe('٠ جنيه');
  });

  it('shows a service price only once the clinic confirmed it, and one sentence until then', () => {
    expect(servicePrice(150, 'EGP', true)).toBe('١٥٠ جنيه');
    expect(servicePrice(150, 'EGP', false)).toBe(PRICE_UNVERIFIED_AR);
    expect(servicePrice(null, 'EGP', true)).toBe(PRICE_UNVERIFIED_AR);
    // The same sentence everywhere: a patient who reads it on the place page must read it again on the clinic page.
    expect(PRICE_UNVERIFIED_AR).toBe('السعر لسه مش مؤكد. اسأل المكان قبل ما تروح.');
  });

  it('groups items the way the facility filed them, ungrouped last', () => {
    const groups = groupItems([
      { nameAr: 'أ', categoryAr: null },
      { nameAr: 'ب', categoryAr: 'فيتامينات' },
      { nameAr: 'ج', categoryAr: 'أجهزة' },
      { nameAr: 'د', categoryAr: 'فيتامينات' },
    ]);
    expect(groups.map((g) => g.category)).toEqual(['أجهزة', 'فيتامينات', null]);
    expect(groups[1].items).toHaveLength(2);
  });

  it('prefers the published schedule hours over the free-text hours', () => {
    const published = [{ weekday: 1, opensAt: '09:00', closesAt: '13:00' }];
    const profile = [{ weekday: 2, opensAt: '10:00', closesAt: '14:00' }];
    expect(hoursToShow(published, profile)).toEqual({ rows: published, source: 'published' });
    expect(hoursToShow([], profile)).toEqual({ rows: profile, source: 'profile' });
    expect(hoursToShow([], [])).toEqual({ rows: [], source: 'none' });
    expect(hoursToShow(undefined, undefined)).toEqual({ rows: [], source: 'none' });
  });

  it('reads an offer’s validity in the clinic’s own days', () => {
    expect(offerValidity({ startsOn: '2026-12-01', endsOn: '2026-12-12' })).toBe('من ١ ديسمبر لحد ١٢ ديسمبر');
    expect(offerValidity({ startsOn: null, endsOn: '2026-12-12' })).toBe('لحد ١٢ ديسمبر');
    expect(offerValidity({ startsOn: '2026-12-01', endsOn: null })).toBe('من ١ ديسمبر');
    expect(offerValidity({ startsOn: null, endsOn: null })).toBe('');
  });
});

describe('what a patient can do with a service', () => {
  it('reads the state the API sends', () => {
    expect(bookingState({ bookingMode: 'DIRECT', bookingState: 'BOOKABLE' })).toBe('BOOKABLE');
    expect(bookingState({ bookingMode: 'DIRECT', bookingState: 'NO_SLOTS' })).toBe('NO_SLOTS');
    expect(bookingState({ bookingMode: 'REQUEST', bookingState: 'REQUEST' })).toBe('REQUEST');
    expect(bookingState({ bookingMode: 'CONTACT_ONLY', bookingState: 'CONTACT_ONLY' })).toBe('CONTACT_ONLY');
  });

  it('works the same state out from an older payload with no bookingState', () => {
    expect(bookingState({ bookingMode: 'DIRECT', nextSlotAt: '2026-12-10T08:00:00.000Z' })).toBe('BOOKABLE');
    expect(bookingState({ bookingMode: 'DIRECT', nextSlotAt: null })).toBe('NO_SLOTS');
    expect(bookingState({ bookingMode: 'DIRECT', slots: [{ id: 's1' }] })).toBe('BOOKABLE');
    expect(bookingState({ bookingMode: 'REQUEST', nextSlotAt: null })).toBe('REQUEST');
    expect(bookingState({ bookingMode: 'CONTACT_ONLY', nextSlotAt: null })).toBe('CONTACT_ONLY');
  });

  it('offers a booking link only where the API would accept the booking', () => {
    expect(bookingCta('BOOKABLE', 'sv1').href).toBe('/book?service=sv1&mode=DIRECT');
    expect(bookingCta('REQUEST', 'sv1').href).toBe('/book?service=sv1&mode=REQUEST');
    expect(bookingCta('CONTACT_ONLY', 'sv1').href).toBeNull();
  });

  it('sends a direct service with no published time to a request, never to the phone', () => {
    const cta = bookingCta('NO_SLOTS', 'sv1');
    expect(cta.href).toBe('/book?service=sv1&mode=REQUEST');
    expect(cta.label).toBe('اطلب حجز');
    expect(cta.note).not.toMatch(/اتصل/);
  });

  it("names the booking mode in the place's own word, and leaves a clinic's exactly as it was", () => {
    expect(bookingModeLabelAr('CONTACT_ONLY', 'CLINIC')).toBe('تواصل مع العيادة');
    expect(bookingModeLabelAr('CONTACT_ONLY', null)).toBe('تواصل مع العيادة');
    expect(bookingModeLabelAr('CONTACT_ONLY', 'LABORATORY')).toBe('تواصل مع المعمل');
    expect(bookingModeLabelAr('CONTACT_ONLY', 'PHARMACY')).toBe('تواصل مع الصيدلية');
    expect(bookingModeLabelAr('CONTACT_ONLY', 'HOSPITAL')).toBe('تواصل مع المستشفى');
    // Only the contact-only mode carries the word: a booked mode reads the same everywhere.
    expect(bookingModeLabelAr('DIRECT', 'LABORATORY')).toBe('حجز مباشر بميعاد');
    expect(bookingModeLabelAr('REQUEST', 'PHARMACY')).toBe('طلب حجز يأكده الاستقبال');
  });

  it('names the place in the panel the way its own owner would', () => {
    expect(facilityWord('LABORATORY')).toBe('المعمل');
    expect(facilityWord('RADIOLOGY')).toBe('مركز الأشعة');
    expect(facilityWord('PHARMACY')).toBe('الصيدلية');
    expect(facilityWord('CLINIC')).toBe('العيادة');
    expect(facilityWord(null)).toBe('العيادة');
  });
});
