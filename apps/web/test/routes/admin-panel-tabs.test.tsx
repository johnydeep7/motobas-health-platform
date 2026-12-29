import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { adminPanelFetch } from '../helpers/admin-panel';
import { inVisiblePanel } from '../helpers/admin-tab';

type Reply = { status?: number; body?: unknown };

const org = {
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  verificationStatus: 'VERIFIED',
  paymentDestination: 'CLINIC',
  paymentAccount: null,
  branches: [
    {
      id: 'b1',
      name: 'الفرع الرئيسي',
      addressLine: 'شارع الجمهورية',
      isActive: true,
      village: { id: 'v1', nameAr: 'مطوبس', district: { id: 'd1', nameAr: 'مطوبس' } },
      services: [],
    },
  ],
  _count: { memberships: 2 },
};
const doctor = {
  id: 'd1',
  fullName: 'سارة أحمد',
  verification: 'UNVERIFIED',
  credentialRef: 'MED-1',
  professionalBio: null,
  specialties: [{ specialty: { id: 'sp1', nameAr: 'باطنة' } }],
  organizationLinks: [{ isActive: true, branch: { id: 'b1', name: 'الفرع الرئيسي', organization: { id: 'o1', name: 'عيادة النور' } } }],
  _count: { services: 2 },
};
const listing = {
  id: 'l1',
  kind: 'CLINIC',
  nameAr: 'عيادة الرحمة',
  specialtyAr: 'أطفال',
  villageNameAr: 'مطوبس',
  addressText: 'شارع البحر',
  phone: '01000000000',
  notes: null,
  verificationStatus: 'UNVERIFIED',
  organization: null,
  sources: [{ label: 'دليل مطوبس', url: 'https://example.com/listing' }],
  hours: [],
};
const payment = {
  id: 'p1',
  status: 'PAID',
  amountCents: 15000,
  currency: 'EGP',
  provider: 'paymob',
  destination: 'CLINIC',
  paidAt: '2026-12-06T10:00:00Z',
  createdAt: '2026-12-06T09:50:00Z',
  bookingReference: 'MTB-1234567890',
  bookingStatus: 'CONFIRMED',
  serviceName: 'كشف باطنة',
  branchName: 'الفرع الرئيسي',
  organizationName: 'عيادة النور',
};

const booking = {
  id: 'bk1',
  publicReference: 'MTB-93CBDD753B',
  patientNameSnapshot: 'سارة محمود',
  patientPhoneSnapshot: '+201004419520',
  status: 'CONFIRMED',
  mode: 'DIRECT',
  source: 'WEBSITE',
  preferredStartAt: null,
  confirmedStartAt: '2026-12-09T08:30:00Z',
  confirmedEndAt: '2026-12-09T09:00:00Z',
  operationalNote: null,
  cancellationReason: null,
  createdAt: '2026-12-08T20:00:00Z',
  paymentMethod: 'CASH_AT_CLINIC',
  payment: null,
  branch: { id: 'b1', name: 'الفرع الرئيسي', phone: '01000000000' },
  clinic: { id: 'o1', name: 'عيادة النور' },
  service: 'كشف باطنة',
  doctor: 'سارة أحمد',
  price: 150,
  currency: 'EGP',
};

/** Traffic in every shape the analytics tab reads, so the tab's table and totals both have rows. */
const ANALYTICS = {
  days: 30,
  totals: {
    pageViews: { WEBSITE: 120, APP: 40 },
    providerViews: {},
    contactTaps: { CALL: 9, WHATSAPP: 4, DIRECTIONS: 2 },
    bookings: { bySourceStatus: [{ source: 'WEBSITE', status: 'CONFIRMED', count: 3 }] },
  },
  perOrganization: [{ organizationId: 'o1', name: 'عيادة النور', views: 12, contactTaps: { CALL: 2 } }],
  perListing: [{ directoryListingId: 'l1', name: 'عيادة الرحمة', events: 5 }],
  bookingsPerOrganization: [{ organizationId: 'o1', name: 'عيادة النور', bookings: 5, confirmed: 4 }],
};

const panel = (overrides?: (url: string, init?: RequestInit) => Reply | undefined) =>
  adminPanelFetch(
    {
      organizations: [org],
      doctors: [doctor],
      specialties: [
        {
          id: 'sp1',
          key: 'internal',
          nameAr: 'باطنة',
          nameEn: 'Internal',
          aliases: ['باطنة'],
          kind: 'SPECIALITY',
          sortOrder: 10,
          isActive: true,
          _count: { doctors: 1 },
        },
      ],
      listings: { items: [listing] },
      payments: { payments: [payment] },
      bookings: { count: 1, bookings: [booking] },
      analytics: ANALYTICS,
      users: [],
    },
    overrides,
  );

describe('the panel sections are addresses', () => {
  it('opens the section named in the address, and every section is a link with its own address', async () => {
    panel();
    window.history.replaceState(null, '', '/admin/manage#places');
    render(<ManagePage />);
    // Nobody pressed anything: the address alone opens «القرى والمراكز».
    expect(await screen.findByText('إضافة قرية')).toBeInTheDocument();
    // And the sections are links, so each one can be bookmarked, shared or reloaded.
    expect(screen.getByRole('link', { name: /الأماكن/ }).getAttribute('href')).toBe('#listings');
    expect(screen.getByRole('link', { name: /القرى والمراكز/ }).getAttribute('href')).toBe('#places');
  });
});

describe('admin panel tabs', () => {
  it('adds a doctor and shows the account it created', async () => {
    const api = panel((url, init) =>
      init?.method === 'POST' && url.endsWith('/platform-admin/manage/doctors')
        ? { body: { account: { email: 'sara@example.com', temporaryPassword: 'Temp-12345678' } } }
        : undefined,
    );
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    fireEvent.click(screen.getByRole('link', { name: 'الأطباء' }));

    expect(await screen.findByText('الأطباء (1)')).toBeInTheDocument();
    expect(screen.getByText(/باطنة · الفروع: عيادة النور - الفرع الرئيسي/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('اسم الطبيب'), { target: { value: 'سارة أحمد' } });
    fireEvent.click(inVisiblePanel().getAllByText('إضافة')[0]);

    expect(await screen.findByText(/اتضاف الطبيب. حساب الدخول: sara@example.com · كلمة مرور مبدئي: Temp-12345678/)).toBeInTheDocument();
    expect(api.calls.some((c) => c.init?.method === 'POST' && c.url.endsWith('/manage/doctors'))).toBe(true);
  });

  it('verifies a doctor through the reason button', async () => {
    const api = panel((url, init) =>
      init?.method === 'POST' && url.endsWith('/platform-admin/doctors/d1/review') ? { body: {} } : undefined,
    );
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    fireEvent.click(screen.getByRole('link', { name: 'الأطباء' }));
    await screen.findByText('الأطباء (1)');

    fireEvent.click(screen.getByRole('button', { name: 'توثيق' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'الترخيص مطابق' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/doctors/d1/review'))).toBe(true));
    expect(JSON.parse(String(api.calls.find((c) => c.url.endsWith('/doctors/d1/review'))?.init?.body))).toEqual({
      decision: 'VERIFIED',
      reason: 'الترخيص مطابق',
    });
  });

  it('adds a specialty', async () => {
    panel((url, init) => (init?.method === 'POST' && url.endsWith('/platform-admin/manage/specialties') ? { body: {} } : undefined));
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    fireEvent.click(screen.getByRole('link', { name: 'التخصصات' }));

    expect(await screen.findByText('إضافة قسم')).toBeInTheDocument();
    // The row carries the section's own aliases, which is how a place already in the directory finds it.
    expect(await screen.findByText('أسماء بديلة: باطنة')).toBeInTheDocument();
    // The section he adds carries the words the places already use, so it starts collecting them straight away.
    fireEvent.change(screen.getByLabelText('اسم القسم'), { target: { value: 'أطفال' } });
    fireEvent.change(screen.getByLabelText('أسماء بديلة'), { target: { value: 'أطفال وحديثي الولادة، طب الأطفال' } });
    fireEvent.click(screen.getByText('إضافة'));
    expect(await screen.findByText('اتضاف القسم.')).toBeInTheDocument();
  });

  it('counts only the places the site really shows, so a place in review is not called visible', async () => {
    const inReview = { ...listing, id: 'l2', nameAr: 'معمل النور', verificationStatus: 'PENDING' };
    panel((url) => (url.includes('/manage/directory-listings') ? { body: { items: [listing, inReview] } } : undefined));
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    fireEvent.click(screen.getByRole('link', { name: /الأماكن/ }));

    expect(await screen.findByText('الأماكن (2)')).toBeInTheDocument();
    // The public directory publishes VERIFIED and UNVERIFIED only, so the one in review is not on the site.
    // Two places, one online: the one in review is off the site, so it is counted with the hidden ones.
    expect(screen.getByText(/الإجمالي 2 · ظاهر أونلاين 1 · مخفي 1 · قيد المراجعة 1/)).toBeInTheDocument();
  });

  it('says the directory failed to load instead of showing zero places', async () => {
    panel((url) => (url.includes('/manage/directory-listings') ? { status: 500, body: {} } : undefined));
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    fireEvent.click(screen.getByRole('link', { name: 'الأماكن' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('تعذّر تحميل الأماكن (500). جرّب تاني.');
    expect(screen.getByRole('button', { name: 'جرّب تاني' })).toBeInTheDocument();
  });

  it('lists a directory place with its source link', async () => {
    panel();
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    fireEvent.click(screen.getByRole('link', { name: 'الأماكن' }));

    expect(await screen.findByText('الأماكن (1)')).toBeInTheDocument();
    expect(screen.getByText(/عيادة الرحمة/)).toBeInTheDocument();
    // The link reads as the site it came from, and still carries the whole address for the tap.
    expect(screen.getByRole('link', { name: 'example.com/listing' })).toHaveAttribute('href', 'https://example.com/listing');
  });

  it('says a village has no branches instead of printing a zero', async () => {
    panel((url) =>
      url.endsWith('/platform-admin/manage/places')
        ? {
            body: [
              {
                id: 'g1',
                nameAr: 'كفر الشيخ',
                districts: [
                  {
                    id: 'd1',
                    nameAr: 'مطوبس',
                    villages: [
                      { id: 'v1', nameAr: 'مطوبس', _count: { branches: 0 } },
                      { id: 'v2', nameAr: 'الروضة', _count: { branches: 3 } },
                    ],
                  },
                ],
              },
            ],
          }
        : undefined,
    );
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    fireEvent.click(screen.getByRole('link', { name: 'القرى والمراكز' }));

    expect(await screen.findByText('مفيش فروع')).toBeInTheDocument();
    expect(screen.getByText(/\(3 فرع\)/)).toBeInTheDocument();
    expect(screen.queryByText(/0 فرع/)).not.toBeInTheDocument();
    expect(screen.queryByText(/٠ فرع/)).not.toBeInTheDocument();
  });

  it('adds a district and a village', async () => {
    panel((url, init) => {
      if (init?.method === 'POST' && url.endsWith('/platform-admin/manage/districts')) return { body: {} };
      if (init?.method === 'POST' && url.endsWith('/platform-admin/manage/villages')) return { body: {} };
      return undefined;
    });
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    fireEvent.click(screen.getByRole('link', { name: 'القرى والمراكز' }));

    expect(await screen.findByText('إضافة مركز')).toBeInTheDocument();
    expect(await screen.findByText(/مطوبس \(2 فرع\)/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('اسم المركز'), { target: { value: 'سيدي سالم' } });
    fireEvent.click(inVisiblePanel().getAllByText('إضافة')[0]);
    expect(await screen.findByText('اتضاف المركز.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('اسم القرية'), { target: { value: 'الروضة' } });
    fireEvent.click(inVisiblePanel().getAllByText('إضافة')[1]);
    expect(await screen.findByText('اتضافت القرية.')).toBeInTheDocument();
  });

  it('lists the payments with the booking they belong to', async () => {
    panel();
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    fireEvent.click(screen.getByRole('link', { name: 'المدفوعات' }));

    expect(await screen.findByText('المدفوعات والفواتير (1)')).toBeInTheDocument();
    // «عيادة النور» is in the facilities section that stays on the page too, so the read is scoped to the one on screen.
    expect(inVisiblePanel().getByText(/عيادة النور/)).toBeInTheDocument();
  });

  it('shows the traffic numbers and the per-clinic split', async () => {
    panel();
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    fireEvent.click(screen.getByRole('link', { name: 'الزيارات' }));

    expect(await screen.findByText(/الزيارات والحجوزات/)).toBeInTheDocument();
    expect(screen.getByText('زيارات الموقع')).toBeInTheDocument();
    expect(screen.getByText('مؤكدة أو منفذة (بالمصدر)')).toBeInTheDocument();
    expect(screen.getAllByText('عيادة النور').length).toBeGreaterThan(0);
    expect(screen.getByText('عيادة الرحمة')).toBeInTheDocument();
  });

  it('changes the admin password from the account tab', async () => {
    const api = panel((url, init) =>
      init?.method === 'POST' && url.endsWith('/platform-admin/manage/change-password') ? { body: {} } : undefined,
    );
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    fireEvent.click(screen.getByRole('link', { name: 'حسابي وكلمة المرور' }));

    expect(await screen.findByText('تغيير كلمة مرور الإدارة')).toBeInTheDocument();
    expect(await screen.findByDisplayValue('أحمد سعيد')).toBeInTheDocument();

    // Read inside the section on screen, not the whole document: a section the panel keeps behind this one stays in the
    // page, and its labels are still found by their text even though its buttons are not.
    const account = inVisiblePanel();
    const [current, next, again] = account.getAllByLabelText(/كلمة المرور|الجديد|تاني/);
    fireEvent.change(current, { target: { value: 'old-password-123' } });
    fireEvent.change(next, { target: { value: 'new-password-1234' } });
    fireEvent.change(again, { target: { value: 'new-password-1234' } });
    // The button by its own name, not the first one that happens to match: the section carries more than one save.
    fireEvent.click(account.getByRole('button', { name: 'تغيير كلمة المرور' }));

    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/manage/change-password'))).toBe(true));
  });

  it('lists every booking, searches it and cancels one so its time is free again', async () => {
    const api = panel((url, init) =>
      init?.method === 'POST' && url.endsWith('/platform-admin/manage/bookings/bk1/cancel')
        ? { body: { id: 'bk1', status: 'CANCELLED' } }
        : undefined,
    );
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    fireEvent.click(screen.getByRole('link', { name: 'الحجوزات' }));

    expect(await screen.findByText('الحجوزات (1)')).toBeInTheDocument();
    expect(screen.getByText(/سارة محمود/)).toBeInTheDocument();
    expect(screen.getByText(/MTB-93CBDD753B/)).toBeInTheDocument();
    const table = screen.getByRole('table');
    expect(within(table).getByText(/عيادة النور/)).toBeInTheDocument();
    expect(within(table).getByText(/الفرع الرئيسي/)).toBeInTheDocument();
    expect(within(table).getByText(/المجموع \(١ حجز\)/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('بحث في الحجوزات'), { target: { value: 'MTB-93CBDD753B' } });
    fireEvent.click(screen.getByRole('button', { name: 'بحث' }));
    await waitFor(() => expect(api.calls.some((c) => c.url.includes('search=MTB-93CBDD753B'))).toBe(true));

    fireEvent.click(await screen.findByRole('button', { name: 'إلغاء الحجز' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'المريض طلب التأجيل' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/manage/bookings/bk1/cancel'))).toBe(true));
    expect(JSON.parse(String(api.calls.find((c) => c.url.endsWith('/manage/bookings/bk1/cancel'))?.init?.body))).toEqual({
      reason: 'المريض طلب التأجيل',
    });
    expect(await screen.findByText('اتلغى الحجز ورجع الميعاد متاح.')).toBeInTheDocument();
  });

  it('filters the table by one Arabic date range instead of two separate date fields', async () => {
    const api = panel();
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    fireEvent.click(screen.getByRole('link', { name: 'الحجوزات' }));
    await screen.findByText('الحجوزات (1)');

    expect(screen.queryByLabelText('من تاريخ')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('إلى تاريخ')).not.toBeInTheDocument();

    const trigger = screen.getByLabelText('المدة');
    expect(trigger).toHaveTextContent('اختار المدة');
    fireEvent.click(trigger);
    expect(screen.getByRole('grid')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('grid'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('grid')).not.toBeInTheDocument());
    expect(api.calls.some((c) => c.url.includes('manage/bookings'))).toBe(true);
  });

  it('produces the agreement the patient gave on a booking, with who took it and the text', async () => {
    const api = panel((url) =>
      url.endsWith('/manage/bookings/bk1/consent')
        ? {
            body: {
              bookingId: 'bk1',
              publicReference: 'MTB-93CBDD753B',
              consent: {
                version: '2026-12-11',
                textAr: 'قبل ما تأكد الحجز\n\nالحجز عندنا من غير حساب.',
                channel: 'PHONE',
                acceptedAt: '2026-12-11T20:00:00Z',
                attestedBy: { id: 'u1', displayName: 'منى الاستقبال' },
              },
            },
          }
        : undefined,
    );
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    fireEvent.click(screen.getByRole('link', { name: 'الحجوزات' }));
    await screen.findByText('الحجوزات (1)');

    fireEvent.click(await screen.findByRole('button', { name: 'موافقة المريض' }));
    expect(await screen.findByText(/النسخة 2026-12-11/)).toBeInTheDocument();
    expect(screen.getByText(/تليفون \(منى الاستقبال\)/)).toBeInTheDocument();
    expect(screen.getByText(/الحجز عندنا من غير حساب/)).toBeInTheDocument();
    expect(api.calls.some((c) => c.url.endsWith('/manage/bookings/bk1/consent'))).toBe(true);
  });

  it('deletes a booking only after its reference is typed', async () => {
    const api = panel((url, init) =>
      init?.method === 'DELETE' && url.endsWith('/platform-admin/manage/bookings/bk1') ? { body: { id: 'bk1', deleted: true } } : undefined,
    );
    render(<ManagePage />);
    await screen.findByText('المنشآت (1)');
    fireEvent.click(screen.getByRole('link', { name: 'الحجوزات' }));
    await screen.findByText('الحجوزات (1)');

    fireEvent.click(screen.getAllByRole('button', { name: 'حذف' })[0]);
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'حجز تجربة اتساب' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'MTB-93CBDD753B' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    await waitFor(() => expect(api.calls.some((c) => c.init?.method === 'DELETE' && c.url.endsWith('/manage/bookings/bk1'))).toBe(true));
    expect(JSON.parse(String(api.calls.find((c) => c.init?.method === 'DELETE')?.init?.body))).toEqual({
      reason: 'حجز تجربة اتساب',
      confirmName: 'MTB-93CBDD753B',
    });
    expect(await screen.findByText('اتحذف الحجز.')).toBeInTheDocument();
  });
});
