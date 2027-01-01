import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { WHATSAPP_TEMPLATE_DEFAULTS } from '@motobas/contracts';
import BookPage from '../../app/_components/BookFlow';
import { nav, resetNav } from '../helpers/nav';
import { mockFetch } from '../helpers/fetch';

/**
 * What the booking page does when the day is empty, when the API refuses, when the patient books for someone else,
 * and what stays behind on the device after a booking goes through.
 *
 * The page's other behaviours (phone field, verification code, consent, the silent challenge, direct vs request,
 * the 409 that means the time went) live in book-submit.test.tsx; nothing here repeats them.
 */
const serviceDetail = {
  medicalService: { nameAr: 'كشف باطنة' },
  preparationInstructions: 'تعالى صايم',
  branch: {
    name: 'الفرع الرئيسي',
    addressLine: 'شارع الجمهورية',
    phone: '0451234567',
    whatsapp: '201001234567',
    organization: { name: 'عيادة النور' },
    village: { nameAr: 'مطوبس' },
  },
  onlinePaymentAvailable: false,
  price: 150,
  bookingMode: 'DIRECT',
};
const slot = { id: 'sl1', startsAt: '2026-12-09T09:00:00Z', endsAt: '2026-12-09T09:30:00Z', remainingCapacity: 2 };
const consentNotice = {
  version: '2026-12-11',
  title: 'قبل ما تأكد الحجز',
  intro: 'الحجز عندنا من غير حساب.',
  points: ['بنبعت الاسم والرقم للعيادة اللي حجزت عندها.'],
  agreeLabel: 'قرأت الكلام ده، وموافق على حجز الميعاد بالبيانات دي.',
  privacyPath: '/privacy',
  privacyLabel: 'سياسة الخصوصية',
};

/** The API the page talks to, with only the reply under test swapped out. */
function bookingApi(overrides: (url: string, init?: RequestInit) => { status?: number; body?: unknown } | undefined = () => undefined) {
  return mockFetch((url, init) => {
    const override = overrides(url, init);
    if (override) return override;
    if (url.includes('/bookings/consent')) return { body: consentNotice };
    if (url.includes('/bookings/otp/config')) return { body: { required: false } };
    if (url.includes('/slots')) return { body: { items: [slot] } };
    if (url.includes('/directory/services/s1')) return { body: serviceDetail };
    return { body: {} };
  });
}

function fillPatient(name = 'منى حسن', phone = '01004419520') {
  fireEvent.change(screen.getByLabelText('الاسم'), { target: { value: name } });
  fireEvent.change(screen.getByLabelText('رقم الموبايل'), { target: { value: phone } });
}

async function agreeToNotice() {
  const box = await screen.findByRole('checkbox', { name: /موافق على حجز الميعاد/ });
  if (!(box as HTMLInputElement).checked) fireEvent.click(box);
}

describe('book page, a day with nothing left in it', () => {
  it('says the day has no times, offers the clinic number and the waitlist, and keeps the confirm button off', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    bookingApi((url) => (url.includes('/slots') ? { body: { items: [] } } : undefined));
    render(<BookPage />);

    expect(await screen.findByText(/لا توجد مواعيد متاحة في هذا اليوم/)).toBeInTheDocument();
    // The clinic's own number, so the patient is not left with a dead end.
    const call = screen.getByRole('link', { name: '0451234567' });
    expect(call).toHaveAttribute('href', 'tel:0451234567');
    // The day is full, so the page offers to hold their place instead of pretending a slot is there.
    expect(screen.getByRole('heading', { name: 'قايمة الانتظار' })).toBeInTheDocument();

    fillPatient();
    await agreeToNotice();
    expect(screen.getByRole('button', { name: 'تأكيد الحجز' })).toBeDisabled();
    // Since 29 December the page names what is missing in one line above the button («لسه ناقص: …») instead of the
    // separate hint sentence it used to print; the day with no times is still named there.
    const missing = document.querySelector('[data-form-missing]');
    expect(missing?.textContent).toContain('لسه ناقص:');
    expect(missing?.textContent).toContain('الموعد');
  });

  it('folds the booking form under «عايز تحجز يوم تاني؟» once the patient has a place in the line', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    bookingApi((url) => {
      if (url.includes('/slots')) return { body: { items: [] } };
      if (url.endsWith('/bookings/waitlist')) return { body: { id: 'entry-1', position: 1, token: 'tok' } };
      return undefined;
    });
    render(<BookPage />);

    // The page opens with the booking form in plain sight: that is what a patient who wants a time came for.
    expect(await screen.findByRole('button', { name: 'تأكيد الحجز' })).toBeInTheDocument();
    expect(document.querySelector('details[data-book-more]')).toBeNull();

    fireEvent.change(screen.getByLabelText('اسمك'), { target: { value: 'منى حسن' } });
    fireEvent.change(screen.getByLabelText('رقم موبايلك'), { target: { value: '01004419520' } });
    fireEvent.click(screen.getByRole('checkbox', { name: /موافق على شروط الحجز/ }));
    fireEvent.click(screen.getByRole('button', { name: 'سجّلني في قايمة الانتظار' }));

    // A place in the line is not a booking: the form is still there, but folded under a heading that says so.
    const more = await screen.findByText('عايز تحجز يوم تاني؟');
    const details = more.closest('details');
    expect(details).not.toBeNull();
    expect((details as HTMLDetailsElement).open).toBe(false);
    expect(within(details as HTMLElement).getByRole('button', { name: 'تأكيد الحجز' })).toBeInTheDocument();
  });

  it('asks the API for the day the patient picked, not the day it opened on', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    const api = bookingApi();
    render(<BookPage />);

    await screen.findByText('كشف باطنة');
    const days = within(screen.getByRole('radiogroup', { name: 'اختر اليوم' })).getAllByRole('radio');
    expect(days.length).toBeGreaterThan(1);
    await waitFor(() => expect(api.calls.some((c) => c.url.includes('/slots'))).toBe(true));
    const firstDay = api.calls.filter((c) => c.url.includes('/slots')).map((c) => c.url);
    fireEvent.click(days[1]);

    await waitFor(() => {
      const asked = api.calls.filter((c) => c.url.includes('/slots')).map((c) => c.url);
      expect(asked.length).toBeGreaterThan(firstDay.length);
    });
    const asked = api.calls.filter((c) => c.url.includes('/slots')).map((c) => c.url);
    expect(new Set(asked).size).toBeGreaterThan(1);
    expect(asked.every((url) => /[?&]date=\d{4}-\d{2}-\d{2}/.test(url))).toBe(true);
  });
});

describe('book page, when the booking does not go through', () => {
  it('says so, keeps what the patient typed, and leaves the button ready for another try', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    bookingApi((url, init) => (init?.method === 'POST' && url.endsWith('/bookings') ? { status: 500, body: {} } : undefined));
    render(<BookPage />);

    await screen.findByText('كشف باطنة');
    fillPatient('هدى سعيد', '01099887766');
    await agreeToNotice();
    await waitFor(() => expect(screen.getByRole('button', { name: 'تأكيد الحجز' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));

    expect(await screen.findByText('لم نتمكن من إتمام الحجز. راجع البيانات.')).toBeInTheDocument();
    // Nothing was confirmed, and the patient does not have to type everything again.
    expect(screen.queryByRole('heading', { name: 'تم تأكيد الحجز' })).toBeNull();
    expect((screen.getByLabelText('الاسم') as HTMLInputElement).value).toBe('هدى سعيد');
    expect((screen.getByLabelText('رقم الموبايل') as HTMLInputElement).value).toBe('01099887766');
    await waitFor(() => expect(screen.getByRole('button', { name: 'تأكيد الحجز' })).toBeEnabled());
  });
});

describe('book page, booking for someone else', () => {
  it('asks for the name and number of the person going, and sends those with the booking', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    const api = bookingApi((url, init) =>
      init?.method === 'POST' && url.endsWith('/bookings')
        ? { body: { status: 'CONFIRMED', publicReference: 'MTB-5550001111', manageToken: 'tok-other' } }
        : undefined,
    );
    render(<BookPage />);

    await screen.findByText('كشف باطنة');
    fireEvent.click(screen.getByLabelText(/بحجز لحد تاني/));
    expect(screen.getByText(/اكتب اسم ورقم اللي هيروح العيادة/)).toBeInTheDocument();
    expect(screen.getByLabelText('اسم اللي هيحضر')).toBeInTheDocument();
    expect(screen.getByLabelText('رقم موبايل اللي هيحضر')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('اسم اللي هيحضر'), { target: { value: 'أحمد والدي' } });
    fireEvent.change(screen.getByLabelText('رقم موبايل اللي هيحضر'), { target: { value: '01234567890' } });
    await agreeToNotice();
    await waitFor(() => expect(screen.getByRole('button', { name: 'تأكيد الحجز' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));

    expect(await screen.findByRole('heading', { name: 'تم تأكيد الحجز' })).toBeInTheDocument();
    const sent = api.calls.find((c) => c.url.endsWith('/bookings') && c.init?.method === 'POST');
    expect(JSON.parse(String(sent?.init?.body))).toMatchObject({
      patientName: 'أحمد والدي',
      patientPhone: '01234567890',
    });
  });
});

describe('book page, coming back after a booking', () => {
  it('keeps the reference and the management token on the device so the booking opens without the code again', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    bookingApi((url, init) =>
      init?.method === 'POST' && url.endsWith('/bookings')
        ? { body: { status: 'CONFIRMED', publicReference: 'MTB-7778889990', manageToken: 'tok-keep' } }
        : undefined,
    );
    render(<BookPage />);

    await screen.findByText('كشف باطنة');
    fillPatient();
    await agreeToNotice();
    await waitFor(() => expect(screen.getByRole('button', { name: 'تأكيد الحجز' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));

    expect(await screen.findByRole('heading', { name: 'تم تأكيد الحجز' })).toBeInTheDocument();
    // The next visit to the site finds the booking instead of asking for the reference and the code again.
    const saved = JSON.parse(localStorage.getItem('motobas.my-booking.v1') ?? 'null') as { reference: string; token: string } | null;
    expect(saved).toMatchObject({ reference: 'MTB-7778889990', token: 'tok-keep' });
    // The same pair is on the manage link, so the receipt and the saved booking cannot disagree.
    expect(screen.getByRole('link', { name: 'افتح صفحة إدارة الحجز (لتغيير الميعاد أو الإلغاء)' })).toHaveAttribute(
      'href',
      '/manage-booking#r=MTB-7778889990&t=tok-keep',
    );
  });
});

describe('book page, the receipt and WhatsApp', () => {
  it('shares the booking number instead of opening a chat when the branch has no number, and the words come from the panel', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    bookingApi((url, init) => {
      if (init?.method === 'POST' && url.endsWith('/bookings')) {
        return { body: { status: 'CONFIRMED', publicReference: 'MTB-5566778899', manageToken: 'tok-share' } };
      }
      // The branch named no number WhatsApp can open.
      if (url.endsWith('/directory/services/s1')) {
        return { body: { ...serviceDetail, branch: { ...serviceDetail.branch, whatsapp: null } } };
      }
      return undefined;
    });
    render(<BookPage whatsapp={{ ...WHATSAPP_TEMPLATE_DEFAULTS, bookingShare: 'حجز {reference} — عيادة النور' }} />);

    await screen.findByText('كشف باطنة');
    fillPatient();
    await agreeToNotice();
    await waitFor(() => expect(screen.getByRole('button', { name: 'تأكيد الحجز' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));

    expect(await screen.findByRole('heading', { name: 'تم تأكيد الحجز' })).toBeInTheDocument();
    // No number to open: the button says «شارك», and the link has no recipient at all.
    expect(screen.queryByRole('link', { name: 'ابعت التأكيد للعيادة على واتساب' })).toBeNull();
    const share = screen.getByRole('link', { name: 'شارك رقم الحجز على واتساب' });
    const href = share.getAttribute('href') ?? '';
    expect(href.startsWith('https://wa.me/?text=')).toBe(true);
    // The sentence the panel wrote, not a string buried in the component.
    expect(decodeURIComponent(href.split('?text=')[1])).toBe('حجز MTB-5566778899 — عيادة النور');
  });

  it('sends the confirmation to the clinic number, and prints the number, the code and the appointment', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    bookingApi((url, init) =>
      init?.method === 'POST' && url.endsWith('/bookings')
        ? { body: { status: 'CONFIRMED', publicReference: 'MTB-1122334455', manageToken: 'tok-wa' } }
        : undefined,
    );
    render(<BookPage />);

    await screen.findByText('كشف باطنة');
    fillPatient();
    await agreeToNotice();
    await waitFor(() => expect(screen.getByRole('button', { name: 'تأكيد الحجز' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'تأكيد الحجز' }));

    expect(await screen.findByRole('heading', { name: 'تم تأكيد الحجز' })).toBeInTheDocument();
    // «واتساب»: the clinic's own number, with the confirmation already written — not a share sheet.
    const whatsapp = screen.getByRole('link', { name: 'ابعت التأكيد للعيادة على واتساب' });
    const href = whatsapp.getAttribute('href') ?? '';
    expect(href.startsWith('https://wa.me/201001234567?text=')).toBe(true);
    const text = decodeURIComponent(href.split('?text=')[1]);
    expect(text).toContain('MTB-1122334455');
    expect(text).toContain('عيادة النور');

    // «نسخة للطباعة»: one press opens the sheet with the reference and the code on it.
    fireEvent.click(screen.getByRole('button', { name: 'نسخة للطباعة' }));
    const sheet = screen.getByRole('dialog', { name: 'تأكيد الحجز للطباعة' });
    expect(sheet.textContent).toContain('MTB-1122334455');
    expect(sheet.textContent).toContain('tok-wa');
    // Nothing in the paper itself is a button: the two actions sit outside it and carry «no-print», so the sheet
    // prints clean.
    const paper = sheet.querySelector('[data-booking-print]') as HTMLElement;
    expect(paper.querySelectorAll('button')).toHaveLength(0);
    expect(sheet.querySelector('.print-actions')?.className).toContain('no-print');
  });
});

describe('book page, a direct service with nothing published', () => {
  const noSlots = { ...serviceDetail, bookingState: 'NO_SLOTS' };
  const noSlotsApi = () =>
    bookingApi((url) => {
      // The slots URL carries the service id too, so it is matched first: the other order answers the slot list with the
      // service detail and the page has nothing to read.
      if (url.includes('/slots')) return { body: { items: [] } };
      if (url.includes('/directory/services/s1')) return { body: noSlots };
      return undefined;
    });

  it('opens on the request the patient pressed instead of an empty slot list', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=REQUEST');
    noSlotsApi();
    render(<BookPage />);

    expect(await screen.findByText(/طلب حجز: اختر اليوم/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'أرسل طلب الحجز' })).toBeInTheDocument();
    expect(document.querySelector('[data-no-slots-request]')).toBeNull();
  });

  it('turns a stale direct link into the request, in place', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    noSlotsApi();
    render(<BookPage />);

    const notice = await screen.findByText(/مالهاش مواعيد منشورة للحجز المباشر/);
    expect(notice).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'اطلب حجز' }));
    expect(await screen.findByRole('button', { name: 'أرسل طلب الحجز' })).toBeInTheDocument();
    expect(document.querySelector('[data-no-slots-request]')).toBeNull();
  });
});

describe('book page, a clinic whose branch carries the same name', () => {
  it('prints the clinic once, and leaves the branch line off when it would only repeat it', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    // A single-branch clinic names the organisation and the branch the same, which is how the summary came to read
    // «عيادة النور · عيادة النور».
    const singleBranch = { ...serviceDetail, branch: { ...serviceDetail.branch, name: 'عيادة النور' } };
    bookingApi((url) => (url.includes('/directory/services/s1') ? { body: singleBranch } : undefined));
    render(<BookPage />);

    const summary = await screen.findByLabelText('الخدمة والعيادة');
    expect(summary.textContent?.match(/عيادة النور/g) ?? []).toHaveLength(1);
    expect(summary.textContent).not.toContain(' · عيادة النور');
  });
});
