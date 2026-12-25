import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import LoginForm, { ADMIN_RECOVERY, STAFF_RECOVERY } from '../../app/_components/LoginForm';

/**
 * The door: one shape for every login screen. These tests hold the four things the owner asked for on 25 December — the
 * refusal under the field it is about, a button that says it is working, a reveal that keeps its Arabic name, and a
 * recovery line that tells the truth instead of offering a mail the platform cannot send.
 */
describe('the login door', () => {
  it('puts the refusal under the password field, on the field itself', async () => {
    const submit = vi.fn(async () => ({ ok: false, status: 401 }));
    render(<LoginForm title="دخول الموظفين" idLabel="الإيميل" idKind="email" submit={submit} />);

    fireEvent.change(screen.getByLabelText('الإيميل'), { target: { value: 'owner@clinic.example' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: 'wrong-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'دخول' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('غلط');
    // The message belongs to the password control, and the control says so to a screen reader.
    const field = screen.getByLabelText('كلمة المرور');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field.getAttribute('aria-describedby')).toBe(alert.getAttribute('id'));
  });

  it('locks the submit and marks it busy while the request is in flight', async () => {
    let release: (r: { ok: boolean; status: number }) => void = () => {};
    const submit = vi.fn(
      () =>
        new Promise<{ ok: boolean; status: number }>((resolve) => {
          release = resolve;
        }),
    );
    render(<LoginForm title="دخول الموظفين" idLabel="الإيميل" idKind="email" submit={submit} />);

    fireEvent.change(screen.getByLabelText('الإيميل'), { target: { value: 'owner@clinic.example' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: 'a-long-password-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'دخول' }));

    const working = await screen.findByRole('button', { name: 'جاري الدخول...' });
    expect(working).toBeDisabled();
    expect(working).toHaveAttribute('aria-busy', 'true');

    release({ ok: true, status: 201 });
    await waitFor(() => expect(screen.getByRole('button', { name: 'دخول' })).not.toBeDisabled());
  });

  it('keeps the reveal named in Arabic in both states', () => {
    render(<LoginForm title="دخول الموظفين" idLabel="الإيميل" idKind="email" submit={async () => ({ ok: true, status: 200 })} />);
    const pw = screen.getByLabelText('كلمة المرور');
    expect(pw).toHaveAttribute('type', 'password');

    fireEvent.click(screen.getByRole('button', { name: 'إظهار' }));
    expect(pw).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'إخفاء' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('offers no reset it cannot send: the recovery line names who resets this door', () => {
    const { rerender } = render(
      <LoginForm title="دخول الموظفين" idLabel="الإيميل" idKind="email" submit={async () => ({ ok: true, status: 200 })} />,
    );
    // A disclosure, not an action: the words sit inside <details> and nothing here promises to send a message.
    expect(screen.getByText('نسيت كلمة المرور؟').closest('details')).not.toBeNull();
    expect(screen.queryByRole('button', { name: /إرسال رابط|استرجاع/ })).toBeNull();
    // The default is the platform's own route, for any door that does not name one.
    expect(screen.getByText(/إدارة ميعاد/)).toBeInTheDocument();

    rerender(
      <LoginForm
        title="دخول الإدارة"
        idLabel="البريد الإلكتروني"
        idKind="email"
        submit={async () => ({ ok: true, status: 200 })}
        recovery={ADMIN_RECOVERY}
      />,
    );
    expect(screen.getByText(/سيرفر المنصة/)).toBeInTheDocument();
    // A staff door that names its own route shows that route and not the admin's.
    rerender(
      <LoginForm
        title="دخول الموظفين"
        idLabel="الإيميل"
        idKind="email"
        submit={async () => ({ ok: true, status: 200 })}
        recovery={STAFF_RECOVERY}
      />,
    );
    expect(screen.getByText(/مدير المكان/)).toBeInTheDocument();
  });

  it('carries the brand head and the screen name', () => {
    const { container } = render(
      <LoginForm title="دخول الموظفين" idLabel="الإيميل" idKind="email" submit={async () => ({ ok: true, status: 200 })} />,
    );
    const hero = container.querySelector('.login-hero');
    expect(hero).not.toBeNull();
    expect(hero?.querySelector('h1')?.textContent).toBe('دخول الموظفين');
    // The wave is one path filled with the card's own colour, not a picture to fetch.
    expect(hero?.querySelector('svg.login-wave path')).not.toBeNull();
  });
});
