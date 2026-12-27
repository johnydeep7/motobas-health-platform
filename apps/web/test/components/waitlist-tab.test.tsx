import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { WaitlistTab } from '../../app/admin/manage/tabs/WaitlistTab';

/**
 * «قايمة الانتظار» في لوحة الأدمن: the switch, the window, how many hear about one freed time, the words of the
 * notification, and the list of everyone waiting. What matters here is that a save sends only what he actually changed
 * and that a refusal is shown as the server's own reason instead of a silent nothing.
 */
const settings = {
  enabled: true,
  notifyCount: 3,
  pushTitleAr: 'الميعاد اللي كنت مستنيه فتح',
  pushBodyAr: '{clinic} · {service}',
  offerMinutes: 15,
  defaults: { enabled: true, notifyCount: 3, pushTitleAr: 'عنوان', pushBodyAr: 'نص', offerMinutes: 15 },
  limits: { notifyCountMin: 1, notifyCountMax: 5, titleMax: 120, bodyMax: 300, offerMinutesMin: 5, offerMinutesMax: 120 },
  updatedAt: null,
};

const row = {
  id: 'entry-1',
  dayKey: '2026-12-28',
  patientName: 'منى',
  patientPhone: '+201000000002',
  status: 'OFFERED',
  clinicName: 'عيادة النور',
  branchName: 'المهندسين',
  serviceName: 'كشف',
  doctorName: 'د. سامي',
  createdAt: '2026-12-27T04:00:00.000Z',
  lastOffer: { status: 'SENT', expiresAt: '2026-12-27T05:15:00.000Z', startsAt: '2026-12-28T09:00:00.000Z' },
};

/** The panel's own `call`: paths in, `{ok, data}` out, and every call kept so a test can read what was sent. */
function fakeCall(replies: Record<string, { ok: boolean; data: Record<string, unknown> }>) {
  const calls: Array<{ path: string; method: string; body?: unknown }> = [];
  const call = vi.fn(async (path: string, method = 'GET', body?: unknown) => {
    calls.push({ path, method, body });
    return replies[`${method} ${path}`] ?? { ok: true, data: {} };
  });
  return { call, calls };
}

const defaults = () => ({
  'GET /manage/waitlist/settings': { ok: true, data: settings },
  'GET /manage/waitlist': { ok: true, data: { items: [row] } },
});

describe('the waitlist panel', () => {
  it('shows the switch, the window and the words in force, and who is waiting', async () => {
    const { call } = fakeCall(defaults());
    render(<WaitlistTab call={call} />);

    expect(await screen.findByText('قايمة الانتظار')).toBeInTheDocument();
    expect(screen.getByLabelText('قايمة الانتظار شغالة على الموقع')).toBeChecked();
    expect(screen.getByLabelText('مدة تثبيت الميعاد للمريض (دقيقة)')).toHaveValue(15);
    expect(screen.getByLabelText('عدد اللي يوصلهم الإشعار مع بعض')).toHaveValue(3);
    expect(screen.getByLabelText('عنوان الإشعار')).toHaveValue('الميعاد اللي كنت مستنيه فتح');
    expect(screen.getByText(/منى/)).toBeInTheDocument();
    expect(screen.getByText(/اتعرض عليه · آخر عرض: مستني رد/)).toBeInTheDocument();
  });

  it('says the list is empty rather than showing a blank space', async () => {
    const { call } = fakeCall({ ...defaults(), 'GET /manage/waitlist': { ok: true, data: { items: [] } } });
    render(<WaitlistTab call={call} />);
    expect(await screen.findByText('مفيش صفوف بالحالة دي.')).toBeInTheDocument();
  });

  it('sends only what he changed, and says it was saved', async () => {
    const { call, calls } = fakeCall({
      ...defaults(),
      'PATCH /manage/waitlist/settings': { ok: true, data: { ...settings, enabled: false } },
    });
    render(<WaitlistTab call={call} />);

    const save = await screen.findByRole('button', { name: 'احفظ الإعدادات' });
    expect(save).toBeDisabled();
    fireEvent.click(screen.getByLabelText('قايمة الانتظار شغالة على الموقع'));
    expect(save).toBeEnabled();
    fireEvent.click(save);

    expect(await screen.findByText('اتحفظ.')).toBeInTheDocument();
    const patch = calls.find((c) => c.method === 'PATCH');
    expect(patch?.body).toEqual({ enabled: false });
    expect(screen.getByLabelText('قايمة الانتظار شغالة على الموقع')).not.toBeChecked();
  });

  it('shows the server’s own reason when a save is refused, and keeps his change on screen', async () => {
    const { call } = fakeCall({
      ...defaults(),
      'PATCH /manage/waitlist/settings': { ok: false, data: { message: 'مدة التثبيت لازم تكون بين ٥ و١٢٠ دقيقة.' } },
    });
    render(<WaitlistTab call={call} />);

    fireEvent.change(await screen.findByLabelText('مدة تثبيت الميعاد للمريض (دقيقة)'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الإعدادات' }));

    expect(await screen.findByText('مدة التثبيت لازم تكون بين ٥ و١٢٠ دقيقة.')).toBeInTheDocument();
    expect(screen.getByLabelText('مدة تثبيت الميعاد للمريض (دقيقة)')).toHaveValue(2);
  });

  it('falls back to its own sentence when the refusal carries no reason', async () => {
    const { call } = fakeCall({ ...defaults(), 'PATCH /manage/waitlist/settings': { ok: false, data: {} } });
    render(<WaitlistTab call={call} />);

    fireEvent.click(await screen.findByLabelText('قايمة الانتظار شغالة على الموقع'));
    fireEvent.click(screen.getByRole('button', { name: 'احفظ الإعدادات' }));
    expect(await screen.findByText('مقدرناش نحفظ. راجع القيم وجرب تاني.')).toBeInTheDocument();
  });

  it('asks the API for one status only when he filters the list', async () => {
    const { call, calls } = fakeCall(defaults());
    render(<WaitlistTab call={call} />);

    await screen.findByText(/منى/);
    fireEvent.change(screen.getByLabelText('الحالة'), { target: { value: 'WAITING' } });

    await waitFor(() => expect(calls.some((c) => c.path === '/manage/waitlist?status=WAITING')).toBe(true));
  });

  it('shows its own loading line until the settings arrive', async () => {
    const call = vi.fn(() => new Promise<{ ok: boolean; data: Record<string, unknown> }>(() => {}));
    render(<WaitlistTab call={call} />);
    expect(screen.getByText('بنجهّز الإعدادات…')).toBeInTheDocument();
  });
});
