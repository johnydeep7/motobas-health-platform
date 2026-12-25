import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { OrgsTab, filterOrgs } from '../../app/admin/manage/tabs/OrgsTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «المنشآت»: the two things the owner asked to read off the list (where each facility came from and how much it has
// been used), the search and the four filters, and «ملف المنشأة» — one facility's whole story with no patient data.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const branch = (over: Record<string, unknown> = {}) => ({
  id: 'b1',
  name: 'فرع مطوبس',
  addressLine: 'شارع ١',
  isActive: true,
  phone: '01000000000',
  directions: null,
  village: { id: 'v1', nameAr: 'مطوبس' },
  services: [],
  ...over,
});

const org = (over: Record<string, unknown> = {}) => ({
  id: 'o1',
  name: 'عيادة النور',
  type: 'CLINIC',
  specialtyAr: 'أسنان',
  verificationStatus: 'PENDING',
  createdAt: '2026-12-20T10:00:00.000Z',
  paymentDestination: 'PLATFORM',
  paymentAccount: null,
  cancelCutoffHours: null,
  isFeatured: false,
  branches: [branch()],
  _count: { memberships: 1 },
  ...over,
});

const ORGS = [
  org(),
  org({
    id: 'o2',
    name: 'صيدلية الشفاء',
    type: 'PHARMACY',
    specialtyAr: 'صيدلية',
    verificationStatus: 'VERIFIED',
    createdAt: '2026-12-10T10:00:00.000Z',
    branches: [branch({ id: 'b2', name: 'فرع الشفاء', village: { id: 'v2', nameAr: 'برمبال' } })],
  }),
];

const SUMMARY = [
  {
    id: 'o1',
    source: 'SELF',
    sourceAt: '2026-12-20T10:00:00.000Z',
    claimStatus: null,
    bookings: 2,
    lastBookingAt: '2026-12-24T09:00:00.000Z',
  },
  { id: 'o2', source: 'ADMIN', sourceAt: '2026-12-10T10:00:00.000Z', claimStatus: null, bookings: 0, lastBookingAt: null },
];

const FILE = {
  organization: {
    id: 'o1',
    name: 'عيادة النور',
    type: 'CLINIC',
    plan: 'FREE',
    specialtyAr: 'أسنان',
    verificationStatus: 'VERIFIED',
    verifiedAt: '2026-12-21T10:00:00.000Z',
    lastReviewedAt: '2026-12-21T10:00:00.000Z',
    createdAt: '2026-12-20T10:00:00.000Z',
    updatedAt: '2026-12-21T10:00:00.000Z',
    bookingAcceptance: 'CONFIRM',
    cancelCutoffHours: null,
    isFeatured: false,
  },
  source: {
    kind: 'CLAIM',
    at: '2026-12-20T10:00:00.000Z',
    claim: {
      id: 'c1',
      status: 'APPROVED',
      at: '2026-12-20T10:00:00.000Z',
      decidedAt: '2026-12-21T10:00:00.000Z',
      place: 'عيادة النور',
      contactName: 'صاحب المكان',
    },
  },
  status: {
    current: 'VERIFIED',
    since: '2026-12-21T10:00:00.000Z',
    history: [
      { status: 'PENDING', at: '2026-12-20T10:00:00.000Z', previous: null, by: { kind: 'USER', name: 'صاحب المكان' }, reason: null },
      {
        status: 'VERIFIED',
        at: '2026-12-21T10:00:00.000Z',
        previous: 'PENDING',
        by: { kind: 'ADMIN', name: 'أحمد' },
        reason: 'اتأكدت من التليفون',
      },
    ],
  },
  counts: {
    bookings: 2,
    lastBookingAt: '2026-12-24T09:00:00.000Z',
    lastActivityAt: '2026-12-24T09:00:00.000Z',
    branches: 1,
    activeBranches: 1,
    services: 0,
    activeServices: 0,
    members: 1,
  },
  lastEdit: {
    at: '2026-12-21T10:00:00.000Z',
    action: 'ORGANIZATION_STATUS_VERIFIED',
    entityType: 'Organization',
    by: { kind: 'ADMIN', name: 'أحمد' },
  },
  branches: [{ id: 'b1', name: 'فرع مطوبس', village: 'مطوبس', isActive: true, services: 0 }],
  listings: [{ id: 'l1', nameAr: 'عيادة النور', isPublished: true, verificationStatus: 'VERIFIED' }],
  timeline: [
    {
      id: 'a2',
      at: '2026-12-21T10:00:00.000Z',
      action: 'ORGANIZATION_STATUS_VERIFIED',
      entityType: 'Organization',
      reason: 'اتأكدت من التليفون',
      by: { kind: 'ADMIN', name: 'أحمد' },
      details: { previousStatus: 'PENDING' },
    },
    {
      id: 'a1',
      at: '2026-12-20T10:00:00.000Z',
      action: 'CLINIC_SELF_SIGNUP',
      entityType: 'Organization',
      reason: null,
      by: { kind: 'USER', name: 'صاحب المكان' },
      details: {},
    },
  ],
};

function panel(opts: { orgs?: unknown[]; summary?: unknown[]; file?: unknown } = {}) {
  return mockFetch((url) => {
    if (url.includes('/manage/organizations/summary')) return { body: opts.summary ?? SUMMARY };
    if (url.includes('/file')) return { body: opts.file ?? FILE };
    if (url.endsWith('/manage/organizations')) return { body: opts.orgs ?? ORGS };
    if (url.endsWith('/manage/places')) return { body: [] };
    if (url.endsWith('/manage/medical-services')) return { body: [] };
    if (url.endsWith('/manage/doctors')) return { body: [] };
    return undefined;
  });
}

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('the facilities list', () => {
  it('says where each facility came from, when it was added and how much it has been used', async () => {
    panel();
    render(<OrgsTab setMsg={() => undefined} />);
    await screen.findByText('عيادة النور');
    const line = screen.getAllByText(/اتضافت/)[0];
    expect(line.textContent).toContain('سجلت بنفسها');
    expect(line.textContent).toContain('الحجوزات: ٢');
  });

  it('cuts the list to the ones waiting for approval', async () => {
    panel();
    render(<OrgsTab setMsg={() => undefined} />);
    await screen.findByText('عيادة النور');
    fireEvent.click(screen.getByRole('button', { name: 'المستنية موافقة' }));
    expect(screen.getByText('عيادة النور')).toBeTruthy();
    expect(screen.queryByText('صيدلية الشفاء')).toBeNull();
  });

  it('searches by name and by village', async () => {
    panel();
    render(<OrgsTab setMsg={() => undefined} />);
    await screen.findByText('عيادة النور');
    fireEvent.change(screen.getByLabelText('بحث في المنشآت'), { target: { value: 'برمبال' } });
    expect(screen.getByText('صيدلية الشفاء')).toBeTruthy();
    expect(screen.queryByText('عيادة النور')).toBeNull();
  });
});

describe('«ملف المنشأة»', () => {
  it('opens one facility with its source, its status history and its timeline', async () => {
    const { calls } = panel();
    render(<OrgsTab setMsg={() => undefined} />);
    await screen.findByText('عيادة النور');
    fireEvent.click(screen.getAllByRole('button', { name: 'ملف المنشأة' })[0]);
    await screen.findByText('تاريخ الحالة');
    expect(calls.some((c) => c.url.includes('/manage/organizations/o1/file'))).toBe(true);
    expect(screen.getByText(/استلمت صفحتها بطلب استلام/)).toBeTruthy();
    // The reason is on the page twice on purpose: once against the status it moved the facility to, and once on the
    // audit row behind that move. A single-element query here fails on the second one, which is the component behaving.
    expect(screen.getAllByText(/اتأكدت من التليفون/)).toHaveLength(2);
    expect(screen.getByText('التايم لاين (٢)')).toBeTruthy();
    expect(screen.getByText('عدد الحجوزات')).toBeTruthy();
  });

  it('never prints a patient name or phone, even when the facility has bookings', async () => {
    panel({ file: { ...FILE, counts: { ...FILE.counts, bookings: 7 } } });
    render(<OrgsTab setMsg={() => undefined} />);
    await screen.findByText('عيادة النور');
    fireEvent.click(screen.getAllByRole('button', { name: 'ملف المنشأة' })[0]);
    await screen.findByText('تاريخ الحالة');
    const text = document.body.textContent ?? '';
    expect(text).not.toContain('مريض');
    expect(text).not.toMatch(/01\d{9}/);
    expect(text).toContain('٧');
  });

  it('goes back to the list', async () => {
    panel();
    render(<OrgsTab setMsg={() => undefined} />);
    await screen.findByText('عيادة النور');
    fireEvent.click(screen.getAllByRole('button', { name: 'ملف المنشأة' })[0]);
    await screen.findByText('تاريخ الحالة');
    fireEvent.click(screen.getByRole('button', { name: 'رجوع للمنشآت' }));
    await waitFor(() => expect(screen.getByText('صيدلية الشفاء')).toBeTruthy());
  });
});

describe('filterOrgs', () => {
  const rows = ORGS.map((o) => ({ ...o })) as never[];
  const summary = Object.fromEntries(SUMMARY.map((s) => [s.id, s]));
  it('treats a facility with no booking at all as inactive', () => {
    const shown = filterOrgs(rows, summary, '', 'INACTIVE', new Date('2026-12-25T00:00:00Z').getTime());
    expect(shown.map((o: { id: string }) => o.id)).toEqual(['o2']);
  });
  it('sorts by bookings when asked for the most booked', () => {
    const shown = filterOrgs(rows, summary, '', 'MOST_BOOKED', new Date('2026-12-25T00:00:00Z').getTime());
    expect(shown.map((o: { id: string }) => o.id)).toEqual(['o1', 'o2']);
  });
  it('keeps the newest first by default', () => {
    const shown = filterOrgs(rows, summary, '', 'NEWEST', new Date('2026-12-25T00:00:00Z').getTime());
    expect(shown.map((o: { id: string }) => o.id)).toEqual(['o1', 'o2']);
  });
});
