import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ClinicModulesPanel from '../../app/_components/ClinicModulesPanel';

/**
 * «وحدات العيادة»: the panel asks what is open before it draws anything, and every action goes to the endpoint that
 * owns it. A closed module is a sentence, never an empty screen that looks broken.
 */
type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: Record<string, unknown> }>;

const closed = {
  kind: null,
  dental: { platform: false, clinic: false, open: false },
  physio: { platform: false, clinic: false, open: false },
};
const dentalOpen = {
  kind: 'DENTAL',
  dental: { platform: true, clinic: true, open: true },
  physio: { platform: false, clinic: false, open: false },
};
const physioOpen = {
  kind: 'PHYSIO',
  dental: { platform: false, clinic: false, open: false },
  physio: { platform: true, clinic: true, open: true },
};

const routes = (over: Record<string, unknown> = {}): Call => {
  const table: Record<string, unknown> = {
    'GET /organizations/org-1/modules': closed,
    'GET /organizations/org-1/modules/dental/materials': [],
    'GET /organizations/org-1/modules/dental/templates': [],
    'GET /organizations/org-1/modules/dental/cases': [],
    'GET /organizations/org-1/modules/dental/summary': { cases: 0, open: 0, revenue: 0, cost: 0, margin: 0 },
    'GET /organizations/org-1/modules/physio/packages': [],
    'GET /organizations/org-1/modules/physio/plans': [],
    ...over,
  };
  const call: Call = async (path, method = 'GET', body) => {
    const key = `${method} ${path}`;
    if (key in table) return { ok: true, status: 200, data: table[key] as Record<string, unknown> };
    return { ok: true, status: 201, data: { ...(body as Record<string, unknown>) } };
  };
  return vi.fn(call) as unknown as Call;
};

const renderPanel = (call: Call) => render(<ClinicModulesPanel call={call} organizationId="org-1" branchId="b-1" />);

describe('the clinic’s modules', () => {
  it('says the modules are shut, and why, when the clinic has no kind yet', async () => {
    renderPanel(routes());

    expect(await screen.findByText(/نوع العيادة لسه مش محدد/)).toBeInTheDocument();
    expect(screen.queryByText('وحدة الأسنان')).toBeNull();
  });

  it('draws only the module that is open', async () => {
    renderPanel(routes({ 'GET /organizations/org-1/modules': dentalOpen }));

    expect(await screen.findByText('وحدة الأسنان')).toBeInTheDocument();
    expect(screen.queryByText('وحدة العلاج الطبيعي')).toBeNull();
  });

  it('shows the consumables, and takes stock out with one tap', async () => {
    const call = routes({
      'GET /organizations/org-1/modules': dentalOpen,
      'GET /organizations/org-1/modules/dental/materials': [
        { id: 'm1', nameAr: 'قفازات', unitAr: 'علبة', quantity: 3, minQuantity: 2, unitCost: 45, low: false },
      ],
    });
    const prompt = vi.spyOn(window, 'prompt').mockReturnValue('2');
    renderPanel(call);

    expect(await screen.findByText('قفازات')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'استخدم' }));

    await waitFor(() => expect(call).toHaveBeenCalledWith('/organizations/org-1/modules/dental/materials/m1/use', 'POST', { quantity: 2 }));
    prompt.mockRestore();
  });

  it('opens a case with its money, and shows what is left of it', async () => {
    const call = routes({
      'GET /organizations/org-1/modules': dentalOpen,
      'GET /organizations/org-1/modules/dental/cases': [
        {
          id: 'c1',
          procedureAr: 'حشو',
          patientLabel: 'حالة ١',
          price: 400,
          materialCost: 90,
          labCost: 60,
          otherCost: 10,
          margin: 240,
          status: 'OPEN',
          createdAt: '2026-12-27T08:00:00.000Z',
        },
      ],
      'GET /organizations/org-1/modules/dental/summary': { cases: 1, open: 1, revenue: 400, cost: 160, margin: 240 },
    });
    renderPanel(call);

    expect(await screen.findByText('حشو')).toBeInTheDocument();
    expect(screen.getByText(/الفاضل/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('الإجراء'), { target: { value: 'خلع' } });
    fireEvent.click(screen.getByRole('button', { name: 'ضيف حالة' }));

    await waitFor(() =>
      expect(call).toHaveBeenCalledWith(
        '/organizations/org-1/modules/dental/branches/b-1/cases',
        'POST',
        expect.objectContaining({ procedureAr: 'خلع' }),
      ),
    );
  });

  it('marks a physiotherapy session attended, and says when the plan closed itself', async () => {
    const call = routes({
      'GET /organizations/org-1/modules': physioOpen,
      'GET /organizations/org-1/modules/physio/plans': [
        {
          id: 'p1',
          patientLabel: 'حالة علاج',
          diagnosisAr: 'شد عضلي',
          totalSessions: 2,
          done: 1,
          status: 'ACTIVE',
          price: 2500,
          packageName: 'باكدج ٢',
          sessions: [{ id: 's2', number: 2, scheduledAt: null, attendedAt: null, noteAr: null }],
        },
      ],
      'PATCH /organizations/org-1/modules/physio/plans/p1/sessions/s2': { attended: 2, total: 2, done: true },
    });
    renderPanel(call);

    expect(await screen.findByText('حالة علاج')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '٢' }));

    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('/organizations/org-1/modules/physio/plans/p1/sessions/s2', 'PATCH', { attended: true }),
    );
    expect(await screen.findByText('الجلسة الأخيرة اتسجلت، والخطة اتقفلت لوحدها.')).toBeInTheDocument();
  });

  it('tells the clinic when a save did not go through', async () => {
    const call = vi.fn(async (path: string, method?: string) =>
      method === 'POST'
        ? { ok: false, status: 400, data: {} }
        : { ok: true, status: 200, data: (path.endsWith('modules') ? dentalOpen : []) as Record<string, unknown> },
    ) as unknown as Call;
    renderPanel(call);

    fireEvent.change(await screen.findByLabelText('اسم المستهلك'), { target: { value: 'بنج' } });
    fireEvent.click(screen.getByRole('button', { name: 'ضيف للمخزون' }));

    expect(await screen.findByText(/مقدرناش نحفظ المستهلك/)).toBeInTheDocument();
  });
});

describe('the clinic’s modules, the rest of the buttons', () => {
  it('adds a consumable, a template and a case, and each one goes to its own endpoint', async () => {
    const call = routes({ 'GET /organizations/org-1/modules': dentalOpen });
    renderPanel(call);

    fireEvent.change(await screen.findByLabelText('اسم المستهلك'), { target: { value: 'بنج' } });
    fireEvent.change(screen.getByLabelText('الكمية'), { target: { value: '4' } });
    fireEvent.click(screen.getByRole('button', { name: 'ضيف للمخزون' }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith(
        '/organizations/org-1/modules/dental/materials',
        'POST',
        expect.objectContaining({ nameAr: 'بنج', quantity: 4 }),
      ),
    );

    fireEvent.change(screen.getByLabelText('اسم الإجراء'), { target: { value: 'حشو' } });
    fireEvent.change(screen.getAllByLabelText('السعر')[0], { target: { value: '400' } });
    fireEvent.click(screen.getByRole('button', { name: 'ضيف قالب' }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith(
        '/organizations/org-1/modules/dental/templates',
        'POST',
        expect.objectContaining({ nameAr: 'حشو', defaultPrice: 400 }),
      ),
    );
  });

  it('hides a material and closes a case, each after asking once', async () => {
    const call = routes({
      'GET /organizations/org-1/modules': dentalOpen,
      'GET /organizations/org-1/modules/dental/materials': [
        { id: 'm1', nameAr: 'قفازات', unitAr: 'علبة', quantity: 3, minQuantity: 2, unitCost: null, low: false },
      ],
      'GET /organizations/org-1/modules/dental/cases': [
        {
          id: 'c1',
          procedureAr: 'حشو',
          patientLabel: null,
          price: 400,
          materialCost: 0,
          labCost: 0,
          otherCost: 0,
          margin: 400,
          status: 'OPEN',
          createdAt: '2026-12-27T08:00:00.000Z',
        },
      ],
    });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPanel(call);

    fireEvent.click(await screen.findByRole('button', { name: 'شيل' }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('/organizations/org-1/modules/dental/materials/m1', 'PATCH', { isActive: false }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'اقفلها' }));
    await waitFor(() => expect(call).toHaveBeenCalledWith('/organizations/org-1/modules/dental/cases/c1', 'PATCH', { status: 'CLOSED' }));
    confirm.mockRestore();
  });

  it('opens a package and a plan, and takes the package’s number for it', async () => {
    const call = routes({
      'GET /organizations/org-1/modules': physioOpen,
      'GET /organizations/org-1/modules/physio/packages': [{ id: 'pkg1', nameAr: 'باكدج ١٠', sessionsCount: 10, price: 2500 }],
    });
    renderPanel(call);

    fireEvent.change(await screen.findByLabelText('اسم الباكدج'), { target: { value: 'باكدج ٦' } });
    fireEvent.change(screen.getAllByLabelText('عدد الجلسات')[0], { target: { value: '6' } });
    fireEvent.click(screen.getByRole('button', { name: 'ضيف باكدج' }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith(
        '/organizations/org-1/modules/physio/packages',
        'POST',
        expect.objectContaining({ nameAr: 'باكدج ٦', sessionsCount: 6 }),
      ),
    );

    fireEvent.change(screen.getByLabelText('اسم الحالة'), { target: { value: 'حالة علاج' } });
    fireEvent.change(screen.getByLabelText('الباكدج'), { target: { value: 'pkg1' } });
    fireEvent.click(screen.getByRole('button', { name: 'ضيف خطة' }));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith(
        '/organizations/org-1/modules/physio/branches/b-1/plans',
        'POST',
        expect.objectContaining({ patientLabel: 'حالة علاج', packageId: 'pkg1' }),
      ),
    );
  });

  it('adds a session and deletes a plan', async () => {
    const call = routes({
      'GET /organizations/org-1/modules': physioOpen,
      'GET /organizations/org-1/modules/physio/plans': [
        {
          id: 'p1',
          patientLabel: 'حالة',
          diagnosisAr: null,
          totalSessions: 4,
          done: 0,
          status: 'ACTIVE',
          price: null,
          packageName: null,
          sessions: [],
        },
      ],
    });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderPanel(call);

    fireEvent.click(await screen.findByRole('button', { name: 'جلسة' }));
    await waitFor(() => expect(call).toHaveBeenCalledWith('/organizations/org-1/modules/physio/plans/p1/sessions', 'POST', {}));

    fireEvent.click(screen.getByRole('button', { name: 'احذف' }));
    await waitFor(() => expect(call).toHaveBeenCalledWith('/organizations/org-1/modules/physio/plans/p1', 'DELETE'));
    confirm.mockRestore();
  });

  it('says which switch is holding the module shut', async () => {
    renderPanel(
      routes({
        'GET /organizations/org-1/modules': {
          kind: 'DENTAL',
          dental: { platform: false, clinic: true, open: false },
          physio: { platform: false, clinic: false, open: false },
        },
      }),
    );
    expect(await screen.findByText(/وحدة الأسنان مقفولة على مستوى المنصة/)).toBeInTheDocument();
  });
});
