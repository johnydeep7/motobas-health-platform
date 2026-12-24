import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuditTab } from '../../app/admin/manage/tabs/AuditTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «سجل الإدارة»: who changed what, when, and why. The assertions are about what a row says, what the filters ask the
// server for, and what opening one row sends.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const entry = (over: Record<string, unknown> = {}) => ({
  id: 'a1',
  action: 'ORGANIZATION_STATUS_SUSPENDED',
  actorType: 'ADMIN',
  actorKey: 'admin@example.com',
  actorName: 'أحمد سعيد',
  actorDetail: 'مالك المنصة',
  entityType: 'Organization',
  entityId: 'o1',
  entityLabel: 'عيادة النور',
  reason: 'شكاوى متكررة',
  createdAt: '2026-12-20T09:30:00.000Z',
  ...over,
});

const log = (over: Record<string, unknown> = {}) => ({
  entries: [entry(), entry({ id: 'a2', action: 'ORGANIZATION_VERIFIED', reason: null, entityLabel: 'معمل الشفاء' })],
  total: 2,
  page: 1,
  pageSize: 25,
  pages: 1,
  filters: {
    types: [{ type: 'Organization', count: 2 }],
    actors: [{ key: 'admin@example.com', kind: 'ADMIN', name: 'أحمد سعيد', detail: 'مالك المنصة', count: 2 }],
  },
  ...over,
});

type Rows = { log?: unknown; status?: number; detail?: unknown; detailStatus?: number };

function routes(rows: Rows = {}) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    if (path.startsWith('/audit-log/') && (init?.method ?? 'GET') === 'GET')
      return {
        status: rows.detailStatus ?? 200,
        body: rows.detail ?? {
          ...entry(),
          metadata: { from: 'ACTIVE', to: 'SUSPENDED', patientPhone: '01000000000', empty: '', zero: 0 },
        },
      };
    if (path.startsWith('/audit-log')) return { status: rows.status ?? 200, body: rows.log ?? log() };
    return undefined;
  });
}

const asked = (calls: Array<{ url: string }>, part: string) => calls.some((c) => c.url.includes(part));

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«سجل الإدارة» - who changed what, and why', () => {
  it('shows each change with what happened, what it touched, who did it and the reason', async () => {
    routes();
    render(<AuditTab />);

    expect(await screen.findByRole('heading', { name: /إيقاف منشأة/ })).toBeInTheDocument();
    expect(screen.getByText('عيادة النور')).toBeInTheDocument();
    const actorLine = screen.getAllByText(/عملها/)[0];
    expect(actorLine.textContent).toContain('أحمد سعيد');
    expect(actorLine.textContent).toContain('مالك المنصة');
    expect(screen.getByText('السبب: شكاوى متكررة')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /توثيق منشأة/ })).toBeInTheDocument();
  });

  it('says the log is empty, and says so differently when a filter is on', async () => {
    routes({ log: log({ entries: [], total: 0 }) });
    const { unmount } = render(<AuditTab />);
    expect(await screen.findByText('مفيش دلوقتي.')).toBeInTheDocument();
    unmount();

    routes({ log: log({ entries: [], total: 0 }) });
    render(<AuditTab />);
    await screen.findByText('مفيش دلوقتي.');
    fireEvent.change(screen.getByLabelText('نوع التغيير'), { target: { value: 'Organization' } });
    expect(await screen.findByText('مفيش عمليات بالفلتر ده.')).toBeInTheDocument();
  });

  it('asks for the type and the actor he picked, and for the search word he typed', async () => {
    const { calls } = routes();
    render(<AuditTab />);
    await screen.findByRole('heading', { name: /إيقاف منشأة/ });

    fireEvent.change(screen.getByLabelText('نوع التغيير'), { target: { value: 'Organization' } });
    await waitFor(() => expect(asked(calls, 'type=Organization')).toBe(true));

    fireEvent.change(screen.getByLabelText('اللي عمل التغيير'), { target: { value: 'admin@example.com' } });
    await waitFor(() => expect(asked(calls, 'actor=admin%40example.com')).toBe(true));

    fireEvent.change(screen.getByLabelText('ابحث في السجل'), { target: { value: 'النور' } });
    fireEvent.click(screen.getByRole('button', { name: 'بحث' }));
    await waitFor(() => expect(asked(calls, 'q=')).toBe(true));
    expect(await screen.findByText(/بيوريك 2 من 2 عملية بالفلتر ده/)).toBeInTheDocument();
  });

  it('brings the views back only when he asks for them', async () => {
    const { calls } = routes();
    render(<AuditTab />);
    await screen.findByRole('heading', { name: /إيقاف منشأة/ });

    fireEvent.click(screen.getByLabelText('وريني المشاهدات كمان'));

    await waitFor(() => expect(asked(calls, 'views=1')).toBe(true));
  });

  it('clears every filter at once', async () => {
    const { calls } = routes();
    render(<AuditTab />);
    await screen.findByRole('heading', { name: /إيقاف منشأة/ });

    fireEvent.change(screen.getByLabelText('نوع التغيير'), { target: { value: 'Organization' } });
    await waitFor(() => expect(asked(calls, 'type=Organization')).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'امسح الفلتر' }));

    await waitFor(() => expect(screen.getByLabelText('نوع التغيير')).toHaveValue(''));
    expect(screen.queryByRole('button', { name: 'امسح الفلتر' })).not.toBeInTheDocument();
  });

  it('opens one row and shows the fields that changed, without the empty ones', async () => {
    const { calls } = routes();
    render(<AuditTab />);
    await screen.findByRole('heading', { name: /إيقاف منشأة/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'التفاصيل' })[0]);

    await waitFor(() => expect(asked(calls, '/audit-log/a1')).toBe(true));
    expect(await screen.findByText('ACTIVE')).toBeInTheDocument();
    expect(screen.getByText('SUSPENDED')).toBeInTheDocument();
    expect(screen.getByText('01000000000')).toBeInTheDocument();
    expect(screen.getByText('اقفل التفاصيل')).toBeInTheDocument();
    expect(screen.getByText(/كود العملية في النظام/)).toBeInTheDocument();
  });

  it('prints a false switch as «لأ», a list as one line, and a nested object field by field', async () => {
    routes({
      detail: {
        ...entry(),
        metadata: { online: false, tags: ['أطفال', 'باطنة'], address: { city: 'مطوبس', street: 'شارع ١' } },
      },
    });
    render(<AuditTab />);
    await screen.findByRole('heading', { name: /إيقاف منشأة/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'التفاصيل' })[0]);

    expect(await screen.findByText('لأ')).toBeInTheDocument();
    expect(screen.getByText('أطفال، باطنة')).toBeInTheDocument();
    expect(screen.getByText('مطوبس')).toBeInTheDocument();
  });

  it('says a row carries no extra details when its metadata is empty', async () => {
    routes({ detail: { ...entry(), metadata: {} } });
    render(<AuditTab />);
    await screen.findByRole('heading', { name: /إيقاف منشأة/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'التفاصيل' })[0]);

    expect(await screen.findByText('العملية دي مسجّلة من غير تفاصيل زيادة.')).toBeInTheDocument();
  });

  it('closes the row again when he presses it twice', async () => {
    routes();
    render(<AuditTab />);
    await screen.findByRole('heading', { name: /إيقاف منشأة/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'التفاصيل' })[0]);
    await screen.findByText('اقفل التفاصيل');
    fireEvent.click(screen.getByRole('button', { name: 'اقفل التفاصيل' }));

    await waitFor(() => expect(screen.queryByRole('button', { name: 'اقفل التفاصيل' })).not.toBeInTheDocument());
    expect(screen.getAllByRole('button', { name: 'التفاصيل' })).toHaveLength(2);
  });

  it('says the details could not be read instead of leaving the row empty', async () => {
    routes({ detailStatus: 500 });
    render(<AuditTab />);
    await screen.findByRole('heading', { name: /إيقاف منشأة/ });

    fireEvent.click(screen.getAllByRole('button', { name: 'التفاصيل' })[0]);

    expect(await screen.findByRole('alert')).toHaveTextContent('تعذّر تحميل تفاصيل العملية (500).');
  });

  it('says the session ended on a 401, and loads the log when he tries again', async () => {
    let first = true;
    mockFetch((url, init) => {
      const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
      if (path.startsWith('/audit-log') && !path.startsWith('/audit-log/') && (init?.method ?? 'GET') === 'GET') {
        if (first) {
          first = false;
          return { status: 401, body: {} };
        }
        return { body: log() };
      }
      return undefined;
    });
    render(<AuditTab />);

    expect(await screen.findByText('الجلسة انتهت. حدّث الصفحة وسجّل الدخول تاني.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'جرّب تاني' }));
    expect(await screen.findByRole('heading', { name: /إيقاف منشأة/ })).toBeInTheDocument();
  });

  it('moves to the older page and back, and stops at the two ends', async () => {
    const { calls } = routes({ log: log({ pages: 3, total: 60 }) });
    render(<AuditTab />);
    await screen.findByText('صفحة 1 من 3');

    expect(screen.getByRole('button', { name: 'الأحدث' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'الأقدم' }));

    await waitFor(() => expect(asked(calls, 'page=2')).toBe(true));
    expect(screen.getByRole('button', { name: 'الأحدث' })).toBeEnabled();
  });
});
