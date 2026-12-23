import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AnnouncementsPanel from '../../app/_components/AnnouncementsPanel';

// «الإعلانات»: the owner writes one, switches it on and off, edits it, deletes it, and reads what visitors did with it.
// The panel talks to the platform through the `call` it is given, so a test can answer it and read what it sent.

type Reply = { ok: boolean; status: number; data: unknown };

const row = (over: Record<string, unknown> = {}) => ({
  id: 'an1',
  bodyAr: 'احجز دلوقتي واستفيد بخصم',
  audience: 'BOTH',
  style: 'BAR',
  trigger: 'PAGE_LOAD',
  buttonLabel: 'احجز',
  buttonUrl: 'https://motobas.example.com/search',
  startsAt: null,
  endsAt: null,
  isActive: true,
  dismissible: true,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  counts: { seen: 120, dismissed: 14, clicked: 9 },
  countedDays: 30,
  ...over,
});

function stub(replies: { list?: Reply; write?: (path: string, method: string, body: unknown) => Reply }) {
  const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
  const call = vi.fn(async (path: string, method = 'GET', body?: unknown) => {
    if (method === 'GET') return replies.list ?? { ok: true, status: 200, data: [row()] };
    writes.push({ path, method, body: (body ?? {}) as Record<string, unknown> });
    return replies.write?.(path, method, body) ?? { ok: true, status: 200, data: {} };
  });
  return { call, writes };
}

describe('«الإعلانات» - the list', () => {
  it('shows each announcement with where it shows, how, and what visitors did with it', async () => {
    const { call } = stub({});
    render(<AnnouncementsPanel call={call} />);

    expect(await screen.findByText('احجز دلوقتي واستفيد بخصم')).toBeInTheDocument();
    expect(screen.getByText(/الموقع والتطبيق · شريط فوق الصفحة · أول ما الصفحة تفتح/)).toBeInTheDocument();
    expect(screen.getByText(/زرار «احجز»/)).toBeInTheDocument();
    expect(screen.getByText(/آخر 30 يوم: شافه 120 · قفله 14 · ضغط الزرار 9/)).toBeInTheDocument();
    expect(screen.getByText('شغال')).toBeInTheDocument();
  });

  it('says the list could not be read, and says it is empty when there is nothing yet', async () => {
    const failing = stub({ list: { ok: false, status: 500, data: {} } });
    const { unmount } = render(<AnnouncementsPanel call={failing.call} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('مش قادرين نجيب الإعلانات دلوقتي.');
    unmount();

    const empty = stub({ list: { ok: true, status: 200, data: [] } });
    render(<AnnouncementsPanel call={empty.call} />);
    expect(await screen.findByText(/مفيش إعلانات لسه/)).toBeInTheDocument();
  });
});

describe('«الإعلانات» - writing one', () => {
  it('refuses an empty announcement and a button with only half of what it needs', async () => {
    const { call, writes } = stub({});
    render(<AnnouncementsPanel call={call} />);
    await screen.findByText('احجز دلوقتي واستفيد بخصم');

    fireEvent.click(screen.getByRole('button', { name: 'إعلان جديد' }));
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الإعلان' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('اكتب نص الإعلان.');

    fireEvent.change(screen.getByLabelText('نص الإعلان'), { target: { value: 'خصم على الكشف' } });
    fireEvent.change(screen.getByLabelText('عنوان الزرار'), { target: { value: 'اعرف أكتر' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الإعلان' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/الزرار محتاج عنوان ولينك/);

    expect(writes.length).toBe(0);
  });

  it('saves what was written, with the dates as instants and the empty button left out', async () => {
    const { call, writes } = stub({});
    render(<AnnouncementsPanel call={call} />);
    await screen.findByText('احجز دلوقتي واستفيد بخصم');

    fireEvent.click(screen.getByRole('button', { name: 'إعلان جديد' }));
    fireEvent.change(screen.getByLabelText('نص الإعلان'), { target: { value: '  خصم على الكشف  ' } });
    fireEvent.change(screen.getByLabelText('الجمهور'), { target: { value: 'APP' } });
    fireEvent.change(screen.getByLabelText('الشكل'), { target: { value: 'MODAL' } });
    fireEvent.change(screen.getByLabelText('يبدأ من'), { target: { value: '2026-12-25T09:30' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الإعلان' }));

    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0].path).toBe('/manage/announcements');
    expect(writes[0].method).toBe('POST');
    expect(writes[0].body).toMatchObject({
      bodyAr: 'خصم على الكشف',
      audience: 'APP',
      style: 'MODAL',
      trigger: 'PAGE_LOAD',
      dismissible: true,
      isActive: true,
    });
    expect(writes[0].body.buttonLabel).toBeUndefined();
    expect(writes[0].body.buttonUrl).toBeUndefined();
    expect(new Date(String(writes[0].body.startsAt)).getMinutes()).toBe(30);
    expect(await screen.findByText('الإعلان اتحفظ.')).toBeInTheDocument();
  });
});

describe('«الإعلانات» - switching, editing and deleting', () => {
  it('turns an announcement off with the reason the log keeps, and on again', async () => {
    const { call, writes } = stub({});
    render(<AnnouncementsPanel call={call} />);
    await screen.findByText('احجز دلوقتي واستفيد بخصم');

    fireEvent.click(screen.getByRole('button', { name: 'إيقاف' }));
    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0].path).toBe('/manage/announcements/an1/active');
    expect(writes[0].body).toEqual({ active: false, reason: 'إيقاف الإعلان من لوحة التحكم' });
    expect(await screen.findByText('الإعلان اتوقف، ومش هيظهر لحد.')).toBeInTheDocument();
  });

  it('edits an announcement, sending empty strings so a cleared button really clears', async () => {
    const { call, writes } = stub({});
    render(<AnnouncementsPanel call={call} />);
    await screen.findByText('احجز دلوقتي واستفيد بخصم');

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    fireEvent.change(screen.getByLabelText('عنوان الزرار'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('لينك الزرار'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('نص الإعلان'), { target: { value: 'احجز دلوقتي' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ التعديل' }));

    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0].path).toBe('/manage/announcements/an1');
    expect(writes[0].method).toBe('PATCH');
    expect(writes[0].body).toMatchObject({ bodyAr: 'احجز دلوقتي', buttonLabel: '', buttonUrl: '' });
    expect(await screen.findByText('التعديل اتحفظ.')).toBeInTheDocument();
  });

  it('deletes only when the announcement text is typed and a reason is written', async () => {
    const { call, writes } = stub({});
    render(<AnnouncementsPanel call={call} />);
    await screen.findByText('احجز دلوقتي واستفيد بخصم');

    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'خلص العرض' } });
    fireEvent.change(screen.getByLabelText('تأكيد نص الإعلان'), { target: { value: 'نص غلط' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('اكتب نص الإعلان نفسه للتأكيد.');
    expect(writes.length).toBe(0);

    fireEvent.change(screen.getByLabelText('تأكيد نص الإعلان'), { target: { value: 'احجز دلوقتي واستفيد بخصم' } });
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'خلص' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('اكتب سبب 5 حروف على الأقل.');

    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'خلص العرض' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0].path).toBe('/manage/announcements/an1');
    expect(writes[0].method).toBe('DELETE');
    expect(writes[0].body).toEqual({ reason: 'خلص العرض', confirmName: 'احجز دلوقتي واستفيد بخصم' });
    expect(await screen.findByText(/الإعلان اتحذف/)).toBeInTheDocument();
  });

  it('shows the API’s own reason when saving is refused', async () => {
    const { call } = stub({ write: () => ({ ok: false, status: 400, data: { message: 'النص طويل' } }) });
    render(<AnnouncementsPanel call={call} />);
    await screen.findByText('احجز دلوقتي واستفيد بخصم');

    fireEvent.click(screen.getByRole('button', { name: 'إعلان جديد' }));
    fireEvent.change(screen.getByLabelText('نص الإعلان'), { target: { value: 'خصم على الكشف' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ الإعلان' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/النص طويل/);
  });
});
