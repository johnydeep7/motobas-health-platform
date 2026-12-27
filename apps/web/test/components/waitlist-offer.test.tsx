import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import WaitlistOfferPage from '../../app/waitlist/offer/page';
import { mockFetch, urls } from '../helpers/fetch';
import { nav, resetNav } from '../helpers/nav';

/**
 * «الميعاد اللي كنت مستنيه فتح»: the screen the notification opens, and the only place a patient takes a freed time.
 *
 * What it has to get right, in the order a patient meets it: the time is on the screen, the window is counting down, an
 * answer is sent once and the page says what happened, and a window that has run out never pretends the time is still
 * theirs. The server's answer wins over the page's own clock: a refusal reads as «راح للي بعدك».
 */
const offer = (overrides: Record<string, unknown> = {}) => ({
  id: 'offer-1',
  status: 'SENT',
  expiresAt: new Date(Date.now() + 10 * 60_000).toISOString(),
  startsAt: '2026-12-28T09:00:00.000Z',
  endsAt: '2026-12-28T09:30:00.000Z',
  clinic: 'عيادة النور',
  branch: 'فرع المهندسين',
  address: 'شارع جامعة الدول',
  service: 'كشف باطنة',
  patientName: 'منى',
  token: 'tok',
  ...overrides,
});

const openLink = () => {
  nav.searchParams = new URLSearchParams('o=offer-1&t=tok');
};

beforeEach(() => {
  resetNav();
  window.localStorage.clear();
});

describe('the freed time a patient was told about', () => {
  it('shows the time, the clinic and the branch, and counts the window down', async () => {
    openLink();
    mockFetch((url) => (url.includes('/public/waitlist/offers/offer-1') ? { body: offer() } : undefined));
    render(<WaitlistOfferPage />);

    const time = await screen.findByText(/عيادة النور/);
    expect(time.textContent).toContain('كشف باطنة');
    expect(time.textContent).toContain('فرع المهندسين');
    expect(await screen.findByText(/الميعاد محجوز لك/)).toBeInTheDocument();
    expect(await screen.findByText('شارع جامعة الدول')).toBeInTheDocument();
  });

  it('takes the time when he says he wants it, and says what happens next', async () => {
    openLink();
    const { calls } = mockFetch((url) =>
      url.includes('/public/waitlist/offers/offer-1/accept') ? { body: { ok: true } } : { body: offer() },
    );
    render(<WaitlistOfferPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'عايز الميعاد ده' }));
    expect(await screen.findByText(/الميعاد بقى لك كطلب حجز/)).toBeInTheDocument();
    expect(urls(calls).some((url) => url.includes('/offers/offer-1/accept'))).toBe(true);
    expect(screen.queryByRole('button', { name: 'عايز الميعاد ده' })).not.toBeInTheDocument();
  });

  it('gives the time back when he says he cannot take it', async () => {
    openLink();
    mockFetch((url) => (url.includes('/decline') ? { body: { ok: true } } : { body: offer() }));
    render(<WaitlistOfferPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'مش هقدر' }));
    expect(await screen.findByText(/الميعاد راح للي بعدك، وإنت لسه في القايمة/)).toBeInTheDocument();
  });

  it('says the time is gone, not «مسجل», when the server refuses an answer for a window that ran out', async () => {
    openLink();
    mockFetch((url) => (url.includes('/accept') ? { status: 409, body: { code: 'WAITLIST_OFFER_CLOSED' } } : { body: offer() }));
    render(<WaitlistOfferPage />);

    fireEvent.click(await screen.findByRole('button', { name: 'عايز الميعاد ده' }));
    // The refusal puts the screen in the same state as a window that ran out, so the patient is told the time went on
    // and never sees «بقى لك».
    expect(await screen.findByText(/الميعاد ده خلص وقته وراح للي بعدك/)).toBeInTheDocument();
    expect(screen.queryByText(/الميعاد بقى لك كطلب حجز/)).not.toBeInTheDocument();
  });

  it('never offers buttons for a window that has already run out', async () => {
    openLink();
    mockFetch(() => ({ body: offer({ expiresAt: new Date(Date.now() - 1000).toISOString() }) }));
    render(<WaitlistOfferPage />);

    expect(await screen.findByText(/الميعاد ده خلص وقته وراح للي بعدك/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'عايز الميعاد ده' })).not.toBeInTheDocument();
  });

  it('says the link is not valid instead of an empty page when the address carries no secret', async () => {
    mockFetch(() => ({ body: offer() }));
    render(<WaitlistOfferPage />);

    expect(await screen.findByRole('alert')).toHaveTextContent(/اللينك ده مش صالح/);
  });

  it('asks the API with the offer’s own secret, and never with a stranger’s', async () => {
    openLink();
    const { calls } = mockFetch(() => ({ body: offer() }));
    render(<WaitlistOfferPage />);

    await screen.findByText(/عيادة النور/);
    await waitFor(() => expect(calls.length).toBeGreaterThan(0));
    expect(calls[0].url).toContain('t=tok');
  });
});
