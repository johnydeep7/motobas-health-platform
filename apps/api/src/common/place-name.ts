/**
 * Place names are shown to patients as filter chips, so a stored name has to be something a person can read.
 * The directory import once produced rows like "V-am7b78d7aa", "ق03e6ce", "مطوبس39f1ac" or a bare "ق"/"م",
 * which reached the public filters. Every write and every public read goes through this guard.
 */

/** Any Arabic letter means the name is written in Arabic script rather than being a generated code. */
const ARABIC_LETTER = /[\u0621-\u064A]/;

/** A run of hex characters is a generated id, never part of a real place name. */
const HEX_RUN = /[0-9a-f]{5,}/i;

/** Generated prefixes used by the directory import for unknown governorate/district/village rows. */
const CODE_PREFIX = /^[VDG]-/i;

/** A name that announces itself as test data ("قرية الاختبار", "TEST village") must not reach a patient either. */
const TEST_MARKER = /اختبار|تجربة|\btest\b/i;

export function isReadablePlaceName(name: string | null | undefined): boolean {
  if (!name) return false;
  const trimmed = name.trim();
  if (trimmed.length < 3) return false;
  if (!ARABIC_LETTER.test(trimmed)) return false;
  if (HEX_RUN.test(trimmed)) return false;
  if (CODE_PREFIX.test(trimmed)) return false;
  if (TEST_MARKER.test(trimmed)) return false;
  return true;
}

/** The message every write path returns, so a bad name is refused before it can be stored. */
export const PLACE_NAME_ERROR = 'اكتب اسم مكان مقروء: حروف عربية، بدون أكواد أو حروف مفردة';
