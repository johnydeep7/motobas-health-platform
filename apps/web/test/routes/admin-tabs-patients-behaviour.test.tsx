import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PatientsTab } from '../../app/admin/manage/tabs/PatientsTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «حسابات المرضى»: whether a patient's number is confirmed, and the owner's four controls over the account. The
// assertions are about what the row says and what each control sends — never about visits or notes, which this screen
// deliberately does not read.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const verified = {
  id: 'p1',
  fullName: 'منى حسن',
  phoneMasked: '010******99',
  phoneTail: '99',
  verified: true,
  verifiedAt: '2026-12-01T09:00:00.000Z',
  verifiedBy: 'د. أحمد',
  verifiedFacility: 'عيادة النور',
  visits: 3,
  accountStatus: 'ACTIVE',
  createdAt: '2026-11-20T09:00:00.000Z',
};

const pending = {
  id: 'p2',
  fullName: 'سامي إبراهيم',
  phoneMasked: '011******44',
  phoneTail: '44',
  verified: false,
  verifiedAt: null,
  verifiedBy: null,
  verifiedFacility: null,
  visits: 0,
  accountStatus: 'SUSPENDED',
  createdAt: '2026-12-02T09:00:00.000Z',
};

type Rows = {
  accounts?: unknown[];
  status?: number;
  write?: { status?: number; body: unknown };
  del?: { status?: number; body: unknown };
};

function routes(rows: Rows = {}) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (path.startsWith('/manage/patient-accounts') && method === 'GET')
      return { status: rows.status ?? 200, body: { accounts: rows.accounts ?? [verified, pending] } };
    if (method === 'DELETE') return rows.del ?? { body: {} };
    if (method !== 'GET') return rows.write ?? { body: {} };
    return undefined;
  });
}

const sent = (calls: Array<{ url: string; init?: RequestInit }>, method: string, part: string) => {
  const hit = calls.find((c) => (c.init?.method ?? 'GET') === method && c.url.includes(part));
  return hit ? JSON.parse(String(hit.init!.body)) : undefined;
};

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('«حسابات المرضى» - the account and the number behind it', () => {
  it('shows each account with whether the number is confirmed, and what the confirmation rests on', async () => {
    routes();
    render(<PatientsTab setMsg={() => {}} />);

    expect(await screen.findByRole('heading', { name: 'حسابات المرضى (2)' })).toBeInTheDocument();
    expect(screen.getByText('الرقم متأكد')).toBeInTheDocument();
    expect(screen.getByText('مستني تأكيد العيادة')).toBeInTheDocument();
    expect(screen.getByText(/010\*\*\*\*\*\*99/)).toBeInTheDocument();
    expect(screen.getByText(/د\. أحمد/)).toBeInTheDocument();
    expect(screen.getByText(/عيادة النور/)).toBeInTheDocument();
    expect(screen.getByText(/لسه ما اتأكدش من أي عيادة، فملفه فاضي\./)).toBeInTheDocument();
    expect(screen.getByText(/عدد الزيارات على الرقم: 3/)).toBeInTheDocument();
    expect(screen.getByText(/حالة الحساب: موقوف|حالة الحساب: نشط/)).toBeInTheDocument();
  });

  it('says there are none yet', async () => {
    routes({ accounts: [] });
    render(<PatientsTab setMsg={() => {}} />);

    expect(await screen.findByText('مفيش حسابات مرضى لحد دلوقتي.')).toBeInTheDocument();
  });

  it('searches by name or number, and asks the server with that query', async () => {
    const { calls } = routes();
    render(<PatientsTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: 'حسابات المرضى (2)' });

    fireEvent.change(screen.getByLabelText('بحث في حسابات المرضى'), { target: { value: ' منى ' } });
    fireEvent.click(screen.getByRole('button', { name: 'بحث' }));

    await waitFor(() => expect(calls.some((c) => c.url.includes('/manage/patient-accounts?q=' + encodeURIComponent('منى')))).toBe(true));
  });

  it('confirms the number only after he agrees to the warning', async () => {
    const setMsg = vi.fn();
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { calls } = routes();
    render(<PatientsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: 'حسابات المرضى (2)' });

    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الرقم' }));

    expect(confirmSpy).toHaveBeenCalled();
    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتأكد الرقم.'));
    expect(calls.some((c) => c.init?.method === 'POST' && c.url.includes('/manage/patient-accounts/p2/verify'))).toBe(true);
  });

  it('does nothing when he backs out of the confirmation', async () => {
    const setMsg = vi.fn();
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { calls } = routes();
    render(<PatientsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: 'حسابات المرضى (2)' });

    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الرقم' }));

    expect(calls.some((c) => c.init?.method === 'POST')).toBe(false);
    expect(setMsg).not.toHaveBeenCalled();
  });

  it('takes a confirmation back with a reason, and says the file is empty again', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<PatientsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: 'حسابات المرضى (2)' });

    fireEvent.click(screen.getByRole('button', { name: 'إلغاء التأكيد' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'اتأكد لشخص تاني' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتلغى التأكيد، والملف رجع فاضي.'));
    expect(sent(calls, 'POST', '/manage/patient-accounts/p1/unverify')).toEqual({ reason: 'اتأكد لشخص تاني' });
  });

  it('refuses to take a confirmation back without a reason of five letters', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<PatientsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: 'حسابات المرضى (2)' });

    fireEvent.click(screen.getByRole('button', { name: 'إلغاء التأكيد' }));
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'غلط' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    expect(await screen.findByText('اكتب سبب 5 حروف على الأقل.')).toBeInTheDocument();
    expect(calls.some((c) => c.init?.method === 'POST')).toBe(false);
    expect(setMsg).not.toHaveBeenCalled();
  });

  it('issues a temporary password, shows it once, and says the patient must change it', async () => {
    const setMsg = vi.fn();
    const { calls } = routes({ write: { body: { password: 'Temp-Pass-1234' } } });
    render(<PatientsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: 'حسابات المرضى (2)' });

    fireEvent.click(screen.getAllByRole('button', { name: 'كلمة مرور مؤقتة' })[0]);
    fireEvent.change(screen.getByLabelText('سبب القرار'), { target: { value: 'المريض نسي كلمة المرور' } });
    fireEvent.click(screen.getByRole('button', { name: 'تنفيذ' }));

    await waitFor(() =>
      expect(setMsg).toHaveBeenCalledWith('كلمة مرور مؤقتة لـ منى حسن: Temp-Pass-1234 — مش هتظهر تاني، والمريض لازم يغيّرها أول دخول.'),
    );
    expect(sent(calls, 'POST', '/manage/patient-accounts/p1/reset-password')).toEqual({ reason: 'المريض نسي كلمة المرور' });
  });

  it('deletes the account only after the reason and the exact name are typed, and keeps the visits', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<PatientsTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: 'حسابات المرضى (2)' });

    fireEvent.click(screen.getAllByRole('button', { name: 'حذف' })[0]);
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'حساب مكرر' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'اسم غلط' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));
    // The refusal names what it accepts instead of only saying the name is wrong.
    expect(await screen.findByText(/اكتب بالظبط واحد من دول/)).toBeInTheDocument();
    expect(calls.some((c) => c.init?.method === 'DELETE')).toBe(false);

    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'منى حسن' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتمسح الحساب. الزيارات فضلت في العيادات.'));
    expect(sent(calls, 'DELETE', '/manage/patient-accounts/p1')).toEqual({ reason: 'حساب مكرر' });
  });

  it("shows the API's own Arabic when the list cannot be read", async () => {
    const setMsg = vi.fn();
    routes({ status: 500 });
    render(<PatientsTab setMsg={setMsg} />);

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('العملية فشلت.'));
    expect(screen.getByText('مفيش حسابات مرضى لحد دلوقتي.')).toBeInTheDocument();
  });
});
