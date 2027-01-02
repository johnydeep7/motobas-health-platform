/**
 * How a place's type shapes its page, and how its prices, catalogue, offers and hours read to a patient.
 *
 * These were written twice, once in apps/web/app/_lib/facility.ts and once in apps/mobile/src/facility.ts, with
 * the second file's own comment saying it copied the first. They were still identical, which is the moment to
 * move them: the two would not have stayed identical.
 */

import { currencyAr } from './labels';

export type FacilityShape = 'SERVICES' | 'TESTS' | 'PRODUCTS' | 'DEPARTMENTS';

export const FACILITY_TYPE_AR: Record<string, string> = {
  CLINIC: 'عيادة',
  INDIVIDUAL_PRACTICE: 'عيادة فردية',
  LABORATORY: 'معمل تحاليل',
  RADIOLOGY: 'مركز أشعة',
  PHARMACY: 'صيدلية',
  HOSPITAL: 'مستشفى',
  MEDICAL_COMPLEX: 'مجمع طبي',
  OPTICS: 'نظارات وبصريات',
  MEDICAL_SUPPLIES: 'مستلزمات طبية',
};

export const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export type HourRow = { weekday: number; opensAt: string; closesAt: string };

/**
 * "14:30" -> "٢:٣٠ م". Arabic-Indic digits, because the site and the app print every other number that way, and one
 * page showing «١٠:٠٠ ص» while the next shows «10:00 ص» is the same time written twice.
 */
export function formatClock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  const suffix = h < 12 ? 'ص' : 'م';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${arabicDigits(`${hour12}:${String(m).padStart(2, '0')}`)} ${suffix}`;
}

/** "١٠:٠٠ ص إلى ٢:٠٠ م": a word between the two times, so right-to-left text never swaps them. */
export function blockLabel(h: { opensAt: string; closesAt: string }): string {
  return `${formatClock(h.opensAt)} إلى ${formatClock(h.closesAt)}`;
}

/** The page leads with whatever this kind of place actually offers. */
/**
 * What the place calls itself: a laboratory is «المعمل», a pharmacy «الصيدلية», a hospital «المستشفى».
 *
 * The site, the panel and the phone all read this one function. A screen that said «العيادة» to a patient standing on a
 * laboratory's page was wrong wherever it appeared, so the word follows the type and nothing else.
 */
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

export function facilityShape(type: string | null | undefined): FacilityShape {
  switch (type) {
    case 'LABORATORY':
    case 'RADIOLOGY':
      return 'TESTS';
    case 'PHARMACY':
    case 'OPTICS':
    case 'MEDICAL_SUPPLIES':
      return 'PRODUCTS';
    case 'HOSPITAL':
    case 'MEDICAL_COMPLEX':
      return 'DEPARTMENTS';
    default:
      return 'SERVICES';
  }
}

/** The heading over the place's own catalogue, in the words that fit the place. */
export function catalogHeading(shape: FacilityShape): { title: string; hint: string } {
  switch (shape) {
    case 'PRODUCTS':
      return { title: 'المنتجات والأسعار', hint: 'المنتجات اللي المكان بيوفرها، والسعر لو مسجّل.' };
    case 'DEPARTMENTS':
      return { title: 'الأقسام والخدمات', hint: 'الأقسام اللي موجودة في المكان والخدمات اللي بتتقدم فيها.' };
    case 'TESTS':
      // «المعمل»: a laboratory's catalogue is the reason a patient opened the page, so it is named for what it holds
      // instead of the «خدمات إضافية» a clinic's extra items get.
      return { title: 'التحاليل والأسعار', hint: 'كل تحليل بسعره، والعينة اللي محتاجها، ومدة النتيجة.' };
    default:
      return { title: 'خدمات إضافية', hint: 'خدمات تانية بيقدمها المكان غير الحجز.' };
  }
}

/** The heading over the bookable services, which stay a clinic's main content. */
export function servicesHeading(shape: FacilityShape): { title: string; hint: string } {
  switch (shape) {
    case 'TESTS':
      return { title: 'التحاليل والأشعة والحجز', hint: 'اختار الخدمة وشوف أقرب ميعاد متاح.' };
    case 'PRODUCTS':
      return { title: 'خدمات بمواعيد', hint: 'لو المكان بيقدم خدمة بميعاد، هتلاقيها هنا.' };
    default:
      return { title: 'الخدمات والحجز', hint: 'اختار الخدمة وشوف أقرب ميعاد متاح.' };
  }
}

const ARABIC_INDIC_DIGITS = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/**
 * Every digit a patient reads is Arabic-Indic (٠-٩). One numeral system for prices and one for the clock, so a price is
 * never «100» on one page and «١٠٠» on the next, and a time is never «10:00 ص» beside «١٠:٠٠ ص».
 */
export function arabicDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => ARABIC_INDIC_DIGITS[Number(d)]);
}

/** A price the place set, written one way wherever it appears: «١٠٠ جنيه». */
export function formatPrice(price: number | string | null | undefined, currency: string | null | undefined): string {
  if (price === null || price === undefined || price === '') return 'السعر مش مسجّل، اسأل المكان.';
  const value = typeof price === 'number' ? price : Number(price);
  if (!Number.isFinite(value)) return 'السعر مش مسجّل، اسأل المكان.';
  const rounded = Math.round(value * 100) / 100;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
  return `${arabicDigits(text)} ${currencyAr(currency)}`;
}

/**
 * The one sentence a patient reads where a service's price is not confirmed by the place. It says the same thing in
 * the same words on the place page, the clinic page, the service page, the booking page and the booking-tracking
 * page: four ways of saying "we are not sure" is how a patient stops trusting any of them.
 */
export const PRICE_UNVERIFIED_AR = 'السعر لسه مش مؤكد. اسأل المكان قبل ما تروح.';

/** The short tag a staff screen puts beside a number the clinic has not confirmed yet. */
export const PRICE_UNVERIFIED_TAG_AR = 'لسه مش مؤكد';

/**
 * What a bookable service's price reads as. The clinic's own price for its service is the only source: the number
 * appears once the clinic has confirmed it, and until then the patient reads the one unconfirmed sentence.
 */
export function servicePrice(
  price: number | string | null | undefined,
  currency: string | null | undefined,
  verified: boolean | null | undefined,
): string {
  if (!verified) return PRICE_UNVERIFIED_AR;
  if (price === null || price === undefined || price === '') return PRICE_UNVERIFIED_AR;
  const value = typeof price === 'number' ? price : Number(price);
  if (!Number.isFinite(value)) return PRICE_UNVERIFIED_AR;
  return formatPrice(value, currency);
}

/** Items grouped the way the place filed them; items with no group come last under a plain heading. */
export function groupItems<T extends { categoryAr: string | null }>(items: T[]): { category: string | null; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key = item.categoryAr?.trim() || '';
    groups.set(key, [...(groups.get(key) ?? []), item]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a === '' ? 1 : b === '' ? -1 : a.localeCompare(b, 'ar')))
    .map(([category, rows]) => ({ category: category === '' ? null : category, items: rows }));
}

const dayMonth = new Intl.DateTimeFormat('ar-EG', { day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' });
/** A date-only string from the API, read at noon so the Cairo day never slips by one. */
function readDay(ymd: string): Date {
  return new Date(`${ymd}T12:00:00Z`);
}

/** "من 1 ديسمبر لحد 12 ديسمبر" / "لحد 12 ديسمبر" / "من 1 ديسمبر" / "" when the offer has no dates. */
export function offerValidity(offer: { startsOn: string | null; endsOn: string | null }): string {
  const from = offer.startsOn ? dayMonth.format(readDay(offer.startsOn)) : '';
  const to = offer.endsOn ? dayMonth.format(readDay(offer.endsOn)) : '';
  if (from && to) return `من ${from} لحد ${to}`;
  if (to) return `لحد ${to}`;
  if (from) return `من ${from}`;
  return '';
}

/**
 * PAUSED is a facility the platform suspended: its page still works and its services and prices are still shown, but it
 * is not taking bookings. The place is a real clinic in Mutubas and hiding it would lose a patient a place that exists;
 * closing the booking is the part a suspension actually means.
 */
export type BookingState = 'BOOKABLE' | 'REQUEST' | 'CONTACT_ONLY' | 'NO_SLOTS' | 'PAUSED';

export type BookableService = {
  bookingMode: string;
  bookingState?: string | null;
  nextSlotAt?: string | null;
  slots?: unknown[] | null;
};

const STATES: BookingState[] = ['BOOKABLE', 'REQUEST', 'CONTACT_ONLY', 'NO_SLOTS', 'PAUSED'];

/**
 * What the patient can do with this service. The API sends `bookingState`; a page that only has the mode and the
 * nearest slot works it out the same way, so a DIRECT service with no slot can never look bookable.
 */
export function bookingState(service: BookableService): BookingState {
  if (service.bookingState && (STATES as string[]).includes(service.bookingState)) return service.bookingState as BookingState;
  if (service.bookingMode === 'CONTACT_ONLY') return 'CONTACT_ONLY';
  if (service.bookingMode === 'REQUEST') return 'REQUEST';
  const hasSlot = Boolean(service.nextSlotAt) || (service.slots?.length ?? 0) > 0;
  return hasSlot ? 'BOOKABLE' : 'NO_SLOTS';
}

/**
 * The hours a patient should see. The published schedule rules win, because those are the hours the booking
 * screen actually generates appointments from; the hours the place typed in are the fallback.
 */
export function hoursToShow(
  published: HourRow[] | null | undefined,
  profile: HourRow[] | null | undefined,
): { rows: HourRow[]; source: 'published' | 'profile' | 'none' } {
  if (published && published.length) return { rows: published, source: 'published' };
  if (profile && profile.length) return { rows: profile, source: 'profile' };
  return { rows: [], source: 'none' };
}
