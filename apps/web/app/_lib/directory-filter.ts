import { compareVillages } from './village-order';
// The matching rules the directory's filters share. One implementation, so the browser-side filter on /directory and
// the in-place filter on a village page can never drift apart: the same word matches the same places in both.

/** What the visitor has chosen. Empty strings and false mean "no filter on this dimension". */
export type FilterValue = {
  kind: string;
  specialty: string;
  village: string;
  openOnly: boolean;
  q: string;
  /** A day in Cairo's clock, yyyy-mm-dd, when the visitor wants a place with a time on that day. */
  day?: string;
};

export const NO_FILTER: FilterValue = { kind: '', specialty: '', village: '', openOnly: false, q: '' };

/** A place as the filters see it: the few fields they match on, plus the line they search in. */
export type FilterableItem = {
  id: string;
  /** The place's own name, when the caller has it: what a name suggestion offers. */
  nameAr?: string;
  kind: string;
  specialtyAr: string;
  villageNameAr: string;
  search: string;
  openNow?: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null;
  /** The days this place has an open time on, as Cairo day keys. Absent means it has none to offer. */
  slotDays?: string[];
};

/** An item carrying its normalized search line, built once and reused on every keystroke. */
export type Filterable = FilterableItem & { hay: string };

/** Arabic-aware comparison form: no diacritics, alef/ya/ta-marbuta folded, Arabic-Indic digits as Latin ones. */
export const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();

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
  // A day filter keeps only the places that really have a time on that day. A place with no published times has no
  // days, so it drops out rather than being kept as a maybe.
  if (skip !== 'day' && value.day && !(item.slotDays ?? []).includes(value.day)) return false;
  if (skip !== 'q' && value.q && !item.hay.includes(norm(value.q))) return false;
  return true;
}

/** The items the visitor should see, in the order they arrived in. */
export function matching<T extends Filterable>(items: T[], value: FilterValue): T[] {
  return items.filter((i) => passes(i, value));
}

export function isFiltering(value: FilterValue): boolean {
  return Boolean(value.kind || value.specialty || value.village || value.openOnly || value.day || norm(value.q));
}

/**
 * The days the directory can offer, each with how many places it leads to. Only days that really hold an open time are
 * returned, so the picker never offers a day that leads nowhere; a directory with no times at all gets an empty list and
 * the page draws no day filter.
 */
export function dayOptions(items: Filterable[], value: FilterValue): FilterOption[] {
  const counts = new Map<string, number>();
  for (const i of items) {
    if (!passes(i, value, 'day')) continue;
    for (const day of i.slotDays ?? []) counts.set(day, (counts.get(day) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([day, count]) => ({ value: day, label: day, count }));
}

/** One line the search box offers while the visitor types: a place by name, a speciality, or a village. */
export type Suggestion = {
  /** What picking it does to the filters, for the two that are filters. A place is a link instead, see `href`. */
  patch: Partial<FilterValue>;
  label: string;
  /** The small line beside the label: what the visitor is picking, so «أسنان» is not read as a place called أسنان. */
  hint: string;
  /**
   * Where a place suggestion goes: the place's own page. A clinic's name in a list of results is a door, and a tap on
   * it that only rewrites the search box reads as a broken link, so the row is a link and nothing else.
   */
  href?: string;
};

/**
 * What to offer under the search box for what the visitor has typed so far. Specialities and villages come first
 * because they are whole filters, then places by name; each kind is offered at most twice, so a common word cannot fill
 * the list with one kind. Nothing is offered for a single letter: one letter matches half the town.
 */
export function suggestionsFor(items: Filterable[], q: string, limit = 6): Suggestion[] {
  const needle = norm(q);
  if (needle.length < 2) return [];
  const out: Suggestion[] = [];
  const seen = new Set<string>();
  const add = (s: Suggestion) => {
    if (!seen.has(s.label)) {
      seen.add(s.label);
      out.push(s);
    }
  };
  const specialties = new Set(items.map((i) => i.specialtyAr).filter(Boolean));
  for (const specialty of specialties) {
    if (out.filter((s) => s.hint === 'تخصص').length >= 2) break;
    if (norm(specialty).includes(needle)) add({ patch: { specialty, q: '' }, label: specialty, hint: 'تخصص' });
  }
  const villages = new Set(items.map((i) => i.villageNameAr).filter(Boolean));
  for (const village of villages) {
    if (out.filter((s) => s.hint === 'قرية').length >= 2) break;
    if (norm(village).includes(needle)) add({ patch: { village, q: '' }, label: village, hint: 'قرية' });
  }
  // A place is offered by its own name, not by everything the search box would match in it: «أسنان» is a speciality,
  // and listing every dental clinic under it turns the suggestion list into a second copy of the results.
  for (const item of items) {
    if (out.length >= limit) break;
    const name = item.nameAr;
    if (name && norm(name).includes(needle)) add({ patch: { q: '' }, label: name, hint: 'مكان', href: `/directory/place/${item.id}` });
  }
  return out.slice(0, limit);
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
    .sort((a, b) =>
      dimension === 'kind' ? b[1] - a[1] : dimension === 'village' ? compareVillages(a[0], b[0]) : a[0].localeCompare(b[0], 'ar'),
    )
    .map(([v, count]) => ({ value: v, label: label(v), count }));
}
