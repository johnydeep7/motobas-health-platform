import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { mockFetch } from '../helpers/fetch';

/**
 * «طوابير المعمل»: the three queues, and the move the panel could not make.
 *
 * A lab phones because it cannot find a request, and the answer used to be that the panel could only read the queue.
 * These tests are about the move: which buttons a state offers, that it asks before it sends, that the request it sends
 * is the one the lab's own screen sends, and that a state the rules do not allow has no button at all.
 */
const lab = {
  id: 'o1',
  name: 'معمل النور',
  type: 'LABORATORY',
  verificationStatus: 'VERIFIED',
  paymentDestination: 'CLINIC',
  paymentAccount: null,
  _count: { memberships: 1 },
  branches: [
    {
      id: 'b1',
      name: 'الفرع الرئيسي',
      addressLine: 'شارع الجمهورية',
      isActive: true,
      phone: null,
      directions: null,
      village: { id: 'v1', nameAr: 'مطوبس', district: { id: 'd1', nameAr: 'مطوبس' } },
      services: [],
    },
  ],
};

const clinic = { ...lab, id: 'o2', name: 'عيادة النور', type: 'CLINIC', branches: [] };

const order = (over: Record<string, unknown> = {}) => ({
  id: 'o-1',
  reference: 'LAB-1A2B3C4D',
  patientName: 'منى محمد',
  patientPhone: '+201012345678',
  note: null,
  status: 'REQUESTED',
  source: 'PATIENT',
  totalPrice: 120,
  currency: 'EGP',
  createdAt: '2026-12-29T10:00:00.000Z',
  items: [{ id: 'li1', nameAr: 'صورة دم كاملة', price: 120, sampleType: 'BLOOD', turnaroundHours: 3 }],
  ...over,
});

const panel = (
  orders: unknown[],
  extra: (url: string, init?: RequestInit) => { status?: number; body?: unknown } | undefined = () => undefined,
) =>
  mockFetch((url, init) => {
    if (url.includes('/platform-admin/health')) return { body: { authenticated: true, csrfToken: 't' } };
    if (url.includes('/manage/organizations')) return { body: [lab, clinic] };
    if (url.includes('/lab/orders') && (init?.method ?? 'GET') === 'GET')
      return { body: { orders, counts: { REQUESTED: 1, IN_PROGRESS: 1, READY: 1 } } };
    const answer = extra(url, init);
    if (answer) return answer;
    if (url.includes('/manage/')) return { body: [] };
    return undefined;
  });

const openTab = async () => {
  fireEvent.click(await screen.findByRole('link', { name: 'طوابير المعمل' }));
  fireEvent.change(await screen.findByLabelText('المعمل'), { target: { value: 'b1' } });
  // The three queues are drawn as soon as the one read answers, whichever requests it carries.
  await waitFor(() => expect(document.querySelector('[data-lab-queue]')).not.toBeNull());
};

describe('the lab queues section', () => {
  it('offers the laboratories only, and draws the three queues with their counts', async () => {
    panel([order()]);
    render(<ManagePage />);
    fireEvent.click(await screen.findByRole('link', { name: 'طوابير المعمل' }));

    // A clinic has no test requests, so its branch is not in this picker at all.
    const select = await screen.findByLabelText('المعمل');
    const options = Array.from(select.querySelectorAll('option')).map((o) => o.textContent);
    expect(options.some((text) => text?.includes('معمل النور'))).toBe(true);
    expect(options.some((text) => text?.includes('عيادة النور'))).toBe(false);

    fireEvent.change(select, { target: { value: 'b1' } });
    expect(await screen.findByText('طلبات واردة (1)')).toBeInTheDocument();
    expect(screen.getByText('شغال عليها (0)')).toBeInTheDocument();
    expect(screen.getByText('جاهزة للتسليم (0)')).toBeInTheDocument();
  });

  it('asks before it moves a request, then sends the move the lab screen sends', async () => {
    const api = panel([order()], (url, init) =>
      url.includes('/lab/orders/o-1') && init?.method === 'PATCH' ? { body: { id: 'o-1', status: 'IN_PROGRESS' } } : undefined,
    );
    render(<ManagePage />);
    await openTab();

    fireEvent.click(screen.getByRole('button', { name: 'ابدأ الشغل' }));
    // Asking is not doing: nothing has been sent yet, and the question names the request and where it is going.
    expect(api.calls.some((c) => c.url.includes('/lab/orders/o-1'))).toBe(false);
    expect(await screen.findByText(/تحريك طلب منى محمد/)).toBeInTheDocument();

    fireEvent.click(screen.getByText('أيوة، حرّكها'));
    await waitFor(() => expect(api.calls.some((c) => c.url.includes('/lab/orders/o-1') && c.init?.method === 'PATCH')).toBe(true));
    const move = api.calls.find((c) => c.url.includes('/lab/orders/o-1') && c.init?.method === 'PATCH')!;
    expect(JSON.parse(String(move.init?.body))).toEqual({ status: 'IN_PROGRESS' });
  });

  it('offers only the moves the rules allow, and none at all on a delivered result', async () => {
    panel([
      order({ id: 'o-ready', status: 'READY', patientName: 'سامي' }),
      order({ id: 'o-done', status: 'DELIVERED', patientName: 'هدى' }),
    ]);
    render(<ManagePage />);
    await openTab();

    const ready = document.querySelector('[data-lab-order="o-ready"]') as HTMLElement;
    const done = document.querySelector('[data-lab-order="o-done"]') as HTMLElement;
    // From «جاهزة للتسليم» the only step is handing it over, and cancelling it. No way back to «شغال عليها».
    expect(ready.textContent).toContain('اتسلّمت');
    expect(ready.textContent).not.toContain('ابدأ الشغل');
    expect(ready.textContent).not.toContain('النتيجة جاهزة');
    // A delivered result is finished: no button at all, because walking it back would tell the patient his result is
    // not ready after he already has it.
    expect(done.textContent).toContain('الطلب خلص');
    expect(done.textContent).not.toContain('اتسلّمت');
  });

  it('says the queues failed to load instead of drawing three empty ones', async () => {
    mockFetch((url) => {
      if (url.includes('/platform-admin/health')) return { body: { authenticated: true, csrfToken: 't' } };
      if (url.includes('/manage/organizations')) return { body: [lab] };
      if (url.includes('/lab/orders')) return { status: 502, body: { message: 'Bad gateway' } };
      if (url.includes('/manage/')) return { body: [] };
      return undefined;
    });
    render(<ManagePage />);
    fireEvent.click(await screen.findByRole('link', { name: 'طوابير المعمل' }));
    fireEvent.change(await screen.findByLabelText('المعمل'), { target: { value: 'b1' } });

    expect(await screen.findByText('مقدرناش نحمّل طوابير المعمل.')).toBeInTheDocument();
  });
});
