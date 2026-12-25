import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SITE_TEXT_DEFAULTS } from '@motobas/contracts';
import TermsView from '../../app/_components/TermsView';
import { mergeSiteTexts } from '../../app/_lib/texts';
import type { SiteContact } from '../../app/_lib/site-contact';

// «الشروط» reads its sentences from «النصوص»: a heading he rewrote wins, a section he did not touch still says what the
// code ships, and the link to the privacy policy comes from the same list.

vi.mock('../../app/_components/SiteHeader', () => ({ default: () => null }));
vi.mock('../../app/_components/SiteFooter', () => ({ default: () => null }));

const CONTACT: SiteContact = {
  publicEmail: null,
  publicPhone: null,
  publicWhatsapp: null,
  extraLines: [],
  channels: [],
};

describe('the terms page', () => {
  it('says the heading he wrote and keeps the shipped one where he changed nothing', () => {
    render(<TermsView texts={mergeSiteTexts({ texts: { 'terms.b3.heading': 'الحجز عندنا' } })} contact={CONTACT} />);

    expect(screen.getByRole('heading', { name: 'الحجز عندنا' })).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['terms.b1.heading'])).toBeInTheDocument();
  });

  it('keeps the paragraphs and list lines of a section he did not touch', () => {
    render(<TermsView texts={mergeSiteTexts({})} contact={CONTACT} />);

    expect(screen.getByText(SITE_TEXT_DEFAULTS['terms.b1.p1'])).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['terms.b3.l1'])).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['terms.b13.heading'])).toBeInTheDocument();
  });

  it('takes the intro, the notice and the link to the privacy policy from the same list', () => {
    render(
      <TermsView
        texts={mergeSiteTexts({ texts: { 'terms.intro': 'مقدمة الشروط.', 'terms.other.label': 'سياسة الخصوصية' } })}
        contact={CONTACT}
      />,
    );

    expect(screen.getByText('مقدمة الشروط.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'سياسة الخصوصية' })).toHaveAttribute('href', '/privacy');
  });
});
