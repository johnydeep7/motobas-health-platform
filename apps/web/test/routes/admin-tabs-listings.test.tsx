import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ListingsTab } from '../../app/admin/manage/tabs/ListingsTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «الأماكن» in the panel: the directory rows, the one-tap switch that takes a place offline, the counters above it,
// adding a place with its public source, and verifying everything still unconfirmed in one audited pass.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const listing = (over: Record<string, unknown> = {}) => ({
  id: 'l1',
  nameAr: 'عيادة النور',
  kind: 'CLINIC',
  specialtyAr: 'أسنان',
  villageNameAr: 'مطوبس',
  addressText: null,
  phone: null,
  notes: null,
  verificationStatus: 'VERIFIED',
  isPublished: true,
  isFeatured: false,
  featuredRank: null,
  organizationId: null,
  sources: [],
  ...over,
});

function panel(
  rows: unknown[] | { fail: number },
  onWrite?: (path: string, method: string, body: unknown) => { status?: number; body?: unknown } | undefined,
) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (method !== 'GET') return onWrite?.(path, method, JSON.parse(String(init?.body ?? '{}'))) ?? { body: {} };
    if (path === '/manage/directory-listings') {
      if (!Array.isArray(rows)) return { status: rows.fail, body: {} };
      return { body: { items: rows } };
    }
    if (path === '/manage/organizations') return { body: [] };
    return { body: {} };
  });
}

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«الأماكن» in the panel', () => {
  it('says the list could not be loaded instead of showing an empty directory', async () => {
    let attempt = 0;
    mockFetch((url) => {
      const path = new URL(url, 'http://x').pathname;
      if (path.endsWith('/manage/directory-listings')) {
        attempt += 1;
        return attempt === 1 ? { status: 500, body: {} } : { body: { items: [listing()] } };
      }
      return { body: [] };
    });
    render(<ListingsTab setMsg={() => {}} />);

    await screen.findByText(/تعذّر تحميل الأماكن \(500\)/);
    // The heading must not claim there are zero places while the read is failing.
    expect(screen.getByRole('heading', { name: 'الأماكن' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'جرّب تاني' }));
    await screen.findByRole('heading', { name: /الأماكن \(1\)/ });
  });

  it('counts what is online and what is not, and says how many places are still unconfirmed', async () => {
    panel([
      listing(),
      listing({ id: 'l2', nameAr: 'معمل الشفاء', isPublished: false }),
      listing({ id: 'l3', nameAr: 'د. خالد', verificationStatus: 'UNVERIFIED' }),
    ]);
    render(<ListingsTab setMsg={() => {}} />);

    await screen.findByRole('heading', { name: /الأماكن \(3\)/ });
    expect(screen.getByText(/الإجمالي 3 · ظاهر أونلاين 2 · مخفي 1/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /توثيق 1/ })).toBeInTheDocument();
  });

  it('adds a place with the public source it was taken from, and clears the form', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([], (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<ListingsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /الأماكن \(0\)/ });

    fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: 'عيادة النور' } });
    fireEvent.change(screen.getByLabelText('التخصص'), { target: { value: 'أسنان' } });
    fireEvent.change(screen.getByLabelText('القرية'), { target: { value: 'مطوبس' } });
    fireEvent.change(screen.getByLabelText('لينك المصدر'), { target: { value: 'https://example.com/place' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/directory-listings');
    expect(writes[0].body).toMatchObject({
      kind: 'CLINIC',
      nameAr: 'عيادة النور',
      specialtyAr: 'أسنان',
      villageNameAr: 'مطوبس',
      sources: [{ url: 'https://example.com/place' }],
    });
    expect(setMsg).toHaveBeenCalledWith('اتضاف المكان (غير موثق لحد المراجعة).');
    expect((screen.getByLabelText('الاسم') as HTMLInputElement).value).toBe('');
  });

  it('refuses a map link it cannot read instead of saving a place with no location', async () => {
    const writes: Array<unknown> = [];
    panel([], (_p, _m, body) => (writes.push(body), { body: {} }));
    const setMsg = vi.fn();
    render(<ListingsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /الأماكن \(0\)/ });

    fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: 'عيادة النور' } });
    fireEvent.change(screen.getByLabelText('الموقع على الخريطة'), { target: { value: 'مش لينك' } });
    fireEvent.click(screen.getByRole('button', { name: 'إضافة' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith(expect.stringContaining('مش قادر أقرا الموقع')));
    expect(writes).toHaveLength(0);
  });

  it('takes a place offline in one tap, and puts the row back if the server refuses', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    panel([listing()], (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { status: 500, body: {} };
    });
    const setMsg = vi.fn();
    render(<ListingsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /الأماكن \(1\)/ });

    const toggle = screen.getByLabelText('ظهور عيادة النور على الموقع');
    fireEvent.click(toggle);

    await waitFor(() => expect(writes.some((w) => w.path === '/manage/directory-listings/l1/visibility')).toBe(true));
    expect(writes.find((w) => w.path === '/manage/directory-listings/l1/visibility')!.body).toEqual({ active: false });
    // The tap answered before the request did; a refusal has to undo it and say why.
    await waitFor(() => expect(setMsg).toHaveBeenCalled());
    expect(screen.getByLabelText('ظهور عيادة النور على الموقع')).toHaveAttribute('aria-checked', 'true');
  });

  it('verifies every unconfirmed place the filters show, one audited review each, and reports what failed', async () => {
    const reviews: string[] = [];
    panel(
      [
        listing({ id: 'a', nameAr: 'الأول', verificationStatus: 'UNVERIFIED' }),
        listing({ id: 'b', nameAr: 'التاني', verificationStatus: 'UNVERIFIED' }),
      ],
      (path, _m, _body) => {
        if (path.includes('/review')) {
          reviews.push(path);
          return { body: {} };
        }
        return { body: {} };
      },
    );
    const setMsg = vi.fn();
    render(<ListingsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /الأماكن \(2\)/ });

    fireEvent.click(screen.getByRole('button', { name: 'توثيق 2' }));
    expect(await screen.findByText('اكتب سبب 5 حروف على الأقل.')).toBeInTheDocument();
    expect(reviews).toHaveLength(0);

    fireEvent.change(screen.getByLabelText('سبب التوثيق الجماعي'), { target: { value: 'شوفنا المصدر العام' } });
    fireEvent.click(screen.getByRole('button', { name: 'توثيق 2' }));

    await waitFor(() => expect(reviews).toHaveLength(2));
    expect(reviews).toContain('/directory-listings/a/review');
    expect(reviews).toContain('/directory-listings/b/review');
    expect(setMsg).toHaveBeenCalledWith('اتوثّق 2 من 2 مكان من لوحة التحكم.');
  });
});

describe('«الأماكن» - tying a place to a facility, and the decisions on it', () => {
  const ORGS = [
    { id: 'o1', name: 'عيادة النور' },
    { id: 'o2', name: 'مركز الشفاء' },
  ];

  function withOrgs(
    rows: unknown[],
    onWrite?: (path: string, method: string, body: unknown) => { status?: number; body?: unknown } | undefined,
    // A facility with more than one branch is the case the branch picker exists for; the default list has one each.
    orgs: unknown[] = ORGS,
  ) {
    return mockFetch((url, init) => {
      const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
      const method = init?.method ?? 'GET';
      if (method !== 'GET') return onWrite?.(path, method, JSON.parse(String(init?.body ?? '{}'))) ?? { body: {} };
      if (path === '/manage/directory-listings') return { body: { items: rows } };
      if (path === '/manage/organizations') return { body: orgs };
      return { body: {} };
    });
  }

  it('links a place to a facility only when a facility is picked and a reason is written', async () => {
    const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
    withOrgs([listing()], (path, method, body) => {
      writes.push({ path, method, body: body as Record<string, unknown> });
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<ListingsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.click(screen.getByRole('button', { name: 'ربط بمنشأة' }));
    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اختار المنشأة الأول.'));

    fireEvent.change(screen.getByLabelText('المنشأة'), { target: { value: 'o2' } });
    fireEvent.click(screen.getByRole('button', { name: 'ربط بمنشأة' }));
    await waitFor(() => expect(setMsg).toHaveBeenLastCalledWith('اكتب سبب 5 حروف على الأقل.'));
    expect(writes.length).toBe(0);

    fireEvent.change(screen.getByLabelText('سبب الربط'), { target: { value: 'نفس العنوان ونفس التليفون' } });
    fireEvent.click(screen.getByRole('button', { name: 'ربط بمنشأة' }));

    await waitFor(() => expect(writes.some((w) => w.path === '/manage/directory-listings/l1/link')).toBe(true));
    const call = writes.find((w) => w.path === '/manage/directory-listings/l1/link')!;
    expect(call.method).toBe('POST');
    expect(call.body).toEqual({ organizationId: 'o2', reason: 'نفس العنوان ونفس التليفون' });
    expect(setMsg.mock.calls.at(-1)![0]).toContain('اتربط المكان بالمنشأة');
    expect((screen.getByLabelText('المنشأة') as HTMLSelectElement).value).toBe('');
  });

  it('asks which branch when the facility has more than one, and sends the one picked', async () => {
    // A place is one address: linking it to a facility with two branches is a decision, not a default.
    const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
    withOrgs(
      [listing()],
      (path, method, body) => {
        writes.push({ path, method, body: body as Record<string, unknown> });
        return { body: {} };
      },
      [
        {
          id: 'o2',
          name: 'مركز الشفاء',
          branches: [
            { id: 'b1', name: 'فرع أول' },
            { id: 'b2', name: 'فرع تاني' },
          ],
        },
      ],
    );
    const setMsg = vi.fn();
    render(<ListingsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.change(screen.getByLabelText('المنشأة'), { target: { value: 'o2' } });
    fireEvent.change(screen.getByLabelText('سبب الربط'), { target: { value: 'نفس العنوان ونفس التليفون' } });
    fireEvent.click(screen.getByRole('button', { name: 'ربط بمنشأة' }));
    await waitFor(() => expect(setMsg).toHaveBeenLastCalledWith('المنشأة دي أكتر من فرع: اختار الفرع اللي المكان ده.'));
    expect(writes.length).toBe(0);

    fireEvent.change(screen.getByLabelText('الفرع'), { target: { value: 'b2' } });
    fireEvent.click(screen.getByRole('button', { name: 'ربط بمنشأة' }));
    await waitFor(() => expect(writes.some((w) => w.path === '/manage/directory-listings/l1/link')).toBe(true));
    const call = writes.find((w) => w.path === '/manage/directory-listings/l1/link')!;
    expect(call.body).toEqual({ organizationId: 'o2', branchId: 'b2', reason: 'نفس العنوان ونفس التليفون' });
  });

  it('unlinks a place from its facility, asking for a reason first', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    withOrgs([listing({ organization: { id: 'o1', name: 'عيادة النور' }, organizationId: 'o1' })], (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<ListingsTab setMsg={setMsg} />);
    await screen.findByText(/مربوط بمنشأة: عيادة النور/);

    fireEvent.click(screen.getByRole('button', { name: 'فك الربط' }));
    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اكتب سبب 5 حروف على الأقل قبل فك الربط.'));

    fireEvent.change(screen.getByLabelText('سبب الربط'), { target: { value: 'اتقفلت العيادة' } });
    fireEvent.click(screen.getByRole('button', { name: 'فك الربط' }));

    await waitFor(() => expect(writes.some((w) => w.path === '/manage/directory-listings/l1/unlink')).toBe(true));
    expect(writes.find((w) => w.path === '/manage/directory-listings/l1/unlink')!.body).toEqual({ reason: 'اتقفلت العيادة' });
    expect(setMsg.mock.calls.at(-1)![0]).toContain('اتفك الربط');
  });

  it('takes a verified place back to unverified, with the reason the log keeps', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    withOrgs([listing()], (path, _m, body) => {
      writes.push({ path, body: body as Record<string, unknown> });
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<ListingsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.click(screen.getByRole('button', { name: 'إرجاع لغير موثق' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'الرقم مش شغال' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() => expect(writes.some((w) => w.path === '/directory-listings/l1/review')).toBe(true));
    expect(writes.find((w) => w.path === '/directory-listings/l1/review')!.body).toEqual({
      decision: 'UNVERIFIED',
      reason: 'الرقم مش شغال',
    });
    expect(setMsg.mock.calls[0][0]).toContain('غير موثق');
  });

  it('deletes a place only when the typed name matches', async () => {
    const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
    withOrgs([listing()], (path, method, body) => {
      writes.push({ path, method, body: body as Record<string, unknown> });
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<ListingsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.click(screen.getByRole('button', { name: 'حذف' }));
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'مكان مكرر في الدليل' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'عيادة' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    // The refusal names what it accepts instead of only saying the name is wrong.
    expect(await screen.findByText(/اكتب بالظبط واحد من دول/)).toBeInTheDocument();
    expect(writes.length).toBe(0);

    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'عيادة النور' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    await waitFor(() => expect(writes.length).toBe(1));
    expect(writes[0].method).toBe('DELETE');
    expect(writes[0].body).toEqual({ reason: 'مكان مكرر في الدليل', confirmName: 'عيادة النور' });
    expect(setMsg.mock.calls[0][0]).toBe('اتحذف المكان.');
  });
});
