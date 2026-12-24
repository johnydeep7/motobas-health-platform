import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HoursBtn } from '../../app/admin/manage/shared';
import { mockFetch } from '../helpers/fetch';

// «المواعيد»: the editor that writes a place's opening hours. The assertions are about what it opens with, what it
// refuses, and the exact shape it sends — one row per day, closed days marked, and the reason recorded.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const listing = (over: Record<string, unknown> = {}) => ({
  id: 'l1',
  nameAr: 'عيادة النور',
  specialtyAr: 'أطفال',
  villageNameAr: 'مطوبس',
  kind: 'CLINIC',
  isFeatured: false,
  featuredRank: null,
  phone: null,
  addressText: null,
  notes: null,
  verificationStatus: 'VERIFIED',
  organizationId: 'o1',
  organization: { id: 'o1', name: 'عيادة النور' },
  sources: null,
  hours: {
    checkedAt: '2026-12-01',
    note: 'الجمعة نص اليوم',
    days: [
      { weekday: 0, closed: false, windows: [{ opensAt: '09:00', closesAt: '14:00', endsNextDay: false }] },
      { weekday: 1, closed: true, windows: [] },
      { weekday: 5, closed: false, windows: [{ opensAt: '08:00', closesAt: '01:00', endsNextDay: true }] },
    ],
  },
  ...over,
});

type Rows = { write?: { status?: number; body: unknown } };

function routes(rows: Rows = {}) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    if (path.startsWith('/manage/directory-listings/') && (init?.method ?? 'GET') === 'PUT') return rows.write ?? { body: {} };
    return undefined;
  });
}

const sent = (calls: Array<{ url: string; init?: RequestInit }>) => {
  const hit = calls.find((c) => c.init?.method === 'PUT');
  return hit ? JSON.parse(String(hit.init!.body)) : undefined;
};

beforeEach(() => {
  vi.unstubAllGlobals();
});

describe('«المواعيد» - the hours a patient reads before going', () => {
  it('says whether hours are already published', () => {
    routes();
    const { unmount } = render(<HoursBtn listing={listing()} onSaved={() => {}} setMsg={() => {}} />);
    expect(screen.getByRole('button', { name: 'المواعيد ✓' })).toBeInTheDocument();
    unmount();

    render(<HoursBtn listing={listing({ hours: null })} onSaved={() => {}} setMsg={() => {}} />);
    expect(screen.getByRole('button', { name: 'المواعيد' })).toBeInTheDocument();
  });

  it('opens with the hours it already has, the closed day closed, and the note', () => {
    routes();
    render(<HoursBtn listing={listing()} onSaved={() => {}} setMsg={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'المواعيد ✓' }));

    expect(screen.getByLabelText('مواعيد الأحد')).toHaveValue('09:00-14:00');
    expect(screen.getByLabelText('مواعيد الجمعة')).toHaveValue('08:00-01:00+1');
    expect(screen.getByLabelText('مواعيد الاثنين')).toBeDisabled();
    expect(screen.getByLabelText('ملحوظة المواعيد')).toHaveValue('الجمعة نص اليوم');
    expect(screen.getByText(/آخر مراجعة للمواعيد/)).toBeInTheDocument();
  });

  it('refuses to save without a reason of five letters', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<HoursBtn listing={listing()} onSaved={() => {}} setMsg={setMsg} />);
    fireEvent.click(screen.getByRole('button', { name: 'المواعيد ✓' }));

    fireEvent.change(screen.getByLabelText('سبب التعديل'), { target: { value: 'تم' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ المواعيد' }));

    expect(await screen.findByText('اكتب سبب التعديل (5 حروف على الأقل).')).toBeInTheDocument();
    expect(calls.some((c) => c.init?.method === 'PUT')).toBe(false);
    expect(setMsg).not.toHaveBeenCalled();
  });

  it('names the day that has a window it cannot read, and sends nothing', async () => {
    const { calls } = routes();
    render(<HoursBtn listing={listing()} onSaved={() => {}} setMsg={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'المواعيد ✓' }));

    fireEvent.change(screen.getByLabelText('مواعيد الثلاثاء'), { target: { value: '14:00-09:00' } });
    fireEvent.change(screen.getByLabelText('سبب التعديل'), { target: { value: 'تصحيح المواعيد' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ المواعيد' }));

    expect(await screen.findByText(/الثلاثاء: وقت الإغلاق لازم يكون بعد الفتح/)).toBeInTheDocument();
    expect(calls.some((c) => c.init?.method === 'PUT')).toBe(false);
  });

  it('saves one row per day that has hours, marks the closed day, and says it saved', async () => {
    const setMsg = vi.fn();
    const onSaved = vi.fn();
    const { calls } = routes();
    render(<HoursBtn listing={listing()} onSaved={onSaved} setMsg={setMsg} />);
    fireEvent.click(screen.getByRole('button', { name: 'المواعيد ✓' }));

    fireEvent.change(screen.getByLabelText('مواعيد الثلاثاء'), { target: { value: '10:00-13:00، 17:00-21:00' } });
    fireEvent.change(screen.getByLabelText('سبب التعديل'), { target: { value: '  مواعيد الصيف  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ المواعيد' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتحفظت مواعيد العمل.'));
    expect(onSaved).toHaveBeenCalled();
    expect(sent(calls)).toEqual({
      days: [
        { weekday: 0, closed: false, windows: [{ opensAt: '09:00', closesAt: '14:00', endsNextDay: false }] },
        { weekday: 1, closed: true, windows: [] },
        {
          weekday: 2,
          closed: false,
          windows: [
            { opensAt: '10:00', closesAt: '13:00', endsNextDay: false },
            { opensAt: '17:00', closesAt: '21:00', endsNextDay: false },
          ],
        },
        { weekday: 5, closed: false, windows: [{ opensAt: '08:00', closesAt: '01:00', endsNextDay: true }] },
      ],
      note: 'الجمعة نص اليوم',
      reason: 'مواعيد الصيف',
    });
  });

  it('says the hours are gone when every day is left empty', async () => {
    const setMsg = vi.fn();
    routes();
    render(<HoursBtn listing={listing({ hours: null })} onSaved={() => {}} setMsg={setMsg} />);
    fireEvent.click(screen.getByRole('button', { name: 'المواعيد' }));

    fireEvent.change(screen.getByLabelText('سبب التعديل'), { target: { value: 'مفيش مواعيد منشورة' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ المواعيد' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتمسحت المواعيد، والصفحة هتقول إنها مش منشورة.'));
  });

  it("keeps the editor open and shows the API's reason when the save is refused", async () => {
    const setMsg = vi.fn();
    routes({ write: { status: 409, body: { messageAr: 'المواعيد متعارضة مع حجز قايم.' } } });
    render(<HoursBtn listing={listing()} onSaved={() => {}} setMsg={setMsg} />);
    fireEvent.click(screen.getByRole('button', { name: 'المواعيد ✓' }));

    fireEvent.change(screen.getByLabelText('سبب التعديل'), { target: { value: 'تصحيح المواعيد' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ المواعيد' }));

    expect(await screen.findByText('المواعيد متعارضة مع حجز قايم.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'حفظ المواعيد' })).toBeInTheDocument();
    expect(setMsg).not.toHaveBeenCalled();
  });

  it('closes without saving when he backs out', () => {
    const { calls } = routes();
    render(<HoursBtn listing={listing()} onSaved={() => {}} setMsg={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'المواعيد ✓' }));
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));

    expect(screen.getByRole('button', { name: 'المواعيد ✓' })).toBeInTheDocument();
    expect(calls.some((c) => c.init?.method === 'PUT')).toBe(false);
  });
});
