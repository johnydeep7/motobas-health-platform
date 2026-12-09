// Helpers for the facility page: how a place's type shapes its page, and how its prices, catalogue and
// offers read to a patient. Everything here works from data the facility itself gave us.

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

/** Same mapping the API uses: the page leads with whatever this kind of place actually offers. */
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

/** The heading over the facility's own catalogue, in the words that fit the place. */
export function catalogHeading(shape: FacilityShape): { title: string; hint: string } {
  switch (shape) {
    case 'PRODUCTS': return { title: 'المنتجات والأسعار', hint: 'المنتجات اللي المكان بيوفرها، والسعر لو مسجّل.' };
    case 'DEPARTMENTS': return { title: 'الأقسام والخدمات', hint: 'الأقسام اللي موجودة في المكان والخدمات اللي بتتقدم فيها.' };
    case 'TESTS': return { title: 'خدمات إضافية', hint: 'خدمات تانية بيقدمها المكان غير الحجز.' };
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

/** A price the facility confirmed, or an honest sentence when it has not. */
export function formatPrice(price: number | string | null | undefined, currency: string | null | undefined): string {
  if (price === null || price === undefined || price === '') return 'السعر مش مسجّل، اسأل المكان.';
  const value = typeof price === 'number' ? price : Number(price);
  if (!Number.isFinite(value)) return 'السعر مش مسجّل، اسأل المكان.';
  const rounded = Math.round(value * 100) / 100;
  const text = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2);
  return `${text} ${currency === 'EGP' || !currency ? 'جنيه' : currency}`;
}

/** Items grouped the way the facility filed them; items with no group come last under a plain heading. */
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

/** What a patient can do with a service, as the API reports it. */
export type BookingState = 'BOOKABLE' | 'REQUEST' | 'CONTACT_ONLY' | 'NO_SLOTS';

export type BookableService = {
  bookingMode: string;
  bookingState?: string | null;
  nextSlotAt?: string | null;
  slots?: unknown[] | null;
};

const STATES: BookingState[] = ['BOOKABLE', 'REQUEST', 'CONTACT_ONLY', 'NO_SLOTS'];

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
 * The button and the sentence for each state. A booking link exists only where the API would accept the booking:
 * a direct booking needs an open slot, and a contact-only service is a phone call.
 */
export function bookingCta(state: BookingState, serviceId: string): { label: string; href: string | null; note: string } {
  switch (state) {
    case 'BOOKABLE':
      return { label: 'احجز', href: `/book?service=${serviceId}&mode=DIRECT`, note: 'اختار الميعاد المتاح وهيتأكد على طول.' };
    case 'REQUEST':
      return { label: 'اطلب حجز', href: `/book?service=${serviceId}&mode=REQUEST`, note: 'طلب حجز: اختار اليوم، والمكان هيتواصل معاك يأكد الميعاد.' };
    case 'CONTACT_ONLY':
      return { label: 'كلم المكان', href: null, note: 'الخدمة دي بتتم بالتواصل مع المكان، مفيش حجز أونلاين.' };
    default:
      return { label: 'كلم المكان', href: null, note: 'الحجز بمواعيد مش متاح دلوقتي. كلم المكان تحجز.' };
  }
}

/** What the staff panel calls the place, so a laboratory is not sent looking for a clinic's screens. */
export function facilityWord(type: string | null | undefined): string {
  switch (type) {
    case 'LABORATORY': return 'المعمل';
    case 'RADIOLOGY': return 'مركز الأشعة';
    case 'PHARMACY': return 'الصيدلية';
    case 'OPTICS':
    case 'MEDICAL_SUPPLIES': return 'المحل';
    case 'HOSPITAL': return 'المستشفى';
    case 'MEDICAL_COMPLEX': return 'المجمع';
    default: return 'العيادة';
  }
}

/**
 * The hours a patient should see. The published schedule rules win, because those are the hours the booking
 * screen actually generates appointments from; the free-text hours are the fallback for places with no schedule.
 */
export function hoursToShow(
  published: HourRow[] | null | undefined,
  profile: HourRow[] | null | undefined,
): { rows: HourRow[]; source: 'published' | 'profile' | 'none' } {
  if (published && published.length) return { rows: published, source: 'published' };
  if (profile && profile.length) return { rows: profile, source: 'profile' };
  return { rows: [], source: 'none' };
}

/** The weekday today, in Cairo, as the clinic counts it (0 = Sunday). */
export function cairoWeekdayToday(now: Date = new Date()): number {
  const short = new Intl.DateTimeFormat('en-US', { timeZone: 'Africa/Cairo', weekday: 'short' }).format(now);
  return ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(short);
}
