import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import VisitFollowUpControl from '../../app/_components/VisitFollowUpControl';

// «تذكير المتابعة» عند الدكتور: بيقرا التذكير المسجّل، بيحفظ واحد جديد بعد عدد الأيام، وبيشيله. القراءة بتحصل بعد
// كل كتابة عشان الشاشة تعرض اللي السيرفر رجّعه مش اللي المستخدم افترضه.

const scheduled = { id: 'f1', intervalDays: 14, dueOn: '2027-01-03', noteAr: 'تعالى نطمن', state: 'SCHEDULED' };

function caller(replies: Array<{ ok: boolean; status?: number; data: unknown }>) {
  const calls: Array<{ path: string; method: string; body?: unknown }> = [];
  const call = vi.fn(async (path: string, method = 'GET', body?: unknown) => {
    calls.push({ path, method, body });
    const next = replies.shift() ?? { ok: true, data: scheduled };
    return { ok: next.ok, status: next.status ?? (next.ok ? 200 : 400), data: next.data as Record<string, unknown> };
  });
  return { call, calls };
}

const base = '/organizations/o/branches/b/bookings/bk/follow-up';

describe('the visit follow-up control', () => {
  it('says there is no reminder, then saves one after the chosen days', async () => {
    const { call, calls } = caller([
      { ok: true, data: null },
      { ok: true, data: scheduled },
      { ok: true, data: scheduled },
    ]);
    render(<VisitFollowUpControl call={call} base={base} defaultDays={10} onClose={() => {}} />);
    expect(await screen.findByText('مفيش تذكير متابعة على الزيارة دي.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/بعد كام يوم/), { target: { value: '14' } });
    fireEvent.change(screen.getByLabelText(/جملة للمريض/), { target: { value: 'تعالى نطمن' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ التذكير' }));
    await waitFor(() => expect(screen.getByText(/التذكير متسجّل يوم/)).toBeInTheDocument());
    const write = calls.find((c) => c.method === 'PUT');
    expect(write?.path).toBe(base);
    expect(write?.body).toEqual({ intervalDays: 14, noteAr: 'تعالى نطمن' });
    expect(calls.filter((c) => c.method === 'GET')).toHaveLength(2);
  });

  it('takes an existing reminder off', async () => {
    const { call, calls } = caller([
      { ok: true, data: scheduled },
      { ok: true, data: { cancelled: true } },
      { ok: true, data: null },
    ]);
    render(<VisitFollowUpControl call={call} base={base} defaultDays={10} onClose={() => {}} />);
    expect(await screen.findByText(/التذكير متسجّل يوم/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء التذكير' }));
    await waitFor(() => expect(screen.getByText('مفيش تذكير متابعة على الزيارة دي.')).toBeInTheDocument());
    expect(calls.some((c) => c.method === 'DELETE' && c.path === base)).toBe(true);
  });

  it('keeps the clinic error instead of a blank screen when the door is shut', async () => {
    const { call } = caller([{ ok: false, status: 403, data: { code: 'VISIT_FOLLOW_UP_DISABLED' } }]);
    render(<VisitFollowUpControl call={call} base={base} defaultDays={10} onClose={() => {}} />);
    expect(await screen.findByText(/تذكير المتابعة مش متاح دلوقتي/)).toBeInTheDocument();
  });

  it('closes when asked', async () => {
    const onClose = vi.fn();
    const { call } = caller([{ ok: true, data: null }]);
    render(<VisitFollowUpControl call={call} base={base} defaultDays={10} onClose={onClose} />);
    fireEvent.click(await screen.findByRole('button', { name: 'إغلاق' }));
    expect(onClose).toHaveBeenCalled();
  });
});
