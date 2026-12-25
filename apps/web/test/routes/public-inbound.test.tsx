import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import ContactPage, { generateMetadata as contactMetadata } from '../../app/contact/page';
import PartnerPage, { generateMetadata as partnerMetadata } from '../../app/partner/page';
import sitemap from '../../app/sitemap';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const SITE = 'https://motobas-web.onrender.com';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('the contact page', () => {
  it('carries the form he asked for: name, phone, a small set of choices and a message', async () => {
    render(await ContactPage());

    expect(screen.getByRole('heading', { name: 'أرسل لنا رسالة' })).toBeInTheDocument();
    expect(screen.getByLabelText('الاسم')).toBeRequired();
    expect(screen.getByLabelText(/رقم الموبايل/)).toBeRequired();
    expect(screen.getByLabelText('نوع المشكلة')).toBeInTheDocument();
    expect(screen.getByLabelText('رسالتك')).toBeRequired();

    const choices = Array.from((screen.getByLabelText('نوع المشكلة') as HTMLSelectElement).options).map((o) => o.textContent);
    expect(choices).toEqual(['مشكلة في حجز', 'حساب عيادة أو معمل', 'معلومة غير صحيحة عن مكان', 'دفع أو استرجاع', 'موضوع آخر']);
  });

  it('gives the ways to reach him directly, without making the form the only door', async () => {
    render(await ContactPage());

    expect(screen.getByRole('heading', { name: 'طرق أخرى للتواصل' })).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'johanydeep779@gmail.com' })[0]).toHaveAttribute('href', 'mailto:johanydeep779@gmail.com');
    expect(screen.getByRole('link', { name: 'افتح إدارة الحجز' })).toHaveAttribute('href', '/manage-booking');
    expect(screen.getAllByRole('link', { name: 'دخول الموظفين' })[0]).toHaveAttribute('href', '/staff');
  });

  it('tells search engines to index it at its own address', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    mockFetch((url) => {
      if (new URL(url, 'http://x').pathname.endsWith('/public/texts')) return { body: { texts: {} } };
      return { body: {} };
    });
    const metadata = await contactMetadata();
    expect(metadata.robots).toEqual({ index: true, follow: true });
    expect(metadata.alternates?.canonical).toBe(`${SITE}/contact`);
    expect(metadata.title).toBe('تواصل ودعم');
  });
});

describe('the partner page', () => {
  it('offers one form that fits every kind of partner, including the ones with no type', async () => {
    render(await PartnerPage());

    expect(screen.getByRole('heading', { name: 'كن شريك نجاح' })).toBeInTheDocument();
    expect(screen.getByLabelText('الاسم')).toBeRequired();
    expect(screen.getByLabelText(/رقم الموبايل/)).toBeRequired();
    expect(screen.getByLabelText('المدينة أو القرية')).toBeRequired();
    expect(screen.getByLabelText(/ملاحظات/)).toBeRequired();

    const types = Array.from((screen.getByLabelText('نوع الشريك') as HTMLSelectElement).options).map((o) => o.textContent);
    expect(types).toEqual(['عيادة', 'معمل', 'صيدلية', 'مركز أشعة', 'شريك تسويقي', 'غير ذلك']);
    expect(screen.getByText(/لا نرفض أحدًا لأن نوعه غير موجود/)).toBeInTheDocument();
  });

  it('still points a clinic at the self-signup page it already has', async () => {
    render(await PartnerPage());
    expect(screen.getByRole('link', { name: 'عيادة أو معمل أو صيدلية؟ سجّله بنفسك' })).toHaveAttribute('href', '/register-clinic');
  });

  it('tells search engines to index it at its own address', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    mockFetch((url) => {
      if (new URL(url, 'http://x').pathname.endsWith('/public/texts')) return { body: { texts: {} } };
      return { body: {} };
    });
    const metadata = await partnerMetadata();
    expect(metadata.alternates?.canonical).toBe(`${SITE}/partner`);
    expect(metadata.title).toBe('كن شريك نجاح');
  });
});

describe('the about page', () => {
  const listings = {
    bySpecialty: {
      أسنان: [
        { id: 'p1', kind: 'CLINIC', nameAr: 'أ', specialtyAr: 'أسنان', villageNameAr: 'مطوبس' },
        { id: 'p2', kind: 'CLINIC', nameAr: 'ب', specialtyAr: 'أسنان', villageNameAr: 'السعادة' },
      ],
      باطنة: [{ id: 'p3', kind: 'DOCTOR', nameAr: 'ج', specialtyAr: 'باطنة', villageNameAr: 'مطوبس' }],
    },
  };
  const facilities = { items: [{ id: 'f1' }, { id: 'f2' }] };

  const api = (payload: { listings?: unknown; facilities?: unknown }) =>
    mockFetch((url) => {
      if (url.includes('/directory/listings')) return { body: payload.listings ?? listings };
      if (url.includes('/directory/places')) return { body: payload.facilities ?? facilities };
      return undefined;
    });

  it('says what it is, who it serves and how booking works in three steps', async () => {
    api({});
    const AboutPage = (await import('../../app/about/page')).default;
    render(await AboutPage());

    expect(screen.getByRole('heading', { name: /مطوبس كلها/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'لمن' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'الحجز في ٣ خطوات' })).toBeInTheDocument();
    expect(screen.getByText('ابحث')).toBeInTheDocument();
    expect(screen.getByText('اختر الميعاد')).toBeInTheDocument();
    expect(screen.getByText('احجز دون حساب')).toBeInTheDocument();
  });

  it('shows the numbers the directory actually holds, counted from the live data', async () => {
    api({});
    const AboutPage = (await import('../../app/about/page')).default;
    render(await AboutPage());

    const strip = screen.getByLabelText('أرقام ميعادك');
    expect(strip).toHaveTextContent('٣');
    expect(strip).toHaveTextContent('مكان طبي في ميعادك');
    expect(strip).toHaveTextContent('٢');
    expect(strip).toHaveTextContent('عيادة ومعمل بصفحة على المنصة');
    expect(strip).toHaveTextContent('تخصص طبي');
    expect(strip).toHaveTextContent('قرية ومدينة فيها أماكن');
  });

  it('shows no number at all when the directory cannot be reached, instead of an old or invented one', async () => {
    mockFetch(() => ({ status: 503 }));
    const AboutPage = (await import('../../app/about/page')).default;
    render(await AboutPage());

    expect(screen.queryByLabelText('أرقام ميعادك')).toBeNull();
    expect(screen.getByRole('heading', { name: /مطوبس كلها/ })).toBeInTheDocument();
  });

  it('invites both next steps: book, or partner', async () => {
    api({});
    const AboutPage = (await import('../../app/about/page')).default;
    render(await AboutPage());

    // Both appear in the top bar and in the closing invitation; both go to the same place.
    for (const link of screen.getAllByRole('link', { name: 'ابحث عن مكان' })) expect(link).toHaveAttribute('href', '/search');
    for (const link of screen.getAllByRole('link', { name: 'كن شريك نجاح' })) expect(link).toHaveAttribute('href', '/partner');
  });
});

describe('the footer and the sitemap', () => {
  it('links the three new pages from the footer on every page that carries it', async () => {
    render(await ContactPage());
    const footer = document.querySelector('footer');
    expect(footer).not.toBeNull();
    expect(footer).toHaveTextContent('عن مطوبس');
    expect(footer!.querySelector('a[href="/about"]')).toBeTruthy();
    expect(footer!.querySelector('a[href="/contact"]')).toBeTruthy();
    expect(footer!.querySelector('a[href="/partner"]')).toBeTruthy();
  });

  it('lists the three new pages in the sitemap', async () => {
    mockFetch(() => ({ body: {} }));
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    const entries = await sitemap();
    const urls = entries.map((e) => e.url);
    await waitFor(() => expect(urls).toContain(`${SITE}/about`));
    expect(urls).toContain(`${SITE}/contact`);
    expect(urls).toContain(`${SITE}/partner`);
  });
});
