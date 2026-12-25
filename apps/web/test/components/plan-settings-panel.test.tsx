import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PlanSettingsPanel from '../../app/_components/PlanSettingsPanel';

/**
 * «خطط العيادة والتجربة»: the panel that used to be a sentence in the code.
 *
 * The trial and the three names, with the lines under them, are written here. A level carries no price any more: the
 * monthly price and the switch that publishes it live in «المراحل والميزات», and this screen says so instead of
 * offering a second place to write a number.
 */
const SETTINGS = {
  trialDays: 28,
  trialDaysDefault: 28,
  trialDaysIsDefault: true,
  showPricesOnSite: false,
  levels: [
    { plan: 'FREE', nameAr: 'مجاني', featuresAr: 'مدرج في الدليل وبيستقبل حجز.', nameIsDefault: false, featuresIsDefault: false },
    { plan: 'TIER_1', nameAr: 'المستوى الأول', featuresAr: 'تقارير العيادة وبياناتها.', nameIsDefault: false, featuresIsDefault: false },
    { plan: 'TIER_2', nameAr: 'المستوى الثاني', featuresAr: 'كل اللي في الأول، وأكتر.', nameIsDefault: false, featuresIsDefault: false },
  ],
  limits: { trialDaysMin: 1, trialDaysMax: 365, nameMax: 80, featuresMax: 600 },
};

type Write = { path: string; method?: string; body?: Record<string, unknown> };
const makeCall = (opts: { settings?: unknown; write?: { ok?: boolean; status?: number; data?: unknown } } = {}) => {
  const writes: Write[] = [];
  const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
    if (method === 'PATCH') {
      writes.push({ path, method, body: body as Record<string, unknown> });
      const reply = opts.write ?? {};
      return { ok: reply.ok ?? true, status: reply.status ?? 200, data: reply.data ?? { ...SETTINGS, changed: 1 } };
    }
    return { ok: true, status: 200, data: opts.settings ?? SETTINGS };
  });
  return { call, writes };
};

afterEach(() => {
  vi.clearAllMocks();
});

describe('the plan settings panel', () => {
  it('shows the trial and every level with its own words, and offers no price field at all', async () => {
    const { call } = makeCall();
    render(<PlanSettingsPanel call={call} />);

    const trial = (await screen.findByLabelText('مدة التجربة للعيادة (بالأيام)')) as HTMLInputElement;
    // The shipped 28 is a placeholder, not a value he has to delete first.
    expect(trial.value).toBe('');
    expect(trial.placeholder).toBe('28');

    expect((screen.getByLabelText('اسم المستوى — المستوى الأول') as HTMLInputElement).value).toBe('المستوى الأول');
    expect((screen.getByLabelText('مزايا المستوى — المستوى الأول') as HTMLTextAreaElement).value).toBe('تقارير العيادة وبياناتها.');

    // One price, one home: there is no price input and no price switch on this screen any more.
    expect(screen.queryByLabelText('سعر المستوى — المستوى الأول')).toBeNull();
    expect(screen.queryByLabelText('إظهار الأسعار على الموقع')).toBeNull();
    expect(screen.getByText(/السعر الشهري لم بقى هنا/)).toBeInTheDocument();
  });

  it('saves the trial on its own, with no price in the body', async () => {
    const { call, writes } = makeCall();
    render(<PlanSettingsPanel call={call} />);
    const trial = (await screen.findByLabelText('مدة التجربة للعيادة (بالأيام)')) as HTMLInputElement;

    fireEvent.change(trial, { target: { value: '21' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/plan-settings');
    expect(writes[0].body).toMatchObject({ trialDays: 21 });
    expect(writes[0].body?.reason).toBeUndefined();
    expect(writes[0].body).not.toHaveProperty('showPricesOnSite');
    expect(JSON.stringify(writes[0].body)).not.toContain('monthlyPriceEgp');
    expect(await screen.findByText(/اتحفظ/)).toBeInTheDocument();
  });

  it('sends every level with its name and its lines, and keeps the reason he wrote', async () => {
    const { call, writes } = makeCall();
    render(<PlanSettingsPanel call={call} />);
    const features = (await screen.findByLabelText('مزايا المستوى — المستوى الأول')) as HTMLTextAreaElement;

    fireEvent.change(features, { target: { value: 'تقارير الشهر كله.' } });
    fireEvent.change(screen.getByLabelText('سبب التغيير'), { target: { value: 'نص أوضح' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).toMatchObject({ reason: 'نص أوضح' });
    expect(writes[0].body?.levels).toContainEqual({
      plan: 'TIER_1',
      nameAr: 'المستوى الأول',
      featuresAr: 'تقارير الشهر كله.',
    });
  });

  it('clears the trial back to the shipped length by emptying the field', async () => {
    const { call, writes } = makeCall({
      settings: { ...SETTINGS, trialDays: 21, trialDaysIsDefault: false },
    });
    render(<PlanSettingsPanel call={call} />);
    const trial = (await screen.findByLabelText('مدة التجربة للعيادة (بالأيام)')) as HTMLInputElement;
    expect(trial.value).toBe('21');

    fireEvent.change(trial, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).toMatchObject({ trialDays: null });
  });

  it('shows what the server said when the save is refused', async () => {
    const { call } = makeCall({ write: { ok: false, status: 400, data: { message: 'اسم المستوى أطول من ٨٠ حرف.' } } });
    render(<PlanSettingsPanel call={call} />);
    await screen.findByLabelText('اسم المستوى — المستوى الأول');
    fireEvent.click(screen.getByRole('button', { name: 'احفظ' }));

    expect(await screen.findByText(/أطول من ٨٠ حرف/)).toBeInTheDocument();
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
});
