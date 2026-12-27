import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import WaitlistStatusPage from '../../app/waitlist/status/page';
import { mockFetch, urls } from '../helpers/fetch';
import { nav, resetNav } from '../helpers/nav';

/**
 * «دوري في قايمة الانتظار»: where the patient stands, and the way back for a patient whose browser never allowed the
 * notification — the offer is on this page for the same window, so the link to it has to be here.
 */
const view = (overrides: Record<string, unknown> = {}) => ({
  id: 'entry-1',
  status: 'WAITING',
  dayKey: '2026-12-28',
  clinic: 'عيادة النور',
  branch: 'فرع المهندسين',
  service: 'كشف باطنة',
  position: 3,
  offer: null,
  ...overrides,
});

beforeEach(() => {
  resetNav();
  window.localStorage.clear();
});

describe('the patient’s place in the line', () => {
  it('says the number he is, the day he is waiting for, and that nothing is open yet', async () => {
    nav.searchParams = new URLSearchParams('e=entry-1&t=tok');
    mockFetch(() => ({ body: view() }));
    render(<WaitlistStatusPage />);

    const head = await screen.findByText(/عيادة النور/);
    expect(head.textContent).toContain('كشف باطنة');
    expect(head.textContent).toContain('يوم 2026-12-28');
    expect(head.textContent).toContain('إنت رقم 3');
    expect(screen.getByText('إنت في القايمة، ومستنيين ميعاد يفضى.')).toBeInTheDocument();
  });

  it('hands him the open time with the link that takes it', async () => {
    nav.searchParams = new URLSearchParams('e=entry-1&t=tok');
    mockFetch(() => ({
      body: view({
        status: 'OFFERED',
        offer: {
          id: 'offer-9',
          token: 'secret/with+chars',
          expiresAt: '2026-12-27T05:15:00.000Z',
          startsAt: '2026-12-28T09:00:00.000Z',
          endsAt: '2026-12-28T09:30:00.000Z',
        },
      }),
    }));
    render(<WaitlistStatusPage />);

    const link = await screen.findByRole('link', { name: 'افتح الميعاد وخده' });
    expect(link.getAttribute('href')).toBe('/waitlist/offer?o=offer-9&t=secret%2Fwith%2Bchars');
    expect(screen.getByText('فيه ميعاد فتح واتعرض عليك — تقدر تاخده من تحت.')).toBeInTheDocument();
  });

  it('opens on the link this device kept when the address carries nothing', async () => {
    window.localStorage.setItem('motobas.waitlist', JSON.stringify({ entryId: 'entry-7', token: 'kept-token' }));
    const { calls } = mockFetch(() => ({ body: view({ position: 1 }) }));
    render(<WaitlistStatusPage />);

    await waitFor(() => expect(urls(calls).some((url) => url.includes('/bookings/waitlist/status'))).toBe(true));
    const sent = calls.find((call) => call.url.includes('/bookings/waitlist/status'));
    expect(String(sent?.init?.body)).toContain('entry-7');
    expect(await screen.findByText(/إنت رقم 1/)).toBeInTheDocument();
  });

  it('says the link is not valid when this device kept nothing and the address carries nothing', async () => {
    mockFetch(() => ({ body: view() }));
    render(<WaitlistStatusPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/اللينك ده مش صالح/);
  });

  it('says the link is not valid when the server refuses the secret', async () => {
    nav.searchParams = new URLSearchParams('e=entry-1&t=wrong');
    mockFetch(() => ({ status: 404, body: { code: 'WAITLIST_ENTRY_NOT_FOUND' } }));
    render(<WaitlistStatusPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/اللينك ده مش صالح/);
  });

  it('says the time went on when the window ran out, rather than leaving the patient waiting on nothing', async () => {
    nav.searchParams = new URLSearchParams('e=entry-1&t=tok');
    mockFetch(() => ({ body: view({ status: 'EXPIRED', position: null }) }));
    render(<WaitlistStatusPage />);

    expect(await screen.findByText('فاتت مدة العرض اللي وصلك، فالميعاد راح للي بعدك. تقدر تسجل تاني.')).toBeInTheDocument();
  });
});

describe('taking your own name off the list', () => {
  it('asks before it removes him, then says he is out', async () => {
    nav.searchParams = new URLSearchParams('e=entry-1&t=tok');
    const { calls } = mockFetch((url, init) => (init?.method === 'DELETE' ? { body: { ok: true, removed: true } } : { body: view() }));
    render(<WaitlistStatusPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'شيل نفسي من القايمة' }));
    // Asking is not doing: nothing has been sent yet.
    expect(calls.some((call) => call.init?.method === 'DELETE')).toBe(false);
    expect(await screen.findByText('تشيل نفسك من القايمة؟')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'شيلني' }));
    expect(await screen.findByText(/شيلنا اسمك من القايمة/)).toBeInTheDocument();
    const sent = calls.find((call) => call.init?.method === 'DELETE');
    expect(String(sent?.url)).toContain('/bookings/waitlist/leave');
    expect(String(sent?.init?.body)).toContain('entry-1');
    expect(window.localStorage.getItem('motobas.waitlist')).toBeNull();
  });

  it('keeps the link and says the link is not valid when the server refuses', async () => {
    nav.searchParams = new URLSearchParams('e=entry-1&t=wrong');
    mockFetch((url, init) => (init?.method === 'DELETE' ? { status: 401, body: { code: 'WAITLIST_LINK_INVALID' } } : { body: view() }));
    render(<WaitlistStatusPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'شيل نفسي من القايمة' }));
    fireEvent.click(await screen.findByRole('button', { name: 'شيلني' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/اللينك ده مش صالح/);
    expect(screen.queryByText(/شيلنا اسمك من القايمة/)).not.toBeInTheDocument();
  });

  it('offers no way out for a place that is already gone', async () => {
    nav.searchParams = new URLSearchParams('e=entry-1&t=tok');
    mockFetch(() => ({ body: view({ status: 'CLAIMED', position: null }) }));
    render(<WaitlistStatusPage />);

    expect(await screen.findByText('خدت الميعاد، وبقى طلب حجز عند العيادة.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'شيل نفسي من القايمة' })).not.toBeInTheDocument();
  });
});
