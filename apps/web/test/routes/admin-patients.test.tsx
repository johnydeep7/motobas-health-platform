import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PatientsTab } from '../../app/admin/manage/tabs/PatientsTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch, urls } from '../helpers/fetch';

// «حسابات المرضى» in the panel: the owner confirms, takes back, resets and deletes accounts. It reads no visit and no
// note, and every one of those actions is a request the panel really sends.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const account = (over: Record<string, unknown> = {}) => ({
  id: 'pa1',
  fullName: 'منى حسن',
  phoneMasked: '••••••••••••520',
  phoneTail: '520',
  verified: false,
  verifiedAt: null,
  verifiedBy: null,
  verifiedFacility: null,
  visits: 2,
  accountStatus: 'ACTIVE',
  createdAt: '2026-12-18T10:00:00.000Z',
  ...over,
});

function panel(
  accounts: Array<Record<string, unknown>>,
  onWrite?: (path: string, method: string) => { status?: number; body?: unknown } | undefined,
) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (method !== 'GET') return onWrite?.(path, method) ?? { body: {} };
    if (path.startsWith('/manage/patient-accounts')) return { body: { count: accounts.length, accounts } };
    return { body: {} };
  });
}

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«حسابات المرضى» in the panel', () => {
  it('lists the accounts with the one fact the feature hangs on: is the number confirmed', async () => {
    panel([
      account(),
      account({
        id: 'pa2',
        fullName: 'أحمد سعيد',
        verified: true,
        verifiedAt: '2026-12-19T10:00:00.000Z',
        verifiedBy: 'الفرع الرئيسي',
        verifiedFacility: 'عيادة النور',
      }),
    ]);
    render(<PatientsTab setMsg={() => {}} />);
    expect(await screen.findByText(/منى حسن/)).toBeInTheDocument();
    expect(screen.getByText('مستني تأكيد العيادة')).toBeInTheDocument();
    expect(screen.getByText('الرقم متأكد')).toBeInTheDocument();
    expect(screen.getByText(/عيادة النور/)).toBeInTheDocument();
  });

  it('confirms a number the owner knows, and says so', async () => {
    vi.stubGlobal('confirm', () => true);
    const setMsg = vi.fn();
    const { calls } = panel([account()], (path, method) =>
      method === 'POST' && path.endsWith('/verify') ? { body: { verified: true } } : undefined,
    );
    render(<PatientsTab setMsg={setMsg} />);
    fireEvent.click(await screen.findByRole('button', { name: 'تأكيد الرقم' }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/patient-accounts/pa1/verify') && c.init?.method === 'POST')).toBe(true));
    expect(setMsg).toHaveBeenCalledWith('اتأكد الرقم.');
  });

  it('issues a temporary password and shows it once, for the owner to read out', async () => {
    const setMsg = vi.fn();
    const { calls } = panel([account({ verified: true })], (path, method) =>
      method === 'POST' && path.endsWith('/reset-password') ? { body: { password: 'Temp-Pass-123456', name: 'منى حسن' } } : undefined,
    );
    render(<PatientsTab setMsg={setMsg} />);
    fireEvent.click(await screen.findByRole('button', { name: 'كلمة مرور مؤقتة' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'نسيت كلمة المرور' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/patient-accounts/pa1/reset-password'))).toBe(true));
    expect(setMsg).toHaveBeenCalledWith(expect.stringContaining('Temp-Pass-123456'));
  });

  it('takes a confirmation back with a reason', async () => {
    const setMsg = vi.fn();
    const { calls } = panel([account({ verified: true, verifiedAt: '2026-12-19T10:00:00.000Z' })], (path, method) =>
      method === 'POST' && path.endsWith('/unverify') ? { body: { verified: false } } : undefined,
    );
    render(<PatientsTab setMsg={setMsg} />);
    fireEvent.click(await screen.findByRole('button', { name: 'إلغاء التأكيد' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'اتأكد بالغلط' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/patient-accounts/pa1/unverify'))).toBe(true));
    expect(setMsg).toHaveBeenCalledWith('اتلغى التأكيد، والملف رجع فاضي.');
  });

  it('deletes an account after the name is typed, and says the visits stay', async () => {
    const setMsg = vi.fn();
    const { calls } = panel([account()], (path, method) => (method === 'DELETE' ? { body: { deleted: true } } : undefined));
    render(<PatientsTab setMsg={setMsg} />);
    fireEvent.click(await screen.findByRole('button', { name: 'حذف' }));
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'حساب مكرر' } });
    fireEvent.change(screen.getByLabelText(/تأكيد الاسم/), { target: { value: 'منى حسن' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/patient-accounts/pa1') && c.init?.method === 'DELETE')).toBe(true));
    expect(setMsg).toHaveBeenCalledWith('اتمسح الحساب. الزيارات فضلت في العيادات.');
  });
});
