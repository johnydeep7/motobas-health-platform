import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import BookPage from '../../app/_components/BookFlow';
import ManageBookingPage from '../../app/manage-booking/page';
import StaffPage from '../../app/staff/page';
import TeamPage from '../../app/staff/team/page';
import DoctorMePage from '../../app/staff/me/page';
import AdminPage from '../../app/admin/page';
import ManagePage from '../../app/admin/manage/page';
import BookLayout, { metadata as bookMetadata } from '../../app/book/layout';
import StaffLayout, { metadata as staffMetadata } from '../../app/staff/layout';
import AdminLayout, { metadata as adminMetadata } from '../../app/admin/layout';
import ManageBookingLayout, { metadata as manageMetadata } from '../../app/manage-booking/layout';
import { nav, resetNav } from '../helpers/nav';
import { mockFetch } from '../helpers/fetch';

const serviceDetail = {
  medicalService: { nameAr: 'كشف باطنة' },
  preparationInstructions: null,
  branch: { name: 'الفرع الرئيسي', addressLine: 'شارع الجمهورية', organization: { name: 'عيادة النور' }, village: { nameAr: 'مطوبس' } },
  onlinePaymentAvailable: false,
  price: 150,
};

describe('booking page', () => {
  it('loads the service and its slots, then lets the patient confirm', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    mockFetch((url) => {
      if (url.includes('/bookings/consent'))
        return {
          body: {
            version: '2026-12-11',
            title: 'قبل تأكيد الحجز',
            intro: 'الحجز من غير حساب.',
            points: ['بنبعت الاسم والرقم للعيادة.'],
            agreeLabel: 'قرأت الكلام ده، وموافق على حجز الميعاد بالبيانات دي.',
            privacyPath: '/privacy',
            privacyLabel: 'سياسة الخصوصية',
          },
        };
      if (url.includes('/bookings/otp/config')) return { body: { required: false } };
      if (url.includes('/slots'))
        return {
          body: {
            items: [{ id: 'sl1', startsAt: '2026-12-07T10:00:00+02:00', endsAt: '2026-12-07T10:30:00+02:00', remainingCapacity: 2 }],
          },
        };
      if (url.includes('/directory/services/s1')) return { body: serviceDetail };
      return undefined;
    });

    render(<BookPage />);

    expect(screen.getByRole('heading', { name: 'احجز ميعادك' })).toBeInTheDocument();
    expect(await screen.findByText('كشف باطنة')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'نقدًا في العيادة' })).toHaveAttribute('aria-checked', 'true');
    // The patient reads the notice and agrees before the booking can go through.
    fireEvent.click(await screen.findByRole('checkbox', { name: /موافق على حجز الميعاد/ }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'تأكيد الحجز' })).toBeEnabled());
  });

  it('asks for a service first when the link has none', () => {
    resetNav();
    nav.searchParams = new URLSearchParams('');
    mockFetch(() => ({ body: {} }));
    render(<BookPage />);
    // The dead end is a card with one way forward, not a bare sentence.
    expect(screen.getByRole('heading', { name: 'اختر الخدمة أولًا' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ابحث عن خدمة' })).toBeInTheDocument();
  });

  it('says the service is gone instead of showing an empty booking form', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=missing');
    mockFetch((url) => (url.includes('/bookings/otp/config') ? { body: { required: false } } : { status: 404 }));
    render(<BookPage />);
    expect(await screen.findByRole('heading', { name: 'هذه الخدمة غير موجودة أو غير متاحة للحجز الآن' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'ابحث عن خدمة أخرى' })).toBeInTheDocument();
  });
});

describe('manage booking page', () => {
  it('opens the booking from the secret in the link fragment', async () => {
    window.history.replaceState(null, '', '/manage-booking#r=MTB-1234567890&t=' + 'a'.repeat(32));
    mockFetch((url) => {
      if (url.includes('/bookings/manage/lookup')) {
        return {
          body: {
            publicReference: 'MTB-1234567890',
            status: 'CONFIRMED',
            mode: 'DIRECT',
            createdAt: '2026-12-06T20:00:00Z',
            confirmedStartAt: '2026-12-07T08:00:00Z',
            confirmedEndAt: '2026-12-07T08:30:00Z',
            preferredStartAt: null,
            cancellationReason: null,
            paymentMethod: 'CASH_AT_CLINIC',
            payment: null,
            service: {
              id: 's1',
              name: 'كشف باطنة',
              doctorName: null,
              clinicName: 'عيادة النور',
              clinicPhone: '01004419520',
              address: 'شارع الجمهورية',
            },
          },
        };
      }
      return undefined;
    });

    render(<ManageBookingPage />);

    expect(await screen.findByRole('heading', { name: 'تفاصيل الحجز' })).toBeInTheDocument();
    expect(screen.getByText('الحجز مؤكد')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'غيّر الميعاد' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'إلغاء الحجز' })).toBeInTheDocument();
  });

  it('does not show patient data on the page, only the booking', async () => {
    window.history.replaceState(null, '', '/manage-booking#r=MTB-1234567890&t=' + 'a'.repeat(32));
    mockFetch(() => ({
      body: {
        publicReference: 'MTB-1234567890',
        status: 'CANCELLED',
        mode: 'REQUEST',
        createdAt: '2026-12-06T20:00:00Z',
        confirmedStartAt: null,
        confirmedEndAt: null,
        preferredStartAt: null,
        cancellationReason: 'طلب المريض',
        service: null,
      },
    }));
    render(<ManageBookingPage />);

    expect(await screen.findByText('أُلغي الحجز')).toBeInTheDocument();
    expect(screen.getByText('طلب المريض')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'إلغاء الحجز' })).not.toBeInTheDocument();
  });
});

describe('staff and admin screens', () => {
  it('shows the staff login when there is no session', async () => {
    mockFetch(() => ({ status: 401 }));
    render(<StaffPage />);
    expect(await screen.findByRole('heading', { name: 'دخول الموظفين' })).toBeInTheDocument();
  });

  it('shows the team login when there is no session', async () => {
    mockFetch(() => ({ status: 401 }));
    render(<TeamPage />);
    expect(await screen.findByRole('heading', { name: 'دخول الموظفين' })).toBeInTheDocument();
  });

  it('shows the doctor login when there is no session', async () => {
    mockFetch(() => ({ status: 401 }));
    render(<DoctorMePage />);
    expect((await screen.findAllByRole('heading', { name: 'دخول الأطباء' })).length).toBeGreaterThan(0);
  });

  it('shows the admin login when there is no session', async () => {
    mockFetch(() => ({ status: 401 }));
    render(<AdminPage />);
    expect(await screen.findByRole('heading', { name: 'دخول الإدارة' })).toBeInTheDocument();
  });

  it('shows the manage-panel login when there is no session', async () => {
    mockFetch(() => ({ status: 401 }));
    render(<ManagePage />);
    expect(await screen.findByRole('heading', { name: 'دخول الإدارة' })).toBeInTheDocument();
  });
});

describe('route layouts', () => {
  it('keeps every private screen out of search engines', () => {
    for (const metadata of [bookMetadata, staffMetadata, adminMetadata, manageMetadata]) {
      expect(metadata.robots).toEqual({ index: false, follow: false });
    }
  });

  it('passes the page through without adding a second shell', () => {
    for (const Layout of [BookLayout, StaffLayout, AdminLayout, ManageBookingLayout]) {
      const { container, unmount } = render(<>{Layout({ children: <p>محتوى الصفحة</p> })}</>);
      expect(container.textContent).toBe('محتوى الصفحة');
      unmount();
    }
  });
});
