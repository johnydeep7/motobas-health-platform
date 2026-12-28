import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import ClinicPage, { generateMetadata as clinicMetadata } from '../../app/clinic/page';
import ClinicByIdPage, { generateMetadata as clinicByIdMetadata } from '../../app/clinic/[id]/page';
import PlacePage, { generateMetadata as placeMetadata } from '../../app/directory/place/page';
import DirectoryPage, { generateMetadata as directoryMetadata } from '../../app/directory/page';
import HomePage, { generateMetadata as homeMetadata } from '../../app/page';
import { metadata as searchMetadata } from '../../app/search/page';
import robots from '../../app/robots';
import sitemap from '../../app/sitemap';
import RegisterClinicLayout, { metadata as registerClinicMetadata } from '../../app/register-clinic/layout';
import { generateMetadata as trustMetadata } from '../../app/trust/page';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const SITE = 'https://motobas-web.onrender.com';

const clinic = {
  id: 'b1',
  name: 'الفرع الرئيسي',
  addressLine: 'شارع الجمهورية',
  phone: '01004419520',
  directions: null,
  latitude: 31.2456,
  longitude: 30.5234,
  photoUrls: [],
  village: { nameAr: 'مطوبس', district: { nameAr: 'مطوبس', governorate: { nameAr: 'كفر الشيخ' } } },
  organization: {
    id: 'o1',
    name: 'عيادة النور',
    type: 'CLINIC',
    description: 'عيادة باطنة وأطفال بفريق من ثلاثة أطباء ومعمل تحاليل داخل العيادة.',
    logoUrl: null,
    verifiedAt: '2026-12-01T00:00:00Z',
  },
  hours: [{ weekday: 0, opensAt: '10:00', closesAt: '14:00' }],
  doctors: [],
  services: [
    {
      id: 's1',
      bookingMode: 'DIRECT',
      durationMinutes: 30,
      price: 150,
      currency: 'EGP',
      nextSlotAt: null,
      onlinePaymentAvailable: false,
      medicalService: { nameAr: 'كشف باطنة', category: 'CONSULTATION', description: null },
      doctor: null,
    },
  ],
  facility: {
    shape: 'SERVICES',
    photos: [],
    items: [{ id: 'i1', nameAr: 'جهاز قياس ضغط', description: null, categoryAr: null, price: 250, currency: 'EGP', isAvailable: true }],
    offers: [],
    publishedHours: [],
    hasPublishedSchedule: false,
  },
};

const listing = {
  id: 'l1',
  kind: 'PHARMACY',
  nameAr: 'صيدلية الشفا',
  specialtyAr: 'صيدلية',
  villageNameAr: 'مطوبس',
  addressText: 'شارع الجمهورية',
  phone: '01004419520',
  latitude: 31.2456,
  longitude: 30.5234,
  verification: 'VERIFIED' as const,
  hours: null,
};

const listingFetch = (url: string) =>
  url.includes('/booking')
    ? { body: { linked: false, services: [] } }
    : { body: { bySpecialty: { صيدلية: [listing] }, verified: 1, unverified: 0 } };

const jsonLd = (): Record<string, any> => {
  const tag = document.querySelector('script[type="application/ld+json"]');
  expect(tag).not.toBeNull();
  return JSON.parse(tag?.textContent ?? '{}') as Record<string, any>;
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('a facility page is complete before JavaScript runs', () => {
  it('serves the name, address, phone and price in the HTML the server sends', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    mockFetch(() => ({ body: clinic }));
    render(await ClinicPage({ searchParams: Promise.resolve({ id: 'b1' }) }));

    expect(screen.getByRole('heading', { name: 'عيادة النور' })).toBeInTheDocument();
    expect(screen.getAllByText(/شارع الجمهورية/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/0100 441 9520/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/كشف باطنة/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/جهاز قياس ضغط/).length).toBeGreaterThan(0);
  });

  it('ships structured data with the place type, the map point and the prices', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    mockFetch(() => ({ body: clinic }));
    render(await ClinicPage({ searchParams: Promise.resolve({ id: 'b1' }) }));

    const ld = jsonLd();
    expect(ld['@type']).toBe('MedicalClinic');
    expect(ld.name).toBe('عيادة النور');
    expect(ld.url).toBe(`${SITE}/clinic/b1`);
    expect(ld.geo.latitude).toBe(31.2456);
    expect(ld.hasOfferCatalog.itemListElement).toHaveLength(2);
  });

  it('sets the canonical link and the share card for the facility page', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    mockFetch(() => ({ body: clinic }));
    const meta = await clinicMetadata({ searchParams: Promise.resolve({ id: 'b1' }) });
    expect(meta.alternates?.canonical).toBe(`${SITE}/clinic/b1`);
    expect(meta.openGraph?.url).toBe(`${SITE}/clinic/b1`);
    expect(meta.robots).toEqual({ index: true, follow: true });
  });

  it('canonicalises the old ?id= link to the clean page, and the clean page to itself', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    mockFetch(() => ({ body: clinic }));
    const byId = await clinicByIdMetadata({ params: Promise.resolve({ id: 'b1' }) });
    expect(byId.alternates?.canonical).toBe(`${SITE}/clinic/b1`);
    render(await ClinicByIdPage({ params: Promise.resolve({ id: 'b1' }) }));
    expect(screen.getByRole('heading', { name: 'عيادة النور' })).toBeInTheDocument();
  });

  it('never lets an unpublished place be indexed', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    mockFetch(() => ({ status: 404, body: {} }));
    const meta = await clinicMetadata({ searchParams: Promise.resolve({ id: 'gone' }) });
    expect(meta.robots).toEqual({ index: false, follow: true });
  });
});

describe('a directory place page is complete before JavaScript runs', () => {
  it('serves the place and its structured data', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    mockFetch(listingFetch);
    render(await PlacePage({ searchParams: Promise.resolve({ id: 'l1' }) }));

    expect(screen.getByRole('heading', { name: 'صيدلية الشفا' })).toBeInTheDocument();
    const ld = jsonLd();
    expect(ld['@type']).toBe('Pharmacy');
    expect(ld.address.addressLocality).toBe('مطوبس');
    expect(ld.url).toBe(`${SITE}/directory/place/l1`);
  });

  it('titles a place whose speciality nobody has set by its own name and village, not by the label', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    // The API says "not set" by handing back «تخصص غير محدد»; that is a note to the panel, not a speciality, and it
    // must not appear in the title Google prints next to a real clinic's name.
    const unset = { ...listing, specialtyAr: 'تخصص غير محدد', needsSpecialty: true };
    mockFetch((url) =>
      url.includes('/booking')
        ? { body: { linked: false, services: [] } }
        : { body: { bySpecialty: {}, unsorted: [unset], verified: 1, unverified: 0 } },
    );
    const meta = await placeMetadata({ searchParams: Promise.resolve({ id: 'l1' }) });
    const title = String(meta.title);
    expect(title).not.toContain('غير محدد');
    expect(title).toContain('صيدلية الشفا');
    expect(title).toContain('مطوبس');
    expect(String(meta.description)).not.toContain('غير محدد');
  });

  it('canonicalises to the place page itself', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    mockFetch(listingFetch);
    const meta = await placeMetadata({ searchParams: Promise.resolve({ id: 'l1' }) });
    expect(meta.alternates?.canonical).toBe(`${SITE}/directory/place/l1`);
    expect(meta.robots).toEqual({ index: true, follow: true });
  });
});

describe('the home page and the directory are indexable', () => {
  it('gives the home page its own title, canonical and site structured data', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    const meta = homeMetadata();
    expect(meta.alternates?.canonical).toBe(`${SITE}/`);
    expect(meta.robots).toEqual({ index: true, follow: true });

    mockFetch(() => ({ body: { bySpecialty: {} } }));
    render(await HomePage());
    const ld = jsonLd();
    expect(ld['@graph'][0]['@type']).toBe('WebSite');
    expect(ld['@graph'][0].url).toBe(`${SITE}/`);
  });

  it('canonicalises the directory and lists its places as one list', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch(() => ({ body: { bySpecialty: { صيدلية: [listing] }, verified: 1, unverified: 0 } }));
    const meta = await directoryMetadata();
    expect(meta.alternates?.canonical).toBe(`${SITE}/directory`);
    expect(meta.robots).toEqual({ index: true, follow: true });

    render(await DirectoryPage({ searchParams: Promise.resolve({}) }));
    const ld = jsonLd();
    expect(ld['@type']).toBe('ItemList');
    expect(ld.itemListElement[0].url).toBe(`${SITE}/directory/place/l1`);
  });

  it('keeps the directory out of search engines while it is switched off', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'false');
    const meta = await directoryMetadata();
    expect(meta.robots).toEqual({ index: false, follow: false });
  });
});

describe('the home page and the directory say what each of them is', () => {
  it('gives the two pages a title each instead of the same one', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    const home = homeMetadata();
    const directory = await directoryMetadata();
    const homeTitle = String((home.title as { absolute: string }).absolute);
    const directoryTitle = String(directory.title);
    expect(directoryTitle).toBe('دليل الأماكن الطبية في مطوبس وقراها');
    expect(directoryTitle).not.toBe(homeTitle);
  });
});

describe('the search results page', () => {
  it('keeps itself out of search engines and still lets a crawler follow its links', () => {
    // What the page holds is whatever the visitor typed: two searches are two different pages with one address.
    expect(searchMetadata.robots).toEqual({ index: false, follow: true });
  });

  it('is not in the sitemap', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    mockFetch(() => ({ body: {} }));
    expect((await sitemap()).map((e) => e.url)).not.toContain(`${SITE}/search`);
  });
});

describe('the two pages that had no canonical of their own', () => {
  it('gives the clinic sign-up page its own title, description and canonical', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    expect(registerClinicMetadata.alternates?.canonical).toBe(`${SITE}/register-clinic`);
    expect(String(registerClinicMetadata.description)).toContain('سجّل');
    // It used to inherit the site's own description, which is what made it and /trust read the same in a result.
    expect(String(registerClinicMetadata.description)).not.toContain('ابحث عن الأطباء والعيادات');
    // The layout only exists to carry that head; it wraps the page and changes nothing else.
    expect(RegisterClinicLayout({ children: null })).toBeNull();
  });

  it('gives the trust page a description and a canonical beside its title', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    mockFetch(() => ({ body: { texts: {} } }));
    const meta = await trustMetadata();
    expect(meta.alternates?.canonical).toBe(`${SITE}/trust`);
    expect(String(meta.description)).toContain('مطوبس');
  });
});

describe('robots and the sitemap', () => {
  it('points crawlers at the sitemap and keeps only private screens out', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    const out = robots();
    expect(out.sitemap).toBe(`${SITE}/sitemap.xml`);
    const rules = Array.isArray(out.rules) ? out.rules[0] : out.rules;
    expect(rules.disallow).toEqual(['/admin', '/staff', '/provider', '/manage-booking', '/my-record', '/book', '/api', '/healthz']);
    expect(rules.allow).toBe('/');
  });

  it('lists a facility page and a directory place at their own addresses', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch((url) =>
      url.endsWith('/directory/places')
        ? { body: { items: [{ id: 'b1', updatedAt: '2026-12-07T00:00:00Z' }] } }
        : { body: { bySpecialty: { صيدلية: [listing] } } },
    );
    const entries = await sitemap();
    const byUrl = new Map(entries.map((e) => [e.url, e]));
    expect(byUrl.get(`${SITE}/clinic/b1`)?.lastModified).toBeInstanceOf(Date);
    expect(byUrl.get(`${SITE}/directory/place/l1`)?.changeFrequency).toBe('monthly');
  });

  it('lists a doctor page, which was reachable from a clinic but never in the sitemap', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'false');
    mockFetch((url) => (url.endsWith('/directory/doctor-pages') ? { body: { items: [{ id: 'd1' }] } } : { body: {} }));
    const entries = await sitemap();
    expect(entries.map((e) => e.url)).toContain(`${SITE}/doctor/d1`);
  });

  it('lists a place whose speciality nobody has set, the same one the directory page draws', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    // The API answers a place with no speciality under `unsorted` rather than under a heading, and the directory page
    // draws those too. A sitemap that read only the headings left such a place out, and its own page 404'd.
    const unsortedPlace = { ...listing, id: 'l2', nameAr: 'عيادة بلا تخصص', specialtyAr: 'تخصص غير محدد' };
    mockFetch((url) =>
      url.includes('/booking')
        ? { body: { linked: false, services: [] } }
        : url.endsWith('/directory/places')
          ? { body: { items: [] } }
          : { body: { bySpecialty: { صيدلية: [listing] }, unsorted: [unsortedPlace], verified: 2, unverified: 0 } },
    );

    const entries = await sitemap();
    const listed = entries.map((e) => e.url);
    expect(listed).toContain(`${SITE}/directory/place/l1`);
    expect(listed).toContain(`${SITE}/directory/place/l2`);

    render(await PlacePage({ searchParams: Promise.resolve({ id: 'l2' }) }));
    expect(screen.getByRole('heading', { name: 'عيادة بلا تخصص' })).toBeInTheDocument();
  });
});
