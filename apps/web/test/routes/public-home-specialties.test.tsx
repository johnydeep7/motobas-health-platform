import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import HomePage from '../../app/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

/**
 * The sections on the home page.
 *
 * The grid is the whole taxonomy, not the busy part: a patient looking for «علاج طبيعي» has to find it on a day when
 * nobody practises it here yet, and that tile carries no number at all. «٠» reads as a closed door, and the section is
 * still a section. The count is drawn under the name, in Arabic-Indic digits, at the size the app draws it.
 */
const specialities = [
  { key: 'dental', nameAr: 'أسنان', count: 23, kind: 'SPECIALITY', href: '/directory?group=dental' },
  { key: 'children', nameAr: 'أطفال', count: 7, kind: 'SPECIALITY', href: '/directory?group=children' },
  { key: 'physio', nameAr: 'علاج طبيعي', count: 0, kind: 'SPECIALITY', href: '/directory?group=physio' },
  { key: 'optics', nameAr: 'نظارات وبصريات', count: 5, kind: 'PLACE_TYPE', href: '/directory?group=optics' },
];

const base = {
  settings: {
    greetingAr: 'كن حامدا فقد سمع الله لمن حمده',
    headlineAr: 'من البيت للعيادة على ميعاد',
    sublineAr: 'وقتك محفوظ ودورك معروف',
    searchPlaceholderAr: 'أسنان، معمل تحاليل، صيدلية',
    quickChips: [],
    sections: [{ key: 'specialties', enabled: true, limit: 0 }],
    trustLineAr: 'الأرقام محسوبة من بيانات الدليل.',
    rankingNoteAr: 'المواضع المدفوعة تُعلَّم بكلمة «إعلان» أو «مميز».',
  },
  stats: {
    places: 119,
    villages: 26,
    phones: 60,
    publishedHours: 25,
    bookableClinics: 1,
    bookingsThisMonth: null,
    minBookings: 5,
    tiles: [],
  },
  specialities,
  openNow: { mode: 'NONE', publishedHours: 0, items: [] },
  slots: { mode: 'NONE', horizonHours: 72, today: false, items: [] },
  offers: [],
  faqs: [{ q: 'هل يلزم حساب للحجز؟', a: 'لا.' }],
};

const home = (body: unknown) => mockFetch((url) => (url.includes('/public/homepage') ? { body } : undefined));

describe('the sections on the home page', () => {
  it('draws every section the town has, with its count under the name', async () => {
    home(base);
    const { container } = render(await HomePage());

    expect(screen.getByRole('heading', { level: 2, name: 'التخصصات' })).toBeInTheDocument();
    for (const speciality of specialities) {
      expect(container.querySelector(`[data-specialty-tile="${speciality.key}"]`)).toHaveAttribute('href', speciality.href);
    }
    // Arabic-Indic digits, and the place word after the number.
    expect(container.querySelector('[data-specialty-tile="dental"]')?.textContent).toContain('٢٣');
  });

  it('keeps a section with nothing in it, and prints no number for it', async () => {
    home(base);
    const { container } = render(await HomePage());

    const empty = container.querySelector('[data-specialty-tile="physio"]') as HTMLElement;
    expect(empty).toHaveAttribute('href', '/directory?group=physio');
    // Never «٠», which reads as a closed door, and never a blank: it says «مفيش دلوقتي» in the count's own small type.
    expect(empty.textContent).not.toContain('٠');
    expect(empty.textContent).toContain('مفيش دلوقتي');
  });

  it('draws a mark on every tile, and a quieter one where the section is empty', async () => {
    home(base);
    const { container } = render(await HomePage());

    for (const speciality of specialities) {
      const tile = container.querySelector(`[data-specialty-tile="${speciality.key}"]`) as HTMLElement;
      expect(tile.querySelector(`[data-specialty-icon="${speciality.key}"]`), speciality.key).not.toBeNull();
    }
    // The mark carries the recognition, so it is on the empty tile too, in the muted grey: the sections that have places
    // today keep the teal and the eye lands on them first.
    expect(container.querySelector('[data-specialty-tile="physio"] .specialty-icon')).toHaveClass('is-quiet');
    expect(container.querySelector('[data-specialty-tile="dental"] .specialty-icon')).not.toHaveClass('is-quiet');
  });

  it('opens with the greeting the owner chose for the app, word for word', async () => {
    home(base);
    render(await HomePage());
    expect(screen.getByText('كن حامدا فقد سمع الله لمن حمده')).toBeInTheDocument();
  });

  it('drops the greeting line when he clears it, rather than leaving an empty line', async () => {
    home({ ...base, settings: { ...base.settings, greetingAr: '' } });
    render(await HomePage());
    expect(screen.queryByText('كن حامدا فقد سمع الله لمن حمده')).not.toBeInTheDocument();
  });
});
