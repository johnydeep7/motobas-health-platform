import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TeamPage from '../../app/staff/team/page';
import DoctorMePage from '../../app/staff/me/page';
import { mockFetch, urls } from '../helpers/fetch';

const ownerMembership = { organizationId: 'o1', branchId: null, role: 'OWNER', organization: { name: 'عيادة النور' } };
const members = [
  {
    id: 'm1',
    userId: 'u1',
    displayName: 'هالة سمير',
    email: 'hala@example.com',
    phone: null,
    role: 'RECEPTION',
    status: 'ACTIVE',
    branchId: 'b1',
    branchName: 'الفرع الرئيسي',
    createdAt: '2026-11-01T00:00:00Z',
  },
  {
    id: 'm2',
    userId: 'u2',
    displayName: 'كريم فؤاد',
    email: null,
    phone: '01000000000',
    role: 'DOCTOR',
    status: 'REVOKED',
    branchId: null,
    branchName: null,
    createdAt: '2026-11-02T00:00:00Z',
  },
];

describe('team page, signed in as the owner', () => {
  it('lists the active and the stopped members with their role and branch', async () => {
    mockFetch((url) => {
      if (url.endsWith('/auth/me')) return { body: { csrfToken: 'c', user: { memberships: [ownerMembership] } } };
      if (url.endsWith('/organizations/o1')) return { body: { branches: [{ id: 'b1', name: 'الفرع الرئيسي' }] } };
      if (url.endsWith('/organizations/o1/members')) return { body: members };
      return { body: {} };
    });
    render(<TeamPage />);

    expect(await screen.findByRole('heading', { name: 'فريق العمل - عيادة النور' })).toBeInTheDocument();
    expect(await screen.findByText(/هالة سمير/)).toBeInTheDocument();
    expect(screen.getByText(/كريم فؤاد/)).toBeInTheDocument();
    expect(screen.getByText(/الأعضاء الحاليين \(١\)/)).toBeInTheDocument();
    expect(screen.getByText(/موقوفين \(١\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'إيقاف الوصول' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'رجوع الوصول' })).toBeInTheDocument();
  });

  it("stops a member's access after the owner asks for it", async () => {
    const api = mockFetch((url, init) => {
      if (url.endsWith('/auth/me')) return { body: { csrfToken: 'c', user: { memberships: [ownerMembership] } } };
      if (url.endsWith('/organizations/o1')) return { body: { branches: [{ id: 'b1', name: 'الفرع الرئيسي' }] } };
      if (url.endsWith('/organizations/o1/members/m1') && init?.method === 'PATCH') return { body: {} };
      if (url.endsWith('/organizations/o1/members')) return { body: members };
      return { body: {} };
    });
    render(<TeamPage />);
    await screen.findByText(/هالة سمير/);

    fireEvent.click(screen.getByRole('button', { name: 'إيقاف الوصول' }));
    // The question is the page's own dialog now, not the browser's box that no automated run can answer.
    fireEvent.click(await screen.findByRole('button', { name: 'أوقف الوصول' }));
    await waitFor(() => expect(api.calls.some((c) => c.init?.method === 'PATCH')).toBe(true));
    const patch = api.calls.find((c) => c.init?.method === 'PATCH');
    expect(patch?.url.endsWith('/members/m1')).toBe(true);
    expect(JSON.parse(String(patch?.init?.body))).toEqual({ status: 'REVOKED' });
  });
});

describe('doctor page, signed in', () => {
  const me = {
    id: 'd1',
    fullName: 'سارة أحمد',
    professionalBio: 'باطنة وأطفال',
    defaultAppointmentMinutes: 20,
    verification: 'VERIFIED',
    specialties: [{ specialty: { nameAr: 'باطنة' } }],
    services: [
      {
        id: 'sv1',
        isActive: true,
        bookingMode: 'DIRECT',
        durationMinutes: 20,
        capacity: 1,
        medicalService: { nameAr: 'كشف باطنة' },
        branch: { name: 'الفرع الرئيسي', organization: { name: 'عيادة النور' } },
        schedules: [{ id: 'r1', weekday: 0, startTime: '09:00', endTime: '17:00', effectiveFrom: '2026-11-01', effectiveTo: null }],
      },
    ],
    upcomingSlots: [{ id: 'sl1', startsAt: '2026-12-09T09:00:00Z', endsAt: '2026-12-09T09:20:00Z', capacity: 1, bookedCount: 0 }],
  };

  function doctorApi(overrides: (url: string, init?: RequestInit) => { status?: number; body?: unknown } | undefined = () => undefined) {
    return mockFetch((url, init) => {
      const override = overrides(url, init);
      if (override) return override;
      if (url.endsWith('/auth/me'))
        return {
          body: {
            csrfToken: 'c',
            user: { memberships: [{ organizationId: 'o1', branchId: 'b1', role: 'DOCTOR', organization: { name: 'عيادة النور' } }] },
          },
        };
      if (url.endsWith('/me/doctor')) return { body: me };
      return { body: {} };
    });
  }

  it('shows the profile, the services, the hours and the free slots', async () => {
    doctorApi();
    render(<DoctorMePage />);

    expect(((await screen.findByDisplayValue('باطنة وأطفال')) as HTMLTextAreaElement).value).toBe('باطنة وأطفال');
    expect(screen.getByText(/كشف باطنة/)).toBeInTheDocument();
    expect(screen.getByText(/الأحد 09:00-17:00/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ولّد المواعيد (14 يوم)' })).toBeInTheDocument();
  });

  it('puts the free slots under the day they belong to, and opens the first day, instead of one long column of chips', async () => {
    doctorApi((url) =>
      url.endsWith('/me/doctor')
        ? {
            body: {
              ...me,
              upcomingSlots: [
                { id: 'a1', startsAt: '2026-12-27T07:00:00Z', endsAt: '2026-12-27T07:20:00Z', capacity: 1, bookedCount: 0 },
                { id: 'a2', startsAt: '2026-12-27T07:20:00Z', endsAt: '2026-12-27T07:40:00Z', capacity: 1, bookedCount: 0 },
                { id: 'b1', startsAt: '2026-12-28T07:00:00Z', endsAt: '2026-12-28T07:20:00Z', capacity: 2, bookedCount: 1 },
              ],
            },
          }
        : undefined,
    );
    const { container } = render(<DoctorMePage />);

    expect(await screen.findByText(/المواعيد الفاضية الجاية/)).toBeInTheDocument();
    // Two days, each a day of its own, with how many free times it holds.
    const days = container.querySelectorAll('details.slot-day');
    expect(days).toHaveLength(2);
    expect(days[0].querySelector('summary')?.textContent).toContain('٢ ميعاد فاضي');
    expect(days[1].querySelector('summary')?.textContent).toContain('١ ميعاد فاضي');
    // The first day is open so the nearest times are on the screen without a tap; the rest stay one tap away.
    expect((days[0] as HTMLDetailsElement).open).toBe(true);
    expect((days[1] as HTMLDetailsElement).open).toBe(false);
  });

  it('saves the bio and the visit length', async () => {
    const api = doctorApi((url, init) => (init?.method === 'PATCH' && url.endsWith('/me/doctor') ? { body: {} } : undefined));
    render(<DoctorMePage />);
    await screen.findByDisplayValue('باطنة وأطفال');

    fireEvent.change(screen.getByDisplayValue('باطنة وأطفال'), { target: { value: 'باطنة وأطفال، خبرة 10 سنين' } });
    fireEvent.click(screen.getByText('حفظ البيانات'));
    await waitFor(() => expect(api.calls.some((c) => c.init?.method === 'PATCH')).toBe(true));
    expect(JSON.parse(String(api.calls.find((c) => c.init?.method === 'PATCH')?.init?.body))).toEqual({
      professionalBio: 'باطنة وأطفال، خبرة 10 سنين',
      photoUrl: '',
    });

    fireEvent.change(screen.getByLabelText('مدة الكشف (بالدقايق)'), { target: { value: '500' } });
    fireEvent.click(screen.getByText('حفظ المدة'));
    expect(await screen.findByText('مدة الكشف لازم تكون بين 5 و240 دقيقة.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('مدة الكشف (بالدقايق)'), { target: { value: '25' } });
    fireEvent.click(screen.getByText('حفظ المدة'));
    await waitFor(() => expect(api.calls.filter((c) => c.init?.method === 'PATCH').length).toBe(2));
    expect(JSON.parse(String(api.calls.filter((c) => c.init?.method === 'PATCH')[1]?.init?.body))).toMatchObject({
      defaultAppointmentMinutes: 25,
    });
  });

  it('explains an account that is not linked to a doctor profile', async () => {
    mockFetch((url) => {
      if (url.endsWith('/auth/me')) return { body: { csrfToken: 'c', user: { memberships: [ownerMembership] } } };
      if (url.endsWith('/me/doctor')) return { status: 404, body: {} };
      return { body: {} };
    });
    render(<DoctorMePage />);
    expect(await screen.findByText('الحساب ده مش مربوط بملف طبيب. اطلب من إدارة ميعاد تربطه بملفك.')).toBeInTheDocument();
  });
});

describe('doctor page: his day, his patients, his numbers and what they said', () => {
  const me = {
    id: 'd1',
    fullName: 'سارة أحمد',
    professionalBio: 'باطنة وأطفال',
    photoUrl: null,
    defaultAppointmentMinutes: 20,
    verification: 'VERIFIED',
    specialties: [{ specialty: { nameAr: 'باطنة' } }],
    services: [],
    upcomingSlots: [],
  };
  const summary = {
    date: '2026-12-15',
    doctor: {
      id: 'd1',
      fullName: 'سارة أحمد',
      photoUrl: null,
      verification: 'VERIFIED',
      specialties: ['باطنة'],
      branches: [{ id: 'b1', name: 'الفرع الرئيسي', clinic: 'عيادة النور', organizationId: 'o1' }],
    },
    today: {
      bookings: 2,
      completed: 1,
      remaining: 1,
      items: [
        {
          id: 'bk1',
          publicReference: 'MTB-AAA111',
          patientName: 'منى حسن',
          phoneTail: '123',
          time: '2026-12-15T09:00:00Z',
          status: 'CONFIRMED',
          mode: 'DIRECT',
          checkedIn: false,
          service: 'كشف باطنة',
          branch: 'الفرع الرئيسي',
          branchId: 'b1',
          organizationId: 'o1',
        },
        {
          id: 'bk2',
          publicReference: 'MTB-BBB222',
          patientName: 'أحمد محمود',
          phoneTail: '456',
          time: '2026-12-15T10:00:00Z',
          status: 'COMPLETED',
          mode: 'DIRECT',
          checkedIn: false,
          service: 'كشف باطنة',
          branch: 'الفرع الرئيسي',
          branchId: 'b1',
          organizationId: 'o1',
        },
      ],
    },
    numbers: {
      windowDays: 30,
      today: { booked: 2, completed: 1 },
      week: { completed: 4, revenue: 600 },
      month: { booked: 12, completed: 9, cancelled: 1, noShow: 2, distinctPatients: 7, returningPatients: 2, revenue: 1350 },
      income: {
        basis: 'PER_VISIT',
        sharePercent: null,
        completedVisits: 9,
        revenue: 1350,
        amount: 1350,
        unitPrice: 150,
        averagePrice: 150,
      },
    },
    patients: [
      { name: 'منى حسن', phoneTail: '123', visits: 3, lastVisit: '2026-12-14T09:00:00Z' },
      { name: 'أحمد محمود', phoneTail: '456', visits: 1, lastVisit: '2026-12-13T09:00:00Z' },
    ],
    reviews: {
      count: 1,
      average: 5,
      items: [
        {
          id: 'rv1',
          rating: 5,
          comment: 'دكتورة محترمة',
          patientLabel: 'أحمد م.',
          createdAt: '2026-12-14T10:00:00Z',
          replyText: null,
          repliedAt: null,
        },
      ],
    },
  };

  function doctorApi(overrides: (url: string, init?: RequestInit) => { status?: number; body?: unknown } | undefined = () => undefined) {
    return mockFetch((url, init) => {
      const override = overrides(url, init);
      if (override) return override;
      if (url.endsWith('/auth/me'))
        return {
          body: {
            csrfToken: 'c',
            user: { memberships: [{ organizationId: 'o1', branchId: 'b1', role: 'DOCTOR', organization: { name: 'عيادة النور' } }] },
          },
        };
      if (url.endsWith('/me/doctor/summary')) return { body: summary };
      if (url.endsWith('/me/doctor')) return { body: me };
      return { body: {} };
    });
  }

  it('writes a zero income as «صفر جنيه», because «٠» reads as nothing on the screen', async () => {
    doctorApi((url) =>
      url.endsWith('/me/doctor/summary')
        ? {
            body: {
              ...summary,
              numbers: { ...summary.numbers, income: { ...summary.numbers.income, amount: 0, revenue: 0, completedVisits: 0 } },
            },
          }
        : undefined,
    );
    render(<DoctorMePage />);
    expect(await screen.findByText(/دخلك من الكشوف: صفر جنيه/)).toBeInTheDocument();
    expect(screen.queryByText(/دخلك من الكشوف: ٠ جنيه/)).toBeNull();
  });

  it('shows his own day, his numbers, the patients who came back and the rating', async () => {
    doctorApi();
    render(<DoctorMePage />);

    expect((await screen.findAllByText(/منى حسن/)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/أحمد محمود/).length).toBeGreaterThan(0);
    expect(screen.getByText(/مريض رجع لك/)).toBeInTheDocument();
    expect(screen.getByText(/دخلك من الكشوف/)).toBeInTheDocument();
    // The figure is shown as arithmetic he can check, not only as the name of the rule.
    expect(screen.getByText('٩ كشف × ١٥٠ جنيه = ١٣٥٠ جنيه')).toBeInTheDocument();
    expect(screen.getByText(/سعر الكشف كامل × عدد الكشوف/)).toBeInTheDocument();
    expect(screen.getByText(/دكتورة محترمة/)).toBeInTheDocument();
    // Western digits: «٥» is a circle in Arabic-Indic and reads as a zero at a glance.
    expect(screen.getByText(/المتوسط 5 من خمس/)).toBeInTheDocument();
  });

  it('marks a patient as arrived from his own day', async () => {
    const api = doctorApi((url, init) => (init?.method === 'POST' && url.includes('/check-in') ? { body: {} } : undefined));
    render(<DoctorMePage />);
    await screen.findAllByText(/منى حسن/);

    fireEvent.click(screen.getAllByRole('button', { name: 'وصل' })[0]);
    await waitFor(() => expect(api.calls.some((c) => c.url.includes('/bookings/organizations/o1/branches/b1/bk1/check-in'))).toBe(true));
  });

  it('answers a review of his own', async () => {
    const api = doctorApi((url, init) => (init?.method === 'PATCH' && url.includes('/reviews/rv1/reply') ? { body: {} } : undefined));
    render(<DoctorMePage />);
    await screen.findByText(/دكتورة محترمة/);

    fireEvent.click(screen.getByRole('button', { name: 'رد على التقييم' }));
    fireEvent.change(screen.getByLabelText('ردك'), { target: { value: 'شكرًا ليك.' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الرد' }));
    await waitFor(() => expect(api.calls.some((c) => c.url.includes('/reviews/rv1/reply'))).toBe(true));
    const patch = api.calls.find((c) => c.url.includes('/reviews/rv1/reply'));
    expect(JSON.parse(String(patch?.init?.body))).toEqual({ text: 'شكرًا ليك.' });
  });
});

describe('team page - adding a member, and the doors out', () => {
  const owner = { organizationId: 'o1', branchId: null, role: 'OWNER', organization: { name: 'عيادة النور' } };
  const people = [
    {
      id: 'm1',
      userId: 'u1',
      displayName: 'هالة سمير',
      email: 'hala@example.com',
      phone: null,
      role: 'RECEPTION',
      status: 'ACTIVE',
      branchId: 'b1',
      branchName: 'الفرع الرئيسي',
      createdAt: '2026-11-01T00:00:00Z',
    },
  ];

  function team(
    onWrite?: (url: string, method: string, body: unknown) => { status?: number; body?: unknown } | undefined,
    opts: { members?: { status?: number } } = {},
  ) {
    return mockFetch((url, init) => {
      const method = init?.method ?? 'GET';
      if (method !== 'GET') return onWrite?.(url, method, JSON.parse(String(init?.body ?? '{}'))) ?? { body: {} };
      if (url.endsWith('/auth/me')) return { body: { csrfToken: 'c', user: { memberships: [owner] } } };
      if (url.endsWith('/organizations/o1')) return { body: { branches: [{ id: 'b1', name: 'الفرع الرئيسي' }] } };
      if (url.endsWith('/organizations/o1/specialties')) return { body: [{ id: 's1', nameAr: 'أطفال' }] };
      if (url.endsWith('/organizations/o1/members')) {
        if (opts.members?.status) return { status: opts.members.status, body: {} };
        return { body: people };
      }
      return { body: {} };
    });
  }

  it('asks for the branch before adding a receptionist, because without one the account sees no bookings', async () => {
    const { calls } = team();
    render(<TeamPage />);
    await screen.findByRole('heading', { name: 'فريق العمل - عيادة النور' });

    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), { target: { value: 'new@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة للفريق' }));

    expect(await screen.findByText(/اختار الفرع اللي الاستقبال بيشتغل فيه/)).toBeInTheDocument();
    expect(calls.filter((c) => (c.init?.method ?? 'GET') === 'POST').length).toBe(0);
  });

  it("asks for the doctor's section before adding him, so his file never reaches patients as «بدون تخصص»", async () => {
    const { calls } = team();
    render(<TeamPage />);
    await screen.findByRole('heading', { name: 'فريق العمل - عيادة النور' });

    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), { target: { value: 'karim@example.com' } });
    fireEvent.change(screen.getByLabelText('الدور'), { target: { value: 'DOCTOR' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة للفريق' }));

    expect(await screen.findByText(/اختار تخصص الدكتور\. من غيره/)).toBeInTheDocument();
    expect(calls.filter((c) => (c.init?.method ?? 'GET') === 'POST').length).toBe(0);
  });

  it('adds a doctor with the section he practises and his picture, and says a new account was made', async () => {
    const writes: Array<{ url: string; body: Record<string, unknown> }> = [];
    team((url, _m, body) => {
      writes.push({ url, body: body as Record<string, unknown> });
      return { body: { displayName: 'كريم فؤاد', createdAccount: true } };
    });
    render(<TeamPage />);
    await screen.findByRole('heading', { name: 'فريق العمل - عيادة النور' });

    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), { target: { value: 'karim@example.com' } });
    fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: 'كريم فؤاد' } });
    fireEvent.change(screen.getByLabelText('الدور'), { target: { value: 'DOCTOR' } });
    fireEvent.change(screen.getByLabelText('كلمة مرور مؤقتة'), { target: { value: 'TempPass12345' } });
    fireEvent.change(await screen.findByLabelText('تخصص الدكتور'), { target: { value: 's1' } });
    fireEvent.change(screen.getByLabelText('رابط صورة الدكتور'), { target: { value: 'https://cdn.example.com/k.jpg' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة للفريق' }));

    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0].body).toEqual({
      email: 'karim@example.com',
      displayName: 'كريم فؤاد',
      role: 'DOCTOR',
      temporaryPassword: 'TempPass12345',
      specialtyIds: ['s1'],
      photoUrl: 'https://cdn.example.com/k.jpg',
    });
    expect(await screen.findByText(/تم إنشاء حساب لـ كريم فؤاد/)).toBeInTheDocument();
    expect((screen.getByLabelText('البريد الإلكتروني') as HTMLInputElement).value).toBe('');
  });

  it('adds someone who already has an account without inventing a password for them', async () => {
    const writes: Array<{ body: Record<string, unknown> }> = [];
    team((_url, _m, body) => {
      writes.push({ body: body as Record<string, unknown> });
      return { body: { displayName: 'هالة سمير', createdAccount: false } };
    });
    render(<TeamPage />);
    await screen.findByRole('heading', { name: 'فريق العمل - عيادة النور' });

    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), { target: { value: 'hala@example.com' } });
    fireEvent.change(screen.getByLabelText('الدور'), { target: { value: 'STAFF' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة للفريق' }));

    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0].body).toEqual({ email: 'hala@example.com', role: 'STAFF' });
    expect(await screen.findByText('تمت إضافة هالة سمير للفريق.')).toBeInTheDocument();
  });

  it('tells a duplicate member apart from a role the owner may not grant, and from a plain failure', async () => {
    let status = 409;
    team(() => ({ status, body: {} }));
    render(<TeamPage />);
    await screen.findByRole('heading', { name: 'فريق العمل - عيادة النور' });

    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), { target: { value: 'hala@example.com' } });
    fireEvent.change(screen.getByLabelText('الدور'), { target: { value: 'STAFF' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة للفريق' }));
    expect(await screen.findByText('الشخص ده عضو في المنشأة بالفعل.')).toBeInTheDocument();

    status = 403;
    fireEvent.click(screen.getByRole('button', { name: 'إضافة للفريق' }));
    expect(await screen.findByText('مش مسموح لك تضيف الدور ده.')).toBeInTheDocument();

    status = 500;
    fireEvent.click(screen.getByRole('button', { name: 'إضافة للفريق' }));
    expect(await screen.findByText(/مقدرناش نضيف العضو/)).toBeInTheDocument();
  });

  it('asks before stopping access, and does nothing when the owner says no', async () => {
    const writes: Array<{ url: string; body: Record<string, unknown> }> = [];
    team((url, _m, body) => {
      writes.push({ url, body: body as Record<string, unknown> });
      return { body: {} };
    });
    render(<TeamPage />);
    await screen.findByText(/هالة سمير/);

    fireEvent.click(screen.getByRole('button', { name: 'إيقاف الوصول' }));
    expect(await screen.findByText(/إيقاف وصول هالة سمير؟/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'سيبها' }));
    await waitFor(() => expect(screen.queryByText(/إيقاف وصول هالة سمير؟/)).toBeNull());
    expect(writes.length).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'إيقاف الوصول' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أوقف الوصول' }));

    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0].url).toContain('/organizations/o1/members/m1');
    expect(writes[0].body).toEqual({ status: 'REVOKED' });
    expect(await screen.findByText('تم إيقاف وصول هالة سمير.')).toBeInTheDocument();
  });

  it('signs out, which takes the team off the screen', async () => {
    const { calls } = team();
    render(<TeamPage />);
    await screen.findByRole('heading', { name: 'فريق العمل - عيادة النور' });

    fireEvent.click(screen.getByRole('button', { name: 'خروج' }));

    await waitFor(() => expect(urls(calls).some((u) => u.endsWith('/auth/logout'))).toBe(true));
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'فريق العمل - عيادة النور' })).not.toBeInTheDocument());
  });

  it('says the team could not be loaded instead of showing an empty one', async () => {
    team(undefined, { members: { status: 500 } });
    render(<TeamPage />);

    expect(await screen.findByText('مقدرناش نحمّل الفريق. جرّب تحديث الصفحة.')).toBeInTheDocument();
  });
});
