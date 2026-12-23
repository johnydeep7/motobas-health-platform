/**
 * «المفضلة» بلا حساب: الأماكن اللي الزائر حفظها بتفضل على جهازه هو، زي اسمه ورقمه اللي بيدخلهم في الحجز.
 *
 * Nothing here is sent anywhere. The list lives in localStorage, so it survives a reload and works offline, and it
 * disappears when the visitor clears their browser data — which is the honest price of asking for no account. The
 * saved row keeps the few words the list needs to draw a card; the place's own page stays the source of truth, so a
 * saved place whose name changed shows the new name the moment the visitor opens it.
 */

export type FavoritePlace = {
  id: string;
  nameAr: string;
  kind: string;
  specialtyAr: string;
  villageNameAr: string;
  /** When it was saved, so the list can show the newest first without asking anyone. */
  savedAt: string;
};

const KEY = 'motobas.favorites';
/** A saved list is a shortlist, not a database: this keeps the entry from growing without a ceiling. */
const MAX_FAVORITES = 100;

/** The event the page's own components listen to, so a heart tapped in one card updates the count everywhere. */
export const FAVORITES_EVENT = 'motobas:favorites';

function readRaw(): FavoritePlace[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((row): row is FavoritePlace => Boolean(row) && typeof row === 'object' && typeof (row as FavoritePlace).id === 'string')
      .slice(0, MAX_FAVORITES);
  } catch {
    return [];
  }
}

function write(rows: FavoritePlace[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(rows.slice(0, MAX_FAVORITES)));
  } catch {
    /* private mode: the list just does not persist */
  }
  try {
    window.dispatchEvent(new Event(FAVORITES_EVENT));
  } catch {
    /* no window: nothing to tell */
  }
}

/** Every saved place, newest first. */
export function readFavorites(): FavoritePlace[] {
  if (typeof localStorage === 'undefined') return [];
  return readRaw().sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : 0));
}

export function isFavorite(id: string): boolean {
  return readRaw().some((row) => row.id === id);
}

/** Saving a place that is already saved changes nothing; saving it again after removing it puts it back on top. */
export function toggleFavorite(place: Omit<FavoritePlace, 'savedAt'>): boolean {
  const rows = readRaw();
  const existing = rows.find((row) => row.id === place.id);
  if (existing) {
    write(rows.filter((row) => row.id !== place.id));
    return false;
  }
  write([{ ...place, savedAt: new Date().toISOString() }, ...rows]);
  return true;
}

export function removeFavorite(id: string) {
  write(readRaw().filter((row) => row.id !== id));
}
