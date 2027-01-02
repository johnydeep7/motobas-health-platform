import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import SearchPage from '../../app/search/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const place = {
  id: 'l1',
  kind: 'PHARMACY',
  nameAr: 'صيدلية النور',
  specialtyAr: 'صيدلية',
  villageNameAr: 'مطوبس',
  addressText: 'شارع الجمهورية',
  phone: '01004419520',
  openNow: 'OPEN' as const,
  verification: 'VERIFIED' as const,
};

/** The search page asks for bookable services and, when someone searched, for places with the same words. */
const api = (listings: unknown[]) =>
  mockFetch((url) => {
    if (url.includes('/directory/villages')) return { body: { items: [] } };
    if (url.includes('/directory/services')) return { body: { items: [] } };
    if (url.includes('/directory/listings')) return { body: { bySpecialty: { صيدلية: listings }, count: listings.length } };
    return undefined;
  });

afterEach(() => {
  vi.unstubAllEnvs();
  localStorage.clear();
});

describe('search finds the directory places, not only bookable services', () => {
  it('shows the places that match the words with call, WhatsApp and map, and counts the search', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const { calls } = api([place]);
    render(await SearchPage({ searchParams: Promise.resolve({ q: 'صيدلية' }) }));

    expect(screen.getByText('أماكن في الدليل')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'صيدلية النور' })).toHaveAttribute('href', '/directory/place/l1');
    expect(screen.getByRole('link', { name: 'اتصال' })).toHaveAttribute('href', 'tel:+201004419520');
    expect(screen.getByRole('link', { name: 'واتساب' })).toHaveAttribute('href', 'https://wa.me/201004419520');
    expect(screen.getByRole('link', { name: 'الخريطة' })).toHaveAttribute('href', expect.stringContaining('google.com/maps'));
    expect(screen.getByText('مفتوح الآن')).toBeInTheDocument();
    // The words are counted once, and the place request carried the same words.
    await waitFor(() => expect(calls.some((c) => c.url.includes('/directory/listings?q='))).toBe(true));
    const search = calls.find((c) => c.url.includes('/analytics/track') && JSON.parse(String(c.init?.body)).type === 'SEARCH');
    expect(JSON.parse(String(search?.init?.body)).detail).toBe('صيدلية');
  });

  it('does not ask the directory for places when nobody searched', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const { calls } = api([]);
    render(await SearchPage({ searchParams: Promise.resolve({}) }));
    expect(calls.some((c) => c.url.includes('/directory/listings'))).toBe(false);
  });

  it('says there is nothing, and offers the directory, when both lists are empty', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    api([]);
    render(await SearchPage({ searchParams: Promise.resolve({ q: 'مستشفى' }) }));
    expect(screen.getByText('لا توجد نتائج لهذا البحث')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'اعرض دليل الأماكن' })).toHaveAttribute('href', '/directory');
  });
});

/** A bookable service row: what the search lists above the places, and what the pharmacy duplicated. */
const service = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  bookingMode: 'DIRECT',
  medicalService: { nameAr: 'كشف أطفال', category: 'CONSULTATION', description: null },
  price: 150,
  currency: 'EGP',
  branch: {
    id: 'br1',
    name: 'الفرع الرئيسي',
    addressLine: 'شارع الجمهورية',
    phone: '01004419520',
    organizationId: 'o1',
    village: { nameAr: 'مطوبس', district: { nameAr: 'مطوبس' } },
    organization: { name: 'عيادة النور', type: 'CLINIC' },
  },
  doctor: null,
  ...over,
});

describe('search, a «تواصل فقط» service and a branch that repeats its clinic', () => {
  it('leaves the contact-only service to the place card, and names the branch only when it differs', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch((url) => {
      if (url.includes('/directory/villages')) return { body: { items: [] } };
      if (url.includes('/directory/services'))
        return {
          body: {
            items: [
              // The default service every place gets when it joins the directory: not a bookable result, and the row
              // that made the pharmacy appear twice.
              service({
                id: 's0',
                bookingMode: 'CONTACT_ONLY',
                medicalService: { nameAr: 'طلب من الصيدلية', category: 'OTHER', description: null },
              }),
              // A single-branch clinic: the card read «عيادة النور · عيادة النور».
              service({ id: 's2', branch: { ...service().branch, name: 'عيادة النور' } }),
            ],
          },
        };
      if (url.includes('/directory/listings')) return { body: { bySpecialty: { صيدلية: [place] }, count: 1 } };
      return undefined;
    });
    render(await SearchPage({ searchParams: Promise.resolve({ q: 'صيدلية' }) }));

    expect(screen.queryByText('طلب من الصيدلية')).toBeNull();
    const card = screen.getByText('كشف أطفال').closest('article') as HTMLElement;
    expect(card).not.toBeNull();
    expect(card.textContent?.match(/عيادة النور/g) ?? []).toHaveLength(1);
  });
});
