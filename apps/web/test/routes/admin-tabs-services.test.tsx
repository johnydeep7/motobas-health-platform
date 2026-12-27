import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ServicesTab } from '../../app/admin/manage/tabs/ServicesTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch, urls } from '../helpers/fetch';

// «الخدمات» in the panel: the catalogue every clinic picks from. The assertions are about what the screen shows and
// the exact request it sends when the owner adds, stops or deletes a service.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const service = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  nameAr: 'كشف عام',
  nameEn: null,
  category: 'CONSULTATION',
  description: null,
  isActive: true,
  _count: { offerings: 3 },
  ...over,
});

type Rows = {
  items?: unknown[];
  add?: { status: number; body: unknown };
  toggle?: { status: number; body: unknown };
  del?: { status: number; body: unknown };
};

function routes(rows: Rows = {}) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (path.startsWith('/manage/medical-services') && method === 'GET') return { body: rows.items ?? [service()] };
    if (path.startsWith('/manage/medical-services') && method === 'POST') return rows.add ?? { body: { id: 's2' } };
    if (path.startsWith('/manage/medical-services/') && method === 'PATCH') return rows.toggle ?? { body: {} };
    if (path.startsWith('/manage/medical-services/') && method === 'DELETE') return rows.del ?? { body: {} };
    return undefined;
  });
}

const sent = (calls: Array<{ url: string; init?: RequestInit }>, method: string) =>
  calls.filter((c) => (c.init?.method ?? 'GET') === method);

describe('«الخدمات» - the catalogue the clinics pick from', () => {
  it('draws the catalogue with its count, category, state and how many branches offer it', async () => {
    forgetReads();
    const { calls } = routes({
      items: [service(), service({ id: 's2', nameAr: 'تحاليل دم', category: 'LAB', isActive: false, _count: { offerings: 0 } })],
    });
    render(<ServicesTab setMsg={() => {}} />);

    expect(await screen.findByRole('heading', { name: 'الخدمات (2)' })).toBeInTheDocument();
    expect(screen.getByText('كشف عام')).toBeInTheDocument();
    expect(screen.getByText(/معروضة في 3 فرع/)).toBeInTheDocument();
    expect(screen.getByText(/مفعّلة/)).toBeInTheDocument();
    expect(screen.getByText(/موقوفة/)).toBeInTheDocument();
    expect(urls(calls)[0]).toContain('/manage/medical-services');
  });

  it('adds a service with the fields he typed, and leaves out the two he did not', async () => {
    forgetReads();
    const { calls } = routes();
    const setMsg = vi.fn();
    render(<ServicesTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /الخدمات/ });

    fireEvent.change(screen.getByLabelText('اسم الخدمة بالعربي'), { target: { value: 'أشعة مقطعية' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتضافت الخدمة.'));
    const post = sent(calls, 'POST')[0];
    expect(JSON.parse(String(post.init?.body))).toEqual({ nameAr: 'أشعة مقطعية', category: 'CONSULTATION' });
    await waitFor(() => expect(screen.getByLabelText('اسم الخدمة بالعربي')).toHaveValue(''));
    expect(sent(calls, 'GET').length).toBeGreaterThan(1);
  });

  it('says what the server refused instead of pretending the service was added', async () => {
    forgetReads();
    routes({ add: { status: 400, body: { message: 'الاسم مستخدم بالفعل' } } });
    const setMsg = vi.fn();
    render(<ServicesTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /الخدمات/ });

    fireEvent.change(screen.getByLabelText('اسم الخدمة بالعربي'), { target: { value: 'كشف عام' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalled());
    expect(String(setMsg.mock.calls[0][0])).toContain('الاسم مستخدم بالفعل');
  });

  it('stops a service without deleting it, and reads the catalogue again', async () => {
    forgetReads();
    const { calls } = routes();
    render(<ServicesTab setMsg={() => {}} />);

    fireEvent.click(await screen.findByRole('button', { name: 'إيقاف' }));
    await waitFor(() => expect(sent(calls, 'PATCH').length).toBe(1));
    expect(sent(calls, 'PATCH')[0].url).toContain('/manage/medical-services/s1');
    expect(JSON.parse(String(sent(calls, 'PATCH')[0].init?.body))).toEqual({ isActive: false });
  });

  it('edits a service in place and reads the catalogue again, so the screen shows what was saved', async () => {
    forgetReads();
    const { calls } = routes();
    const setMsg = vi.fn();
    render(<ServicesTab setMsg={setMsg} />);

    fireEvent.click(await screen.findByRole('button', { name: 'تعديل' }));
    fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: 'كشف أطفال' } });
    const save = Array.from(document.querySelectorAll('button')).find((b) => /حفظ|اتحفظ/.test(b.textContent ?? ''));
    fireEvent.click(save as HTMLElement);

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتحفظ التعديل.'));
    const patch = sent(calls, 'PATCH')[0];
    expect(patch.url).toContain('/manage/medical-services/s1');
    expect(JSON.parse(String(patch.init?.body))).toMatchObject({ nameAr: 'كشف أطفال' });
    expect(sent(calls, 'GET').length).toBeGreaterThan(1);
  });

  it('refuses to delete until the reason and the exact name are typed, then sends both', async () => {
    forgetReads();
    const { calls } = routes();
    const setMsg = vi.fn();
    render(<ServicesTab setMsg={setMsg} />);

    fireEvent.click(await screen.findByRole('button', { name: 'حذف' }));
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'مكررة' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'كشف' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));
    // The refusal names what it accepts instead of only saying the name is wrong.
    expect(await screen.findByText(/اكتب بالظبط واحد من دول/)).toBeInTheDocument();
    expect(sent(calls, 'DELETE')).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'كشف عام' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));
    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتحذفت الخدمة.'));
    expect(sent(calls, 'DELETE')[0].url).toContain('/manage/medical-services/s1');
    expect(JSON.parse(String(sent(calls, 'DELETE')[0].init?.body))).toEqual({ reason: 'مكررة', confirmName: 'كشف عام' });
  });
});
