import type { StaffView } from '../staff/page-title';

/**
 * The five tabs of the clinic panel on a phone, and which screen each one opens.
 *
 * The desk does five things: reads its day, finds a booking, reads its numbers, changes the place it works for, and
 * everything else. The bar is those five, so the mapping is one table here instead of a rule repeated in the page: a
 * screen added to the panel is given a tab in this file, and the bar cannot show a tab that opens nothing.
 */
export type ClinicTabKey = 'today' | 'bookings' | 'reports' | 'clinic' | 'more';

export const CLINIC_TABS: { key: ClinicTabKey; label: string }[] = [
  { key: 'today', label: 'النهاردة' },
  { key: 'bookings', label: 'الحجوزات' },
  { key: 'reports', label: 'التقارير' },
  { key: 'clinic', label: 'العيادة' },
  { key: 'more', label: 'المزيد' },
];

/** The screen each tab opens when it is chosen. «المزيد» opens the sheet instead, so it has no screen of its own. */
export const CLINIC_TAB_VIEW: Record<Exclude<ClinicTabKey, 'more'>, StaffView | 'clinicHome'> = {
  today: 'today',
  bookings: 'list',
  reports: 'reports',
  clinic: 'clinicHome',
};

/** Which tab is lit for the screen on show. «المزيد» stays lit for the screens its sheet opened. */
export function clinicTabFor(view: StaffView | 'clinicHome'): ClinicTabKey {
  switch (view) {
    case 'today':
    case 'phone':
      return 'today';
    case 'list':
      return 'bookings';
    case 'reports':
    case 'patientReports':
    case 'reportSettings':
      return 'reports';
    case 'services':
    case 'schedule':
    case 'profile':
    case 'facility':
    case 'whatsapp':
    case 'queue':
    case 'modules':
    case 'clinicHome':
      return 'clinic';
    case 'reviews':
    case 'payments':
    case 'password':
      return 'more';
  }
}
