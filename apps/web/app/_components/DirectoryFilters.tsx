'use client';

import { useEffect, useMemo, useState } from 'react';
import DirectoryFilterBar from './DirectoryFilterBar';
import { matching, optionsFor, withHay, type FilterValue } from '../_lib/directory-filter';

export type FilterItem = {
  id: string;
  kind: string;
  specialtyAr: string;
  villageNameAr: string;
  search: string;
  openNow?: 'OPEN' | 'CLOSED' | 'UNKNOWN' | null;
};

/**
 * Filters over the cards a page already rendered: the village pages, where one village's places are all on the page.
 * Every control is the one /directory draws; the difference is what a pick does — here the cards are hidden in place,
 * so nothing is asked of the server and the result changes from the first character.
 */
export default function DirectoryFilters({
  items,
  kindLabels,
  initial,
  hideSpecialty,
  syncUrl = true,
}: {
  items: FilterItem[];
  kindLabels: Record<string, string>;
  initial: { kind?: string; specialty?: string; village?: string; q?: string; openNow?: boolean };
  hideSpecialty?: boolean;
  /**
   * Whether a pick rewrites the address bar. On /directory it does, because the address is the filter. On a village
   * page it must not: the village is the path already, and rewriting the address to `/directory?village=…` threw away
   * both the page's own address and any `#speciality` the visitor arrived with.
   */
  syncUrl?: boolean;
}) {
  const [value, setValue] = useState<FilterValue>({
    kind: initial.kind ?? '',
    specialty: initial.specialty ?? '',
    village: initial.village ?? '',
    openOnly: initial.openNow === true,
    q: initial.q ?? '',
  });
  const hay = useMemo(() => withHay(items), [items]);
  const visible = useMemo(() => new Set(matching(hay, value).map((i) => i.id)), [hay, value]);
  const openCount = useMemo(() => hay.filter((i) => i.openNow === 'OPEN').length, [hay]);
  const kinds = useMemo(() => optionsFor(hay, 'kind', value, (k) => kindLabels[k] ?? k), [hay, value, kindLabels]);
  const specialties = useMemo(() => optionsFor(hay, 'specialty', value), [hay, value]);
  const villages = useMemo(() => optionsFor(hay, 'village', value), [hay, value]);

  useEffect(() => {
    for (const card of Array.from(document.querySelectorAll<HTMLElement>('[data-dir-card]'))) {
      card.hidden = !visible.has(card.dataset.dirId ?? '');
    }
    for (const group of Array.from(document.querySelectorAll<HTMLElement>('[data-dir-group]'))) {
      const n = group.querySelectorAll<HTMLElement>('[data-dir-card]:not([hidden])').length;
      group.hidden = n === 0;
      const badge = group.querySelector<HTMLElement>('[data-dir-count]');
      if (badge) badge.textContent = `${n} مكان`;
    }
    const empty = document.querySelector<HTMLElement>('[data-dir-empty]');
    if (empty) empty.hidden = visible.size !== 0;
  }, [visible]);

  useEffect(() => {
    if (!syncUrl) return;
    const u = new URLSearchParams();
    if (value.kind) u.set('kind', value.kind);
    if (value.specialty) u.set('specialty', value.specialty);
    if (value.village) u.set('village', value.village);
    if (value.openOnly) u.set('open', '1');
    if (value.q) u.set('q', value.q);
    const s = u.toString();
    try {
      window.history.replaceState(null, '', s ? `/directory?${s}` : '/directory');
    } catch {
      /* ignore */
    }
  }, [value, syncUrl]);

  return (
    <DirectoryFilterBar
      value={value}
      onChange={(patch) => setValue((v) => ({ ...v, ...patch }))}
      onReset={() => setValue({ kind: '', specialty: '', village: '', openOnly: false, q: '' })}
      kinds={kinds}
      specialties={specialties}
      villages={villages}
      openCount={openCount}
      hideSpecialty={hideSpecialty}
      shown={visible.size}
      total={items.length}
    />
  );
}
