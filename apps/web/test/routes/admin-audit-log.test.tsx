import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import { inVisiblePanel } from '../helpers/admin-tab';
import { adminPanelFetch } from '../helpers/admin-panel';

const org = {
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  verificationStatus: 'VERIFIED',
  paymentDestination: 'CLINIC',
  paymentAccount: null,
  branches: [],
  _count: { memberships: 0 },
};

/** One real row: the owner suspended a clinic last night, with a reason. */
const ENTRY = {
  id: 'e1',
  action: 'ORGANIZATION_STATUS_SUSPENDED',
  actorType: 'ADMIN',
  actorKey: 'admin:a1',
  actorName: 'أحمد سعيد',
  actorDetail: 'admin@example.com',
  entityType: 'Organization',
  entityId: 'o1',
  entityLabel: 'عيادة النور',
  reason: 'شكاوى متكررة',
  createdAt: '2026-12-15T00:40:00Z',
};

const LOG = {
  entries: [ENTRY],
  total: 1,
  page: 1,
  pageSize: 25,
  pages: 1,
  filters: {
    types: [{ type: 'Organization', count: 1 }],
    actors: [{ key: 'admin:a1', kind: 'ADMIN', name: 'أحمد سعيد', detail: 'admin@example.com', count: 1 }],
  },
};

const panel = (overrides?: (url: string, init?: RequestInit) => { status?: number; body?: unknown } | undefined) =>
  adminPanelFetch({ organizations: [org], audit: LOG }, overrides);

describe('the change log screen', () => {
  it('opens from its own address and shows what changed, who did it, when, and what it touched', async () => {
    panel();
    window.history.replaceState(null, '', '/admin/manage#audit');
    render(<ManagePage />);

    expect(await screen.findByRole('heading', { name: 'سجل الإدارة' })).toBeInTheDocument();
    // The action reads as a sentence, and the thing it touched reads by name, not as a UUID.
    expect(await screen.findByText(/إيقاف منشأة/)).toBeInTheDocument();
    expect(inVisiblePanel().getByText(/عيادة النور/)).toBeInTheDocument();
    expect(screen.getAllByText(/أحمد سعيد/).length).toBeGreaterThan(0);
    expect(screen.getByText('السبب: شكاوى متكررة')).toBeInTheDocument();
    // And it is a section like the rest: a link with its own address.
    expect(screen.getByRole('link', { name: 'سجل الإدارة' }).getAttribute('href')).toBe('#audit');
  });

  it('filters by type and by person, and searches by name', async () => {
    const api = panel();
    window.history.replaceState(null, '', '/admin/manage#audit');
    render(<ManagePage />);
    await screen.findByText(/إيقاف منشأة/);

    fireEvent.change(screen.getByLabelText('نوع التغيير'), { target: { value: 'Organization' } });
    await waitFor(() => expect(api.calls.some((c) => c.url.includes('type=Organization'))).toBe(true));

    fireEvent.change(screen.getByLabelText('اللي عمل التغيير'), { target: { value: 'admin:a1' } });
    await waitFor(() => expect(api.calls.some((c) => c.url.includes('actor=admin%3Aa1') || c.url.includes('actor=admin:a1'))).toBe(true));

    fireEvent.change(screen.getByLabelText('ابحث في السجل'), { target: { value: 'عيادة النور' } });
    fireEvent.click(screen.getByRole('button', { name: 'بحث' }));
    await waitFor(() => expect(api.calls.some((c) => c.url.includes('q=%D8%B9%D9%8A%D8%A7%D8%AF%D8%A9'))).toBe(true));
  });

  it('opens one entry and reads what actually changed in it', async () => {
    const api = panel((url) =>
      url.endsWith('/platform-admin/audit-log/e1')
        ? {
            body: {
              ...ENTRY,
              metadata: {
                platformAdminId: 'a1',
                previousStatus: 'VERIFIED',
                newStatus: 'SUSPENDED',
                bookings: 0,
                date: '2026-12-15',
                patientPhone: '+201012345678',
              },
            },
          }
        : undefined,
    );
    window.history.replaceState(null, '', '/admin/manage#audit');
    render(<ManagePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'التفاصيل' }));

    expect(await screen.findByText('الحالة قبل')).toBeInTheDocument();
    expect(screen.getByText('VERIFIED')).toBeInTheDocument();
    expect(screen.getByText('SUSPENDED')).toBeInTheDocument();
    // The code is kept, labelled as a code, for the row that needs tracing back to the line that wrote it.
    expect(screen.getByText('ORGANIZATION_STATUS_SUSPENDED')).toBeInTheDocument();
    // A zero is not a change and is not printed; a date is printed the way the rest of the panel prints dates.
    expect(screen.queryByText('عدد الحجوزات')).not.toBeInTheDocument();
    expect(screen.getByText(/ديسمبر/)).toBeInTheDocument();
    // The detail is where he opens one entry to act on it, so the patient's number is there in full.
    expect(screen.getByText('+201012345678')).toBeInTheDocument();
    expect(screen.queryByText('2026-12-15')).not.toBeInTheDocument();
    expect(api.calls.some((c) => c.url.endsWith('/audit-log/e1'))).toBe(true);
  });

  it('keeps both sides of the online switch, including the half that reads «لأ»', async () => {
    panel((url) =>
      url.endsWith('/platform-admin/audit-log/e1')
        ? {
            body: {
              ...ENTRY,
              action: 'DIRECTORY_LISTING_DEACTIVATED',
              entityType: 'DirectoryListing',
              metadata: { listing: 'د. حسام دينتال كلينيك', previousPublished: true, newPublished: false, verificationStatus: 'VERIFIED' },
            },
          }
        : undefined,
    );
    window.history.replaceState(null, '', '/admin/manage#audit');
    render(<ManagePage />);
    fireEvent.click(await screen.findByRole('button', { name: 'التفاصيل' }));

    // The state before and the state after, both printed: «كان ظاهر» alone does not say the place is off the site now.
    expect(await screen.findByText(/ظاهر أونلاين قبل/)).toBeInTheDocument();
    expect(screen.getByText(/ظاهر أونلاين بعد/)).toBeInTheDocument();
    expect(screen.getByText('أيوه')).toBeInTheDocument();
    expect(screen.getByText('لأ')).toBeInTheDocument();
  });

  it('shows changes only, and brings the views back when he asks for them', async () => {
    const api = panel();
    window.history.replaceState(null, '', '/admin/manage#audit');
    render(<ManagePage />);
    await screen.findByText(/إيقاف منشأة/);

    // Opening the log does not ask for the view rows: what changed is the question.
    expect(api.calls.some((c) => c.url.includes('views=1'))).toBe(false);

    fireEvent.click(screen.getByLabelText('وريني المشاهدات كمان'));
    await waitFor(() => expect(api.calls.some((c) => c.url.includes('views=1'))).toBe(true));
  });

  it('says there is nothing yet instead of drawing a row of zeros', async () => {
    window.history.replaceState(null, '', '/admin/manage#audit');
    adminPanelFetch({ organizations: [org] });
    render(<ManagePage />);

    expect(await screen.findByText('مفيش دلوقتي.')).toBeInTheDocument();
    // No totals line, no counts: an empty log is one sentence, not a table of zeroes.
    expect(screen.queryByText(/من \d+ عملية/)).not.toBeInTheDocument();
  });

  it('says the log failed to load instead of showing an empty screen', async () => {
    panel((url) => (url.includes('/platform-admin/audit-log') ? { status: 500, body: {} } : undefined));
    window.history.replaceState(null, '', '/admin/manage#audit');
    render(<ManagePage />);

    expect(await screen.findByRole('alert')).toHaveTextContent('تعذّر تحميل السجل (500). جرّب تاني.');
    expect(screen.getByRole('button', { name: 'جرّب تاني' })).toBeInTheDocument();
  });
});
