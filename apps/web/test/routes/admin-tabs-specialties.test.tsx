import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SpecialtiesTab } from '../../app/admin/manage/tabs/SpecialtiesTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «التخصصات» in the panel: the one list every surface reads, and what the owner can do to it without code.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const specialty = (over: Record<string, unknown> = {}) => ({
  id: 's1',
  nameAr: 'أسنان',
  nameEn: 'Dental',
  kind: 'SPECIALITY',
  aliases: ['أسنان', 'اسنان'],
  isActive: true,
  sortOrder: 1,
  _count: { doctors: 23 },
  ...over,
});

function panel(
  rows: unknown[],
  onWrite?: (path: string, method: string, body: unknown) => { status?: number; body?: unknown } | undefined,
) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (method !== 'GET') return onWrite?.(path, method, JSON.parse(String(init?.body ?? '{}'))) ?? { body: {} };
    if (path === '/manage/specialties') return { body: rows };
    return { body: {} };
  });
}

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«التخصصات»', () => {
  it('shows each section with its kind, how many doctors it holds, its aliases and whether it is hidden', async () => {
    panel([specialty(), specialty({ id: 's2', nameAr: 'معمل', kind: 'PLACE_TYPE', isActive: false, aliases: [], _count: { doctors: 0 } })]);
    render(<SpecialtiesTab setMsg={() => {}} />);

    await screen.findByRole('heading', { name: /أسنان/ });
    // The row's own label, next to the same word in the «نوع القسم» select.
    expect(screen.getAllByText('تخصص').length).toBeGreaterThan(1);
    expect(screen.getByText('23 طبيب')).toBeInTheDocument();
    expect(screen.getByText('أسماء بديلة: أسنان، اسنان')).toBeInTheDocument();
    expect(screen.getByText('نوع مكان · مخفي')).toBeInTheDocument();
  });

  it('adds a section with the name as its first alias, so places that already write it are linked at once', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([], (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<SpecialtiesTab setMsg={setMsg} />);

    fireEvent.change(screen.getByLabelText('اسم القسم'), { target: { value: 'علاج طبيعي' } });
    fireEvent.change(screen.getByLabelText('أسماء بديلة'), { target: { value: 'فيزيو ثيرابي، تأهيل' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/specialties');
    expect(writes[0].body).toEqual({ nameAr: 'علاج طبيعي', kind: 'SPECIALITY', aliases: ['علاج طبيعي', 'فيزيو ثيرابي', 'تأهيل'] });
    expect(setMsg).toHaveBeenCalledWith('اتضاف القسم.');
    expect((screen.getByLabelText('اسم القسم') as HTMLInputElement).value).toBe('');
  });

  it('sends the whole list when he moves a section, so the index never shows a half-moved order', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([specialty({ id: 'a', nameAr: 'الأول' }), specialty({ id: 'b', nameAr: 'الثاني' })], (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    render(<SpecialtiesTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /الثاني/ });

    expect(screen.getByRole('button', { name: 'رفع الأول' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'رفع الثاني' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/specialties/reorder');
    expect(writes[0].body).toEqual({ ids: ['b', 'a'] });
  });

  it('hides a section from every page and says so', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([specialty()], (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<SpecialtiesTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /أسنان/ });

    fireEvent.click(screen.getByRole('button', { name: 'إخفاء' }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/specialties/s1');
    expect(writes[0].body).toEqual({ nameAr: 'أسنان', isActive: false });
    expect(setMsg).toHaveBeenCalledWith('اتخفي القسم من كل الصفحات.');
  });

  it('shows the API’s Arabic reason when the section is refused, and keeps what was typed', async () => {
    panel([], () => ({ status: 400, body: { messageAr: 'الاسم مستخدم بالفعل.' } }));
    const setMsg = vi.fn();
    render(<SpecialtiesTab setMsg={setMsg} />);

    fireEvent.change(screen.getByLabelText('اسم القسم'), { target: { value: 'أسنان' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('الاسم مستخدم بالفعل.'));
    expect((screen.getByLabelText('اسم القسم') as HTMLInputElement).value).toBe('أسنان');
  });
});
