export type ScheduleWindow = { weekday: number; startTime: string; endTime: string };
export type PublishedHour = { weekday: number; opensAt: string; closesAt: string };

/**
 * The hours a facility publishes are the union of its active bookable service schedules. Merge only windows that
 * overlap or touch, so duplicated service hours do not repeat while a real break between shifts stays visible.
 */
export function publishedHoursFromRules(rules: ScheduleWindow[]): PublishedHour[] {
  const byDay = new Map<number, Array<{ opensAt: string; closesAt: string }>>();
  for (const rule of rules) {
    const day = byDay.get(rule.weekday) ?? [];
    day.push({ opensAt: rule.startTime, closesAt: rule.endTime });
    byDay.set(rule.weekday, day);
  }

  return [...byDay.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([weekday, windows]) => {
      const sorted = windows.sort((a, b) => a.opensAt.localeCompare(b.opensAt) || a.closesAt.localeCompare(b.closesAt));
      const merged: Array<{ opensAt: string; closesAt: string }> = [];
      for (const window of sorted) {
        const current = merged[merged.length - 1];
        if (!current || window.opensAt > current.closesAt) {
          merged.push({ ...window });
        } else if (window.closesAt > current.closesAt) {
          current.closesAt = window.closesAt;
        }
      }
      return merged.map((window) => ({ weekday, ...window }));
    });
}
