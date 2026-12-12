/**
 * Folding Arabic text so one spelling finds another.
 *
 * A visitor types «اسنان» or «أسنان», «صيدليه» or «صيدلية», «معامل» or «معمل». The directory stores one spelling of
 * each. Folding drops the differences that carry no meaning here: hamza forms, ta marbuta, ya/alef maqsura,
 * diacritics, tatweel, and (when asked) Arabic-Indic digits and punctuation.
 *
 * The API keeps its own copy of this function in apps/api/src/common/arabic.ts, because that package cannot import
 * this one without changing the API's build layout. The two must agree: the server decides what a search matches
 * and the client only hints at it.
 */

export type FoldOptions = {
  /** Fold ٠-٩ and ۰-۹ to Latin digits, so a price or a house number matches either way. */
  digits?: boolean;
  /** Replace punctuation with spaces, for text that is matched word by word rather than indexed. */
  punctuation?: boolean;
};

/** Lower case, one spelling of alef/ya/ta-marbuta, no diacritics, single spaces. */
export function foldArabic(value: string, options: FoldOptions = {}): string {
  let text = value
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
  if (options.digits) {
    text = text
      .replace(/[\u0660-\u0669]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
      .replace(/[\u06F0-\u06F9]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
  }
  if (options.punctuation) text = text.replace(/[^\p{L}\p{N}\s]/gu, ' ');
  return text.replace(/\s+/g, ' ').trim();
}

/** Suffixes that turn one word into another form of itself: صيدلية/صيدليات, معمل/معامل is a stem change instead. */
const PLURAL_SUFFIX = /(ات|ون|ين|ان|يه|ه|ي)$/;

/** The word without its plural or relative suffix, when what is left is still long enough to mean something. */
export function stemArabicWord(word: string): string {
  const short = word.replace(PLURAL_SUFFIX, '');
  return short.length >= 3 ? short : word;
}
