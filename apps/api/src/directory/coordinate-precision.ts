/**
 * How good a place's coordinate is, read from the record itself.
 *
 * The precision was recorded in each listing's notes when the coordinates were filled - «إحداثيات تقريبية: منتصف قرية
 * الروس…» for a village centre, a street midpoint or a landmark, and a Maps listing link for a real point. A patient
 * acts on this: a pin on the village centre must not look like a pin on the clinic's door. It is read here, once, on
 * the server, and travels to the page and the map as a field, so nothing downstream has to parse notes or guess.
 */
export type CoordinatePrecision = 'exact' | 'approximate' | 'unknown';

export type CoordinateReading = {
  precision: CoordinatePrecision;
  /** What the approximate point actually is, in Arabic, for the patient; null when the point is exact or unknown. */
  basisAr: string | null;
};

/** The words the fill used. Kept in one place so a new note phrasing is a change here and nowhere else. */
const APPROXIMATE = /تقريب/;
const BASIS: Array<[RegExp, string]> = [
  [/منتصف قرية|مركز ال?قرية/, 'مركز القرية'],
  [/منتصف شارع|منتصف الشارع/, 'منتصف الشارع'],
  [/معلم|علامة مميزة|لاند?مارك/, 'علامة مميزة قريبة'],
];
const EXACT = /Maps coordinates|خرائط جوجل|Google Maps listing/i;

export function readCoordinatePrecision(notes: string | null | undefined): CoordinateReading {
  const text = (notes ?? '').trim();
  if (!text) return { precision: 'unknown', basisAr: null };
  if (APPROXIMATE.test(text)) {
    const basis = BASIS.find(([re]) => re.test(text));
    return { precision: 'approximate', basisAr: basis ? basis[1] : 'موقع تقريبي' };
  }
  if (EXACT.test(text)) return { precision: 'exact', basisAr: null };
  return { precision: 'unknown', basisAr: null };
}
