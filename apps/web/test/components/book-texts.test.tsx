import { afterEach, describe, expect, it } from 'vitest';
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
