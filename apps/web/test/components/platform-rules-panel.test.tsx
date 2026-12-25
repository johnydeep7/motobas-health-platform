import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import PlatformRulesPanel from '../../app/_components/PlatformRulesPanel';

/**
 * «قواعد المنصة»: the numbers that used to be constants in the code.
 *
 * The panel draws each rule with its range and the value it shipped with, saves only what moved, turns a clock into a
 * minute of the day, and refuses a value the server would refuse before it leaves the browser.
 */
const PAYLOAD = {
  values: { maxActiveBookingsPerPhone: 5, sessionHours: 12, reminderFromMinute: 545 },
  rules: [
    {
      key: 'maxActiveBookingsPerPhone',
      label: 'أقصى حجوزات نشطة لنفس رقم الموبايل',
      hint: 'الحجز النشط هو اللي لسه ما اتمّش ولا اتلغى.',
      unit: 'حجز',
      clock: false,
      min: 1,
      max: 50,
      default: 5,
      defaultClock: null,
      value: 5,
      valueClock: null,
      isDefault: true,
    },
    {
      key: 'sessionHours',
      label: 'مدة جلسة الدخول',
      hint: null,
      unit: 'ساعة',
      clock: false,
      min: 1,
      max: 72,
      default: 12,
      defaultClock: null,
      value: 12,
      valueClock: null,
      isDefault: true,
    },
    {
      key: 'reminderFromMinute',
      label: 'بداية نافذة تذكيرات المرضى',
      hint: null,
      unit: 'الساعة',
      clock: true,
      min: 0,
      max: 1439,
      default: 545,
      defaultClock: '09:05',
      value: 545,
      valueClock: '09:05',
      isDefault: true,
    },
  ],
};

type Write = { path: string; method?: string; body?: Record<string, unknown> };
const makeCall = (opts: { payload?: unknown; write?: { ok?: boolean; status?: number; data?: unknown } } = {}) => {
  const writes: Write[] = [];
  const call = vi.fn(async (path: string, method?: string, body?: unknown) => {
    if (method === 'PATCH') {
      writes.push({ path, method, body: body as Record<string, unknown> });
      const reply = opts.write ?? {};
      return { ok: reply.ok ?? true, status: reply.status ?? 200, data: reply.data ?? { ...PAYLOAD, changed: 1 } };
    }
    return { ok: true, status: 200, data: opts.payload ?? PAYLOAD };
  });
  return { call, writes };
};

afterEach(() => vi.clearAllMocks());

describe('the platform rules panel', () => {
  it('draws every rule with its range and the value it shipped with', async () => {
    const { call } = makeCall();
    render(<PlatformRulesPanel call={call} />);
    const hours = (await screen.findByLabelText(/مدة جلسة الدخول/)) as HTMLInputElement;
    expect(hours.value).toBe('12');
    expect(screen.getByText(/من 1 لـ 72 · الافتراضي 12/)).toBeInTheDocument();
    const reminder = screen.getByLabelText(/بداية نافذة تذكيرات المرضى/) as HTMLInputElement;
    expect(reminder.type).toBe('time');
    expect(reminder.value).toBe('09:05');
  });

  it('saves only the numbers that moved, with the reason typed', async () => {
    const { call, writes } = makeCall();
    render(<PlatformRulesPanel call={call} />);
    const hours = (await screen.findByLabelText(/مدة جلسة الدخول/)) as HTMLInputElement;
    fireEvent.change(hours, { target: { value: '8' } });
    fireEvent.change(screen.getByLabelText('سبب التغيير'), { target: { value: 'جلسة أقصر' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ القواعد' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].path).toBe('/manage/rules');
    expect(writes[0].body).toEqual({ sessionHours: 8, reason: 'جلسة أقصر' });
    expect(await screen.findByText(/اتحفظ/)).toBeInTheDocument();
  });

  it('turns a clock into a minute of the day before it saves', async () => {
    const { call, writes } = makeCall();
    render(<PlatformRulesPanel call={call} />);
    const reminder = (await screen.findByLabelText(/بداية نافذة تذكيرات المرضى/)) as HTMLInputElement;
    fireEvent.change(reminder, { target: { value: '08:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ القواعد' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).toMatchObject({ reminderFromMinute: 480 });
  });

  it('refuses a value outside the range before it reaches the server', async () => {
    const { call, writes } = makeCall();
    render(<PlatformRulesPanel call={call} />);
    const limit = (await screen.findByLabelText(/أقصى حجوزات نشطة/)) as HTMLInputElement;
    fireEvent.change(limit, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ القواعد' }));

    expect(await screen.findByText(/القيمة لازم تكون بين 1 و50/)).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('clears a number back to the shipped value by emptying the field', async () => {
    const saved = {
      ...PAYLOAD,
      values: { ...PAYLOAD.values, sessionHours: 8 },
      rules: PAYLOAD.rules.map((rule) => (rule.key === 'sessionHours' ? { ...rule, value: 8, isDefault: false } : rule)),
    };
    const { call, writes } = makeCall({ payload: saved });
    render(<PlatformRulesPanel call={call} />);
    const hours = (await screen.findByLabelText(/مدة جلسة الدخول/)) as HTMLInputElement;
    expect(hours.value).toBe('8');
    fireEvent.change(hours, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ القواعد' }));

    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0].body).toMatchObject({ sessionHours: null });
  });

  it('shows what the server said when two windows contradict each other', async () => {
    const { call } = makeCall({
      write: { ok: false, status: 400, data: { message: 'نافذة التذكيرات: البداية لازم تكون قبل النهاية.' } },
    });
    render(<PlatformRulesPanel call={call} />);
    const reminder = (await screen.findByLabelText(/بداية نافذة تذكيرات المرضى/)) as HTMLInputElement;
    fireEvent.change(reminder, { target: { value: '21:00' } });
    fireEvent.click(screen.getByRole('button', { name: 'احفظ القواعد' }));

    expect(await screen.findByText(/البداية لازم تكون قبل النهاية/)).toBeInTheDocument();
  });

  it('says there is nothing to save when nothing moved', async () => {
    const { call, writes } = makeCall();
    render(<PlatformRulesPanel call={call} />);
    await screen.findByLabelText(/مدة جلسة الدخول/);
    fireEvent.click(screen.getByRole('button', { name: 'احفظ القواعد' }));
    expect(await screen.findByText('مفيش تغيير عن اللي محفوظ.')).toBeInTheDocument();
    expect(writes).toHaveLength(0);
  });

  it('says it could not read the rules instead of drawing an empty screen', async () => {
    const call = vi.fn(async () => ({ ok: false, status: 500, data: {} }));
    render(<PlatformRulesPanel call={call} />);
    expect(await screen.findByText(/مقدرتش أجيب قواعد المنصة/)).toBeInTheDocument();
  });
});
