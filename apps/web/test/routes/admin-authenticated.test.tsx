import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AdminPage from '../../app/admin/page';
import ManagePage from '../../app/admin/manage/page';
import { mockFetch, urls } from '../helpers/fetch';

type Reply = { status?: number; body?: unknown };

const org = {
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  verificationStatus: 'UNVERIFIED',
  paymentDestination: 'PLATFORM',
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
const reviewOrg = {
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  verificationStatus: 'UNVERIFIED',
  branches: [{ id: 'b1', name: 'الفرع الرئيسي', addressLine: 'شارع الجمهورية', village: { nameAr: 'مطوبس' } }],
};
const doctor = {
  id: 'd1',
  fullName: 'سارة أحمد',
  verification: 'UNVERIFIED',
  credentialRef: 'MED-123',
  professionalBio: null,
  specialties: [{ specialty: { id: 'sp1', nameAr: 'باطنة' } }],
  organizationLinks: [],
  _count: { services: 3 },
};
const branch = {
  id: 'b1',
  name: 'الفرع الرئيسي',
  isActive: true,
  canActivate: true,
  village: { nameAr: 'مطوبس' },
  organization: { id: 'o1', name: 'عيادة النور', verificationStatus: 'VERIFIED' },
  services: [{ id: 'sv1', isActive: false, canActivate: true, medicalService: { nameAr: 'كشف باطنة' }, doctor: { fullName: 'سارة أحمد' } }],
};
const blockedBranch = {
  id: 'b2',
  name: 'فرع الميدان',
  isActive: false,
  canActivate: false,
  village: { nameAr: 'الميدان' },
  organization: { id: 'o2', name: 'معمل الشفاء', verificationStatus: 'UNVERIFIED' },
  services: [],
};

function adminApi(overrides: (url: string, init?: RequestInit) => Reply | undefined = () => undefined) {
  return mockFetch((url, init) => {
    const override = overrides(url, init);
    if (override) return override;
    if (url.endsWith('/platform-admin/health')) return { body: { csrfToken: 'csrf-admin' } };
    if (url.endsWith('/platform-admin/dashboard'))
      return { body: { organizationsPending: 1, organizationsVerified: 2, doctorsPending: 1, branchesInactive: 1, servicesInactive: 2 } };
    if (url.endsWith('/platform-admin/review-queues')) return { body: { organizations: [reviewOrg], doctors: [doctor] } };
    if (url.endsWith('/platform-admin/branches')) return { body: { branches: [branch, blockedBranch] } };
    if (url.includes('/platform-admin/overview'))
      return {
        body: {
          days: 30,
          daily: [{ date: '2026-12-06', bookings: 4 }],
          clinicsByStatus: { VERIFIED: 2 },
          activeBranches: 3,
          directoryListings: 5,
          newClinics: 1,
          newAccounts: 2,
          bookings: { total: 40, today: 5, byStatus: { CONFIRMED: 10 }, bySource: { WEB: 30 } },
          rates: { noShowPct: 2, cancelPct: 5 },
          topServices: [{ name: 'كشف باطنة', bookings: 12 }],
        },
      };
    if (url.includes('/platform-admin/audit-log')) return { body: { entries: [] } };
    if (url.includes('/platform-admin/payment-destinations')) return { body: { organizations: [], conflicts: [] } };
    if (url.includes('/platform-admin/directory-listings')) return { body: { listings: [] } };
    if (url.includes('/reports/day'))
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
    if (url.includes('/reports/analytics'))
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
}

describe('admin review dashboard, signed in', () => {
  it('shows the review queues and the branch tree', async () => {
    adminApi();
    render(<AdminPage />);

    expect(await screen.findByRole('heading', { name: 'مراجعة التوثيق' })).toBeInTheDocument();
    expect(await screen.findByText('منشآت تنتظر: 1 · موثقة: 2 · أطباء ينتظرون: 1')).toBeInTheDocument();
    expect(screen.getByText('عيادة النور')).toBeInTheDocument();
    expect(screen.getByText('الفرع الرئيسي · مطوبس · شارع الجمهورية')).toBeInTheDocument();
    expect(screen.getByText('د. سارة أحمد')).toBeInTheDocument();
    expect(screen.getByText('المرجع: MED-123')).toBeInTheDocument();
    expect(screen.getByText('كشف باطنة · د. سارة أحمد · غير مفعّلة')).toBeInTheDocument();
  });

  it('refuses a decision without a written reason', async () => {
    const api = adminApi();
    render(<AdminPage />);
    await screen.findByText('عيادة النور');
    fireEvent.click(screen.getAllByRole('button', { name: 'توثيق' })[0]);
    expect(await screen.findByText('اكتب سبب القرار (5 حروف على الأقل).')).toBeInTheDocument();
    expect(api.calls.some((c) => c.init?.method === 'POST')).toBe(false);
  });

  it('verifies an organisation once the reason is written', async () => {
    const api = adminApi((url, init) =>
      init?.method === 'POST' && url.endsWith('/platform-admin/organizations/o1/review') ? { body: {} } : undefined,
    );
    render(<AdminPage />);
    await screen.findByText('عيادة النور');

    fireEvent.change(screen.getAllByLabelText('سبب القرار')[0], { target: { value: 'السجل التجاري مطابق' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'توثيق' })[0]);

    expect(await screen.findByText('تم التوثيق.')).toBeInTheDocument();
    const post = api.calls.find((c) => c.init?.method === 'POST');
    expect(JSON.parse(String(post?.init?.body))).toEqual({ decision: 'VERIFIED', reason: 'السجل التجاري مطابق' });
  });

  it('rejects a doctor', async () => {
    adminApi((url, init) => (init?.method === 'POST' && url.endsWith('/platform-admin/doctors/d1/review') ? { body: {} } : undefined));
    render(<AdminPage />);
    await screen.findByText('د. سارة أحمد');

    fireEvent.change(screen.getAllByLabelText('سبب القرار')[1], { target: { value: 'رقم الترخيص مش واضح' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'رفض' })[1]);

    expect(await screen.findByText('تم الرفض.')).toBeInTheDocument();
  });

  it('switches a branch off and a service on, each with its own reason box', async () => {
    const api = adminApi((url, init) => (init?.method === 'POST' && url.includes('/activation') ? { body: {} } : undefined));
    render(<AdminPage />);
    await screen.findByText('كشف باطنة · د. سارة أحمد · غير مفعّلة');

    fireEvent.change(screen.getByLabelText('سبب قرار الفرع الفرع الرئيسي'), { target: { value: 'إغلاق مؤقت للصيانة' } });
    fireEvent.click(screen.getByRole('button', { name: 'إيقاف الفرع' }));
    expect(await screen.findByText('تم الإيقاف.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('سبب قرار الخدمة كشف باطنة'), { target: { value: 'الخدمة جاهزة للنشر' } });
    fireEvent.click(screen.getByRole('button', { name: 'تفعيل الخدمة' }));
    expect(await screen.findByText('تم التفعيل.')).toBeInTheDocument();
    expect(urls(api.calls).filter((u) => u.includes('/activation')).length).toBe(2);
  });

  it('explains why an unverified clinic cannot switch its branch on', async () => {
    adminApi();
    render(<AdminPage />);
    expect(await screen.findByText('لا يمكن التفعيل قبل توثيق المنشأة')).toBeInTheDocument();
  });

  it('opens the platform summary, the payment directory and the reports', async () => {
    adminApi();
    render(<AdminPage />);
    await screen.findByRole('heading', { name: 'مراجعة التوثيق' });

    fireEvent.click(screen.getByRole('button', { name: 'ملخص المنصة وسجل المراجعة' }));
    expect(await screen.findByRole('heading', { name: 'آخر العمليات في سجل المراجعة' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'الدفع والأماكن' }));
    expect(await screen.findByText('وجهة الدفع الأونلاين')).toBeInTheDocument();
    expect(await screen.findByText('أماكن (غير مؤكد)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'تقارير الحجوزات والإحصائيات' }));
    expect(await screen.findByText('تقرير اليوم')).toBeInTheDocument();
  });

  it('signs the admin out', async () => {
    const api = adminApi((url, init) => (init?.method === 'DELETE' && url.endsWith('/platform-admin/logout') ? { body: {} } : undefined));
    render(<AdminPage />);
    await screen.findByRole('heading', { name: 'مراجعة التوثيق' });
    fireEvent.click(screen.getByRole('button', { name: 'خروج' }));
    expect(await screen.findByRole('heading', { name: 'دخول الإدارة' })).toBeInTheDocument();
    expect(urls(api.calls).some((u) => u.endsWith('/logout'))).toBe(true);
  });

  it('drops back to the login form when the session has expired', async () => {
    mockFetch((url) => {
      if (url.endsWith('/platform-admin/health')) return { body: { csrfToken: 'c' } };
      if (url.includes('/platform-admin/')) return { status: 401, body: {} };
      return { body: {} };
    });
    render(<AdminPage />);
    expect(await screen.findByText('انتهت الجلسة. سجل دخول تاني.')).toBeInTheDocument();
  });
});

describe('full admin control panel, signed in', () => {
  function manageApi(overrides: (url: string, init?: RequestInit) => Reply | undefined = () => undefined) {
    return mockFetch((url, init) => {
      const override = overrides(url, init);
      if (override) return override;
      if (url.endsWith('/platform-admin/health'))
        return { body: { csrfToken: 'c', admin: { displayName: 'أحمد', email: 'admin@example.com' } } };
      if (url.endsWith('/platform-admin/manage/organizations')) return { body: [org] };
      if (url.endsWith('/platform-admin/manage/places'))
        return {
          body: [{ id: 'g1', nameAr: 'كفر الشيخ', districts: [{ id: 'd1', nameAr: 'مطوبس', villages: [{ id: 'v1', nameAr: 'مطوبس' }] }] }],
        };
      if (url.endsWith('/platform-admin/manage/medical-services'))
        return {
          body: [
            {
              id: 'ms1',
              nameAr: 'كشف باطنة',
              nameEn: null,
              category: 'CONSULTATION',
              description: null,
              isActive: true,
              _count: { offerings: 2 },
            },
          ],
        };
      if (url.endsWith('/platform-admin/manage/doctors')) return { body: [doctor] };
      if (url.endsWith('/platform-admin/manage/specialties'))
        return { body: [{ id: 'sp1', nameAr: 'باطنة', nameEn: null, _count: { doctors: 1 } }] };
      if (url.endsWith('/platform-admin/manage/users'))
        return {
          body: [
            {
              id: 'u1',
              displayName: 'منى',
              email: 'mona@example.com',
              phone: null,
              status: 'ACTIVE',
              memberships: [],
              patientProfile: null,
              doctorProfile: null,
            },
          ],
        };
      if (url.includes('/platform-admin/manage/payments')) return { body: { payments: [] } };
      if (url.includes('/platform-admin/manage/analytics')) return { body: { days: 30, organizations: [], listings: [] } };
      if (url.includes('/platform-admin/manage/directory-listings')) return { body: [] };
      return undefined;
    });
  }

  it('opens on the organisations tab and switches to the other sections', async () => {
    manageApi();
    render(<ManagePage />);

    expect(await screen.findByText('المنشآت (1)')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'أقسام لوحة التحكم' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /الخدمات$/ }));
    expect(await screen.findByText('الخدمات (1)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('link', { name: /المستخدمين/ }));
    expect(await screen.findByText('المستخدمين (1)')).toBeInTheDocument();
    expect(await screen.findByText('منى')).toBeInTheDocument();
  });

  it('shows the login form when the admin session is missing', async () => {
    mockFetch(() => ({ status: 401 }));
    render(<ManagePage />);
    expect(await screen.findByRole('heading', { name: 'دخول الإدارة' })).toBeInTheDocument();
  });
});
