import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HomeBlocksTab } from '../../app/admin/manage/tabs/HomeBlocksTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «الأفضل» and the customer quotes on the home page: what the panel draws, what it sends when he adds, reorders,
// hides or removes a row.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const highlight = (over: Record<string, unknown> = {}) => ({
  id: 'h1',
  titleAr: 'أفضل عيادة',
  bodyAr: 'د. مني حسن سعد',
  imageUrl: null,
  linkUrl: null,
  paidLabelAr: null,
  isActive: true,
  sortOrder: 1,
  ...over,
});

const testimonial = (over: Record<string, unknown> = {}) => ({
  id: 't1',
  nameAr: 'أم محمد',
  quoteAr: 'الدكتور محترم جدًا',
  sourceAr: null,
  rating: 5,
  isActive: true,
  sortOrder: 1,
  ...over,
});

function panel(
  rows: { highlights?: unknown[]; testimonials?: unknown[] } = {},
  onWrite?: (path: string, method: string, body: unknown) => { status?: number; body?: unknown } | undefined,
) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (method !== 'GET') return onWrite?.(path, method, JSON.parse(String(init?.body ?? '{}'))) ?? { body: {} };
    if (path === '/manage/home-blocks') return { body: { highlights: rows.highlights ?? [], testimonials: rows.testimonials ?? [] } };
    return { body: {} };
  });
}

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«الأفضل» and the customer quotes', () => {
  it('draws each block with its paid label and its line, and each quote with its rating', async () => {
    panel({
      highlights: [highlight({ paidLabelAr: 'إعلان' }), highlight({ id: 'h2', titleAr: 'أفضل معمل', bodyAr: null })],
      testimonials: [testimonial(), testimonial({ id: 't2', nameAr: 'خالد', rating: null, quoteAr: 'حجز سريع ومحترم' })],
    });
    render(<HomeBlocksTab setMsg={() => {}} />);

    await screen.findByRole('heading', { name: /أفضل عيادة/ });
    expect(screen.getAllByText('إعلان').length).toBeGreaterThan(1);
    expect(screen.getByText('د. مني حسن سعد')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /أفضل معمل/ })).toBeInTheDocument();
    expect(screen.getByText('أم محمد')).toBeInTheDocument();
    expect(screen.getByText('5 من ٥')).toBeInTheDocument();
    expect(screen.getByText('بدون تقييم')).toBeInTheDocument();
    expect(screen.getByText('الدكتور محترم جدًا')).toBeInTheDocument();
  });

  it('adds a block with only the title when the optional fields are empty, then clears the form', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel({}, (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<HomeBlocksTab setMsg={setMsg} />);

    fireEvent.change(screen.getByLabelText('عنوان الأفضل'), { target: { value: 'أفضل منتج' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'إضافة' })[0]);

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/home-blocks/highlights');
    expect(writes[0].body).toEqual({ titleAr: 'أفضل منتج' });
    expect(setMsg).toHaveBeenCalledWith('اتضاف.');
    expect((screen.getByLabelText('عنوان الأفضل') as HTMLInputElement).value).toBe('');
  });

  it('keeps the paid label when he chooses one, so the block never looks editorial when it is paid', async () => {
    const writes: Array<Record<string, unknown>> = [];
    panel({}, (_p, _m, body) => (writes.push(body as Record<string, unknown>), { body: {} }));
    render(<HomeBlocksTab setMsg={() => {}} />);

    fireEvent.change(screen.getByLabelText('عنوان الأفضل'), { target: { value: 'أفضل عيادة' } });
    fireEvent.change(screen.getByLabelText('مدفوع'), { target: { value: 'مميز' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'إضافة' })[0]);

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({ titleAr: 'أفضل عيادة', paidLabelAr: 'مميز' });
  });

  it('adds a customer quote with the name and the words as they were said', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel({}, (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    render(<HomeBlocksTab setMsg={() => {}} />);

    fireEvent.change(screen.getByLabelText('اسم العميل'), { target: { value: 'أم محمد' } });
    fireEvent.change(screen.getByLabelText('كلمة العميل'), { target: { value: 'الدكتور محترم جدًا' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'إضافة' })[1]);

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/home-blocks/testimonials');
    expect(writes[0].body).toEqual({ nameAr: 'أم محمد', quoteAr: 'الدكتور محترم جدًا' });
  });

  it('reorders in one save, sending the whole list so nobody sees a half-moved page', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel({ highlights: [highlight({ id: 'a', titleAr: 'الأول' }), highlight({ id: 'b', titleAr: 'الثاني' })] }, (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    render(<HomeBlocksTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /الثاني/ });

    expect(screen.getByRole('button', { name: 'رفع الأول' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'رفع الثاني' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/home-blocks/reorder');
    expect(writes[0].body).toEqual({ list: 'highlights', ids: ['b', 'a'] });
  });

  it('hides a block without losing what it says, so it can be brought back unchanged', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel({ highlights: [highlight({ paidLabelAr: 'مميز' })] }, (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<HomeBlocksTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /أفضل عيادة/ });

    fireEvent.click(screen.getByRole('button', { name: 'إخفاء' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/home-blocks/highlights/h1');
    // The row goes down with its text and its label; only isActive flips.
    expect(writes[0].body).toMatchObject({ titleAr: 'أفضل عيادة', bodyAr: 'د. مني حسن سعد', paidLabelAr: 'مميز', isActive: false });
    expect(setMsg).toHaveBeenCalledWith('اتخفي من الصفحة.');
  });

  it('hides a quote through the testimonials route, and says it is back when it is shown again', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel({ testimonials: [testimonial({ isActive: false })] }, (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<HomeBlocksTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /أم محمد/ });

    fireEvent.click(screen.getByRole('button', { name: 'إظهار' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/home-blocks/testimonials/t1');
    expect(writes[0].body).toMatchObject({ nameAr: 'أم محمد', quoteAr: 'الدكتور محترم جدًا', rating: 5, isActive: true });
    expect(setMsg).toHaveBeenCalledWith('رجع يظهر.');
  });

  it('shows the API’s Arabic reason when a change is refused', async () => {
    panel({ highlights: [highlight()] }, () => ({ status: 400, body: { messageAr: 'العنوان مطلوب.' } }));
    const setMsg = vi.fn();
    render(<HomeBlocksTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /أفضل عيادة/ });

    fireEvent.click(screen.getByRole('button', { name: 'إخفاء' }));
    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('العنوان مطلوب.'));
  });
});
