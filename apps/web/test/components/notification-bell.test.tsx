import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import NotificationBell, { sinceLabel } from '../../app/_components/NotificationBell';
import StaffPage from '../../app/staff/page';
import { mockFetch } from '../helpers/fetch';

const created = (over: Record<string, unknown> = {}) => ({
  id: 'n1',
  type: 'BOOKING_CREATED',
  title: 'طلب حجز جديد',
  body: 'محمد علي · كشف باطنة · ١٠ ديسمبر',
  createdAt: new Date(Date.now() - 5 * 60_000).toISOString(),
  read: false,
  bookingId: 'bk1',
  publicReference: 'MTB-1234567890',
  organizationId: 'o1',
  branchId: 'b1',
  data: {},
  ...over,
});

describe('the staff notification bell', () => {
  it('shows the unread count and the newest items', async () => {
    const call = vi.fn(async (path: string) =>
      path.startsWith('/staff/notifications?')
        ? { ok: true, data: { unreadCount: 1, items: [created(), created({ id: 'n2', title: 'حجز اتلغى', read: true })] } }
        : { ok: true, data: {} },
    );
    render(<NotificationBell call={call} organizationId="o1" onOpen={() => undefined} />);

    const bell = await screen.findByRole('button', { name: 'الإشعارات، ١ غير مقروء' });
    expect(bell).toBeInTheDocument();
    expect(screen.getByText('١')).toBeInTheDocument();

    fireEvent.click(bell);
    expect(await screen.findByRole('dialog', { name: 'الإشعارات' })).toBeInTheDocument();
    expect(screen.getByText('طلب حجز جديد')).toBeInTheDocument();
    expect(screen.getByText('حجز اتلغى')).toBeInTheDocument();
    expect(call.mock.calls[0][0]).toContain('organizationId=o1');
  });

  it('says it could not read the notifications when the request throws, instead of failing silently', async () => {
    const call = vi.fn(async () => {
      throw new Error('offline');
    });
    render(<NotificationBell call={call} organizationId="o1" onOpen={() => undefined} />);

    fireEvent.click(await screen.findByRole('button', { name: /الإشعارات/ }));
    expect(await screen.findByText(/مقدرناش نحمّل الإشعارات/)).toBeInTheDocument();
  });

  it('marks one item read and opens the booking it is about', async () => {
    const onOpen = vi.fn();
    const call = vi.fn(async (path: string, method?: string) => {
      if (path.startsWith('/staff/notifications?')) return { ok: true, data: { unreadCount: 1, items: [created()] } };
      if (path === '/staff/notifications/n1/read' && method === 'POST') return { ok: true, data: { id: 'n1', read: true, unreadCount: 0 } };
      return { ok: true, data: {} };
    });
    render(<NotificationBell call={call} organizationId="o1" onOpen={onOpen} />);

    fireEvent.click(await screen.findByRole('button', { name: /الإشعارات/ }));
    fireEvent.click(await screen.findByText('طلب حجز جديد'));

    await waitFor(() => expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'n1', bookingId: 'bk1' })));
    expect(call.mock.calls.some(([p, m]) => p === '/staff/notifications/n1/read' && m === 'POST')).toBe(true);
    expect(await screen.findByRole('button', { name: 'الإشعارات' })).toBeInTheDocument();
  });

  it('marks everything read in the clinic the panel is looking at', async () => {
    const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
      if (path.startsWith('/staff/notifications?'))
        return { ok: true, data: { unreadCount: 2, items: [created(), created({ id: 'n2' })] } };
      if (path === '/staff/notifications/read-all' && method === 'POST') return { ok: true, data: { marked: 2, unreadCount: 0 } };
      return { ok: true, data: { body } };
    });
    render(<NotificationBell call={call} organizationId="o1" onOpen={() => undefined} />);

    fireEvent.click(await screen.findByRole('button', { name: /الإشعارات/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'تحديد الكل كمقروء' }));

    await waitFor(() =>
      expect(
        call.mock.calls.some(
          ([p, m, b]) =>
            p === '/staff/notifications/read-all' && m === 'POST' && (b as { organizationId?: string })?.organizationId === 'o1',
        ),
      ).toBe(true),
    );
    expect(await screen.findByRole('button', { name: 'الإشعارات' })).toBeInTheDocument();
  });

  it('says plainly when there is nothing yet', async () => {
    const call = vi.fn(async () => ({ ok: true, data: { unreadCount: 0, items: [] } }));
    render(<NotificationBell call={call} organizationId="o1" onOpen={() => undefined} />);
    fireEvent.click(await screen.findByRole('button', { name: 'الإشعارات' }));
    expect(await screen.findByText(/مفيش إشعارات لسه/)).toBeInTheDocument();
  });

  it('reads a time in words', () => {
    const now = Date.parse('2026-12-08T10:00:00Z');
    expect(sinceLabel('2026-12-08T09:59:40Z', now)).toBe('الآن');
    expect(sinceLabel('2026-12-08T09:40:00Z', now)).toBe('منذ 20 دقيقة');
    expect(sinceLabel('2026-12-08T07:00:00Z', now)).toBe('منذ 3 ساعات');
    expect(sinceLabel('2026-12-06T10:00:00Z', now)).toBe('منذ يومين');
  });
});

describe('the staff panel and the bell', () => {
  const membership = {
    organizationId: 'o1',
    branchId: 'b1',
    role: 'RECEPTION',
    organization: { name: 'عيادة النور' },
    branchName: 'الفرع الرئيسي',
  };
  const booking = {
    id: 'bk1',
    publicReference: 'MTB-1234567890',
    patientNameSnapshot: 'محمد علي',
    patientPhoneSnapshot: '01004419520',
    status: 'CONFIRMED',
    mode: 'DIRECT',
    preferredStartAt: null,
    confirmedStartAt: '2026-12-09T08:00:00Z',
    operationalNote: null,
    branchServiceId: 's1',
    paymentMethod: 'CASH',
    payment: null,
  };

  it('opens the booking a notification is about, and keeps the link in the address bar', async () => {
    window.history.replaceState(null, '', '/staff');
    mockFetch((url) => {
      if (url.endsWith('/auth/me')) return { body: { csrfToken: 'csrf-1', user: { memberships: [membership] } } };
      if (url.includes('/staff/notifications?')) return { body: { unreadCount: 1, items: [created({ bookingId: 'bk1' })] } };
      if (url.includes('/bookings/organizations/o1/branches/b1')) return { body: { bookings: [booking] } };
      return undefined;
    });
    render(<StaffPage />);

    fireEvent.click(await screen.findByRole('button', { name: /الإشعارات/ }));
    fireEvent.click(await screen.findByText('طلب حجز جديد'));

    // The day screen shows the same booking while the panel is on it, so the highlighted card is the one to look for.
    await waitFor(() => {
      const el = document.querySelector('[data-booking="bk1"]');
      expect(el).not.toBeNull();
      expect(el?.className).toContain('result-card-focus');
    });
    expect(window.location.search).toContain('booking=bk1');
    expect(window.location.search).toContain('branch=b1');
  });

  it('a link straight to a booking opens it', async () => {
    window.history.replaceState(null, '', '/staff?booking=bk1&org=o1&branch=b1');
    mockFetch((url) => {
      if (url.endsWith('/auth/me')) return { body: { csrfToken: 'csrf-1', user: { memberships: [membership] } } };
      if (url.includes('/staff/notifications?')) return { body: { unreadCount: 0, items: [] } };
      if (url.includes('/bookings/organizations/o1/branches/b1')) return { body: { bookings: [booking] } };
      return undefined;
    });
    render(<StaffPage />);
    await waitFor(() => expect(document.querySelector('[data-booking="bk1"]')?.className).toContain('result-card-focus'));
    window.history.replaceState(null, '', '/staff');
  });
});
