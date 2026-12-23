import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FeaturedTab } from '../../app/admin/manage/tabs/FeaturedTab';
import { ClaimsTab } from '../../app/admin/manage/tabs/ClaimsTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch, urls } from '../helpers/fetch';

// «المتميزين» and «طلبات استلام الصفحات»: who sits in the home-page strip and in what order, and the owner's decision
// on a place that someone says is theirs.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const listing = (over: Record<string, unknown> = {}) => ({
  id: 'l1',
  nameAr: 'عيادة النور',
  kind: 'CLINIC',
  specialtyAr: 'أسنان',
  villageNameAr: 'مطوبس',
  isFeatured: false,
  featuredRank: null,
  organizationId: null,
  phone: null,
  ...over,
});

const claim = (over: Record<string, unknown> = {}) => ({
  id: 'cl1',
  listing: { id: 'l9', nameAr: 'معمل الشفاء', kind: 'LAB', villageNameAr: 'مطوبس', phone: null, organizationId: null },
  contactName: 'أحمد سعيد',
  contactPhone: '01000000000',
  contactEmail: null,
  user: null,
  submittedPlacePhone: '01011112222',
  specialtyAr: null,
  message: null,
  organization: null,
  status: 'PENDING',
  createdAt: '2026-12-18T10:00:00.000Z',
  decidedAt: null,
  ...over,
});

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«المتميزين»', () => {
  it('draws the strip in the order the owner set, numbered, and leaves out everything else', async () => {
    mockFetch((url) => {
      const path = new URL(url, 'http://x').pathname;
      if (path.endsWith('/manage/directory-listings'))
        return {
          body: {
            items: [
              listing({ id: 'l1', nameAr: 'الثاني', isFeatured: true, featuredRank: 2 }),
              listing({ id: 'l2', nameAr: 'الأول', isFeatured: true, featuredRank: 1 }),
              listing({ id: 'l3', nameAr: 'مش مميز' }),
            ],
          },
        };
      return { body: {} };
    });
    render(<FeaturedTab setMsg={() => {}} />);

    await screen.findByRole('heading', { name: /1\. الأول/ });
    expect(screen.getByRole('heading', { name: /2\. الثاني/ })).toBeInTheDocument();
    expect(screen.queryByText(/مش مميز/)).toBeNull();
  });

  it('says the strip is empty instead of drawing nothing at all', async () => {
    mockFetch(() => ({ body: { items: [] } }));
    render(<FeaturedTab setMsg={() => {}} />);
    await screen.findByText(/مفيش أماكن في المتميزين دلوقتي/);
  });

  it('adds a searched place to the end of the strip with a reason the audit log can read', async () => {
    const writes: Array<{ path: string; method: string; body: unknown }> = [];
    mockFetch((url, init) => {
      const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
      const method = init?.method ?? 'GET';
      if (method !== 'GET') {
        writes.push({ path, method, body: JSON.parse(String(init?.body)) });
        return { body: {} };
      }
      if (path === '/manage/directory-listings')
        return { body: { items: [listing({ id: 'l2', nameAr: 'الأول', isFeatured: true, featuredRank: 1 }), listing()] } };
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<FeaturedTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /1\. الأول/ });

    fireEvent.change(screen.getByLabelText('ابحث عن مكان'), { target: { value: 'النور' } });
    fireEvent.click(await screen.findByRole('button', { name: 'أضف للمتميزين' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].method).toBe('PATCH');
    expect(writes[0].path).toBe('/manage/directory-listings/l1');
    // One place already in the strip, so the new one goes second, not first.
    expect(writes[0].body).toMatchObject({ isFeatured: true, featuredRank: 2 });
    expect(setMsg).toHaveBeenCalledWith('اتضاف للمتميزين.');
  });

  it('moves a place up by renumbering it and the one above it, and cannot move the first one up', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    mockFetch((url, init) => {
      const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
      const method = init?.method ?? 'GET';
      if (method !== 'GET') {
        writes.push({ path, body: JSON.parse(String(init?.body)) });
        return { body: {} };
      }
      if (path === '/manage/directory-listings')
        return {
          body: {
            items: [
              listing({ id: 'a', nameAr: 'الأول', isFeatured: true, featuredRank: 1 }),
              listing({ id: 'b', nameAr: 'الثاني', isFeatured: true, featuredRank: 2 }),
            ],
          },
        };
      return { body: {} };
    });
    render(<FeaturedTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /2\. الثاني/ });

    expect(screen.getByRole('button', { name: 'رفع الأول' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'تنزيل الثاني' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'رفع الثاني' }));
    await waitFor(() => expect(writes).toHaveLength(2));
    // The two neighbours swap ranks in one move, so the strip never shows a half-moved list.
    expect(writes.map((w) => [w.path, w.body.featuredRank])).toEqual([
      ['/manage/directory-listings/b', 1],
      ['/manage/directory-listings/a', 2],
    ]);
  });

  it('takes a place out of the strip and clears its rank', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    mockFetch((url, init) => {
      const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
      const method = init?.method ?? 'GET';
      if (method !== 'GET') {
        writes.push({ path, body: JSON.parse(String(init?.body)) });
        return { body: {} };
      }
      if (path === '/manage/directory-listings') return { body: { items: [listing({ isFeatured: true, featuredRank: 1 })] } };
      return { body: {} };
    });
    render(<FeaturedTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /1\. عيادة النور/ });

    fireEvent.click(screen.getByRole('button', { name: 'شيله من المتميزين' }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).toMatchObject({ isFeatured: false, featuredRank: null });
  });
});

describe('«طلبات استلام الصفحات»', () => {
  it('counts the claims per state, shows the total, and opens on the pending ones', async () => {
    const { calls } = mockFetch((url) => {
      const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
      if (path.startsWith('/manage/directory-claims'))
        return { body: { items: [claim()], counts: { PENDING: 1, APPROVED: 4, REJECTED: 2 } } };
      return { body: {} };
    });
    render(<ClaimsTab setMsg={() => {}} />);

    await screen.findByRole('heading', { name: /معمل الشفاء/ });
    expect(urls(calls)[0]).toContain('status=PENDING');
    expect(screen.getByRole('button', { name: 'تحت المراجعة (1)' })).toBeInTheDocument();
    expect(screen.getByText('الإجمالي 7')).toBeInTheDocument();
    expect(screen.getByText(/مقدّم الطلب:/)).toBeInTheDocument();
    expect(screen.getByText('01011112222')).toBeInTheDocument();
    expect(screen.getByText('مفيش منشأة مرتبطة')).toBeInTheDocument();
  });

  it('re-asks with the state the owner picked', async () => {
    const { calls } = mockFetch((url) => {
      const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
      if (path.startsWith('/manage/directory-claims')) return { body: { items: [], counts: {} } };
      return { body: {} };
    });
    render(<ClaimsTab setMsg={() => {}} />);
    await screen.findByText('مفيش طلبات في الحالة دي.');

    fireEvent.click(screen.getByRole('button', { name: 'مرفوضة' }));
    await waitFor(() => expect(urls(calls).some((u) => u.includes('status=REJECTED'))).toBe(true));
  });

  it('records the owner’s decision on a claim that has no account yet, and says what is still needed', async () => {
    const writes: Array<{ path: string; body: Record<string, unknown> }> = [];
    mockFetch((url, init) => {
      const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
      const method = init?.method ?? 'GET';
      if (method !== 'GET') {
        writes.push({ path, body: JSON.parse(String(init?.body)) });
        return { body: {} };
      }
      if (path.startsWith('/manage/directory-claims')) return { body: { items: [claim()], counts: { PENDING: 1 } } };
      return { body: {} };
    });
    const setMsg = vi.fn();
    render(<ClaimsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /معمل الشفاء/ });

    fireEvent.click(screen.getByRole('button', { name: 'اعتماد الطلب' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'اتأكدنا من صاحب المكان' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/directory-claims/cl1/decision');
    expect(writes[0].body).toMatchObject({ approve: true });
    expect(setMsg).toHaveBeenCalledWith(expect.stringContaining('لسه محتاج يعمل حساب'));
  });

  it('shows the reason a load failed and offers to try again', async () => {
    let attempt = 0;
    mockFetch(() => {
      attempt += 1;
      return attempt === 1 ? { status: 500, body: {} } : { body: { items: [], counts: {} } };
    });
    render(<ClaimsTab setMsg={() => {}} />);

    await screen.findByRole('alert');
    expect(screen.getByText(/تعذّر تحميل الطلبات/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'جرّب تاني' }));
    await screen.findByText('مفيش طلبات في الحالة دي.');
  });
});
