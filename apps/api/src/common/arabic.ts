/**
 * Folding Arabic text so a patient's spelling still finds what the directory holds.
 *
 * This is the server's copy of packages/contracts/src/arabic.ts. The API cannot import that package without
 * changing its build layout (tsc would emit files from outside apps/api into dist), so the two files exist and
 * must agree: the server decides what a search matches.
 */
export type FoldOptions = {
  /** Fold ٠-٩ and ۰-۹ to Latin digits. */
  digits?: boolean;
  /** Replace punctuation with spaces, for text matched word by word. */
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

/** Suffixes that turn one word into another form of itself: صيدلية/صيدليات. */
const PLURAL_SUFFIX = /(ات|ون|ين|ان|يه|ه|ي)$/;

/** The word without its plural or relative suffix, when what is left is still long enough to mean something. */
export function stemArabicWord(word: string): string {
  const short = word.replace(PLURAL_SUFFIX, '');
  return short.length >= 3 ? short : word;
}
