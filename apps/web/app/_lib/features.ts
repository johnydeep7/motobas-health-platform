import { apiBase } from './api-base';

/**
 * The switches the owner flips in his admin panel. Everything this release added reads them before it draws anything,
 * and every one of them starts off: with the switches off the public pages are exactly what they were.
 *
 * Read on the server for each request (the pages that use them are already rendered per request), and a failed read
 * is treated as "all off" rather than as "all on", so an API hiccup can never make the site suddenly grow banners.
 */
export type FeatureSwitches = {
  FACILITY_CARD: boolean;
  FACILITY_CARD_PHOTO: boolean;
  ADS_SEARCH_TOP: boolean;
  ADS_HOME_BANNER: boolean;
  ADS_HOME_CHIPS_BANNER: boolean;
  FEATURED_PLACEMENT: boolean;
  SPECIALTY_BROWSE: boolean;
  DIRECTORY_FILTER_DAY: boolean;
  DIRECTORY_BOOK_SHEET: boolean;
  DIRECTORY_MAP: boolean;
};

export const FEATURES_OFF: FeatureSwitches = {
  FACILITY_CARD: false,
  FACILITY_CARD_PHOTO: false,
  ADS_SEARCH_TOP: false,
  ADS_HOME_BANNER: false,
  ADS_HOME_CHIPS_BANNER: false,
  FEATURED_PLACEMENT: false,
  SPECIALTY_BROWSE: false,
  DIRECTORY_FILTER_DAY: false,
  DIRECTORY_BOOK_SHEET: false,
  DIRECTORY_MAP: false,
};

export const FEATURE_KEYS = Object.keys(FEATURES_OFF) as (keyof FeatureSwitches)[];

export async function getFeatures(): Promise<FeatureSwitches> {
  try {
    const response = await fetch(`${apiBase}/public/features`, { cache: 'no-store' });
    if (!response.ok) return FEATURES_OFF;
    const data = (await response.json()) as { switches?: Record<string, unknown> };
    const switches = { ...FEATURES_OFF };
    for (const key of FEATURE_KEYS) switches[key] = data.switches?.[key] === true;
    return switches;
  } catch {
    return FEATURES_OFF;
  }
}
