import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import MyRecordPage from '../../app/my-record/page';
import { mockFetch, urls } from '../helpers/fetch';

// «ملفك عند ميعاد»: the patient's door, and the file behind it.
//
// Two things this suite exists to hold: the screen a stranger sees never says whether a number has a file, and nothing is
// readable until the number is confirmed. The rest is the file itself — visits, the doctor's note, the devices that can
// open it, and the Google account or email that saves a trip to the clinic next time.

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
  verified: true,
  verifiedAt: '2026-12-19T10:00:00.000Z',
  verifiedClinic: { branchName: 'الفرع الرئيسي', facilityName: 'عيادة النور' },
  createdAt: '2026-12-18T10:00:00.000Z',
  ...over,
});

const record = (over: Record<string, unknown> = {}) => ({
  verified: true,
  verifiedAt: '2026-12-19T10:00:00.000Z',
  verifiedClinic: { branchName: 'الفرع الرئيسي', facilityName: 'عيادة النور' },
  count: 1,
  clinics: 1,
  firstVisitAt: '2026-12-20T10:00:00.000Z',
  lastVisitAt: '2026-12-20T10:00:00.000Z',
  visits: [visit()],
  ...over,
});

const device = (over: Record<string, unknown> = {}) => ({
  id: 'd1',
  labelAr: 'كروم على أندرويد',
  verifiedVia: 'CLINIC',
  createdAt: '2026-12-19T10:00:00.000Z',
  lastSeenAt: '2026-12-22T10:00:00.000Z',
  current: true,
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

const signedOut = {
  '/patient/status': { body: { enabled: true, emailEnabled: true } },
  '/patient/me': { status: 401, body: {} },
};

describe('«ملفك عند ميعاد»', () => {
  it('says the file is closed instead of drawing a door that cannot open', async () => {
    api({ '/patient/status': { body: { enabled: false } } });
    render(<MyRecordPage />);
    expect(await screen.findByText('ملف المريض مش متاح دلوقتي')).toBeInTheDocument();
  });

  it('asks for one number and nothing else', async () => {
    api(signedOut);
    render(<MyRecordPage />);
    expect(await screen.findByRole('heading', { name: 'ملفك عند ميعاد' })).toBeInTheDocument();
    expect(screen.getByLabelText('رقم الموبايل')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'كمّل' })).toBeInTheDocument();
    // No password, no name, no «حساب جديد» anywhere: it is a file, not a signup.
    expect(screen.queryByLabelText('كلمة المرور')).toBeNull();
    expect(screen.queryByLabelText('الاسم')).toBeNull();
  });

  it('shows the same screen with the three ways in, and never says whether the number has a file', async () => {
    const { calls } = api({
      ...signedOut,
      '/patient/entry': {
        body: { opened: false, methods: ['GOOGLE', 'EMAIL', 'CLINIC'], messageAr: 'لو الرقم ده ليه ملف، هيتفتح بعد التأكيد.' },
      },
    });
    render(<MyRecordPage />);
    fireEvent.change(await screen.findByLabelText('رقم الموبايل'), { target: { value: '01004419520' } });
    fireEvent.click(screen.getByRole('button', { name: 'كمّل' }));

    expect(await screen.findByRole('button', { name: 'كود على الإيميل' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'كود من العيادة' })).toBeInTheDocument();
    expect(await screen.findByText('لو الرقم ده ليه ملف، هيتفتح بعد التأكيد.')).toBeInTheDocument();
    expect(screen.queryByText(/مفيش حساب/)).toBeNull();
    const sent = calls.find((c) => c.url.endsWith('/patient/entry'));
    expect(JSON.parse(String(sent?.init?.body))).toEqual({ phone: '01004419520' });
  });

  it('opens the file with a code from the clinic', async () => {
    const { calls } = api({
      ...signedOut,
      '/patient/entry': { body: { opened: false, methods: ['GOOGLE', 'EMAIL', 'CLINIC'] } },
      '/patient/verify/clinic/confirm': { body: { opened: true, via: 'CLINIC', csrfToken: 'c'.repeat(40) } },
    });
    // The device has no session yet: the door is what it sees, and the code is what opens the file.
    render(<MyRecordPage />);
    fireEvent.change(await screen.findByLabelText('رقم الموبايل'), { target: { value: '01004419520' } });
    fireEvent.click(screen.getByRole('button', { name: 'كمّل' }));
    fireEvent.click(await screen.findByRole('button', { name: 'كود من العيادة' }));
    fireEvent.change(screen.getByLabelText('الكود'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'افتح ملفي' }));

    await waitFor(() => expect(urls(calls).some((u) => u.endsWith('/patient/verify/clinic/confirm'))).toBe(true));
    const sent = calls.find((c) => c.url.endsWith('/patient/verify/clinic/confirm'));
    expect(JSON.parse(String(sent?.init?.body))).toEqual({ phone: '01004419520', code: '123456' });
  });

  it('keeps an unconfirmed number empty, and says why', async () => {
    api({
      '/patient/status': { body: { enabled: true } },
      '/patient/me': { body: me({ verified: false, verifiedAt: null, verifiedClinic: null }) },
      '/patient/record': { body: record({ verified: false, visits: [], count: 0, clinics: 0 }) },
      '/patient/devices': { body: { count: 0, devices: [] } },
      '/patient/identities': { body: { count: 0, identities: [] } },
    });
    render(<MyRecordPage />);
    expect(await screen.findByText('ملفك لسه ما اتفتحش')).toBeInTheDocument();
    expect(screen.queryByText('كشف باطنة')).toBeNull();
    // Nothing to link either: the clinic comes first.
    expect(screen.queryByText('تدخل بيه من أي جهاز')).toBeNull();
  });

  it('reads every visit with the doctor’s note once the number is confirmed', async () => {
    api({
      '/patient/status': { body: { enabled: true } },
      '/patient/me': { body: me() },
      '/patient/record': { body: record() },
      '/patient/devices': { body: { count: 1, devices: [device()] } },
      '/patient/identities': { body: { count: 0, identities: [] } },
    });
    render(<MyRecordPage />);
    // The card reads «كشف باطنة · د. سارة أحمد» in one heading, so the service is matched as part of it.
    expect(await screen.findByText(/كشف باطنة/)).toBeInTheDocument();
    expect(screen.getByText('الحالة مستقرة')).toBeInTheDocument();
    expect(screen.getByText(/الرقم متأكد من/)).toBeInTheDocument();
  });

  it('lists the devices and signs one out', async () => {
    const { calls } = api({
      '/patient/status': { body: { enabled: true } },
      '/patient/me': { body: me() },
      '/patient/record': { body: record() },
      '/patient/devices': { body: { count: 2, devices: [device(), device({ id: 'd2', labelAr: 'سفاري على آيفون', current: false })] } },
      '/patient/identities': { body: { count: 0, identities: [] } },
    });
    render(<MyRecordPage />);
    expect(await screen.findByText(/كروم على أندرويد/)).toBeInTheDocument();
    expect(screen.getByText(/سفاري على آيفون/)).toBeInTheDocument();
    // The device being used cannot sign itself out from this list; the other one can.
    const buttons = await screen.findAllByRole('button', { name: 'اخرج الجهاز ده' });
    expect(buttons).toHaveLength(1);
    fireEvent.click(buttons[0]);
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، اخرج' }));
    await waitFor(() => expect(urls(calls).some((u) => u.endsWith('/patient/devices/d2'))).toBe(true));
    const sent = calls.find((c) => c.url.endsWith('/patient/devices/d2'));
    expect(sent?.init?.method).toBe('DELETE');
  });

  it('links an email from inside the file, and says the code went out', async () => {
    const { calls } = api({
      '/patient/status': { body: { enabled: true, emailEnabled: true } },
      '/patient/me': { body: me() },
      '/patient/record': { body: record() },
      '/patient/devices': { body: { count: 1, devices: [device()] } },
      '/patient/identities': { body: { count: 0, identities: [] } },
      '/patient/identities/email/start': { body: { sent: true, email: 'mona@example.test' } },
      '/patient/identities/email/confirm': { body: { linked: true, kind: 'EMAIL', email: 'mona@example.test' } },
    });
    render(<MyRecordPage />);
    fireEvent.change(await screen.findByLabelText('الإيميل'), { target: { value: 'mona@example.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'ابعت كود على الإيميل' }));
    expect(await screen.findByText(/بعتنا كود من ٦ أرقام/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('كود الإيميل'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'أكّد الإيميل' }));
    await waitFor(() => expect(urls(calls).some((u) => u.endsWith('/patient/identities/email/confirm'))).toBe(true));
    expect(await screen.findByText(/اتربط الإيميل/)).toBeInTheDocument();
  });

  it('says plainly when a code is refused, and the file stays closed', async () => {
    api({
      ...signedOut,
      '/patient/entry': { body: { opened: false, methods: ['GOOGLE', 'EMAIL', 'CLINIC'] } },
      '/patient/verify/clinic/confirm': { status: 401, body: { message: 'الكود مش صح أو انتهت مدته. اطلب كود جديد.' } },
    });
    render(<MyRecordPage />);
    fireEvent.change(await screen.findByLabelText('رقم الموبايل'), { target: { value: '01004419520' } });
    fireEvent.click(screen.getByRole('button', { name: 'كمّل' }));
    fireEvent.click(await screen.findByRole('button', { name: 'كود من العيادة' }));
    fireEvent.change(screen.getByLabelText('الكود'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'افتح ملفي' }));
    expect(await screen.findByText(/الكود مش صح/)).toBeInTheDocument();
    // Still at the door: no file, no visits.
    expect(screen.queryByText(/كشف باطنة/)).toBeNull();
  });

  it('shows the linked email and can unlink it', async () => {
    const { calls } = api({
      '/patient/status': { body: { enabled: true } },
      '/patient/me': { body: me() },
      '/patient/record': { body: record() },
      '/patient/devices': { body: { count: 1, devices: [device()] } },
      '/patient/identities': {
        body: { count: 1, identities: [{ id: 'i1', kind: 'EMAIL', email: 'mona@example.com', createdAt: '', lastUsedAt: null }] },
      },
    });
    render(<MyRecordPage />);
    expect(await screen.findByText('mona@example.com')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'افصل' }));
    await waitFor(() => expect(urls(calls).some((u) => u.endsWith('/patient/identities/i1'))).toBe(true));
  });
});
