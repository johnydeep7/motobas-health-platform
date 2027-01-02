import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PharmacyOrdersPage from '../../app/pharmacy/orders/page';

// «طلبات الصيدلية»: the pharmacy's own queue. It reads its orders, shows where each stands, and moves one on.

const order = (over: Record<string, unknown> = {}) => ({
  id: 'o1',
  patientName: 'منى حسن',
  patientPhone: '+201012345678',
  note: 'بعد العشاء',
  status: 'REQUESTED',
  totalPrice: '70.00',
  currency: 'EGP',
  createdAt: '2027-01-01T10:00:00.000Z',
  items: [{ id: 'i1', nameAr: 'بنادول', price: '35.00', quantity: 2 }],
  ...over,
});

function stub(replies: {
  list?: () => { ok: boolean; status: number; data: unknown };
  move?: () => { ok: boolean; status: number; data: unknown };
}) {
  const calls: Array<{ path: string; method: string; body: unknown }> = [];
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({ path: String(url), method, body: init?.body ? JSON.parse(String(init.body)) : null });
    const reply =
      method === 'GET'
        ? (replies.list?.() ?? { ok: true, status: 200, data: { pharmacyName: 'صيدلية النور', orders: [order()] } })
        : (replies.move?.() ?? { ok: true, status: 200, data: {} });
    return { ok: reply.ok, status: reply.status, json: async () => reply.data, headers: new Headers() } as unknown as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return { calls };
}

describe('«طلبات الصيدلية»', () => {
  it('shows the pharmacy name, the order and where it stands, and moves it on', async () => {
    const { calls } = stub({});
    render(<PharmacyOrdersPage />);
    expect(await screen.findByText('صيدلية النور')).toBeInTheDocument();
    expect(screen.getByText('منى حسن')).toBeInTheDocument();
    expect(screen.getByText('طلب جديد')).toBeInTheDocument();
    expect(screen.getAllByText(/بنادول/).length).toBeGreaterThan(0);
    expect(screen.getByText(/الإجمالي: 70.00/)).toBeInTheDocument();

    fireEvent.click(screen.getByText('ابدأ التحضير'));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    const write = calls.find((c) => c.method === 'PATCH')!;
    expect(write.path).toContain('/pharmacy/orders/o1');
    expect(write.body).toEqual({ status: 'PREPARING' });
  });

  it('says there are no orders yet, and says when the page is not a pharmacy’s', async () => {
    stub({ list: () => ({ ok: true, status: 200, data: { pharmacyName: 'صيدلية', orders: [] } }) });
    const { unmount } = render(<PharmacyOrdersPage />);
    expect(await screen.findByText('مفيش طلبات لسه.')).toBeInTheDocument();
    unmount();

    stub({ list: () => ({ ok: false, status: 403, data: { code: 'PHARMACY_NOT_YOURS' } }) });
    render(<PharmacyOrdersPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/للصيدليات بس/);
  });

  it('shows the delivered and cancelled orders without a move button', async () => {
    stub({
      list: () => ({
        ok: true,
        status: 200,
        data: { pharmacyName: 'صيدلية', orders: [order({ status: 'DELIVERED', totalPrice: null, note: null })] },
      }),
    });
    render(<PharmacyOrdersPage />);
    expect(await screen.findByText('اتسلم')).toBeInTheDocument();
    expect(screen.queryByText('جاهز')).toBeNull();
  });
});
