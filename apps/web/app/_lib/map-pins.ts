import { arabicDigits } from './digits';
import { compareVillages } from './village-order';

/**
 * One place the map can draw: it carries a real coordinate, so it has somewhere to sit.
 */
export type MapPlace = { id: string; nameAr: string; kind: string; villageNameAr: string; latitude: number; longitude: number; coordinatePrecision?: 'exact' | 'approximate' | 'unknown'; coordinateBasisAr?: string | null };

/**
 * One pin on the map. A pin is a village, not a place: eighteen clinics in one village are one smudge of eighteen
 * labels if each place gets its own pin, and a smudge is not a map. The pin carries the village's name and how many
 * places sit in it, and where a village holds a single place the pin says which place - a count of one would hide the
 * only clinic there behind a number.
 */
export type MapPin = {
  /** The village the pin filters the list to; also what tells two pins apart. */
  villageNameAr: string;
  /** What the pin says: always the village and its count, the same shape on every pin, so no label can be long. */
  label: string;
  /** The place's own name where the village holds exactly one, kept for the tooltip and the accessible name. */
  placeName?: string;
  latitude: number;
  longitude: number;
  /** How many places the pin stands for. */
  count: number;
  /** How many of them sit on an approximate point rather than a real one, and what that point is. */
  approximateCount: number;
  approximateBasisAr: string | null;
};

/**
 * Groups the drawable places by village and puts one pin at the middle of each village's places. Sorted by count so the
 * busiest village is first, which is also the order the pins are drawn in.
 */
export function groupPins(places: MapPlace[]): MapPin[] {
  const groups = new Map<string, MapPlace[]>();
  for (const place of places) {
    const key = place.villageNameAr.trim();
    if (!key) continue;
    const list = groups.get(key) ?? [];
    list.push(place);
    groups.set(key, list);
  }
  const pins: MapPin[] = [];
  for (const [village, list] of groups) {
    const latitude = list.reduce((sum, p) => sum + p.latitude, 0) / list.length;
    const longitude = list.reduce((sum, p) => sum + p.longitude, 0) / list.length;
    pins.push({
      villageNameAr: village,
      label: `${village} · ${arabicDigits(list.length)}`,
      placeName: list.length === 1 ? list[0].nameAr : undefined,
      latitude,
      longitude,
      count: list.length,
      approximateCount: list.filter((p) => p.coordinatePrecision === 'approximate').length,
      approximateBasisAr: list.find((p) => p.coordinatePrecision === 'approximate')?.coordinateBasisAr ?? null,
    });
  }
  // His order first (the centre, then the big villages he named), then the busiest, then by name.
  return pins.sort((a, b) => compareVillages(a.villageNameAr, b.villageNameAr) || b.count - a.count || a.villageNameAr.localeCompare(b.villageNameAr, 'ar'));
}
