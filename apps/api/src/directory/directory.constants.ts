/** The words a patient types for a kind of place, so «صيدلية» and «معمل» find the places themselves and not only
 *  the bookable services of a clinic. Display labels live in the web app; these are for matching only. */
export const KIND_SEARCH_LABEL: Record<string, string> = {
  DOCTOR: 'طبيب دكتور عيادة',
  CLINIC: 'عيادة مركز طبي',
  PHARMACY: 'صيدلية صيدليات',
  LAB: 'معمل معامل تحاليل مختبر',
  RADIOLOGY: 'أشعة مركز أشعة',
  HOSPITAL: 'مستشفى',
  FAMILY_HEALTH_UNIT: 'وحدة صحية طب الأسرة',
  OPTICS: 'نظارات بصريات',
  MEDICAL_SUPPLIES: 'مستلزمات طبية',
};
/** The day a time falls on in Cairo's clock, as yyyy-mm-dd: the unit a patient picks a day in. */
export const cairoDayKey = (d: Date): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);

/** One open time a patient can act on, with the few words the card's sheet says before it confirms. */
export type CardSlot = {
  /** The slot's own id, so a tap lands on that exact time rather than on the service's first free one. */
  id: string;
  startsAt: Date;
  serviceId: string;
  serviceNameAr: string;
  /** The clinic's price, and only while the clinic's price has been verified: an unverified price is not a promise. */
  price: number | null;
  currency: string;
};

/** What a place's card can say beyond its name and area, once the owner has turned the cards on. */
export type PlaceCardExtras = {
  photoUrl: string | null;
  photoThumbUrl: string | null;
  nextSlotAt: string | null;
  bookingServiceId: string | null;
  bookingMode: string | null;
  /** Up to three real open times on the card itself, each with the service a tap should book. */
  nextSlots: CardSlot[];
  /** The nearest open time of any kind, with its service, so the card's sheet can open on «أقرب موعد» too. */
  nearestSlot: (CardSlot & { mode: string }) | null;
  /** The days, in Cairo's clock, this place has an open time on: what the directory's day filter counts. */
  openDays: string[];
};
/** A place with nothing to add: no photo and nothing bookable. The card renders exactly its name, kind and area. */
export const NO_CARD: PlaceCardExtras = {
  photoUrl: null,
  photoThumbUrl: null,
  nextSlotAt: null,
  bookingServiceId: null,
  bookingMode: null,
  nextSlots: [],
  nearestSlot: null,
  openDays: [],
};
