import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SITE_TEXT_DEFAULTS } from '@motobas/contracts';
import BookFlow from '../../app/_components/BookFlow';
import { mergeSiteTexts } from '../../app/_lib/texts';
import { nav, resetNav } from '../helpers/nav';

// «احجز موعدًا» reads its words from «النصوص» too. The flow itself is unchanged; what is proved here is that the
// sentence he wrote is the one on screen, and that a sentence he did not touch still says what the code ships.

afterEach(() => resetNav());

describe('the booking flow texts', () => {
  it('says the empty-state words he wrote when the link names no service', () => {
    nav.pathname = '/book';
    render(<BookFlow texts={mergeSiteTexts({ texts: { 'book.empty.title': 'ابدأ بخدمة', 'book.empty.cta': 'روح للبحث' } })} />);

    expect(screen.getByRole('heading', { name: 'ابدأ بخدمة' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'روح للبحث' })).toHaveAttribute('href', '/search');
    expect(screen.getByText(SITE_TEXT_DEFAULTS['book.empty.body'])).toBeInTheDocument();
  });

  it('keeps the shipped sentence where he changed nothing', () => {
    nav.pathname = '/book';
    render(<BookFlow texts={mergeSiteTexts({})} />);

    expect(screen.getByRole('heading', { name: SITE_TEXT_DEFAULTS['book.empty.title'] })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: SITE_TEXT_DEFAULTS['book.empty.cta'] })).toBeInTheDocument();
  });
});

describe('the booking flow while it is still loading', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    resetNav();
  });

  it('says it is getting the booking ready, not that the service is missing', () => {
    nav.pathname = '/book';
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    // A read that has not answered yet: the state the patient sees for the first second on a slow phone.
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise(() => {})),
    );
    render(<BookFlow texts={mergeSiteTexts({})} />);

    expect(screen.getAllByText(SITE_TEXT_DEFAULTS['book.hint.preparing']).length).toBeGreaterThan(0);
    expect(screen.queryByText(SITE_TEXT_DEFAULTS['book.hint.serviceNotLoaded'])).toBeNull();
    expect(screen.queryByText(SITE_TEXT_DEFAULTS['book.consent.loading'])).toBeNull();
    expect(screen.queryByText(SITE_TEXT_DEFAULTS['book.consent.failed'])).toBeNull();
  });

  it('shows the missing-service page once the read has actually failed, not the preparing line', async () => {
    nav.pathname = '/book';
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}), text: async () => '', headers: new Headers() })),
    );
    render(<BookFlow texts={mergeSiteTexts({})} />);

    // A failed read replaces the flow with its own page (BookFlow's `serviceMissing` branch), so the preparing
    // line is gone and the patient is told the service is not available instead of watching a form that cannot work.
    expect(await screen.findByText('هذه الخدمة غير موجودة أو غير متاحة للحجز الآن')).toBeInTheDocument();
    expect(screen.queryByText(SITE_TEXT_DEFAULTS['book.hint.preparing'])).toBeNull();
  });
});
