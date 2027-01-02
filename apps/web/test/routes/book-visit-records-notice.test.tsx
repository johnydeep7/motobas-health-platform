import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import BookPage from '../../app/_components/BookFlow';
import { nav, resetNav } from '../helpers/nav';
import { mockFetch } from '../helpers/fetch';

/**
 * «إشعار سجل الزيارات» على صفحة الحجز: سياسة الخصوصية (بند ٩) بتوعد إن الإشعار ده يبقى على صفحة الحجز نفسها، جنب
 * الزرار اللي بيبعت الحجز — مش مدفون في الفوتر. التست بيقيس الوعد ده: الإشعار موجود، وبيروح مع الوضعين (مباشر وطلب)،
 * وقبل زرار الإرسال في نفس الفورم.
 */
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
  version: '2026-12-25',
  title: 'قبل ما تأكد الحجز',
  intro: 'الحجز عندنا من غير حساب.',
  points: ['بنبعت الاسم والرقم للعيادة اللي حجزت عندها.'],
  agreeLabel: 'قرأت الكلام ده، وموافق على حجز الميعاد بالبيانات دي.',
  privacyPath: '/privacy',
  privacyLabel: 'سياسة الخصوصية',
};

function bookingApi(mode: string) {
  return mockFetch((url) => {
    if (url.includes('/bookings/consent')) return { body: consentNotice };
    if (url.includes('/bookings/otp/config')) return { body: { required: false } };
    if (url.includes('/slots')) return { body: { items: mode === 'DIRECT' ? [slot] : [] } };
    if (url.includes('/directory/services/s1')) return { body: { ...serviceDetail, bookingMode: mode } };
    return { body: {} };
  });
}

describe('the booking page carries the visit-records notice', () => {
  it('draws the notice next to the button that sends the booking', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=DIRECT');
    bookingApi('DIRECT');
    const { container } = render(<BookPage />);

    const notice = await screen.findByText(/ملاحظات الدكتور والمرفقات بتتحفظ على الزيارة/);
    const bar = container.querySelector('[data-book-submit-bar]') as HTMLElement | null;

    expect(notice).toHaveAttribute('data-visit-records-notice');
    expect(bar).not.toBeNull();
    // DOCUMENT_POSITION_FOLLOWING: the button comes after the notice, so the notice is read before it is tapped.
    expect(notice.compareDocumentPosition(bar as HTMLElement) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('keeps the notice on the request mode too, where the clinic confirms later', async () => {
    resetNav();
    nav.searchParams = new URLSearchParams('service=s1&mode=REQUEST');
    bookingApi('REQUEST');
    render(<BookPage />);

    expect(await screen.findByText(/ملاحظات الدكتور والمرفقات بتتحفظ على الزيارة/)).toBeInTheDocument();
  });
});
