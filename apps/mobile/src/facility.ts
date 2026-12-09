// How a place's type shapes its page on the phone, and how its prices, catalogue and offers read to a patient.
// Same rules as the web page (apps/web/app/_lib/facility.ts), so the two never word the same place differently.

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

/** What a patient can do with a service. The same rule the web page and the API use. */
export type BookingState = 'BOOKABLE' | 'REQUEST' | 'CONTACT_ONLY' | 'NO_SLOTS';

export function bookingState(service: { bookingMode: string; bookingState?: string | null; nextSlotAt?: string | null; slots?: unknown[] | null }): BookingState {
  if (service.bookingState === 'BOOKABLE' || service.bookingState === 'REQUEST' || service.bookingState === 'CONTACT_ONLY' || service.bookingState === 'NO_SLOTS') return service.bookingState;
  if (service.bookingMode === 'CONTACT_ONLY') return 'CONTACT_ONLY';
  if (service.bookingMode === 'REQUEST') return 'REQUEST';
  const hasSlot = Boolean(service.nextSlotAt) || (service.slots?.length ?? 0) > 0;
  return hasSlot ? 'BOOKABLE' : 'NO_SLOTS';
}

/** The page leads with whatever this kind of place actually offers. */
export function facilityShape(type: string | null | undefined): FacilityShape {
  switch (type) {
    case 'LABORATORY':
    case 'RADIOLOGY': return 'TESTS';
    case 'PHARMACY':
    case 'OPTICS':
    case 'MEDICAL_SUPPLIES': return 'PRODUCTS';
    case 'HOSPITAL':
    case 'MEDICAL_COMPLEX': return 'DEPARTMENTS';
    default: return 'SERVICES';
  }
}

/** The heading over the place's own catalogue, in the words that fit it. */
export function catalogHeading(shape: FacilityShape): { title: string; hint: string } {
  switch (shape) {
    case 'PRODUCTS': return { title: 'المنتجات والأسعار', hint: 'المنتجات اللي المكان بيوفرها، والسعر لو مسجّل.' };
    case 'DEPARTMENTS': return { title: 'الأقسام والخدمات', hint: 'الأقسام اللي موجودة في المكان والخدمات اللي بتتقدم فيها.' };
    default: return { title: 'خدمات إضافية', hint: 'خدمات تانية بيقدمها المكان غير الحجز.' };
  }
}

/** The heading over the bookable services, which stay a clinic's main content. */
export function servicesHeading(shape: FacilityShape): { title: string; hint: string } {
  switch (shape) {
    case 'TESTS': return { title: 'التحاليل والأشعة والحجز', hint: 'اختار الخدمة وشوف أقرب ميعاد متاح.' };
    case 'PRODUCTS': return { title: 'خدمات بمواعيد', hint: 'لو المكان بيقدم خدمة بموعد، هتلاقيها هنا.' };
    default: return { title: 'الخدمات والحجز', hint: 'اختار الخدمة وشوف أقرب ميعاد متاح.' };
  }
}

/** A price the place confirmed, or an honest sentence when it has not. */
export function formatPrice(price: number | string | null | undefined, currency: string | null | undefined): string {
  if (price === null || price === undefined || price === '') return 'السعر مش مسجّل، اسأل المكان.';
  const value = typeof price === 'number' ? price : Number(price);
  if (!Number.isFinite(value)) return 'السعر مش مسجّل، اسأل المكان.';
  const rounded = Math.round(value * 100) / 100;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
  return `${text} ${currency === 'EGP' || !currency ? 'جنيه' : currency}`;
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
function readDay(ymd: string): Date { return new Date(`${ymd}T12:00:00Z`); }

/** "من 1 ديسمبر لحد 12 ديسمبر" / "لحد 12 ديسمبر" / "من 1 ديسمبر" / "" when the offer has no dates. */
export function offerValidity(offer: { startsOn: string | null; endsOn: string | null }): string {
  const from = offer.startsOn ? dayMonth.format(readDay(offer.startsOn)) : '';
  const to = offer.endsOn ? dayMonth.format(readDay(offer.endsOn)) : '';
  if (from && to) return `من ${from} لحد ${to}`;
  if (to) return `لحد ${to}`;
  if (from) return `من ${from}`;
  return '';
}

export type HourRow = { weekday: number; opensAt: string; closesAt: string };

/**
 * The hours a patient should see. The published schedule rules win, because those are the hours the booking
 * screen actually generates appointments from; the hours the clinic typed in are the fallback.
 */
export function hoursToShow(
  published: HourRow[] | null | undefined,
  profile: HourRow[] | null | undefined,
): { rows: HourRow[]; source: 'published' | 'profile' | 'none' } {
  if (published && published.length) return { rows: published, source: 'published' };
  if (profile && profile.length) return { rows: profile, source: 'profile' };
  return { rows: [], source: 'none' };
}

export const WEEKDAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
/** The weekday today, in Cairo, as the clinic counts it (0 = Sunday). */
export const cairoWeekdayToday = () => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', weekday: 'short' }).format(new Date()));
/** "9:00 ص إلى 5:00 م" for one opening block, in the words people use. */
export const blockLabel = (h: { opensAt: string; closesAt: string }) => `${clock(h.opensAt)} إلى ${clock(h.closesAt)}`;
export const clock = (hhmm: string) => { const [h, m] = hhmm.split(':').map(Number); if (!Number.isFinite(h)) return hhmm; const sfx = h < 12 ? 'ص' : 'م'; return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${sfx}`; };
