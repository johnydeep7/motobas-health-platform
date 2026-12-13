import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render } from '@testing-library/react';
import DirectoryPage from '../../app/directory/page';
import { mockFetch, urls } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const place = (id: string, nameAr: string, specialtyAr: string, group?: { key: string; nameAr: string }) => ({
  id, kind: 'CLINIC', nameAr, specialtyAr, villageNameAr: 'مطوبس', addressText: null, phone: '01004419520',
  verification: 'VERIFIED' as const, openNow: null, hours: null,
  ...(group ? { specialtyGroupKey: group.key, specialtyGroupNameAr: group.nameAr } : {}),
});

const index = [
  { key: 'children', nameAr: 'أطفال', count: 2 },
  { key: 'dental', nameAr: 'أسنان', count: 1 },
];

/**
 * The API as this page sees it: the index, and the listings, which the group parameter narrows exactly as the API does.
 */
function api(opts: { items: ReturnType<typeof place>[]; switches?: Record<string, boolean>; emptyGroup?: boolean }) {
  return mockFetch((url) => {
    if (url.includes('/directory/specialties')) return { body: { enabled: opts.switches?.SPECIALTY_BROWSE === true, items: opts.switches?.SPECIALTY_BROWSE ? index : [] } };
    if (url.includes('/directory/listings')) {
      if (opts.emptyGroup && url.includes('group=dental')) return { body: { bySpecialty: {}, count: 0, verified: 0, unverified: 0, groups: [] } };
      const group = url.includes('group=children') ? 'أطفال' : null;
      const items = group ? opts.items.filter((p) => p.specialtyGroupNameAr === group) : opts.items;
      const bySpecialty: Record<string, typeof items> = {};
      for (const p of items) (bySpecialty[p.specialtyGroupNameAr ?? p.specialtyAr] ??= []).push(p);
      return { body: { bySpecialty, count: items.length, verified: items.length, unverified: 0, ...(opts.switches?.SPECIALTY_BROWSE ? { groups: index.filter((g) => g.key !== 'dental' || !opts.emptyGroup) } : {}) } };
    }
    if (url.includes('/public/features')) return { body: { switches: opts.switches ?? {} } };
    return undefined;
  });
}

const places = [
  place('a', 'عيادة النور', 'أطفال', { key: 'children', nameAr: 'أطفال' }),
  place('b', 'عيادة الشفا', 'أطفال وحديثي الولادة', { key: 'children', nameAr: 'أطفال' }),
  place('c', 'عيادة الأسنان', 'أسنان', { key: 'dental', nameAr: 'أسنان' }),
];

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('the speciality layer on the directory', () => {
  it('is invisible while the switch is off, and the page asks for nothing extra', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const net = api({ items: places, switches: { SPECIALTY_BROWSE: false } });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    expect(container.querySelector('[data-specialty-index]')).toBeNull();
    // The old sections, one per label the place wrote, exactly as before the layer existed.
    expect([...container.querySelectorAll('[data-dir-group] > .section-heading h2')].map((h) => h.textContent)).toEqual(['أطفال', 'أطفال وحديثي الولادة', 'أسنان']);
    expect(urls(net.calls).some((u) => u.includes('/directory/specialties'))).toBe(false);
  });

  it('groups the labels that mean the same speciality under one heading, in the order the API gives', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    api({ items: places, switches: { SPECIALTY_BROWSE: true } });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    // One heading per speciality, not per label, and the index above the results says how many each holds.
    expect([...container.querySelectorAll('[data-dir-group] > .section-heading h2')].map((h) => h.textContent)).toEqual(['أطفال', 'أسنان']);
    const links = [...container.querySelectorAll('[data-specialty-link]')];
    expect(links.map((a) => a.getAttribute('data-specialty-link'))).toEqual(['all', 'children', 'dental']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/directory', '/directory?group=children', '/directory?group=dental']);
    expect(container.querySelector('[data-specialty-link="children"]')?.textContent).toContain('2');
  });

  it('asks the API for one speciality when the address names it, and says which one is showing', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const net = api({ items: places, switches: { SPECIALTY_BROWSE: true } });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({ group: 'children' }) }));

    expect(urls(net.calls).some((u) => u.includes('/directory/listings?group=children'))).toBe(true);
    expect([...container.querySelectorAll('[data-dir-group] > .section-heading h2')].map((h) => h.textContent)).toEqual(['أطفال']);
    expect(container.querySelector('[data-specialty-active]')?.textContent).toContain('أطفال');
    expect(container.querySelector('[data-dir-summary]')?.textContent).toContain('أطفال ·');
    // The index is the only place a speciality is picked: the filter row inside the panel does not repeat it.
    expect([...container.querySelectorAll('.dir-filter-label')].filter((h) => h.textContent === 'التخصص')).toHaveLength(1);
    // Nor is the place type: «صيدليات» and «معامل التحاليل» are specialities in the index, so the panel drops its own
    // «نوع المكان» row rather than offering the same choice again under a second name.
    expect([...container.querySelectorAll('.dir-filter-label')].map((h) => h.textContent)).not.toContain('نوع المكان');
    expect(container.querySelector('[data-specialty-link="children"]')?.getAttribute('aria-current')).toBe('page');
  });

  it('ignores a group in the address while the switch is off, so the old page is the page', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const net = api({ items: places, switches: { SPECIALTY_BROWSE: false } });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({ group: 'children' }) }));

    expect(urls(net.calls).some((u) => u.includes('group=children'))).toBe(false);
    expect(container.querySelectorAll('[data-dir-group]')).toHaveLength(3);
    expect(container.querySelector('[data-specialty-index]')).toBeNull();
  });

  it('folds a long index behind «المزيد» and keeps every speciality in the page', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const many = Array.from({ length: 20 }, (_, i) => ({ key: `k${i}`, nameAr: `تخصص ${i}`, count: 1 }));
    mockFetch((url) => {
      if (url.includes('/directory/specialties')) return { body: { enabled: true, items: many } };
      if (url.includes('/directory/listings')) return { body: { bySpecialty: { 'أسنان': [places[2]] }, count: 1, verified: 1, unverified: 0, groups: many } };
      if (url.includes('/public/features')) return { body: { switches: { SPECIALTY_BROWSE: true } } };
      return undefined;
    });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    const row = container.querySelector('[data-specialty-index] .dir-filter-row')!;
    // Folded: the tail is closed, so the reader sees the first thirteen chips and a way to the rest.
    expect(row.querySelector('.dir-chip-tail')?.classList.contains('is-open')).toBe(false);
    expect(row.querySelector('[data-chips-more]')?.getAttribute('aria-expanded')).toBe('false');
    // Nothing is dropped from the page: every speciality is still a link a crawler or a keyboard reaches.
    expect([...container.querySelectorAll('[data-specialty-link]')]).toHaveLength(21);

    fireEvent.click(row.querySelector('[data-chips-more]')!);
    expect(row.querySelector('.dir-chip-tail')?.classList.contains('is-open')).toBe(true);
  });

  it('folds the index earlier on a phone, so the specialities stay on screen', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const many = Array.from({ length: 20 }, (_, i) => ({ key: `k${i}`, nameAr: `تخصص ${i}`, count: 1 }));
    mockFetch((url) => {
      if (url.includes('/directory/specialties')) return { body: { enabled: true, items: many } };
      if (url.includes('/directory/listings')) return { body: { bySpecialty: { 'أسنان': [places[2]] }, count: 1, verified: 1, unverified: 0, groups: many } };
      if (url.includes('/public/features')) return { body: { switches: { SPECIALTY_BROWSE: true } } };
      return undefined;
    });
    // A phone: the row shows six chips and «المزيد» holds the other fifteen.
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('700px'), media: query, onchange: null,
      addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false,
    }));
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    const row = container.querySelector('[data-specialty-index] .dir-filter-row')!;
    const visible = [...row.querySelectorAll('[data-specialty-link]')].filter((a) => !a.closest('.dir-chip-tail'));
    expect(visible).toHaveLength(6);
    expect(row.querySelector('[data-chips-more]')?.textContent).toContain('15');
    // Nothing is dropped: every speciality is still in the page, one tap away.
    expect(container.querySelectorAll('[data-specialty-link]')).toHaveLength(21);
  });

  it('says the speciality has nothing rather than pretending the directory is empty', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    api({ items: places, switches: { SPECIALTY_BROWSE: true }, emptyGroup: true });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({ group: 'dental' }) }));

    expect(container.querySelector('[data-specialty-empty]')).not.toBeNull();
    expect(container.textContent).not.toContain('الأماكن لسه بتتجهز');
  });
});
