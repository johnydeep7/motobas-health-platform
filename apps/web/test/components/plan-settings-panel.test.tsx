import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PlanSettingsPanel from '../../app/_components/PlanSettingsPanel';

/**
 * «خطط العيادة والتجربة»: the panel that used to be a sentence in the code.
 *
 * The trial, the three names, the lines under them and the monthly price are all written here. A price that is not set
 * says «غير محدد» and is never filled in for him, and a price that moves is refused until he writes why.
 */
const SETTINGS = {
  trialDays: 28,
  trialDaysDefault: 28,
  trialDaysIsDefault: true,
  showPricesOnSite: false,
  levels: [
    { plan: 'FREE', nameAr: 'مجاني', featuresAr: 'مدرج في الدليل وبيستقبل حجز.', monthlyPriceEgp: null, priceIsSet: false },
    { plan: 'TIER_1', nameAr: 'المستوى الأول', featuresAr: 'تقارير العيادة وبياناتها.', monthlyPriceEgp: 450, priceIsSet: true },
    { plan: 'TIER_2', nameAr: 'المستوى الثاني', featuresAr: 'كل اللي في الأول، وأكتر.', monthlyPriceEgp: null, priceIsSet: false },
  ],
  revenue: {
    perPlan: [
      { plan: 'FREE', nameAr: 'مجاني', clinics: 2, monthlyPriceEgp: null },
      { plan: 'TIER_1', nameAr: 'المستوى الأول', clinics: 1, monthlyPriceEgp: 450 },
      { plan: 'TIER_2', nameAr: 'المستوى الثاني', clinics: 0, monthlyPriceEgp: null },
    ],
    expectedMonthlyEgp: 450,
    missingPrice: ['FREE'],
  },
  limits: { trialDaysMin: 1, trialDaysMax: 365, priceMaxEgp: 1_000_000, nameMax: 80, featuresMax: 600 },
};

type Write = { path: string; method?: string; body?: Record<string, unknown> };
const makeCall = (opts: { settings?: unknown; write?: { ok?: boolean; status?: number; data?: unknown } } = {}) => {
  const writes: Write[] = [];
  const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
    if (method === 'PATCH') {
      writes.push({ path, method, body: body as Record<string, unknown> });
      const reply = opts.write ?? {};
      return { ok: reply.ok ?? true, status: reply.status ?? 200, data: reply.data ?? { ...SETTINGS, changed: 2 } };
    }
    return { ok: true, status: 200, data: opts.settings ?? SETTINGS };
  });
  return { call, writes };
};

afterEach(() => {
  vi.clearAllMocks();
});

describe('the plan settings panel', () => {
  it('shows the trial, the switch, and every level with its own words and its saved price', async () => {
    const { call } = makeCall();
    render(<PlanSettingsPanel call={call} />);

    const trial = (await screen.findByLabelText('مدة التجربة للعيادة (بالأيام)')) as HTMLInputElement;
    // The shipped 28 is a placeholder, not a value he has to delete first.
    expect(trial.value).toBe('');
    expect(trial.placeholder).toBe('28');

    const toggle = screen.getByLabelText('إظهار الأسعار على الموقع') as HTMLInputElement;
    expect(toggle.checked).toBe(false);

    expect((screen.getByLabelText('اسم المستوى — المستوى الأول') as HTMLInputElement).value).toBe('المستوى الأول');
    expect((screen.getByLabelText('مزايا المستوى — المستوى الأول') as HTMLTextAreaElement).value).toBe('تقارير العيادة وبياناتها.');
    expect((screen.getByLabelText('سعر المستوى — المستوى الأول') as HTMLInputElement).value).toBe('450');
    expect(screen.getByText(/المحفوظ دلوقتي: 450 جنيه في الشهر/)).toBeInTheDocument();
    expect(screen.getAllByText(/غير محدد/).length).toBeGreaterThan(0);
  });

  it('saves the trial and the switch without a reason, because no price moved', async () => {
    const { call, writes } = makeCall();
    render(<PlanSettingsPanel call={call} />);
    const trial = (await screen.findByLabelText('مدة التجربة للعيادة (بالأيام)')) as HTMLInputElement;

    fireEvent.change(trial, { target: { value: '21' } });
    fireEvent.click(screen.getByLabelText('إظهار الأسعار على الموقع'));
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/plan-settings');
    expect(writes[0].body).toMatchObject({ trialDays: 21, showPricesOnSite: true });
    expect(writes[0].body?.reason).toBeUndefined();
    expect(await screen.findByText(/اتحفظ/)).toBeInTheDocument();
  });

  it('refuses to save a price change with no reason, before it reaches the server', async () => {
    const { call, writes } = makeCall();
    render(<PlanSettingsPanel call={call} />);
    const price = (await screen.findByLabelText('سعر المستوى — المستوى الأول')) as HTMLInputElement;

    fireEvent.change(price, { target: { value: '500' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    expect(await screen.findByText(/غيّرت سعر مستوى\. اكتب السبب الأول/)).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('saves the price once the reason is written, and sends the whole level', async () => {
    const { call, writes } = makeCall({
      write: { data: { ...SETTINGS, levels: SETTINGS.levels.map((l) => (l.plan === 'TIER_1' ? { ...l, monthlyPriceEgp: 500 } : l)) } },
    });
    render(<PlanSettingsPanel call={call} />);
    const price = (await screen.findByLabelText('سعر المستوى — المستوى الأول')) as HTMLInputElement;

    fireEvent.change(price, { target: { value: '500' } });
    fireEvent.change(screen.getByLabelText('سبب التغيير'), { target: { value: 'زيادة من يناير' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).toMatchObject({ reason: 'زيادة من يناير' });
    expect(writes[0].body?.levels).toContainEqual({
      plan: 'TIER_1',
      nameAr: 'المستوى الأول',
      featuresAr: 'تقارير العيادة وبياناتها.',
      monthlyPriceEgp: 500,
    });
    expect(await screen.findByText(/المحفوظ دلوقتي: 500 جنيه في الشهر/)).toBeInTheDocument();
  });

  it('clears a price back to «غير محدد» by emptying the field, and keeps the reason with it', async () => {
    const { call, writes } = makeCall();
    render(<PlanSettingsPanel call={call} />);
    const price = (await screen.findByLabelText('سعر المستوى — المستوى الأول')) as HTMLInputElement;

    fireEvent.change(price, { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('سبب التغيير'), { target: { value: 'السعر لسه مش نهائي' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body?.levels).toContainEqual(expect.objectContaining({ plan: 'TIER_1', monthlyPriceEgp: null }));
  });

  it('refuses a price that is not a whole number instead of sending it', async () => {
    const { call, writes } = makeCall();
    render(<PlanSettingsPanel call={call} />);
    const price = (await screen.findByLabelText('سعر المستوى — المستوى الثاني')) as HTMLInputElement;

    fireEvent.change(price, { target: { value: '450.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    expect(await screen.findByText(/لازم يكون رقم صحيح بالجنيه/)).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('shows what the server said when the save is refused', async () => {
    const { call } = makeCall({ write: { ok: false, status: 400, data: { message: 'تغيير سعر مستوى لازم معاه سبب مكتوب' } } });
    render(<PlanSettingsPanel call={call} />);
    const price = (await screen.findByLabelText('سعر المستوى — المستوى الأول')) as HTMLInputElement;

    fireEvent.change(price, { target: { value: '600' } });
    fireEvent.change(screen.getByLabelText('سبب التغيير'), { target: { value: 'لأني قلت' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    expect(await screen.findByText(/لازم معاه سبب مكتوب/)).toBeInTheDocument();
  });

  it('keeps the confirmation, and what he typed, when the panel around it re-renders', async () => {
    // The panel around this one hands it a new `call` on every render. A screen that re-read on that would wipe the
    // confirmation he just got and replace anything he had typed with the server's copy.
    const api = vi.fn(async (_path: string, method?: string, _body?: unknown) =>
      method === 'PATCH'
        ? { ok: true, status: 200, data: { ...SETTINGS, trialDays: 21, trialDaysIsDefault: false, changed: 1 } }
        : { ok: true, status: 200, data: SETTINGS },
    );
    function Shell() {
      const [, setTick] = useState(0);
      return (
        <div>
          <button type="button" onClick={() => setTick((n) => n + 1)}>
            أعد الرسم
          </button>
          <PlanSettingsPanel call={(path, method, body) => api(path, method, body)} />
        </div>
      );
    }
    render(<Shell />);

    const trial = (await screen.findByLabelText('مدة التجربة للعيادة (بالأيام)')) as HTMLInputElement;
    fireEvent.change(trial, { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));
    await screen.findByText(/اتحفظ/);
    const reads = api.mock.calls.filter((call) => call[1] === undefined).length;

    fireEvent.click(screen.getByRole('button', { name: 'أعد الرسم' }));

    expect(screen.getByText(/اتحفظ/)).toBeInTheDocument();
    expect((screen.getByLabelText('مدة التجربة للعيادة (بالأيام)') as HTMLInputElement).value).toBe('21');
    expect(api.mock.calls.filter((call) => call[1] === undefined).length).toBe(reads);
  });

  it('says it could not read the settings instead of drawing an empty form', async () => {
    const call = vi.fn(async () => ({ ok: false, status: 500, data: {} }));
    render(<PlanSettingsPanel call={call} />);
    expect(await screen.findByText(/مقدرتش أجيب إعدادات الخطط/)).toBeInTheDocument();
  });

  it('adds the prices up into the expected monthly revenue, and names the level whose price is missing', async () => {
    const { call } = makeCall();
    render(<PlanSettingsPanel call={call} />);
    expect(await screen.findByText(/الإيراد المتوقع شهريًا من الخطط: 450 جنيه/)).toBeInTheDocument();
    expect(screen.getByText(/ناقص: المستوى المجاني عليه عيادات وسعره غير محدد/)).toBeInTheDocument();
  });

  it('tells him the site is not showing the prices while the switch is off', async () => {
    const { call } = makeCall();
    render(<PlanSettingsPanel call={call} />);
    expect(await screen.findAllByText(/مش بيظهر على الموقع/)).toHaveLength(3);
  });
});
