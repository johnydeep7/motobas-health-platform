import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Announcements from '../../app/_components/Announcements';
import { dismissedAnnouncementIds, rememberAnnouncementDismissed } from '../../app/_lib/announcements';
import { mockFetch } from '../helpers/fetch';

const bar = {
  id: 'ann-1',
  text: 'العيادة مفتوحة الجمعة من ٤ لـ ٨',
  style: 'BAR',
  trigger: 'PAGE_LOAD',
  dismissible: true,
  button: { label: 'اعرف أكتر', url: 'https://example.com/news' },
};
const modal = {
  id: 'ann-2',
  text: 'مياه الشرب مقطوعة عن المنطقة النهاردة',
  style: 'MODAL',
  trigger: 'PAGE_LOAD',
  dismissible: false,
  button: null,
};
const afterBooking = { ...bar, id: 'ann-3', trigger: 'AFTER_BOOKING' };

const announcements = (body: unknown[]) => mockFetch((url) => (url.includes('/announcements') ? { body } : undefined));
const tracked = (calls: Array<{ url: string; init?: RequestInit }>, type: string) =>
  calls
    .filter((c) => c.url.includes('/analytics/track') && JSON.parse(String(c.init?.body)).type === type)
    .map((c) => JSON.parse(String(c.init?.body)).detail);

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});
afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  window.history.pushState({}, '', '/');
});

describe('the announcement bar', () => {
  it('shows what the owner published, and counts one view', async () => {
    const { calls } = announcements([bar]);
    render(<Announcements />);
    expect(await screen.findByText(bar.text)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'اعرف أكتر' })).toHaveAttribute('href', bar.button.url);
    await waitFor(() => expect(tracked(calls, 'ANNOUNCEMENT_VIEW')).toEqual(['ann-1']));
  });

  it('closes for good on this device, and counts the dismissal', async () => {
    const { calls } = announcements([bar]);
    render(<Announcements />);
    fireEvent.click(await screen.findByRole('button', { name: 'إغلاق الإعلان' }));
    await waitFor(() => expect(screen.queryByText(bar.text)).not.toBeInTheDocument());
    expect(dismissedAnnouncementIds()).toEqual(['ann-1']);
    expect(tracked(calls, 'ANNOUNCEMENT_DISMISS')).toEqual(['ann-1']);
  });

  it('does not ask again after a dismissal, and does not count a view it never showed', async () => {
    rememberAnnouncementDismissed('ann-1');
    const { calls } = announcements([bar]);
    render(<Announcements />);
    await waitFor(() => expect(calls.some((c) => c.url.includes('/announcements'))).toBe(true));
    expect(screen.queryByText(bar.text)).not.toBeInTheDocument();
    expect(tracked(calls, 'ANNOUNCEMENT_VIEW')).toEqual([]);
  });

  it('counts a click on the button but sends nothing about the person', async () => {
    const { calls } = announcements([bar]);
    render(<Announcements />);
    fireEvent.click(await screen.findByRole('link', { name: 'اعرف أكتر' }));
    await waitFor(() => expect(tracked(calls, 'ANNOUNCEMENT_CLICK')).toEqual(['ann-1']));
    const click = calls.find((c) => c.url.includes('/analytics/track') && JSON.parse(String(c.init?.body)).type === 'ANNOUNCEMENT_CLICK');
    expect(Object.keys(JSON.parse(String(click?.init?.body))).sort()).toEqual(['channel', 'detail', 'type']);
  });

  it('opens a modal announcement as a dialog, and a non-dismissible one comes back next page', async () => {
    announcements([modal]);
    render(<Announcements />);
    expect(await screen.findByRole('dialog')).toHaveAttribute('aria-modal', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'حسناً' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(dismissedAnnouncementIds()).toEqual([]);
  });

  it('shows one bar and one modal even when more are live', async () => {
    announcements([bar, { ...bar, id: 'ann-4', text: 'إعلان تاني' }, modal, { ...modal, id: 'ann-5', text: 'مودال تاني' }]);
    render(<Announcements />);
    expect(await screen.findByText(bar.text)).toBeInTheDocument();
    expect(screen.queryByText('إعلان تاني')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog')).toHaveTextContent(modal.text);
  });

  it('leaves an after-booking announcement to the booking moment', async () => {
    const { calls } = announcements([afterBooking]);
    render(<Announcements />);
    await waitFor(() => expect(calls.some((c) => c.url.includes('/announcements'))).toBe(true));
    expect(screen.queryByText(afterBooking.text)).not.toBeInTheDocument();
  });

  it('stays out of the owner panel and the staff pages', async () => {
    for (const path of ['/admin', '/admin/manage', '/staff/login']) {
      window.history.pushState({}, '', path);
      const { calls } = announcements([bar]);
      const { unmount } = render(<Announcements />);
      await Promise.resolve();
      expect(calls.some((c) => c.url.includes('/announcements'))).toBe(false);
      expect(screen.queryByText(bar.text)).not.toBeInTheDocument();
      unmount();
    }
  });

  it('renders nothing, and nothing broken, when the endpoint is down', async () => {
    mockFetch((url) => (url.includes('/announcements') ? { status: 503, body: { message: 'down' } } : undefined));
    const { container } = render(<Announcements />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
