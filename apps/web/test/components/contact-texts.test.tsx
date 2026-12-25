import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SITE_TEXT_DEFAULTS } from '@motobas/contracts';
import ContactView from '../../app/_components/ContactView';
import { mergeSiteTexts } from '../../app/_lib/texts';
import type { SiteContact } from '../../app/_lib/site-contact';

// «التواصل» reads its sentences from «النصوص» too: what he wrote wins, the shipped sentence is what the page still
// says when nothing was saved, and the ways to reach him keep coming from the contact settings, not from the text list.

vi.mock('../../app/_components/SiteHeader', () => ({ default: () => null }));
vi.mock('../../app/_components/SiteFooter', () => ({ default: () => null }));
vi.mock('../../app/_components/InboundForm', () => ({
  default: (props: { submitLabel?: string; successTitle?: string; successLines?: string[] }) => (
    <div data-testid="contact-form">
      <span>{props.submitLabel}</span>
      <span>{props.successTitle}</span>
      {props.successLines?.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </div>
  ),
}));

const CONTACT: SiteContact = {
  publicEmail: null,
  publicPhone: null,
  publicWhatsapp: null,
  extraLines: [],
  channels: [],
};

describe('the contact page', () => {
  it('says the sentence he wrote, and keeps the shipped one where he changed nothing', () => {
    render(<ContactView texts={mergeSiteTexts({ texts: { 'contact.title': 'كلّمنا' } })} contact={CONTACT} />);

    expect(screen.getByRole('heading', { level: 1, name: 'كلّمنا' })).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['contact.direct.title'])).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['contact.route.manage.text'])).toBeInTheDocument();
  });

  it('shows a channel he switched on with the sentence for its kind, and hides one he switched off', () => {
    const contact: SiteContact = {
      ...CONTACT,
      channels: [
        { id: 'c1', type: 'whatsapp', label: 'واتساب ميعاد', value: '201000000000', enabled: true },
        { id: 'c2', type: 'phone', label: 'تليفون مقفول', value: '201000000001', enabled: false },
      ],
    };
    render(<ContactView texts={mergeSiteTexts({})} contact={contact} />);

    expect(screen.getByText('واتساب ميعاد')).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['contact.channel.whatsapp'])).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['contact.channel.whatsapp.cta'])).toBeInTheDocument();
    expect(screen.queryByText('تليفون مقفول')).not.toBeInTheDocument();
  });

  it('passes the words for the form and its success message from the text list', () => {
    render(<ContactView texts={mergeSiteTexts({ texts: { 'contact.form.submit': 'ابعت' } })} contact={CONTACT} />);

    expect(screen.getByText('ابعت')).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['contact.form.successTitle'])).toBeInTheDocument();
  });
});
