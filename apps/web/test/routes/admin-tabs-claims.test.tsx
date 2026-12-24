import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ClaimsTab } from '../../app/admin/manage/tabs/ClaimsTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «طلبات استلام الصفحات»: someone says a place is theirs and the owner decides. The assertions are about what the
// claim card tells him, and what each decision sends.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const withOrg = {
  id: 'c1',
  status: 'PENDING',
  contactName: 'منى حسن',
  contactPhone: '01122233344',
  contactEmail: null,
  submittedPlacePhone: '01000000000',
  specialtyAr: 'أطفال',
  message: 'أنا صاحبة العيادة',
  createdAt: '2026-12-01T10:00:00.000Z',
  decidedAt: null,
  listing: { id: 'l1', nameAr: 'عيادة النور للأطفال', kind: 'CLINIC', villageNameAr: 'مطوبس', phone: null, organizationId: null },
  organization: { id: 'o1', name: 'عيادة النور', verificationStatus: 'PENDING' },
  user: null,
};

const withoutOrg = {
  id: 'c2',
  status: 'PENDING',
  contactName: 'سامي',
  contactPhone: null,
  contactEmail: 'sami@example.com',
  submittedPlacePhone: null,
  specialtyAr: null,
  message: null,
  createdAt: '2026-12-02T10:00:00.000Z',
  decidedAt: null,
  listing: { id: 'l2', nameAr: 'معمل الشفاء', kind: 'LABORATORY', villageNameAr: 'دجلة', phone: '01011111111', organizationId: 'o9' },
  organization: null,
  user: null,
};

type Rows = {
  items?: unknown[];
  counts?: Record<string, number>;
  status?: number;
  write?: { status?: number; body: unknown };
  decide?: { status?: number; body: unknown };
};

function routes(rows: Rows = {}) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (path.startsWith('/manage/directory-claims') && method === 'GET')
      return {
        status: rows.status ?? 200,
        body: { items: rows.items ?? [withOrg, withoutOrg], counts: rows.counts ?? { PENDING: 2, APPROVED: 1 } },
      };
    if (path.startsWith('/manage/directory-claims/') && method === 'POST') return rows.decide ?? { body: {} };
    if (method !== 'GET') return rows.write ?? { body: { claim: { linked: true, phoneFilled: true } } };
    return undefined;
  });
}

const sent = (calls: Array<{ url: string; init?: RequestInit }>, method: string, part: string) => {
  const hit = calls.find((c) => (c.init?.method ?? 'GET') === method && c.url.includes(part));
  return hit ? JSON.parse(String(hit.init!.body)) : undefined;
};

const decideWith = async (button: string, reason: string) => {
  fireEvent.click(screen.getAllByRole('button', { name: button })[0]);
  fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: reason } });
  fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));
};

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«طلبات استلام الصفحات» - who claims a place and what the owner decides', () => {
  it('shows the claim with the place, its kind, the village and where the organization stands', async () => {
    routes();
    render(<ClaimsTab setMsg={() => {}} />);

    expect(await screen.findByRole('heading', { name: /عيادة النور للأطفال/ })).toBeInTheDocument();
    expect(screen.getByText(/عيادة · مطوبس · تحت المراجعة/)).toBeInTheDocument();
    expect(screen.getByText(/منى حسن/)).toBeInTheDocument();
    expect(screen.getByText(/01122233344/)).toBeInTheDocument();
    expect(screen.getByText('عيادة النور')).toBeInTheDocument();
    expect(screen.getByText(/المنشأة:/).textContent).toContain('قيد المراجعة');
    expect(screen.getByText(/الإجمالي 3/)).toBeInTheDocument();
  });

  it('says so when a claim has no organization behind it, and warns when the place belongs to another one', async () => {
    routes();
    render(<ClaimsTab setMsg={() => {}} />);

    expect(await screen.findByText('مفيش منشأة مرتبطة')).toBeInTheDocument();
    expect(screen.getByText(/المكان ده مربوط بمنشأة تانية/)).toBeInTheDocument();
  });

  it('says there are none when the chosen status is empty', async () => {
    routes({ items: [], counts: {} });
    render(<ClaimsTab setMsg={() => {}} />);

    expect(await screen.findByText('مفيش طلبات في الحالة دي.')).toBeInTheDocument();
  });

  it('asks again with the status he picked from the chips', async () => {
    const { calls } = routes();
    render(<ClaimsTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: /عيادة النور للأطفال/ });

    fireEvent.click(screen.getByRole('button', { name: /مرفوضة/ }));

    await waitFor(() => expect(calls.some((c) => (c.init?.method ?? 'GET') === 'GET' && c.url.includes('status=REJECTED'))).toBe(true));
  });

  it('says the session ended on a 401, and loads the claims when he tries again', async () => {
    let first = true;
    mockFetch((url, init) => {
      const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
      if (path.startsWith('/manage/directory-claims') && (init?.method ?? 'GET') === 'GET') {
        if (first) {
          first = false;
          return { status: 401, body: {} };
        }
        return { body: { items: [withOrg], counts: { PENDING: 1 } } };
      }
      return undefined;
    });
    render(<ClaimsTab setMsg={() => {}} />);

    expect(await screen.findByText('الجلسة انتهت. حدّث الصفحة وسجّل الدخول تاني.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'جرّب تاني' }));
    expect(await screen.findByRole('heading', { name: /عيادة النور للأطفال/ })).toBeInTheDocument();
  });

  it('verifies the organization and links the place, then says the place phone was filled in', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<ClaimsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور للأطفال/ });

    await decideWith('اعتماد واستلام الصفحة', 'اتأكدنا من الترخيص');

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتوثّقت المنشأة واتربط المكان بصفحتها، واتحط رقم المكان اللي في الطلب.'));
    expect(sent(calls, 'POST', '/manage/organizations/o1/status')).toEqual({ status: 'VERIFIED', reason: 'اتأكدنا من الترخيص' });
  });

  it('says the place is still tied to another organization when the link did not move', async () => {
    const setMsg = vi.fn();
    routes({ write: { body: { claim: { linked: false, phoneFilled: false } } } });
    render(<ClaimsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور للأطفال/ });

    await decideWith('اعتماد واستلام الصفحة', 'اتأكدنا من الترخيص');

    await waitFor(() =>
      expect(setMsg).toHaveBeenCalledWith('اتوثّقت المنشأة، بس المكان مربوط بمنشأة تانية. فك الربط من تبويب «الأماكن» الأول.'),
    );
  });

  it('rejects the claim and says the pending organization was closed', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<ClaimsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور للأطفال/ });

    await decideWith('رفض الطلب', 'الطلب مش من صاحب المكان');

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اترفض الطلب، والمنشأة اللي كان هيعملها اتقفلت.'));
    expect(sent(calls, 'POST', '/manage/organizations/o1/status')).toEqual({
      status: 'REJECTED',
      reason: 'الطلب مش من صاحب المكان',
    });
  });

  it('records a decision on a claim that has no organization, without touching any place', async () => {
    const setMsg = vi.fn();
    const { calls } = routes({ items: [withoutOrg], counts: { PENDING: 1 } });
    render(<ClaimsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /معمل الشفاء/ });

    await decideWith('اعتماد الطلب', 'اتأكدنا من صاحب المعمل');

    await waitFor(() =>
      expect(setMsg).toHaveBeenCalledWith(
        'اتسجل إن المكان ده بتاع اللي في الطلب. لسه محتاج يعمل حساب من «سجّل مكانك» عشان يستلم الصفحة بنفسه.',
      ),
    );
    expect(sent(calls, 'POST', '/manage/directory-claims/c2/decision')).toEqual({ approve: true, note: 'اتأكدنا من صاحب المعمل' });
    expect(calls.some((c) => c.init?.method === 'POST' && c.url.includes('/manage/organizations/'))).toBe(false);
  });

  it('refuses a decision without a reason of five letters', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<ClaimsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: /عيادة النور للأطفال/ });

    await decideWith('اعتماد واستلام الصفحة', 'تم');

    expect(await screen.findByText('اكتب سبب 5 حروف على الأقل.')).toBeInTheDocument();
    expect(calls.some((c) => c.init?.method === 'POST')).toBe(false);
    expect(setMsg).not.toHaveBeenCalled();
  });
});
