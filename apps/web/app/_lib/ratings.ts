/**
 * The five point scale, and how a rating is drawn.
 *
 * «٥» in Arabic-Indic digits is a circle, which reads as a zero at a glance on a big tile or a muted line. So the value
 * stays in digits and the scale is always spelled: «من خمس», «من خمس نجوم». A filled star row sits beside the figure
 * wherever there is room, so the number is never the only thing carrying it.
 */
import { arabicDigits } from './digits';

export const RATING_SCALE = 'خمس';

/** Five stars, filled to the rating and hollow after it. Rounded: a rating is shown in whole stars. */
export const stars = (n: number) => '★'.repeat(Math.max(0, Math.min(5, n))) + '☆'.repeat(Math.max(0, 5 - n));

const RATING_WORD = ['', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة'];

/**
 * The average as the reader reads it: a word for a whole or a half rating, digits for anything else.
 *
 * Spelling the scale was not enough. A tile that showed «٥» and «من خمس نجوم» still came back from a walkthrough as
 * "the average shows zero", because the figure itself is a circle. «خمسة» cannot be misread, and a half rating reads
 * the way people say it. An average that is neither stays in digits, beside its stars and its scale.
 */
export function ratingWords(average: number | null): string {
  if (average === null || Number.isNaN(average)) return '—';
  // The API keeps one decimal; rounding again here keeps 4.3 from drifting into 4.5 through floating point.
  const value = Math.round(average * 10) / 10;
  const whole = Math.floor(value);
  const rest = Math.round((value - whole) * 10) / 10;
  if (rest === 0 && RATING_WORD[whole]) return RATING_WORD[whole];
  if (rest === 0.5 && RATING_WORD[whole]) return `${RATING_WORD[whole]} ونصف`;
  return arabicDigits(value);
}
