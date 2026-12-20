/**
 * The measurement that keeps a colour he picks readable.
 *
 * WCAG 2.1 relative luminance and contrast ratio, the same arithmetic the stylesheet's comments were written with. It
 * is here so the panel can refuse a colour that would make white text unreadable on a button, instead of shipping it
 * and leaving the site to look broken. Nothing else decides a colour: he still chooses, this only says whether the
 * choice can be read.
 */
const channel = (value: number) => {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** '#0F6B66' → relative luminance. Anything that is not a six-digit hex is rejected by the DTO before this runs. */
export function luminance(hex: string): number {
  const value = hex.replace('#', '');
  const r = parseInt(value.slice(0, 2), 16);
  const g = parseInt(value.slice(2, 4), 16);
  const b = parseInt(value.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** The ratio between two colours, always the lighter over the darker, rounded to two decimals. */
export function contrastRatio(a: string, b: string): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return Math.round(((light + 0.05) / (dark + 0.05)) * 100) / 100;
}
