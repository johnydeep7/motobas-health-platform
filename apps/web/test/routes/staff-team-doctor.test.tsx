import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import TeamPage from '../../app/staff/team/page';
import DoctorMePage from '../../app/staff/me/page';
import { mockFetch, urls } from '../helpers/fetch';

const ownerMembership = { organizationId: 'o1', branchId: null, role: 'OWNER', organization: { name: 'عيادة النور' } };
const members = [
  { id: 'm1', userId: 'u1', displayName: 'هالة سمير', email: 'hala@example.com', phone: null, role: 'RECEPTION', status: 'ACTIVE', branchId: 'b1', branchName: 'الفرع الرئيسي', createdAt: '2026-11-01T00:00:00Z' },
  { id: 'm2', userId: 'u2', displayName: 'كريم فؤاد', email: null, phone: '01000000000', role: 'DOCTOR', status: 'REVOKED', branchId: null, branchName: null, createdAt: '2026-11-02T00:00:00Z' },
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
    expect(screen.getByText(/الأعضاء الحاليين \(1\)/)).toBeInTheDocument();
    expect(screen.getByText(/موقوفين \(1\)/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'إيقاف الوصول' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'رجوع الوصول' })).toBeInTheDocument();
  });

  it('stops a member\'s access after the owner asks for it', async () => {
    const api = mockFetch((url, init) => {
      if (url.endsWith('/auth/me')) return { body: { csrfToken: 'c', user: { memberships: [ownerMembership] } } };
      if (url.endsWith('/organizations/o1')) return { body: { branches: [{ id: 'b1', name: 'الفرع الرئيسي' }] } };
      if (url.endsWith('/organizations/o1/members/m1') && init?.method === 'PATCH') return { body: {} };
      if (url.endsWith('/organizations/o1/members')) return { body: members };
      return { body: {} };
    });
    vi.stubGlobal('confirm', vi.fn(() => true));
    render(<TeamPage />);
    await screen.findByText(/هالة سمير/);

    fireEvent.click(screen.getByRole('button', { name: 'إيقاف الوصول' }));
    await waitFor(() => expect(api.calls.some((c) => c.init?.method === 'PATCH')).toBe(true));
    const patch = api.calls.find((c) => c.init?.method === 'PATCH');
    expect(patch?.url.endsWith('/members/m1')).toBe(true);
    expect(JSON.parse(String(patch?.init?.body))).toEqual({ status: 'REVOKED' });
  });

  it('tells a receptionist that this screen is for the owner or manager', async () => {
    mockFetch((url) => {
      if (url.endsWith('/auth/me')) return { body: { csrfToken: 'c', user: { memberships: [{ ...ownerMembership, branchId: 'b1', role: 'RECEPTION' }] } } };
      return { body: {} };
    });
    render(<TeamPage />);
    expect(await screen.findByText('الشاشة دي لصاحب المنشأة أو المدير بس.')).toBeInTheDocument();
  });
});

describe('doctor page, signed in', () => {
  const me = {
    id: 'd1', fullName: 'سارة أحمد', professionalBio: 'باطنة وأطفال', defaultAppointmentMinutes: 20, verification: 'VERIFIED',
    specialties: [{ specialty: { nameAr: 'باطنة' } }],
    services: [{
      id: 'sv1', isActive: true, bookingMode: 'DIRECT', durationMinutes: 20, capacity: 1,
      medicalService: { nameAr: 'كشف باطنة' }, branch: { name: 'الفرع الرئيسي', organization: { name: 'عيادة النور' } },
      schedules: [{ id: 'r1', weekday: 0, startTime: '09:00', endTime: '17:00', effectiveFrom: '2026-11-01', effectiveTo: null }],
    }],
    upcomingSlots: [{ id: 'sl1', startsAt: '2026-12-09T09:00:00Z', endsAt: '2026-12-09T09:20:00Z', capacity: 1, bookedCount: 0 }],
  };

  function doctorApi(overrides: (url: string, init?: RequestInit) => { status?: number; body?: unknown } | undefined = () => undefined) {
    return mockFetch((url, init) => {
      const override = overrides(url, init);
      if (override) return override;
      if (url.endsWith('/auth/me')) return { body: { csrfToken: 'c', user: { memberships: [{ organizationId: 'o1', branchId: 'b1', role: 'DOCTOR', organization: { name: 'عيادة النور' } }] } } };
      if (url.endsWith('/me/doctor')) return { body: me };
      return { body: {} };
    });
  }

  it('shows the profile, the services, the hours and the free slots', async () => {
    doctorApi();
    render(<DoctorMePage />);

    expect((await screen.findByDisplayValue('باطنة وأطفال') as HTMLTextAreaElement).value).toBe('باطنة وأطفال');
    expect(screen.getByText(/كشف باطنة/)).toBeInTheDocument();
    expect(screen.getByText(/الأحد 09:00-17:00/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ولّد المواعيد (14 يوم)' })).toBeInTheDocument();
  });

  it('saves the bio and the visit length', async () => {
    const api = doctorApi((url, init) => (init?.method === 'PATCH' && url.endsWith('/me/doctor') ? { body: {} } : undefined));
    render(<DoctorMePage />);
    await screen.findByDisplayValue('باطنة وأطفال');

    fireEvent.change(screen.getByDisplayValue('باطنة وأطفال'), { target: { value: 'باطنة وأطفال، خبرة 10 سنين' } });
    fireEvent.click(screen.getByText('حفظ النبذة'));
    await waitFor(() => expect(api.calls.some((c) => c.init?.method === 'PATCH')).toBe(true));
    expect(JSON.parse(String(api.calls.find((c) => c.init?.method === 'PATCH')?.init?.body))).toEqual({ professionalBio: 'باطنة وأطفال، خبرة 10 سنين' });

    fireEvent.change(screen.getByLabelText('مدة الكشف (بالدقايق)'), { target: { value: '500' } });
    fireEvent.click(screen.getByText('حفظ المدة'));
    expect(await screen.findByText('مدة الكشف لازم تكون بين 5 و240 دقيقة.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('مدة الكشف (بالدقايق)'), { target: { value: '25' } });
    fireEvent.click(screen.getByText('حفظ المدة'));
    await waitFor(() => expect(api.calls.filter((c) => c.init?.method === 'PATCH').length).toBe(2));
    expect(JSON.parse(String(api.calls.filter((c) => c.init?.method === 'PATCH')[1]?.init?.body))).toMatchObject({ defaultAppointmentMinutes: 25 });
  });

  it('explains an account that is not linked to a doctor profile', async () => {
    mockFetch((url) => {
      if (url.endsWith('/auth/me')) return { body: { csrfToken: 'c', user: { memberships: [ownerMembership] } } };
      if (url.endsWith('/me/doctor')) return { status: 404, body: {} };
      return { body: {} };
    });
    render(<DoctorMePage />);
    expect(await screen.findByText('الحساب ده مش مربوط بملف طبيب. اطلب من إدارة المنصة تربطه بملفك.')).toBeInTheDocument();
  });
});
