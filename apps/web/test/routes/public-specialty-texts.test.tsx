import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { mockFetch } from '../helpers/fetch';

/**
 * The specialty page reading its words from «النصوص».
 *
 * The page builds its title, its big heading and its description from the table when the owner wrote a sentence there,
 * and from the directory's own numbers when he did not. This holds the wiring end to end: a sentence written in the
 * table reaches both the metadata Google reads and the heading the visitor reads, and the page still renders when the
 * table cannot be read at all.
 */

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_lib/facility-data', () => ({
  findSpecialtyGroupBySlug: async () => ({ key: 'dental', nameAr: 'أسنان', kind: 'SPECIALITY', count: 1 }),
  getSpecialtyPlaces: async () => [
    {
      id: 'p1',
      kind: 'CLINIC',
      nameAr: 'عيادة النور',
      specialtyAr: 'أسنان',
      villageNameAr: 'مطوبس',
      addressText: null,
      phone: null,
      verification: 'VERIFIED',
      openNow: null,
      nextSlotAt: null,
    },
  ],
  listSpecialtyGroups: async () => [],
  listVillagePages: async () => [{ nameAr: 'برمبال' }],
}));
vi.mock('../../app/_lib/features', () => ({
  getFeatures: async () => ({
    FACILITY_CARD: false,
    FACILITY_CARD_PHOTO: false,
    ADS_SEARCH_TOP: false,
    ADS_HOME_BANNER: false,
    ADS_HOME_CHIPS_BANNER: false,
  }),
}));
vi.mock('../../app/_lib/site-contact', () => ({ getSiteContact: async () => ({ channels: [] }) }));

process.env.PUBLIC_DIRECTORY_ENABLED = 'true';

const { default: SpecialtyPage, generateMetadata } = await import('../../app/specialty/[name]/page');
const { default: VillagePage, generateMetadata: villageMetadata } = await import('../../app/specialty/[name]/[village]/page');

const params = Promise.resolve({ name: encodeURIComponent('أسنان') });

describe('the specialty page', () => {
  it('takes its title and heading from the sentence written in «النصوص»', async () => {
    mockFetch((url) =>
      url.includes('/public/texts')
        ? { body: { texts: { 'seo.title': 'أسنان مطوبس — ميعاد', 'seo.heading': 'كل دكاترة الأسنان' } } }
        : undefined,
    );

    const metadata = await generateMetadata({ params: Promise.resolve({ name: encodeURIComponent('أسنان') }) });
    expect(metadata.title).toBe('أسنان مطوبس — ميعاد');

    render(await SpecialtyPage({ params }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('كل دكاترة الأسنان'));
    // The description Google reads is built from the page's own numbers, not from a sentence left half-written.
    expect(metadata.description).toContain('1 مكان');
  });

  it('gives the village page its own title, with the village named', async () => {
    mockFetch((url) =>
      url.includes('/public/texts')
        ? { body: { texts: { 'seo.village.title': 'أسنان في {village} — ميعاد', 'seo.village.heading': 'أسنان {village}' } } }
        : undefined,
    );

    const villageParams = Promise.resolve({ name: encodeURIComponent('أسنان'), village: encodeURIComponent('برمبال') });
    const metadata = await villageMetadata({ params: villageParams });
    expect(metadata.title).toBe('أسنان في برمبال — ميعاد');

    render(await VillagePage({ params: Promise.resolve({ name: encodeURIComponent('أسنان'), village: encodeURIComponent('برمبال') }) }));
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('أسنان برمبال'));
  });

  it('writes its own sentence when the table cannot be read', async () => {
    mockFetch((url) => (url.includes('/public/texts') ? { status: 503, body: {} } : undefined));

    const metadata = await generateMetadata({ params: Promise.resolve({ name: encodeURIComponent('أسنان') }) });
    expect(metadata.title).toBe('دكاترة أسنان في مطوبس وقُراها · أرقام ومواعيد وحجز');
  });
});
