import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import DirectoryPage from '../../app/directory/page';
import { mockFetch, urls } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const place = (id: string, nameAr: string, specialtyAr: string, group?: { key: string; nameAr: string }) => ({
  id,
  kind: 'CLINIC',
  nameAr,
  specialtyAr,
  villageNameAr: 'مطوبس',
  addressText: null,
  phone: '01004419520',
  verification: 'VERIFIED' as const,
  openNow: null,
  hours: null,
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
    if (url.includes('/directory/specialties'))
      return { body: { enabled: opts.switches?.SPECIALTY_BROWSE === true, items: opts.switches?.SPECIALTY_BROWSE ? index : [] } };
    if (url.includes('/directory/listings')) {
      if (opts.emptyGroup && url.includes('group=dental'))
        return { body: { bySpecialty: {}, count: 0, verified: 0, unverified: 0, groups: [] } };
      const group = url.includes('group=children') ? 'أطفال' : null;
      const items = group ? opts.items.filter((p) => p.specialtyGroupNameAr === group) : opts.items;
      const bySpecialty: Record<string, typeof items> = {};
      for (const p of items) (bySpecialty[p.specialtyGroupNameAr ?? p.specialtyAr] ??= []).push(p);
      return {
        body: {
          bySpecialty,
          count: items.length,
          verified: items.length,
          unverified: 0,
          ...(opts.switches?.SPECIALTY_BROWSE ? { groups: index.filter((g) => g.key !== 'dental' || !opts.emptyGroup) } : {}),
        },
      };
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

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('the speciality layer on the directory', () => {
  it('is invisible while the switch is off, and the page asks for nothing extra', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const net = api({ items: places, switches: { SPECIALTY_BROWSE: false } });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    expect(container.querySelector('[data-specialty-index]')).toBeNull();
    // The old sections, one per label the place wrote, exactly as before the layer existed.
    expect([...container.querySelectorAll('[data-dir-group] > .section-heading h2')].map((h) => h.textContent)).toEqual([
      'أطفال',
      'أطفال وحديثي الولادة',
      'أسنان',
    ]);
    expect(urls(net.calls).some((u) => u.includes('/directory/specialties'))).toBe(false);
  });

  it('groups the labels that mean the same speciality under one heading, in the order the API gives', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    api({ items: places, switches: { SPECIALTY_BROWSE: true } });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    // One heading per speciality, not per label, and the index above the results says how many each holds.
    expect([...container.querySelectorAll('[data-dir-group] > .section-heading h2')].map((h) => h.textContent)).toEqual(['أطفال', 'أسنان']);
    const links = [...container.querySelectorAll('[data-specialty-link]')];
    expect(links.map((a) => a.getAttribute('data-specialty-link'))).toEqual(['all', 'dental', 'children']);
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/directory', '/directory?group=dental', '/directory?group=children']);
    // The count is drawn in Arabic-Indic digits, like every other number on the site.
    expect(container.querySelector('[data-specialty-link="children"]')?.textContent).toContain('٢');
  });

  it('asks the API for one speciality when the address names it, and says which one is showing', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const net = api({ items: places, switches: { SPECIALTY_BROWSE: true } });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({ group: 'children' }) }));

    expect(urls(net.calls).some((u) => u.includes('/directory/listings?group=children'))).toBe(true);
    expect([...container.querySelectorAll('[data-dir-group] > .section-heading h2')].map((h) => h.textContent)).toEqual(['أطفال']);
    expect(container.querySelector('[data-specialty-active]')?.textContent).toContain('أطفال');
    expect(container.querySelector('[data-dir-summary]')?.textContent).toContain('أطفال ·');
    // The index is the only place a speciality is picked: the filter panel does not repeat it.
    expect(container.querySelectorAll('[data-specialty-index]')).toHaveLength(1);
    expect(container.querySelectorAll('.dir-filters [data-filter-picker="dir-specialty"]')).toHaveLength(0);
    // Nor is the place type: «صيدليات» and «معامل التحاليل» are in the index, so the panel drops its own picker rather
    // than offering the same choice again under a second name.
    expect(container.querySelectorAll('.dir-filters [data-filter-picker="dir-kind"]')).toHaveLength(0);
    expect(container.querySelector('[data-specialty-link="children"]')?.getAttribute('aria-current')).toBe('page');
  });

  it('keeps the speciality in the address when a filter changes, so a copied address lands on the same speciality', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    window.history.replaceState(null, '', '/directory');
    api({ items: places, switches: { SPECIALTY_BROWSE: true } });
    render(await DirectoryPage({ searchParams: Promise.resolve({ group: 'children' }) }));

    // The address still names the speciality once the page has settled.
    await waitFor(() => expect(window.location.search).toBe('?group=children'));

    // A filter rewrites the address, and the speciality the visitor arrived on stays in it: the page is «أطفال»
    // narrowed, not the whole directory with a search in it.
    fireEvent.change(screen.getByLabelText('ابحث في الأماكن'), { target: { value: 'عيادة' } });
    await waitFor(() => expect(window.location.search).toContain('q='));
    expect(window.location.search).toContain('group=children');
  });

  it('ignores a group in the address while the switch is off, so the old page is the page', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const net = api({ items: places, switches: { SPECIALTY_BROWSE: false } });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({ group: 'children' }) }));

    expect(urls(net.calls).some((u) => u.includes('group=children'))).toBe(false);
    expect(container.querySelectorAll('[data-dir-group]')).toHaveLength(3);
    expect(container.querySelector('[data-specialty-index]')).toBeNull();
  });

  it('shows every speciality with its count, and folds none of them away', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const many = Array.from({ length: 20 }, (_, i) => ({ key: `k${i}`, nameAr: `تخصص ${i}`, count: i + 1 }));
    mockFetch((url) => {
      if (url.includes('/directory/specialties')) return { body: { enabled: true, items: many } };
      if (url.includes('/directory/listings'))
        return { body: { bySpecialty: { أسنان: [places[2]] }, count: 1, verified: 1, unverified: 0, groups: many } };
      if (url.includes('/public/features')) return { body: { switches: { SPECIALTY_BROWSE: true } } };
      return undefined;
    });
    // A phone folds nothing either: the index is the same index at every width.
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('700px'),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }));
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    // All twenty, plus «كل التخصصات», are links on the page — no «المزيد», no hidden tail, nothing behind a tap.
    const links = [...container.querySelectorAll('[data-specialty-link]')];
    expect(links).toHaveLength(21);
    expect(container.querySelector('[data-chips-more]')).toBeNull();
    expect(container.querySelector('.dir-chip-tail')).toBeNull();
    expect(container.textContent).not.toContain('المزيد');
    // Every link carries its own count, so a visitor can see how much is behind it before tapping.
    for (const link of links.slice(1)) expect(link.querySelector('.n')?.textContent).not.toBe('');
  });

  it('files the specialities under human groups and the kinds of place under their own heading', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    const index = [
      { key: 'dental', nameAr: 'أسنان', count: 23 },
      { key: 'ortho', nameAr: 'عظام', count: 3 },
      { key: 'children', nameAr: 'أطفال', count: 7 },
      { key: 'family', nameAr: 'طب الأسرة', count: 22 },
      { key: 'ent', nameAr: 'أنف وأذن وحنجرة', count: 2 },
      { key: 'pharmacy', nameAr: 'صيدليات', count: 10 },
      { key: 'labs', nameAr: 'معامل التحاليل', count: 12 },
    ];
    mockFetch((url) => {
      if (url.includes('/directory/specialties')) return { body: { enabled: true, items: index } };
      if (url.includes('/directory/listings'))
        return { body: { bySpecialty: { أسنان: [places[2]] }, count: 1, verified: 1, unverified: 0, groups: index } };
      if (url.includes('/public/features')) return { body: { switches: { SPECIALTY_BROWSE: true } } };
      return undefined;
    });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({}) }));

    // A pharmacy and a lab are somewhere to go, not a speciality: they are filed apart, not mixed in with «أسنان».
    const blocks = [...container.querySelectorAll('[data-index-block]')];
    expect(blocks.map((b) => b.getAttribute('data-index-block'))).toEqual([
      'أسنان وعظام وجراحة',
      'باطنة وأطفال',
      'أنف وأذن وتخاطب وتأهيل',
      'أنواع الأماكن',
    ]);
    expect([...blocks[3].querySelectorAll('[data-specialty-link]')].map((a) => a.getAttribute('data-specialty-link'))).toEqual([
      'labs',
      'pharmacy',
    ]);
    // Inside a group the busiest comes first, so the thumb reaches the thing most people came for.
    expect([...blocks[1].querySelectorAll('[data-specialty-link]')].map((a) => a.getAttribute('data-specialty-link'))).toEqual([
      'family',
      'children',
    ]);
  });

  it('says the speciality has nothing rather than pretending the directory is empty', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    api({ items: places, switches: { SPECIALTY_BROWSE: true }, emptyGroup: true });
    const { container } = render(await DirectoryPage({ searchParams: Promise.resolve({ group: 'dental' }) }));

    expect(container.querySelector('[data-specialty-empty]')).not.toBeNull();
    expect(container.textContent).not.toContain('الأماكن قيد التجهيز');
  });
});
