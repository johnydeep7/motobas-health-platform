import { cache } from 'react';
import { apiBase } from './api-base';
import { SITE_SETTINGS_TAG } from './site-settings-tag';

/**
 * The site's colours and logo, as he set them in «تحكم الموقع».
 *
 * They arrive as CSS custom properties on every page, which is why nothing else has to know they changed: a button
 * still reads `--c-brand-700`, and that variable is his colour. The values below are the ones the site draws with when
 * he has never saved anything, so a fresh database, a rollback or an unreachable API render the same site as today.
 */
export type SiteAppearance = {
  brandColor: string;
  brandDarkColor: string;
  accentColor: string;
  pageColor: string;
  bandColor: string;
  gradientStart: string;
  gradientEnd: string;
  logoUrl: string | null;
};

export const DEFAULT_APPEARANCE: SiteAppearance = {
  brandColor: '#0F6B66',
  brandDarkColor: '#073B38',
  accentColor: '#F2A93B',
  pageColor: '#FAF7F2',
  bandColor: '#F1E9DE',
  gradientStart: '#073B38',
  gradientEnd: '#0F6B66',
  logoUrl: null,
};

const HEX = /^#?[0-9a-fA-F]{6}$/;
const colour = (value: unknown, fallback: string) =>
  (typeof value === 'string' && HEX.test(value.trim()) ? `#${value.trim().replace('#', '').toUpperCase()}` : fallback);

export const getSiteAppearance = cache(async (): Promise<SiteAppearance> => {
  try {
    const response = await fetch(`${apiBase}/public/site-appearance`, { next: { revalidate: 60, tags: [SITE_SETTINGS_TAG] } });
    if (!response.ok) return DEFAULT_APPEARANCE;
    const data = (await response.json()) as Partial<SiteAppearance>;
    return {
      brandColor: colour(data.brandColor, DEFAULT_APPEARANCE.brandColor),
      brandDarkColor: colour(data.brandDarkColor, DEFAULT_APPEARANCE.brandDarkColor),
      accentColor: colour(data.accentColor, DEFAULT_APPEARANCE.accentColor),
      pageColor: colour(data.pageColor, DEFAULT_APPEARANCE.pageColor),
      bandColor: colour(data.bandColor, DEFAULT_APPEARANCE.bandColor),
      gradientStart: colour(data.gradientStart, DEFAULT_APPEARANCE.gradientStart),
      gradientEnd: colour(data.gradientEnd, DEFAULT_APPEARANCE.gradientEnd),
      logoUrl: typeof data.logoUrl === 'string' && /^https:\/\//i.test(data.logoUrl) ? data.logoUrl : null,
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
});

/**
 * The variables his colours replace, written once for the whole document.
 *
 * Only the tokens a colour choice owns are touched: the shades in between are mixed from his two colours so a single
 * pick moves the hover state, the soft chip and the gradient's middle with it instead of leaving them behind at the old
 * hue. The text colours are not here on purpose: they are the ones every choice is measured against.
 */
export function appearanceCss(a: SiteAppearance): string {
  const mix = (percent: number, toward = 'white') => `color-mix(in srgb, var(--c-brand-700) ${percent}%, ${toward})`;
  return `:root{
  --c-brand-700:${a.brandColor};
  --c-brand-900:${a.brandDarkColor};
  --c-brand-600:${mix(85)};
  --c-brand-100:${mix(25)};
  --c-brand-50:${mix(12)};
  --c-accent:${a.accentColor};
  --c-accent-soft:color-mix(in srgb, ${a.accentColor} 18%, white);
  --c-page:${a.pageColor};
  --c-band:${a.bandColor};
  --c-surface-2:color-mix(in srgb, ${a.pageColor} 55%, white);
  --c-grad:linear-gradient(135deg,${a.gradientStart} 0%,color-mix(in srgb, ${a.gradientStart} 45%, ${a.gradientEnd}) 55%,${a.gradientEnd} 100%);
}`;
}
