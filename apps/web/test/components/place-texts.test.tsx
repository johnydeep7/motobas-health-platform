import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import { SITE_TEXT_DEFAULTS } from '@motobas/contracts';
import PlaceView from '../../app/_components/PlaceView';
import { mergeSiteTexts } from '../../app/_lib/texts';
import type { SeoPlace } from '../../app/_lib/seo';

// «صفحة المكان» reads its sentences from «النصوص» too: a heading or a button he rewrote wins, and the sentence he did
// not touch still says what the code ships.

const pageUrl = 'https://motobas.test/directory/place/l1';
const base: SeoPlace = {
  id: 'l1',
  kind: 'CLINIC',
  nameAr: 'عيادة النور',
  specialtyAr: 'باطنة',
  villageNameAr: 'الروس',
  addressText: null,
  phone: null,
  verification: 'VERIFIED',
  hours: null,
  latitude: 31.3,
  longitude: 30.6,
};

describe('the place page texts', () => {
  it('says the words he wrote for a section title and a button', () => {
    render(
      <PlaceView
        listing={base}
        booking={null}
        pageUrl={pageUrl}
        texts={mergeSiteTexts({ texts: { 'place.facts.title': 'بيانات المكان', 'place.directions': 'شوف الطريق' } })}
      />,
    );

    expect(screen.getByRole('heading', { name: 'بيانات المكان' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'شوف الطريق' })).toBeInTheDocument();
  });

  it('keeps the shipped words where he changed nothing', () => {
    render(<PlaceView listing={base} booking={null} pageUrl={pageUrl} texts={mergeSiteTexts({})} />);

    expect(screen.getByRole('heading', { name: SITE_TEXT_DEFAULTS['place.facts.title'] })).toBeInTheDocument();
    expect(screen.getByText(SITE_TEXT_DEFAULTS['place.hours.none'])).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: SITE_TEXT_DEFAULTS['place.claim.title'] })).toBeInTheDocument();
  });
});
