import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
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
  id: 'l1', kind: 'CLINIC', nameAr: 'عيادة النور', specialtyAr: 'باطنة', villageNameAr: 'مطوبس',
  addressText: 'شارع الجمهورية', phone: '01004419520', verification: 'VERIFIED' as const,
  latitude: 31.2456, longitude: 30.5234, hours: null,
};
const service = {
  id: 's1', bookingMode: 'DIRECT', durationMinutes: 30, homeCollectionAvailable: false, preparationInstructions: null,
  onlinePaymentAvailable: false, price: 150, currency: 'EGP', nextSlotAt: null,
  medicalService: { nameAr: 'كشف باطنة', category: 'CONSULTATION', description: null },
  branch: {
    id: 'b1', name: 'الفرع الرئيسي', addressLine: 'شارع الجمهورية', phone: '01004419520', directions: null, organizationId: 'o1',
    latitude: null, longitude: null, photoUrls: [], hours: [{ weekday: 0, opensAt: '10:00', closesAt: '14:00' }],
    village: { nameAr: 'مطوبس', district: { nameAr: 'مطوبس' } },
    organization: { name: 'عيادة النور', type: 'CLINIC', description: null, logoUrl: null },
  },
  doctor: null,
};
const clinic = {
  id: 'b1', name: 'الفرع الرئيسي', addressLine: 'شارع الجمهورية', phone: '01004419520', directions: null,
  latitude: null, longitude: null, photoUrls: [],
  village: { nameAr: 'مطوبس', district: { nameAr: 'مطوبس', governorate: { nameAr: 'كفر الشيخ' } } },
  organization: { id: 'o1', name: 'عيادة النور', type: 'CLINIC', description: null, logoUrl: null, verifiedAt: '2026-12-01T00:00:00Z' },
  hours: [{ weekday: 0, opensAt: '10:00', closesAt: '14:00' }], doctors: [], services: [],
};

describe('home page', () => {
  it('renders the hero with a working search box', async () => {
    mockFetch(() => ({ body: { bySpecialty: {} } }));
    render(<HomePage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('الخدمة الطبية المناسبة');
    expect(screen.getByLabelText('اسم الطبيب أو التخصص أو الخدمة')).toBeInTheDocument();
    expect(screen.getByRole('search')).toBeInTheDocument();
  });
});

describe('search page', () => {
  it('lists the matching services and the village chips', async () => {
    mockFetch((url) => {
      if (url.includes('/directory/villages')) return { body: { items: [{ id: 'v1', nameAr: 'مطوبس', districtNameAr: 'مطوبس', serviceCount: 1 }] } };
      if (url.includes('/directory/services')) return { body: { items: [service] } };
      return undefined;
    });

    render(await SearchPage({ searchParams: Promise.resolve({ q: 'باطنة' }) }));

    expect(screen.getByText('عبارة البحث: باطنة')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'كشف باطنة' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'مطوبس' })).toBeInTheDocument();
  });

  it('says there are no published results instead of looking broken', async () => {
    mockFetch(() => ({ body: { items: [] } }));
    render(await SearchPage({ searchParams: Promise.resolve({}) }));
    expect(screen.getByText('لا توجد نتائج منشورة حاليًا')).toBeInTheDocument();
  });
});

describe('directory page', () => {
  it('keeps the page closed for the public until the owner turns it on', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'false');
    mockFetch(() => ({ body: { bySpecialty: {} } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({}) });
    render(page);
    expect(screen.getByRole('heading', { name: 'الصفحة دي لسه مش منشورة' })).toBeInTheDocument();
  });

  it('lists the places with their verification state when it is on', async () => {
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    mockFetch(() => ({ body: { bySpecialty: { 'باطنة': [listing] }, verified: 1, unverified: 0 } }));
    const page = await DirectoryPage({ searchParams: Promise.resolve({}) });
    render(page);

    expect(screen.getByRole('heading', { name: 'دليل الأماكن الطبية' })).toBeInTheDocument();
    expect(screen.getByText('1 مكان في مطوبس وقراها')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'عيادة النور' })).toBeInTheDocument();
    expect(screen.queryByText('لسه بيتأكد')).not.toBeInTheDocument();
  });
});

describe('place page', () => {
  it('shows one directory place with its phone and a map search', async () => {
    window.history.replaceState(null, '', '/directory/place?id=l1');
    mockFetch((url) => {
      if (url.includes('/booking')) return { body: { linked: false, services: [] } };
      return { body: { bySpecialty: { 'باطنة': [listing] } } };
    });

    render(<PlacePage />);

    expect(await screen.findByRole('heading', { name: 'عيادة النور' })).toBeInTheDocument();
    expect(screen.getByText('البيانات')).toBeInTheDocument();
    expect(screen.getAllByText('01004419520').length).toBeGreaterThan(0);
    expect(screen.getByTitle('خريطة عيادة النور')).toBeInTheDocument();
  });

  it('says the page is gone when the id is not in the directory', async () => {
    window.history.replaceState(null, '', '/directory/place?id=missing');
    mockFetch(() => ({ body: { bySpecialty: {} } }));
    render(<PlacePage />);
    expect(await screen.findByRole('heading', { name: 'الصفحة دي مش متاحة' })).toBeInTheDocument();
  });
});

describe('clinic page', () => {
  it('renders the clinic page with its hours', async () => {
    window.history.replaceState(null, '', '/clinic?id=b1');
    mockFetch(() => ({ body: clinic }));
    render(<ClinicPage />);

    expect(await screen.findByRole('heading', { name: 'عيادة النور' })).toBeInTheDocument();
    expect(screen.getByText('مواعيد العمل')).toBeInTheDocument();
  });
});

describe('provider page', () => {
  it('renders the service page with its price and booking button', async () => {
    window.history.replaceState(null, '', '/provider?id=s1');
    mockFetch(() => ({ body: service }));
    render(<ProviderPage />);

    expect(await screen.findByRole('heading', { name: 'كشف باطنة' })).toBeInTheDocument();
    expect(screen.getByText(/150 جنيه/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'احجز' })).toHaveAttribute('href', '/book?service=s1&mode=DIRECT');
  });
});

describe('clinic sign-up page', () => {
  it('offers the villages a clinic can register in', async () => {
    mockFetch(() => ({ body: { items: [{ id: 'v1', nameAr: 'مطوبس', districtNameAr: 'مطوبس' }] } }));
    render(<RegisterClinicPage />);
    expect(screen.getByRole('heading', { name: 'سجّل عيادتك أو معملك' })).toBeInTheDocument();
    expect(await screen.findByRole('option', { name: 'مطوبس' })).toBeInTheDocument();
  });
});

describe('static pages', () => {
  it('renders the privacy page', () => {
    render(<PrivacyPage />);
    expect(screen.getByRole('heading', { name: 'بياناتك عندنا' })).toBeInTheDocument();
  });

  it('renders the trust page', () => {
    render(<TrustPage />);
    expect(screen.getByRole('heading', { name: 'إزاي بنوثّق مقدمي الخدمة' })).toBeInTheDocument();
  });

  it('renders the not-found page', () => {
    render(<NotFound />);
    expect(screen.getByRole('heading', { name: 'الصفحة دي مش موجودة' })).toBeInTheDocument();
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
    expect(rules.disallow).toEqual(['/admin', '/staff', '/provider', '/manage-booking', '/book']);
  });

  it('emits no sitemap without a public site address, because a sitemap needs absolute URLs', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', '');
    delete process.env.NEXT_PUBLIC_SITE_URL;
    expect(sitemap()).toEqual([]);
  });

  it('emits absolute sitemap URLs when the site address is set', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://motobas-web.onrender.com');
    const entries = sitemap();
    expect(entries.map((e) => e.url)).toContain('https://motobas-web.onrender.com/search');
  });

  it('adds the directory to the sitemap only when it is published', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', 'https://motobas-web.onrender.com');
    vi.stubEnv('PUBLIC_DIRECTORY_ENABLED', 'true');
    expect(sitemap().map((e) => e.url)).toContain('https://motobas-web.onrender.com/directory');
  });
});
