import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import StaffPage from '../../app/staff/page';
import { mockFetch, urls } from '../helpers/fetch';
import { pickDate } from '../helpers/date-picker';

type Reply = { status?: number; body?: unknown };

const membership = {
  organizationId: 'o1',
  branchId: 'b1',
  role: 'OWNER',
  organization: { name: 'عيادة النور' },
  branchName: 'الفرع الرئيسي',
};
type BookingFixture = {
  id: string;
  publicReference: string;
  patientNameSnapshot: string;
  patientPhoneSnapshot: string;
  status: string;
  mode: string;
  preferredStartAt: string | null;
  confirmedStartAt: string | null;
  operationalNote: string | null;
  branchServiceId: string;
  paymentMethod: string;
  payment: null;
};
const booking: BookingFixture = {
  id: 'bk1',
  publicReference: 'MTB-1234567890',
  patientNameSnapshot: 'محمد علي',
  patientPhoneSnapshot: '01004419520',
  status: 'CONFIRMED',
  mode: 'DIRECT',
  preferredStartAt: null,
  confirmedStartAt: '2026-12-07T08:00:00Z',
  operationalNote: null,
  branchServiceId: 's1',
  paymentMethod: 'CASH',
  payment: null,
};
const pendingBooking: BookingFixture = {
  ...booking,
  id: 'bk2',
  publicReference: 'MTB-2222222222',
  patientNameSnapshot: 'سعاد فتحي',
  status: 'PENDING',
  confirmedStartAt: null,
  preferredStartAt: '2026-12-08T09:00:00Z',
  mode: 'REQUEST',
};

/** A signed-in receptionist with one branch membership. */
function staffApi(overrides: (url: string, init?: RequestInit) => Reply | undefined = () => undefined) {
  return mockFetch((url, init) => {
    const override = overrides(url, init);
    if (override) return override;
    if (url.endsWith('/auth/me')) return { body: { csrfToken: 'csrf-1', user: { memberships: [membership] } } };
    if (url.endsWith('/organizations/o1')) return { body: { branches: [{ id: 'b1', name: 'الفرع الرئيسي' }] } };
    if (url.includes('/branches/b1/day')) return { body: dayReport([booking, pendingBooking]) };
    if (url.includes('/bookings/organizations/o1/branches/b1?status=PENDING')) return { body: { bookings: [pendingBooking] } };
    if (url.includes('/bookings/organizations/o1/branches/b1')) return { body: { bookings: [booking, pendingBooking] } };
    return undefined;
  });
}

/** The day screen reads the same bookings as the list, in the shape the day endpoint returns. */
const asDay = (b: BookingFixture) => ({ ...b, service: 'كشف باطنة', doctor: null });
const dayReport = (items: BookingFixture[]) => ({
  date: '2026-12-07',
  timeZone: 'Africa/Cairo',
  truncated: false,
  hours: [],
  totals: {
    bookings: items.length,
    activeBookings: items.length,
    distinctPatients: items.length,
    byStatus: items.reduce<Record<string, number>>((acc, b) => ({ ...acc, [b.status]: (acc[b.status] ?? 0) + 1 }), {}),
  },
  byBranch: [],
  bookings: items.map(asDay),
});

/** Reception lands on the day screen, so a test that needs the full list opens it first. */
const openList = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'كل الحجوزات' }));
  await screen.findByRole('heading', { name: 'كل الحجوزات' });
};

// The slot picker hides slots that have already started, so the fixture day has to move with the clock; a hardcoded
// date makes this test rot the morning that date arrives.
const slotDay = new Date(Date.now() + 24 * 60 * 60_000).toISOString().slice(0, 10);
const slotAt = (time: string) => `${slotDay}T${time}:00Z`;

describe('staff dashboard, signed in', () => {
  it('lists the branch bookings with the actions the role allows', async () => {
    staffApi();
    render(<StaffPage />);

    expect(await screen.findByRole('heading', { name: 'مواعيد النهاردة' })).toBeInTheDocument();
    await openList();
    expect(await screen.findByText('محمد علي')).toBeInTheDocument();
    expect(screen.getByText('سعاد فتحي')).toBeInTheDocument();
    expect(screen.getAllByText('مؤكد').length).toBeGreaterThan(0);
    expect(screen.getAllByText('قيد المراجعة').length).toBeGreaterThan(0);
    expect(screen.getAllByText('كاش في العيادة').length).toBe(2);
    expect(screen.getByText(/01004419520 · MTB-1234567890/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'تغيير الميعاد' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'رمز إدارة جديد' }).length).toBe(2);
    expect(screen.getByRole('button', { name: 'خلصت' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'مجاش' })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'إلغاء' }).length).toBe(2);
  });

  it('shows the branch picker with the clinic and role on it', async () => {
    staffApi();
    render(<StaffPage />);
    const picker = (await screen.findAllByRole('combobox'))[0];
    expect(picker).toHaveValue('o1|b1');
    expect(screen.getByRole('option', { name: 'عيادة النور (المالك) - الفرع الرئيسي' })).toBeInTheDocument();
  });

  it('issues a fresh management token and shows it once', async () => {
    const api = staffApi((url, init) => {
      if (url.endsWith('/bk1/reissue-token') && init?.method === 'POST') return { body: { manageToken: 'tok-abcdef123456' } };
      return undefined;
    });
    render(<StaffPage />);
    await screen.findByText('محمد علي');
    await openList();

    fireEvent.click(screen.getAllByRole('button', { name: 'رمز إدارة جديد' })[0]);

    expect(await screen.findByText(/رمز جديد للحجز MTB-1234567890/)).toBeInTheDocument();
    expect(screen.getByText('tok-abcdef123456')).toBeInTheDocument();
    expect(urls(api.calls).some((u) => u.endsWith('/bk1/reissue-token'))).toBe(true);
  });

  it('closes a visit and marks a no-show, both behind a confirmation in the page', async () => {
    const api = staffApi((url, init) => {
      if (init?.method === 'POST' && (url.endsWith('/bk1/complete') || url.endsWith('/bk1/no-show'))) return { body: {} };
      return undefined;
    });
    render(<StaffPage />);
    await screen.findByText('محمد علي');
    await openList();

    fireEvent.click(screen.getByRole('button', { name: 'خلصت' }));
    // The question is the page's own dialog: the browser's box cannot be answered by any automated run.
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، خلصت' }));
    await waitFor(() => expect(urls(api.calls).some((u) => u.endsWith('/bk1/complete'))).toBe(true));

    fireEvent.click(screen.getByRole('button', { name: 'مجاش' }));
    expect(await screen.findByText('تسجيل إن محمد علي ماحضرش؟')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'أيوة، ماحضرش' }));
    await waitFor(() => expect(urls(api.calls).some((u) => u.endsWith('/bk1/no-show'))).toBe(true));
  });

  it('explains why a visit cannot be closed early', async () => {
    // The fixture's appointment is in the past, so the server's refusal is the other rule. The screen has to name the
    // rule that actually refused: more than an hour early, or a booking that is no longer confirmed.
    staffApi((url, init) => (init?.method === 'POST' && url.endsWith('/bk1/complete') ? { status: 409, body: {} } : undefined));
    render(<StaffPage />);
    await screen.findByText('محمد علي');
    await openList();
    fireEvent.click(screen.getByRole('button', { name: 'خلصت' }));
    // The page asks first: the refusal is what comes back when he says yes.
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، خلصت' }));
    expect(await screen.findByText('مينفعش تقفل الزيارة دي؛ الحجز مش مؤكد.')).toBeInTheDocument();
  });

  it('cancels a booking only after the receptionist confirms', async () => {
    const api = staffApi((url, init) => (init?.method === 'POST' && url.endsWith('/bk1/cancel') ? { body: {} } : undefined));
    render(<StaffPage />);
    await screen.findByText('محمد علي');
    await openList();

    fireEvent.click(screen.getAllByRole('button', { name: 'إلغاء' })[0]);
    expect(await screen.findByText('إلغاء الحجز MTB-1234567890؟')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'سيبها' }));
    expect(urls(api.calls).some((u) => u.endsWith('/cancel'))).toBe(false);
  });

  it('opens the slot picker for a pending request and confirms the chosen slot', async () => {
    const api = staffApi((url, init) => {
      if (url.includes('/services/s1/schedule/slots'))
        return {
          body: [
            { id: 'sl1', startsAt: slotAt('09:00'), capacity: 3, bookedCount: 1, status: 'OPEN' },
            { id: 'sl2', startsAt: slotAt('09:30'), capacity: 1, bookedCount: 1, status: 'OPEN' },
          ],
        };
      if (init?.method === 'POST' && url.endsWith('/bk2/confirm')) return { body: {} };
      return undefined;
    });
    render(<StaffPage />);
    await screen.findByText('سعاد فتحي');
    await openList();

    fireEvent.click(screen.getByRole('button', { name: 'تأكيد' }));
    expect(await screen.findByText(/اختار ميعاد لـ سعاد فتحي/)).toBeInTheDocument();

    pickDate('اليوم', slotDay);
    fireEvent.click(await screen.findByRole('button', { name: /[٠-٩]/ }));

    expect(await screen.findByText('اتأكد الحجز.')).toBeInTheDocument();
    expect(urls(api.calls).some((u) => u.endsWith('/bk2/confirm'))).toBe(true);
  });

  it('says the slot was taken when confirming loses the race', async () => {
    staffApi((url, init) => {
      if (url.includes('/services/s1/schedule/slots'))
        return { body: [{ id: 'sl1', startsAt: slotAt('09:00'), capacity: 3, bookedCount: 1, status: 'OPEN' }] };
      if (init?.method === 'POST' && url.endsWith('/bk2/confirm')) return { status: 409, body: {} };
      return undefined;
    });
    render(<StaffPage />);
    await screen.findByText('سعاد فتحي');
    await openList();
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد' }));
    await screen.findByLabelText('اليوم');
    pickDate('اليوم', slotDay);
    fireEvent.click(await screen.findByRole('button', { name: /[٠-٩]/ }));
    expect(await screen.findByText('الميعاد ده مبقاش متاح أو الحجز اتغير. اختار ميعاد تاني.')).toBeInTheDocument();
  });

  it('opens the reports view for the branch', async () => {
    staffApi((url) => {
      if (url.includes('/bookings/organizations/o1/branches/b1/day'))
        return {
          body: {
            date: '2026-12-07',
            hours: [],
            totals: { bookings: 0, activeBookings: 0, distinctPatients: 0, byStatus: {} },
            byBranch: [],
            truncated: false,
            bookings: [],
          },
        };
      if (url.includes('/bookings/organizations/o1/branches/b1/analytics'))
        return {
          body: {
            from: '2026-11-08',
            to: '2026-12-07',
            totals: { bookings: 0, activeBookings: 0, distinctPatients: 0, returningPatients: 0, newPatients: 0, byStatus: {} },
            rates: { cancelPct: null, noShowPct: null, expiredPct: null },
            daily: [],
            weekdays: [],
            hours: [],
            services: [],
            trendPct: null,
            peak: { cells: [], max: 0, weekdays: [] },
            forecast: { method: 'x', confidence: 'insufficient', items: [] },
            insights: [],
          },
        };
      return undefined;
    });
    render(<StaffPage />);
    await openList();
    fireEvent.click(screen.getByRole('button', { name: 'التقارير والإحصائيات' }));
    expect(await screen.findByText('تقرير اليوم')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'كل الحجوزات' })).toBeInTheDocument();
  });

  it('opens the services, schedule, profile and payment panels for a manager', async () => {
    staffApi((url) => {
      if (url.endsWith('/organizations/o1/branches/b1/services'))
        return {
          body: [{ id: 's1', name: 'كشف باطنة', doctor: null, bookingMode: 'DIRECT', durationMinutes: 30, isActive: true, price: 150 }],
        };
      if (url.includes('/services/s1/schedule/rules')) return { body: [] };
      if (url.endsWith('/organizations/o1/branches/b1/profile'))
        return {
          body: {
            organization: { id: 'o1', name: 'عيادة النور', description: null, logoUrl: null },
            branch: {
              id: 'b1',
              name: 'الفرع الرئيسي',
              addressLine: 'شارع الجمهورية',
              phone: null,
              directions: null,
              latitude: null,
              longitude: null,
              photoUrls: [],
              hours: [],
            },
          },
        };
      if (url.endsWith('/payments/organizations/o1/overview'))
        return {
          body: {
            providerMode: 'none',
            destination: 'CLINIC',
            platformAccountAvailable: false,
            configured: false,
            canTakeOnline: false,
            account: null,
            services: [],
          },
        };
      return undefined;
    });
    render(<StaffPage />);
    await screen.findByText('محمد علي');

    fireEvent.click(screen.getByRole('button', { name: 'الخدمات والأسعار' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'الخدمات والأسعار' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'الخدمات والأسعار' }));
    fireEvent.click(screen.getByRole('button', { name: 'مواعيد العمل' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'مواعيد العمل' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'مواعيد العمل' }));
    fireEvent.click(screen.getByRole('button', { name: 'بيانات العيادة' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'بيانات العيادة' })).toBeInTheDocument();
  });

  it('gives a clinic-wide owner the online payment panel', async () => {
    mockFetch((url) => {
      if (url.endsWith('/auth/me'))
        return {
          body: {
            csrfToken: 'c',
            user: { memberships: [{ organizationId: 'o1', branchId: null, role: 'OWNER', organization: { name: 'عيادة النور' } }] },
          },
        };
      if (url.endsWith('/organizations/o1')) return { body: { branches: [] } };
      if (url.includes('/bookings/organizations/o1/day'))
        return {
          body: {
            date: '2026-12-07',
            hours: [],
            totals: { bookings: 0, activeBookings: 0, distinctPatients: 0, byStatus: {} },
            byBranch: [],
            truncated: false,
            bookings: [],
          },
        };
      if (url.includes('/bookings/organizations/o1/analytics'))
        return {
          body: {
            from: '2026-11-08',
            to: '2026-12-07',
            totals: { bookings: 0, activeBookings: 0, distinctPatients: 0, returningPatients: 0, newPatients: 0, byStatus: {} },
            rates: { cancelPct: null, noShowPct: null, expiredPct: null },
            daily: [],
            weekdays: [],
            hours: [],
            services: [],
            trendPct: null,
            peak: { cells: [], max: 0, weekdays: [] },
            forecast: { method: 'x', confidence: 'insufficient', items: [] },
            insights: [],
          },
        };
      if (url.endsWith('/payments/organizations/o1/overview'))
        return {
          body: {
            providerMode: 'none',
            destination: 'CLINIC',
            platformAccountAvailable: false,
            configured: false,
            canTakeOnline: false,
            account: null,
            services: [],
          },
        };
      return { body: {} };
    });
    render(<StaffPage />);
    // A clinic-wide owner with no branch lands on the clinic-wide reports, which is the screen the title now names.
    await screen.findByRole('heading', { name: 'التقارير والإحصائيات' });

    fireEvent.click(await screen.findByRole('button', { name: 'الدفع الأونلاين' }));
    expect(await screen.findByText('الدفع الأونلاين مقفول على ميعاد. المرضى هيدفعوا كاش في العيادة.')).toBeInTheDocument();
  });

  it('changes the password only when the two entries match and are long enough', async () => {
    const api = staffApi((url, init) => (init?.method === 'POST' && url.endsWith('/auth/change-password') ? { body: {} } : undefined));
    render(<StaffPage />);
    await screen.findByText('محمد علي');
    fireEvent.click(screen.getByRole('button', { name: 'كلمة المرور' }));

    fireEvent.change(screen.getByLabelText('كلمة المرور الحالية'), { target: { value: 'old-password-1' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور الجديدة'), { target: { value: 'short' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByText('كلمة المرور لازم تكون 12 حرف على الأقل. المكتوب 5 حرف بس.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('كلمة المرور الجديدة'), { target: { value: 'a-long-enough-password' } });
    fireEvent.change(screen.getByLabelText('تأكيد كلمة المرور'), { target: { value: 'a-different-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByText('تأكيد كلمة المرور مش مطابق.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('تأكيد كلمة المرور'), { target: { value: 'a-long-enough-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));
    expect(await screen.findByText('اتغيرت كلمة المرور. أي جهاز تاني هيسجل خروج.')).toBeInTheDocument();
    expect(urls(api.calls).filter((u) => u.endsWith('/auth/change-password')).length).toBe(1);
  });

  it('asks an account whose password the admin set to choose its own at the first sign-in', async () => {
    staffApi((url) =>
      url.endsWith('/auth/me')
        ? { body: { csrfToken: 'csrf-1', user: { memberships: [membership], passwordChangeRequired: true } } }
        : undefined,
    );
    render(<StaffPage />);

    expect(await screen.findByText(/كلمة المرور اللي بتدخل بيه اتعملت لك من إدارة ميعاد/)).toBeInTheDocument();
    // The change screen opens by itself, so choosing a password is the next thing they do.
    expect(await screen.findByLabelText('كلمة المرور الحالية')).toBeInTheDocument();
    expect(screen.getByText(/اكتب كلمة المرور اللي استلمتها من الإدارة/)).toBeInTheDocument();
  });

  it('signs out and returns to the login form', async () => {
    const api = staffApi((url, init) => (init?.method === 'POST' && url.endsWith('/auth/logout') ? { body: {} } : undefined));
    render(<StaffPage />);
    await screen.findByText('محمد علي');
    fireEvent.click(screen.getByRole('button', { name: 'خروج' }));
    expect(await screen.findByRole('heading', { name: 'دخول الموظفين' })).toBeInTheDocument();
    expect(urls(api.calls).some((u) => u.endsWith('/auth/logout'))).toBe(true);
  });

  it('tells an account with no branch that it is not linked, and shows no empty list or retry', async () => {
    const api = mockFetch((url) => {
      if (url.endsWith('/auth/me'))
        return {
          body: {
            csrfToken: 'c',
            user: { memberships: [{ organizationId: 'o1', branchId: null, role: 'RECEPTION', organization: { name: 'عيادة النور' } }] },
          },
        };
      if (url.endsWith('/organizations/o1')) return { body: { branches: [] } };
      return { body: {} };
    });
    render(<StaffPage />);

    expect(await screen.findByRole('heading', { name: 'الحساب مش مربوط بأي مكان' })).toBeInTheDocument();
    expect(screen.getByText(/الربط بيتعمل من إدارة ميعاد/)).toBeInTheDocument();
    // The two lies the old panel told: an empty bookings list that reads as «no patients yet», and a report that
    // asked the owner to try again.
    expect(screen.queryByText('مفيش حجوزات لسه')).not.toBeInTheDocument();
    expect(screen.queryByText(/جرّب تاني/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'كل الحجوزات' })).not.toBeInTheDocument();
    // Nothing was asked of the bookings or the reports for an account that has no branch.
    expect(urls(api.calls).some((u) => u.includes('/bookings/'))).toBe(false);
    // It can still get out of the session.
    expect(screen.getByRole('button', { name: 'خروج' })).toBeInTheDocument();
  });

  it('opens the clinic-wide reports for an owner who picked all branches', async () => {
    mockFetch((url) => {
      if (url.endsWith('/auth/me'))
        return {
          body: {
            csrfToken: 'c',
            user: { memberships: [{ organizationId: 'o1', branchId: null, role: 'OWNER', organization: { name: 'عيادة النور' } }] },
          },
        };
      if (url.endsWith('/organizations/o1')) return { body: { branches: [] } };
      if (url.includes('/bookings/organizations/o1/day'))
        return {
          body: {
            date: '2026-12-07',
            hours: [],
            totals: { bookings: 0, activeBookings: 0, distinctPatients: 0, byStatus: {} },
            byBranch: [],
            truncated: false,
            bookings: [],
          },
        };
      if (url.includes('/bookings/organizations/o1/analytics'))
        return {
          body: {
            from: '2026-11-08',
            to: '2026-12-07',
            totals: { bookings: 0, activeBookings: 0, distinctPatients: 0, returningPatients: 0, newPatients: 0, byStatus: {} },
            rates: { cancelPct: null, noShowPct: null, expiredPct: null },
            daily: [],
            weekdays: [],
            hours: [],
            services: [],
            trendPct: null,
            peak: { cells: [], max: 0, weekdays: [] },
            forecast: { method: 'x', confidence: 'insufficient', items: [] },
            insights: [],
          },
        };
      return { body: {} };
    });
    render(<StaffPage />);
    expect(await screen.findByText('تقرير اليوم')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'عيادة النور (المالك) - كل الفروع' })).toBeInTheDocument();
  });

  it('lands an owner created with its facility on a branch, with the clinic screens it needs', async () => {
    // The account shape «إضافة حساب مالك» creates inside «إنشاء منشأة»: an OWNER membership with no branch.
    const api = mockFetch((url) => {
      if (url.endsWith('/auth/me'))
        return {
          body: {
            csrfToken: 'c',
            user: { memberships: [{ organizationId: 'o1', branchId: null, role: 'OWNER', organization: { name: 'عيادة النور' } }] },
          },
        };
      if (url.endsWith('/organizations/o1')) return { body: { branches: [{ id: 'b1', name: 'الفرع الرئيسي' }] } };
      if (url.includes('/bookings/organizations/o1/branches/b1')) return { body: { bookings: [] } };
      if (url.includes('/bookings/organizations/o1/day'))
        return {
          body: {
            date: '2026-12-07',
            hours: [],
            totals: { bookings: 0, activeBookings: 0, distinctPatients: 0, byStatus: {} },
            byBranch: [],
            truncated: false,
            bookings: [],
          },
        };
      if (url.includes('/bookings/organizations/o1/analytics'))
        return {
          body: {
            from: '2026-11-08',
            to: '2026-12-07',
            totals: { bookings: 0, activeBookings: 0, distinctPatients: 0, returningPatients: 0, newPatients: 0, byStatus: {} },
            rates: { cancelPct: null, noShowPct: null, expiredPct: null },
            daily: [],
            weekdays: [],
            hours: [],
            services: [],
            trendPct: null,
            peak: { cells: [], max: 0, weekdays: [] },
            forecast: { method: 'x', confidence: 'insufficient', items: [] },
            insights: [],
          },
        };
      if (url.endsWith('/organizations/o1/branches/b1/services')) return { body: [] };
      return undefined;
    });
    render(<StaffPage />);
    const picker = (await screen.findAllByRole('combobox'))[0];
    await waitFor(() => expect(picker).toHaveValue('o1|b1'));
    expect(screen.getByRole('option', { name: 'عيادة النور (المالك) - الفرع الرئيسي' })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: 'عيادة النور (المالك) - كل الفروع' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'فريق العمل' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'الخدمات والأسعار' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'الخدمات والأسعار' })).toBeInTheDocument();
    expect(urls(api.calls).some((u) => u.endsWith('/organizations/o1/branches/b1/services'))).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'الخدمات والأسعار' }));
    fireEvent.click(screen.getByRole('button', { name: 'مواعيد العمل' }));
    expect(await screen.findByRole('heading', { level: 2, name: 'مواعيد العمل' })).toBeInTheDocument();
  });

  it('lands a pharmacy owner on its own page, where its products live, not on an empty day of bookings', async () => {
    const api = mockFetch((url) => {
      if (url.endsWith('/auth/me'))
        return {
          body: {
            csrfToken: 'c',
            user: {
              memberships: [
                { organizationId: 'p1', branchId: null, role: 'OWNER', organization: { name: 'صيدلية النور', type: 'PHARMACY' } },
              ],
            },
          },
        };
      if (url.endsWith('/organizations/p1')) return { body: { branches: [{ id: 'pb1', name: 'الفرع الرئيسي' }] } };
      if (url.includes('/bookings/organizations/p1/branches/pb1')) return { body: { bookings: [] } };
      if (url.endsWith('/organizations/p1/branches/pb1/page')) return { body: { items: [], offers: [], photos: [] } };
      if (url.endsWith('/organizations/p1/branches/pb1/services')) return { body: [] };
      return undefined;
    });
    render(<StaffPage />);

    expect(await screen.findByRole('heading', { level: 2, name: 'صفحة المكان' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'مواعيد النهاردة' })).not.toBeInTheDocument();
    // The tab for appointment-based services says so, because a pharmacy's products are not that.
    expect(screen.getByRole('button', { name: 'خدمات بمواعيد' })).toBeInTheDocument();
    expect(urls(api.calls).some((u) => u.endsWith('/organizations/p1/branches/pb1/page'))).toBe(true);
  });

  it('lets a clinic-wide owner pick which branch a branch-level screen works on', async () => {
    const api = mockFetch((url) => {
      if (url.endsWith('/auth/me'))
        return {
          body: {
            csrfToken: 'c',
            user: { memberships: [{ organizationId: 'o1', branchId: null, role: 'OWNER', organization: { name: 'عيادة النور' } }] },
          },
        };
      if (url.endsWith('/organizations/o1'))
        return {
          body: {
            branches: [
              { id: 'b1', name: 'الفرع الرئيسي' },
              { id: 'b2', name: 'فرع السوق' },
            ],
          },
        };
      if (url.includes('/bookings/organizations/o1/branches/')) return { body: { bookings: [] } };
      if (url.includes('/bookings/organizations/o1/day'))
        return {
          body: {
            date: '2026-12-07',
            hours: [],
            totals: { bookings: 0, activeBookings: 0, distinctPatients: 0, byStatus: {} },
            byBranch: [],
            truncated: false,
            bookings: [],
          },
        };
      if (url.includes('/bookings/organizations/o1/analytics'))
        return {
          body: {
            from: '2026-11-08',
            to: '2026-12-07',
            totals: { bookings: 0, activeBookings: 0, distinctPatients: 0, returningPatients: 0, newPatients: 0, byStatus: {} },
            rates: { cancelPct: null, noShowPct: null, expiredPct: null },
            daily: [],
            weekdays: [],
            hours: [],
            services: [],
            trendPct: null,
            peak: { cells: [], max: 0, weekdays: [] },
            forecast: { method: 'x', confidence: 'insufficient', items: [] },
            insights: [],
          },
        };
      if (url.endsWith('/organizations/o1/branches/b1/services') || url.endsWith('/organizations/o1/branches/b2/services'))
        return { body: [] };
      return undefined;
    });
    render(<StaffPage />);
    const picker = (await screen.findAllByRole('combobox'))[0];
    await waitFor(() => expect(picker).toHaveValue('o1|b1'));

    fireEvent.change(picker, { target: { value: 'o1|ALL' } });
    fireEvent.click(screen.getByRole('button', { name: 'الخدمات والأسعار' }));
    const branchPicker = await screen.findByLabelText('الفرع');
    expect(branchPicker).toHaveValue('b1');

    fireEvent.change(branchPicker, { target: { value: 'b2' } });
    await waitFor(() => expect(urls(api.calls).some((u) => u.endsWith('/organizations/o1/branches/b2/services'))).toBe(true));
    expect(screen.getByRole('heading', { level: 2, name: 'الخدمات والأسعار' })).toBeInTheDocument();
  });

  it('shows the empty state with the setup steps for a new branch', async () => {
    staffApi((url) => (url.includes('/bookings/organizations/o1/branches/b1') ? { body: { bookings: [] } } : undefined));
    render(<StaffPage />);
    await openList();
    expect(await screen.findByRole('heading', { name: 'مفيش حجوزات لسه' })).toBeInTheDocument();
    expect(screen.getByText(/عشان المرضى يقدروا يحجزوا:/)).toBeInTheDocument();
  });
});
