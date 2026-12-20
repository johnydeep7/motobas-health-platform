import { apiBase } from './api-base';

/** One ad a public page may draw in a fixed space. The API only sends one when the owner's switch is on. */
export type PublicAd = {
  id: string;
  placement: string;
  titleAr: string;
  linkUrl: string;
  imageUrl: string;
  width: number;
  height: number;
  smallUrl: string | null;
  smallWidth: number | null;
  smallHeight: number | null;
};

/**
 * The spaces a public page can ask for. HOME_CHIPS_BANNER is the block under the quick words at the top of the home page.
 */
export type AdPlacement = 'SEARCH_TOP' | 'HOME_BANNER' | 'HOME_CHIPS_BANNER';

/**
 * The ad for one space today, or null. The API decides: its switch is on, the ad is on, and today is inside its dates.
 * A failed read is null, so a broken ad can never break a page.
 */
export async function getAd(placement: AdPlacement): Promise<PublicAd | null> {
  try {
    const response = await fetch(`${apiBase}/public/ads?placement=${placement}`, { cache: 'no-store' });
    if (!response.ok) return null;
    const data = (await response.json()) as { items?: PublicAd[] };
    return data.items?.[0] ?? null;
  } catch {
    return null;
  }
}
