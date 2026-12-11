/**
 * Folding Arabic text so a patient's spelling still finds what the directory holds.
 *
 * A visitor types «اسنان» or «أسنان», «صيدليه» or «صيدلية», «معامل» or «معمل». The directory stores one spelling
 * of each. Folding drops the differences that carry no meaning here (hamza forms, ta marbuta, ya/alef maqsura,
 * diacritics, tatweel, Arabic-Indic digits) so both spellings reach the same place, and a trailing plural suffix
 * is dropped so «صيدليات» still finds «صيدلية».
 */

const DIACRITICS = /[\u064B-\u065F\u0670\u0640]/g;
const ARABIC_INDIC = /[\u0660-\u0669]/g;
const EXTENDED_ARABIC_INDIC = /[\u06F0-\u06F9]/g;
/** Suffixes that turn one word into another form of itself: صيدلية/صيدليات, معمل/معامل is a stem change instead. */
const PLURAL_SUFFIX = /(ات|ون|ين|ان|يه|ه|ي)$/;

/** Lower case, no diacritics, one spelling of alef/ya/ta-marbuta, Latin digits, single spaces. */
export function foldArabic(value: string): string {
  return value
    .toLowerCase()
    .replace(DIACRITICS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(ARABIC_INDIC, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(EXTENDED_ARABIC_INDIC, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

/** The word without its plural/relative suffix, when what is left is still long enough to mean something. */
function stem(word: string): string {
  const short = word.replace(PLURAL_SUFFIX, '');
  return short.length >= 3 ? short : word;
}

/**
 * Every word of the query has to appear in the haystack, and a word may match as a prefix of what is stored,
 * so «معمل» finds «معامل التحاليل» only when the fold makes them share a stem. Nothing is scored or ranked:
 * the directory is small and a place either matches what the visitor typed or it does not.
 */
export function matchesArabicQuery(haystack: string, query: string): boolean {
  const hay = foldArabic(haystack);
  const words = foldArabic(query).split(' ').filter(Boolean);
  if (!words.length) return true;
  return words.every((word) => hay.includes(word) || hay.includes(stem(word)));
}

/**
 * Which field the query hit, best first: 0 the place's own name, 1 its specialty, 2 the kind of place (so «صيدلية»
 * ranks a pharmacy above a clinic that mentions one), 3 its village, 4 its address. Null when it does not hit at all.
 *
 * The order matters to a patient: «صيدلية» used to return a dentist first because his address says «أمام صيدلية»,
 * which is true but useless. The place's own identity comes before where it happens to sit.
 */
export type RankFields = {
  name?: string | null; specialty?: string | null; kind?: string | null; village?: string | null; address?: string | null;
};

export function matchRank(fields: RankFields, query: string): number | null {
  const q = (query ?? '').trim();
  if (!q) return null;
  if (fields.name && matchesArabicQuery(fields.name, q)) return 0;
  if (fields.specialty && matchesArabicQuery(fields.specialty, q)) return 1;
  if (fields.kind && matchesArabicQuery(fields.kind, q)) return 2;
  if (fields.village && matchesArabicQuery(fields.village, q)) return 3;
  if (fields.address && matchesArabicQuery(fields.address, q)) return 4;
  return null;
}
