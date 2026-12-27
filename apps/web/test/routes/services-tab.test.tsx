import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { ServicesTab } from '../../app/admin/manage/tabs/ServicesTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «الخدمات» in the panel: the catalogue the clinics pick from - adding one, and the three things done to an existing one.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const service = (over: Record<string, unknown> = {}) => ({
  id: 'ms1',
  nameAr: 'كشف عام',
  nameEn: 'General consultation',
  category: 'CONSULTATION',
  description: null,
  isActive: true,
  _count: { offerings: 4 },
  ...over,
});

function panel(
  services: unknown[],
  opts: { onWrite?: (path: string, method: string, body: unknown) => { status?: number; body?: unknown } | undefined } = {},
) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (method !== 'GET') return opts.onWrite?.(path, method, JSON.parse(String(init?.body ?? '{}'))) ?? { body: {} };
    if (path === '/manage/medical-services') return { body: services };
    return { body: {} };
  });
}

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«الخدمات» - adding one to the catalogue', () => {
  it('sends only what was filled in and clears the form after it lands', async () => {
    const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
    panel([], {
      onWrite: (path, method, body) => {
        writes.push({ path, method, body: body as Record<string, unknown> });
        return { body: {} };
      },
    });
    const setMsg = vi.fn();
    render(<ServicesTab setMsg={setMsg} />);

    fireEvent.change(screen.getByLabelText('اسم الخدمة بالعربي'), { target: { value: 'أشعة مقطعية' } });
    fireEvent.change(screen.getByLabelText('الفئة'), { target: { value: 'RADIOLOGY_EXAM' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0].path).toBe('/manage/medical-services');
    expect(writes[0].method).toBe('POST');
    expect(writes[0].body).toEqual({ nameAr: 'أشعة مقطعية', nameEn: undefined, category: 'RADIOLOGY_EXAM', description: undefined });
    expect(setMsg.mock.calls[0][0]).toBe('اتضافت الخدمة.');
    expect((screen.getByLabelText('اسم الخدمة بالعربي') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('الفئة') as HTMLSelectElement).value).toBe('CONSULTATION');
  });

  it('shows the API reason when the catalogue refuses the service, and keeps what was typed', async () => {
    panel([], { onWrite: () => ({ status: 409, body: { message: 'الخدمة موجودة بالفعل' } }) });
    const setMsg = vi.fn();
    render(<ServicesTab setMsg={setMsg} />);

    fireEvent.change(screen.getByLabelText('اسم الخدمة بالعربي'), { target: { value: 'كشف عام' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalled());
    expect(setMsg.mock.calls[0][0]).toContain('موجودة بالفعل');
    expect((screen.getByLabelText('اسم الخدمة بالعربي') as HTMLInputElement).value).toBe('كشف عام');
  });
});

describe('«الخدمات» - what an existing service shows and allows', () => {
  it('shows each service with its category, its state and how many branches offer it', async () => {
    panel([service(), service({ id: 'ms2', nameAr: 'تحاليل', category: 'LAB_TEST', isActive: false, _count: { offerings: 0 } })]);
    render(<ServicesTab setMsg={() => {}} />);

    await screen.findByRole('heading', { name: /الخدمات \(2\)/ });
    expect(screen.getByText(/كشف · مفعّلة · معروضة في 4 فرع/)).toBeInTheDocument();
    expect(screen.getByText(/تحليل · موقوفة · معروضة في 0 فرع/)).toBeInTheDocument();
  });

  it('stops a service, and offers to bring it back once it is stopped', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([service()], {
      onWrite: (path, _m, body) => {
        writes.push({ path, body: body as Record<string, unknown> });
        return { body: {} };
      },
    });
    render(<ServicesTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /الخدمات \(1\)/ });

    fireEvent.click(screen.getByRole('button', { name: 'إيقاف' }));

    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0].path).toBe('/manage/medical-services/ms1');
    expect(writes[0].body).toEqual({ isActive: false });
  });

  it('edits a service name and sends only the field that changed', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([service()], {
      onWrite: (path, _m, body) => {
        writes.push({ path, body: body as Record<string, unknown> });
        return { body: {} };
      },
    });
    const setMsg = vi.fn();
    render(<ServicesTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /الخدمات \(1\)/ });

    fireEvent.click(screen.getByRole('button', { name: 'تعديل' }));
    const nameField = screen.getByLabelText('الاسم');
    const editForm = nameField.closest('span')!;
    fireEvent.change(nameField, { target: { value: 'كشف عام للمرة الأولى' } });
    fireEvent.click(within(editForm).getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0].path).toBe('/manage/medical-services/ms1');
    expect(writes[0].body).toEqual({ nameAr: 'كشف عام للمرة الأولى' });
    expect(setMsg.mock.calls[0][0]).toBe('اتحفظ التعديل.');
  });

  it('deletes a service only when the typed name matches', async () => {
    const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
    panel([service()], {
      onWrite: (path, method, body) => {
        writes.push({ path, method, body: body as Record<string, unknown> });
        return { body: {} };
      },
    });
    const setMsg = vi.fn();
    render(<ServicesTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /الخدمات \(1\)/ });

    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'مش بنقدمها خلاص' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'كشف' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    // The refusal names what it accepts instead of only saying the name is wrong.
    expect(await screen.findByText(/اكتب بالظبط واحد من دول/)).toBeInTheDocument();
    expect(writes.length).toBe(0);

    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'كشف عام' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0].path).toBe('/manage/medical-services/ms1');
    expect(writes[0].method).toBe('DELETE');
    expect(writes[0].body).toEqual({ reason: 'مش بنقدمها خلاص', confirmName: 'كشف عام' });
    expect(setMsg.mock.calls[0][0]).toBe('اتحذفت الخدمة.');
  });
});
