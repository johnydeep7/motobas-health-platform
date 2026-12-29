import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SITE_TEXT_DEFAULTS } from '@motobas/contracts';
import PrivacyView from '../../app/_components/PrivacyView';
import { mergeSiteTexts } from '../../app/_lib/texts';
import type { SiteContact } from '../../app/_lib/site-contact';

// «الخصوصية» reads its sentences from «النصوص»: a heading he rewrote wins, a section he did not touch still says what
// the code ships, and the list under a section keeps the shape it had.

vi.mock('../../app/_components/SiteHeader', () => ({ default: () => null }));
vi.mock('../../app/_components/SiteFooter', () => ({ default: () => null }));

const CONTACT: SiteContact = {
  publicEmail: null,
  publicPhone: null,
  publicWhatsapp: null,
  extraLines: [],
  channels: [],
};

describe('the privacy policy', () => {
  it('says the heading he wrote and keeps the shipped one where he changed nothing', () => {
    render(<PrivacyView texts={mergeSiteTexts({ texts: { 'privacy.b2.heading': 'مين إحنا بالظبط' } })} contact={CONTACT} />);

    expect(screen.getByRole('heading', { name: 'مين إحنا بالظبط' })).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['privacy.b1.heading'])).toBeInTheDocument();
  });

  it('keeps every paragraph and list line of a section he did not touch', () => {
    render(<PrivacyView texts={mergeSiteTexts({})} contact={CONTACT} />);

    expect(screen.getByText(SITE_TEXT_DEFAULTS['privacy.b1.p1'])).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['privacy.b3.l1'])).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['privacy.b20.p1'])).toBeInTheDocument();
  });

  it('takes the link to the terms and the intro from the same list', () => {
    render(
      <PrivacyView
        texts={mergeSiteTexts({ texts: { 'privacy.other.label': 'شروط الاستخدام', 'privacy.intro': 'مقدمة جديدة.' } })}
        contact={CONTACT}
      />,
    );

    expect(screen.getByText('مقدمة جديدة.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'شروط الاستخدام' })).toHaveAttribute('href', '/terms');
  });

  it('takes the version line, the date and the day it applies from the text list', () => {
    render(
      <PrivacyView
        texts={mergeSiteTexts({
          texts: {
            'privacy.legalLine': 'نسخة {version} · اتحادثت {updated} · تسري من {effective}',
            'privacy.version': '٣٫٠',
            'privacy.updated': '١ يناير ٢٠٢٧',
            'privacy.effective': '٥ يناير ٢٠٢٧',
          },
        })}
        contact={CONTACT}
      />,
    );

    expect(screen.getByText('نسخة ٣٫٠ · اتحادثت ١ يناير ٢٠٢٧ · تسري من ٥ يناير ٢٠٢٧')).toBeInTheDocument();
  });
});

describe('the privacy policy, version ٢٫٢', () => {
  // ٢٫٢ turns on «سجل الزيارات» and «الملف الطبي»: two lines carry the retention of the notes and the attachments and
  // the immediate deletion of them. They are in the document because the feature is on, so they are tested where the
  // reader reads them — inside their own section, in the order the section lists.
  it('shows the version and the date the reader is bound by, not the one before it', () => {
    const { container } = render(<PrivacyView texts={mergeSiteTexts({})} contact={CONTACT} />);

    // The date line, not the «إيه اللي اتغير» note under it: both mention the version, and only this one binds the reader.
    const line = container.querySelector('.legal-updated') as HTMLElement;
    expect(line).toHaveTextContent('٢٫٢');
    expect(line).toHaveTextContent('٢٩ ديسمبر ٢٠٢٦');
    expect(line).not.toHaveTextContent('٢٫١');
  });

  it('puts the attachments-and-record retention line straight after the booking-data line, in §11', () => {
    render(<PrivacyView texts={mergeSiteTexts({})} contact={CONTACT} />);

    const section = screen.getByRole('heading', { name: SITE_TEXT_DEFAULTS['privacy.b13.heading'] }).closest('section');
    const lines = Array.from((section as HTMLElement).querySelectorAll('li')).map((li) => li.textContent?.trim());

    expect(lines).toContain(SITE_TEXT_DEFAULTS['privacy.b13.l1b']);
    expect(lines.indexOf(SITE_TEXT_DEFAULTS['privacy.b13.l1b'])).toBe(lines.indexOf(SITE_TEXT_DEFAULTS['privacy.b13.l1']) + 1);
    expect(lines).toHaveLength(6);
  });

  it('puts the immediate deletion of the attachments and the record between the two lines of §12', () => {
    render(<PrivacyView texts={mergeSiteTexts({})} contact={CONTACT} />);

    const section = screen.getByRole('heading', { name: SITE_TEXT_DEFAULTS['privacy.b14.heading'] }).closest('section');
    const lines = Array.from((section as HTMLElement).querySelectorAll('li')).map((li) => li.textContent?.trim());

    expect(lines.indexOf(SITE_TEXT_DEFAULTS['privacy.b14.l2b'])).toBe(lines.indexOf(SITE_TEXT_DEFAULTS['privacy.b14.l2']) + 1);
    expect(lines.indexOf(SITE_TEXT_DEFAULTS['privacy.b14.l2b'])).toBe(lines.indexOf(SITE_TEXT_DEFAULTS['privacy.b14.l3']) - 1);
  });
});
