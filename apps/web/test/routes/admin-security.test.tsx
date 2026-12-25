import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ManagePage from '../../app/admin/manage/page';
import LoginForm from '../../app/_components/LoginForm';
import { mockFetch } from '../helpers/fetch';

type Reply = { status?: number; body?: unknown };

const status = {
  generatedAt: '2026-12-10T00:00:00Z',
  windowMinutes: 15,
  thresholds: { LOGIN_FAILED: 20, ADMIN_LOGIN_FAILED: 5, LOGIN_LOCKED: 3, RATE_LIMITED: 150 },
  counts: { LOGIN_FAILED: 3, ADMIN_LOGIN_FAILED: 6 },
  last24h: { LOGIN_FAILED: 41, ADMIN_LOGIN_FAILED: 6 },
  topRoutes: [{ route: '/api/v1/auth/login', count: 41 }],
  tripped: [
    {
      code: 'ADMIN_LOGIN_FAILED',
      severity: 'ERROR',
      title: 'محاولات دخول على حساب الإدارة',
      detail: '6 محاولة فاشلة على دخول الإدارة في آخر 15 دقيقة (الحد 5).',
    },
  ],
  totp: { enabled: false, enabledAt: null, pending: false, recoveryCodesLeft: 0 },
};

/** A signed-in administrator, with the security endpoints the panel asks for. */
function panel(overrides: (url: string, init?: RequestInit) => Reply | undefined = () => undefined) {
  return mockFetch((url, init) => {
    const override = overrides(url, init);
    if (override) return override;
    if (url.endsWith('/platform-admin/health'))
      return { body: { csrfToken: 'c', admin: { displayName: 'أحمد سعيد', email: 'admin@example.com' } } };
    if (url.endsWith('/platform-admin/security/status')) return { body: status };
    if (url.endsWith('/platform-admin/security/totp/start'))
      return {
        status: 201,
        body: {
          secret: 'GEZDGNBVGY3TQOJQ',
          otpauthUri: 'otpauth://totp/Motobas:a%40b.test?secret=GEZDGNBVGY3TQOJQ&issuer=Motobas',
          manualEntry: 'GEZD GNBV GY3T QOJQ',
        },
      };
    if (url.endsWith('/platform-admin/manage/organizations')) return { body: [] };
    if (url.endsWith('/platform-admin/manage/places')) return { body: [] };
    if (url.endsWith('/platform-admin/manage/medical-services')) return { body: [] };
    if (url.endsWith('/platform-admin/manage/doctors')) return { body: [] };
    if (url.endsWith('/platform-admin/manage/specialties')) return { body: [] };
    if (url.includes('/platform-admin/manage/directory-listings')) return { body: { items: [] } };
    if (url.includes('/platform-admin/manage/payments')) return { body: { payments: [] } };
    if (url.includes('/platform-admin/manage/bookings')) return { body: { count: 0, bookings: [] } };
    return undefined;
  });
}

describe('admin security panel', () => {
  it('shows a running alert on the panel itself, before anything is opened', async () => {
    panel();
    render(<ManagePage />);
    expect(await screen.findByText(/فيه تنبيه أمني شغال دلوقتي/)).toBeTruthy();
  });

  it('lists the security counts and offers the second factor when it is off', async () => {
    panel();
    render(<ManagePage />);
    fireEvent.click(await screen.findByText('الأمان والتنبيهات'));
    expect(await screen.findByText(/محاولات دخول على حساب الإدارة:/)).toBeTruthy();
    expect(screen.getByText('محاولات دخول فاشلة')).toBeTruthy();
    expect(screen.getByText(/الدخول شغال بكلمة المرور زي ما هو/)).toBeTruthy();
  });

  it('starts the enrolment and shows the QR plus the key to type by hand', async () => {
    panel();
    render(<ManagePage />);
    fireEvent.click(await screen.findByText('الأمان والتنبيهات'));
    fireEvent.click(await screen.findByText('ابدأ التفعيل'));
    const qr = await screen.findByAltText('كود (QR) لتفعيل التحقق بخطوتين');
    expect(qr.getAttribute('src')?.startsWith('data:image/svg+xml')).toBe(true);
    expect(screen.getByText('GEZD GNBV GY3T QOJQ')).toBeTruthy();
    expect(screen.getByLabelText('كود التحقق')).toBeTruthy();
  });

  it('an enrolled account asks for the code, and the code step signs in', async () => {
    const submit = vi.fn(async () => ({ ok: false, status: 201, totpChallenge: 'challenge-1234567890-abcdefghij' }));
    const submitTotp = vi.fn(async () => ({ ok: true, status: 201 }));
    render(<LoginForm title="دخول الإدارة" idLabel="البريد الإلكتروني" idKind="email" submit={submit} submitTotp={submitTotp} />);
    fireEvent.change(screen.getByLabelText('البريد الإلكتروني'), { target: { value: 'admin@example.com' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: 'Correct-Horse-16' } });
    fireEvent.click(screen.getByText('دخول'));
    // The password was right but not enough: the form moves to the code, and says why.
    expect(await screen.findByText('كود التحقق')).toBeTruthy();
    expect(screen.getByText(/الحساب عليه تحقق بخطوتين/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('الكود'), { target: { value: '123456' } });
    fireEvent.click(screen.getByText('تأكيد الدخول'));
    await waitFor(() => expect(submitTotp).toHaveBeenCalledWith('challenge-1234567890-abcdefghij', '123456'));
    expect(submit).toHaveBeenCalledWith('admin@example.com', 'Correct-Horse-16');
  });
});
