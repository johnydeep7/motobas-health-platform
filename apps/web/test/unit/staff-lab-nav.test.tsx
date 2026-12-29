import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import StaffPage from '../../app/staff/page';

/**
 * «المعمل»: what a laboratory's account is shown, and what it is not.
 *
 * A laboratory keeps no day and no bookings, so the panel must not ask the API for them: on the live site that request
 * came back refused on every visit and the lab read «مقدرناش نحمّل الحجوزات» over its own queue. The same account was
 * also offered «مواعيد النهاردة» and «كل الحجوزات» in the menu, because the group was drawn with a `hidden` attribute
 * that the panel's own stylesheet overrides while «كل الأدوات» is open.
 *
 * Both are checked here from the outside: the page is rendered for a lab account and the test looks at the two things a
 * person sees — the menu and the message — plus the request the page is not allowed to make.
 */
const LAB_MEMBERSHIP = {
  organizationId: 'org-lab',
  branchId: 'br-lab',
  role: 'LABORATORY',
  branchName: 'فرع المعمل',
  organization: { id: 'org-lab', name: 'معمل تجربة', type: 'LABORATORY' },
};

const CLINIC_MEMBERSHIP = {
  organizationId: 'org-clinic',
  branchId: 'br-clinic',
  role: 'OWNER',
  branchName: 'الفرع الرئيسي',
  organization: { id: 'org-clinic', name: 'عيادة', type: 'CLINIC' },
};

/** One API for the whole page: the session, the queue the lab panel reads, and nothing else. */
const stubApi = (membership: Record<string, unknown>) => {
  const calls: string[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const json = (data: unknown, ok = true, status = 200) => ({ ok, status, json: async () => data });
    if (url.includes('/auth/me')) return json({ csrfToken: 'tok', user: { memberships: [membership] } });
    if (url.includes('/lab/orders')) return json({ orders: [], counts: { REQUESTED: 0, IN_PROGRESS: 0, READY: 0 } });
    if (url.includes('/lab/catalog')) return json([]);
    if (url.includes('/plan-stages/mine')) return json({ stages: [] });
    if (url.includes('/bookings/')) return json({ bookings: [] }, false, 403);
    return json({});
  });
  vi.stubGlobal('fetch', fetchMock);
  return calls;
};

describe('a laboratory account on the staff panel', () => {
  it('is not offered the clinic’s day or its booking list', async () => {
    stubApi(LAB_MEMBERSHIP);
    render(<StaffPage />);

    // «طلبات واردة» is both the queue's tab and the heading over it, so the test asks whether it is there at all.
    expect((await screen.findAllByText('طلبات واردة')).length).toBeGreaterThan(0);
    // The menu is what the lab reads: the clinic's two buttons must not be in it. The page's own heading is checked
    // separately, because it changes with the screen the account landed on.
    const nav = document.querySelector('.staff-nav') as HTMLElement;
    expect(within(nav).queryAllByText('مواعيد النهاردة')).toEqual([]);
    expect(within(nav).queryAllByText('كل الحجوزات')).toEqual([]);
  });

  it('is never sent a bookings request, so it never reads «مقدرناش نحمّل الحجوزات»', async () => {
    const calls = stubApi(LAB_MEMBERSHIP);
    render(<StaffPage />);

    await screen.findAllByText('طلبات واردة');
    await waitFor(() => expect(calls.some((c) => c.includes('/lab/orders'))).toBe(true));
    expect(calls.filter((c) => c.includes('/bookings/'))).toEqual([]);
    expect(screen.queryByText('مقدرناش نحمّل الحجوزات.')).toBeNull();
  });

  it('lands on its incoming queue, not on the clinic’s day', async () => {
    stubApi(LAB_MEMBERSHIP);
    render(<StaffPage />);

    expect(await screen.findByText('مفيش طلبات جديدة')).toBeTruthy();
  });

  it('keeps «كل الأدوات» opening every group for a clinic, which is what the group is for', async () => {
    stubApi(CLINIC_MEMBERSHIP);
    render(<StaffPage />);

    const toggle = await screen.findByText('كل الأدوات');
    fireEvent.click(toggle);

    // The lab fix took the group out of the markup for a laboratory only. For a clinic every group is still drawn and
    // still opens under «كل الأدوات» — the stylesheet that used to hide the day group for a lab is untouched.
    for (const heading of ['النهاردة', 'التقارير', 'العيادة', 'الظهور والسمعة', 'الفريق والحساب']) {
      expect(screen.getAllByText(heading).length).toBeGreaterThan(0);
    }
    const nav = document.querySelector('.staff-nav') as HTMLElement;
    expect(within(nav).getAllByText('مواعيد النهاردة').length).toBeGreaterThan(0);
    expect(document.querySelectorAll('.staff-nav-group[hidden]').length).toBe(0);
  });

  it('leaves a clinic’s own day and booking list exactly as they were', async () => {
    const calls = stubApi(CLINIC_MEMBERSHIP);
    render(<StaffPage />);

    expect((await screen.findAllByText('مواعيد النهاردة')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('كل الحجوزات').length).toBeGreaterThan(0);
    await waitFor(() => expect(calls.some((c) => c.includes('/bookings/'))).toBe(true));
  });
});
