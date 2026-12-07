import { describe, expect, it } from 'vitest';
import {
  FACILITY_TYPE_AR, catalogHeading, facilityShape, formatPrice, groupItems, hoursToShow, offerValidity, servicesHeading,
} from '../../app/_lib/facility';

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
    for (const type of ['CLINIC', 'INDIVIDUAL_PRACTICE', 'LABORATORY', 'RADIOLOGY', 'PHARMACY', 'HOSPITAL', 'MEDICAL_COMPLEX', 'OPTICS', 'MEDICAL_SUPPLIES']) {
      expect(FACILITY_TYPE_AR[type]).toBeTruthy();
    }
  });

  it('shows a price the facility gave, and says so when it did not', () => {
    expect(formatPrice(150, 'EGP')).toBe('150 جنيه');
    expect(formatPrice('99.5', 'EGP')).toBe('99.50 جنيه');
    expect(formatPrice(null, 'EGP')).toBe('السعر مش مسجّل، اسأل المكان.');
    expect(formatPrice(0, 'EGP')).toBe('0 جنيه');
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
