// Helpers for the facility page. The rules a place shares with the phone live in the contracts package; what is
// left here is only true of the web page: the booking button and its link, and the word the staff panel uses.

export * from '../../../../packages/contracts/src/facility';

import type { BookingState } from '../../../../packages/contracts/src/facility';

/**
 * The button and the sentence for each state. A booking link exists only where the API would accept the booking:
 * a direct booking needs an open slot, and a contact-only service is a phone call. A direct service with no published
 * time is not a dead end and not a phone call: the patient sends a request for a day and the clinic confirms it.
 */
export function bookingCta(state: BookingState, serviceId: string): { label: string; href: string | null; note: string } {
  switch (state) {
    case 'BOOKABLE':
      return { label: 'احجز', href: `/book?service=${serviceId}&mode=DIRECT`, note: 'اختر الموعد المتاح وسيتأكد فورًا.' };
    case 'REQUEST':
      return {
        label: 'اطلب حجز',
        href: `/book?service=${serviceId}&mode=REQUEST`,
        note: 'طلب حجز: اختر اليوم، وسيتواصل معك المكان لتأكيد الموعد.',
      };
    case 'CONTACT_ONLY':
      return { label: 'اتصل بالمكان', href: null, note: 'تُقدَّم هذه الخدمة بالتواصل مع المكان، ولا يوجد حجز إلكتروني.' };
    case 'PAUSED':
      return {
        label: 'تواصل مع المكان',
        href: null,
        note: 'المكان مش بيستقبل حجز إلكتروني حاليًا. كلمه على التليفون أو واتساب، وميعادك بيتفق معاه على طول.',
      };
    default:
      return {
        label: 'اطلب حجز',
        href: `/book?service=${serviceId}&mode=REQUEST`,
        note: 'مفيش مواعيد منشورة للحجز المباشر دلوقتي. ابعت طلب حجز واختار اليوم، والمكان هيأكدلك الميعاد.',
      };
  }
}

/** What the staff panel calls the place, so a laboratory is not sent looking for a clinic's screens. */
export function facilityWord(type: string | null | undefined): string {
  switch (type) {
    case 'LABORATORY':
      return 'المعمل';
    case 'RADIOLOGY':
      return 'مركز الأشعة';
    case 'PHARMACY':
      return 'الصيدلية';
    case 'OPTICS':
    case 'MEDICAL_SUPPLIES':
      return 'المحل';
    case 'HOSPITAL':
      return 'المستشفى';
    case 'MEDICAL_COMPLEX':
      return 'المجمع';
    default:
      return 'العيادة';
  }
}

/** The weekday today, in Cairo, as the clinic counts it (0 = Sunday). */
export { cairoWeekday as cairoWeekdayToday } from './cairo';
