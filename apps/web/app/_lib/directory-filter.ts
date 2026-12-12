// The matching rules the directory's filters share. One implementation, so the browser-side filter on /directory and
// the in-place filter on a village page can never drift apart: the same word matches the same places in both.

/** What the visitor has chosen. Empty strings and false mean "no filter on this dimension". */
export type FilterValue = {
  kind: string;
  specialty: string;
  village: string;
  openOnly: boolean;
  q: string;
};

export const NO_FILTER: FilterValue = { kind: '', specialty: '', village: '', openOnly: false, q: '' };

/** A place as the filters see it: the few fields they match on, plus the line they search in. */
export type FilterableItem = {
  id: string;
  kind: string;
  specialtyAr: string;
  villageNameAr: string;
  search: string;
  openNow?: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null;
};

/** An item carrying its normalized search line, built once and reused on every keystroke. */
export type Filterable = FilterableItem & { hay: string };

/** Arabic-aware comparison form: no diacritics, alef/ya/ta-marbuta folded, Arabic-Indic digits as Latin ones. */
export const norm = (s: string) => s.toLowerCase()
  .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
  .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
  .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  .replace(/\s+/g, ' ').trim();

/** Each item with its search line normalized once. */
export const withHay = <T extends FilterableItem>(items: T[]): Array<T & { hay: string }> =>
  items.map((i) => ({ ...i, hay: norm(i.search) }));

/**
 * Does the item pass the chosen filters? `skip` leaves one dimension out, which is how an option's count is worked
 * out: the count of «صيدلية» says how many places that button leads to from where the visitor stands now.
 */
export function passes(item: Filterable, value: FilterValue, skip?: keyof FilterValue): boolean {
  if (skip !== 'kind' && value.kind && item.kind !== value.kind) return false;
  if (skip !== 'specialty' && value.specialty && item.specialtyAr !== value.specialty) return false;
  if (skip !== 'village' && value.village && item.villageNameAr !== value.village) return false;
  if (skip !== 'openOnly' && value.openOnly && item.openNow !== 'OPEN') return false;
  if (skip !== 'q' && value.q && !item.hay.includes(norm(value.q))) return false;
  return true;
}

/** The items the visitor should see, in the order they arrived in. */
export function matching<T extends Filterable>(items: T[], value: FilterValue): T[] {
  return items.filter((i) => passes(i, value));
}

export function isFiltering(value: FilterValue): boolean {
  return Boolean(value.kind || value.specialty || value.village || value.openOnly || norm(value.q));
}

/** One filter button: the value it sets, the words it shows, and how many places it leads to. */
export type FilterOption = { value: string; label: string; count: number };

/** The options of one dimension with their counts, counted with the other dimensions applied and this one left out. */
export function optionsFor(
  items: Filterable[],
  dimension: 'kind' | 'specialty' | 'village',
  value: FilterValue,
  label: (value: string) => string = (v) => v,
): FilterOption[] {
  const counts = new Map<string, number>();
  for (const i of items) {
    if (!passes(i, value, dimension)) continue;
    const key = dimension === 'kind' ? i.kind : dimension === 'specialty' ? i.specialtyAr : i.villageNameAr;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => (dimension === 'kind' ? b[1] - a[1] : a[0].localeCompare(b[0], 'ar')))
    .map(([v, count]) => ({ value: v, label: label(v), count }));
}
