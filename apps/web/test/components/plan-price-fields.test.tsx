import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PlanStagesPanel from '../../app/_components/PlanStagesPanel';
import PlanCard from '../../app/_components/PlanCard';

/**
 * «الأسعار»: the numbers the owner decided on 2026-12-27, and the fields that hold them.
 *
 * What matters here is that every figure is a field on the screen and travels in the save that belongs to it: the yearly
 * price of a package, the one-time setup fee, and how many of the first clinics are free. A blank field is «غير محدد» and
 * is sent as null — never as zero, because zero is a price and blank is not. And the card prints the yearly figure only
 * when there is one, and only while prices are switched on for the site.
 */
const DATA = {
  trialDays: 14,
  showPricesOnSite: false,
  setupFeeEgp: 0,
  setupFeeText: 'بدون رسوم تأسيس',
  freePilotClinics: 3,
  freePilotText: 'أول 3 عيادات على أعلى باقة مجانًا',
  revenue: {
    perStage: [
      { key: 'SUBSCRIBER', nameAr: 'مشترك ميعاد', clinics: 1, monthlyPriceEgp: 249, yearlyPriceEgp: 2490, isVisible: true },
    ],
    expectedMonthlyEgp: 249,
    expectedMonthlyFromYearlyEgp: 208,
    expectedYearlyEgp: 2490,
    missingPrice: [],
    unassignedClinics: 0,
  },
  stages: [
    {
      key: 'START',
      nameAr: 'بداية ميعاد',
      position: 1,
      monthlyPriceEgp: 0,
      yearlyPriceEgp: null,
      isTrial: true,
      isVisible: true,
      plan: 'FREE',
      priceText: 'مجاني لمدة أسبوعين',
      yearlyPriceText: null,
      featureCount: 1,
      enabledCount: 1,
    },
    {
      key: 'SUBSCRIBER',
      nameAr: 'مشترك ميعاد',
      position: 2,
      monthlyPriceEgp: 249,
      yearlyPriceEgp: 2490,
      isTrial: false,
      isVisible: true,
      plan: 'TIER_1',
      priceText: '249 جنيه في الشهر',
      yearlyPriceText: '2490 جنيه في السنة',
      featureCount: 0,
      enabledCount: 0,
    },
    {
      key: 'SUPPORT',
      nameAr: 'دعم ميعاد',
      position: 3,
      monthlyPriceEgp: 400,
      yearlyPriceEgp: null,
      isTrial: false,
      isVisible: false,
      plan: null,
      priceText: '400 جنيه في الشهر',
      yearlyPriceText: null,
      featureCount: 0,
      enabledCount: 0,
    },
  ],
  clinics: [{ id: 'org-1', name: 'عيادة د.مني حسن سعد', plan: 'TIER_1', stageKey: 'SUBSCRIBER' }],
  features: [],
  limits: { stageNameMax: 80, stagePriceMaxEgp: 1000000, reasonMax: 300, setupFeeMaxEgp: 1000000, freePilotClinicsMax: 500 },
};

function harness() {
  const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
  const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
    calls.push({ path, method, body });
    if (method === 'PATCH') return { ok: true, status: 200, data: DATA };
    return { ok: true, status: 200, data: DATA };
  });
  return { call, calls };
}

const lastPatch = (calls: Array<{ method?: string; body?: unknown }>) =>
  calls.filter((entry) => entry.method === 'PATCH').at(-1)?.body as Record<string, unknown>;

describe('«الأسعار» على تاب المراحل', () => {
  it('shows the yearly price he set, and saves a new one with the stage', async () => {
    const { call, calls } = harness();
    render(<PlanStagesPanel call={call} />);

    const yearly = (await screen.findAllByLabelText(/السعر السنوي بالجنيه/))[1] as HTMLInputElement;
    expect(yearly.value).toBe('2490');

    fireEvent.change(yearly, { target: { value: '2790' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'حفظ المرحلة' })[1]);

    await waitFor(() => expect(calls.some((entry) => entry.method === 'PATCH')).toBe(true));
    const body = lastPatch(calls) as { stages: Array<{ key: string; yearlyPriceEgp: number | null; monthlyPriceEgp: number }> };
    expect(body.stages[0].key).toBe('SUBSCRIBER');
    expect(body.stages[0].yearlyPriceEgp).toBe(2790);
    expect(body.stages[0].monthlyPriceEgp).toBe(249);
  });

  it('clears a yearly price to null rather than to zero', async () => {
    const { call, calls } = harness();
    render(<PlanStagesPanel call={call} />);

    const yearly = (await screen.findAllByLabelText(/السعر السنوي بالجنيه/))[1] as HTMLInputElement;
    fireEvent.change(yearly, { target: { value: '' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'حفظ المرحلة' })[1]);

    await waitFor(() => expect(calls.some((entry) => entry.method === 'PATCH')).toBe(true));
    const body = lastPatch(calls) as { stages: Array<{ yearlyPriceEgp: number | null }> };
    expect(body.stages[0].yearlyPriceEgp).toBeNull();
  });

  it('saves the setup fee, and says «بدون رسوم تأسيس» at zero', async () => {
    const { call, calls } = harness();
    render(<PlanStagesPanel call={call} />);

    const fee = (await screen.findByLabelText(/رسوم التأسيس، مرة واحدة/)) as HTMLInputElement;
    expect(fee.value).toBe('0');
    expect(screen.getAllByText(/بدون رسوم تأسيس/).length).toBeGreaterThan(0);

    fireEvent.change(fee, { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ رسوم التأسيس' }));

    await waitFor(() => expect(calls.some((entry) => entry.method === 'PATCH')).toBe(true));
    expect(lastPatch(calls).setupFeeEgp).toBe(500);
  });

  it('clears the setup fee to null, which reads «غير محدد» and is not a free tier', async () => {
    const { call, calls } = harness();
    render(<PlanStagesPanel call={call} />);

    const fee = (await screen.findByLabelText(/رسوم التأسيس، مرة واحدة/)) as HTMLInputElement;
    fireEvent.change(fee, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ رسوم التأسيس' }));

    await waitFor(() => expect(calls.some((entry) => entry.method === 'PATCH')).toBe(true));
    expect(lastPatch(calls).setupFeeEgp).toBeNull();
  });

  it('saves the pilot count, and a blank one sends null instead of zero', async () => {
    const { call, calls } = harness();
    render(<PlanStagesPanel call={call} />);

    const pilot = (await screen.findByLabelText(/أول كام عيادة/)) as HTMLInputElement;
    expect(pilot.value).toBe('3');

    fireEvent.change(pilot, { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ عدد العيادات المجانية' }));
    await waitFor(() => expect(calls.some((entry) => entry.method === 'PATCH')).toBe(true));
    expect(lastPatch(calls).freePilotClinics).toBe(5);

    // The save re-reads the screen, so wait for that read to land before clearing the field: a change made while the
    // read is still in flight would be overwritten by it, and the second save would send the old number.
    await waitFor(() => expect(pilot).toHaveValue('3'));
    fireEvent.change(pilot, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ عدد العيادات المجانية' }));
    await waitFor(() => expect(calls.filter((entry) => entry.method === 'PATCH').length).toBe(2));
    expect(lastPatch(calls).freePilotClinics).toBeNull();
  });

  it('labels a stage that carries no level as a legacy stage, so nobody reuses it as a package', async () => {
    const { call } = harness();
    render(<PlanStagesPanel call={call} />);

    const badge = await screen.findByText('مرحلة قديمة — مش مربوطة بمستوى');
    expect(badge).toBeInTheDocument();
    // Only «دعم ميعاد» carries no level: the free stage is the trial and the paid one carries level one.
    expect(screen.getAllByText('مرحلة قديمة — مش مربوطة بمستوى')).toHaveLength(1);
  });
});

describe('«كارت المرحلة» والأسعار السنوية', () => {
  const STAGE = {
    key: 'SUBSCRIBER',
    nameAr: 'مشترك ميعاد',
    priceText: '249 جنيه في الشهر',
    yearlyPriceText: '2490 جنيه في السنة',
    items: [],
  };

  it('prints the yearly price under the monthly one', () => {
    render(<PlanCard stage={STAGE} />);
    expect(screen.getByText('249 جنيه في الشهر')).toBeInTheDocument();
    expect(screen.getByText('أو 2490 جنيه في السنة')).toBeInTheDocument();
  });

  it('prints no yearly line when he has not set a yearly price', () => {
    render(<PlanCard stage={{ ...STAGE, yearlyPriceText: null }} />);
    expect(screen.getByText('249 جنيه في الشهر')).toBeInTheDocument();
    expect(screen.queryByText(/في السنة/)).toBeNull();
  });

  it('prints no yearly line while prices are switched off for the site', () => {
    render(<PlanCard stage={STAGE} showPrice={false} />);
    expect(screen.queryByText('249 جنيه في الشهر')).toBeNull();
    expect(screen.queryByText(/في السنة/)).toBeNull();
    expect(screen.getByText('السعر بيتحدد بعد التجربة')).toBeInTheDocument();
  });
});
