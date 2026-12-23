import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DirectoryPage from '../../app/directory/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const place = (id: string, nameAr: string, specialtyAr: string, openNow: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null) => ({
  id,
  kind: 'PHARMACY',
  nameAr,
  specialtyAr,
  villageNameAr: 'مطوبس',
  addressText: null,
  phone: '01004419520',
  verification: 'VERIFIED' as const,
  openNow,
  hours: null,
});

const listings = (items: unknown[]) =>
  mockFetch((url) =>
    url.includes('/directory/listings') ? { body: { bySpecialty: { صيدلية: items }, verified: items.length, unverified: 0 } } : undefined,
  );

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('«مفتوح الآن» in the directory', () => {
  it('marks each place from its stored hours, and never guesses', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    listings([
      place('a', 'صيدلية النور', 'صيدلية', 'OPEN'),
      place('b', 'صيدلية الشفا', 'صيدلية', 'CLOSED'),
      place('c', 'صيدلية الرحمة', 'صيدلية', 'UNKNOWN'),
      place('d', 'صيدلية المستقبل', 'صيدلية', null),
    ]);
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    // One badge per place, each carrying the state it was computed from.
    expect(container.querySelectorAll('[data-open-now="OPEN"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-open-now="CLOSED"]')).toHaveLength(1);
    expect(container.querySelectorAll('[data-open-now="UNKNOWN"]')).toHaveLength(1);
    expect(screen.getByText('مغلق الآن')).toBeInTheDocument();
    expect(screen.getByText('المواعيد غير معروفة اليوم')).toBeInTheDocument();
    // A place with no published hours shows no status at all rather than a made-up one.
    expect(container.querySelectorAll('[data-dir-card]')).toHaveLength(4);
    expect(container.querySelectorAll('[data-open-now]')).toHaveLength(3);
  });

  it('filters down to the open places, and the filter starts on when the link says so', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    listings([place('a', 'صيدلية النور', 'صيدلية', 'OPEN'), place('b', 'صيدلية الشفا', 'صيدلية', 'CLOSED')]);
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({ open: '1' }) }));

    const cards = () => Array.from(container.querySelectorAll<HTMLElement>('[data-dir-card]'));
    // The link asked for open places only, so the closed one is not drawn at all.
    await waitFor(() => expect(cards().map((c) => c.dataset.dirId)).toEqual(['a']));

    fireEvent.click(screen.getByRole('button', { name: /مفتوح الآن/ }));
    await waitFor(() =>
      expect(
        cards()
          .map((c) => c.dataset.dirId)
          .sort(),
      ).toEqual(['a', 'b']),
    );
  });
});
