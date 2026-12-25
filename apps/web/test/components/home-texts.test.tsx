import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SITE_TEXT_DEFAULTS } from '@motobas/contracts';
import { HomeSpecialties, HomeOffers, HomeFeatured } from '../../app/_components/HomeSections';
import { mergeSiteTexts } from '../../app/_lib/texts';

// The home page's frames read their words from «النصوص» too: a heading he rewrote wins, a section he did not touch
// still says what the code ships, and the empty tile keeps saying «مفيش دلوقتي» in his words.

vi.mock('../../app/_components/SpecialtyIcon', () => ({ default: () => null }));

const specialities = [
  { key: 'أسنان', nameAr: 'أسنان', count: 3, href: '/directory?specialty=أسنان' },
  { key: 'عيون', nameAr: 'عيون', count: 0, href: '/directory?specialty=عيون' },
];

const offer = {
  id: 'o1',
  kind: 'CLINIC',
  titleAr: 'عرض',
  placeName: 'عيادة النور',
  villageNameAr: 'مطوبس',
  details: null,
  priceAfter: 100,
  priceBefore: 150,
  endsOn: '2026-12-31',
  href: '/directory/place?p=1',
};

describe('the home frames', () => {
  it('says the heading and the empty word he wrote', () => {
    render(
      <HomeSpecialties
        specialities={specialities}
        texts={mergeSiteTexts({ texts: { 'home.specialties.title': 'التخصصات عندنا', 'home.specialties.empty': 'لسه فاضي' } })}
      />,
    );

    expect(screen.getByRole('heading', { name: 'التخصصات عندنا' })).toBeInTheDocument();
    expect(screen.getByText('لسه فاضي')).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['home.specialties.sub'])).toBeInTheDocument();
  });

  it('keeps the shipped heading where he changed nothing', () => {
    render(<HomeSpecialties specialities={specialities} texts={mergeSiteTexts({})} />);

    expect(screen.getByRole('heading', { name: SITE_TEXT_DEFAULTS['home.specialties.title'] })).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['home.specialties.empty'])).toBeInTheDocument();
  });

  it('fills the offer sentence with its own date and takes its button word from the same list', () => {
    render(<HomeOffers offers={[offer]} texts={mergeSiteTexts({ texts: { 'home.offers.book': 'روح للعرض' } })} />);

    expect(screen.getByText(/ينتهي في/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'روح للعرض' })).toHaveAttribute('href', '/directory/place?p=1');
  });

  it('names the featured strip and its link from the text list', () => {
    render(
      <HomeFeatured
        featured={[
          {
            id: 'f1',
            kind: 'CLINIC',
            nameAr: 'عيادة',
            href: '/directory/place?p=1',
            specialtyAr: 'أسنان',
            villageNameAr: 'مطوبس',
            labelAr: null,
          },
        ]}
        texts={mergeSiteTexts({ texts: { 'home.featured.title': 'المختارين' } })}
      />,
    );

    expect(screen.getByRole('heading', { name: 'المختارين' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: SITE_TEXT_DEFAULTS['home.featured.more'] })).toHaveAttribute('href', '/directory');
  });
});
