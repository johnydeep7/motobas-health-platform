import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import RegisterClinicPage from '../../app/register-clinic/page';
import { mockFetch } from '../helpers/fetch';

// «خطط العيادة» on the signup page: the levels and their Arabic lines are always readable. A level carries no price —
// the price of a package lives on its stage — so nothing on this fallback list can print a number.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_components/SiteHeader', () => ({ default: () => null }));

type Level = { plan: string; nameAr: string; featuresAr: string };
const LEVELS: Level[] = [
  { plan: 'FREE', nameAr: 'مجاني', featuresAr: 'مدرج في الدليل وبيستقبل حجز.' },
  { plan: 'TIER_1', nameAr: 'المستوى الأول', featuresAr: 'تقارير العيادة وبياناتها.' },
  { plan: 'TIER_2', nameAr: 'المستوى الثاني', featuresAr: 'كل اللي في الأول، وأكتر.' },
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

  it('prints no price on a level even when the switch is on, because a level carries none', async () => {
    // A row that still holds an old number from before the two systems were unified must not reach the page: the read
    // does not carry it, and this list never looks for it.
    const withLegacyPrice = LEVELS.map((level) => ({ ...level, monthlyPriceEgp: 450 }));
    page({ pricesVisible: true, levels: withLegacyPrice });
    render(<RegisterClinicPage />);
    expect(await screen.findByText('خطط العيادة')).toBeInTheDocument();
    expect(screen.queryByText(/جنيه في الشهر/)).toBeNull();
    expect(screen.queryByText(/450/)).toBeNull();
  });

  it('leaves the page exactly as it was when the read fails', async () => {
    page(null);
    render(<RegisterClinicPage />);
    expect(await screen.findByText('سجّل عيادتك أو معملك أو صيدليتك')).toBeInTheDocument();
    expect(screen.queryByText('خطط العيادة')).toBeNull();
  });
});
