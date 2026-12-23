import { arabicDigits } from './digits';
import { compareVillages } from './village-order';

/**
 * One place the map can draw: it carries a real coordinate, so it has somewhere to sit.
 */
export type MapPlace = {
  id: string;
  nameAr: string;
  kind: string;
  villageNameAr: string;
  latitude: number;
  longitude: number;
  coordinatePrecision?: 'exact' | 'approximate' | 'unknown';
  coordinateBasisAr?: string | null;
};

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
  return pins.sort(
    (a, b) =>
      compareVillages(a.villageNameAr, b.villageNameAr) || b.count - a.count || a.villageNameAr.localeCompare(b.villageNameAr, 'ar'),
  );
}

/**
 * The box the map opens on. All of his pins, except that a village far from the rest cannot be allowed to zoom the map
 * out until the directory's own area is a smudge in the middle: the outermost tenth on each axis is trimmed before the
 * box is taken, so the places that are actually near each other fill the frame. A pin outside the box is still drawn and
 * still tappable; zooming out reaches it.
 */
export function fitBox(pins: MapPin[], trimRatio = 0.1): [[number, number], [number, number]] | null {
  if (!pins.length) return null;
  if (pins.length < 5) {
    const lats = pins.map((p) => p.latitude);
    const lngs = pins.map((p) => p.longitude);
    return [
      [Math.min(...lngs), Math.min(...lats)],
      [Math.max(...lngs), Math.max(...lats)],
    ];
  }
  const trim = Math.floor(pins.length * trimRatio);
  const lats = pins.map((p) => p.latitude).sort((a, b) => a - b);
  const lngs = pins.map((p) => p.longitude).sort((a, b) => a - b);
  const low = trim;
  const high = pins.length - 1 - trim;
  return [
    [lngs[low], lats[low]],
    [lngs[high], lats[high]],
  ];
}

/**
 * What a pin's panel says about its point, in the words a patient reads first: nothing when every place behind the pin
 * sits on its own point, the village's shared basis when they all share one, and how many of them are rough when the
 * pin holds both. Kept here rather than in the component so the wording is testable without a map.
 */
export function pinPanelNote(pin: MapPin): string {
  if (pin.approximateCount === 0) return '';
  const basis = pin.approximateBasisAr ?? 'موقع تقريبي';
  if (pin.approximateCount === pin.count) return `إحداثيات تقريبية: ${basis}. الدبوس بيوريك المكان على التقريب، مش باب المكان.`;
  return `${arabicDigits(pin.approximateCount)} من ${arabicDigits(pin.count)} أماكن هنا إحداثياتها تقريبية (${basis}).`;
}
