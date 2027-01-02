import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import QueueDeskPanel from '../../app/_components/QueueDeskPanel';

/**
 * «الطابور الحي» at the desk: the panel is only a view over two reads and three booking actions, so what matters is
 * that it asks the right branch, shows where each booking stands, and sends the tap to the action the day screen uses.
 */
type Call = (path: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: Record<string, unknown> }>;

const row = (over: Record<string, unknown> = {}) => ({
  id: 'bk-1',
  publicReference: 'MTB-AAAAAAAAAA',
  name: 'محمد علي حسن',
  service: 'كشف',
  doctor: 'د. سارة',
  startsAt: '2026-12-27T10:00:00.000Z',
  status: 'CONFIRMED',
  position: 1,
  state: 'WAITING',
  ...over,
});

const board = (over: Record<string, unknown> = {}) => ({
  enabled: true,
  branch: { id: 'b-1', name: 'الفرع الرئيسي', organizationName: 'عيادة النور' },
  counts: { waiting: 1, inProgress: 0, done: 0, noShow: 0 },
  list: [row()],
  updatedAt: '2026-12-27T08:00:00.000Z',
  ...over,
});

const renderPanel = (call: Call) => render(<QueueDeskPanel call={call} organizationId="org-1" branchId="b-1" />);

describe('the desk board', () => {
  it('reads today at this branch and shows each booking with its state', async () => {
    const call = vi.fn<Call>(async () => ({ ok: true, status: 200, data: board() }));
    renderPanel(call);

    expect(await screen.findByText('محمد علي حسن')).toBeInTheDocument();
    // The panel's own read carries the signal it can cancel when the desk leaves.
    expect(call).toHaveBeenCalledWith('/bookings/organizations/org-1/branches/b-1/queue', 'GET', undefined, expect.any(AbortSignal));
    expect(screen.getByText('١ منتظر · ٠ جاري · ٠ تم · ٠ لم يحضر')).toBeInTheDocument();
    const first = document.querySelector('[data-queue-desk-row="bk-1"]') as HTMLElement;
    expect(first).toHaveAttribute('data-state', 'WAITING');
    expect(first.textContent).toContain('منتظر');
  });

  it('takes the arrival with one tap, on the same booking action the day screen uses', async () => {
    const call = vi.fn<Call>(async (path, method) =>
      method === 'POST' ? { ok: true, status: 200, data: {} } : { ok: true, status: 200, data: board() },
    );
    renderPanel(call);

    fireEvent.click(await screen.findByRole('button', { name: 'وصل' }));

    await waitFor(() => expect(call).toHaveBeenCalledWith('/bookings/organizations/org-1/branches/b-1/bk-1/check-in', 'POST'));
    expect(await screen.findByText('اتسجل وصول محمد علي حسن.')).toBeInTheDocument();
  });

  it('closes a visit from the in-progress row', async () => {
    const call = vi.fn<Call>(async (path, method) =>
      method === 'POST'
        ? { ok: true, status: 200, data: {} }
        : { ok: true, status: 200, data: board({ list: [row({ status: 'CHECKED_IN', state: 'NOW' })] }) },
    );
    renderPanel(call);

    fireEvent.click(await screen.findByRole('button', { name: 'تم' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، خلصت' }));

    await waitFor(() => expect(call).toHaveBeenCalledWith('/bookings/organizations/org-1/branches/b-1/bk-1/complete', 'POST'));
  });

  it('marks a patient who did not come, after asking first', async () => {
    const call = vi.fn<Call>(async (path, method) =>
      method === 'POST' ? { ok: true, status: 200, data: {} } : { ok: true, status: 200, data: board() },
    );
    renderPanel(call);

    fireEvent.click(await screen.findByRole('button', { name: 'لم يحضر' }));
    // Saying no sends nothing, and the row is still there to ask again.
    fireEvent.click(await screen.findByRole('button', { name: 'سيبها' }));
    expect(call).not.toHaveBeenCalledWith(expect.stringContaining('/no-show'), 'POST');

    fireEvent.click(screen.getByRole('button', { name: 'لم يحضر' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، ماحضرش' }));
    await waitFor(() => expect(call).toHaveBeenCalledWith('/bookings/organizations/org-1/branches/b-1/bk-1/no-show', 'POST'));
  });

  it('takes the patient off the waiting list once the desk says they did not come', async () => {
    // The point of the button is the change on the screen, not the dialog: a desk that has to refresh to see the result
    // presses again, and a second no-show on a booking that has already moved is how a queue goes wrong.
    let served = 0;
    const call = vi.fn<Call>(async (path, method) => {
      if (method === 'POST') return { ok: true, status: 200, data: {} };
      served += 1;
      return {
        ok: true,
        status: 200,
        data: board(
          served === 1
            ? { list: [row({ state: 'WAITING' })], counts: { waiting: 1, inProgress: 0, done: 0, noShow: 0 } }
            : { list: [row({ status: 'NO_SHOW', state: 'NO_SHOW' })], counts: { waiting: 0, inProgress: 0, done: 0, noShow: 1 } },
        ),
      };
    });
    renderPanel(call);

    fireEvent.click(await screen.findByRole('button', { name: 'لم يحضر' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، ماحضرش' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'لم يحضر' })).toBeNull());
  });

  it('says the queue is closed for a clinic the owner has not opened it for, and shows no names', async () => {
    const call = vi.fn<Call>(async () => ({
      ok: true,
      status: 200,
      data: board({ enabled: false, list: [], counts: { waiting: 0, inProgress: 0, done: 0, noShow: 0 } }),
    }));
    renderPanel(call);

    expect(await screen.findByText(/الطابور الحي مقفول للعيادة دي/)).toBeInTheDocument();
    expect(screen.queryByText('محمد علي حسن')).toBeNull();
  });

  it('keeps the finished visits out of the way, with their count', async () => {
    const call = vi.fn<Call>(async () => ({
      ok: true,
      status: 200,
      data: board({
        counts: { waiting: 0, inProgress: 0, done: 1, noShow: 1 },
        list: [
          row({ id: 'bk-2', name: 'سارة إبراهيم', status: 'COMPLETED', state: 'DONE' }),
          row({ id: 'bk-3', name: 'خالد', status: 'NO_SHOW', state: 'NO_SHOW' }),
        ],
      }),
    }));
    renderPanel(call);

    expect(await screen.findByText('مفيش حد في الطابور دلوقتي. أول حجز النهاردة هيظهر هنا أول ما ييجي وقته.')).toBeInTheDocument();
    expect(screen.getByText('اللي خلص النهاردة (٢)')).toBeInTheDocument();
  });

  it('tells the desk a tap did not go through instead of leaving the row looking done', async () => {
    const call = vi.fn<Call>(async (path, method) =>
      method === 'POST' ? { ok: false, status: 409, data: {} } : { ok: true, status: 200, data: board() },
    );
    renderPanel(call);

    fireEvent.click(await screen.findByRole('button', { name: 'وصل' }));

    expect(await screen.findByText(/التغيير ما اتمش/)).toBeInTheDocument();
  });
});

describe('the desk board, the quiet parts', () => {
  it('says the read failed instead of showing an empty queue that looks quiet', async () => {
    const call = vi.fn<Call>(async () => ({ ok: false, status: 500, data: {} }));
    renderPanel(call);

    expect(await screen.findByText(/مقدرناش نقرا الطابور دلوقتي/)).toBeInTheDocument();
  });

  it('reads again when the desk asks it to, and tells the day screen the day moved', async () => {
    const call = vi.fn<Call>(async () => ({ ok: true, status: 200, data: board() }));
    const changed = vi.fn();
    render(<QueueDeskPanel call={call} organizationId="org-1" branchId="b-1" onChanged={changed} />);

    fireEvent.click(await screen.findByRole('button', { name: 'تحديث دلوقتي' }));
    await waitFor(() => expect(call).toHaveBeenCalledTimes(2));

    fireEvent.click(screen.getByRole('button', { name: 'وصل' }));
    await waitFor(() => expect(changed).toHaveBeenCalled());
  });
});

describe('the desk board keeps itself current', () => {
  it('reads again on its own while the desk leaves it open', async () => {
    vi.useFakeTimers();
    const call = vi.fn<Call>(async () => ({ ok: true, status: 200, data: board() }));
    renderPanel(call);
    await vi.advanceTimersByTimeAsync(0);
    expect(call).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(call).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });
});
