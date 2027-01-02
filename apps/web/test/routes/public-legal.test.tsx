import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import PrivacyPage, { generateMetadata as privacyMetadata } from '../../app/privacy/page';
import TermsPage, { generateMetadata as termsMetadata } from '../../app/terms/page';
import sitemap from '../../app/sitemap';
import { mockFetch } from '../helpers/fetch';

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const SITE = 'https://motobas-web.onrender.com';

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('the privacy policy', () => {
  it('says what is collected, why, how long it is kept and how to have it deleted', async () => {
    render(await PrivacyPage());

    expect(screen.getByRole('heading', { name: 'سياسة الخصوصية' })).toBeInTheDocument();
    // The law is named in the intro and again in the retention block: the page says it twice on purpose.
    expect(screen.getAllByText(/رقم ١٥١ لسنة ٢٠٢٠/).length).toBeGreaterThan(0);
    // «٢٤ شهر» مكتوب في مكانين: بيانات الحجز، ونماذج الزيارات والمرفقات. و٢٫٣ زوّدت استثناء الحجز اللي عليه فلوس.
    expect(screen.getAllByText(/٢٤ شهر/).length).toBeGreaterThan(0);
    expect(screen.getByText(/تخزين ملفات الزيارات/)).toBeInTheDocument();
    expect(screen.getAllByText(/حذف بياناتك/).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /johanydeep779@gmail\.com/ })[0]).toHaveAttribute('href', 'mailto:johanydeep779@gmail.com');
  });

  it('says what is actually kept about the visitor address, and covers the claim form', async () => {
    render(await PrivacyPage());

    expect(screen.queryByText(/ولا نخزّنه في قاعدة بياناتنا/)).toBeNull();
    expect(screen.getByText(/عدّاد الطلبات/)).toBeInTheDocument();
    expect(screen.getByText(/نماذج التواصل والشراكة وطلبات استلام/)).toBeInTheDocument();
    expect(screen.getByText(/رسائل التواصل والشراكة وطلبات الاستلام/)).toBeInTheDocument();
  });

  it('no longer calls itself a draft and links to the terms', async () => {
    render(await PrivacyPage());

    expect(screen.queryByText(/نص مبدئي/)).toBeNull();
    expect(screen.getByRole('link', { name: 'اقرأ كمان شروط الاستخدام' })).toHaveAttribute('href', '/terms');
    expect(screen.getByText(/آخر تحديث: ٢ يناير ٢٠٢٧/)).toBeInTheDocument();
  });

  it('tells search engines to index it at its own address', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    mockFetch((url) => {
      if (new URL(url, 'http://x').pathname.endsWith('/public/texts')) return { body: { texts: {} } };
      return { body: {} };
    });
    const metadata = await privacyMetadata();
    expect(metadata.robots).toEqual({ index: true, follow: true });
    expect(metadata.alternates?.canonical).toBe(`${SITE}/privacy`);
  });
});

describe('the terms of use', () => {
  it('covers booking, payment, the emergency number and that the site is not medical advice', async () => {
    render(await TermsPage());

    expect(screen.getByRole('heading', { name: 'شروط الاستخدام' })).toBeInTheDocument();
    expect(screen.getByText(/بديل عن الكشف عند طبيب/)).toBeInTheDocument();
    expect(screen.getByText(/الإسعاف على ١٢٣/)).toBeInTheDocument();
    expect(screen.getByText(/يفضل «طلب» لحد ما العيادة تأكده/)).toBeInTheDocument();
    expect(screen.getByText(/الحجز مجاني للمريض/)).toBeInTheDocument();
    expect(screen.getByText(/قانون جمهورية مصر العربية/)).toBeInTheDocument();
  });

  it('links back to the privacy policy', async () => {
    render(await TermsPage());
    expect(screen.getByRole('link', { name: 'اقرأ كمان سياسة الخصوصية' })).toHaveAttribute('href', '/privacy');
  });

  it('tells search engines to index it at its own address', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    mockFetch((url) => {
      if (new URL(url, 'http://x').pathname.endsWith('/public/texts')) return { body: { texts: {} } };
      return { body: {} };
    });
    const metadata = await termsMetadata();
    expect(metadata.robots).toEqual({ index: true, follow: true });
    expect(metadata.alternates?.canonical).toBe(`${SITE}/terms`);
  });
});

describe('the sitemap', () => {
  it('lists both policy pages so a crawler can reach them', async () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    mockFetch(() => ({ body: { items: [] } }));
    const urls = (await sitemap()).map((entry) => entry.url);
    expect(urls).toContain(`${SITE}/privacy`);
    expect(urls).toContain(`${SITE}/terms`);
  });
});
