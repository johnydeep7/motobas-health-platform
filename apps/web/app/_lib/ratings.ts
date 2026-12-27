/**
 * The five point scale, and how a rating is drawn.
 *
 * «٥» in Arabic-Indic digits is a circle, which reads as a zero at a glance on a big tile or a muted line. So the value
 * stays in digits and the scale is always spelled: «من خمس», «من خمس نجوم». A filled star row sits beside the figure
 * wherever there is room, so the number is never the only thing carrying it.
 */
export const RATING_SCALE = 'خمس';

/** Five stars, filled to the rating and hollow after it. Rounded: a rating is shown in whole stars. */
export const stars = (n: number) => '★'.repeat(Math.max(0, Math.min(5, n))) + '☆'.repeat(Math.max(0, 5 - n));

/**
 * A rating average as the figure on its card. Western digits, for the same reason as `figure`: «٥» is a circle, and a
 * tile that showed it was read back as "the average shows zero". The scale stays spelled beside it: «من خمس نجوم».
 */
export function ratingFigure(average: number | null): string {
  if (average === null || Number.isNaN(average)) return '—';
  return String(Math.round(average * 10) / 10);
}
