/**
 * The Arabic words a panel shows for a booking and for a place.
 *
 * Both apps read this one file. The booking status map used to live in four web files and two of them had already
 * drifted, and the place kind map was declared six times, so a place could be named one way on the site and
 * another way on the phone.
 */

import { facilityWord } from './facility';

/** A booking's status, in the words the panel shows. «تمت الزيارة» says what happened to the patient. */
export const BOOKING_STATUS_AR: Record<string, string> = {
  PENDING: 'قيد المراجعة',
  CONFIRMED: 'مؤكد',
  CHECKED_IN: 'وصل',
  COMPLETED: 'تمت الزيارة',
  CANCELLED: 'ملغي',
  NO_SHOW: 'لم يحضر',
  EXPIRED: 'منتهي',
  REJECTED: 'مرفوض',
};

/** How a patient gets an appointment, in the words the facility page and the service panel both use. */
export const BOOKING_MODE_AR: Record<string, string> = {
  DIRECT: 'حجز مباشر بميعاد',
  REQUEST: 'طلب حجز يأكده الاستقبال',
  CONTACT_ONLY: 'تواصل مع العيادة',
};

/**
 * How a patient gets an appointment, in the place's own word.
 *
 * «تواصل مع العيادة» under a laboratory's test is the same mistake the page made: the mode is the same, the place is
 * not. A clinic gets exactly the string it always had, letter for letter.
 */
export function bookingModeLabelAr(mode: string, type: string | null | undefined): string {
  if (mode === 'CONTACT_ONLY') return `تواصل مع ${facilityWord(type)}`;
  return BOOKING_MODE_AR[mode] ?? mode;
}

/** A payment's state in the words the report and the export use. */
export const PAYMENT_STATUS_AR: Record<string, string> = {
  PAID: 'مدفوع',
  PENDING: 'مستني',
  UNPAID: 'مش مدفوع',
  FAILED: 'فشل',
  REFUNDED: 'اترجّع',
  CANCELLED: 'ملغي',
};

/** An organization's verification state, which shares a status chart with the bookings but not its words. */
export const VERIFICATION_AR: Record<string, string> = { VERIFIED: 'موثقة', UNVERIFIED: 'غير موثقة' };

/** A price's currency in a patient's words. A code nobody here knows is said as a plain currency, never as "USD". */
export const CURRENCY_AR: Record<string, string> = {
  EGP: 'جنيه',
  USD: 'دولار',
  EUR: 'يورو',
  SAR: 'ريال سعودي',
  AED: 'درهم',
  KWD: 'دينار كويتي',
  QAR: 'ريال قطري',
  JOD: 'دينار أردني',
  GBP: 'جنيه إسترليني',
};

/** The currency to print beside a price: its Arabic name, or «عملة أخرى» when the code is not one we name. */
export const currencyAr = (code: string | null | undefined): string => {
  const key = (code ?? '').trim().toUpperCase();
  if (!key) return CURRENCY_AR.EGP;
  return CURRENCY_AR[key] ?? 'عملة أخرى';
};

/** How each kind of place is named to a patient. */
export const PLACE_KIND_AR: Record<string, string> = {
  DOCTOR: 'طبيب',
  CLINIC: 'عيادة',
  PHARMACY: 'صيدلية',
  LAB: 'معمل تحاليل',
  RADIOLOGY: 'مركز أشعة',
  HOSPITAL: 'مستشفى',
  FAMILY_HEALTH_UNIT: 'وحدة صحية',
  OPTICS: 'نظارات وبصريات',
  MEDICAL_SUPPLIES: 'مستلزمات طبية',
};
