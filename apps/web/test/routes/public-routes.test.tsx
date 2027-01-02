import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import HomePage from '../../app/page';
import SearchPage from '../../app/search/page';
import DirectoryPage from '../../app/directory/page';
import PlacePage from '../../app/directory/place/page';
import ClinicPage from '../../app/clinic/page';
import ProviderPage from '../../app/provider/page';
import RegisterClinicPage from '../../app/register-clinic/page';
import PrivacyPage from '../../app/privacy/page';
import TrustPage from '../../app/trust/page';
import NotFound from '../../app/not-found';
import RootLayout from '../../app/layout';
import robots from '../../app/robots';
import sitemap from '../../app/sitemap';
import { mockFetch } from '../helpers/fetch';

// Server-rendered pages run with the absolute internal API address; the browser build uses a relative
// one. Every request below is matched on its path, so the host does not matter to the assertions.
vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const listing = {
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
const service = {
  id: 's1',
  bookingMode: 'DIRECT',
  durationMinutes: 30,
  homeCollectionAvailable: false,
  preparationInstructions: null,
  onlinePaymentAvailable: false,
  price: 150,
  currency: 'EGP',
  priceVerifiedAt: '2026-12-10T00:00:00.000Z',
  nextSlotAt: null,
  medicalService: { nameAr: 'كشف باطنة', category: 'CONSULTATION', description: null },
  branch: {
    id: 'b1',
    name: 'الفرع الرئيسي',
    addressLine: 'شارع الجمهورية',
    phone: '01004419520',
    directions: null,
    organizationId: 'o1',
    latitude: null,
    longitude: null,
    photoUrls: [],
    hours: [{ weekday: 0, opensAt: '10:00', closesAt: '14:00' }],
    village: { nameAr: 'مطوبس', district: { nameAr: 'مطوبس' } },
    organization: { name: 'عيادة النور', type: 'CLINIC', description: null, logoUrl: null },
  },
  doctor: null,
};
const clinic = {
  id: 'b1',
  name: 'الفرع الرئيسي',
  addressLine: 'شارع الجمهورية',
  phone: '01004419520',
  directions: null,
  latitude: null,
  longitude: null,
  photoUrls: [],
  village: { nameAr: 'مطوبس', district: { nameAr: 'مطوبس', governorate: { nameAr: 'كفر الشيخ' } } },
  organization: { id: 'o1', name: 'عيادة النور', type: 'CLINIC', description: null, logoUrl: null, verifiedAt: '2026-12-01T00:00:00Z' },
  hours: [{ weekday: 0, opensAt: '10:00', closesAt: '14:00' }],
  doctors: [],
  services: [],
};

describe('home page', () => {
  it('opens on the owner’s own line with one field that searches', async () => {
    mockFetch(() => ({ body: { bySpecialty: {} } }));
    render(await HomePage());
    // The heading is his slogan, the line under it is the promise it makes, and the one field goes to the search page.
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('من البيت للعيادة على ميعاد');
    expect(screen.getByText('وقتك محفوظ ودورك معروف')).toBeInTheDocument();
    expect(screen.getByRole('searchbox')).toBeInTheDocument();
    expect(screen.getByRole('search')).toHaveAttribute('action', '/search');
  });
});

describe('search page', () => {
  it('lists the matching services and the village chips', async () => {
    mockFetch((url) => {
      if (url.includes('/directory/villages'))
        return { body: { items: [{ id: 'v1', nameAr: 'مطوبس', districtNameAr: 'مطوبس', serviceCount: 1 }] } };
      if (url.includes('/directory/services')) return { body: { items: [service] } };
      return undefined;
    });

    render(await SearchPage({ searchParams: Promise.resolve({ q: 'باطنة' }) }));

    // The line under the heading names the search and counts what it found.
    expect(screen.getByText(/البحث عن «باطنة»/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'كشف باطنة' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'مطوبس' })).toBeInTheDocument();
  });

  it('says there are no published results instead of looking broken', async () => {
    mockFetch(() => ({ body: { items: [] } }));
    render(await SearchPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText('لا توجد نتائج لهذا البحث')).toBeInTheDocument();
  });
});

describe('directory page', () => {
  it('keeps the page closed for the public until the owner turns it on', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'false');
    mockFetch(() => ({ body: { bySpecialty: {} } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({}) });
    render(page);
    expect(screen.getByRole('heading', { name: 'هذه الصفحة غير منشورة بعد' })).toBeInTheDocument();
  });

  it('lists the places with their verification state when it is on', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch(() => ({ body: { bySpecialty: { باطنة: [listing] }, verified: 1, unverified: 0 } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({}) });
    render(page);

    // The directory's heading is the page's own name, not the home page's subline.
    expect(screen.getByRole('heading', { name: 'دكاترة وعيادات مطوبس وقُراها' })).toBeInTheDocument();
    expect(screen.getByText('1 مكانًا في مطوبس وقُراها')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'عيادة النور' })).toBeInTheDocument();
    expect(screen.queryByText('قيد التوثيق')).not.toBeInTheDocument();
  });
});

describe('place page', () => {
  it('shows one directory place with its phone and a map search', async () => {
    mockFetch((url) => {
      if (url.includes('/booking')) return { body: { linked: false, services: [] } };
      return { body: { bySpecialty: { باطنة: [listing] } } };
    });

    render(await PlacePage({ searchParams: Promise.resolve({ id: 'l1' }) }));

    expect(screen.getByRole('heading', { name: 'عيادة النور' })).toBeInTheDocument();
    expect(screen.getByText('البيانات')).toBeInTheDocument();
    expect(screen.getAllByText('0100 441 9520').length).toBeGreaterThan(0);
    // The map is not fetched with the page: the box shows the address and asks for the tap, and the embed (295 KB of
    // somebody else's script) arrives only when it is asked for.
    expect(screen.queryByTitle('خريطة عيادة النور')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /اعرض الخريطة/ }));
    expect(screen.getByTitle('خريطة عيادة النور')).toBeInTheDocument();
  });

  it('answers 404 when the id is not in the directory', async () => {
    mockFetch(() => ({ body: { bySpecialty: {} } }));
    await expect(PlacePage({ searchParams: Promise.resolve({ id: 'missing' }) })).rejects.toThrow();
  });
});

describe('clinic page', () => {
  it('renders the clinic page with its hours', async () => {
    mockFetch(() => ({ body: clinic }));
    render(await ClinicPage({ searchParams: Promise.resolve({ id: 'b1' }) }));

    expect(screen.getByRole('heading', { name: 'عيادة النور' })).toBeInTheDocument();
    expect(screen.getByText('مواعيد العمل')).toBeInTheDocument();
  });

  it('shows each published service window separately instead of spanning the break', async () => {
    mockFetch(() => ({
      body: {
        ...clinic,
        facility: {
          shape: 'SERVICES',
          photos: [],
          items: [],
          offers: [],
          hasPublishedSchedule: true,
          publishedHours: [
            { weekday: 2, opensAt: '09:00', closesAt: '12:00' },
            { weekday: 2, opensAt: '17:00', closesAt: '21:00' },
          ],
        },
      },
    }));
    render(await ClinicPage({ searchParams: Promise.resolve({ id: 'b1' }) }));

    const tuesday = screen.getByRole('row', { name: /الثلاثاء/ });
    expect(within(tuesday).getByRole('cell')).toHaveTextContent('٩:٠٠ ص إلى ١٢:٠٠ م، ٥:٠٠ م إلى ٩:٠٠ م');
    expect(within(tuesday).getByRole('cell')).not.toHaveTextContent('٩:٠٠ ص إلى ٩:٠٠ م');
  });

  it('answers 404 when the facility is not published', async () => {
    mockFetch(() => ({ status: 404, body: {} }));
    await expect(ClinicPage({ searchParams: Promise.resolve({ id: 'gone' }) })).rejects.toThrow();
  });
});

describe('provider page', () => {
  it('renders the service page with its price and booking button', async () => {
    window.history.replaceState(null, '', '/provider?id=s1');
    // A service with a published time: the page offers the direct booking, which is the case this test is about.
    mockFetch(() => ({ body: { ...service, bookingMode: 'DIRECT', bookingState: 'BOOKABLE', nextSlotAt: '2026-12-30T09:00:00.000Z' } }));
    render(<ProviderPage />);

    expect(await screen.findByRole('heading', { name: 'كشف باطنة' })).toBeInTheDocument();
    expect(screen.getByText(/١٥٠ جنيه/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'احجز' })).toHaveAttribute('href', '/book?service=s1&mode=DIRECT');
  });

  it('offers a request on the service page when nothing is published', async () => {
    window.history.replaceState(null, '', '/provider?id=s1');
    mockFetch(() => ({ body: { ...service, bookingMode: 'DIRECT', bookingState: 'NO_SLOTS', nextSlotAt: null } }));
    render(<ProviderPage />);

    expect(await screen.findByRole('link', { name: 'اطلب حجز' })).toHaveAttribute('href', '/book?service=s1&mode=REQUEST');
    expect(screen.queryByRole('link', { name: 'احجز' })).toBeNull();
  });
});

describe('clinic sign-up page', () => {
  it('offers the villages a clinic can register in', async () => {
    mockFetch(() => ({ body: { items: [{ id: 'v1', nameAr: 'مطوبس', districtNameAr: 'مطوبس' }] } }));
    render(<RegisterClinicPage />);
    expect(screen.getByRole('heading', { name: 'سجّل عيادتك أو معملك أو صيدليتك' })).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'مطوبس' })).toBeInTheDocument();
    // A pharmacy joins the same way a clinic does, so the form has to offer it.
    expect(screen.getByRole('option', { name: 'صيدلية' })).toBeInTheDocument();
  });

  it('asks a clinic for its section from the directory list, and stops asking a pharmacy', async () => {
    mockFetch((url) => {
      if (url.endsWith('/directory/specialties'))
        return {
          body: {
            items: [
              { key: 'dental', nameAr: 'أسنان', kind: 'SPECIALITY' },
              { key: 'pharmacy', nameAr: 'صيدلية', kind: 'PLACE_TYPE' },
            ],
          },
        };
      return { body: { items: [{ id: 'v1', nameAr: 'مطوبس' }] } };
    });
    render(<RegisterClinicPage />);

    // A clinic has a section to choose, and only the directory's own sections are offered: «صيدلية» is a place type,
    // not something a clinic can pick.
    const section = await screen.findByLabelText('التخصص');
    expect(section).toBeInTheDocument();
    expect(within(section).getByRole('option', { name: 'أسنان' })).toBeInTheDocument();
    expect(within(section).queryByRole('option', { name: 'صيدلية' })).not.toBeInTheDocument();

    // A pharmacy is its own section, so the question goes away with the type.
    fireEvent.change(screen.getByLabelText('النوع'), { target: { value: 'PHARMACY' } });
    expect(screen.queryByLabelText('التخصص')).not.toBeInTheDocument();
  });
});

describe('static pages', () => {
  it('renders the privacy policy', async () => {
    render(await PrivacyPage());
    expect(screen.getByRole('heading', { name: 'سياسة الخصوصية' })).toBeInTheDocument();
  });

  it('renders the trust page', async () => {
    // The page reads its sentences from «النصوص», so it answers as a server component: awaiting it is what renders it.
    render(await TrustPage());
    expect(screen.getByRole('heading', { name: 'كيف نوثّق مقدمي الخدمة' })).toBeInTheDocument();
  });

  it('renders the not-found page', () => {
    render(<NotFound />);
    expect(screen.getByRole('heading', { name: 'هذه الصفحة غير موجودة' })).toBeInTheDocument();
  });
});

describe('root layout', () => {
  it('renders the Arabic right-to-left document with the font class', async () => {
    mockFetch(() => ({ body: {} }));
    render(await RootLayout({ children: <p>محتوى</p> }));
    // React puts the <html> element on the document itself, so the attributes land there.
    expect(document.documentElement).toHaveAttribute('lang', 'ar');
    expect(document.documentElement).toHaveAttribute('dir', 'rtl');
    expect(document.documentElement.getAttribute('class')).toContain('--font-cairo');
    expect(screen.getByText('محتوى')).toBeInTheDocument();
  });
});

describe('metadata routes', () => {
  it('keeps the staff and admin screens out of search engines', () => {
    const out = robots();
    const rules = Array.isArray(out.rules) ? out.rules[0] : out.rules;
    expect(rules.disallow).toEqual(['/admin', '/staff', '/provider', '/manage-booking', '/my-record', '/book', '/api', '/healthz']);
  });

  it('falls back to the deployed address while the site has no domain of its own', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    mockFetch(() => ({ body: {} }));
    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls).toContain('https://motobas-web.onrender.com/');
    // A results page is noindex, so the sitemap must not ask Google to index it.
    expect(urls).not.toContain('https://motobas-web.onrender.com/search');
  });

  it('emits absolute sitemap URLs for the configured site address', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://motobas.example');
    mockFetch(() => ({ body: {} }));
    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    expect(urls).toContain('https://motobas.example/');
    expect(urls).not.toContain('https://motobas.example/search');
  });

  it('adds the directory to the sitemap only when it is published', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://motobas-web.onrender.com');
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch(() => ({ body: {} }));
    expect((await sitemap()).map((e) => e.url)).toContain('https://motobas-web.onrender.com/directory');
  });

  it('lists every facility page and every directory place', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://motobas-web.onrender.com');
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch((url) =>
      url.endsWith('/directory/places')
        ? { body: { items: [{ id: 'b1', updatedAt: '2026-12-07T00:00:00Z' }] } }
        : { body: { bySpecialty: { باطنة: [listing] } } },
    );
    const urls = (await sitemap()).map((e) => e.url);
    expect(urls).toContain('https://motobas-web.onrender.com/clinic/b1');
    expect(urls).toContain('https://motobas-web.onrender.com/directory/place/l1');
  });
});
