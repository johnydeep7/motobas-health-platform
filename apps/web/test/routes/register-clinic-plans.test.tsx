import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import RegisterClinicPage from '../../app/register-clinic/page';
import { mockFetch, urls } from '../helpers/fetch';

// «باقات العيادة» on the signup page: the stages the panel left visible, each as a card with its real features and its
// price, and nothing about a stage he hid.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_components/SiteHeader', () => ({ default: () => null }));

const STAGES = {
  trialDays: 28,
  stages: [
    {
      key: 'START',
      nameAr: 'بداية ميعاد',
      position: 1,
      priceText: 'مجاني لمدة 4 أسابيع',
      monthlyPriceEgp: 0,
      isTrial: true,
      items: [
        { key: 'FACILITY_CARD', nameAr: 'بطاقة كاملة للمنشأة في البحث والدليل' },
        { key: 'SPECIALTY_BROWSE', nameAr: 'تصفح الدليل بالتخصصات' },
      ],
      itemCount: 2,
    },
    {
      key: 'SUBSCRIBER',
      nameAr: 'مشترك ميعاد',
      position: 2,
      priceText: '200 جنيه في الشهر',
      monthlyPriceEgp: 200,
      isTrial: false,
      items: [{ key: 'HOURLY_REPORTS', nameAr: 'تقرير الحجوزات بالساعة' }],
      itemCount: 1,
    },
  ],
};

function site() {
  return mockFetch((url) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1/, '');
    // Prices on: this file is about the card's contents, and «إظهار الأسعار على الموقع» is the separate switch the
    // card test file covers on its own.
    if (path === '/public/plan-stages') return { body: { ...STAGES, showPrices: true } };
    if (path === '/directory/areas') return { body: { items: [{ id: 'v1', nameAr: 'مطوبس' }] } };
    if (path === '/directory/specialties') return { body: { items: [] } };
    return { body: {} };
  });
}

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe('«سجّل عيادتك» - the packages', () => {
  it('draws a card per visible stage, with its price and its real features', async () => {
    site();
    render(<RegisterClinicPage />);

    expect(await screen.findByRole('heading', { name: 'بداية ميعاد' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'مشترك ميعاد' })).toBeInTheDocument();
    expect(screen.getByText('مجاني لمدة 4 أسابيع')).toBeInTheDocument();
    expect(screen.getByText('200 جنيه في الشهر')).toBeInTheDocument();
    expect(screen.getByText('تقرير الحجوزات بالساعة')).toBeInTheDocument();
  });

  it('asks the server for the stages, and draws nothing about a stage it did not send', async () => {
    const stub = site();
    render(<RegisterClinicPage />);
    await screen.findByRole('heading', { name: 'بداية ميعاد' });

    expect(urls(stub.calls).some((url) => url.endsWith('/public/plan-stages'))).toBe(true);
    expect(screen.queryByRole('heading', { name: 'دعم ميعاد' })).toBeNull();
    expect(document.body.textContent).not.toMatch(/%|٪/);
  });

  // One line above the form, so a place knows what it starts at before it types anything. The number is the cheapest
  // package on sale — the free trial stage is not a starting price — and it comes from the server, never typed here.
  it('says what the packages start at, above the form', async () => {
    site();
    render(<RegisterClinicPage />);

    // The line carries a <strong>, so it is read by its own marker rather than by a text match across elements.
    await screen.findByRole('heading', { name: 'بداية ميعاد' });
    const line = document.querySelector('[data-plan-from-price]');
    expect(line).not.toBeNull();
    expect(line!.textContent).toContain('الأسعار بتبدأ من');
    expect(line!.textContent).toContain('٢٠٠');
    expect(line!.textContent).toContain('جنيه في الشهر');
    // المجاني دائم: السطر ما بيوعدش بتجربة بتنتهي.
    expect(line!.textContent).not.toContain('تجرب');
  });

  it('says nothing about a starting price while the price switch is off', async () => {
    mockFetch((url) => {
      const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1/, '');
      if (path === '/public/plan-stages') return { body: { ...STAGES, showPrices: false } };
      if (path === '/directory/areas') return { body: { items: [{ id: 'v1', nameAr: 'مطوبس' }] } };
      return { body: {} };
    });
    render(<RegisterClinicPage />);
    await screen.findByLabelText('اسمك');
    expect(document.querySelector('[data-plan-from-price]')).toBeNull();
  });

  it('draws no packages at all when the server sends none', async () => {
    mockFetch((url) => {
      const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1/, '');
      if (path === '/directory/areas') return { body: { items: [{ id: 'v1', nameAr: 'مطوبس' }] } };
      return { body: {} };
    });
    render(<RegisterClinicPage />);
    await screen.findByLabelText('اسمك');
    expect(screen.queryByLabelText('باقات العيادة')).toBeNull();
  });
});
