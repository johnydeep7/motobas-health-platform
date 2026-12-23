import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DirectoryPage from '../../app/directory/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
// The real map is MapLibre over a web map: it needs a browser and a tile server, neither of which jsdom has. The stub
// keeps the wiring honest - what the map is handed is what the page computed - without drawing anything.
vi.mock('../../app/_components/DirectoryMap', () => ({
  default: ({ places }: { places: Array<{ villageNameAr: string; coordinatePrecision?: string }> }) => (
    <div
      data-dir-map
      data-count={places.length}
      data-villages={places.map((p) => p.villageNameAr).join('|')}
      data-approx={places.filter((p) => p.coordinatePrecision === 'approximate').length}
    />
  ),
}));

const place = (id: string, nameAr: string, villageNameAr: string, latitude: number | null, longitude: number | null) => ({
  id,
  kind: 'PHARMACY',
  nameAr,
  specialtyAr: 'صيدلية',
  villageNameAr,
  addressText: null,
  phone: '01004419520',
  verification: 'VERIFIED' as const,
  openNow: null,
  hours: null,
  latitude,
  longitude,
});

// The owner's map switch is on for these cases: with it off the toggle does not exist at all, which the last test covers.
const listings = (items: unknown[], switches: Record<string, boolean> = { DIRECTORY_MAP: true }) =>
  mockFetch((url) => {
    if (url.includes('/public/features')) return { body: { switches } };
    if (url.includes('/directory/listings')) return { body: { bySpecialty: { صيدلية: items }, verified: items.length, unverified: 0 } };
    return undefined;
  });

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the directory map', () => {
  it('hands the map only the places that carry a coordinate', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    listings([
      place('a', 'صيدلية النور', 'مطوبس', 31.4231, 30.9876),
      place('b', 'صيدلية الشفا', 'السعادة', null, null),
      place('c', 'صيدلية الرحمة', 'الروضة', 31.25, 30.75),
    ]);
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    fireEvent.click(container.querySelector('[data-dir-view-map]') as HTMLElement);
    const map = await waitFor(() => {
      const el = container.querySelector('[data-dir-map]');
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(map.getAttribute('data-count')).toBe('2');
    expect(map.getAttribute('data-villages')).toBe('مطوبس|الروضة');
    // The place without a coordinate is still in the list, which the map never replaces.
    expect(container.querySelectorAll('[data-dir-card]')).toHaveLength(3);
  });

  it('says the map is empty instead of drawing a blank one', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    listings([place('a', 'صيدلية النور', 'مطوبس', null, null)]);
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    fireEvent.click(container.querySelector('[data-dir-view-map]') as HTMLElement);
    // The map is still the map - it draws the country, not a blank box - and the note says why it has no pins.
    expect(await waitFor(() => container.querySelector('[data-dir-map]'))).not.toBeNull();
    expect(container.querySelector('[data-dir-map-empty]')?.textContent).toContain('مفيش مكان اتسجلت إحداثياته لسه');
  });

  it('obeys the filters, because the map draws the same places as the list', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    listings([place('a', 'صيدلية النور', 'مطوبس', 31.4231, 30.9876), place('c', 'صيدلية الرحمة', 'الروضة', 31.25, 30.75)]);
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    fireEvent.change(container.querySelector('#dir-q') as HTMLElement, { target: { value: 'الرحمة' } });
    fireEvent.click(container.querySelector('[data-dir-view-map]') as HTMLElement);
    const map = await waitFor(() => {
      const el = container.querySelector('[data-dir-map]');
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(map.getAttribute('data-count')).toBe('1');
    expect(map.getAttribute('data-villages')).toBe('الروضة');
  });

  it('does not exist on the page while the owner switch is off', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    listings([place('a', 'صيدلية النور', 'مطوبس', 31.4231, 30.9876)], {});
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    expect(container.querySelector('[data-dir-view-map]')).toBeNull();
    expect(container.querySelector('[data-dir-map]')).toBeNull();
  });
});

describe('what the map is told about a point', () => {
  it('hands the map the precision the record carries, so a pin can say it is approximate', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    listings([
      { ...place('a', 'عيادة النور', 'الروس', 31.3, 30.6), coordinatePrecision: 'approximate', coordinateBasisAr: 'مركز القرية' },
      { ...place('b', 'عيادة الشفا', 'مطوبس', 31.4, 30.9), coordinatePrecision: 'exact' },
    ]);
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    fireEvent.click(container.querySelector('[data-dir-view-map]') as HTMLElement);
    const map = await waitFor(() => {
      const el = container.querySelector('[data-dir-map]');
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    expect(map.getAttribute('data-approx')).toBe('1');
  });
});
