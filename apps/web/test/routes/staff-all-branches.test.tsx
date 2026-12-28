import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import StaffPage from '../../app/staff/page';
import { resetNav } from '../helpers/nav';
import { mockFetch, urls } from '../helpers/fetch';

/**
 * A membership with no branch is «the whole clinic», and the desk has to reflect that: the person works every branch,
 * so their list is every branch's bookings, with the branch written on each row. Landing them on one branch told a
 * receptionist who covers the clinic that they only had one place.
 *
 * The page is the only thing that changed here: the API already treats a membership with no branch as covering every
 * branch of its clinic, which is what makes the fan-out below possible without touching a permission.
 */
const clinic = { name: 'عيادة النور', type: 'CLINIC' };
const branchless = { organizationId: 'org1', branchId: null, role: 'RECEPTION', organization: clinic };
const bound = { organizationId: 'org1', branchId: 'br1', role: 'RECEPTION', branchName: 'الفرع الرئيسي', organization: clinic };

const booking = (id: string, name: string, start: string) => ({
  id,
  publicReference: `MTB-${id}`,
  patientNameSnapshot: name,
  patientPhoneSnapshot: '01004419520',
  status: 'CONFIRMED',
  mode: 'DIRECT',
  preferredStartAt: start,
  confirmedStartAt: start,
  operationalNote: null,
  branchServiceId: 's1',
});

/** The two branches of the clinic, each with one booking, the later one in the second branch. */
function api(user: Record<string, unknown>) {
  return mockFetch((url) => {
    if (url.endsWith('/public/features')) return { body: { switches: {} } };
    if (url.endsWith('/auth/me')) return { body: { csrfToken: 'csrf', user: { memberships: [user] } } };
    if (url.endsWith('/organizations/org1'))
      return {
        body: {
          branches: [
            { id: 'br1', name: 'الفرع الرئيسي' },
            { id: 'br2', name: 'فرع المعادي' },
          ],
        },
      };
    if (url.includes('/branches/br1') && url.includes('/bookings/'))
      return { body: { bookings: [booking('bk1', 'منى حسن', '2026-12-24T10:00:00+02:00')] } };
    if (url.includes('/branches/br2') && url.includes('/bookings/'))
      return { body: { bookings: [booking('bk2', 'أحمد محمود', '2026-12-24T12:00:00+02:00')] } };
    // The desk also reads the waitlist for the branch it is looking at: an empty page of items, not a bookings body.
    if (url.includes('/waitlist')) return { body: { items: [] } };
    if (url.includes('/bookings/')) return { body: { bookings: [] } };
    if (url.includes('/doctors')) return { body: [] };
    return { body: {} };
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('a membership that covers the whole clinic', () => {
  it('opens on every branch, with the rows of both branches in the order of their times', async () => {
    resetNav();
    const { calls } = api(branchless);
    render(<StaffPage />);

    expect(await screen.findByText('منى حسن')).toBeInTheDocument();
    expect(await screen.findByText('أحمد محمود')).toBeInTheDocument();
    expect(screen.queryByText(/الحساب مش مربوط بأي مكان/)).toBeNull();

    // The branch is written on each row, and the earlier visit comes first.
    const rows = Array.from(document.querySelectorAll('[data-booking]'));
    expect(rows.map((row) => row.getAttribute('data-booking'))).toEqual(['bk1', 'bk2']);
    expect(rows[0].textContent).toContain('الفرع الرئيسي');
    expect(rows[1].textContent).toContain('فرع المعادي');

    // It asked each branch for its own list rather than one branch's list for the clinic.
    const asked = urls(calls);
    expect(asked.some((u) => u.includes('/branches/br1'))).toBe(true);
    expect(asked.some((u) => u.includes('/branches/br2'))).toBe(true);

    // The desk's waitlist reads along with the day: let them land inside the test, so nothing is still in flight when
    // the stub is taken away (a request that outlives the test reaches the real fetch with a relative path and is
    // reported as an unhandled error).
    await waitFor(() => expect(urls(calls).some((u) => u.includes('/waitlist'))).toBe(true));
  });

  it('leaves a membership bound to one branch exactly as it was: one branch, no branch line', async () => {
    resetNav();
    const { calls } = api(bound);
    render(<StaffPage />);

    await waitFor(() => expect(screen.queryByText(/الحساب مش مربوط بأي مكان/)).toBeNull());
    const asked = urls(calls);
    expect(asked.some((u) => u.includes('/branches/br1'))).toBe(true);
    expect(asked.some((u) => u.includes('/branches/br2'))).toBe(false);
    expect(document.querySelector('[data-booking-branch]')).toBeNull();
    await waitFor(() => expect(urls(calls).some((u) => u.includes('/waitlist'))).toBe(true));
  });
});
