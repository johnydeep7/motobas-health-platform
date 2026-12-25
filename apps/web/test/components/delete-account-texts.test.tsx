import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SITE_TEXT_DEFAULTS } from '@motobas/contracts';
import DeleteAccountView from '../../app/_components/DeleteAccountView';
import { mergeSiteTexts } from '../../app/_lib/texts';
import type { SiteContact } from '../../app/_lib/site-contact';

// «حذف بياناتك» reads its sentences from «النصوص» too, and a sentence that carries the support address keeps it as a
// real mail link whatever the owner writes around it.

vi.mock('../../app/_components/SiteHeader', () => ({ default: () => null }));
vi.mock('../../app/_components/SiteFooter', () => ({ default: () => null }));
vi.mock('../../app/delete-account/EraseForm', () => ({ default: () => <div data-testid="erase-form" /> }));

const CONTACT: SiteContact = {
  publicEmail: null,
  publicPhone: null,
  publicWhatsapp: null,
  extraLines: [],
  channels: [],
};

describe('the delete-account page', () => {
  it('says the sentence he wrote and keeps the shipped ones where he changed nothing', () => {
    render(<DeleteAccountView texts={mergeSiteTexts({ texts: { 'delete.s4.title': 'اللي بيتشال' } })} contact={CONTACT} />);

    expect(screen.getByRole('heading', { name: 'اللي بيتشال' })).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['delete.s5.li1'])).toBeInTheDocument();
    expect(screen.getByTestId('erase-form')).toBeInTheDocument();
  });

  it('draws the support address as a mail link inside the sentence that carries it', () => {
    render(<DeleteAccountView texts={mergeSiteTexts({ texts: { 'delete.s3.p1': 'ابعت على {email} وهنمسح.' } })} contact={CONTACT} />);

    const mail = screen.getAllByRole('link', { name: 'johanydeep779@gmail.com' })[0];
    expect(mail).toHaveAttribute('href', 'mailto:johanydeep779@gmail.com');
    expect(screen.getAllByText(/وهنمسح/).length).toBeGreaterThan(0);
  });

  it('links the privacy policy and the booking page from inside their sentences', () => {
    render(<DeleteAccountView texts={mergeSiteTexts({})} contact={CONTACT} />);

    expect(screen.getAllByRole('link', { name: SITE_TEXT_DEFAULTS['delete.s7.privacy'] })[0]).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('link', { name: SITE_TEXT_DEFAULTS['delete.link.booking'] })).toHaveAttribute('href', '/manage-booking');
  });
});
