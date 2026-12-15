/**
 * The owner's order for villages, in his words: the centre first - مطوبس - then the big villages he named, then
 * everything else. One list, read by the map's pins, the directory's default order and the village chips, so the three
 * can never drift into three different orders. A village not named here ranks after all of them.
 */
export const VILLAGE_ORDER: readonly string[] = ['مطوبس', 'منية المرشد', 'برمبال', 'السعادة'];

/** Where a village sits in that order: its index, or the end of the list for a village he has not named. */
export function villageRank(village: string): number {
  const i = VILLAGE_ORDER.indexOf(village.trim());
  return i === -1 ? VILLAGE_ORDER.length : i;
}

/**
 * The comparator every list of villages uses: his order first, then by name in Arabic so the remainder never reshuffles
 * between renders.
 */
export function compareVillages(a: string, b: string): number {
  const rank = villageRank(a) - villageRank(b);
  return rank !== 0 ? rank : a.trim().localeCompare(b.trim(), 'ar');
}
