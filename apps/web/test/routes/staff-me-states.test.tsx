import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DoctorMePage from '../../app/staff/me/page';
import { resetNav } from '../helpers/nav';
import { mockFetch } from '../helpers/fetch';

/**
 * The doctor's own screen in the states that actually happen: signed out, signed in with no doctor file behind the
 * account, a summary that will not load, and a doctor who has patients but no past notes yet.
 *
 * What is checked is what he sees and what the page asks the API for, not that a panel rendered.
 */
const me = {
  fullName: 'سامي عبد الرحمن',
  photoUrl: null,
  professionalBio: 'باطنة',
  verification: 'VERIFIED',
  defaultAppointmentMinutes: 20,
  specialties: [{ specialty: { nameAr: 'باطنة' } }],
  services: [],
  upcomingSlots: [],
};

const summary = {
  date: '2026-12-24',
  doctor: { id: 'd1', fullName: me.fullName, photoUrl: null, verification: 'VERIFIED', specialties: ['باطنة'], branches: [] },
  today: { bookings: 0, completed: 0, remaining: 0, items: [] },
  numbers: {
    windowDays: 30,
    today: { booked: 0, completed: 0 },
    week: { completed: 0, revenue: 0 },
    month: { booked: 0, completed: 0, cancelled: 0, noShow: 0, distinctPatients: 0, returningPatients: 0, revenue: 0 },
    income: { basis: 'PER_SHARE', sharePercent: 50, completedVisits: 0, revenue: 0, amount: 0, unitPrice: null, averagePrice: null },
  },
  patients: [],
  reviews: { count: 0, average: null, items: [] },
};

/** The API behind the page, with the reply under test swapped in. */
function doctorApi(overrides: (url: string, init?: RequestInit) => { status?: number; body?: unknown } | undefined = () => undefined) {
  return mockFetch((url, init) => {
    const override = overrides(url, init);
    if (override) return override;
    if (url.endsWith('/auth/me')) return { status: 401, body: {} };
    if (url.endsWith('/me/doctor/summary')) return { body: summary };
    if (url.endsWith('/me/doctor')) return { body: me };
    if (url.includes('/me/doctor/bookings')) return { body: { bookings: [] } };
    if (url.includes('/me/doctor/diagnosis-tags')) return { body: [] };
    return { body: {} };
  });
}

/** Signed in already, so a test can start on the state it cares about. */
function signedIn() {
  return doctorApi((url) => (url.endsWith('/auth/me') ? { body: { csrfToken: 'csrf', user: { memberships: [] } } } : undefined));
}

describe('doctor screen, who is looking at it', () => {
  it('asks for the account first, and says the page is for doctors', async () => {
    resetNav();
    doctorApi();
    render(<DoctorMePage />);

    // The page title and the form's own title both name the screen.
    expect((await screen.findAllByRole('heading', { name: 'دخول الأطباء' })).length).toBeGreaterThan(0);
    // Nothing of the doctor's own data is on the screen before the account is known.
    expect(screen.queryByText('النهاردة')).toBeNull();
    expect(screen.queryByText('أرقامك')).toBeNull();
  });

  it('says the account has no doctor file behind it, instead of showing an empty day', async () => {
    resetNav();
    doctorApi((url) =>
      url.endsWith('/auth/me')
        ? { body: { csrfToken: 'csrf', user: { memberships: [] } } }
        : url.endsWith('/me/doctor')
          ? { status: 404, body: {} }
          : undefined,
    );
    render(<DoctorMePage />);

    expect(await screen.findByText('الحساب ده مش مربوط بملف طبيب. اطلب من إدارة ميعاد تربطه بملفك.')).toBeInTheDocument();
    // No day, no numbers: there is nothing true to show, so nothing is shown.
    expect(screen.queryByText('النهاردة')).toBeNull();
    expect(screen.queryByText('أرقامك')).toBeNull();
  });

  it('says the data did not load when the request fails, and does not pretend the day is empty', async () => {
    resetNav();
    doctorApi((url) =>
      url.endsWith('/auth/me')
        ? { body: { csrfToken: 'csrf', user: { memberships: [] } } }
        : url.endsWith('/me/doctor')
          ? { status: 500, body: {} }
          : undefined,
    );
    render(<DoctorMePage />);

    expect(await screen.findByText('مقدرناش نحمّل بياناتك. جرّب تحديث الصفحة.')).toBeInTheDocument();
    expect(screen.queryByText('النهاردة')).toBeNull();
  });
});

describe('doctor screen, a doctor with nothing on today', () => {
  it('shows his name and his sections with an empty day, and says there are no patients yet', async () => {
    resetNav();
    signedIn();
    render(<DoctorMePage />);

    // His own name and the verification state the platform has for him.
    expect(await screen.findByText(/سامي عبد الرحمن/)).toBeInTheDocument();
    expect(screen.getByText(/موثق/)).toBeInTheDocument();
    // A day with nothing in it is still the day: the sections exist and the patient list says why it is empty.
    expect(screen.getByRole('heading', { name: 'النهاردة' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'أرقامك' })).toBeInTheDocument();
    expect(screen.getByText('لسه مفيش مرضى اتكشفوا عندك.')).toBeInTheDocument();
    // A zero figure is said in words: «٠» is a dot in Arabic-Indic digits and reads as an empty tile.
    expect(screen.getByText('كشف النهاردة').closest('li')?.textContent).toContain('مفيش');
    expect(screen.getByText('كشف النهاردة').closest('li')?.textContent).not.toContain('٠');
    // The visit notes section is for visits that happened; with none, it is not offered at all.
    expect(screen.queryByRole('heading', { name: 'ملاحظات الزيارات' })).toBeNull();
  });

  it('starts the hours form empty, links to saved hours and clears after adding a period', async () => {
    resetNav();
    const service = {
      id: 'service-1',
      isActive: true,
      bookingMode: 'DIRECT',
      durationMinutes: 20,
      capacity: 1,
      medicalService: { nameAr: 'كشف عام' },
      branch: { name: 'الفرع الرئيسي', organization: { name: 'عيادة النور' } },
      schedules: [
        {
          id: 'rule-1',
          weekday: 0,
          startTime: '10:00',
          endTime: '14:00',
          effectiveFrom: '2026-12-01T00:00:00.000Z',
          effectiveTo: null,
        },
      ],
    };
    const api = doctorApi((url) =>
      url.endsWith('/auth/me')
        ? { body: { csrfToken: 'csrf', user: { memberships: [] } } }
        : url.endsWith('/me/doctor')
          ? { body: { ...me, services: [service] } }
          : undefined,
    );
    render(<DoctorMePage />);

    const heading = await screen.findByRole('heading', { name: 'خدماتك ومواعيد العمل' });
    const section = heading.closest('section');
    expect(section).toHaveAttribute('id', 'doctor-hours');
    expect(section).toHaveTextContent('الأحد 10:00-14:00');
    expect(screen.getByRole('link', { name: 'مواعيد العمل' })).toHaveAttribute('href', '#doctor-hours');

    const weekday = screen.getByRole('combobox', { name: 'اليوم' });
    const start = screen.getByLabelText('من');
    const end = screen.getByLabelText('إلى');
    const add = screen.getByRole('button', { name: 'أضف ساعات عمل' });
    expect(weekday).toHaveValue('');
    expect(start).toHaveValue('');
    expect(end).toHaveValue('');
    expect(add).toBeDisabled();

    fireEvent.change(weekday, { target: { value: '0' } });
    fireEvent.change(start, { target: { value: '11:00' } });
    fireEvent.change(end, { target: { value: '13:00' } });
    fireEvent.click(add);
    await waitFor(() => expect(weekday).toHaveValue(''));
    expect(api.calls.some((call) => call.url.includes('/me/doctor/services/service-1/hours') && call.init?.method === 'POST')).toBe(true);
    expect(start).toHaveValue('');
    expect(end).toHaveValue('');
    expect(add).toBeDisabled();
  });

  it('leaves the doctor a way out of a shared clinic computer', async () => {
    resetNav();
    const api = signedIn();
    render(<DoctorMePage />);

    await screen.findByText(/سامي عبد الرحمن/);
    const out = screen.getByRole('button', { name: /خروج/ });
    fireEvent.click(out);

    // Signing out is a real request to the API, not just a screen change.
    expect(api.calls.some((c) => c.url.endsWith('/auth/logout') && c.init?.method === 'POST')).toBe(true);
    // The page title and the form's own title both name the screen.
    expect((await screen.findAllByRole('heading', { name: 'دخول الأطباء' })).length).toBeGreaterThan(0);
  });
});
