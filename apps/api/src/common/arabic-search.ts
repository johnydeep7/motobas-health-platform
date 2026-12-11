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
