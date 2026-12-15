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
    if (day.closed) { parts.push(`${WEEKDAYS[i]} مقفول`); continue; }
    if (!day.windows.length) continue;
    const windows = day.windows.map((w) => `${w.opensAt}-${w.closesAt}${w.endsNextDay ? ' (+1)' : ''}`).join(', ');
    parts.push(`${WEEKDAYS[i]} ${windows}`);
  }
  return parts.length ? parts.join(' · ') : 'المواعيد مش منشورة';
}

/** `status` is the owner's review, `visible` is the online switch. Two different questions about a place. */
export type ListingFilter = { q: string; status: string; visible?: string };

type Searchable = {
  nameAr: string; specialtyAr: string; villageNameAr: string;
  addressText: string | null; phone: string | null; kind: string; verificationStatus: string; isPublished?: boolean;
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
    const haystack = [item.nameAr, item.specialtyAr, item.villageNameAr, item.addressText ?? '', item.phone ?? '', item.kind].join(' ').toLowerCase();
    return haystack.includes(needle);
  });
}
