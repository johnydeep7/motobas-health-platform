import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SITE_TEXT_DEFAULTS } from '@motobas/contracts';
import AboutView from '../../app/_components/AboutView';
import { mergeSiteTexts, textReader } from '../../app/_lib/texts';

// «عن ميعاد» reads its sentences from «النصوص»: what he wrote wins, and the sentence the code ships is what the page
// still says when the read fails or the answer is partial. A page that loses its words because an API was slow is worse
// than a page that cannot be edited, so both cases are pinned here.

const STATS = { places: 154, clinics: 12, specialties: 20, villages: 9 };
const CONTACT = { publicEmail: null, publicPhone: null, publicWhatsapp: null, extraLines: [], channels: [] };

describe('the about page', () => {
  it('says the sentence he wrote instead of the one the code ships', () => {
    const texts = mergeSiteTexts({ texts: { 'about.title': 'مطوبس في مكان واحد', 'about.cta.search': 'دوّر على مكان' } });
    render(<AboutView texts={texts} stats={STATS} contact={CONTACT} />);

    expect(screen.getByText('مطوبس في مكان واحد')).toBeInTheDocument();
    expect(screen.getByText('دوّر على مكان')).toBeInTheDocument();
    // A line he did not touch keeps the sentence the code ships.
    expect(screen.getByText(SITE_TEXT_DEFAULTS['about.honest.title'])).toBeInTheDocument();
    expect(screen.getByText('ما نقدمه')).toBeInTheDocument();
  });

  it('keeps every sentence the code ships when the answer carries nothing', () => {
    render(<AboutView texts={mergeSiteTexts(null)} stats={null} contact={CONTACT} />);

    expect(screen.getByText(SITE_TEXT_DEFAULTS['about.title'])).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['about.steps.title'])).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['about.cta.body'])).toBeInTheDocument();
  });

  it('draws the numbers from the live directory, and no strip at all when there are none', () => {
    const texts = mergeSiteTexts({});
    const { unmount } = render(<AboutView texts={texts} stats={STATS} contact={CONTACT} />);
    expect(screen.getByText('١٥٤')).toBeInTheDocument();
    expect(screen.getByLabelText(SITE_TEXT_DEFAULTS['about.stats.aria'])).toBeInTheDocument();
    unmount();

    render(<AboutView texts={texts} stats={null} contact={CONTACT} />);
    expect(screen.queryByLabelText(SITE_TEXT_DEFAULTS['about.stats.aria'])).toBeNull();
  });

  it('a partial answer can never blank a line, and a key nobody defined answers empty', () => {
    const texts = mergeSiteTexts({ texts: { 'about.title': '   ', 'about.note': 'مجاني' } });
    expect(texts['about.title']).toBe(SITE_TEXT_DEFAULTS['about.title']);
    expect(texts['about.note']).toBe('مجاني');
    expect(mergeSiteTexts({ texts: 'nonsense' })['about.title']).toBe(SITE_TEXT_DEFAULTS['about.title']);

    const t = textReader(texts);
    expect(t('about.title')).toBe(SITE_TEXT_DEFAULTS['about.title']);
    expect(t('about.does.not.exist')).toBe('');
  });
});
