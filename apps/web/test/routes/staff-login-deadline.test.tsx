import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import StaffPage from '../../app/staff/page';
import { resetNav } from '../helpers/nav';
import { mockFetch } from '../helpers/fetch';
import { SESSION_CHECK_MS } from '../../app/_lib/session-check';

/**
 * The staff door and the session question behind it.
 *
 * Two things are tested here that a person actually feels: a session check that never answers must open the door
 * instead of holding the screen on «لحظة، بنشوف لو إنت داخل بالفعل...», and the three roles must each land on their own
 * screen straight after signing in — twice, because the second time is the one a desk actually does.
 */
const CHECKING = 'لحظة، بنشوف لو إنت داخل بالفعل...';

const membership = (role: string) => ({
  organizationId: 'org1',
  branchId: 'br1',
  role,
  branchName: 'الفرع الرئيسي',
  organization: { name: 'عيادة النور', type: 'CLINIC' },
});

const response = (body: unknown, status = 200) =>
  ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
    headers: new Headers(),
  }) as unknown as Response;

/** The API with the session question left open, so a test can decide when — and whether — it is answered. */
function unansweredSession() {
  let answer: (value: Response) => void = () => {};
  const session = new Promise<Response>((resolve) => {
    answer = resolve;
  });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: unknown, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) return session;
      if (url.endsWith('/public/features')) return response({ switches: {} });
      if (init?.method === 'POST' && url.endsWith('/auth/login'))
        return response({ csrfToken: 'csrf', user: { memberships: [membership('RECEPTION')] } });
      if (url.includes('/bookings/organizations/')) return response({ bookings: [] });
      if (url.includes('/doctors')) return response([]);
      return response({});
    }),
  );
  return { answer: (value: Response) => answer(value) };
}

/** A browser with nothing in it: no session, so the door asks for the password. */
function clearedBrowser(role: string) {
  return mockFetch((url, init) => {
    if (url.endsWith('/public/features')) return { body: { switches: {} } };
    if (url.endsWith('/auth/me')) return { status: 401, body: {} };
    if (init?.method === 'POST' && url.endsWith('/auth/login'))
      return { body: { csrfToken: 'csrf', user: { memberships: [membership(role)] } } };
    if (url.includes('/bookings/organizations/')) return { body: { bookings: [] } };
    if (url.includes('/doctors')) return { body: [] };
    return { body: {} };
  });
}

function signIn() {
  fireEvent.change(screen.getByLabelText('البريد الإلكتروني أو رقم الموبايل'), { target: { value: 'desk@clinic.test' } });
  fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: 'a-long-enough-pass' } });
  fireEvent.click(screen.getByRole('button', { name: 'دخول' }));
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  cleanup();
});

describe('the staff door when the session check never answers', () => {
  it('stops waiting at the deadline and hands over a working form', async () => {
    vi.useFakeTimers();
    unansweredSession();
    render(<StaffPage />);

    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.getByText(CHECKING)).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SESSION_CHECK_MS);
    });
    // The waiting line is gone and the door is a door: the person is not told they are signed out, they are asked.
    expect(screen.queryByText(CHECKING)).toBeNull();
    expect(screen.getByLabelText('كلمة المرور')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'دخول' })).toBeInTheDocument();
  });
});

describe('a session that is no longer valid', () => {
  it('asks for the password straight away instead of waiting on a door that will not open', async () => {
    // The case a person really meets: they were signed in, then their access was cut (removed from the team, session
    // revoked, cookie expired). The API says 401 at once; the screen must go back to the door at once, not sit on
    // «لحظة…» while the session question is already answered.
    resetNav();
    mockFetch((url) => {
      if (url.endsWith('/public/features')) return { body: { switches: {} } };
      if (url.endsWith('/auth/me')) return { status: 401, body: { code: 'AUTH_AUTHENTICATION_REQUIRED' } };
      return { body: {} };
    });
    render(<StaffPage />);

    expect(await screen.findByRole('heading', { name: 'دخول الموظفين' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(CHECKING)).toBeNull());
    expect(screen.getByLabelText('كلمة المرور')).toBeInTheDocument();
  });
});

describe('the staff door, three roles from a cleared browser', () => {
  for (const [role, landsOn] of [
    ['OWNER', 'panel'],
    ['DOCTOR', 'doctor'],
    ['RECEPTION', 'panel'],
  ] as const) {
    it(`${role}: lands on the right screen straight after signing in, twice over`, async () => {
      for (let round = 0; round < 2; round += 1) {
        resetNav();
        const assign = vi.fn();
        Object.defineProperty(window, 'location', {
          configurable: true,
          value: { ...window.location, assign, search: '', origin: 'http://localhost' },
        });
        clearedBrowser(role);
        render(<StaffPage />);

        expect(await screen.findByRole('heading', { name: 'دخول الموظفين' })).toBeInTheDocument();
        signIn();

        if (landsOn === 'doctor') await waitFor(() => expect(assign).toHaveBeenCalledWith('/staff/me'));
        else expect(await screen.findByRole('button', { name: 'مواعيد النهاردة' })).toBeInTheDocument();

        cleanup();
      }
    });
  }
});

describe('the staff door and a second factor', () => {
  it('says the account needs a code instead of doing nothing at all', async () => {
    resetNav();
    mockFetch((url, init) => {
      if (url.endsWith('/public/features')) return { body: { switches: {} } };
      if (url.endsWith('/auth/me')) return { status: 401, body: {} };
      if (init?.method === 'POST' && url.endsWith('/auth/login')) return { body: { totpChallenge: 'challenge-1' } };
      return { body: {} };
    });
    render(<StaffPage />);

    expect(await screen.findByRole('heading', { name: 'دخول الموظفين' })).toBeInTheDocument();
    signIn();

    // The password was right; the code is what this door cannot ask for yet, and it says so rather than going quiet.
    expect(await screen.findByText(/عليه تحقق بخطوتين/)).toBeInTheDocument();
  });
});

describe('a password that did not take', () => {
  it('says the password is wrong and leaves it in the field to be corrected', async () => {
    resetNav();
    mockFetch((url, init) => {
      if (url.endsWith('/public/features')) return { body: { switches: {} } };
      if (url.endsWith('/auth/me')) return { status: 401, body: {} };
      if (init?.method === 'POST' && url.endsWith('/auth/login')) return { status: 401, body: { code: 'AUTH_INVALID_CREDENTIALS' } };
      return { body: {} };
    });
    render(<StaffPage />);

    await screen.findByRole('heading', { name: 'دخول الموظفين' });
    signIn();

    expect(await screen.findByRole('alert')).toHaveTextContent('غلط');
    // The person is fixing a typo, so what they typed is still there to fix.
    expect(screen.getByLabelText('كلمة المرور')).toHaveValue('a-long-enough-pass');
  });

  it('says the server failed when the server failed, and never blames the password', async () => {
    resetNav();
    mockFetch((url, init) => {
      if (url.endsWith('/public/features')) return { body: { switches: {} } };
      if (url.endsWith('/auth/me')) return { status: 401, body: {} };
      if (init?.method === 'POST' && url.endsWith('/auth/login')) return { status: 503, body: {} };
      return { body: {} };
    });
    render(<StaffPage />);

    await screen.findByRole('heading', { name: 'دخول الموظفين' });
    signIn();

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('خطأ في السيرفر');
    expect(alert).not.toHaveTextContent('غلط');
    expect(alert).not.toHaveTextContent('بيصحى');
  });
});
