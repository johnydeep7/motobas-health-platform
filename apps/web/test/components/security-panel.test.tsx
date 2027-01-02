import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import SecurityPanel from '../../app/_components/SecurityPanel';

// «حالة الأمان والتنبيهات»: whether anyone is hammering the site right now, and the second factor on the account that
// opens every clinic's data. The panel talks to the platform through the `call` it is given, so a test answers it and
// reads exactly what it sent.

type Reply = { ok: boolean; status?: number; data: unknown };

const status = (over: Record<string, unknown> = {}) => ({
  generatedAt: '2026-12-23T21:00:00.000Z',
  windowMinutes: 15,
  thresholds: { LOGIN_FAILED: 10, ADMIN_LOGIN_FAILED: 3 },
  counts: { LOGIN_FAILED: 4, ADMIN_LOGIN_FAILED: 0 },
  last24h: { LOGIN_FAILED: 31, ADMIN_LOGIN_FAILED: 2 },
  topRoutes: [],
  tripped: [],
  totp: { enabled: false, enabledAt: null, pending: false, recoveryCodesLeft: 0 },
  ...over,
});

const CODES = ['1111-2222', '3333-4444'];

function stub(opts: { status?: Reply; write?: (path: string, method: string, body: unknown) => Reply | undefined } = {}) {
  const writes: Array<{ path: string; method: string; body: Record<string, unknown> }> = [];
  const call = vi.fn(async (path: string, method = 'GET', body?: unknown): Promise<Reply> => {
    if (method === 'GET') return opts.status ?? { ok: true, status: 200, data: status() };
    writes.push({ path, method, body: (body ?? {}) as Record<string, unknown> });
    const answer = opts.write?.(path, method, body);
    if (answer) return answer;
    if (path === '/security/totp/start')
      return {
        ok: true,
        status: 200,
        data: { otpauthUri: 'otpauth://totp/Motobas:admin?secret=ABCDEF123456', manualEntry: 'ABCD EF12 3456' },
      };
    if (path === '/security/totp/confirm' || path === '/security/recovery-codes')
      return { ok: true, status: 200, data: { recoveryCodes: CODES } };
    return { ok: true, status: 200, data: {} };
  });
  return { call, writes };
}

describe('«حالة الأمان» - what the counters say', () => {
  it('says it is loading, then lists each kind of attempt with its count and its alert threshold', async () => {
    let answer: (v: Reply) => void = () => {};
    const pending = new Promise<Reply>((resolve) => {
      answer = resolve;
    });
    const call = vi.fn(async () => pending);
    render(<SecurityPanel call={call} />);
    expect(screen.getByText('جاري التحميل...')).toBeInTheDocument();

    answer({ ok: true, status: 200, data: status() });
    await screen.findByText('محاولات دخول فاشلة');

    // Every kind the API counts is on the page, and a kind with no threshold says so instead of showing a number.
    expect(screen.getByText('محاولات دخول فاشلة على حساب الإدارة')).toBeInTheDocument();
    expect(screen.getByText('حسابات اتقفلت مؤقتاً')).toBeInTheDocument();
    expect(screen.getByText('أكواد تحقق غلط')).toBeInTheDocument();
    expect(screen.getByText('طلبات اترفضت بحد السرعة')).toBeInTheDocument();
    const rows = screen.getAllByRole('row');
    const failed = rows.find((r) => within(r).queryByText('محاولات دخول فاشلة')) as HTMLElement;
    const cells = within(failed).getAllByRole('cell');
    expect(cells[3]).toHaveTextContent('١٠');
    expect(within(failed).getAllByRole('cell')[0]).toHaveTextContent('محاولات دخول فاشلة');
    expect(screen.getAllByText('—')).toHaveLength(3);
  });

  it('says there is no alert when nothing has tripped, with the window it counts', async () => {
    const { call } = stub();
    render(<SecurityPanel call={call} />);

    expect(await screen.findByText(/مفيش تنبيه دلوقتي/)).toHaveTextContent('مفيش تنبيه دلوقتي. الأرقام تحت في آخر ١٥ دقيقة.');
  });

  it('raises the alert with what tripped, when something did', async () => {
    const { call } = stub({
      status: {
        ok: true,
        status: 200,
        data: status({
          tripped: [
            { code: 'LOGIN_FAILED', severity: 'WARNING', title: 'محاولات دخول فاشلة', detail: '12 محاولة في 15 دقيقة' },
            { code: 'RATE_LIMITED', severity: 'ERROR', title: 'طلبات مرفوضة', detail: '60 طلب في 15 دقيقة' },
          ],
        }),
      },
    });
    render(<SecurityPanel call={call} />);

    expect(await screen.findByText('فيه تنبيه أمني شغال دلوقتي')).toBeInTheDocument();
    expect(screen.getByText(/12 محاولة في 15 دقيقة/)).toBeInTheDocument();
    expect(screen.getByText(/60 طلب في 15 دقيقة/)).toBeInTheDocument();
    expect(screen.getByText(/بيوصلك كمان على إيميل جيت هب/)).toBeInTheDocument();
  });

  it('names the routes that were refused most, and leaves the line out when there are none', async () => {
    const busy = stub({ status: { ok: true, status: 200, data: status({ topRoutes: [{ route: '/api/v1/auth/login', count: 12 }] }) } });
    const view = render(<SecurityPanel call={busy.call} />);
    expect(await screen.findByText(/أكتر مسارات اترفضت/)).toHaveTextContent('/api/v1/auth/login');
    view.unmount();

    const quiet = stub();
    render(<SecurityPanel call={quiet.call} />);
    await screen.findByText(/مفيش تنبيه دلوقتي/);
    expect(screen.queryByText(/أكتر مسارات اترفضت/)).not.toBeInTheDocument();
  });

  it('says the status could not be read instead of waiting for ever, and asks again on «جرّب تاني»', async () => {
    let fail = true;
    const call = vi.fn(async (path: string, method = 'GET'): Promise<Reply> =>
      method !== 'GET'
        ? { ok: true, status: 200, data: {} }
        : fail
          ? { ok: false, status: 500, data: {} }
          : { ok: true, status: 200, data: status() },
    );
    render(<SecurityPanel call={call} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('مقدرناش نحمّل حالة الأمان.');
    // Nothing is invented: no table, no second-factor section, and no endless «جاري التحميل...».
    expect(screen.queryByText('محاولات دخول فاشلة')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'ابدأ التفعيل' })).not.toBeInTheDocument();
    expect(screen.queryByText('جاري التحميل...')).not.toBeInTheDocument();

    // Asking again really asks the server again, and the page becomes the page it should have been.
    fail = false;
    fireEvent.click(screen.getByRole('button', { name: 'جرّب تاني' }));

    expect(await screen.findByText('محاولات دخول فاشلة')).toBeInTheDocument();
    expect(call).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('button', { name: 'جرّب تاني' })).not.toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the message up when the second try fails too', async () => {
    const call = vi.fn(async (): Promise<Reply> => ({ ok: false, status: 503, data: {} }));
    render(<SecurityPanel call={call} />);

    expect(await screen.findByRole('alert')).toHaveTextContent('مقدرناش نحمّل حالة الأمان.');
    fireEvent.click(screen.getByRole('button', { name: 'جرّب تاني' }));

    await waitFor(() => expect(call).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('alert')).toHaveTextContent('مقدرناش نحمّل حالة الأمان.');
    expect(screen.getByRole('button', { name: 'جرّب تاني' })).toBeInTheDocument();
  });
});

describe('«حالة الأمان» - turning the second factor on', () => {
  it('shows the QR, the key to type by hand, and takes a 6-digit code', async () => {
    const { call, writes } = stub();
    render(<SecurityPanel call={call} />);
    await screen.findByRole('button', { name: 'ابدأ التفعيل' });

    fireEvent.click(screen.getByRole('button', { name: 'ابدأ التفعيل' }));

    expect(await screen.findByRole('img', { name: 'كود (QR) لتفعيل التحقق بخطوتين' })).toHaveAttribute(
      'src',
      expect.stringContaining('data:image/svg+xml'),
    );
    expect(screen.getByText('ABCD EF12 3456')).toBeInTheDocument();
    expect(writes).toEqual([{ path: '/security/totp/start', method: 'POST', body: {} }]);
  });

  it('refuses a code that is not six digits before asking the server', async () => {
    const { call, writes } = stub();
    render(<SecurityPanel call={call} />);
    await screen.findByRole('button', { name: 'ابدأ التفعيل' });
    fireEvent.click(screen.getByRole('button', { name: 'ابدأ التفعيل' }));
    await screen.findByLabelText('كود التحقق');

    fireEvent.change(screen.getByLabelText('كود التحقق'), { target: { value: '12' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد وتفعيل' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('اكتب الكود المكوّن من 6 أرقام اللي ظهر في التطبيق.');
    expect(writes).toHaveLength(1);
  });

  it('turns it on with the code, then shows the recovery codes once and says to keep them', async () => {
    const { call, writes } = stub();
    render(<SecurityPanel call={call} />);
    await screen.findByRole('button', { name: 'ابدأ التفعيل' });
    fireEvent.click(screen.getByRole('button', { name: 'ابدأ التفعيل' }));
    await screen.findByLabelText('كود التحقق');

    fireEvent.change(screen.getByLabelText('كود التحقق'), { target: { value: ' 123456 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد وتفعيل' }));

    expect(await screen.findByText(/التحقق بخطوتين اتفعّل/)).toBeInTheDocument();
    expect(writes[1]).toEqual({ path: '/security/totp/confirm', method: 'POST', body: { code: '123456' } });
    expect(screen.getByText('أكواد الاسترجاع (كل كود بيشتغل مرة واحدة)')).toBeInTheDocument();
    expect(screen.getByText('1111-2222')).toBeInTheDocument();
    expect(screen.getByText('3333-4444')).toBeInTheDocument();
    // The enrolment steps are gone: the QR is not shown again.
    expect(screen.queryByLabelText('كود التحقق')).not.toBeInTheDocument();
  });

  it('says the code was wrong instead of turning it on', async () => {
    const { call } = stub({
      write: (path) => (path === '/security/totp/confirm' ? { ok: false, status: 400, data: {} } : undefined),
    });
    render(<SecurityPanel call={call} />);
    await screen.findByRole('button', { name: 'ابدأ التفعيل' });
    fireEvent.click(screen.getByRole('button', { name: 'ابدأ التفعيل' }));
    await screen.findByLabelText('كود التحقق');

    fireEvent.change(screen.getByLabelText('كود التحقق'), { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد وتفعيل' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('الكود مش مظبوط. اتأكد إن ساعة الموبايل مضبوطة وجرّب الكود الجديد.');
    expect(screen.queryByText('1111-2222')).not.toBeInTheDocument();
  });

  it('says enrolment could not start, and lets the owner back out of it', async () => {
    const failing = stub({ write: () => ({ ok: false, status: 500, data: {} }) });
    const view = render(<SecurityPanel call={failing.call} />);
    await screen.findByRole('button', { name: 'ابدأ التفعيل' });
    fireEvent.click(screen.getByRole('button', { name: 'ابدأ التفعيل' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('مقدرناش نبدأ التفعيل. جرّب تاني.');
    view.unmount();

    const { call, writes } = stub();
    render(<SecurityPanel call={call} />);
    await screen.findByRole('button', { name: 'ابدأ التفعيل' });
    fireEvent.click(screen.getByRole('button', { name: 'ابدأ التفعيل' }));
    await screen.findByLabelText('كود التحقق');
    fireEvent.click(screen.getByRole('button', { name: 'إلغاء' }));

    expect(screen.queryByLabelText('كود التحقق')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'ابدأ التفعيل' })).toBeInTheDocument();
    expect(writes).toHaveLength(1);
  });
});

describe('«حالة الأمان» - managing a second factor that is already on', () => {
  const enabled = (over: Record<string, unknown> = {}) =>
    status({ totp: { enabled: true, enabledAt: '2026-12-20T09:00:00.000Z', pending: false, recoveryCodesLeft: 8 }, ...over });

  it('says since when it is on and how many recovery codes are left', async () => {
    const { call } = stub({ status: { ok: true, status: 200, data: enabled() } });
    render(<SecurityPanel call={call} />);

    expect(await screen.findByText(/التحقق بخطوتين شغال/)).toHaveTextContent('فاضل ٨ كود استرجاع ما استخدموش.');
    // Nothing to enrol: the start button is not offered once it is on.
    expect(screen.queryByRole('button', { name: 'ابدأ التفعيل' })).not.toBeInTheDocument();
  });

  it('keeps both buttons disabled until a code is typed', async () => {
    const { call } = stub({ status: { ok: true, status: 200, data: enabled() } });
    render(<SecurityPanel call={call} />);
    const regenerate = await screen.findByRole('button', { name: 'أكواد استرجاع جديدة' });

    expect(regenerate).toBeDisabled();
    expect(screen.getByRole('button', { name: 'إيقاف التحقق بخطوتين' })).toBeDisabled();

    fireEvent.change(screen.getByLabelText(/كود من التطبيق/), { target: { value: '123456' } });
    expect(regenerate).toBeEnabled();
  });

  it('issues new recovery codes and says the old ones stopped working', async () => {
    const { call, writes } = stub({ status: { ok: true, status: 200, data: enabled() } });
    render(<SecurityPanel call={call} />);
    const input = await screen.findByLabelText(/كود من التطبيق/);

    fireEvent.change(input, { target: { value: ' 654321 ' } });
    fireEvent.click(screen.getByRole('button', { name: 'أكواد استرجاع جديدة' }));

    expect(await screen.findByText('أكواد استرجاع جديدة. الأكواد القديمة مابقتش تشتغل.')).toBeInTheDocument();
    expect(writes[0]).toEqual({ path: '/security/recovery-codes', method: 'POST', body: { code: '654321' } });
    expect(screen.getByText('1111-2222')).toBeInTheDocument();
    expect(screen.getByText(/الأكواد الجديدة فوق بتشتغل من دلوقتي/)).toBeInTheDocument();
    expect(input).toHaveValue('');
  });

  it('says nothing changed when the code for new recovery codes is wrong', async () => {
    const { call } = stub({ status: { ok: true, status: 200, data: enabled() }, write: () => ({ ok: false, status: 400, data: {} }) });
    render(<SecurityPanel call={call} />);
    const input = await screen.findByLabelText(/كود من التطبيق/);

    fireEvent.change(input, { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'أكواد استرجاع جديدة' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('الكود مش مظبوط، فالأكواد القديمة زي ما هي.');
    expect(screen.queryByText('1111-2222')).not.toBeInTheDocument();
  });

  it('turns the second factor off with a code, and says the password alone works again', async () => {
    const { call, writes } = stub({ status: { ok: true, status: 200, data: enabled() } });
    render(<SecurityPanel call={call} />);
    const input = await screen.findByLabelText(/كود من التطبيق/);

    fireEvent.change(input, { target: { value: '987654' } });
    fireEvent.click(screen.getByRole('button', { name: 'إيقاف التحقق بخطوتين' }));

    expect(await screen.findByText('التحقق بخطوتين اتوقف. الدخول رجع بكلمة المرور لوحده.')).toBeInTheDocument();
    expect(writes[0]).toEqual({ path: '/security/totp/disable', method: 'POST', body: { code: '987654' } });
    expect(input).toHaveValue('');
  });

  it('says nothing changed when the code to turn it off is wrong', async () => {
    const { call } = stub({ status: { ok: true, status: 200, data: enabled() }, write: () => ({ ok: false, status: 400, data: {} }) });
    render(<SecurityPanel call={call} />);
    const input = await screen.findByLabelText(/كود من التطبيق/);

    fireEvent.change(input, { target: { value: '000000' } });
    fireEvent.click(screen.getByRole('button', { name: 'إيقاف التحقق بخطوتين' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('الكود مش مظبوط، فماتغيرش حاجة.');
    expect(screen.getByLabelText(/كود من التطبيق/)).toHaveValue('000000');
  });

  it('tells the owner how to recover if the phone and the codes are both lost', async () => {
    const { call } = stub({ status: { ok: true, status: 200, data: enabled() } });
    render(<SecurityPanel call={call} />);

    await screen.findByLabelText(/كود من التطبيق/);
    await waitFor(() => expect(screen.getByText(/docs\/OPERATIONS.md/)).toBeInTheDocument());
  });
});

describe('«حذف مجدول» - the retention notice on the tab he opens when he is worried about data', () => {
  it('says how many rows are going and when, with the way to the audit log', async () => {
    const { call } = stub({
      status: {
        ok: true,
        status: 200,
        data: status({
          retention: {
            pending: true,
            noticedAt: '2027-01-02T04:20:00.000Z',
            deletesAt: '2027-01-09T04:20:00.000Z',
            daysLeft: 7,
            counts: { bookings: 12, messages: 3, accounts: 1 },
          },
        }),
      },
    });
    render(<SecurityPanel call={call} />);

    expect(await screen.findByText('حذف مجدول بعد ٧ أيام')).toBeInTheDocument();
    expect(screen.getByText('١٢ حجز، ٣ رسائل، حساب واحد.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'سجل الإدارة' })).toHaveAttribute('href', '#audit');
  });

  it('says nothing about a deletion when none is coming', async () => {
    const { call } = stub();
    render(<SecurityPanel call={call} />);

    await screen.findByText(/مفيش تنبيه دلوقتي/);
    expect(screen.queryByText(/حذف مجدول/)).not.toBeInTheDocument();
  });
});
