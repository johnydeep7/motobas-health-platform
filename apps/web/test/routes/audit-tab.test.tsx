import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AuditTab } from '../../app/admin/manage/tabs/AuditTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch, urls } from '../helpers/fetch';

// «سجل الإدارة»: the record of what changed in the panel, who changed it and why, with the filters and paging an
// owner needs when he is looking for one change.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const entry = (over: Record<string, unknown> = {}) => ({
  id: 'a1',
  action: 'ORGANIZATION_VERIFIED',
  entityType: 'ORGANIZATION',
  entityLabel: 'عيادة النور',
  actorName: 'أحمد',
  actorDetail: 'admin@example.com',
  reason: 'اتأكدنا من الترخيص',
  createdAt: '2026-12-20T10:00:00.000Z',
  ...over,
});

const EMPTY = { entries: [], total: 0, page: 1, pageSize: 25, pages: 1, filters: { types: [], actors: [] } };

function panel(log: Record<string, unknown>, onRead?: (path: string) => { status?: number; body?: unknown } | undefined) {
  return mockFetch((url) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const override = onRead?.(path);
    if (override) return override;
    if (path.startsWith('/audit-log/')) return { body: { before: { nameAr: 'قديم' }, after: { nameAr: 'جديد' } } };
    if (path.startsWith('/audit-log')) return { body: log };
    return { body: {} };
  });
}

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«سجل الإدارة»', () => {
  it('shows each change with what happened, on what, who did it and why', async () => {
    panel({ ...EMPTY, entries: [entry()], total: 1 });
    render(<AuditTab />);

    await screen.findByRole('heading', { name: /عيادة النور/ });
    expect(screen.getByText(/عملها/)).toBeInTheDocument();
    expect(screen.getByText('أحمد')).toBeInTheDocument();
    expect(screen.getByText(/السبب: اتأكدنا من الترخيص/)).toBeInTheDocument();
  });

  it('searches the record and sends the term, starting again from the first page', async () => {
    const { calls } = panel({ ...EMPTY, entries: [entry()], total: 1 });
    render(<AuditTab />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    const box = screen.getByLabelText('ابحث في السجل');
    fireEvent.change(box, { target: { value: 'عيادة النور' } });
    fireEvent.submit(box.closest('form')!);
    await waitFor(() => expect(urls(calls).some((u) => u.includes('q='))).toBe(true));
    expect(urls(calls).at(-1)).toContain('page=1');
  });

  it('pages through the record and says where it is', async () => {
    const { calls } = panel({ ...EMPTY, entries: [entry()], total: 60, page: 1, pages: 3 });
    render(<AuditTab />);
    await screen.findByText('صفحة 1 من 3');

    expect(screen.getByRole('button', { name: 'الأحدث' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'الأقدم' }));
    await waitFor(() => expect(urls(calls).some((u) => u.includes('page=2'))).toBe(true));
  });

  it('opens one change in place, and says so when its details cannot be read', async () => {
    panel({ ...EMPTY, entries: [entry()], total: 1 }, (path) => (path === '/audit-log/a1' ? { status: 500, body: {} } : undefined));
    render(<AuditTab />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.click(screen.getByRole('button', { name: 'التفاصيل' }));
    await screen.findByRole('alert');
    expect(screen.getByText(/تعذّر تحميل تفاصيل العملية \(500\)/)).toBeInTheDocument();
  });

  it('says the record is empty, and says it differently when a filter is on', async () => {
    panel({ ...EMPTY });
    render(<AuditTab />);
    await screen.findByText('مفيش دلوقتي.');
    expect(screen.getByText(/أول ما يحصل تغيير في اللوحة هيظهر هنا/)).toBeInTheDocument();

    const box = screen.getByLabelText('ابحث في السجل');
    fireEvent.change(box, { target: { value: 'حاجة مش موجودة' } });
    fireEvent.submit(box.closest('form')!);
    await screen.findByText('مفيش عمليات بالفلتر ده.');
  });
});

describe('«سجل الإدارة» - the detail, the failure and the way back', () => {
  it('prints a change’s metadata the way a person reads it, and drops the empty values', async () => {
    const detail = {
      id: 'a1',
      action: 'ORGANIZATION_VERIFIED',
      entityType: 'ORGANIZATION',
      entityLabel: 'عيادة النور',
      entityId: 'o1',
      actorName: 'أحمد',
      actorDetail: 'admin@example.com',
      reason: 'اتأكدنا من الترخيص',
      createdAt: '2026-12-20T10:00:00.000Z',
      metadata: {
        isPublished: false,
        patientPhone: '01000000000',
        status: 'CONFIRMED',
        count: 3,
        tags: ['أشهر', 'أسنان'],
        startsAt: '2026-12-20T10:30:00.000Z',
        day: '2026-12-20',
        nested: { nameAr: 'عيادة النور' },
        nothing: '',
        zero: 0,
      },
    };
    const { calls } = panel({ ...EMPTY, entries: [entry()], total: 1 }, (path) =>
      path.startsWith('/audit-log/') ? { body: detail } : undefined,
    );
    render(<AuditTab />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.click(screen.getByRole('button', { name: 'التفاصيل' }));
    await waitFor(() => expect(urls(calls).some((u) => u.includes('/audit-log/a1'))).toBe(true));

    expect(await screen.findByText('لأ')).toBeInTheDocument();
    expect(screen.getByText('مؤكد')).toBeInTheDocument();
    expect(screen.getByText('أشهر، أسنان')).toBeInTheDocument();
    expect(screen.getByText('3')).toBeInTheDocument();
    expect(screen.getByText('01000000000')).toHaveAttribute('dir', 'ltr');
    expect(screen.getByText('الاسم:')).toBeInTheDocument();
    expect(screen.getByText(/ديسمبر/)).toBeInTheDocument();
  });

  it('closes the open change again without asking for it twice', async () => {
    const { calls } = panel({ ...EMPTY, entries: [entry()], total: 1 }, (path) =>
      path.startsWith('/audit-log/')
        ? {
            body: {
              id: 'a1',
              action: 'ORGANIZATION_VERIFIED',
              entityType: 'ORGANIZATION',
              entityLabel: 'عيادة النور',
              entityId: 'o1',
              actorName: 'أحمد',
              actorDetail: 'admin@example.com',
              reason: 'اتأكدنا من الترخيص',
              createdAt: '2026-12-20T10:00:00.000Z',
              metadata: { isPublished: true },
            },
          }
        : undefined,
    );
    render(<AuditTab />);
    await screen.findByRole('heading', { name: /عيادة النور/ });

    fireEvent.click(screen.getByRole('button', { name: 'التفاصيل' }));
    await screen.findByRole('button', { name: 'اقفل التفاصيل' });
    const asked = urls(calls).filter((u) => u.includes('/audit-log/a1')).length;
    expect(asked).toBe(1);

    fireEvent.click(screen.getByRole('button', { name: 'اقفل التفاصيل' }));
    await screen.findByRole('button', { name: 'التفاصيل' });

    fireEvent.click(screen.getByRole('button', { name: 'التفاصيل' }));
    await screen.findByRole('button', { name: 'اقفل التفاصيل' });
    expect(urls(calls).filter((u) => u.includes('/audit-log/a1')).length).toBe(asked);
  });

  it('keeps the record on screen with a way to try again when it cannot be read', async () => {
    let attempt = 0;
    panel({ ...EMPTY }, (path) => {
      if (!path.startsWith('/audit-log')) return undefined;
      attempt += 1;
      return attempt === 1 ? { status: 500, body: {} } : { body: { ...EMPTY, entries: [entry()], total: 1 } };
    });
    render(<AuditTab />);

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/500/);

    fireEvent.click(screen.getByRole('button', { name: 'جرّب تاني' }));

    await screen.findByRole('heading', { name: /عيادة النور/ });
    expect(attempt).toBe(2);
  });
});
