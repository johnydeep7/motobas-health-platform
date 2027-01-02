import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import StaffPage from '../../app/staff/page';
import { mockFetch } from '../helpers/fetch';

/**
 * «لوحة الاستقبال»: every chip opens its screen and the same chip puts the desk back on the list.
 *
 * The panels themselves are stubbed here on purpose: what this walks is the panel's own navigation — sixteen buttons in
 * five groups — and each screen's title. The screens have their own tests; this one proves the way in and the way back.
 */
vi.mock('../../app/_components/PhoneBookingPanel', () => ({ default: () => <p>phone-booking</p> }));
vi.mock('../../app/_components/PatientReportsPanel', () => ({ default: () => <p>patient-reports</p> }));
vi.mock('../../app/_components/ReportVisibilityPanel', () => ({ default: () => <p>report-settings</p> }));
vi.mock('../../app/_components/FacilityPagePanel', () => ({ default: () => <p>facility-page</p> }));
vi.mock('../../app/_components/QueueCodePanel', () => ({ default: () => <p>queue-code</p> }));
vi.mock('../../app/_components/ClinicReviewsPanel', () => ({ default: () => <p>reviews</p> }));
vi.mock('../../app/_components/PaymentsPanel', () => ({ default: () => <p>payments</p> }));

const membership = {
  organizationId: 'o1',
  branchId: 'b1',
  role: 'OWNER',
  organization: { name: 'عيادة النور' },
  branchName: 'الفرع الرئيسي',
};

// «الدفع الأونلاين» is the clinic-wide owner's chip and has its own test in staff-authenticated, where the owner holds
// no single branch.
const SCREENS = [
  'حجز بالتليفون',
  'تقارير المرضى',
  'التقارير اللي تظهر ليا',
  'صفحة المكان',
  'الطابور الحي',
  'تقييمات المرضى',
  'كلمة المرور',
];

describe('the staff panel, walked chip by chip', () => {
  it('opens each screen from its chip and comes back with the same chip', async () => {
    mockFetch((url) => {
      if (url.endsWith('/auth/me')) return { body: { csrfToken: 'csrf-1', user: { memberships: [membership] } } };
      if (url.endsWith('/organizations/o1')) return { body: { branches: [{ id: 'b1', name: 'الفرع الرئيسي' }] } };
      // The list screen reads `bookings` and the day screen reads a report: an empty answer is still the right shape.
      if (url.includes('/day'))
        return { body: { date: '', totals: { bookings: 0, activeBookings: 0, distinctPatients: 0, byStatus: {} }, bookings: [] } };
      if (url.includes('/bookings/organizations/')) return { body: { bookings: [] } };
      return { body: {} };
    });
    render(<StaffPage />);

    for (const label of SCREENS) {
      fireEvent.click(await screen.findByRole('button', { name: label }));
      expect(await screen.findByRole('heading', { level: 1, name: label })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'true');

      fireEvent.click(screen.getByRole('button', { name: label }));
      expect(await screen.findByRole('heading', { level: 1, name: 'كل الحجوزات' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: label })).toHaveAttribute('aria-pressed', 'false');
    }

    // And the day screen is reachable the same way from the list, which is where the walk left the desk.
    fireEvent.click(screen.getByRole('button', { name: 'مواعيد النهاردة' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'مواعيد النهاردة' })).toBeInTheDocument();
  });

  it('does not offer «تقارير المرضى» to a pharmacy: the tab opens and the API refuses it', async () => {
    const pharmacy = { ...membership, role: 'OWNER', organization: { name: 'صيدلية الشفاء', type: 'PHARMACY' } };
    mockFetch((url) => {
      if (url.endsWith('/auth/me')) return { body: { csrfToken: 'csrf-1', user: { memberships: [pharmacy] } } };
      if (url.endsWith('/organizations/o1')) return { body: { branches: [{ id: 'b1', name: 'الفرع الرئيسي' }] } };
      if (url.includes('/day'))
        return { body: { date: '', totals: { bookings: 0, activeBookings: 0, distinctPatients: 0, byStatus: {} }, bookings: [] } };
      if (url.includes('/bookings/organizations/')) return { body: { bookings: [] } };
      return { body: {} };
    });
    render(<StaffPage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'مواعيد النهاردة' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تقارير المرضى' })).toBeNull();
    // The rest of the reports group is still there: only the clinic's own reports screen is withheld.
    expect(screen.getByRole('button', { name: 'التقارير والإحصائيات' })).toBeInTheDocument();
  });

  it('keeps the three day screens in the first group, and the day screen is the one it opens on', async () => {
    mockFetch((url) => {
      if (url.endsWith('/auth/me')) return { body: { csrfToken: 'csrf-1', user: { memberships: [membership] } } };
      if (url.endsWith('/organizations/o1')) return { body: { branches: [{ id: 'b1', name: 'الفرع الرئيسي' }] } };
      return { body: {} };
    });
    render(<StaffPage />);

    expect(await screen.findByRole('heading', { level: 1, name: 'مواعيد النهاردة' })).toBeInTheDocument();
    const nav = screen.getByRole('navigation', { name: 'أقسام لوحة الاستقبال' });
    expect(nav).toHaveTextContent('النهاردة');
    expect(nav).toHaveTextContent('التقارير');
    expect(nav).toHaveTextContent('العيادة');
    expect(nav).toHaveTextContent('الظهور والسمعة');
    expect(nav).toHaveTextContent('الفريق والحساب');
    expect(screen.getByRole('button', { name: 'مواعيد النهاردة' })).toHaveAttribute('aria-pressed', 'true');
  });
});
