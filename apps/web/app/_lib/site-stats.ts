import { cache } from 'react';
import { apiBase } from './api-base';
import type { SeoPlace } from './seo';

/**
 * The numbers the about page shows. They are counted from the live directory at request time, never written into the
 * page: a number typed by hand goes stale the first day a place is added, and then the site is telling the public
 * something that is no longer true.
 *
 * When the API cannot be reached the count is `null` and the page leaves the number out instead of showing a zero or
 * an old figure.
 */
export type SiteStats = {
  places: number;
  /** Facilities with a page of their own on the platform: clinics, labs, pharmacies, imaging centres. */
  clinics: number;
  specialties: number;
  /** Villages and towns the directory actually has a place in. */
  villages: number;
};

type ListingsPayload = { bySpecialty?: Record<string, SeoPlace[]> };
type PlacesPayload = { items?: Array<{ id: string }> };

async function read<T>(path: string): Promise<T | null> {
  try {
    // An hour is short enough that a place added today shows today, and long enough that the free instance answers
    // the page from cache instead of asking the API on every visit.
    const response = await fetch(`${apiBase}${path}`, { next: { revalidate: 3600 } });
    if (!response.ok) return null;
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

export const getSiteStats = cache(async (): Promise<SiteStats | null> => {
  const [listings, facilities] = await Promise.all([
    read<ListingsPayload>('/directory/listings'),
    read<PlacesPayload>('/directory/places'),
  ]);
  if (!listings?.bySpecialty) return null;
  const places = Object.values(listings.bySpecialty).flat();
  const villages = new Set(places.map((p) => p.villageNameAr).filter(Boolean));
  return {
    places: places.length,
    clinics: facilities?.items?.length ?? 0,
    specialties: Object.keys(listings.bySpecialty).length,
    villages: villages.size,
  };
});
