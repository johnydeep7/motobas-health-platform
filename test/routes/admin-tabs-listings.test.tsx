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
