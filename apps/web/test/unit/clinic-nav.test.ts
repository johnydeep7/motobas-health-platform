import { describe, expect, it } from 'vitest';
import { clinicTabFor, CLINIC_TAB_VIEW, CLINIC_TABS } from '../../app/_lib/clinic-nav';

/**
 * Which tab is lit for which screen.
 *
 * The bar has five tabs and the panel has sixteen screens, so every screen has to belong to exactly one tab: a screen
 * that belongs to none leaves the bar with nothing lit, and the desk loses its place.
 */
describe('the clinic tab bar mapping', () => {
  it('has the five tabs the panel asked for, in that order', () => {
    expect(CLINIC_TABS.map((t) => t.label)).toEqual(['النهاردة', 'الحجوزات', 'التقارير', 'العيادة', 'المزيد']);
  });

  it('lights one tab for every screen of the panel, and never none', () => {
    const views = [
      'today',
      'list',
      'reports',
      'patientReports',
      'reportSettings',
      'reviews',
      'payments',
      'schedule',
      'phone',
      'services',
      'profile',
      'facility',
      'queue',
      'modules',
      'clinicHome',
      'password',
    ] as const;
    const lit = views.map((v) => clinicTabFor(v));
    expect(lit.every((tab) => CLINIC_TABS.some((t) => t.key === tab))).toBe(true);
    expect(clinicTabFor('today')).toBe('today');
    expect(clinicTabFor('phone')).toBe('today');
    expect(clinicTabFor('list')).toBe('bookings');
    expect(clinicTabFor('reports')).toBe('reports');
    expect(clinicTabFor('clinicHome')).toBe('clinic');
    expect(clinicTabFor('queue')).toBe('clinic');
    expect(clinicTabFor('password')).toBe('more');
    expect(clinicTabFor('reviews')).toBe('more');
  });

  it('opens a real screen from each tab that opens one', () => {
    for (const view of Object.values(CLINIC_TAB_VIEW)) {
      expect(typeof view).toBe('string');
      expect(view.length).toBeGreaterThan(0);
    }
    expect(CLINIC_TAB_VIEW.clinic).toBe('clinicHome');
  });
});
