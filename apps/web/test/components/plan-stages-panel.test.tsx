import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PlanStagesPanel from '../../app/_components/PlanStagesPanel';

/**
 * «المراحل والميزات»: the one screen that owns the packages. These tests cover the two controls that decide what a
 * clinic reads — the order of the stages and the order of the features inside a stage — because the first four features
 * of a stage are the four lines on its card, and a list nobody can reorder is a list that gets changed in code.
 */
const DATA = {
  trialDays: 14,
  showPricesOnSite: false,
  revenue: {
    perStage: [
      { key: 'START', nameAr: 'بداية ميعاد', clinics: 2, monthlyPriceEgp: 0, isVisible: true },
      { key: 'SUBSCRIBER', nameAr: 'مشترك ميعاد', clinics: 1, monthlyPriceEgp: null, isVisible: true },
    ],
    expectedMonthlyEgp: 0,
    missingPrice: ['SUBSCRIBER'],
    unassignedClinics: 1,
  },
  stages: [
    {
      key: 'START',
      nameAr: 'بداية ميعاد',
      position: 1,
      monthlyPriceEgp: 0,
      isTrial: true,
      isVisible: true,
      priceText: 'مجاني لمدة أسبوعين',
      featureCount: 2,
      enabledCount: 2,
    },
    {
      key: 'SUBSCRIBER',
      nameAr: 'مشترك ميعاد',
      position: 2,
      monthlyPriceEgp: 200,
      isTrial: false,
      isVisible: true,
      priceText: '200 جنيه في الشهر',
      featureCount: 1,
      enabledCount: 1,
    },
  ],
  clinics: [
    { id: 'org-1', name: 'عيادة د.مني حسن سعد', plan: 'FREE', stageKey: 'START' },
    { id: 'org-2', name: 'معمل المرشدي', plan: 'TIER_1', stageKey: 'SUBSCRIBER' },
  ],
  features: [
    {
      key: 'FACILITY_CARD',
      nameAr: 'البطاقة الكبيرة',
      lineAr: 'بطاقة كاملة',
      stageKey: 'START',
      position: 0,
      isEnabled: true,
      knownToCode: true,
    },
    {
      key: 'SPECIALTY_BROWSE',
      nameAr: 'تصفح التخصصات',
      lineAr: 'تصفح الدليل بالتخصصات',
      stageKey: 'START',
      position: 1,
      isEnabled: true,
      knownToCode: true,
    },
    {
      key: 'HOURLY_REPORTS',
      nameAr: 'تقرير الساعة',
      lineAr: 'تقرير الحجوزات بالساعة',
      stageKey: 'SUBSCRIBER',
      position: 2,
      isEnabled: true,
      knownToCode: true,
    },
  ],
};

function harness() {
  const calls: Array<{ path: string; method?: string; body?: unknown }> = [];
  const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
    calls.push({ path, method, body });
    if (method === 'PATCH') return { ok: true, status: 200, data: {} };
    return { ok: true, status: 200, data: DATA };
  });
  return { call, calls };
}

describe('«المراحل والميزات»', () => {
  it('shows the order of each stage and saves a new one', async () => {
    const { call, calls } = harness();
    render(<PlanStagesPanel call={call} />);

    // One order field per stage, in the order the stages climb.
    const [order] = await screen.findAllByLabelText(/الترتيب/);
    expect(order).toHaveValue('1');
    fireEvent.change(order, { target: { value: '3' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'حفظ المرحلة' })[0]);

    await waitFor(() => expect(calls.some((entry) => entry.method === 'PATCH')).toBe(true));
    const patch = calls.find((entry) => entry.method === 'PATCH')!;
    const body = patch.body as { stages: Array<{ key: string; position?: number }> };
    expect(body.stages[0].key).toBe('START');
    expect(body.stages[0].position).toBe(3);
  });

  it('moves a feature one step down inside its own stage', async () => {
    const { call, calls } = harness();
    render(<PlanStagesPanel call={call} />);

    const down = await screen.findByLabelText('أخّر «البطاقة الكبيرة» في القائمة');
    fireEvent.click(down);

    await waitFor(() => expect(calls.some((entry) => entry.method === 'PATCH')).toBe(true));
    const body = calls.find((entry) => entry.method === 'PATCH')!.body as { features: Array<{ key: string; position: number }> };
    expect(body.features).toEqual([
      { key: 'FACILITY_CARD', position: 1 },
      { key: 'SPECIALTY_BROWSE', position: 0 },
    ]);
  });

  it('cannot move the first feature up or the last one down', async () => {
    const { call } = harness();
    render(<PlanStagesPanel call={call} />);

    expect(await screen.findByLabelText('قدّم «البطاقة الكبيرة» في القائمة')).toBeDisabled();
    expect(screen.getByLabelText('أخّر «تصفح التخصصات» في القائمة')).toBeDisabled();
  });

  it('lists the clinics on each stage and moves one to another package', async () => {
    const { call, calls } = harness();
    render(<PlanStagesPanel call={call} />);

    // The clinic on the first stage is listed under it, and the header counts it.
    expect(await screen.findByText('عيادة د.مني حسن سعد')).toBeInTheDocument();
    // One clinic on each of the two stages, counted in both headers.
    expect(screen.getAllByText((text) => text.includes('1 عيادة'))).toHaveLength(2);

    const row = screen.getByText('عيادة د.مني حسن سعد').closest('li')!;
    fireEvent.change(row.querySelector('select')!, { target: { value: 'SUBSCRIBER' } });

    await waitFor(() => expect(calls.some((entry) => entry.method === 'PATCH')).toBe(true));
    const body = calls.find((entry) => entry.method === 'PATCH')!.body as {
      assignments: Array<{ organizationId: string; stageKey: string }>;
    };
    expect(body.assignments).toEqual([{ organizationId: 'org-1', stageKey: 'SUBSCRIBER' }]);

    // The clinic is drawn under its new package even when the read that comes after the save still answers with the old
    // one: a dropdown showing the stage the clinic just left reads like nothing happened. The row moves to the other
    // section, so it is found again rather than reused.
    await waitFor(() => {
      const moved = screen.getByText('عيادة د.مني حسن سعد').closest('li')!;
      expect(moved.querySelector('select')).toHaveValue('SUBSCRIBER');
    });
  });

  it('draws no percentage anywhere on the screen', async () => {
    const { call } = harness();
    render(<PlanStagesPanel call={call} />);
    await screen.findAllByLabelText(/الترتيب/);
    expect(document.body.textContent).not.toMatch(/%|٪/);
  });

  it('turns the one price switch on for the whole site, and says what that did', async () => {
    const { call, calls } = harness();
    render(<PlanStagesPanel call={call} />);

    const toggle = (await screen.findByLabelText('إظهار الأسعار على الموقع')) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    fireEvent.click(toggle);

    await waitFor(() =>
      expect(calls.some((entry) => (entry.body as { showPricesOnSite?: boolean })?.showPricesOnSite === true)).toBe(true),
    );
    expect(calls[0].path).toBe('/manage/plan-stages');
    expect(await screen.findByText(/الأسعار بقت تظهر على الموقع/)).toBeInTheDocument();
  });

  it('shows the expected revenue from the stage prices, and names a stage with clinics and no price', async () => {
    const { call } = harness();
    render(<PlanStagesPanel call={call} />);

    expect(await screen.findByText(/الإيراد المتوقع شهريًا من المراحل: 0 جنيه/)).toBeInTheDocument();
    expect(screen.getByText(/ناقص: مشترك ميعاد عليها عيادات وسعرها غير محدد/)).toBeInTheDocument();
    expect(screen.getByText(/عيادات على مستوى مش مربوط بمرحلة \(مش داخلة في الحساب\): 1/)).toBeInTheDocument();
  });
});

describe('«حدود الباقة المجانية» في اللوحة', () => {
  it('saves the free stage branch cap', async () => {
    const { call, calls } = harness();
    render(<PlanStagesPanel call={call} />);

    const field = await screen.findByLabelText(/عدد الفروع/);
    fireEvent.change(field, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ حد الفروع' }));

    await waitFor(() => expect(calls.some((entry) => entry.method === 'PATCH')).toBe(true));
    const body = calls.find((entry) => entry.method === 'PATCH')!.body as { freeBranchCap?: number | null };
    expect(body.freeBranchCap).toBe(2);
  });

  it('saves the free stage staff cap, and an empty field puts the shipped default back', async () => {
    const { call, calls } = harness();
    render(<PlanStagesPanel call={call} />);

    const field = await screen.findByLabelText(/حسابات الفريق/);
    fireEvent.change(field, { target: { value: '5' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ حد حسابات الفريق' }));
    await waitFor(() => expect(calls.some((entry) => entry.method === 'PATCH')).toBe(true));
    const first = calls.find((entry) => entry.method === 'PATCH')!.body as { freeStaffCap?: number | null };
    expect(first.freeStaffCap).toBe(5);

    // Empty means «ارجع للافتراضي اللي بنشحن بيه», not zero.
    fireEvent.change(field, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ حد حسابات الفريق' }));
    await waitFor(() => expect(calls.filter((entry) => entry.method === 'PATCH')).toHaveLength(2));
    const second = calls.filter((entry) => entry.method === 'PATCH')[1].body as { freeStaffCap?: number | null };
    expect(second.freeStaffCap).toBeNull();
  });
});
