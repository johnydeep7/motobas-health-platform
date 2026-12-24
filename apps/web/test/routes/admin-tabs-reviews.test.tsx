import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ReviewsTab } from '../../app/admin/manage/tabs/ReviewsTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch, urls } from '../helpers/fetch';

// «تقييمات المرضى» in the panel: every review on the platform and the one action that matters here, taking one down
// with a reason kept, or putting it back. The assertions are about what the owner sees and the request he sends.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const review = (over: Record<string, unknown> = {}) => ({
  id: 'r1',
  rating: 4,
  comment: 'دكتور محترم والميعاد كان مظبوط',
  patientLabel: 'أحمد م.',
  createdAt: '2026-12-20T09:30:00.000Z',
  replyText: null,
  repliedAt: null,
  hiddenAt: null,
  hiddenReason: null,
  doctor: { id: 'd1', fullName: 'د. منى حسن' },
  booking: {
    publicReference: 'MTB-4F7K2Q9XZ1',
    branchService: {
      medicalService: { nameAr: 'كشف أطفال' },
      branch: { name: 'الفرع الرئيسي', organization: { id: 'o1', name: 'عيادة النور' } },
    },
  },
  ...over,
});

type Rows = {
  items?: unknown[];
  load?: { status: number; body: unknown };
  hide?: { status: number; body: unknown };
  unhide?: { status: number; body: unknown };
};

function routes(rows: Rows = {}) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (path.startsWith('/manage/reviews') && method === 'GET') return rows.load ?? { body: rows.items ?? [review()] };
    if (path.includes('/hide') && method === 'POST') return rows.hide ?? { body: {} };
    if (path.includes('/unhide') && method === 'POST') return rows.unhide ?? { body: {} };
    return undefined;
  });
}

const posted = (calls: Array<{ url: string; init?: RequestInit }>) => calls.filter((c) => (c.init?.method ?? 'GET') === 'POST');

describe('«تقييمات المرضى» - what the platform says about a visit', () => {
  it('draws a review as the patient left it, with the stars, the half name and where it came from', async () => {
    routes();
    render(<ReviewsTab setMsg={() => {}} />);

    expect(await screen.findByRole('heading', { name: /تقييمات المرضى \(1\)/ })).toBeInTheDocument();
    expect(screen.getByText(/★★★★☆/)).toBeInTheDocument();
    expect(screen.getByText('أحمد م.')).toBeInTheDocument();
    expect(screen.getByText('دكتور محترم والميعاد كان مظبوط')).toBeInTheDocument();
    const meta = screen.getByText(/حجز MTB-4F7K2Q9XZ1/);
    expect(meta.textContent).toContain('د. منى حسن');
    expect(meta.textContent).toContain('عيادة النور - الفرع الرئيسي');
    expect(meta.textContent).toContain('كشف أطفال');
  });

  it('says a review without a doctor and without words rather than leaving an empty card', async () => {
    routes({ items: [review({ comment: null, doctor: null })] });
    render(<ReviewsTab setMsg={() => {}} />);

    const meta = await screen.findByText(/حجز MTB-4F7K2Q9XZ1/);
    expect(meta.textContent).toContain('من غير دكتور');
    expect(screen.queryByText('دكتور محترم والميعاد كان مظبوط')).toBeNull();
  });

  it('shows the doctor reply beside the review it answers', async () => {
    routes({ items: [review({ replyText: 'شكرًا ليك يا فندم', repliedAt: '2026-12-21T10:00:00.000Z' })] });
    render(<ReviewsTab setMsg={() => {}} />);

    const reply = await screen.findByText(/شكرًا ليك يا فندم/);
    expect(reply.closest('p')?.textContent).toContain('رد الدكتور:');
  });

  it('lists a hidden review marked as hidden, with the reason kept, and offers to put it back', async () => {
    routes({
      items: [review({ hiddenAt: '2026-12-22T08:00:00.000Z', hiddenReason: 'كلام مسيء' })],
    });
    render(<ReviewsTab setMsg={() => {}} />);

    expect(await screen.findByText(/مخفي$/)).toBeInTheDocument();
    const reason = screen.getByText(/كلام مسيء/);
    expect(reason.closest('p')?.textContent).toContain('مخفي بسبب:');
    expect(screen.getByRole('button', { name: 'إرجاع التقييم' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'إخفاء التقييم' })).toBeNull();
  });

  it('asks for the reviews of the status the owner picked, and again when he presses تحديث', async () => {
    const { calls } = routes();
    render(<ReviewsTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /تقييمات المرضى/ });
    expect(urls(calls)[0]).toContain('status=all');

    fireEvent.change(screen.getByLabelText('الحالة'), { target: { value: 'hidden' } });
    await waitFor(() => expect(urls(calls).some((u) => u.includes('status=hidden'))).toBe(true));

    forgetReads();
    const before = calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'تحديث' }));
    await waitFor(() => expect(calls.length).toBeGreaterThan(before));
  });

  it('names the empty case instead of an empty list', async () => {
    routes({ items: [] });
    render(<ReviewsTab setMsg={() => {}} />);
    expect(await screen.findByText('مفيش تقييمات في القسم ده.')).toBeInTheDocument();
  });

  it('refuses to hide a review without a real reason, then sends the reason it was given', async () => {
    const { calls } = routes();
    const setMsg = vi.fn();
    render(<ReviewsTab setMsg={setMsg} />);

    fireEvent.click(await screen.findByRole('button', { name: 'إخفاء التقييم' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'بذ' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));
    expect(await screen.findByText('اكتب سبب 5 حروف على الأقل.')).toBeInTheDocument();
    expect(posted(calls)).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: '  كلام مسيء للمرضى  ' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));
    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتشال التقييم من صفحة الدكتور وصفحة العيادة ومن المتوسط.'));
    const post = posted(calls)[0];
    expect(post.url).toContain('/manage/reviews/r1/hide');
    expect(JSON.parse(String(post.init?.body))).toEqual({ reason: 'كلام مسيء للمرضى' });
  });

  it('says what the server refused instead of hiding a review it did not hide', async () => {
    routes({ hide: { status: 409, body: { message: 'التقييم اتشال قبل كده' } } });
    const setMsg = vi.fn();
    render(<ReviewsTab setMsg={setMsg} />);

    fireEvent.click(await screen.findByRole('button', { name: 'إخفاء التقييم' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'كلام مسيء' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));
    expect(await screen.findByText(/التقييم اتشال قبل كده/)).toBeInTheDocument();
    expect(setMsg).not.toHaveBeenCalledWith('اتشال التقييم من صفحة الدكتور وصفحة العيادة ومن المتوسط.');
  });

  it('puts a hidden review back and says it is back as it was', async () => {
    const { calls } = routes({ items: [review({ hiddenAt: '2026-12-22T08:00:00.000Z', hiddenReason: 'غلطة' })] });
    const setMsg = vi.fn();
    render(<ReviewsTab setMsg={setMsg} />);

    fireEvent.click(await screen.findByRole('button', { name: 'إرجاع التقييم' }));
    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('رجع التقييم زي ما كان.'));
    expect(posted(calls)[0].url).toContain('/manage/reviews/r1/unhide');
  });

  it('tells the owner the session ended, and says plainly when the reviews could not be read', async () => {
    routes({ load: { status: 401, body: {} } });
    const { unmount } = render(<ReviewsTab setMsg={() => {}} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('الجلسة انتهت. حدّث الصفحة وسجّل الدخول تاني.');
    unmount();

    routes({ load: { status: 500, body: {} } });
    render(<ReviewsTab setMsg={() => {}} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('تعذّر تحميل التقييمات (500).');
  });
});
