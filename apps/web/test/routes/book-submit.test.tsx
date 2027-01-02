import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import BookPage, { bookableDays, dayLabel, dayOffset, preferredStartFor } from '../../app/_components/BookFlow';
import { nav, resetNav } from '../helpers/nav';
import { mockFetch } from '../helpers/fetch';

const serviceDetail = {
  medicalService: { nameAr: 'كشف باطنة' },
  preparationInstructions: 'تعالى صايم',
  branch: { name: 'الفرع الرئيسي', addressLine: 'شارع الجمهورية', organization: { name: 'عيادة النور' }, village: { nameAr: 'مطوبس' } },
  onlinePaymentAvailable: false,
  price: 150,
  bookingMode: 'DIRECT',
};
const slot = { id: 'sl1', startsAt: '2026-12-09T09:00:00Z', endsAt: '2026-12-09T09:30:00Z', remainingCapacity: 2 };
const consentNotice = {
  // The version the server hands the page: the page sends back exactly this, so it moves with BOOKING_CONSENT_VERSION.
  version: '2026-12-25',
  title: 'قبل ما تأكد الحجز',
  intro: 'الحجز عندنا من غير حساب.',
  points: ['بنبعت الاسم والرقم للعيادة اللي حجزت عندها.'],
  agreeLabel: 'قرأت الكلام ده، وموافق على حجز الميعاد بالبيانات دي.',
  privacyPath: '/privacy',
  privacyLabel: 'سياسة الخصوصية',
};

function bookingApi(
  overrides: (url: string, init?: RequestInit) => { status?: number; body?: unknown } | undefined = () => undefined,
  detail: Record<string, unknown> = serviceDetail,
) {
  return mockFetch((url, init) => {
    const override = overrides(url, init);
    if (override) return override;
    if (url.includes('/bookings/consent')) return { body: consentNotice };
    if (url.includes('/bookings/otp/config')) return { body: { required: false } };
    if (url.includes('/slots')) return { body: { items: [slot] } };
    if (url.includes('/directory/services/s1')) return { body: detail };
    return { body: {} };
  });
}

function fillPatient(name = 'منى حسن', phone = '01004419520') {
  fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: name } });
  fireEvent.change(screen.getByLabelText('رقم الموبايل'), { target: { value: phone } });
}

/** The notice is read from the API, so it arrives a tick after the form: wait for the box, then tick it. */
async function agreeToNotice() {
  const box = await screen.findByRole('checkbox', { name: /موافق على حجز الميعاد/ });
  if (!(box as HTMLInputElement).checked) fireEvent.click(box);
}

describe('book page, the phone field', () => {
  it('says the number is too short in Arabic instead of leaving a dead button', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    bookingApi(() => undefined);
    render(<BookPage />);
    await screen.findByLabelText('رقم الموبايل');
    const phone = screen.getByLabelText('رقم الموبايل') as HTMLInputElement;

    fireEvent.change(phone, { target: { value: '12' } });
    const message = await screen.findByRole('alert');
    expect(message).toHaveTextContent('الرقم ده ناقص');
    expect(phone).toHaveAttribute('aria-invalid', 'true');
    expect(phone).toHaveAttribute('aria-describedby', 'phone-error');
    expect(phone.className).toContain('field-invalid');

    fireEvent.change(phone, { target: { value: '01004419520' } });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(phone).toHaveAttribute('aria-invalid', 'false');
  });
});

describe('book page, a device somebody else used before', () => {
  it('starts empty: another patient’s name is never filled in for the next one', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    bookingApi(() => undefined);
    localStorage.setItem('motobas.patient', JSON.stringify({ name: 'منى حسن', phone: '01004419520' }));
    render(<BookPage />);

    const name = (await screen.findByLabelText('الاسم')) as HTMLInputElement;
    const phone = screen.getByLabelText('رقم الموبايل') as HTMLInputElement;
    // The name is never read back, whatever an older version of this page left on the device.
    expect(name.value).toBe('');
    // The number he asked us to keep comes back, and the box that keeps it is ticked so he can see it and undo it.
    expect(phone.value).toBe('01004419520');
    const remember = screen.getByRole('checkbox', { name: /احفظ رقمي/ }) as HTMLInputElement;
    expect(remember.checked).toBe(true);
    localStorage.removeItem('motobas.patient');
  });

  it('writes nothing down unless he ticked it', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    bookingApi((url, init) =>
      init?.method === 'POST' && url.endsWith('/bookings')
        ? { body: { status: 'CONFIRMED', publicReference: 'MTB-1234567890', manageToken: 'tok-abcdef' } }
        : undefined,
    );
    localStorage.setItem('motobas.patient', JSON.stringify({ name: '', phone: '01004419520' }));
    render(<BookPage />);

    await screen.findByText('كشف باطنة');
    fillPatient();
    // He unticks it: this is not his device, or he does not want the number kept.
    fireEvent.click(screen.getByRole('checkbox', { name: /احفظ رقمي/ }));
    await agreeToNotice();
    await waitFor(() => expect(screen.getByRole('button', { name: 'تأكيد الحجز' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));

    await screen.findByRole('heading', { name: 'تم تأكيد الحجز' });
    expect(localStorage.getItem('motobas.patient')).toBeNull();
  });
});

describe('book page, after submit', () => {
  it('confirms a direct booking and shows the reference with the management token', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    const api = bookingApi((url, init) =>
      init?.method === 'POST' && url.endsWith('/bookings')
        ? { body: { status: 'CONFIRMED', publicReference: 'MTB-1234567890', manageToken: 'tok-abcdef' } }
        : undefined,
    );
    render(<BookPage />);

    await screen.findByText('كشف باطنة');
    expect(screen.getByText('تعالى صايم')).toBeInTheDocument();
    fillPatient();
    await agreeToNotice();
    await waitFor(() => expect(screen.getByRole('button', { name: 'تأكيد الحجز' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));

    expect(await screen.findByRole('heading', { name: 'تم تأكيد الحجز' })).toBeInTheDocument();
    // The reference appears twice on purpose: on the receipt line and on the pass the patient shows at the desk.
    expect(screen.getByText('MTB-1234567890', { selector: 'strong' })).toBeInTheDocument();
    expect(within(screen.getByLabelText('كارت التأكيد')).getByText('MTB-1234567890')).toBeInTheDocument();
    expect(screen.getByText('tok-abcdef')).toBeInTheDocument();
    expect(screen.getByText('الدفع نقدًا في العيادة.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'انسخ بيانات الحجز' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'مشاركة بيانات الإدارة الخاصة' })).toBeInTheDocument();
    const manage = screen.getByRole('link', { name: 'افتح صفحة إدارة الحجز (لتغيير الميعاد أو الإلغاء)' });
    expect(manage).toHaveAttribute('href', '/manage-booking#r=MTB-1234567890&t=tok-abcdef');
    // «شارك»: the branch has no number WhatsApp can open, so the button shares the booking number to whoever the
    // patient chooses instead of pretending to open a chat with the clinic.
    const share = screen.getByRole('link', { name: 'شارك رقم الحجز على واتساب' });
    const shareHref = share.getAttribute('href') ?? '';
    expect(shareHref.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(shareHref.split('?text=')[1])).toContain('MTB-1234567890');
    expect(screen.getByText('رسالة واتساب تحمل رقم الحجز فقط. رمز الإدارة سري ولا يُرسل فيها.')).toBeInTheDocument();

    const sent = api.calls.find((c) => c.url.endsWith('/bookings') && c.init?.method === 'POST');
    expect(JSON.parse(String(sent?.init?.body))).toMatchObject({
      branchServiceId: 's1',
      mode: 'DIRECT',
      slotId: 'sl1',
      paymentMethod: 'CASH_AT_CLINIC',
    });
    expect(new Headers(sent?.init?.headers).get('Idempotency-Key')).toBeTruthy();
  });

  it('receives a request booking instead of confirming it, and the button asks for a request rather than a confirmation', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=REQUEST');
    const api = bookingApi(
      (url, init) =>
        init?.method === 'POST' && url.endsWith('/bookings')
          ? { body: { status: 'PENDING', publicReference: 'MTB-9999999999', manageToken: 'tok-zzz' } }
          : undefined,
      { ...serviceDetail, bookingMode: 'REQUEST' },
    );
    render(<BookPage />);

    await screen.findByText('كشف باطنة');
    fillPatient();
    await agreeToNotice();
    expect(screen.queryByRole('button', { name: 'تأكيد الحجز' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'أرسل طلب الحجز' }));

    expect(await screen.findByRole('heading', { name: 'استلمنا طلب الحجز' })).toBeInTheDocument();
    expect(screen.getByText('MTB-9999999999', { selector: 'strong' })).toBeInTheDocument();
    const sent = api.calls.find((c) => c.url.endsWith('/bookings') && c.init?.method === 'POST');
    const body = JSON.parse(String(sent?.init?.body)) as { mode: string; preferredStartAt: string; slotId?: string };
    expect(body.mode).toBe('REQUEST');
    expect(body.slotId).toBeUndefined();
    expect(new Date(body.preferredStartAt).getTime()).toBeGreaterThan(Date.now());
  });

  it('offers today for a request while a time later today still makes sense, and starts at tomorrow once it does not', () => {
    const afternoon = new Date('2026-12-13T17:00:00+02:00');
    expect(bookableDays('REQUEST', afternoon)[0]).toBe('2026-12-13');
    const lateEvening = new Date('2026-12-13T21:30:00+02:00');
    expect(bookableDays('REQUEST', lateEvening)[0]).toBe('2026-12-14');
    // A direct booking reads the clinic's own published slots, which are always ahead, so today stays on offer.
    expect(bookableDays('DIRECT', lateEvening)[0]).toBe('2026-12-13');
    expect(bookableDays('REQUEST', lateEvening)).toHaveLength(10);
  });

  it('labels every day by the date it carries, not by its place in the list', () => {
    const lateEvening = new Date('2026-12-13T21:30:00+02:00');
    const request = bookableDays('REQUEST', lateEvening);
    // The list starts at tomorrow, so the first chip is the 14th and has to say «بكرة». It used to say «اليوم» because
    // the label came from the chip's index, which told a patient booking at night that they had picked today.
    expect(request[0]).toBe('2026-12-14');
    expect(dayOffset(request[0], lateEvening)).toBe(1);
    expect(dayLabel(request[0], lateEvening)).toBe('بكرة');
    expect(dayLabel(request[1], lateEvening)).not.toBe('اليوم');
    // The ordinary case: the list really does start today, and «اليوم» is the truth.
    const afternoon = new Date('2026-12-13T17:00:00+02:00');
    const sameDay = bookableDays('REQUEST', afternoon);
    expect(sameDay[0]).toBe('2026-12-13');
    expect(dayLabel(sameDay[0], afternoon)).toBe('اليوم');
    expect(dayLabel(sameDay[1], afternoon)).toBe('بكرة');
    // A direct booking keeps today on offer late in the evening, so its first chip is still «اليوم».
    const direct = bookableDays('DIRECT', lateEvening);
    expect(dayLabel(direct[0], lateEvening)).toBe('اليوم');
    expect(dayLabel(direct[1], lateEvening)).toBe('بكرة');
  });

  it('names the time the patient pressed on the form and on the confirmation', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-13T09:00:00+02:00') });
    try {
      resetNav();
      // 10:20 in Cairo, the hour the patient pressed on the home page.
      const at = '2026-12-13T08:20:00.000Z';
      nav.searchParams = new URLSearchParams(`service=s1&mode=REQUEST&at=${encodeURIComponent(at)}&date=2026-12-13`);
      const api = bookingApi(
        (url, init) =>
          init?.method === 'POST' && url.endsWith('/bookings')
            ? { body: { status: 'PENDING', publicReference: 'MTB-5555555555', manageToken: 'tok-time' } }
            : undefined,
        { ...serviceDetail, bookingMode: 'REQUEST' },
      );
      render(<BookPage />);

      await screen.findByText('كشف باطنة');
      const time = new Intl.DateTimeFormat('ar-EG', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }).format(new Date(at));
      // The form says which time it is asking the clinic for, instead of silently holding one.
      expect(await screen.findByText(/الوقت المطلوب:/)).toHaveTextContent(time);

      fillPatient();
      await agreeToNotice();
      fireEvent.click(screen.getByRole('button', { name: 'أرسل طلب الحجز' }));

      expect(await screen.findByRole('heading', { name: 'استلمنا طلب الحجز' })).toBeInTheDocument();
      const sent = api.calls.find((c) => c.url.endsWith('/bookings') && c.init?.method === 'POST');
      expect((JSON.parse(String(sent?.init?.body)) as { preferredStartAt: string }).preferredStartAt).toBe(at);
      // And the confirmation names it, rather than leaving the patient with a day and no hour.
      expect(screen.getByText(/اليوم المطلوب/).parentElement).toHaveTextContent(time);
    } finally {
      vi.useRealTimers();
    }
  });

  it('drops the pressed time when the patient asks for another day', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-13T09:00:00+02:00') });
    try {
      resetNav();
      // A time on the 13th, while the chip the patient picks names the 15th: sending the 13th's hour would book the
      // wrong day.
      nav.searchParams = new URLSearchParams(
        `service=s1&mode=REQUEST&at=${encodeURIComponent('2026-12-13T08:20:00.000Z')}&date=2026-12-13`,
      );
      const api = bookingApi(
        (url, init) =>
          init?.method === 'POST' && url.endsWith('/bookings')
            ? { body: { status: 'PENDING', publicReference: 'MTB-4444444444', manageToken: 'tok-day2' } }
            : undefined,
        { ...serviceDetail, bookingMode: 'REQUEST' },
      );
      render(<BookPage />);

      await screen.findByText('كشف باطنة');
      fireEvent.click(within(screen.getByLabelText('اختر اليوم')).getAllByRole('radio')[2]);
      await waitFor(() => expect(screen.queryByText(/الوقت المطلوب:/)).toBeNull());

      fillPatient();
      await agreeToNotice();
      fireEvent.click(screen.getByRole('button', { name: 'أرسل طلب الحجز' }));

      expect(await screen.findByRole('heading', { name: 'استلمنا طلب الحجز' })).toBeInTheDocument();
      const sent = api.calls.find((c) => c.url.endsWith('/bookings') && c.init?.method === 'POST');
      const body = JSON.parse(String(sent?.init?.body)) as { preferredStartAt: string };
      expect(new Date(body.preferredStartAt).toISOString()).toBe(new Date('2026-12-15T10:00:00+02:00').toISOString());
    } finally {
      vi.useRealTimers();
    }
  });

  it('asks for the day the chip named, and the confirmation shows that same day', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-13T21:30:00+02:00') });
    try {
      resetNav();
      nav.searchParams = new URLSearchParams('service=s1&mode=REQUEST');
      const api = bookingApi(
        (url, init) =>
          init?.method === 'POST' && url.endsWith('/bookings')
            ? { body: { status: 'PENDING', publicReference: 'MTB-7777777777', manageToken: 'tok-day' } }
            : undefined,
        { ...serviceDetail, bookingMode: 'REQUEST' },
      );
      render(<BookPage />);

      await screen.findByText('كشف باطنة');
      const chips = within(screen.getByLabelText('اختر اليوم')).getAllByRole('radio');
      expect(chips[0]).toHaveTextContent('بكرة');
      fireEvent.click(chips[0]);
      fillPatient();
      await agreeToNotice();
      fireEvent.click(screen.getByRole('button', { name: 'أرسل طلب الحجز' }));

      expect(await screen.findByRole('heading', { name: 'استلمنا طلب الحجز' })).toBeInTheDocument();
      const sent = api.calls.find((c) => c.url.endsWith('/bookings') && c.init?.method === 'POST');
      const body = JSON.parse(String(sent?.init?.body)) as { preferredStartAt: string };
      // The chip said «بكرة», so the request has to name the 14th, not the 13th.
      expect(body.preferredStartAt).toBe(new Date('2026-12-14T10:00:00+02:00').toISOString());
      const shownDay = new Date('2026-12-14T12:00:00+02:00').toLocaleDateString('ar-EG', { dateStyle: 'full', timeZone: 'Africa/Cairo' });
      expect(document.body.textContent).toContain(shownDay);
    } finally {
      vi.useRealTimers();
    }
  });

  it('sends a time that is still ahead when the patient asks for today after the placeholder hour', () => {
    const now = new Date('2026-12-13T16:00:00+02:00').getTime();
    const spy = vi.spyOn(Date, 'now').mockReturnValue(now);
    const today = preferredStartFor('2026-12-13');
    expect(new Date(today).getTime()).toBeGreaterThan(now);
    // A day that is still ahead keeps its own 10:00, so the request names the day the patient picked.
    expect(preferredStartFor('2026-12-20')).toBe(new Date('2026-12-20T10:00:00+02:00').toISOString());
    spy.mockRestore();
  });

  it('follows the service mode the API reports, not the one in the link', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=REQUEST');
    const api = bookingApi(undefined, { ...serviceDetail, bookingMode: 'DIRECT' });
    render(<BookPage />);

    await screen.findByText('كشف باطنة');
    fillPatient();
    await agreeToNotice();
    expect(screen.getByText('حجز مباشر: اختر اليوم والميعاد.')).toBeInTheDocument();
    expect(screen.getByLabelText('اختر اليوم')).toBeInTheDocument();

    await waitFor(() => expect(screen.getByRole('button', { name: 'تأكيد الحجز' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));
    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/bookings') && c.init?.method === 'POST')).toBe(true));
    const sent = api.calls.find((c) => c.url.endsWith('/bookings') && c.init?.method === 'POST');
    expect(JSON.parse(String(sent?.init?.body))).toMatchObject({ mode: 'DIRECT', slotId: 'sl1' });
  });

  it('copies the reference and the management token together', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    const writeText = vi.fn(async (_text: string) => {});
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    bookingApi((url, init) =>
      init?.method === 'POST' && url.endsWith('/bookings')
        ? { body: { status: 'CONFIRMED', publicReference: 'MTB-1234567890', manageToken: 'tok-abcdef' } }
        : undefined,
    );
    render(<BookPage />);
    await screen.findByText('كشف باطنة');
    fillPatient();
    await agreeToNotice();
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));
    await screen.findByRole('heading', { name: 'تم تأكيد الحجز' });

    fireEvent.click(screen.getByRole('button', { name: 'انسخ بيانات الحجز' }));
    expect(await screen.findByText('تم نسخ بيانات الحجز والرابط. احفظها في مكان خاص.')).toBeInTheDocument();
    const copied = String(writeText.mock.calls[0]?.[0]);
    expect(copied).toContain('MTB-1234567890');
    expect(copied).toContain('tok-abcdef');
    vi.unstubAllGlobals();
  });

  it('says the phone verification expired when submit comes back 401', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    bookingApi((url, init) => (init?.method === 'POST' && url.endsWith('/bookings') ? { status: 401, body: {} } : undefined));
    render(<BookPage />);
    await screen.findByText('كشف باطنة');
    fillPatient();
    await agreeToNotice();
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));
    expect(await screen.findByText('انتهت صلاحية التحقق. اطلب رمزًا جديدًا.')).toBeInTheDocument();
  });

  it('says the slot went while the patient was typing', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    bookingApi((url, init) => (init?.method === 'POST' && url.endsWith('/bookings') ? { status: 409, body: {} } : undefined));
    render(<BookPage />);
    await screen.findByText('كشف باطنة');
    fillPatient();
    await agreeToNotice();
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));
    expect(await screen.findByText('تم حجز هذا الميعاد. اختر ميعادًا آخر.')).toBeInTheDocument();
  });

  it('says the phone hit the booking limit', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    bookingApi((url, init) => (init?.method === 'POST' && url.endsWith('/bookings') ? { status: 429, body: {} } : undefined));
    render(<BookPage />);
    await screen.findByText('كشف باطنة');
    fillPatient();
    await agreeToNotice();
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));
    expect(await screen.findByText('بلغت الحد الأقصى من الحجوزات على هذا الرقم. تواصل مع العيادة.')).toBeInTheDocument();
  });

  it('asks for a verification code when the server requires one', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    mockFetch((url, init) => {
      if (url.includes('/bookings/consent')) return { body: consentNotice };
      if (url.includes('/bookings/otp/config')) return { body: { required: true } };
      if (url.includes('/bookings/otp/request') && init?.method === 'POST')
        return { status: 409, body: { code: 'TELEGRAM_NOT_LINKED', botUrl: 'https://t.me/motobas_bot' } };
      if (url.includes('/slots')) return { body: { items: [slot] } };
      if (url.includes('/directory/services/s1')) return { body: serviceDetail };
      return { body: {} };
    });
    render(<BookPage />);

    await screen.findByText('كشف باطنة');
    fillPatient();
    fireEvent.click(screen.getByRole('button', { name: 'أرسل رمز التحقق' }));

    expect(await screen.findByText('افتح بوت تليجرام وشارك رقمك مرة واحدة، ثم عُد واطلب الرمز.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'افتح بوت تليجرام' })).toHaveAttribute('href', 'https://t.me/motobas_bot');
  });

  it('rejects a wrong verification code and accepts the right one', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    let verified = false;
    bookingApi((url, init) => {
      if (url.includes('/bookings/consent')) return { body: consentNotice };
      if (url.includes('/bookings/otp/config')) return { body: { required: true } };
      if (url.includes('/bookings/otp/request') && init?.method === 'POST') return { body: {} };
      if (url.includes('/bookings/otp/verify') && init?.method === 'POST')
        return verified ? { body: { verificationToken: 'vt-1' } } : { status: 400, body: {} };
      return undefined;
    });
    render(<BookPage />);

    await screen.findByText('كشف باطنة');
    fillPatient();
    fireEvent.click(screen.getByRole('button', { name: 'أرسل رمز التحقق' }));
    expect(await screen.findByText('أرسلنا رمزًا إلى رقمك. اكتبه هنا.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('رمز التحقق (6 أرقام)'), { target: { value: '111111' } });
    fireEvent.click(screen.getByRole('button', { name: 'تحقق' }));
    expect(await screen.findByText('الرمز غير صحيح أو منتهي الصلاحية.')).toBeInTheDocument();

    verified = true;
    fireEvent.change(screen.getByLabelText('رمز التحقق (6 أرقام)'), { target: { value: '222222' } });
    fireEvent.click(screen.getByRole('button', { name: 'تحقق' }));
    expect(await screen.findByText('تم تأكيد الرقم.')).toBeInTheDocument();
  });
});

describe('book page, the booking notice', () => {
  it('will not book until the patient agrees, and sends the version it showed', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    const api = bookingApi((url, init) =>
      init?.method === 'POST' && url.endsWith('/bookings')
        ? { body: { status: 'CONFIRMED', publicReference: 'MTB-7777777777', manageToken: 'tok-777' } }
        : undefined,
    );
    render(<BookPage />);

    await screen.findByText('كشف باطنة');
    fillPatient();
    const button = screen.getByRole('button', { name: 'تأكيد الحجز' });
    expect(await screen.findByRole('checkbox', { name: /موافق على حجز الميعاد/ })).not.toBeChecked();
    expect(screen.getByText('بنبعت الاسم والرقم للعيادة اللي حجزت عندها.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'سياسة الخصوصية' })).toHaveAttribute('href', '/privacy');
    await waitFor(() => expect(button).toBeDisabled());
    expect(screen.getByText('وافق على الملخص لإكمال الحجز.')).toBeInTheDocument();
    expect(api.calls.some((c) => c.url.endsWith('/bookings') && c.init?.method === 'POST')).toBe(false);

    fireEvent.click(screen.getByRole('checkbox', { name: /موافق على حجز الميعاد/ }));
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await screen.findByRole('heading', { name: 'تم تأكيد الحجز' });

    const sent = api.calls.find((c) => c.url.endsWith('/bookings') && c.init?.method === 'POST');
    expect(JSON.parse(String(sent?.init?.body))).toMatchObject({ consentAccepted: true, consentVersion: '2026-12-25' });
  });

  it('shows the current notice again when the server says the text changed', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    bookingApi((url, init) =>
      init?.method === 'POST' && url.endsWith('/bookings')
        ? { status: 400, body: { code: 'CONSENT_VERSION_MISMATCH', currentVersion: '2026-12-20' } }
        : undefined,
    );
    render(<BookPage />);

    await screen.findByText('كشف باطنة');
    fillPatient();
    await agreeToNotice();
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));
    expect(await screen.findByText('تم تحديث نص الموافقة. اقرأ النص الجديد ووافق عليه من جديد.')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('checkbox', { name: /موافق على حجز الميعاد/ })).not.toBeChecked());
  });
});

describe('book page, the silent booking challenge', () => {
  const token = 'v1.9999999999999.8.abcdefgh.zzzzzzzzzzzzzzzzzzzzzz';

  it('answers the challenge while the patient types and sends the answer with the booking', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    const api = bookingApi((url, init) => {
      if (url.endsWith('/bookings/challenge')) return { body: { token, difficulty: 8 } };
      if (init?.method === 'POST' && url.endsWith('/bookings'))
        return { body: { status: 'CONFIRMED', publicReference: 'MTB-1234567890', manageToken: 'tok-abcdef' } };
      return undefined;
    });
    render(<BookPage />);
    await screen.findByText('كشف باطنة');
    fillPatient();
    await agreeToNotice();
    await waitFor(() => expect(api.calls.some((c) => c.url.endsWith('/bookings/challenge'))).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));
    await screen.findByRole('heading', { name: 'تم تأكيد الحجز' });

    const sent = api.calls.find((c) => c.url.endsWith('/bookings') && c.init?.method === 'POST');
    const headers = new Headers(sent?.init?.headers);
    expect(headers.get('x-motobas-challenge')).toBe(token);
    expect(headers.get('x-motobas-solution')).toMatch(/^\d+$/);
    expect(Number(headers.get('x-motobas-solution'))).toBeGreaterThanOrEqual(0);
  });

  it('still books, with no challenge attached, when the browser cannot answer', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    const api = bookingApi((url, init) => {
      if (url.endsWith('/bookings/challenge')) return { status: 503, body: {} };
      if (init?.method === 'POST' && url.endsWith('/bookings'))
        return { body: { status: 'CONFIRMED', publicReference: 'MTB-5555555555', manageToken: 'tok-abc' } };
      return undefined;
    });
    render(<BookPage />);
    await screen.findByText('كشف باطنة');
    fillPatient();
    await agreeToNotice();
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));
    expect(await screen.findByRole('heading', { name: 'تم تأكيد الحجز' })).toBeInTheDocument();

    const sent = api.calls.find((c) => c.url.endsWith('/bookings') && c.init?.method === 'POST');
    const headers = new Headers(sent?.init?.headers);
    expect(headers.get('x-motobas-challenge')).toBeNull();
    expect(headers.get('x-motobas-solution')).toBeNull();
  });
});

describe('book page, the consent line', () => {
  it('says what is missing next to the tick, in the consent card, and drops it once ticked', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    bookingApi(() => undefined);
    render(<BookPage />);
    const box = await screen.findByRole('checkbox', { name: /موافق على حجز الميعاد/ });
    const card = box.closest('.consent-box') as HTMLElement;
    expect(card).toBeTruthy();
    // The line belongs with the tick, not above the card: it is inside the consent section and right after the label.
    const line = within(card).getByText('وافق على الملخص لإكمال الحجز.');
    expect(line.className).toContain('hint');
    expect(line.className).toContain('consent-agree-hint');

    fireEvent.click(box);
    expect(screen.queryByText('وافق على الملخص لإكمال الحجز.')).toBeNull();
  });
});
