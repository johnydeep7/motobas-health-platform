/**
 * A rating average as the figure on its card.
 *
 * «٥» in Arabic-Indic is a circle, so a five star average written as a digit was read back from a walkthrough as a
 * zero. A figure that stands alone is Western digits, the same rule as the web app's `ratingFigure`; the scale stays
 * spelled beside it. Its own module with no React Native import, so the app's test run can cover it directly.
 */
export const ratingWords = (average: number | null): string => {
  if (average === null || Number.isNaN(average)) return '—';
  return String(Math.round(average * 10) / 10);
};
