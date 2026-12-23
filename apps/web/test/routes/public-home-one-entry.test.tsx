import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import HomePage from '../../app/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

/**
 * The first screen the owner approved: his line as the heading, one field under it, and the three quick words.
 *
 * The heading is the sentence he chose for the directory page. The city is not in it: it lives in the page's title and
 * description and in the line under the search box, which is where a search engine reads it anyway.
 */
const payload = (overrides: Record<string, unknown> = {}) => ({
  settings: {
    headlineAr: 'من البيت للعيادة على ميعاد',
    sublineAr: 'وقتك محفوظ ودورك معروف',
    searchPlaceholderAr: 'أسنان، معمل تحاليل، صيدلية',
    quickChips: [
      { label: 'مفتوح الآن', href: '#open-now' },
      { label: 'أشعة', href: '/search?q=أشعة' },
    ],
    sections: [
      { key: 'stats', enabled: true, limit: 3, minBookings: 5 },
      { key: 'specialties', enabled: true, limit: 12 },
    ],
    trustLineAr: 'الأرقام محسوبة من بيانات الدليل وقت فتح الصفحة.',
    rankingNoteAr: 'المواضع المدفوعة تُعلَّم بكلمة «إعلان» أو «مميز».',
  },
  stats: {
    places: 119,
    villages: 26,
    phones: 60,
    publishedHours: 25,
    bookableClinics: 3,
    bookingsThisMonth: null,
    minBookings: 5,
    tiles: [
      { key: 'places', labelAr: 'مكانًا في الدليل', value: 119 },
      { key: 'villages', labelAr: 'قرية ومنطقة', value: 26 },
    ],
  },
  specialities: [{ key: 'dental', nameAr: 'أسنان', count: 23, href: '/directory?group=dental' }],
  openNow: { mode: 'NONE', publishedHours: 0, items: [] },
  slots: { mode: 'NONE', horizonHours: 72, today: false, items: [] },
  offers: [],
  faqs: [{ q: 'هل يلزم حساب للحجز؟', a: 'لا.' }],
  ...overrides,
});

const home = (body: unknown = payload()) => mockFetch((url) => (url.includes('/public/homepage') ? { body } : undefined));

describe('the home page first screen', () => {
  it('shows the slogan as the one heading, and the promise as the line under it', async () => {
    home();
    render(await HomePage());

    const heading = screen.getByRole('heading', { level: 1 });
    expect(heading).toHaveTextContent('من البيت للعيادة على ميعاد');
    expect(heading).not.toHaveTextContent('مطوبس');
    // The city is still on the page, twice, outside the heading: the kicker and the line under the field.
    expect(screen.getByText('دليل مطوبس الطبي')).toBeInTheDocument();
    // The city is still on the page, under the field, where it belongs.
    expect(screen.getByText('مطوبس وقُراها')).toBeInTheDocument();
  });

  it('offers one field whose placeholder is an example, and sends it to the search page', async () => {
    home();
    render(await HomePage());

    const fields = screen.getAllByRole('searchbox');
    expect(fields).toHaveLength(1);
    expect(fields[0]).toHaveAttribute('placeholder', 'أسنان، معمل تحاليل، صيدلية');
    expect(screen.getByRole('search')).toHaveAttribute('action', '/search');
  });

  it('keeps the quick words the owner wrote, with their own links', async () => {
    home();
    render(await HomePage());

    expect(screen.getByRole('link', { name: 'مفتوح الآن' })).toHaveAttribute('href', '#open-now');
    expect(screen.getByRole('link', { name: 'أشعة' })).toHaveAttribute('href', '/search?q=أشعة');
  });

  it('renders the approved wording when the API cannot answer', async () => {
    mockFetch(() => ({ status: 500, body: {} }));
    render(await HomePage());

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('من البيت للعيادة على ميعاد');
    expect(screen.getByText('وقتك محفوظ ودورك معروف')).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toHaveAttribute('placeholder', 'أسنان، معمل تحاليل، صيدلية');
  });

  it('counts the numbers it shows and never prints a zero as news', async () => {
    home(
      payload({
        stats: {
          places: 0,
          villages: 0,
          phones: 0,
          publishedHours: 0,
          bookableClinics: 0,
          bookingsThisMonth: null,
          minBookings: 5,
          tiles: [],
        },
      }),
    );
    render(await HomePage());

    expect(screen.queryByText('مكانًا في الدليل')).not.toBeInTheDocument();
    expect(screen.queryByText('٠')).not.toBeInTheDocument();
  });

  it('draws the sections in the order the owner arranged them', async () => {
    home(
      payload({
        settings: {
          ...payload().settings,
          sections: [
            { key: 'specialties', enabled: true, limit: 12 },
            { key: 'stats', enabled: true, limit: 3, minBookings: 5 },
          ],
        },
      }),
    );
    render(await HomePage());

    const specialties = screen.getByRole('heading', { level: 2, name: 'التخصصات' });
    const stats = screen.getByText('مكانًا في الدليل');
    expect(specialties.compareDocumentPosition(stats) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('leaves a section out entirely when the owner switched it off', async () => {
    home(
      payload({
        settings: {
          ...payload().settings,
          sections: [{ key: 'stats', enabled: false, limit: 3 }],
        },
      }),
    );
    render(await HomePage());

    expect(screen.queryByText('مكانًا في الدليل')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 2, name: 'التخصصات' })).not.toBeInTheDocument();
  });
});
