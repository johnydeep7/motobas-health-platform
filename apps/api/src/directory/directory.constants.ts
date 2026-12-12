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
/** What a place's card can say beyond its name and area, once the owner has turned the cards on. */
export type PlaceCardExtras = {
  photoUrl: string | null;
  photoThumbUrl: string | null;
  nextSlotAt: string | null;
  bookingServiceId: string | null;
  bookingMode: string | null;
  /** Up to three real open times on the card itself, each with the service a tap should book. */
  nextSlots: { startsAt: Date; serviceId: string }[];
};
/** A place with nothing to add: no photo and nothing bookable. The card renders exactly its name, kind and area. */
export const NO_CARD: PlaceCardExtras = { photoUrl: null, photoThumbUrl: null, nextSlotAt: null, bookingServiceId: null, bookingMode: null, nextSlots: [] };
