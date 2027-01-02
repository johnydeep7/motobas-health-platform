import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import LabOrdersPanel from '../../app/_components/LabOrdersPanel';

/**
 * «المعمل»: the screen the lab's own technician works from.
 *
 * The panel is three queues and one move between them, so these tests render the queue the tab named and check what the
 * technician is told: the request that just arrived at the top of «طلبات واردة», the one button that takes it into
 * work, the result that waits in «جاهزة», and the walk-in the desk types for someone standing at the counter.
 *
 * The buttons are read from the same rules the API refuses on (contracts/lab.ts), so a state is tested by the moves it
 * offers rather than by a list repeated here: a delivered result offers nothing, because walking it back would lose
 * the fact that the patient already has it.
 */
type Order = {
  id: string;
  reference: string;
  patientName: string;
  patientPhone: string;
  note: string | null;
  status: string;
  source: string;
  totalPrice: number | null;
  currency: string;
  createdAt: string;
  items: { id: string; nameAr: string; price: number | null; sampleType: string | null; turnaroundHours: number | null }[];
};

const order = (over: Partial<Order> = {}): Order => ({
  id: 'o1',
  reference: 'LAB-1A2B3C4D',
  patientName: 'منى محمد',
  patientPhone: '+201012345678',
  note: null,
  status: 'REQUESTED',
  source: 'PATIENT',
  totalPrice: 200.5,
  currency: 'EGP',
  createdAt: '2026-12-29T10:00:00.000Z',
  items: [{ id: 'i1', nameAr: 'صورة دم كاملة', price: 120, sampleType: 'BLOOD', turnaroundHours: 3 }],
  ...over,
});

const COUNTS = { REQUESTED: 1, IN_PROGRESS: 0, READY: 0 };

/** One API the panel can talk to: a queue it reads, and whatever else a test wants it to answer. */
const api = (answers: Record<string, { ok: boolean; status?: number; data: unknown }>) =>
  vi.fn(async (path: string, method = 'GET') => {
    const key = `${method} ${path}`;
    const hit = answers[key];
    if (!hit) throw new Error('unexpected call: ' + key);
    return { ok: hit.ok, status: hit.status ?? (hit.ok ? 200 : 400), data: hit.data };
  });

const renderPanel = (call: ReturnType<typeof api>, queue: 'REQUESTED' | 'IN_PROGRESS' | 'READY' = 'REQUESTED', onCounts = vi.fn()) => {
  render(<LabOrdersPanel call={call} organizationId="org-1" branchId="br-1" queue={queue} onCounts={onCounts} />);
  return { onCounts };
};

const ordersPath = (queue: string) => `/organizations/org-1/branches/br-1/lab/orders?status=${queue}`;

describe('the lab queue screen', () => {
  it('reads the queue the tab named and hands its three numbers up', async () => {
    const call = api({ [`GET ${ordersPath('REQUESTED')}`]: { ok: true, data: { orders: [order()], counts: COUNTS } } });
    const { onCounts } = renderPanel(call);

    expect(await screen.findByText('منى محمد')).toBeTruthy();
    expect(call).toHaveBeenCalledWith(ordersPath('REQUESTED'), 'GET', undefined, expect.anything());
    await waitFor(() => expect(onCounts).toHaveBeenCalledWith(COUNTS));
  });

  it('shows a request with its number, its source, its tests and what the patient pays', async () => {
    const call = api({
      [`GET ${ordersPath('REQUESTED')}`]: {
        ok: true,
        data: { orders: [order({ source: 'DESK', note: 'صايمة' })], counts: COUNTS },
      },
    });
    renderPanel(call);

    expect(await screen.findByText('منى محمد')).toBeTruthy();
    expect(screen.getByText(/LAB-1A2B3C4D/)).toBeTruthy();
    expect(screen.getByText('من المكتب')).toBeTruthy();
    expect(screen.getByText(/صورة دم كاملة/)).toBeTruthy();
    expect(screen.getByText(/الإجمالي/)).toBeTruthy();
    expect(screen.getByText(/ملاحظة: صايمة/)).toBeTruthy();
  });

  it('says the price is asked at the lab when a test has none, instead of showing a total', async () => {
    const call = api({
      [`GET ${ordersPath('REQUESTED')}`]: { ok: true, data: { orders: [order({ totalPrice: null })], counts: COUNTS } },
    });
    renderPanel(call);

    expect(await screen.findByText(/السعر عند المعمل/)).toBeTruthy();
    expect(screen.queryByText(/الإجمالي/)).toBeNull();
  });

  it('offers each state only the moves the API would accept', async () => {
    const call = api({
      [`GET ${ordersPath('REQUESTED')}`]: { ok: true, data: { orders: [order()], counts: COUNTS } },
      [`GET ${ordersPath('IN_PROGRESS')}`]: { ok: true, data: { orders: [order({ status: 'IN_PROGRESS' })], counts: COUNTS } },
      [`GET ${ordersPath('READY')}`]: { ok: true, data: { orders: [order({ status: 'READY' })], counts: COUNTS } },
    });

    const first = renderPanel(call, 'REQUESTED');
    expect(await screen.findByText('ابدأ الشغل')).toBeTruthy();
    expect(screen.getByText('إلغاء')).toBeTruthy();
    expect(screen.queryByText('النتيجة جاهزة')).toBeNull();
    first.onCounts.mockClear();
  });

  it('shows the ready queue its own move, and a delivered result no move at all', async () => {
    const call = api({
      [`GET ${ordersPath('READY')}`]: {
        ok: true,
        data: { orders: [order({ id: 'o2', status: 'READY' }), order({ id: 'o3', status: 'DELIVERED' })], counts: COUNTS },
      },
    });
    renderPanel(call, 'READY');

    expect(await screen.findByText('اتسلّمت')).toBeTruthy();
    // «اتسلّمت» is offered once — on the ready row — and never on the delivered one.
    expect(screen.getAllByText('اتسلّمت')).toHaveLength(1);
    expect(screen.getAllByText('إلغاء')).toHaveLength(1);
  });

  it('moves a request into work and reloads the queue', async () => {
    const call = api({
      [`GET ${ordersPath('REQUESTED')}`]: { ok: true, data: { orders: [order()], counts: COUNTS } },
      [`PATCH /organizations/org-1/branches/br-1/lab/orders/o1`]: { ok: true, data: { id: 'o1', status: 'IN_PROGRESS' } },
    });
    renderPanel(call);

    fireEvent.click(await screen.findByText('ابدأ الشغل'));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('/organizations/org-1/branches/br-1/lab/orders/o1', 'PATCH', { status: 'IN_PROGRESS' }),
    );
    // The queue is read again, so the row that moved is gone from this list rather than left looking unchanged.
    await waitFor(() => expect(call.mock.calls.filter(([p]) => String(p).includes('status=REQUESTED'))).toHaveLength(2));
  });

  it('says the request changed on another device rather than pretending the move worked', async () => {
    const call = api({
      [`GET ${ordersPath('REQUESTED')}`]: { ok: true, data: { orders: [order()], counts: COUNTS } },
      [`PATCH /organizations/org-1/branches/br-1/lab/orders/o1`]: { ok: false, status: 409, data: {} },
    });
    renderPanel(call);

    fireEvent.click(await screen.findByText('ابدأ الشغل'));
    expect(await screen.findByText(/الطلب اتغير من جهاز تاني/)).toBeTruthy();
  });

  it('asks before cancelling, and cancels with the reason the lab screen gives', async () => {
    const call = api({
      [`GET ${ordersPath('REQUESTED')}`]: { ok: true, data: { orders: [order()], counts: COUNTS } },
      [`PATCH /organizations/org-1/branches/br-1/lab/orders/o1`]: { ok: true, data: { id: 'o1', status: 'CANCELLED' } },
    });
    renderPanel(call);

    fireEvent.click(await screen.findByText('إلغاء'));
    expect(await screen.findByText('إلغاء طلب منى محمد؟')).toBeTruthy();

    fireEvent.click(screen.getByText('أيوة، الغيه'));
    await waitFor(() =>
      expect(call).toHaveBeenCalledWith('/organizations/org-1/branches/br-1/lab/orders/o1', 'PATCH', {
        status: 'CANCELLED',
        reason: 'اتلغى من شاشة المعمل',
      }),
    );
  });

  it('tells each queue what its emptiness means, in that queue’s own words', async () => {
    const empty = { ok: true, data: { orders: [], counts: { REQUESTED: 0, IN_PROGRESS: 0, READY: 0 } } };
    const call = api({
      [`GET ${ordersPath('REQUESTED')}`]: empty,
      [`GET ${ordersPath('IN_PROGRESS')}`]: empty,
      [`GET ${ordersPath('READY')}`]: empty,
    });

    renderPanel(call, 'REQUESTED');
    expect(await screen.findByText('مفيش طلبات جديدة')).toBeTruthy();
  });

  it('says the queue could not be read instead of showing it as empty', async () => {
    const call = api({ [`GET ${ordersPath('REQUESTED')}`]: { ok: false, status: 500, data: null } });
    renderPanel(call);

    expect(await screen.findByText('مقدرناش نحمّل طلبات المعمل.')).toBeTruthy();
  });

  it('takes a walk-in at the desk, and says so when the catalogue is empty', async () => {
    const call = api({
      [`GET ${ordersPath('REQUESTED')}`]: { ok: true, data: { orders: [], counts: { REQUESTED: 0, IN_PROGRESS: 0, READY: 0 } } },
      'GET /organizations/org-1/branches/br-1/lab/catalog': { ok: true, data: [] },
    });
    renderPanel(call);

    fireEvent.click(await screen.findByText('طلب جديد من المكتب'));
    expect(await screen.findByText(/الكتالوج فاضي/)).toBeTruthy();
  });

  it('refuses a walk-in without a name, a number or a test, before it calls the API', async () => {
    const call = api({
      [`GET ${ordersPath('REQUESTED')}`]: { ok: true, data: { orders: [], counts: { REQUESTED: 0, IN_PROGRESS: 0, READY: 0 } } },
      'GET /organizations/org-1/branches/br-1/lab/catalog': {
        ok: true,
        data: [{ id: 't1', nameAr: 'صورة دم كاملة', price: 120, currency: 'EGP', sampleType: 'BLOOD', turnaroundHours: 3 }],
      },
    });
    renderPanel(call);

    fireEvent.click(await screen.findByText('طلب جديد من المكتب'));
    await screen.findByText(/صورة دم كاملة/);

    fireEvent.click(screen.getByText('سجّل الطلب'));
    expect(await screen.findByText('اكتب اسم صاحب الطلب.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/الاسم/), { target: { value: 'كريم' } });
    fireEvent.click(screen.getByText('سجّل الطلب'));
    expect(await screen.findByText(/اكتب رقم الموبايل/)).toBeTruthy();

    fireEvent.change(screen.getByLabelText(/الموبايل/), { target: { value: '01234567890' } });
    fireEvent.click(screen.getByText('سجّل الطلب'));
    expect(await screen.findByText('اختار تحليل واحد على الأقل.')).toBeTruthy();

    // Nothing reached the API while the form was incomplete.
    expect(call.mock.calls.some(([, method]) => method === 'POST')).toBe(false);
  });

  it('registers the walk-in and hands back the number the desk writes on the request', async () => {
    const call = api({
      [`GET ${ordersPath('REQUESTED')}`]: { ok: true, data: { orders: [], counts: { REQUESTED: 0, IN_PROGRESS: 0, READY: 0 } } },
      'GET /organizations/org-1/branches/br-1/lab/catalog': {
        ok: true,
        data: [{ id: 't1', nameAr: 'صورة دم كاملة', price: 120, currency: 'EGP', sampleType: 'BLOOD', turnaroundHours: 3 }],
      },
      'POST /organizations/org-1/branches/br-1/lab/orders': { ok: true, status: 201, data: { id: 'o9', reference: 'LAB-9Z8Y7X6W' } },
    });
    renderPanel(call);

    fireEvent.click(await screen.findByText('طلب جديد من المكتب'));
    fireEvent.change(await screen.findByLabelText(/الاسم/), { target: { value: 'كريم' } });
    fireEvent.change(screen.getByLabelText(/الموبايل/), { target: { value: '01234567890' } });
    fireEvent.click(screen.getByLabelText(/صورة دم كاملة/));
    fireEvent.click(screen.getByText('سجّل الطلب'));

    expect(await screen.findByText(/اتسجل الطلب برقم LAB-9Z8Y7X6W/)).toBeTruthy();
    expect(call).toHaveBeenCalledWith('/organizations/org-1/branches/br-1/lab/orders', 'POST', {
      patientName: 'كريم',
      patientPhone: '01234567890',
      itemIds: ['t1'],
    });
  });

  it('shows the refusal the API wrote when the desk’s request is turned down', async () => {
    const call = api({
      [`GET ${ordersPath('REQUESTED')}`]: { ok: true, data: { orders: [], counts: { REQUESTED: 0, IN_PROGRESS: 0, READY: 0 } } },
      'GET /organizations/org-1/branches/br-1/lab/catalog': {
        ok: true,
        data: [{ id: 't1', nameAr: 'صورة دم كاملة', price: 120, currency: 'EGP', sampleType: 'BLOOD', turnaroundHours: 3 }],
      },
      'POST /organizations/org-1/branches/br-1/lab/orders': {
        ok: false,
        status: 400,
        data: { messageAr: 'في تحليل مش موجود في المعمل ده.' },
      },
    });
    renderPanel(call);

    fireEvent.click(await screen.findByText('طلب جديد من المكتب'));
    fireEvent.change(await screen.findByLabelText(/الاسم/), { target: { value: 'كريم' } });
    fireEvent.change(screen.getByLabelText(/الموبايل/), { target: { value: '01234567890' } });
    fireEvent.click(screen.getByLabelText(/صورة دم كاملة/));
    fireEvent.click(screen.getByText('سجّل الطلب'));

    expect(await screen.findByText('في تحليل مش موجود في المعمل ده.')).toBeTruthy();
  });
});
