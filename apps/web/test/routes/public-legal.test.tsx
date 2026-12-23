import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import PrivacyPage, { metadata as privacyMetadata } from '../../app/privacy/page';
import TermsPage, { metadata as termsMetadata } from '../../app/terms/page';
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
    expect(screen.getByText(/رقم 151 لسنة 2020/)).toBeInTheDocument();
    expect(screen.getByText(/24 شهر/)).toBeInTheDocument();
    expect(screen.getByText(/بيانات البطاقة فلا تصل إلى خوادمنا/)).toBeInTheDocument();
    expect(screen.getByText(/تطلب مسح بياناتك/)).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /johanydeep779@gmail\.com/ })[0]).toHaveAttribute('href', 'mailto:johanydeep779@gmail.com');
  });

  it('says what is actually kept about the visitor address, and covers the claim form', async () => {
    render(await PrivacyPage());

    expect(screen.queryByText(/ولا نخزّنه في قاعدة بياناتنا/)).toBeNull();
    expect(screen.getByText(/عدّاد الطلبات/)).toBeInTheDocument();
    expect(screen.getByText(/هل دي عيادتك/)).toBeInTheDocument();
    expect(screen.getByText(/وصف نماذج التواصل والشراكة/)).toBeInTheDocument();
  });

  it('no longer calls itself a draft and links to the terms', async () => {
    render(await PrivacyPage());

    expect(screen.queryByText(/نص مبدئي/)).toBeNull();
    expect(screen.getByRole('link', { name: 'اقرأ كمان شروط الاستخدام' })).toHaveAttribute('href', '/terms');
    expect(screen.getByText(/آخر تحديث: 14 ديسمبر 2026/)).toBeInTheDocument();
  });

  it('tells search engines to index it at its own address', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    expect(privacyMetadata.robots).toEqual({ index: true, follow: true });
    expect(privacyMetadata.alternates?.canonical).toBe(`${SITE}/privacy`);
  });
});

describe('the terms of use', () => {
  it('covers booking, payment, the emergency number and that the site is not medical advice', async () => {
    render(await TermsPage());

    expect(screen.getByRole('heading', { name: 'شروط الاستخدام' })).toBeInTheDocument();
    expect(screen.getByText(/وليست بديلًا عن الكشف عند طبيب/)).toBeInTheDocument();
    expect(screen.getByText(/اتصل بالإسعاف على 123/)).toBeInTheDocument();
    expect(screen.getByText(/يبقى الحجز «طلبًا» حتى تؤكده العيادة/)).toBeInTheDocument();
    expect(screen.getByText(/الحجز مجاني للمريض/)).toBeInTheDocument();
    expect(screen.getByText(/قانون جمهورية مصر العربية/)).toBeInTheDocument();
  });

  it('links back to the privacy policy', async () => {
    render(await TermsPage());
    expect(screen.getByRole('link', { name: 'اقرأ كمان سياسة الخصوصية' })).toHaveAttribute('href', '/privacy');
  });

  it('tells search engines to index it at its own address', () => {
    vi.stubEnv('NEXT_PUBLIC_SITE_URL', SITE);
    expect(termsMetadata.robots).toEqual({ index: true, follow: true });
    expect(termsMetadata.alternates?.canonical).toBe(`${SITE}/terms`);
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
