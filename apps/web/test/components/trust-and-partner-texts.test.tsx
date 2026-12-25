import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SITE_TEXT_DEFAULTS } from '@motobas/contracts';
import TrustView from '../../app/_components/TrustView';
import PartnerView from '../../app/_components/PartnerView';
import { mergeSiteTexts } from '../../app/_lib/texts';

// «التوثيق» and «كن شريك» read their sentences from «النصوص» too: what he wrote wins, the shipped sentence is what the
// page still says when the answer carries nothing, and the support address stays a real mail link whatever he writes
// around it.

vi.mock('../../app/_components/SiteHeader', () => ({ default: () => null }));
vi.mock('../../app/_components/SiteFooter', () => ({ default: () => null }));
vi.mock('../../app/_components/InboundForm', () => ({
  default: (props: { submitLabel?: string; successTitle?: string; successLines?: string[] }) => (
    <div data-testid="partner-form">
      <span>{props.submitLabel}</span>
      <span>{props.successTitle}</span>
      {props.successLines?.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </div>
  ),
}));

const CONTACT = { publicEmail: null, publicPhone: null, publicWhatsapp: null, extraLines: [], channels: [] };

describe('the trust page', () => {
  it('says the sentence he wrote, and keeps the shipped one where he changed nothing', () => {
    const texts = mergeSiteTexts({ texts: { 'trust.title': 'كيف نتحقق من الأماكن' } });
    render(<TrustView texts={texts} />);

    expect(screen.getByText('كيف نتحقق من الأماكن')).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['trust.prices.title'])).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['trust.reviews.body'])).toBeInTheDocument();
  });

  it('draws the support address as a mail link inside the sentence that carries it', () => {
    render(<TrustView texts={mergeSiteTexts({ texts: { 'trust.report.body': 'راسلنا على {email} وهنراجع الشكوى.' } })} />);

    const link = screen.getByRole('link');
    expect(link.getAttribute('href')).toMatch(/^mailto:/);
    expect(screen.getByText(/راسلنا على/)).toBeInTheDocument();
    expect(screen.getByText(/وهنراجع الشكوى/)).toBeInTheDocument();
  });

  it('keeps every shipped sentence when the answer carries nothing', () => {
    render(<TrustView texts={mergeSiteTexts(null)} />);
    expect(screen.getByText(SITE_TEXT_DEFAULTS['trust.title'])).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['trust.payment.body'])).toBeInTheDocument();
  });
});

describe('the partner page', () => {
  it('says the sentence he wrote, and hands the form its own four', () => {
    const texts = mergeSiteTexts({
      texts: {
        'partner.title': 'اشتغل مع ميعاد',
        'partner.form.submit': 'ابعت الطلب',
        'partner.form.successTitle': 'وصلنا طلبك',
        'partner.form.success1': 'هنكلمك على الرقم اللي كتبته.',
      },
    });
    render(<PartnerView texts={texts} contact={CONTACT} />);

    expect(screen.getByText('اشتغل مع ميعاد')).toBeInTheDocument();
    expect(screen.getByText('ابعت الطلب')).toBeInTheDocument();
    expect(screen.getByText('وصلنا طلبك')).toBeInTheDocument();
    expect(screen.getByText('هنكلمك على الرقم اللي كتبته.')).toBeInTheDocument();
    // A line he did not touch keeps the sentence the code ships.
    expect(screen.getByText(SITE_TEXT_DEFAULTS['partner.form.success3'])).toBeInTheDocument();
  });

  it('keeps every shipped sentence when the answer carries nothing', () => {
    render(<PartnerView texts={mergeSiteTexts(null)} contact={CONTACT} />);
    expect(screen.getByText(SITE_TEXT_DEFAULTS['partner.offer.title'])).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['partner.types.hint'])).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['partner.types.cta'])).toBeInTheDocument();
  });
});
