/** How each kind of place is named to a patient, and one tap to its location. Shared by the search results,
 *  the directory and the place page so the same place never carries two different labels. */

export const KIND_AR: Record<string, string> = {
  DOCTOR: 'طبيب', CLINIC: 'عيادة', PHARMACY: 'صيدلية', LAB: 'معمل تحاليل',
  RADIOLOGY: 'مركز أشعة', HOSPITAL: 'مستشفى', FAMILY_HEALTH_UNIT: 'وحدة صحية', OPTICS: 'نظارات وبصريات', MEDICAL_SUPPLIES: 'مستلزمات طبية',
};

/** A maps search built from the place name and village, so the visitor can get directions in one tap. */
export const placeMapsHref = (name: string, village: string) =>
  'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(`${name} ${village} مطوبس`);

/** What «مفتوح دلوقتي» says on a card, or null when nobody published the place's hours. */
export function openNowLabel(state: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null | undefined): { text: string; tone: 'open' | 'closed' | 'unknown' } | null {
  if (state === 'OPEN') return { text: 'مفتوح دلوقتي', tone: 'open' };
  if (state === 'CLOSED') return { text: 'مقفول دلوقتي', tone: 'closed' };
  if (state === 'UNKNOWN') return { text: 'المواعيد مش معروفة النهاردة', tone: 'unknown' };
  return null;
}
