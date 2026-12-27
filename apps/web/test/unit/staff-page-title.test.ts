import { describe, expect, it } from 'vitest';
import { staffPageTitle, type StaffView } from '../../app/staff/page-title';

const WORDS = { place: 'الصيدلية', services: 'خدمات بمواعيد' };

describe('staffPageTitle', () => {
  it("gives every screen its own heading, and none of them the password screen's", () => {
    // The three that used to read «كلمة المرور» are here by name, because that is the bug this guards.
    expect(staffPageTitle('reportSettings', WORDS)).toBe('التقارير اللي تظهر ليا');
    // The screen is the live queue now: the board at the desk, the wall screen and the code at the door in one tab.
    expect(staffPageTitle('queue', WORDS)).toBe('الطابور الحي');
    expect(staffPageTitle('reviews', WORDS)).toBe('تقييمات المرضى');
    expect(staffPageTitle('password', WORDS)).toBe('كلمة المرور');
  });

  it('names the place the way the place names itself', () => {
    expect(staffPageTitle('profile', { place: 'المعمل', services: 'الخدمات والأسعار' })).toBe('بيانات المعمل');
    expect(staffPageTitle('services', { place: 'المعمل', services: 'الخدمات والأسعار' })).toBe('الخدمات والأسعار');
  });

  it('covers every view, so a new screen cannot be added without a heading', () => {
    const views: StaffView[] = [
      'today',
      'list',
      'reports',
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
    ];
    const titles = views.map((v) => staffPageTitle(v, WORDS));
    expect(titles.every((t) => t.trim().length > 0)).toBe(true);
    // Only the password screen may carry that heading.
    expect(titles.filter((t) => t === 'كلمة المرور')).toHaveLength(1);
    expect(new Set(titles).size).toBe(views.length);
  });
});
