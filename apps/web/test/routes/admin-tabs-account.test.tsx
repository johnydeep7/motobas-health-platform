import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AccountTab } from '../../app/admin/manage/tabs/AccountTab';
import { mockFetch } from '../helpers/fetch';

// «حسابي» in the panel: the owner's own password and the name and email he signs in with. The assertions are about what
// the screen refuses before anything is sent, and the exact body it sends when it does.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));
vi.mock('../../app/_actions/revalidate-site', () => ({ revalidateSiteSettings: async () => ({}) }));

type Rows = {
  health?: { status?: number; body: unknown };
  change?: { status?: number; body: unknown };
  profile?: { status?: number; body: unknown };
};

function routes(rows: Rows = {}) {
  return mockFetch((url, init) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1\/platform-admin/, '');
    const method = init?.method ?? 'GET';
    if (path.startsWith('/health')) return rows.health ?? { body: { admin: { displayName: 'أحمد سعيد', email: 'a@example.com' } } };
    if (path.startsWith('/manage/change-password') && method === 'POST') return rows.change ?? { body: {} };
    if (path.startsWith('/manage/profile') && method === 'PATCH')
      return rows.profile ?? { body: { displayName: 'أحمد س', email: 'new@example.com' } };
    return undefined;
  });
}

const sent = (calls: Array<{ url: string; init?: RequestInit }>, method: string, part: string) => {
  const hit = calls.find((c) => (c.init?.method ?? 'GET') === method && c.url.includes(part));
  return hit ? JSON.parse(String(hit.init!.body)) : undefined;
};

const typePassword = (current: string, next: string, again: string) => {
  fireEvent.change(screen.getAllByLabelText('كلمة المرور الحالي')[0], { target: { value: current } });
  fireEvent.change(screen.getByLabelText('كلمة المرور الجديدة (16 حرف على الأقل)'), { target: { value: next } });
  fireEvent.change(screen.getByLabelText('اكتب الجديد تاني'), { target: { value: again } });
};

describe('«حسابي» - the password and the name he signs in with', () => {
  it('fills his own name and email from the server, so he edits what is really there', async () => {
    routes();
    render(<AccountTab setMsg={() => {}} />);

    await waitFor(() => expect(screen.getByLabelText('الاسم')).toHaveValue('أحمد سعيد'));
    expect(screen.getByLabelText('الإيميل')).toHaveValue('a@example.com');
  });

  it('refuses a change before it is sent: no current password, a short one, a mismatch, or the same password again', async () => {
    const { calls } = routes();
    render(<AccountTab setMsg={() => {}} />);
    const submit = screen.getByRole('button', { name: 'تغيير كلمة المرور' });

    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('اكتب كلمة المرور الحالي.');

    typePassword('old-password-1234', 'short', 'short');
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('كلمة المرور الجديدة لازم تكون 16 حرف على الأقل (انت كاتب 5).');

    typePassword('old-password-1234', 'a-brand-new-password-1', 'different-password-22');
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('كلمة المرور الجديدة وتأكيدها مش متطابقين.');

    typePassword('same-password-1234', 'same-password-1234', 'same-password-1234');
    fireEvent.click(submit);
    expect(await screen.findByRole('alert')).toHaveTextContent('كلمة المرور الجديدة لازم تختلف عن القديمة.');

    expect(calls.some((c) => c.init?.method === 'POST')).toBe(false);
  });

  it('changes the password, clears the three fields, and says which one to use next time', async () => {
    const { calls } = routes();
    render(<AccountTab setMsg={() => {}} />);

    typePassword('old-password-1234', 'a-brand-new-password-1', 'a-brand-new-password-1');
    fireEvent.click(screen.getByRole('button', { name: 'تغيير كلمة المرور' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('اتغير كلمة المرور بنجاح. استخدم الجديد في الدخول المرة الجاية.');
    expect(sent(calls, 'POST', '/manage/change-password')).toEqual({
      currentPassword: 'old-password-1234',
      newPassword: 'a-brand-new-password-1',
    });
    expect(screen.getAllByLabelText('كلمة المرور الحالي')[0]).toHaveValue('');
    expect(screen.getByLabelText('كلمة المرور الجديدة (16 حرف على الأقل)')).toHaveValue('');
  });

  it('says the current password was wrong, and that the session ended, in their own words', async () => {
    routes({ change: { status: 401, body: {} } });
    const { unmount } = render(<AccountTab setMsg={() => {}} />);
    typePassword('wrong-password-123', 'a-brand-new-password-1', 'a-brand-new-password-1');
    fireEvent.click(screen.getByRole('button', { name: 'تغيير كلمة المرور' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('كلمة المرور الحالي غلط.');
    unmount();

    routes({ change: { status: 403, body: {} } });
    render(<AccountTab setMsg={() => {}} />);
    typePassword('old-password-1234', 'a-brand-new-password-1', 'a-brand-new-password-1');
    fireEvent.click(screen.getByRole('button', { name: 'تغيير كلمة المرور' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('الجلسة انتهت. سجل دخول تاني وجرب.');
  });

  it('says the server could not be reached instead of leaving the button spinning', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: unknown) => {
        const url = String(input);
        if (url.includes('/manage/change-password')) throw new Error('offline');
        return {
          ok: true,
          status: 200,
          json: async () => ({ admin: { displayName: 'أحمد سعيد', email: 'a@example.com' } }),
          headers: new Headers(),
        } as unknown as Response;
      }),
    );
    render(<AccountTab setMsg={() => {}} />);
    typePassword('old-password-1234', 'a-brand-new-password-1', 'a-brand-new-password-1');
    fireEvent.click(screen.getByRole('button', { name: 'تغيير كلمة المرور' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('مفيش اتصال بالسيرفر. جرّب تاني.');
    expect(screen.getByRole('button', { name: 'تغيير كلمة المرور' })).toBeEnabled();
  });

  it('shows the passwords only when he asks to see them', async () => {
    routes();
    render(<AccountTab setMsg={() => {}} />);

    expect(screen.getAllByLabelText('كلمة المرور الحالي')[0]).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByLabelText('إظهار كلمة المرور'));
    expect(screen.getAllByLabelText('كلمة المرور الحالي')[0]).toHaveAttribute('type', 'text');
    expect(screen.getByLabelText('كلمة المرور الجديدة (16 حرف على الأقل)')).toHaveAttribute('type', 'text');
  });

  it('says there is nothing to save when the name and email are unchanged', async () => {
    const { calls } = routes();
    render(<AccountTab setMsg={() => {}} />);
    await waitFor(() => expect(screen.getByLabelText('الاسم')).toHaveValue('أحمد سعيد'));

    fireEvent.click(screen.getByRole('button', { name: 'حفظ بياناتي' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('مفيش تغيير.');
    expect(calls.some((c) => c.init?.method === 'PATCH')).toBe(false);
  });

  it('refuses to change the email without the current password', async () => {
    routes();
    render(<AccountTab setMsg={() => {}} />);
    await waitFor(() => expect(screen.getByLabelText('الاسم')).toHaveValue('أحمد سعيد'));

    fireEvent.change(screen.getByLabelText('الإيميل'), { target: { value: 'new@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بياناتي' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('اكتب كلمة المرور الحالي لتأكيد التعديل.');
  });

  it('sends only what he changed, with the email lowercased and the spaces gone', async () => {
    const { calls } = routes();
    render(<AccountTab setMsg={() => {}} />);
    await waitFor(() => expect(screen.getByLabelText('الاسم')).toHaveValue('أحمد سعيد'));

    fireEvent.change(screen.getByLabelText('الإيميل'), { target: { value: '  New@Example.COM  ' } });
    fireEvent.change(screen.getAllByLabelText('كلمة المرور الحالي')[1], { target: { value: 'old-password-1234' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بياناتي' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('اتحفظت بيانات حسابك.');
    expect(sent(calls, 'PATCH', '/manage/profile')).toEqual({ email: 'new@example.com', currentPassword: 'old-password-1234' });
    expect(screen.getByLabelText('الإيميل')).toHaveValue('new@example.com');
  });

  it('says the current password was wrong when the profile change is refused', async () => {
    routes({ profile: { status: 401, body: {} } });
    render(<AccountTab setMsg={() => {}} />);
    await waitFor(() => expect(screen.getByLabelText('الاسم')).toHaveValue('أحمد سعيد'));

    fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: 'أحمد س' } });
    fireEvent.change(screen.getAllByLabelText('كلمة المرور الحالي')[1], { target: { value: 'wrong-password-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'حفظ بياناتي' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('كلمة المرور الحالي غلط.');
  });
});
