import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FeaturedTab } from '../../app/admin/manage/tabs/FeaturedTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «المتميزين»: the strip at the top of the home page. The assertions are about the order he sees, what the search
// offers, and the two writes behind every move.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const place = (over: Record<string, unknown>) => ({
  id: 'x',
  nameAr: 'مكان',
  specialtyAr: 'تخصص',
  villageNameAr: 'قرية',
  kind: 'CLINIC',
  isFeatured: false,
  featuredRank: null,
  phone: null,
  ...over,
});

const items = [
  place({ id: 'l1', nameAr: 'عيادة النور', specialtyAr: 'أطفال', villageNameAr: 'مطوبس', isFeatured: true, featuredRank: 2 }),
  place({ id: 'l2', nameAr: 'معمل الشفاء', specialtyAr: 'تحاليل', villageNameAr: 'دجلة', isFeatured: true, featuredRank: 1 }),
  place({ id: 'l3', nameAr: 'صيدلية الرحمة', specialtyAr: 'صيدلية', villageNameAr: 'دجلة' }),
];

type Rows = { items?: unknown[]; write?: { status?: number; body: unknown } };

function routes(rows: Rows = {}) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (path.startsWith('/manage/directory-listings') && method === 'GET') return { body: { items: rows.items ?? items } };
    if (method === 'PATCH') return rows.write ?? { body: {} };
    return undefined;
  });
}

const patches = (calls: Array<{ url: string; init?: RequestInit }>) =>
  calls
    .filter((c) => c.init?.method === 'PATCH')
    .map((c) => ({ url: c.url.replace(/^.*\/platform-admin/, ''), body: JSON.parse(String(c.init!.body)) }));

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«المتميزين» - the strip at the top of the home page', () => {
  it('shows the featured places in the order he set, numbered from one', async () => {
    routes();
    render(<FeaturedTab setMsg={() => {}} />);

    expect(await screen.findByRole('heading', { name: /^1\. معمل الشفاء/ })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /^2\. عيادة النور/ })).toBeInTheDocument();
    expect(screen.getByText(/تحاليل · دجلة/)).toBeInTheDocument();
  });

  it('says the strip is empty and how to fill it', async () => {
    routes({ items: [place({ id: 'l3', nameAr: 'صيدلية الرحمة' })] });
    render(<FeaturedTab setMsg={() => {}} />);

    expect(await screen.findByText('مفيش أماكن في المتميزين دلوقتي. ابحث فوق واضغط «أضف للمتميزين».')).toBeInTheDocument();
  });

  it('offers only places that are not featured yet, matched on the name, the specialty or the village', async () => {
    routes();
    render(<FeaturedTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /^1\. معمل الشفاء/ });

    fireEvent.change(screen.getByLabelText('ابحث عن مكان'), { target: { value: 'دجلة' } });

    expect(await screen.findByRole('heading', { name: /صيدلية الرحمة/ })).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'أضف للمتميزين' })).toHaveLength(1);
  });

  it('adds a place to the end of the strip, with the reason recorded', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<FeaturedTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /^1\. معمل الشفاء/ });

    fireEvent.change(screen.getByLabelText('ابحث عن مكان'), { target: { value: 'الرحمة' } });
    fireEvent.click(await screen.findByRole('button', { name: 'أضف للمتميزين' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتضاف للمتميزين.'));
    expect(patches(calls)).toEqual([
      {
        url: '/manage/directory-listings/l3',
        body: { isFeatured: true, featuredRank: 3, reason: 'ترتيب المتميزين من لوحة التحكم' },
      },
    ]);
  });

  it('takes a place out of the strip and clears its rank', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<FeaturedTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /^1\. معمل الشفاء/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'شيله من المتميزين' })[0]);

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتشال من المتميزين.'));
    expect(patches(calls)[0]).toEqual({
      url: '/manage/directory-listings/l2',
      body: { isFeatured: false, featuredRank: null, reason: 'ترتيب المتميزين من لوحة التحكم' },
    });
  });

  it('moves a place down one step by renumbering both neighbours', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<FeaturedTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /^1\. معمل الشفاء/ });

    fireEvent.click(screen.getByRole('button', { name: 'تنزيل معمل الشفاء' }));

    await waitFor(() => expect(patches(calls)).toHaveLength(2));
    expect(patches(calls)).toEqual([
      { url: '/manage/directory-listings/l2', body: { featuredRank: 2, reason: 'ترتيب المتميزين من لوحة التحكم' } },
      { url: '/manage/directory-listings/l1', body: { featuredRank: 1, reason: 'ترتيب المتميزين من لوحة التحكم' } },
    ]);
    expect(setMsg).toHaveBeenCalledWith('اتغيّر الترتيب.');
  });

  it('will not move the first place up or the last place down', async () => {
    routes();
    render(<FeaturedTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /^1\. معمل الشفاء/ });

    expect(screen.getByRole('button', { name: 'رفع معمل الشفاء' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'تنزيل عيادة النور' })).toBeDisabled();
  });

  it("shows the API's own Arabic when a change is refused", async () => {
    const setMsg = vi.fn();
    routes({ write: { status: 409, body: { messageAr: 'مش ممكن تغير الترتيب دلوقتي.' } } });
    render(<FeaturedTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /^1\. معمل الشفاء/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'شيله من المتميزين' })[0]);

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('مش ممكن تغير الترتيب دلوقتي.'));
  });
});
