import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { UsersTab } from '../../app/admin/manage/tabs/UsersTab';
import { forgetReads } from '../../app/admin/manage/reads';
import { mockFetch } from '../helpers/fetch';

// «المستخدمين»: who has an account, what they are a member of, and the four things the admin can do to one. The
// assertions are about what the row says and what is sent (or refused) when a button is pressed.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

const users = [
  {
    id: 'u1',
    email: 'ahmed@example.com',
    phone: '01099999999',
    displayName: 'أحمد سعيد',
    status: 'ACTIVE',
    createdAt: '2026-01-01',
    memberships: [
      { id: 'm1', role: 'OWNER', status: 'ACTIVE', organization: { id: 'o1', name: 'عيادة النور' } },
      { id: 'm2', role: 'DOCTOR', status: 'REVOKED', organization: { id: 'o2', name: 'مركز الشفاء' } },
    ],
    doctorProfile: null,
    patientProfile: { id: 'p1' },
  },
  {
    id: 'u2',
    email: null,
    phone: '01122233344',
    displayName: 'منى حسن',
    status: 'SUSPENDED',
    createdAt: '2026-02-01',
    memberships: [],
    doctorProfile: null,
    patientProfile: null,
  },
  {
    id: 'u3',
    email: 'sami@example.com',
    phone: null,
    displayName: 'سامي',
    status: 'INVITED',
    createdAt: '2026-03-01',
    memberships: [],
    doctorProfile: { id: 'd1' },
    patientProfile: null,
  },
];

type Rows = { list?: unknown; write?: { status?: number; body: unknown }; del?: { status?: number; body: unknown } };

function routes(rows: Rows = {}) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (path === '/manage/users' && method === 'GET') return { body: rows.list ?? users };
    if (method === 'DELETE') return rows.del ?? { body: {} };
    if (method !== 'GET') return rows.write ?? { body: {} };
    return undefined;
  });
}

const sent = (calls: Array<{ url: string; init?: RequestInit }>, method: string, part: string) => {
  const hit = calls.find((c) => (c.init?.method ?? 'GET') === method && c.url.includes(part));
  return hit ? JSON.parse(String(hit.init!.body)) : undefined;
};

const reasonFor = (index: number) => screen.getAllByLabelText('سبب إجراء المستخدم')[index];

beforeEach(() => {
  forgetReads();
  vi.unstubAllGlobals();
});

describe('«المستخدمين» - accounts and what the admin can do to one', () => {
  it('lists every account with its status, contact, memberships and what it has a profile for', async () => {
    routes();
    render(<UsersTab setMsg={() => {}} />);

    expect(await screen.findByRole('heading', { name: 'المستخدمين (3)' })).toBeInTheDocument();
    expect(screen.getByText('نشط')).toBeInTheDocument();
    expect(screen.getByText('موقوف')).toBeInTheDocument();
    expect(screen.getByText('مدعو')).toBeInTheDocument();
    expect(screen.getByText(/عيادة النور \(مالك\)، مركز الشفاء \(طبيب - موقوف\)/)).toBeInTheDocument();
    expect(screen.getAllByText(/بدون عضويات/)).toHaveLength(2);
    expect(screen.getByText(/لديه ملف مريض/)).toBeInTheDocument();
    expect(screen.getByText(/لديه ملف طبيب/)).toBeInTheDocument();
  });

  it('refuses to suspend an account until a reason of five letters is written', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<UsersTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: 'المستخدمين (3)' });

    fireEvent.change(reasonFor(0), { target: { value: 'س' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'إيقاف الحساب' })[0]);

    expect(setMsg).toHaveBeenCalledWith('اكتب سبب 5 حروف على الأقل.');
    expect(calls.some((c) => c.init?.method === 'POST')).toBe(false);
  });

  it('suspends the account with the reason, and says the devices were signed out', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<UsersTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: 'المستخدمين (3)' });

    fireEvent.change(reasonFor(0), { target: { value: 'بيخالف السياسة' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'إيقاف الحساب' })[0]);

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتوقف الحساب وخرج من كل الأجهزة.'));
    expect(sent(calls, 'POST', '/manage/users/u1/status')).toEqual({ status: 'SUSPENDED', reason: 'بيخالف السياسة' });
  });

  it('activates a suspended account again', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<UsersTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: 'المستخدمين (3)' });

    fireEvent.change(reasonFor(1), { target: { value: 'خلصت المراجعة' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'تفعيل الحساب' })[0]);

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتفعل الحساب.'));
    expect(sent(calls, 'POST', '/manage/users/u2/status')).toEqual({ status: 'ACTIVE', reason: 'خلصت المراجعة' });
  });

  it("shows the API's own Arabic when it refuses to change the status", async () => {
    const setMsg = vi.fn();
    routes({ write: { status: 409, body: { messageAr: 'مش ممكن توقف حساب المالك.' } } });
    render(<UsersTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: 'المستخدمين (3)' });

    fireEvent.change(reasonFor(0), { target: { value: 'بيخالف السياسة' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'إيقاف الحساب' })[0]);

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('مش ممكن توقف حساب المالك.'));
  });

  it('refuses to revoke a membership until a reason is written', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<UsersTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: 'المستخدمين (3)' });

    fireEvent.click(screen.getByRole('button', { name: 'فك العضوية' }));
    expect(setMsg).toHaveBeenCalledWith('اكتب سبب 5 حروف على الأقل قبل فك العضوية.');
    expect(calls.some((c) => c.init?.method === 'POST')).toBe(false);
  });

  it('revokes the membership he typed a reason for, and says the user left the devices', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<UsersTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: 'المستخدمين (3)' });

    fireEvent.change(reasonFor(0), { target: { value: 'مبقاش شغال هنا' } });
    fireEvent.click(screen.getByRole('button', { name: 'فك العضوية' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتفكت العضوية وخرج المستخدم من الأجهزة.'));
    expect(sent(calls, 'POST', '/manage/organizations/o1/members/m1/status')).toEqual({
      status: 'REVOKED',
      reason: 'مبقاش شغال هنا',
    });
  });

  it('saves only the fields he changed, with the reason', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<UsersTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: 'المستخدمين (3)' });

    fireEvent.click(screen.getAllByRole('button', { name: 'تعديل' })[0]);
    fireEvent.change(screen.getByDisplayValue('أحمد سعيد'), { target: { value: 'أحمد سعيد علي' } });
    fireEvent.change(screen.getByLabelText('سبب التعديل'), { target: { value: 'الاسم في البطاقة' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتحفظ التعديل.'));
    expect(sent(calls, 'PATCH', '/manage/users/u1')).toEqual({ displayName: 'أحمد سعيد علي', reason: 'الاسم في البطاقة' });
  });

  it('refuses an edit that has no reason', async () => {
    const { calls } = routes();
    render(<UsersTab setMsg={() => {}} />);
    await screen.findByRole('heading', { name: 'المستخدمين (3)' });

    fireEvent.click(screen.getAllByRole('button', { name: 'تعديل' })[0]);
    fireEvent.change(screen.getByDisplayValue('أحمد سعيد'), { target: { value: 'أحمد سعيد علي' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ' }));

    expect(await screen.findByText('اكتب سبب 5 حروف على الأقل.')).toBeInTheDocument();
    expect(calls.some((c) => c.init?.method === 'PATCH')).toBe(false);
  });

  it('deletes an account only after the reason and the exact email are typed', async () => {
    const setMsg = vi.fn();
    const { calls } = routes();
    render(<UsersTab setMsg={setMsg} />);
    await screen.findByRole('heading', { name: 'المستخدمين (3)' });

    fireEvent.click(screen.getAllByRole('button', { name: 'حذف' })[0]);
    fireEvent.change(screen.getByLabelText('سبب الحذف'), { target: { value: 'طلب بنفسه' } });
    fireEvent.change(screen.getByLabelText('تأكيد الاسم'), { target: { value: 'ahmed@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحذف' }));

    await waitFor(() => expect(setMsg).toHaveBeenCalledWith('اتحذف المستخدم.'));
    expect(sent(calls, 'DELETE', '/manage/users/u1')).toEqual({ reason: 'طلب بنفسه', confirmName: 'ahmed@example.com' });
  });
});
