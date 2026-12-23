import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import DirectoryPage from '../../app/directory/page';
import PlacePage from '../../app/directory/place/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const placePage = (id: string) => PlacePage({ searchParams: Promise.resolve({ id }) });

const withPoint = {
  bookingServiceId: 'sv1',
  nextSlots: [
    { id: 'sl1', startsAt: '2026-12-12T08:00:00.000Z' },
    { id: 'sl2', startsAt: '2026-12-12T09:30:00.000Z' },
  ],
  id: 'l1',
  kind: 'CLINIC',
  nameAr: 'عيادة النور',
  specialtyAr: 'باطنة',
  villageNameAr: 'مطوبس',
  addressText: 'شارع الجمهورية',
  phone: '01004419520',
  verification: 'VERIFIED' as const,
  latitude: 31.2456,
  longitude: 30.5234,
  hours: null,
};
const noPoint = {
  id: 'l2',
  kind: 'PHARMACY',
  nameAr: 'صيدلية الشفا',
  specialtyAr: 'صيدلية',
  villageNameAr: 'مطوبس',
  addressText: null,
  phone: null,
  verification: 'UNVERIFIED' as const,
  latitude: null,
  longitude: null,
  hours: null,
};

const directory = (places: unknown[]) =>
  mockFetch(() => ({ body: { bySpecialty: { باطنة: places }, verified: places.length, unverified: 0 } }));
const place = (listing: unknown) =>
  mockFetch((url) =>
    url.includes('/booking') ? { body: { linked: false, services: [] } } : { body: { bySpecialty: { باطنة: [listing] } } },
  );

describe('handing a place to someone else', () => {
  it('gives every card a WhatsApp share with the place and its absolute page link', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    directory([withPoint]);
    render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    const share = screen.getByRole('link', { name: 'شارك' });
    const href = share.getAttribute('href') ?? '';
    expect(href.startsWith('https://wa.me/?text=')).toBe(true);
    const text = decodeURIComponent(href.replace('https://wa.me/?text=', ''));
    expect(text).toContain('عيادة النور - مطوبس');
    expect(text).toContain('/directory/place/l1');
    expect(share).toHaveAttribute('target', '_blank');
  });

  it('puts the real times on the card, straight into booking', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    directory([withPoint]);
    render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    const times = screen.getAllByRole('link', { name: /١٠:٠٠|١١:٣٠/ });
    expect(times.length).toBeGreaterThan(0);
    expect(times[0]).toHaveAttribute('href', '/book?service=sv1&mode=DIRECT');
  });

  it('opens the map from the card in one tap', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    directory([withPoint]);
    render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    const map = screen.getByRole('link', { name: 'الخريطة' });
    expect(map.getAttribute('href')).toContain('google.com/maps/search');
    expect(decodeURIComponent(map.getAttribute('href') ?? '')).toContain('عيادة النور مطوبس');
  });
});

describe('the place page keeps both buttons next to the phone', () => {
  it('sends directions to the exact point when the place has coordinates', async () => {
    place(withPoint);
    render(await placePage('l1'));

    const directions = screen.getByRole('link', { name: 'الاتجاهات' });
    expect(decodeURIComponent(directions.getAttribute('href') ?? '')).toContain('31.2456,30.5234');
    expect(screen.getByRole('link', { name: 'شارك على واتساب' }).getAttribute('href')).toContain('wa.me/?text=');
  });

  it('searches the name and village instead of inventing a point', async () => {
    place(noPoint);
    render(await placePage('l2'));

    const directions = screen.getByRole('link', { name: 'الاتجاهات' });
    const href = decodeURIComponent(directions.getAttribute('href') ?? '');
    expect(href).toContain('google.com/maps/search');
    expect(href).toContain('صيدلية الشفا');
    expect(href).toContain('مطوبس');
  });
});
