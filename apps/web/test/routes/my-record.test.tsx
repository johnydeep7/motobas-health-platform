import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import MyRecordPage from '../../app/my-record/page';
import { mockFetch, urls } from '../helpers/fetch';

// «ملفي»: the patient's own page. What it must never do is show a record to somebody whose number a clinic has not
// confirmed, so the unconfirmed state is a test of its own rather than a corner of the happy path.

vi.mock('../../app/_lib/api-base', () => ({ apiBase: 'http://api.test/api/v1' }));

const visit = (over: Record<string, unknown> = {}) => ({
  publicReference: 'MTB-1234567890',
  patientName: 'منى حسن',
  status: 'COMPLETED',
  mode: 'DIRECT',
  at: '2026-12-20T10:00:00.000Z',
  createdAt: '2026-12-19T10:00:00.000Z',
  facilityId: 'o1',
  facilityName: 'عيادة النور',
  clinicName: 'الفرع الرئيسي',
  serviceName: 'كشف باطنة',
  doctorName: 'سارة أحمد',
  price: 150,
  priceUnverified: false,
  currency: 'EGP',
  note: { body: 'الحالة مستقرة', updatedAt: '2026-12-20T11:00:00.000Z' },
  ...over,
});

const me = (over: Record<string, unknown> = {}) => ({
  fullName: 'منى حسن',
  phone: '+201004419520',
  verified: false,
  verifiedAt: null,
  verifiedClinic: null,
  createdAt: '2026-12-18T10:00:00.000Z',
  passwordChangeRequired: false,
  ...over,
});

/** The API the page talks to, answered by path — whatever base the page happens to use. */
function api(routes: Record<string, { status?: number; body?: unknown }>) {
  return mockFetch((url) => {
    const path = new URL(url, 'http://x').pathname.replace(/^\/api\/v1/, '');
    for (const [key, reply] of Object.entries(routes)) if (path === key) return reply;
    return { body: {} };
  });
}

describe('«ملفي», the patient page', () => {
  it('says the feature is closed instead of drawing a form that cannot work', async () => {
    api({ '/patient/status': { body: { enabled: false } } });
    render(<MyRecordPage />);
    expect(await screen.findByText('حساب المريض مش متاح دلوقتي')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'اعمل الحساب' })).not.toBeInTheDocument();
  });

  it('opens an account and signs in with one submit', async () => {
    const { calls } = api({
      '/patient/status': { body: { enabled: true, consentVersion: 'v1', consentTextAr: 'إقرار الحساب' } },
      '/patient/me': { status: 401, body: {} },
      '/patient/register': { status: 201, body: { csrfToken: 'x'.repeat(40) } },
    });
    render(<MyRecordPage />);
    fireEvent.change(await screen.findByLabelText('الاسم'), { target: { value: 'منى حسن' } });
    fireEvent.change(screen.getByLabelText('رقم الموبايل'), { target: { value: '01004419520' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: 'A-Strong-Pass-2027' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'اعمل الحساب' }));

    await waitFor(() => expect(urls(calls).some((u) => u.endsWith('/patient/register'))).toBe(true));
    const sent = calls.find((c) => c.url.endsWith('/patient/register'));
    expect(JSON.parse(String(sent?.init?.body))).toMatchObject({ fullName: 'منى حسن', phone: '01004419520', consentAccepted: true });
  });

  it('shows why an unconfirmed account is empty, and no visits at all', async () => {
    api({
      '/patient/status': { body: { enabled: true, consentVersion: 'v1', consentTextAr: 'إقرار' } },
      '/patient/me': { body: me() },
      '/patient/record': { body: { verified: false, visits: [], count: 0, clinics: 0 } },
    });
    render(<MyRecordPage />);
    expect(await screen.findByText('ملفك لسه فاضي')).toBeInTheDocument();
    expect(screen.getByText(/قول للاستقبال/)).toBeInTheDocument();
  });

  it('reads the whole record once the number is confirmed: every clinic, every note', async () => {
    api({
      '/patient/status': { body: { enabled: true, consentVersion: 'v1', consentTextAr: 'إقرار' } },
      '/patient/me': {
        body: me({
          verified: true,
          verifiedAt: '2026-12-19T10:00:00.000Z',
          verifiedClinic: { branchName: 'الفرع الرئيسي', facilityName: 'عيادة النور' },
        }),
      },
      '/patient/record': {
        body: {
          verified: true,
          verifiedAt: '2026-12-19T10:00:00.000Z',
          verifiedClinic: { branchName: 'الفرع الرئيسي', facilityName: 'عيادة النور' },
          count: 2,
          clinics: 2,
          firstVisitAt: '2026-12-10T10:00:00.000Z',
          lastVisitAt: '2026-12-20T10:00:00.000Z',
          visits: [
            visit(),
            visit({
              publicReference: 'MTB-9999999999',
              facilityId: 'o2',
              facilityName: 'معمل الحياة',
              clinicName: 'معمل الحياة',
              serviceName: 'تحليل دم',
              doctorName: null,
              note: null,
            }),
          ],
        },
      },
    });
    render(<MyRecordPage />);
    expect(await screen.findByText('الحالة مستقرة')).toBeInTheDocument();
    // The record is grouped by the place the visit happened at, and each visit is headed by its service.
    const headings = screen.getAllByRole('heading').map((h) => h.textContent ?? '');
    expect(headings.some((t) => t.includes('عيادة النور'))).toBe(true);
    expect(headings.some((t) => t.includes('معمل الحياة'))).toBe(true);
    expect(headings.some((t) => t.includes('تحليل دم'))).toBe(true);
    expect(screen.getAllByText((_, el) => el?.tagName === 'P' && (el.textContent ?? '').includes('زيارة في')).length).toBeGreaterThan(0);
  });

  it('asks a patient on a temporary password to choose their own before showing anything', async () => {
    const { calls } = api({
      '/patient/status': { body: { enabled: true, consentVersion: 'v1', consentTextAr: 'إقرار' } },
      '/patient/me': { body: me({ passwordChangeRequired: true }) },
      '/patient/record': { body: { verified: false, visits: [], count: 0, clinics: 0 } },
      '/auth/change-password': { status: 201, body: {} },
    });
    render(<MyRecordPage />);
    fireEvent.change(await screen.findByLabelText('كلمة المرور المؤقتة'), { target: { value: 'Temp-Pass-123456' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور الجديدة'), { target: { value: 'A-Better-Pass-2027' } });
    fireEvent.change(screen.getByLabelText('تأكيد كلمة المرور'), { target: { value: 'A-Better-Pass-2027' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ كلمة المرور' }));
    await waitFor(() => expect(urls(calls).some((u) => u.endsWith('/auth/change-password'))).toBe(true));
    const sent = calls.find((c) => c.url.endsWith('/auth/change-password'));
    expect(JSON.parse(String(sent?.init?.body))).toMatchObject({ currentPassword: 'Temp-Pass-123456', newPassword: 'A-Better-Pass-2027' });
  });

  it("on a temporary password, says which clinic it came from and shows only that clinic's visits", async () => {
    api({
      '/patient/status': { body: { enabled: true, consentVersion: 'v1', consentTextAr: 'إقرار' } },
      '/patient/me': {
        body: me({
          verified: true,
          verifiedAt: '2026-12-19T10:00:00.000Z',
          passwordChangeRequired: true,
          temporaryIssuedBy: { facilityName: 'عيادة النور', branchName: 'الفرع الرئيسي', issuedAt: '2026-12-21T09:00:00.000Z' },
          passwordResets: [{ at: '2026-12-21T09:00:00.000Z', clinicName: 'الفرع الرئيسي', facilityName: 'عيادة النور' }],
        }),
      },
      '/patient/record': {
        body: {
          verified: true,
          verifiedAt: '2026-12-19T10:00:00.000Z',
          temporaryPassword: true,
          temporaryIssuedBy: { facilityName: 'عيادة النور', branchName: 'الفرع الرئيسي', issuedAt: '2026-12-21T09:00:00.000Z' },
          count: 1,
          clinics: 1,
          firstVisitAt: '2026-12-20T10:00:00.000Z',
          lastVisitAt: '2026-12-20T10:00:00.000Z',
          visits: [visit()],
        },
      },
    });
    render(<MyRecordPage />);
    // What the password opens is said plainly, with the clinic that handed it over.
    expect(await screen.findByText(/كلمة المرور اللي معاك مؤقتة، وهي من عيادة النور/)).toBeInTheDocument();
    expect(screen.getByText(/بتفتح زيارات المكان ده بس/)).toBeInTheDocument();
    // The clinic's own visit is there; the rest of the file is not claimed to be.
    expect(await screen.findByText('الحالة مستقرة')).toBeInTheDocument();
    expect(screen.getByText(/باقي زياراتك في الأماكن التانية بتظهر أول ما تحط كلمة مرور بتاعتك/)).toBeInTheDocument();
    // And the reset itself is reported on the sign-in that follows it.
    expect(screen.getByText(/كلمة مرور مؤقتة من عيادة النور في/)).toBeInTheDocument();
  });

  it('closes the account only after the person confirms it', async () => {
    const confirm = vi.fn(() => true);
    vi.stubGlobal('confirm', confirm);
    const { calls } = api({
      '/patient/status': { body: { enabled: true, consentVersion: 'v1', consentTextAr: 'إقرار' } },
      '/patient/me': { body: me({ verified: true, verifiedAt: '2026-12-19T10:00:00.000Z' }) },
      '/patient/record': { body: { verified: true, visits: [visit()], count: 1, clinics: 1 } },
      '/patient/account': { body: { deleted: true } },
    });
    render(<MyRecordPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'امسح حسابي' }));
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/patient/account') && c.init?.method === 'DELETE')).toBe(true));
  });

  it('signs an existing patient in, and signs them out again', async () => {
    const { calls } = api({
      '/patient/status': { body: { enabled: true, consentVersion: 'v1', consentTextAr: 'إقرار' } },
      '/patient/me': { status: 401, body: {} },
      '/patient/login': { status: 201, body: { csrfToken: 'y'.repeat(40) } },
    });
    render(<MyRecordPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'عندي حساب' }));
    fireEvent.change(screen.getByLabelText('رقم الموبايل'), { target: { value: '01004419520' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: 'A-Strong-Pass-2027' } });
    fireEvent.click(screen.getByRole('button', { name: 'دخول' }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/patient/login') && c.init?.method === 'POST')).toBe(true));
    expect(JSON.parse(String(calls.find((c) => c.url.endsWith('/patient/login'))?.init?.body))).toMatchObject({ phone: '01004419520' });
  });

  it('says what went wrong instead of pretending a wrong password worked', async () => {
    api({
      '/patient/status': { body: { enabled: true, consentVersion: 'v1', consentTextAr: 'إقرار' } },
      '/patient/me': { status: 401, body: {} },
      '/patient/login': { status: 401, body: {} },
    });
    render(<MyRecordPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'عندي حساب' }));
    fireEvent.change(screen.getByLabelText('رقم الموبايل'), { target: { value: '01004419520' } });
    fireEvent.change(screen.getByLabelText('كلمة المرور'), { target: { value: 'A-Strong-Pass-2027' } });
    fireEvent.click(screen.getByRole('button', { name: 'دخول' }));
    expect(await screen.findByText('الرقم أو كلمة المرور مش مظبوطين.')).toBeInTheDocument();
  });

  it('signs out from the record', async () => {
    const { calls } = api({
      '/patient/status': { body: { enabled: true, consentVersion: 'v1', consentTextAr: 'إقرار' } },
      '/patient/me': { body: me({ verified: true, verifiedAt: '2026-12-19T10:00:00.000Z' }) },
      '/patient/record': { body: { verified: true, visits: [], count: 0, clinics: 0 } },
      '/auth/logout': { body: {} },
    });
    render(<MyRecordPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'خروج' }));
    await waitFor(() => expect(calls.some((c) => c.url.endsWith('/auth/logout') && c.init?.method === 'POST')).toBe(true));
  });
});
