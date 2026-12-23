// Pure helpers behind the admin directory section: the filters the owner needs at 119 rows, and one
// readable line for a place's opening hours. No fetching and no React, so they can be tested alone.

export type HoursWindow = { opensAt: string; closesAt: string; endsNextDay?: boolean };
export type HoursDay = { weekday: number; closed: boolean; windows: HoursWindow[] };
export type Hours = { note: string | null; checkedAt: string | null; days: HoursDay[] } | null;

const WEEKDAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/**
 * What the directory actually knows about a place's week: one line, day by day. A day nobody
 * published stays out, and a place with no published week says so instead of looking closed.
 */
export function hoursSummary(hours: Hours): string {
  const days = hours?.days ?? [];
  const parts: string[] = [];
  for (let i = 0; i < WEEKDAYS.length; i++) {
    const day = days.find((d) => d.weekday === i);
    if (!day) continue;
    if (day.closed) {
      parts.push(`${WEEKDAYS[i]} مقفول`);
      continue;
    }
    if (!day.windows.length) continue;
    const windows = day.windows.map((w) => `${w.opensAt}-${w.closesAt}${w.endsNextDay ? ' (+1)' : ''}`).join(', ');
    parts.push(`${WEEKDAYS[i]} ${windows}`);
  }
  return parts.length ? parts.join(' · ') : 'المواعيد مش منشورة';
}

/** `status` is the owner's review, `visible` is the online switch. Two different questions about a place. */
export type ListingFilter = { q: string; status: string; visible?: string };

type Searchable = {
  nameAr: string;
  specialtyAr: string;
  villageNameAr: string;
  addressText: string | null;
  phone: string | null;
  kind: string;
  verificationStatus: string;
  isPublished?: boolean;
};

/** The online switch, then the review status, then a plain-text search over the fields the row shows. */
export function filterListings<T extends Searchable>(items: T[], filter: ListingFilter): T[] {
  const needle = filter.q.trim().toLowerCase();
  return items.filter((item) => {
    // A row with no `isPublished` came from an answer older than the switch, and it is visible.
    if (filter.visible === 'ON' && item.isPublished === false) return false;
    if (filter.visible === 'OFF' && item.isPublished !== false) return false;
    if (filter.status !== 'ALL' && item.verificationStatus !== filter.status) return false;
    if (!needle) return true;
    const haystack = [item.nameAr, item.specialtyAr, item.villageNameAr, item.addressText ?? '', item.phone ?? '', item.kind]
      .join(' ')
      .toLowerCase();
    return haystack.includes(needle);
  });
}

/**
 * What a source link reads as in the panel: the site it came from, and a short readable path segment when the link has
 * one. A place's source is often a percent-encoded Google or directory URL, and printing it whole filled three lines at
 * 1280 and a block of noise at 390. The full address stays on the link itself, so a tap still opens exactly that page.
 */
export function sourceLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.host.replace(/^www\./, '');
    let path = parsed.pathname;
    try {
      path = decodeURIComponent(path);
    } catch {
      /* an undecodable path keeps its encoded form rather than failing */
    }
    const last = path.split('/').filter(Boolean).pop() ?? '';
    // Only a slug is worth the space. Ids, Arabic phrases and long encoded tails wrap back into the noise this avoids.
    const readable = /^[A-Za-z0-9._-]{3,20}$/.test(last) && /[A-Za-z]/.test(last);
    return readable ? `${host}/${last}` : host;
  } catch {
    return url;
  }
}
