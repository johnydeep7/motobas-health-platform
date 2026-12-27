/** Arabic-Indic (٠-٩) and Extended Arabic-Indic (۰-۹) digits to ASCII, so a phone typed in Arabic numerals is accepted. */
const ARABIC_INDIC = /[\u0660-\u0669]/g;
const EXTENDED_ARABIC_INDIC = /[\u06F0-\u06F9]/g;

export function normalizeDigits(value: string): string {
  return value
    .replace(ARABIC_INDIC, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(EXTENDED_ARABIC_INDIC, (d) => String(d.charCodeAt(0) - 0x06f0));
}

/** Digits normalized and separators removed: what the API stores and what the phone pattern checks. */
export function normalizePhone(value: string): string {
  return normalizeDigits(value).replace(/[\s()\-]/g, '');
}

const ASCII_TO_ARABIC_INDIC = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];

/** What the reader sees: every digit in Arabic-Indic (٠-٩), so a count never comes out Latin in an Arabic sentence. */
export function arabicDigits(value: string | number): string {
  return String(value).replace(/\d/g, (d) => ASCII_TO_ARABIC_INDIC[Number(d)]);
}

/**
 * A figure standing on its own: a stat card, a counter, a badge, a rating.
 *
 * Arabic-Indic «٥» is a circle and «٠» is a dot, so at display size a five reads as a zero and a zero reads as an empty
 * tile — a five star average came back from a walkthrough as "the average shows 0". A figure that has to be scanned and
 * compared is written in Western digits, the way the site already writes prices («249 جنيه في الشهر»); prose and labels
 * keep Arabic-Indic, so one screen never mixes two systems inside the same class of number.
 */
export function figure(value: string | number): string {
  return String(value);
}

const pad2 = (n: string) => n.padStart(2, '0');

/** A Cairo calendar day (yyyy-mm-dd) as dd/mm/yyyy in Arabic-Indic digits. No right-to-left marks, so the slashes stay readable at 14px. */
export function arabicDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  if (!y || !m || !d) return iso;
  return arabicDigits(`${pad2(d)}/${pad2(m)}/${y}`);
}

/** A timestamp as dd/mm/yyyy · h:mm ص/م in Arabic-Indic digits, in Cairo time. */
export function arabicDateTime(iso: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const suffix = get('dayPeriod').toLowerCase().startsWith('p') ? 'م' : 'ص';
  return `${arabicDigits(`${get('day')}/${get('month')}/${get('year')}`)} · ${arabicDigits(`${get('hour')}:${get('minute')}`)} ${suffix}`;
}
