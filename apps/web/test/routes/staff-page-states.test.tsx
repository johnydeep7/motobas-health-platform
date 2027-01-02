import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import StaffPage from '../../app/staff/page';
import { resetNav } from '../helpers/nav';
import { mockFetch } from '../helpers/fetch';

/**
 * The staff page's awkward states: signed out, signed in with nothing linked, a doctor who belongs on his own
 * screen, a bookings request that fails, and an empty desk.
 *
 * Each one is a state the desk can actually land in, and each one has its own words on the page. What is tested is
 * what the person sees and what the page asks the API for, not that a component rendered.
 */
const membership = {
  organizationId: 'org1',
  branchId: 'br1',
  role: 'RECEPTION',
  branchName: 'الفرع الرئيسي',
  organization: { name: 'عيادة النور', type: 'CLINIC' },
};

const booking = {
  id: 'bk1',
  publicReference: 'MTB-1002003004',
  patientNameSnapshot: 'منى حسن',
  patientPhoneSnapshot: '01004419520',
  status: 'CONFIRMED',
  mode: 'DIRECT',
  preferredStartAt: '2026-12-24T10:00:00+02:00',
  confirmedStartAt: '2026-12-24T10:00:00+02:00',
  operationalNote: null,
  branchServiceId: 's1',
};

/** The API behind the page, with the reply under test swapped in. */
function staffApi(overrides: (url: string, init?: RequestInit) => { status?: number; body?: unknown } | undefined = () => undefined) {
  return mockFetch((url, init) => {
    const override = overrides(url, init);
    if (override) return override;
    if (url.endsWith('/public/features')) return { body: { switches: {} } };
    if (url.endsWith('/auth/me')) return { status: 401, body: {} };
    if (url.includes('/bookings/organizations/') && url.includes('/waitlist')) return { body: { items: [] } };
    if (url.includes('/bookings/organizations/')) return { body: { bookings: [booking] } };
    if (url.includes('/doctors')) return { body: [] };
    return { body: {} };
  });
}

/** Signed in already, so a test can start on the state it cares about. */
function signedIn(user: Record<string, unknown>) {
  return staffApi((url) => (url.endsWith('/auth/me') ? { body: { csrfToken: 'csrf', user } } : undefined));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('staff page, who is at the desk', () => {
  it('asks for the account before it shows anything, then opens the desk on that account', async () => {
    resetNav();
    const api = staffApi((url, init) =>
      init?.method === 'POST' && url.endsWith('/auth/login')
        ? { body: { csrfToken: 'csrf', user: { memberships: [membership] } } }
        : undefined,
    );
    render(<StaffPage />);

    expect(await screen.findByRole('heading', { name: 'دخول الموظفين' })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('البريد الإلكتروني أو رقم الموبايل'), { target: { value: 'desk@clinic.test' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: 'a-long-enough-pass' } });
    fireEvent.click(screen.getByRole('button', { name: 'دخول' }));

    // The desk's own switchboard, on the branch the account belongs to.
    expect(await screen.findByRole('button', { name: 'مواعيد النهاردة' })).toBeInTheDocument();
    // The branch picker carries the clinic and the role the account holds there.
    expect(screen.getByRole('option', { name: /عيادة النور \(استقبال\)/ })).toBeInTheDocument();
    // The title and the branch picker are one block. On a desk screen that block is the first row of the column the
    // cards sit in, so it has to move with them: a title left at the page's own width starts somewhere else than the
    // cards under it, and that is what made the desk look pinned to the list instead of centred on the screen.
    const title = screen.getByRole('heading', { name: 'مواعيد النهاردة' });
    const head = title.closest('.staff-head');
    expect(head).not.toBeNull();
    expect(head?.contains(screen.getByRole('combobox'))).toBe(true);
    const sent = api.calls.find((c) => c.url.endsWith('/auth/login'));
    expect(JSON.parse(String(sent?.init?.body))).toMatchObject({ identifier: 'desk@clinic.test' });
  });

  it('says the account is not linked to a place instead of showing it an empty bookings list', async () => {
    resetNav();
    const api = signedIn({ memberships: [] });
    render(<StaffPage />);

    expect(await screen.findByRole('heading', { name: 'الحساب مش مربوط بأي مكان' })).toBeInTheDocument();
    expect(screen.getByText(/مفيش حجوزات ولا تقارير تخصه لحد ما يتم الربط/)).toBeInTheDocument();
    // The one thing it must not do is ask for bookings it has no branch for, or blame the request.
    expect(api.calls.some((c) => c.url.includes('/bookings/organizations/'))).toBe(false);
    expect(screen.queryByText('مقدرناش نحمّل الحجوزات.')).toBeNull();
  });

  it('opens the clinic for a receptionist who works across all its branches', async () => {
    resetNav();
    const api = staffApi((url) => {
      if (url.endsWith('/auth/me')) {
        return { body: { csrfToken: 'csrf', user: { memberships: [{ ...membership, branchId: null, branchName: null }] } } };
      }
      if (url.endsWith('/organizations/org1')) {
        return {
          body: {
            branches: [
              { id: 'br1', name: 'الفرع الرئيسي' },
              { id: 'br2', name: 'فرع تاني' },
            ],
          },
        };
      }
      return undefined;
    });
    render(<StaffPage />);

    // A membership with no branch is the whole clinic, not an account that was never linked.
    await waitFor(() => expect(api.calls.some((c) => c.url.includes('/bookings/organizations/org1/branches/br1'))).toBe(true));
    expect(screen.queryByRole('heading', { name: 'الحساب مش مربوط بأي مكان' })).toBeNull();
    // The clinic's branches are in the picker, so the desk can move between them.
    await waitFor(() => expect(screen.getByRole('option', { name: /فرع تاني/ })).toBeInTheDocument());
  });

  it('still says the account is not linked when the clinic it belongs to has no branch to open', async () => {
    resetNav();
    const api = staffApi((url) => {
      if (url.endsWith('/auth/me')) {
        return { body: { csrfToken: 'csrf', user: { memberships: [{ ...membership, branchId: null, branchName: null }] } } };
      }
      if (url.endsWith('/organizations/org1')) return { body: { branches: [] } };
      return undefined;
    });
    render(<StaffPage />);

    expect(await screen.findByRole('heading', { name: 'الحساب مش مربوط بأي مكان' })).toBeInTheDocument();
    expect(api.calls.some((c) => c.url.includes('/bookings/organizations/'))).toBe(false);
  });

  it('sends a doctor to his own screen instead of the desk’s booking list', async () => {
    resetNav();
    const assign = vi.fn();
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...window.location, assign, search: '', origin: 'http://localhost' },
    });
    signedIn({ memberships: [{ ...membership, role: 'DOCTOR', branchId: 'br1' }] });
    render(<StaffPage />);

    await waitFor(() => expect(assign).toHaveBeenCalledWith('/staff/me'));
    expect(screen.queryByRole('button', { name: 'مواعيد النهاردة' })).toBeNull();
  });
});

describe('staff page, when the desk cannot load its bookings', () => {
  it('says the bookings did not load and leaves the desk standing', async () => {
    resetNav();
    signedIn({ memberships: [membership] });
    staffApi(() => undefined);
    // The session comes back, then the bookings request is the one that fails.
    mockFetch((url) => {
      if (url.endsWith('/public/features')) return { body: { switches: {} } };
      if (url.endsWith('/auth/me')) return { body: { csrfToken: 'csrf', user: { memberships: [membership] } } };
      if (url.includes('/bookings/organizations/')) return { status: 500, body: {} };
      if (url.includes('/doctors')) return { body: [] };
      return { body: {} };
    });
    render(<StaffPage />);

    expect(await screen.findByText('مقدرناش نحمّل الحجوزات.')).toBeInTheDocument();
    // The failure is a message on the desk, not a blank page: the person can still switch screens.
    expect(screen.getByRole('button', { name: 'كل الحجوزات' })).toBeInTheDocument();
  });

  it('tells an empty day apart from an empty filter, and says what to do when the clinic has no bookings yet', async () => {
    resetNav();
    mockFetch((url) => {
      if (url.endsWith('/public/features')) return { body: { switches: {} } };
      // A manager: the setup steps are the ones the account is allowed to act on.
      if (url.endsWith('/auth/me')) return { body: { csrfToken: 'csrf', user: { memberships: [{ ...membership, role: 'MANAGER' }] } } };
      if (url.includes('/bookings/organizations/')) return { body: { bookings: [] } };
      if (url.includes('/doctors')) return { body: [] };
      return { body: {} };
    });
    render(<StaffPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'كل الحجوزات' }));
    expect(await screen.findByRole('heading', { name: 'مفيش حجوزات لسه' })).toBeInTheDocument();
    // The steps that make it possible for a patient to book at all, on a clinic that has not set them up yet.
    expect(screen.getByText(/عشان المرضى يقدروا يحجزوا/)).toBeInTheDocument();

    // Filtering by a status is a different answer: there may be bookings, just none in this state.
    fireEvent.change(screen.getByRole('combobox', { name: 'كل الحالات' }), { target: { value: 'CANCELLED' } });
    expect(await screen.findByRole('heading', { name: 'مفيش حجوزات بالحالة دي' })).toBeInTheDocument();
    expect(screen.getByText(/جرّب تختار "كل الحالات"/)).toBeInTheDocument();
  });
});
