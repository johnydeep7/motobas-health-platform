import { arabicDigits } from './digits';

/**
 * «الأقرب ليك»: how far a place is from where the visitor is standing.
 *
 * The browser's own location is free and needs no key, but it costs the visitor a permission prompt, so nothing here
 * asks for it: this file only does the arithmetic once a place has been picked and a location has been given.
 */

/** A place's own point, as the API hands it over: a missing coordinate is unknown, not zero. */
export type PlacePoint = { latitude?: number | null; longitude?: number | null };

/** The visitor's point, once they allowed it. */
export type VisitorPoint = { latitude: number; longitude: number };

const EARTH_RADIUS_M = 6_371_000;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;

/** The place's distance in metres, or null when the record has no usable coordinate. */
export function distanceMeters(from: VisitorPoint, place: PlacePoint): number | null {
  const lat = place.latitude;
  const lon = place.longitude;
  if (typeof lat !== 'number' || typeof lon !== 'number' || !Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  // A record that says 0,0 is a placeholder, not a place in the Gulf of Guinea.
  if (lat === 0 && lon === 0) return null;
  const dLat = toRadians(lat - from.latitude);
  const dLon = toRadians(lon - from.longitude);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(from.latitude)) * Math.cos(toRadians(lat)) * Math.sin(dLon / 2) ** 2;
  return Math.round(2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a))));
}

/** Metres under a kilometre, kilometres with one decimal above it, both in Arabic digits. */
export function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '';
  if (meters < 950) {
    // To the nearest 50 metres: a false precision of «٤٣٧ متر» reads like a promise the phone cannot keep.
    const rounded = Math.max(50, Math.round(meters / 50) * 50);
    return `${arabicDigits(rounded)} متر`;
  }
  const km = meters / 1000;
  const text = km < 10 ? km.toFixed(1) : String(Math.round(km));
  return `${arabicDigits(text.replace('.', '٫'))} كم`;
}

/**
 * The same places, nearest first. A place with no coordinate keeps its own order at the end rather than being
 * dropped or treated as far away by accident: it is unknown, and the card says nothing about it.
 */
export function sortByDistance<T extends PlacePoint>(places: T[], from: VisitorPoint): T[] {
  const withDistance = places.map((place, index) => ({ place, index, meters: distanceMeters(from, place) }));
  withDistance.sort((a, b) => {
    if (a.meters === null && b.meters === null) return a.index - b.index;
    if (a.meters === null) return 1;
    if (b.meters === null) return -1;
    return a.meters - b.meters || a.index - b.index;
  });
  return withDistance.map((row) => row.place);
}
