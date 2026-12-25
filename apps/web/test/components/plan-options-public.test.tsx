import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import RegisterClinicPage from '../../app/register-clinic/page';
import { mockFetch } from '../helpers/fetch';

// «خطط العيادة» on the signup page: the levels and their Arabic lines are always readable, and a monthly price appears
// only while the owner has allowed prices on the site. Nothing here promises a number he has not approved.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_components/SiteHeader', () => ({ default: () => null }));

type Level = { plan: string; nameAr: string; featuresAr: string; monthlyPriceEgp: number | null };
const LEVELS: Level[] = [
  { plan: 'FREE', nameAr: 'مجاني', featuresAr: 'مدرج في الدليل وبيستقبل حجز.', monthlyPriceEgp: null },
  { plan: 'TIER_1', nameAr: 'المستوى الأول', featuresAr: 'تقارير العيادة وبياناتها.', monthlyPriceEgp: null },
  { plan: 'TIER_2', nameAr: 'المستوى الثاني', featuresAr: 'كل اللي في الأول، وأكتر.', monthlyPriceEgp: null },
];

function page(plans: { pricesVisible: boolean; levels: Level[] } | null) {
  return mockFetch((url) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1/, '');
    if (path === '/public/plan-settings') {
      if (!plans) return { status: 500, body: {} };
      return { body: { trialDays: 28, pricesVisible: plans.pricesVisible, levels: plans.levels } };
    }
    if (path === '/directory/areas') return { body: { items: [{ id: 'v1', nameAr: 'مطوبس' }] } };
    if (path === '/directory/specialties') return { body: { items: [] } };
    return { body: {} };
  });
}

describe('the plans a clinic reads before it signs up', () => {
  it('lists the three levels in the owner’s own words', async () => {
    page({ pricesVisible: true, levels: LEVELS });
    render(<RegisterClinicPage />);
    expect(await screen.findByText('خطط العيادة')).toBeInTheDocument();
    expect(screen.getByText('مجاني')).toBeInTheDocument();
    expect(screen.getByText('المستوى الأول')).toBeInTheDocument();
    expect(screen.getByText(/تقارير العيادة وبياناتها/)).toBeInTheDocument();
  });

  it('says nothing about prices while the switch is off', async () => {
    page({ pricesVisible: false, levels: LEVELS });
    render(<RegisterClinicPage />);
    expect(await screen.findByText(/الأسعار لسه مش نهائية/)).toBeInTheDocument();
    expect(screen.queryByText(/جنيه في الشهر/)).toBeNull();
  });

  it('shows the monthly price once the owner has allowed prices on the site', async () => {
    page({
      pricesVisible: true,
      levels: LEVELS.map((level) => (level.plan === 'TIER_1' ? { ...level, monthlyPriceEgp: 450 } : level)),
    });
    render(<RegisterClinicPage />);
    expect(await screen.findByText(/450 جنيه في الشهر/)).toBeInTheDocument();
    expect(screen.queryByText(/الأسعار لسه مش نهائية/)).toBeNull();
  });

  it('leaves the page exactly as it was when the read fails', async () => {
    page(null);
    render(<RegisterClinicPage />);
    expect(await screen.findByText('سجّل عيادتك أو معملك أو صيدليتك')).toBeInTheDocument();
    expect(screen.queryByText('خطط العيادة')).toBeNull();
  });
});
