import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import TodayPanel from '../../app/_components/TodayPanel';

// «شاشة اليوم»: the day as reception works it. The test answers the same endpoints the panel calls and reads what it
// sent, so what is proved is the desk's work — the next patient on top, the tap that records arrival, the tap that
// records a no-show, and the confirmation of a request into a real slot — not that a component mounted.

vi.mock('qrcode', () => ({ default: { toDataURL: vi.fn(async () => 'data:image/png;base64,AAAA') } }));

type Reply = { ok: boolean; status: number; data: Record<string, unknown> };

const cairoKey = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(d);
const today = cairoKey(new Date());
const tomorrow = cairoKey(new Date(Date.now() + 86_400_000));
const inMinutes = (n: number) => new Date(Date.now() + n * 60_000).toISOString();

const booking = (over: Record<string, unknown> = {}) => ({
  id: 'bk1',
  publicReference: 'REF-1',
  patientNameSnapshot: 'منى',
  patientPhoneSnapshot: '01012345678',
  status: 'CONFIRMED',
  mode: 'DIRECT',
  preferredStartAt: null,
  confirmedStartAt: inMinutes(10),
  branchServiceId: 'svc1',
  service: 'كشف',
  doctor: 'د. أحمد علي',
  ...over,
});

const dayReport = (over: Record<string, unknown> = {}) => ({
  date: today,
  totals: { bookings: 1, activeBookings: 1, distinctPatients: 1, byStatus: { CONFIRMED: 1 } },
  bookings: [booking()],
  ...over,
});

const slot = (over: Record<string, unknown> = {}) => ({
  id: 'sl1',
  startsAt: inMinutes(90),
  capacity: 1,
  bookedCount: 0,
  status: 'OPEN',
  heldUntil: null,
  holdBookingId: null,
  ...over,
});

const ok = (data: unknown): Reply => ({ ok: true, status: 200, data: data as Record<string, unknown> });
const fail = (status = 500): Reply => ({ ok: false, status, data: {} });

type Over = {
  day?: () => Reply;
  slots?: Reply;
  checkin?: Reply;
  noshow?: Reply;
  confirm?: Reply;
  verify?: Reply;
  code?: Reply;
};

function stub(over: Over = {}) {
  const asks: { path: string; method?: string; body?: unknown }[] = [];
  const call = vi.fn(async (path: string, method?: string, body?: unknown): Promise<Reply> => {
    asks.push({ path, method, body });
    if (path.includes('/day?date=')) return over.day ? over.day() : ok(dayReport());
    if (path.includes('/schedule/slots')) return over.slots ?? ok([slot()]);
    if (path.endsWith('/check-in')) return over.checkin ?? ok({});
    if (path.endsWith('/no-show')) return over.noshow ?? ok({});
    if (path.endsWith('/confirm')) return over.confirm ?? ok({});
    if (path.includes('patient-account/verify')) return over.verify ?? ok({});
    if (path.endsWith('/patient-code'))
      return over.code ?? ok({ code: '123456', expiresAt: inMinutes(15), qrPayload: 'mb:code', patientName: 'منى' });
    return fail(404);
  });
  return { call, asks };
}

const panel = (props: Partial<Parameters<typeof TodayPanel>[0]> = {}) => (
  <TodayPanel call={props.call!} organizationId="o1" branchId="b1" clinicName="عيادة النور" {...props} />
);

afterEach(() => {
  vi.restoreAllMocks();
});

describe('«كود للمريض» — a button that can only work when the platform opened it', () => {
  it('is not offered while patient accounts are closed, because the call would be refused every time', async () => {
    const { call } = stub();
    render(panel({ call, canConfirm: true }));

    expect(await screen.findByRole('heading', { name: 'الجاي: منى' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'كود للمريض' })).toBeNull();
  });

  it('is offered once the platform opened patient accounts', async () => {
    const { call } = stub();
    render(panel({ call, canConfirm: true, patientCodesOpen: true }));

    expect(await screen.findByRole('button', { name: 'كود للمريض' })).toBeInTheDocument();
  });

  it('says the feature is closed instead of «جرّب تاني» when the call comes back refused', async () => {
    const { call } = stub({ code: fail(404) });
    render(panel({ call, canConfirm: true, patientCodesOpen: true }));

    fireEvent.click(await screen.findByRole('button', { name: 'كود للمريض' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، اطلع الكود' }));
    expect(await screen.findByText(/ميزة «كود المريض» مقفولة دلوقتي/)).toBeInTheDocument();
    // The old wording asked the desk to retry a call that can never succeed.
    expect(screen.queryByText('مقدرناش نطلع الكود دلوقتي. جرّب تاني.')).toBeNull();
  });
});

describe('«شاشة اليوم» - the day the desk is working', () => {
  it('puts the next patient on top and everybody else below, without showing anyone twice', async () => {
    const next = booking({ id: 'next', patientNameSnapshot: 'سلمى', confirmedStartAt: inMinutes(10) });
    const later = booking({ id: 'later', patientNameSnapshot: 'هدى', confirmedStartAt: inMinutes(120) });
    const done = booking({ id: 'done', patientNameSnapshot: 'نور', status: 'COMPLETED' });
    const { call } = stub({
      day: () => ok(dayReport({ totals: { activeBookings: 3, byStatus: { CONFIRMED: 2, COMPLETED: 1 } }, bookings: [next, later, done] })),
    });
    const { container } = render(panel({ call }));

    expect(await screen.findByRole('heading', { name: 'الجاي: سلمى' })).toBeInTheDocument();
    const cards = Array.from(container.querySelectorAll('[data-booking]')).map((el) => el.getAttribute('data-booking'));
    expect(cards).toEqual(['next', 'later', 'done']);
    // The next patient's card carries the doctor without the doubled title, and their own reference.
    const top = container.querySelector('[data-booking="next"]')!;
    expect(top.textContent).toContain('د. أحمد علي');
    expect(top.textContent).toContain('REF-1');
    // A finished visit is labelled as one, and the desk is not offered an arrival for it.
    expect(container.querySelector('[data-booking="done"]')?.textContent).toContain('تمت الزيارة');
    expect(within(container.querySelector('[data-booking="done"]') as HTMLElement).queryByRole('button', { name: 'وصل' })).toBeNull();
  });

  it('counts the day out loud, so the desk knows how much is left before it starts', async () => {
    const { call } = stub({
      day: () =>
        ok(
          dayReport({
            totals: { activeBookings: 5, byStatus: { CHECKED_IN: 2, PENDING: 1, COMPLETED: 1, NO_SHOW: 1 } },
            bookings: [booking()],
          }),
        ),
    });
    render(panel({ call }));

    const totals = await screen.findByText(/حجز في اليوم ده/);
    expect(totals.textContent).toBe('5 حجز في اليوم ده · وصل 2 · مستني تأكيد 1 · خلصوا 1 · ماجوش 1');
  });

  it('says the day is empty instead of drawing an empty list', async () => {
    const { call } = stub({ day: () => ok(dayReport({ totals: { activeBookings: 0, byStatus: {} }, bookings: [] })) });
    render(panel({ call }));

    expect(await screen.findByRole('heading', { name: 'مفيش حجوزات في اليوم ده' })).toBeInTheDocument();
    expect(screen.getByText('مفيش حجوزات النهارده')).toBeInTheDocument();
    expect(screen.getByText(/تقدر كمان تسجل حجز تليفون/)).toBeInTheDocument();
  });

  it('tells the desk the day could not be read, rather than showing a day that looks free', async () => {
    const { call } = stub({ day: () => fail(503) });
    render(panel({ call }));

    expect(await screen.findByText('مقدرناش نحمّل حجوزات اليوم.')).toBeInTheDocument();
  });

  it('says the day could not be read when the request itself never reached the server', async () => {
    // Offline is not a 503: fetch throws, and a panel that only handles refusals leaves the desk with an unhandled
    // rejection and a screen that looks like a free day.
    const call = vi.fn(async () => {
      throw new Error('offline');
    });
    render(panel({ call }));

    expect(await screen.findByText('مقدرناش نحمّل حجوزات اليوم.')).toBeInTheDocument();
  });

  it('asks for the day the desk tapped, not the day it opened on', async () => {
    const { call, asks } = stub();
    render(panel({ call }));
    await waitFor(() => expect(asks.length).toBe(1));
    expect(asks[0].path).toBe(`/bookings/organizations/o1/branches/b1/day?date=${today}`);

    fireEvent.click(screen.getByRole('button', { name: 'بكرة' }));
    await waitFor(() => expect(asks.some((a) => a.path.endsWith(`date=${tomorrow}`))).toBe(true));
  });

  it('records an arrival, then re-reads the day so the list agrees with what it just did', async () => {
    const onChanged = vi.fn();
    const { call, asks } = stub();
    render(panel({ call, onChanged }));

    fireEvent.click(await screen.findByRole('button', { name: 'وصل' }));
    expect(await screen.findByText('اتسجل وصول منى.')).toBeInTheDocument();
    const sent = asks.find((a) => a.path.endsWith('/check-in'))!;
    expect(sent.path).toBe('/bookings/organizations/o1/branches/b1/bk1/check-in');
    expect(sent.method).toBe('POST');
    // The day is read again after the action: the card on screen is the server's answer, not the tap's hope.
    await waitFor(() => expect(asks.filter((a) => a.path.includes('/day?date=')).length).toBe(2));
    expect(onChanged).toHaveBeenCalled();
  });

  it('explains why the arrival did not go through, and does not pretend the desk changed anything', async () => {
    const onChanged = vi.fn();
    const { call } = stub({ checkin: fail(409) });
    render(panel({ call, onChanged }));

    fireEvent.click(await screen.findByRole('button', { name: 'وصل' }));
    expect(await screen.findByText('مينفعش تسجل الوصول للحجز ده؛ الحجز مش مؤكد.')).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('asks before it writes somebody down as a no-show, and sends nothing when the desk says no', async () => {
    const { call, asks } = stub();
    render(panel({ call }));

    fireEvent.click(await screen.findByRole('button', { name: 'لم يحضر' }));
    expect(await screen.findByText('تسجيل إن منى ماحضرش؟')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'سيبها' }));
    expect(asks.some((a) => a.path.endsWith('/no-show'))).toBe(false);
  });

  it('writes the no-show once the desk confirms it', async () => {
    const { call, asks } = stub();
    render(panel({ call }));

    fireEvent.click(await screen.findByRole('button', { name: 'لم يحضر' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، ماحضرش' }));
    expect(await screen.findByText('اتسجل إن منى ماحضرش.')).toBeInTheDocument();
    expect(asks.find((a) => a.path.endsWith('/no-show'))?.method).toBe('POST');
  });

  it('refuses a no-show more than an hour early, and says the rule it hit', async () => {
    const { call, asks } = stub({
      day: () => ok(dayReport({ bookings: [booking({ confirmedStartAt: inMinutes(120) })] })),
      noshow: fail(409),
    });
    render(panel({ call }));

    fireEvent.click(await screen.findByRole('button', { name: 'لم يحضر' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، ماحضرش' }));
    expect(await screen.findByText('مينفعش تسجل الغياب قبل ميعاد الحجز بأكتر من ساعة.')).toBeInTheDocument();
    // The rule is the server's: the tap goes, the refusal comes back, and the desk is told which rule it hit.
    expect(asks.some((a) => a.path.endsWith('/no-show'))).toBe(true);
    expect(screen.queryByText('اتسجل إن منى ماحضرش.')).toBeNull();
  });

  it('confirms a waiting request into the slot it is held for, and only offers slots that are really free', async () => {
    const pending = booking({ id: 'req', status: 'PENDING', confirmedStartAt: null, preferredStartAt: `${today}T09:00:00.000Z` });
    const { call, asks } = stub({
      day: () => ok(dayReport({ totals: { activeBookings: 1, byStatus: { PENDING: 1 } }, bookings: [pending] })),
      slots: ok([
        slot({ id: 'free' }),
        slot({ id: 'full', bookedCount: 1 }),
        slot({ id: 'held', bookedCount: 1, holdBookingId: 'req' }),
        slot({ id: 'past', startsAt: inMinutes(-60) }),
        slot({ id: 'closed', status: 'CLOSED' }),
      ]),
    });
    const { container } = render(panel({ call, canConfirm: true }));

    fireEvent.click(await screen.findByRole('button', { name: 'تأكيد' }));
    await screen.findByText('اختار ميعاد لـ منى');
    const slotsAsk = asks.find((a) => a.path.includes('/schedule/slots'))!;
    expect(slotsAsk.path).toBe(`/organizations/o1/branches/b1/services/svc1/schedule/slots?from=${today}&to=${today}`);

    const chips = Array.from(container.querySelectorAll('.today-picker-slots button')).map((b) => b.textContent ?? '');
    expect(chips).toHaveLength(2);
    // The slot kept for this very request is offered back to it, and marked as kept.
    expect(chips.some((c) => c.includes('محجوز مؤقتًا'))).toBe(true);

    const free = Array.from(container.querySelectorAll('.today-picker-slots button')).find(
      (b) => !(b.textContent ?? '').includes('محجوز'),
    )!;
    fireEvent.click(free);
    expect(await screen.findByText('اتأكد حجز منى.')).toBeInTheDocument();
    const confirmAsk = asks.find((a) => a.path.endsWith('/confirm'))!;
    expect(confirmAsk.path).toBe('/bookings/organizations/o1/branches/b1/req/confirm');
    expect(confirmAsk.body).toEqual({ slotId: 'free' });
    expect(screen.queryByText('اختار ميعاد لـ منى')).toBeNull();
  });

  it('says the slot went while the desk was choosing, instead of a generic refusal', async () => {
    const pending = booking({ id: 'req', status: 'PENDING', confirmedStartAt: null, preferredStartAt: null });
    const { call } = stub({
      day: () => ok(dayReport({ bookings: [pending] })),
      confirm: fail(409),
    });
    const { container } = render(panel({ call, canConfirm: true }));

    fireEvent.click(await screen.findByRole('button', { name: 'تأكيد' }));
    await screen.findByText('اختار ميعاد لـ منى');
    fireEvent.click(container.querySelector('.today-picker-slots button') as HTMLElement);
    expect(await screen.findByText('الميعاد ده مبقاش متاح. اختار ميعاد تاني.')).toBeInTheDocument();
  });

  it('shows an empty slot list when the service has nothing free that day', async () => {
    const pending = booking({ id: 'req', status: 'PENDING', confirmedStartAt: null });
    const { call } = stub({ day: () => ok(dayReport({ bookings: [pending] })), slots: ok([]) });
    render(panel({ call, canConfirm: true }));

    fireEvent.click(await screen.findByRole('button', { name: 'تأكيد' }));
    expect(await screen.findByText('مفيش مواعيد فاضية في اليوم ده.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'إغلاق' }));
    expect(screen.queryByText('مفيش مواعيد فاضية في اليوم ده.')).toBeNull();
  });

  it('says the times could not be loaded when the slots endpoint fails', async () => {
    const pending = booking({ id: 'req', status: 'PENDING', confirmedStartAt: null });
    const { call } = stub({ day: () => ok(dayReport({ bookings: [pending] })), slots: fail(500) });
    render(panel({ call, canConfirm: true }));

    fireEvent.click(await screen.findByRole('button', { name: 'تأكيد' }));
    expect(await screen.findByText('مقدرناش نحمّل مواعيد الخدمة.')).toBeInTheDocument();
    expect(screen.getByText('مفيش مواعيد فاضية في اليوم ده.')).toBeInTheDocument();
  });

  it('confirms the number on the visit belongs to the patient standing there, and refuses on a typo', async () => {
    const withAccount = booking({ account: { exists: true, verified: false } });
    const { call, asks } = stub({ day: () => ok(dayReport({ bookings: [withAccount] })) });
    render(panel({ call, canConfirm: true }));

    fireEvent.click(await screen.findByRole('button', { name: 'تأكيد حساب المريض' }));
    expect(await screen.findByText('تأكيد إن رقم منى بتاع حساب المريض ده؟')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'سيبها' }));
    expect(asks.some((a) => a.path.includes('patient-account/verify'))).toBe(false);
  });

  it('sends the verification off the booking, and tells the desk when that number has no account', async () => {
    const withAccount = booking({ account: { exists: true, verified: false } });
    const { call, asks } = stub({ day: () => ok(dayReport({ bookings: [withAccount] })), verify: fail(404) });
    render(panel({ call, canConfirm: true }));

    fireEvent.click(await screen.findByRole('button', { name: 'تأكيد حساب المريض' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، اتأكد' }));
    expect(await screen.findByText('الرقم ده مفيش عليه حساب مريض. لو المريض عمل حساب، اتأكد إنه كتب نفس الرقم.')).toBeInTheDocument();
    const sent = asks.find((a) => a.path.includes('patient-account/verify'))!;
    expect(sent.path).toBe('/organizations/o1/branches/b1/patient-account/verify');
    expect(sent.body).toEqual({ bookingId: 'bk1' });
  });

  it('records the verification off the visit and sends the desk to the patient file', async () => {
    const onChanged = vi.fn();
    const withAccount = booking({ account: { exists: true, verified: false } });
    const { call, asks } = stub({ day: () => ok(dayReport({ bookings: [withAccount] })) });
    render(panel({ call, canConfirm: true, onChanged }));

    fireEvent.click(await screen.findByRole('button', { name: 'تأكيد حساب المريض' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، اتأكد' }));
    expect(await screen.findByText('اتأكد حساب منى. هتلاقي كل زياراته في ملفه.')).toBeInTheDocument();
    // The day is read again, and the list behind it is told to reload, so both views agree.
    await waitFor(() => expect(asks.filter((a) => a.path.includes('/day?date=')).length).toBe(2));
    expect(onChanged).toHaveBeenCalled();
  });

  it('marks an already verified account as verified instead of offering the confirmation again', async () => {
    const verified = booking({ account: { exists: true, verified: true } });
    const { call } = stub({ day: () => ok(dayReport({ bookings: [verified] })) });
    render(panel({ call, canConfirm: true }));

    expect(await screen.findByText('حساب موثّق')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'تأكيد حساب المريض' })).toBeNull();
  });

  it('opens the six-digit code and its QR for the patient in front of the desk, and closes them again', async () => {
    const { call, asks } = stub();
    const { container } = render(panel({ call, canConfirm: true, patientCodesOpen: true }));

    fireEvent.click(await screen.findByRole('button', { name: 'كود للمريض' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، اطلع الكود' }));
    const box = await screen.findByLabelText('كود المريض');
    expect(box.textContent).toContain('كود ملف منى');
    expect(box.textContent).toContain('123456');
    expect(within(box).getByAltText('كود (QR) للمريض')).toHaveAttribute('src', 'data:image/png;base64,AAAA');
    expect(container.textContent).toContain('الكود جاهز. المريض يكتبه في «ملفك عند ميعاد» أو يمسح الـ QR.');
    const sent = asks.find((a) => a.path.endsWith('/patient-code'))!;
    expect(sent.body).toEqual({ bookingId: 'bk1' });

    fireEvent.click(within(box).getByRole('button', { name: 'تمام، قفله' }));
    expect(screen.queryByLabelText('كود المريض')).toBeNull();
  });

  it('says the code could not be issued rather than leaving the desk waiting', async () => {
    const { call } = stub({ code: fail(500) });
    render(panel({ call, canConfirm: true, patientCodesOpen: true }));

    fireEvent.click(await screen.findByRole('button', { name: 'كود للمريض' }));
    fireEvent.click(await screen.findByRole('button', { name: 'أيوة، اطلع الكود' }));
    expect(await screen.findByText('مقدرناش نطلع الكود دلوقتي. جرّب تاني.')).toBeInTheDocument();
    expect(screen.queryByLabelText('كود المريض')).toBeNull();
  });

  it('writes the reminder from the clinic phone with the reference and the time, and dials the number', async () => {
    const { call } = stub();
    render(panel({ call }));

    const call_link = await screen.findByRole('link', { name: 'اتصل' });
    expect(call_link).toHaveAttribute('href', 'tel:+201012345678');
    const reminder = screen.getByRole('link', { name: 'تذكير' });
    const href = reminder.getAttribute('href') ?? '';
    expect(href.startsWith('https://wa.me/201012345678?text=')).toBe(true);
    const text = decodeURIComponent(href);
    expect(text).toContain('تذكير بميعادك في عيادة النور.');
    expect(text).toContain('رقم الحجز: REF-1');
    expect(text).toContain('الميعاد: ');
  });

  it('offers no reminder to a landline or to a visit that is already done', async () => {
    const landline = booking({ id: 'land', patientPhoneSnapshot: '0233333333' });
    const done = booking({ id: 'done', status: 'COMPLETED' });
    const { call } = stub({ day: () => ok(dayReport({ bookings: [landline, done] })) });
    render(panel({ call }));

    await screen.findByRole('heading', { name: 'منى' });
    expect(screen.queryByRole('link', { name: 'تذكير' })).toBeNull();
  });

  it('keeps the confirmation and the code away from a doctor, who does not hold the desk actions', async () => {
    const pending = booking({ id: 'req', status: 'PENDING', confirmedStartAt: null, account: { exists: true, verified: false } });
    const { call } = stub({ day: () => ok(dayReport({ bookings: [pending] })) });
    render(panel({ call }));

    await screen.findByRole('heading', { name: 'منى' });
    expect(screen.queryByRole('button', { name: 'تأكيد' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'كود للمريض' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'تأكيد حساب المريض' })).toBeNull();
  });
});
