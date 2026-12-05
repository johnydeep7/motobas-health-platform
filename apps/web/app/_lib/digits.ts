/** Arabic-Indic (٠-٩) and Extended Arabic-Indic (۰-۹) digits to ASCII, so a phone typed in Arabic numerals is accepted. */
const ARABIC_INDIC = /[\u0660-\u0669]/g;
const EXTENDED_ARABIC_INDIC = /[\u06F0-\u06F9]/g;

export function normalizeDigits(value: string): string {
  return value
    .replace(ARABIC_INDIC, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(EXTENDED_ARABIC_INDIC, (d) => String(d.charCodeAt(0) - 0x06F0));
}

/** Digits normalized and separators removed: what the API stores and what the phone pattern checks. */
export function normalizePhone(value: string): string {
  return normalizeDigits(value).replace(/[\s()\-]/g, '');
}
