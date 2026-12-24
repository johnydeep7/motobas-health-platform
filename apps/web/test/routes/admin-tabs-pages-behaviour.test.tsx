import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PagesTab } from '../../app/admin/manage/tabs/PagesTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «صفحات المنشآت»: the list of organizations and their branches, and the door into each branch page. The panel that
// edits the page itself has its own tests, so it is replaced here with a marker: what this file checks is which branch
// the tab opens and what it says when there is nothing to show.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));
vi.mock('../../app/_components/FacilityPagePanel', () => ({
  default: ({ branchId, title }: { branchId: string; title: string }) => (
    <p>
      لوحة الصفحة: {title} ({branchId})
    </p>
  ),
}));

const org = (over: Record<string, unknown> = {}) => ({
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  verificationStatus: 'VERIFIED',
  paymentDestination: 'PLATFORM',
  paymentAccount: null,
  branches: [
    { id: 'b1', name: 'فرع مطوبس', village: { id: 'v1', nameAr: 'مطوبس' }, isActive: true },
    { id: 'b2', name: 'فرع دجلة', village: { id: 'v2', nameAr: 'دجلة' }, isActive: false },
  ],
  _count: { memberships: 3 },
  ...over,
});

const empty = org({ id: 'o2', name: 'معمل الشفاء', type: 'LABORATORY', verificationStatus: 'PENDING', branches: [] });

type Rows = { orgs?: unknown[]; status?: number };

function routes(rows: Rows = {}) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    if (path.startsWith('/manage/organizations') && (init?.method ?? 'GET') === 'GET')
      return { status: rows.status ?? 200, body: rows.orgs ?? [org(), empty] };
    return undefined;
  });
}

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«صفحات المنشآت» - the branches whose pages patients see', () => {
  it('shows each organization with its type and standing, and each branch with its village and whether it is on', async () => {
    routes();
    render(<PagesTab setMsg={() => {}} />);

    expect(await screen.findByRole('heading', { name: /عيادة النور/ })).toBeInTheDocument();
    expect(screen.getByText(/عيادة · موثقة/)).toBeInTheDocument();
    expect(screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === 'فرع مطوبس · مطوبس · مفعّل')).toBeInTheDocument();
    expect(screen.getByText((_, el) => el?.tagName === 'P' && el.textContent === 'فرع دجلة · دجلة · غير مفعّل')).toBeInTheDocument();
    expect(screen.getByText(/معمل · قيد المراجعة/)).toBeInTheDocument();
  });

  it('says an organization has no branches yet, so there is no page to show patients', async () => {
    routes();
    render(<PagesTab setMsg={() => {}} />);

    expect(await screen.findByText('المنشأة ملهاش فروع لسه، فمفيش صفحة تظهر للمرضى.')).toBeInTheDocument();
  });

  it('filters by the organization name or the branch name', async () => {
    routes();
    render(<PagesTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.change(screen.getByLabelText('ابحث عن منشأة'), { target: { value: 'دجلة' } });
    expect(screen.getByRole('heading', { name: /عيادة النور/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /معمل الشفاء/ })).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('ابحث عن منشأة'), { target: { value: 'الشفاء' } });
    expect(screen.getByRole('heading', { name: /معمل الشفاء/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /عيادة النور/ })).not.toBeInTheDocument();
  });

  it('says there is no match instead of showing a stale list', async () => {
    routes();
    render(<PagesTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.change(screen.getByLabelText('ابحث عن منشأة'), { target: { value: 'حاجة مش موجودة' } });

    expect(screen.getByText('مفيش منشآت مطابقة.')).toBeInTheDocument();
  });

  it('opens the page panel for the branch he pressed, and closes it again', async () => {
    routes();
    render(<PagesTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'الصور والمنتجات والعروض' })[0]);
    expect(await screen.findByText('لوحة الصفحة: صفحة فرع مطوبس (b1)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'إغلاق' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'إغلاق' }));
    expect(screen.queryByText(/لوحة الصفحة/)).not.toBeInTheDocument();
  });

  it('links each branch to its own public page', async () => {
    routes();
    render(<PagesTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    const links = screen.getAllByRole('link', { name: 'افتح الصفحة' });
    expect(links[0]).toHaveAttribute('href', '/clinic/b1');
    expect(links[1]).toHaveAttribute('href', '/clinic/b2');
  });

  it('tells him the organizations could not be loaded', async () => {
    const setMsg = vi.fn();
    routes({ status: 500 });
    render(<PagesTab setMsg={setMsg} />);

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('مقدرناش نحمّل المنشآت.'));
    expect(screen.getByText('مفيش منشآت مطابقة.')).toBeInTheDocument();
  });
});
